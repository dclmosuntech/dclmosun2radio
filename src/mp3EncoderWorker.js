import { Mp3Encoder } from '@breezystack/lamejs';

let encoder = null;
let configuredRate = 44100;
let configuredBitrate = 48;

self.onmessage = (event) => {
    const msg = event.data;
    if (!msg) return;

    if (msg.type === 'init') {
        configuredRate = Number(msg.sampleRate) || 44100;
        configuredBitrate = Number(msg.bitrateKbps) || 48;
        encoder = new Mp3Encoder(1, configuredRate, configuredBitrate);
        self.postMessage({ type: 'ready', sampleRate: configuredRate, bitrateKbps: configuredBitrate });
        return;
    }

    if (msg.type === 'encode' && encoder && msg.pcmBuffer) {
        const floatSamples = new Float32Array(msg.pcmBuffer);
        const int16 = new Int16Array(floatSamples.length);
        for (let i = 0; i < floatSamples.length; i++) {
            const s = Math.max(-1, Math.min(1, floatSamples[i]));
            int16[i] = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
        }
        const mp3Chunk = encoder.encodeBuffer(int16);
        if (mp3Chunk && mp3Chunk.length > 0) {
            const copy = new Uint8Array(mp3Chunk);
            self.postMessage({ type: 'mp3', buffer: copy.buffer }, [copy.buffer]);
        }
        return;
    }

    if (msg.type === 'flush') {
        if (encoder) {
            const tail = encoder.flush();
            if (tail && tail.length > 0) {
                const copy = new Uint8Array(tail);
                self.postMessage({ type: 'mp3', buffer: copy.buffer }, [copy.buffer]);
            }
        }
        encoder = null;
        self.postMessage({ type: 'flushed' });
    }
};
