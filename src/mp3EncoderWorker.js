import { Mp3Encoder } from '@breezystack/lamejs';

let encoder = null;
let configuredRate = 44100;
let configuredBitrate = 24;
let decimateByTwo = false;

self.onmessage = (event) => {
    const msg = event.data;
    if (!msg) return;

    if (msg.type === 'init') {
        configuredRate = Number(msg.sampleRate) || 44100;
        configuredBitrate = Number(msg.bitrateKbps) || 24;
        // Downsample 44.1/48 kHz -> 22.05/24 kHz for bitrates <= 32 kbps so MPEG-2 MP3 stays crisp & ultra-low bandwidth
        decimateByTwo = configuredBitrate <= 32 && configuredRate >= 40000;
        const targetRate = decimateByTwo ? Math.round(configuredRate / 2) : configuredRate;
        encoder = new Mp3Encoder(1, targetRate, configuredBitrate);
        self.postMessage({ type: 'ready', sampleRate: targetRate, bitrateKbps: configuredBitrate });
        return;
    }

    if (msg.type === 'encode' && encoder && msg.pcmBuffer) {
        const floatSamples = new Float32Array(msg.pcmBuffer);
        const int16 = decimateByTwo
            ? (() => {
                const outLen = Math.floor(floatSamples.length / 2);
                const out = new Int16Array(outLen);
                for (let i = 0; i < outLen; i++) {
                    const s = Math.max(-1, Math.min(1, (floatSamples[i * 2] + floatSamples[i * 2 + 1]) * 0.5));
                    out[i] = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
                }
                return out;
            })()
            : (() => {
                const out = new Int16Array(floatSamples.length);
                for (let i = 0; i < floatSamples.length; i++) {
                    const s = Math.max(-1, Math.min(1, floatSamples[i]));
                    out[i] = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
                }
                return out;
            })();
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
