/**
 * Shared MPEG Audio (MP3) Frame Boundary Parser & Low-Latency Ring Buffer
 * Guarantees that every audio chunk pushed over HTTP /live or WebSocket /ws-live
 * starts and ends on exact complete MP3 frame boundaries, preventing decoder clicks,
 * MediaSource demux errors, and startup frame-sync delays.
 */

const MPEG1_BITRATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const MPEG2_BITRATES = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
const SAMPLE_RATES = {
    3: [44100, 48000, 32000, 0], // MPEG-1
    2: [22050, 24000, 16000, 0], // MPEG-2
    0: [11025, 12000, 8000, 0],  // MPEG-2.5
};

/**
 * Parses an MPEG Layer III frame header starting at offset and returns full metadata,
 * or null if invalid.
 */
export function parseMp3FrameHeader(buf, offset) {
    if (!buf || offset + 4 > buf.length) return null;

    const b0 = buf[offset];
    const b1 = buf[offset + 1];
    if (b0 !== 0xff || (b1 & 0xe0) !== 0xe0) return null;

    const versionId = (b1 >> 3) & 0x03; // 0=2.5, 1=reserved, 2=2, 3=1
    const layer = (b1 >> 1) & 0x03;     // 1=Layer III
    if (versionId === 1 || layer !== 1) return null;

    const b2 = buf[offset + 2];
    const bitrateIdx = (b2 >> 4) & 0x0f;
    const sampleRateIdx = (b2 >> 2) & 0x03;
    const padding = (b2 >> 1) & 0x01;

    if (bitrateIdx === 0 || bitrateIdx === 15 || sampleRateIdx === 3) return null;

    const bitrateKbps = versionId === 3 ? MPEG1_BITRATES[bitrateIdx] : MPEG2_BITRATES[bitrateIdx];
    const sampleRate = SAMPLE_RATES[versionId][sampleRateIdx];
    if (!bitrateKbps || !sampleRate) return null;

    const channelMode = (buf[offset + 3] >> 6) & 0x03; // 3 = Single channel (Mono)
    const channels = channelMode === 3 ? 1 : 2;
    const multiplier = versionId === 3 ? 144000 : 72000;
    const frameLength = Math.floor((multiplier * bitrateKbps) / sampleRate) + padding;

    return {
        frameLength,
        bitrateKbps,
        sampleRate,
        channels,
        version: versionId === 3 ? 'MPEG-1 Layer III' : (versionId === 2 ? 'MPEG-2 Layer III' : 'MPEG-2.5 Layer III'),
    };
}

/**
 * Computes exact byte length of an MPEG Layer III audio frame starting at offset,
 * or -1 if the 4-byte header is not a valid MPEG Layer III frame header.
 */
export function parseMp3FrameLength(buf, offset) {
    const info = parseMp3FrameHeader(buf, offset);
    return info ? info.frameLength : -1;
}

/**
 * Buffers incoming TCP byte chunks and extracts verified whole MPEG audio frames.
 * Holds at most 1 trailing frame (<= 26ms) to verify the subsequent sync header
 * so random 0xFF payload bytes never cause false sync splits.
 */
export class Mp3FrameParser {
    constructor() {
        this.pending = Buffer.alloc(0);
    }

    reset() {
        this.pending = Buffer.alloc(0);
    }

    /**
     * Ingests a raw Buffer and returns a single consolidated Buffer of complete MP3 frames,
     * or null if no complete verified frames are ready yet.
     */
    push(chunk) {
        if (!chunk || chunk.length === 0) return null;
        this.pending = this.pending.length > 0 ? Buffer.concat([this.pending, chunk]) : chunk;

        const frames = [];
        let pos = 0;

        while (pos + 4 <= this.pending.length) {
            if (this.pending[pos] !== 0xff) {
                const nextSync = this.pending.indexOf(0xff, pos + 1);
                if (nextSync === -1) {
                    pos = this.pending.length;
                    break;
                }
                pos = nextSync;
                continue;
            }

            const frameLen = parseMp3FrameLength(this.pending, pos);
            if (frameLen <= 0) {
                pos += 1;
                continue;
            }

            // Require next frame header to confirm genuine MPEG sync alignment (~26ms lookahead)
            if (pos + frameLen + 4 > this.pending.length) {
                break;
            }

            if (parseMp3FrameLength(this.pending, pos + frameLen) <= 0) {
                pos += 1;
                continue;
            }

            frames.push(this.pending.subarray(pos, pos + frameLen));
            pos += frameLen;
        }

        const out = frames.length > 0 ? Buffer.concat(frames) : null;

        if (pos === 0 && this.pending.length > 65536) {
            this.pending = Buffer.from(this.pending.subarray(this.pending.length - 4096));
        } else {
            this.pending = pos < this.pending.length ? Buffer.from(this.pending.subarray(pos)) : Buffer.alloc(0);
        }

        return out;
    }
}

/**
 * Maintains a rolling frame-aligned burst buffer bounded by maxBytes.
 */
export class FrameBurstRing {
    constructor(maxBytes) {
        this.maxBytes = maxBytes;
        this.chunks = [];
        this.totalBytes = 0;
    }

    push(alignedBuffer) {
        if (!alignedBuffer || alignedBuffer.length === 0) return;
        this.chunks.push(alignedBuffer);
        this.totalBytes += alignedBuffer.length;

        while (this.totalBytes > this.maxBytes && this.chunks.length > 1) {
            const dropped = this.chunks.shift();
            this.totalBytes -= dropped.length;
        }
    }

    snapshot() {
        return this.chunks.length > 0 ? Buffer.concat(this.chunks, this.totalBytes) : Buffer.alloc(0);
    }

    clear() {
        this.chunks = [];
        this.totalBytes = 0;
    }
}
