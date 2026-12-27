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
        this.maxRetained = options.maxRetained || 300;
        this.maxRetainedBytes = options.maxRetainedBytes || 12 * 1024 * 1024;
        this.playlistWindow = options.playlistWindow || 6;
        this.reset();
    }

    reset() {
        this.sessionId = Math.random().toString(36).slice(2, 8);
        this.pending = Buffer.alloc(0);
        this.initParts = [];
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
                const deltaSec = this.lastFragAt ? Math.min(3.5, Math.max(0.25, (now - this.lastFragAt) / 1000)) : 0.4;
                this.lastFragAt = now;

                const entry = {
                    seq: this.nextSeq++,
                    durationSec: Number(deltaSec.toFixed(3)),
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
        // Replay only the single most recent complete [moof+mdat] fragment for ultra-low <0.5s live join latency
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

            const now = Date.now();
            const deltaSec = this.lastClusterAt ? Math.min(3.5, Math.max(0.25, (now - this.lastClusterAt) / 1000)) : 0.4;
            this.lastClusterAt = now;

            this.recentClusters.push({ durationSec: Number(deltaSec.toFixed(3)), bytes: clusterBuf });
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
        const recent = this.recentClusters.slice(-1);
        for (const c of recent) list.push(c.bytes);
        return list;
    }

    isHlsReady() { return false; }
    getHlsPlaylist() { return null; }
    getHlsInit() { return null; }
    getHlsSegment() { return null; }
}
