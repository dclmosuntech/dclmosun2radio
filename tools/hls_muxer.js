/**
 * Pure-JS MPEG-TS (.ts) + HLS (.m3u8) Live Audio Muxer for Frame-Aligned MP3 Streams
 * Produces ISO/IEC 13818-1 compliant 188-byte MPEG-TS audio segments so iPhone/iPad Safari
 * (native HLS) and mobile fallback browsers stream cleanly over Cloudflare Tunnels using
 * short finite segments with exact Content-Length instead of infinite chunked HTTP.
 */
import { parseMp3FrameLength } from './mp3_framer.js';

const SAMPLE_RATES = {
    3: [44100, 48000, 32000, 0], // MPEG-1
    2: [22050, 24000, 16000, 0], // MPEG-2
    0: [11025, 12000, 8000, 0],  // MPEG-2.5
};

const PAT_PID = 0x0000;
const PMT_PID = 0x1000;
const AUDIO_PID = 0x0100;

function mpegCrc32(buf) {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
        crc ^= buf[i] << 24;
        for (let b = 0; b < 8; b++) {
            crc = (crc & 0x80000000) ? ((crc << 1) ^ 0x04c11db7) : (crc << 1);
        }
    }
    return crc >>> 0;
}

function encodePts90k(pts90k) {
    const p = Math.floor(pts90k) % 0x200000000;
    return Buffer.from([
        0x21 | ((Math.floor(p / 0x40000000) & 0x07) << 1),
        (Math.floor(p / 0x400000)) & 0xff,
        0x01 | ((Math.floor(p / 0x8000) & 0x7f) << 1),
        (Math.floor(p / 0x80)) & 0xff,
        0x01 | ((p & 0x7f) << 1),
    ]);
}

function encodePcrBytes(pcr90k) {
    const base = Math.floor(pcr90k) % 0x200000000;
    const baseHi = Math.floor(base / 2);
    return Buffer.from([
        (baseHi >>> 24) & 0xff,
        (baseHi >>> 16) & 0xff,
        (baseHi >>> 8) & 0xff,
        baseHi & 0xff,
        ((base & 1) << 7) | 0x7e,
        0x00,
    ]);
}

function buildPsiPacket(pid, continuityCounter, sectionWithoutCrc) {
    const crc = mpegCrc32(sectionWithoutCrc);
    const pkt = Buffer.alloc(188, 0xff);
    pkt[0] = 0x47;
    pkt[1] = 0x40 | ((pid >> 8) & 0x1f); // payload_unit_start_indicator = 1
    pkt[2] = pid & 0xff;
    pkt[3] = 0x10 | (continuityCounter & 0x0f);
    pkt[4] = 0x00; // pointer_field
    sectionWithoutCrc.copy(pkt, 5);
    pkt.writeUInt32BE(crc, 5 + sectionWithoutCrc.length);
    return pkt;
}

function buildPatPacket(cc) {
    // program_number = 1 -> PMT_PID = 0x1000
    const section = Buffer.from([
        0x00,       // table_id (PAT)
        0xb0, 0x0d, // section_syntax_indicator + section_length (13 bytes remaining)
        0x00, 0x01, // transport_stream_id
        0xc1,       // version 0, current_next = 1
        0x00, 0x00, // section_number, last_section_number
        0x00, 0x01, // program_number = 1
        0xe0 | ((PMT_PID >> 8) & 0x1f),
        PMT_PID & 0xff,
    ]);
    return buildPsiPacket(PAT_PID, cc, section);
}

function buildPmtPacket(cc, streamType = 0x03) {
    // stream_type: 0x03 = MPEG-1 Audio, 0x04 = MPEG-2 Audio
    const section = Buffer.from([
        0x02,       // table_id (PMT)
        0xb0, 0x12, // section_syntax_indicator + section_length (18 bytes remaining)
        0x00, 0x01, // program_number = 1
        0xc1,       // version 0, current_next = 1
        0x00, 0x00, // section_number, last_section_number
        0xe0 | ((AUDIO_PID >> 8) & 0x1f), // PCR_PID high
        AUDIO_PID & 0xff,                 // PCR_PID low
        0xf0, 0x00,                       // program_info_length = 0
        streamType,
        0xe0 | ((AUDIO_PID >> 8) & 0x1f), // elementary_PID high
        AUDIO_PID & 0xff,                 // elementary_PID low
        0xf0, 0x00,                       // ES_info_length = 0
    ]);
    return buildPsiPacket(PMT_PID, cc, section);
}

function buildAudioPesPackets(audioPayload, pts90k, pcrCounterRef, includePcr) {
    const ptsBuf = encodePts90k(pts90k);
    const pesLen = 3 + 5 + audioPayload.length; // optional header (3) + PTS (5) + ES payload
    const pesHeader = Buffer.alloc(14);
    pesHeader[0] = 0x00;
    pesHeader[1] = 0x00;
    pesHeader[2] = 0x01;
    pesHeader[3] = 0xc0; // MPEG Audio Stream 0
    pesHeader.writeUInt16BE(pesLen <= 0xffff ? pesLen : 0, 4);
    pesHeader[6] = 0x80; // MPEG-2 PES marker
    pesHeader[7] = 0x80; // PTS_DTS_flags = 10 (PTS only)
    pesHeader[8] = 0x05; // PES_header_data_length = 5
    ptsBuf.copy(pesHeader, 9);

    const pes = Buffer.concat([pesHeader, audioPayload]);
    const packets = [];
    let offset = 0;
    let first = true;

    while (offset < pes.length) {
        const pkt = Buffer.alloc(188, 0xff);
        pkt[0] = 0x47;
        pkt[1] = (first ? 0x40 : 0x00) | ((AUDIO_PID >> 8) & 0x1f);
        pkt[2] = AUDIO_PID & 0xff;

        const remaining = pes.length - offset;
        const pcrBytes = (first && includePcr) ? encodePcrBytes(pts90k) : null;
        const minAdapBytes = pcrBytes ? 8 : 0; // 1 (len) + 1 (flags) + 6 (PCR)
        const maxPayloadWithAdap = 184 - minAdapBytes;

        if (pcrBytes || remaining < 184) {
            const payloadSize = Math.min(remaining, maxPayloadWithAdap);
            const totalAdapBytes = 184 - payloadSize; // >= 1
            const adapFieldLen = totalAdapBytes - 1;
            pkt[3] = 0x30 | (pcrCounterRef.cc & 0x0f); // adaptation + payload
            pkt[4] = adapFieldLen;
            if (adapFieldLen > 0) {
                pkt[5] = pcrBytes ? 0x10 : 0x00; // PCR_flag or 0
                if (pcrBytes) {
                    pcrBytes.copy(pkt, 6);
                }
            }
            pes.copy(pkt, 4 + totalAdapBytes, offset, offset + payloadSize);
            offset += payloadSize;
        } else {
            pkt[3] = 0x10 | (pcrCounterRef.cc & 0x0f); // payload only
            pes.copy(pkt, 4, offset, offset + 184);
            offset += 184;
        }

        pcrCounterRef.cc = (pcrCounterRef.cc + 1) & 0x0f;
        packets.push(pkt);
        first = false;
    }

    return packets;
}

export class HlsAudioSegmenter {
    constructor(options = {}) {
        this.targetSec = options.targetSec || 0.75;
        this.maxRetained = options.maxRetained || 16;
        this.playlistWindow = options.playlistWindow || 3;
        this.sessionId = Math.random().toString(36).slice(2, 8);

        this.reset();
    }

    reset() {
        this.sessionId = Math.random().toString(36).slice(2, 8);
        this.segments = []; // [{ seq, durationSec, tsBuffer }]
        this.nextSeq = 1;
        this.patCc = 0;
        this.pmtCc = 0;
        this.audioCc = { cc: 0 };
        this.pts90k = 90000; // start at 1.0s baseline
        this.pendingFrames = [];
        this.pendingSec = 0;
        this.pendingStreamType = 0x03;
    }

    pushAlignedBuffer(alignedBuf) {
        if (!alignedBuf || alignedBuf.length < 4) return;
        let pos = 0;
        while (pos + 4 <= alignedBuf.length) {
            const flen = parseMp3FrameLength(alignedBuf, pos);
            if (flen <= 0 || pos + flen > alignedBuf.length) {
                pos += 1;
                continue;
            }
            const b1 = alignedBuf[pos + 1];
            const b2 = alignedBuf[pos + 2];
            const versionId = (b1 >> 3) & 0x03;
            const srIdx = (b2 >> 2) & 0x03;
            const sr = SAMPLE_RATES[versionId]?.[srIdx] || 44100;
            const samplesPerFrame = versionId === 3 ? 1152 : 576;
            const frameSec = samplesPerFrame / sr;

            this.pendingStreamType = versionId === 3 ? 0x03 : 0x04;
            this.pendingFrames.push(Buffer.from(alignedBuf.subarray(pos, pos + flen)));
            this.pendingSec += frameSec;
            pos += flen;

            if (this.pendingSec >= this.targetSec) {
                this._finalizeSegment();
            }
        }
    }

    _finalizeSegment() {
        if (this.pendingFrames.length === 0) return;

        const packets = [];
        packets.push(buildPatPacket(this.patCc));
        this.patCc = (this.patCc + 1) & 0x0f;

        packets.push(buildPmtPacket(this.pmtCc, this.pendingStreamType));
        this.pmtCc = (this.pmtCc + 1) & 0x0f;

        // Pack ~10 frames per PES packet (~260ms) cleanly inside single-PES bounds
        const framesPerPes = 10;
        let pesIdx = 0;
        for (let i = 0; i < this.pendingFrames.length; i += framesPerPes) {
            const slice = this.pendingFrames.slice(i, i + framesPerPes);
            const payload = Buffer.concat(slice);
            // Approximate exact duration per slice from pendingSec ratio
            const sliceSec = this.pendingSec * (slice.length / this.pendingFrames.length);
            const pesPackets = buildAudioPesPackets(payload, this.pts90k, this.audioCc, pesIdx === 0);
            packets.push(...pesPackets);
            this.pts90k = (this.pts90k + sliceSec * 90000) % 0x200000000;
            pesIdx += 1;
        }

        const tsBuffer = Buffer.concat(packets);
        this.segments.push({
            seq: this.nextSeq,
            durationSec: Number(this.pendingSec.toFixed(3)),
            tsBuffer,
        });
        this.nextSeq += 1;

        while (this.segments.length > this.maxRetained) {
            this.segments.shift();
        }

        this.pendingFrames = [];
        this.pendingSec = 0;
    }

    isReady() {
        return this.segments.length >= 1;
    }

    getPlaylist() {
        const visible = this.segments.slice(-this.playlistWindow);
        if (visible.length === 0) return null;

        const targetDuration = Math.max(1, Math.ceil(Math.max(...visible.map((s) => s.durationSec))));
        const lines = [
            '#EXTM3U',
            '#EXT-X-VERSION:3',
            `#EXT-X-TARGETDURATION:${targetDuration}`,
            `#EXT-X-MEDIA-SEQUENCE:${visible[0].seq}`,
        ];
        for (const seg of visible) {
            lines.push(`#EXTINF:${seg.durationSec.toFixed(3)},`);
            lines.push(`/hls/${this.sessionId}_${seg.seq}.ts`);
        }
        return lines.join('\n') + '\n';
    }

    getSegment(filename) {
        const m = /^([a-z0-9]+)_(\d+)\.ts$/i.exec(filename || '');
        if (!m) return null;
        if (m[1] !== this.sessionId) return null;
        const seq = Number(m[2]);
        const found = this.segments.find((s) => s.seq === seq);
        return found ? found.tsBuffer : null;
    }
}
