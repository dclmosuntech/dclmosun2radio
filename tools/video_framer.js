/**
 * DCLM OSUN II — Live Video Container Framer (Zero-Transcode Relay Support)
 * Separates Browser MediaRecorder fMP4 (H.264 + AAC) or WebM (VP8/VP9 + Opus) streams into:
 *   1. Initialization Header (ftyp+moov or EBML+Tracks)
 *   2. Atomic Keyframe/Cluster Media Fragments (complete [moof+mdat] pairs or WebM Clusters)
 * So late-joining viewers start decoding smoothly within ~1-2s without container demux errors,
 * and can also consume standard HLS v7 fMP4 playlists on iOS Safari.
 */

const WEBM_CLUSTER_ID = Buffer.from([0x1f, 0x43, 0xb6, 0x75]);

function detectFmp4Keyframe(moofBuf, mdatBuf) {
    if (!moofBuf || moofBuf.length < 8 || !mdatBuf || mdatBuf.length < 8) return false;
    // 1. Inspect ALL moof -> traf -> (tfhd default flags + trun sample flags)
    // bit 16 = 0x00010000: sample_is_non_sync_sample (if any traf marks non-sync, fragment is not an IDR keyframe)
    let sawSyncFlag = false;
    let pos = 8;
    while (pos + 8 <= moofBuf.length) {
        const size = moofBuf.readUInt32BE(pos);
        const type = moofBuf.toString('ascii', pos + 4, pos + 8);
        if (size < 8 || pos + size > moofBuf.length) break;
        if (type === 'traf') {
            let tfhdFlagsVal = null;
            let trunSampleFlags = null;
            let tPos = pos + 8;
            while (tPos + 8 <= pos + size) {
                const subSize = moofBuf.readUInt32BE(tPos);
                const subType = moofBuf.toString('ascii', tPos + 4, tPos + 8);
                if (subSize < 8 || tPos + subSize > pos + size) break;
                if (subType === 'tfhd' && subSize >= 16) {
                    const tfFlags = moofBuf.readUInt32BE(tPos + 8) & 0x00ffffff;
                    let c = tPos + 16; // fullbox(4) + track_id(4)
                    if (tfFlags & 0x000001) c += 8; // base_data_offset
                    if (tfFlags & 0x000002) c += 4; // sample_description_index
                    if (tfFlags & 0x000008) c += 4; // default_sample_duration
                    if (tfFlags & 0x000010) c += 4; // default_sample_size
                    if ((tfFlags & 0x000020) && c + 4 <= tPos + subSize) {
                        tfhdFlagsVal = moofBuf.readUInt32BE(c);
                    }
                } else if (subType === 'trun' && subSize >= 20) {
                    const trFlags = moofBuf.readUInt32BE(tPos + 8) & 0x00ffffff;
                    let cursor = tPos + 16; // fullbox(4), sample_count(4)
                    if (trFlags & 0x000001) cursor += 4; // data_offset
                    if (trFlags & 0x000004) {
                        if (cursor + 4 <= tPos + subSize) {
                            trunSampleFlags = moofBuf.readUInt32BE(cursor);
                        }
                    } else if (trFlags & 0x000400) {
                        if (trFlags & 0x000100) cursor += 4;
                        if (trFlags & 0x000200) cursor += 4;
                        if (cursor + 4 <= tPos + subSize) {
                            trunSampleFlags = moofBuf.readUInt32BE(cursor);
                        }
                    }
                }
                tPos += subSize;
            }
            const effectiveFlags = trunSampleFlags !== null ? trunSampleFlags : tfhdFlagsVal;
            if (effectiveFlags !== null) {
                if ((effectiveFlags & 0x00010000) !== 0) return false;
                sawSyncFlag = true;
            }
        }
        pos += size;
    }
    if (sawSyncFlag) return true;

    // 2. Fallback: scan initial length-prefixed AVCC H.264 NAL units inside mdat for IDR slice (type 5) or SPS (type 7)
    let mPos = 8;
    for (let i = 0; i < 12 && mPos + 5 <= mdatBuf.length; i++) {
        const nalLen = mdatBuf.readUInt32BE(mPos);
        if (nalLen < 1 || mPos + 4 + nalLen > mdatBuf.length) break;
        const nalType = mdatBuf[mPos + 4] & 0x1f;
        if (nalType === 5 || nalType === 7) return true;
        mPos += 4 + nalLen;
    }
    return false;
}

function detectWebmKeyframe(clusterBuf) {
    // Scan first ~64 bytes for SimpleBlock (0xA3); flags byte after VINT track + int16 timecode has 0x80 for keyframe
    const sbIdx = clusterBuf.indexOf(0xa3, 4);
    if (sbIdx === -1 || sbIdx + 6 >= clusterBuf.length) return false;
    let cursor = sbIdx + 1;
    // Skip SimpleBlock VINT size
    if (cursor >= clusterBuf.length) return false;
    const szFirst = clusterBuf[cursor];
    let lenBytes = 1;
    if (szFirst) {
        let mask = 0x80;
        while (lenBytes <= 4 && (szFirst & mask) === 0) {
            mask >>= 1;
            lenBytes += 1;
        }
    }
    cursor += lenBytes;
    // Skip Track Number VINT (typically 1 byte 0x81 or 0x82) + 2 bytes relative timecode
    if (cursor + 3 >= clusterBuf.length) return false;
    const trkFirst = clusterBuf[cursor];
    let trkBytes = 1;
    if (trkFirst) {
        let mask = 0x80;
        while (trkBytes <= 4 && (trkFirst & mask) === 0) {
            mask >>= 1;
            trkBytes += 1;
        }
    }
    cursor += trkBytes + 2;
    if (cursor >= clusterBuf.length) return false;
    return (clusterBuf[cursor] & 0x80) !== 0;
}

export class Fmp4VideoFramer {
    constructor(options = {}) {
        this.maxRetained = options.maxRetained || 300;
        this.maxRetainedBytes = options.maxRetainedBytes || 12 * 1024 * 1024;
        this.playlistWindow = options.playlistWindow || 6;
        this.reset();
    }

    reset() {
        this.sessionId = Math.random().toString(36).slice(2, 8);
        this.pending = Buffer.alloc(0);
        this.initParts = [];
        this.reinitParts = [];
        this.initSegment = null;
        this.pendingMoof = null;
        this.fragments = []; // [{ seq, durationSec, bytes }]
        this.retainedBytes = 0;
        this.nextSeq = 1;
        this.lastFragAt = 0;
    }

    push(chunk) {
        if (!chunk || chunk.length === 0) return null;
        this.pending = this.pending.length > 0 ? Buffer.concat([this.pending, chunk]) : Buffer.from(chunk);

        const emittedFragments = [];
        let newlyReadyInit = null;

        while (this.pending.length >= 8) {
            const boxSize = this.pending.readUInt32BE(0);
            const boxType = this.pending.toString('ascii', 4, 8);

            // Guard against corrupted/non-box framing
            if (boxSize < 8 || boxSize > 32 * 1024 * 1024) {
                this.pending = Buffer.alloc(0);
                this.pendingMoof = null;
                break;
            }
            if (this.pending.length < boxSize) {
                break; // Wait for rest of current box
            }

            const box = Buffer.from(this.pending.subarray(0, boxSize));
            this.pending = this.pending.length > boxSize
                ? Buffer.from(this.pending.subarray(boxSize))
                : Buffer.alloc(0);

            if (!this.initSegment) {
                // Strictly require valid ftyp/moov init boxes; NEVER pollute initSegment with orphaned moof/mdat after reconnect!
                if (boxType === 'ftyp') {
                    this.initParts = [box];
                } else if (boxType === 'free' || boxType === 'skip' || boxType === 'wide') {
                    if (this.initParts.length > 0) this.initParts.push(box);
                } else if (boxType === 'moov') {
                    this.initParts.push(box);
                    this.initSegment = Buffer.concat(this.initParts);
                    this.initParts = [];
                    this.pendingMoof = null;
                    newlyReadyInit = this.initSegment;
                }
                continue;
            }

            if (boxType === 'ftyp') {
                this.reinitParts = [box];
                continue;
            } else if ((boxType === 'free' || boxType === 'skip' || boxType === 'wide') && this.reinitParts.length > 0) {
                this.reinitParts.push(box);
                continue;
            } else if (boxType === 'moov') {
                if (this.reinitParts.length > 0) {
                    this.initSegment = Buffer.concat([...this.reinitParts, box]);
                    this.reinitParts = [];
                }
                this.pendingMoof = null;
                continue;
            } else {
                this.reinitParts = [];
            }

            if (boxType === 'moof') {
                this.pendingMoof = box;
            } else if (boxType === 'mdat' && this.pendingMoof) {
                const moofBuf = this.pendingMoof;
                this.pendingMoof = null;
                const fragBytes = Buffer.concat([moofBuf, box]);

                const now = Date.now();
                const deltaSec = this.lastFragAt ? Math.min(3.5, Math.max(0.25, (now - this.lastFragAt) / 1000)) : 0.4;
                this.lastFragAt = now;

                const entry = {
                    seq: this.nextSeq++,
                    durationSec: Number(deltaSec.toFixed(3)),
                    isKeyframe: detectFmp4Keyframe(moofBuf, box),
                    bytes: fragBytes,
                };
                this.fragments.push(entry);
                this.retainedBytes += fragBytes.length;
                while (
                    this.fragments.length > 1 &&
                    (this.fragments.length > this.maxRetained || this.retainedBytes > this.maxRetainedBytes)
                ) {
                    const dropped = this.fragments.shift();
                    this.retainedBytes -= dropped.bytes.length;
                }
                emittedFragments.push(entry.bytes);
            }
        }

        if (!newlyReadyInit && emittedFragments.length === 0) return null;
        return { newlyReadyInit, fragments: emittedFragments };
    }

    getDvrDurationSec() {
        let total = 0;
        for (const f of this.fragments) total += f.durationSec || 0.35;
        return total;
    }

    getJoinSnapshot(backSec = 0) {
        if (!this.initSegment) return [];
        const list = [this.initSegment];
        if (backSec > 0 && this.fragments.length > 1) {
            let acc = 0;
            const picked = [];
            for (let i = this.fragments.length - 1; i >= 0; i--) {
                const frag = this.fragments[i];
                picked.unshift(frag.bytes);
                acc += frag.durationSec || 0.35;
                if (acc >= backSec + 1.0) break;
            }
            for (const b of picked) list.push(b);
            return list;
        }
        // Always start from a recent IDR keyframe that leaves at least 2 fragments (~1.5-2.2s buffer) for instant jitter-free start
        let startIdx = Math.max(0, this.fragments.length - 3);
        const searchStart = this.fragments.length >= 2 ? this.fragments.length - 2 : this.fragments.length - 1;
        let foundKeyframe = false;
        for (let i = searchStart; i >= Math.max(0, this.fragments.length - 12); i--) {
            if (this.fragments[i]?.isKeyframe) {
                startIdx = i;
                foundKeyframe = true;
                break;
            }
        }
        if (!foundKeyframe && this.fragments[this.fragments.length - 1]?.isKeyframe) {
            startIdx = this.fragments.length - 1;
        }
        const recent = this.fragments.slice(startIdx);
        for (const f of recent) list.push(f.bytes);
        return list;
    }

    isHlsReady() {
        return Boolean(this.initSegment && this.fragments.length >= 1);
    }

    getHlsPlaylist() {
        if (!this.isHlsReady()) return null;
        const visible = this.fragments.slice(-this.playlistWindow);
        if (visible.length === 0) return null;

        const targetDuration = Math.max(1, Math.ceil(Math.max(...visible.map((f) => f.durationSec))));
        const lines = [
            '#EXTM3U',
            '#EXT-X-VERSION:7',
            `#EXT-X-TARGETDURATION:${targetDuration}`,
            `#EXT-X-MEDIA-SEQUENCE:${visible[0].seq}`,
            `#EXT-X-MAP:URI="/video-hls/init_${this.sessionId}.mp4"`,
        ];
        for (const seg of visible) {
            lines.push(`#EXTINF:${seg.durationSec.toFixed(3)},`);
            lines.push(`/video-hls/seg_${this.sessionId}_${seg.seq}.m4s`);
        }
        return lines.join('\n') + '\n';
    }

    getHlsInit(filename) {
        if (!this.initSegment) return null;
        const expected = `init_${this.sessionId}.mp4`;
        return filename === expected ? this.initSegment : null;
    }

    getHlsSegment(filename) {
        const m = /^seg_([a-z0-9]+)_(\d+)\.m4s$/i.exec(filename || '');
        if (!m || m[1] !== this.sessionId) return null;
        const seq = Number(m[2]);
        const found = this.fragments.find((f) => f.seq === seq);
        return found ? found.bytes : null;
    }
}

export class WebmClusterFramer {
    constructor(options = {}) {
        this.maxRetained = options.maxRetained || 240;
        this.maxRetainedBytes = options.maxRetainedBytes || 12 * 1024 * 1024;
        this.reset();
    }

    reset() {
        this.sessionId = Math.random().toString(36).slice(2, 8);
        this.pending = Buffer.alloc(0);
        this.initSegment = null;
        this.recentClusters = []; // [{ durationSec, bytes }]
        this.retainedBytes = 0;
        this.lastClusterAt = 0;
    }

    push(chunk) {
        if (!chunk || chunk.length === 0) return null;
        this.pending = this.pending.length > 0 ? Buffer.concat([this.pending, chunk]) : Buffer.from(chunk);

        let newlyReadyInit = null;
        const clusters = [];

        while (true) {
            const firstIdx = this.pending.indexOf(WEBM_CLUSTER_ID);
            if (firstIdx === -1) {
                if (!this.initSegment && this.pending.length > 262144) {
                    this.pending = Buffer.from(this.pending.subarray(this.pending.length - 65536));
                }
                break;
            }

            if (!this.initSegment) {
                // Validate EBML header [1A 45 DF A3] so orphaned mid-cluster bytes never become an invalid init segment
                const ebmlMagicIdx = this.pending.indexOf(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
                if (ebmlMagicIdx === -1 || ebmlMagicIdx >= firstIdx) {
                    this.pending = Buffer.from(this.pending.subarray(firstIdx + 4));
                    continue;
                }
                this.initSegment = Buffer.from(this.pending.subarray(ebmlMagicIdx, firstIdx));
                this.pending = Buffer.from(this.pending.subarray(firstIdx));
                newlyReadyInit = this.initSegment;
                continue;
            }

            // Look for next Cluster starting after offset 4 so we emit whole Cluster
            const nextIdx = this.pending.indexOf(WEBM_CLUSTER_ID, firstIdx + 4);
            if (nextIdx === -1) {
                break;
            }

            const clusterBuf = Buffer.from(this.pending.subarray(firstIdx, nextIdx));
            this.pending = Buffer.from(this.pending.subarray(nextIdx));

            const now = Date.now();
            const deltaSec = this.lastClusterAt ? Math.min(3.5, Math.max(0.25, (now - this.lastClusterAt) / 1000)) : 0.4;
            this.lastClusterAt = now;

            this.recentClusters.push({
                durationSec: Number(deltaSec.toFixed(3)),
                isKeyframe: detectWebmKeyframe(clusterBuf),
                bytes: clusterBuf
            });
            this.retainedBytes += clusterBuf.length;
            while (
                this.recentClusters.length > 1 &&
                (this.recentClusters.length > this.maxRetained || this.retainedBytes > this.maxRetainedBytes)
            ) {
                const dropped = this.recentClusters.shift();
                this.retainedBytes -= dropped.bytes.length;
            }
            clusters.push(clusterBuf);
        }

        if (!newlyReadyInit && clusters.length === 0) return null;
        return { newlyReadyInit, fragments: clusters };
    }

    getDvrDurationSec() {
        let total = 0;
        for (const c of this.recentClusters) total += c.durationSec || 0.35;
        return total;
    }

    getJoinSnapshot(backSec = 0) {
        if (!this.initSegment) return [];
        const list = [this.initSegment];
        if (backSec > 0 && this.recentClusters.length > 1) {
            let acc = 0;
            const picked = [];
            for (let i = this.recentClusters.length - 1; i >= 0; i--) {
                const c = this.recentClusters[i];
                picked.unshift(c.bytes);
                acc += c.durationSec || 0.35;
                if (acc >= backSec + 1.0) break;
            }
            for (const b of picked) list.push(b);
            return list;
        }
        let startIdx = Math.max(0, this.recentClusters.length - 3);
        const searchStart = this.recentClusters.length >= 2 ? this.recentClusters.length - 2 : this.recentClusters.length - 1;
        let foundKey = false;
        for (let i = searchStart; i >= Math.max(0, this.recentClusters.length - 12); i--) {
            if (this.recentClusters[i]?.isKeyframe) {
                startIdx = i;
                foundKey = true;
                break;
            }
        }
        if (!foundKey && this.recentClusters[this.recentClusters.length - 1]?.isKeyframe) {
            startIdx = this.recentClusters.length - 1;
        }
        const recent = this.recentClusters.slice(startIdx);
        for (const c of recent) list.push(c.bytes);
        return list;
    }

    isHlsReady() { return false; }
    getHlsPlaylist() { return null; }
    getHlsInit() { return null; }
    getHlsSegment() { return null; }
}
