/**
 * DCLM OSUN II — Live Video Container Framer (Zero-Transcode Relay Support)
 * Separates Browser MediaRecorder fMP4 (H.264 + AAC) or WebM (VP8/VP9 + Opus) streams into:
 *   1. Initialization Header (ftyp+moov or EBML+Tracks)
 *   2. Atomic Keyframe/Cluster Media Fragments (complete [moof+mdat] pairs or WebM Clusters)
 * So late-joining viewers start decoding smoothly within ~1-2s without container demux errors,
 * and can also consume standard HLS v7 fMP4 playlists on iOS Safari.
 */

const WEBM_CLUSTER_ID = Buffer.from([0x1f, 0x43, 0xb6, 0x75]);

export class Fmp4VideoFramer {
    constructor(options = {}) {
        this.maxRetained = options.maxRetained || 6;
        this.playlistWindow = options.playlistWindow || 4;
        this.reset();
    }

    reset() {
        this.sessionId = Math.random().toString(36).slice(2, 8);
        this.pending = Buffer.alloc(0);
        this.initParts = [];
        this.initSegment = null;
        this.pendingMoof = null;
        this.fragments = []; // [{ seq, durationSec, bytes }]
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
                if (boxType === 'moof') {
                    if (this.initParts.length > 0) {
                        this.initSegment = Buffer.concat(this.initParts);
                        this.initParts = [];
                        newlyReadyInit = this.initSegment;
                    }
                    this.pendingMoof = box;
                } else {
                    this.initParts.push(box);
                }
                continue;
            }

            if (boxType === 'moof') {
                this.pendingMoof = box;
            } else if (boxType === 'mdat' && this.pendingMoof) {
                const fragBytes = Buffer.concat([this.pendingMoof, box]);
                this.pendingMoof = null;

                const now = Date.now();
                const deltaSec = this.lastFragAt ? Math.min(3.5, Math.max(0.4, (now - this.lastFragAt) / 1000)) : 1.0;
                this.lastFragAt = now;

                const entry = {
                    seq: this.nextSeq++,
                    durationSec: Number(deltaSec.toFixed(3)),
                    bytes: fragBytes,
                };
                this.fragments.push(entry);
                while (this.fragments.length > this.maxRetained) {
                    this.fragments.shift();
                }
                emittedFragments.push(entry.bytes);
            }
        }

        if (!newlyReadyInit && emittedFragments.length === 0) return null;
        return { newlyReadyInit, fragments: emittedFragments };
    }

    getJoinSnapshot() {
        if (!this.initSegment) return [];
        const list = [this.initSegment];
        // Replay only the single most recent complete [moof+mdat] fragment for ultra-low ~0.5-1s join latency
        const recent = this.fragments.slice(-1);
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
        this.maxRetained = options.maxRetained || 4;
        this.reset();
    }

    reset() {
        this.sessionId = Math.random().toString(36).slice(2, 8);
        this.pending = Buffer.alloc(0);
        this.initSegment = null;
        this.recentClusters = [];
    }

    push(chunk) {
        if (!chunk || chunk.length === 0) return null;
        this.pending = this.pending.length > 0 ? Buffer.concat([this.pending, chunk]) : Buffer.from(chunk);

        let newlyReadyInit = null;
        const clusters = [];

        while (true) {
            const firstIdx = this.pending.indexOf(WEBM_CLUSTER_ID);
            if (firstIdx === -1) {
                // Haven't hit any cluster yet; keep accumulating EBML header safely up to 256 KB
                if (this.initSegment) {
                    // Already past init, emit tail? No, buffer belongs to ongoing cluster
                } else if (this.pending.length > 262144) {
                    this.pending = Buffer.from(this.pending.subarray(this.pending.length - 65536));
                }
                break;
            }

            if (!this.initSegment) {
                this.initSegment = Buffer.from(this.pending.subarray(0, firstIdx));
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

            this.recentClusters.push(clusterBuf);
            while (this.recentClusters.length > this.maxRetained) {
                this.recentClusters.shift();
            }
            clusters.push(clusterBuf);
        }

        if (!newlyReadyInit && clusters.length === 0) return null;
        return { newlyReadyInit, fragments: clusters };
    }

    getJoinSnapshot() {
        if (!this.initSegment) return [];
        const list = [this.initSegment];
        const recent = this.recentClusters.slice(-2);
        for (const c of recent) list.push(c);
        return list;
    }

    isHlsReady() { return false; }
    getHlsPlaylist() { return null; }
    getHlsInit() { return null; }
    getHlsSegment() { return null; }
}
