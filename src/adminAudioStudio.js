// ============================================================================
// DCLM OSUN II — Unified Browser Broadcast Studio, DSP Mixer, Recorder & Telemetry Engine
// Supports:
//  1. Direct Browser Studio Broadcast (Mic / USB Mixer / vMix Cable -> Master DSP -> MP3 Worker -> Relay /ws-ingest)
//  2. Local Studio Monitor (playback + local EQ/Recorder on existing stream URLs)
//  3. YouTube-Studio-style live relay & encoder telemetry
// ============================================================================

export const EQ_BANDS = [
    { id: 'eq31',  freq: 31,    type: 'lowshelf',  label: '31',  unit: 'Hz',  role: 'Sub',      q: 0.707 },
    { id: 'eq63',  freq: 63,    type: 'peaking',   label: '63',  unit: 'Hz',  role: 'Bass',     q: 1.41  },
    { id: 'eq125', freq: 125,   type: 'peaking',   label: '125', unit: 'Hz',  role: 'Punch',    q: 1.41  },
    { id: 'eq250', freq: 250,   type: 'peaking',   label: '250', unit: 'Hz',  role: 'Warmth',   q: 1.41  },
    { id: 'eq500', freq: 500,   type: 'peaking',   label: '500', unit: 'Hz',  role: 'Body',     q: 1.41  },
    { id: 'eq1k',  freq: 1000,  type: 'peaking',   label: '1k',  unit: 'Hz',  role: 'Mid',      q: 1.41  },
    { id: 'eq2k',  freq: 2000,  type: 'peaking',   label: '2k',  unit: 'Hz',  role: 'Vocal',    q: 1.41  },
    { id: 'eq4k',  freq: 4000,  type: 'peaking',   label: '4k',  unit: 'Hz',  role: 'Presence', q: 1.41  },
    { id: 'eq8k',  freq: 8000,  type: 'peaking',   label: '8k',  unit: 'Hz',  role: 'Clarity',  q: 1.41  },
    { id: 'eq16k', freq: 16000, type: 'highshelf', label: '16k', unit: 'Hz',  role: 'Air',      q: 0.707 }
];

export const EQ_PRESETS = {
    flat:    { label: 'Flat',            gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
    sermon:  { label: 'Sermon Clarity',  gains: [-6, -4, -1.5, -2.5, 0, 2.5, 4.5, 5.5, 3.0, 1.5] },
    warm:    { label: 'Warm Pulpit',     gains: [-3, 1.5, 2.5, 2.0, -1.0, 1.5, 3.0, 2.5, 1.0, 0] },
    choir:   { label: 'Choir & Worship', gains: [2.0, 3.5, 2.0, 0.5, -1.0, 1.0, 2.5, 3.5, 4.5, 4.0] },
    crisp:   { label: 'De-Mud / Crisp',  gains: [-8, -5, -3.5, -4.5, -1.5, 1.5, 4.0, 6.0, 4.5, 2.5] },
    crusade: { label: 'Crusade Punch',   gains: [1.5, 3.0, 3.5, -1.5, 0.5, 2.5, 5.0, 5.5, 3.0, 2.0] }
};

export const RECORDING_PROFILES = {
    compact:  { label: 'Ultra-Compact MP3 (~7.2 MB / 1 hr — 16 kbps)',  kbps: 16, bps: 16000, estMbPerHr: 7.2 },
    standard: { label: 'Clear Sermon MP3 (~10.8 MB / 1 hr — 24 kbps)',   kbps: 24, bps: 24000, estMbPerHr: 10.8 },
    balanced: { label: 'HQ Worship MP3 (~14.4 MB / 1 hr — 32 kbps)',     kbps: 32, bps: 32000, estMbPerHr: 14.4 }
};

export const studioAudioState = {
    // Cloud Relay Config
    relayBaseUrl: '',
    relayProbeStatus: '', // 'idle' | 'probing' | 'ready' | 'error'
    relayProbeMessage: '',

    // Browser Studio Capture & Live Broadcast
    audioInputs: [],
    selectedDeviceId: 'default',
    activeInputLabel: '',
    audioProfile: 'music', // 'music' (raw/no noise suppression for mixers/choir) | 'voice'
    broadcastBitrateKbps: 24,
    inputPreviewActive: false,
    broadcastActive: false,
    broadcastConnecting: false,
    broadcastStatusText: 'Browser Studio Idle',
    broadcastError: '',
    broadcastBytesSent: 0,
    broadcastStartedAt: 0,
    headphoneMonitorEnabled: false,

    // Master Broadcast DSP Controls (affects live listeners + recording + spectrum)
    masterVolume: 1.0,
    masterMuted: false,
    preampGain: 1.0,
    pan: 0,
    lowCutEnabled: false,
    lowCutFreq: 85,
    compressorEnabled: true,
    eqEnabled: true,
    eqGains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    activePreset: 'flat',

    // Local Monitor Mode (for listening to remote/external streams)
    monitorActive: false,
    monitorLoading: false,
    monitorStatusText: 'Monitor Stopped',
    monitorError: '',
    corsFallbackActive: false,
    activeStreamUrl: '',
    volume: 0.85,
    muted: false,

    // Recorder State (Real-time MP3 encoder via mp3EncoderWorker)
    recProfile: 'compact', // 'compact' (16kbps ~7.2MB/hr) | 'standard' (24kbps ~10.8MB/hr) | 'balanced' (32kbps ~14.4MB/hr)
    recStatus: 'idle', // 'idle' | 'recording' | 'paused'
    recStartedAt: 0,
    recAccumulatedMs: 0,
    recBytes: 0,
    recMimeType: 'audio/mpeg',
    recTitle: '',
    recUiSync: null,
    recordings: [],

    // Live Telemetry State
    proxyStats: null,
    relayRttMs: null,
    relayReachable: null,
    relayError: '',
    lastPollAt: 0,
    nonStudioUrlHint: false,

    // Runtime Audio & Network Handles
    audioEl: null,
    fallbackAudioEl: null,
    audioCtx: null,
    dspInputNode: null,
    elementSourceNode: null,
    micStream: null,
    micSourceNode: null,
    preampNode: null,
    lowCutNode: null,
    eqNodes: [],
    compressorNode: null,
    panNode: null,
    masterBroadcastGainNode: null,
    analyserNode: null,
    localMonitorGainNode: null,
    recordDestNode: null,
    videoDestNode: null,
    videoSourceNode: null,
    videoAudioActive: false,
    pcmCaptureNode: null,
    pcmSilenceGainNode: null,
    workletModuleLoaded: false,
    mp3Worker: null,
    ingestWs: null,
    ingestAuthConfig: null,
    ingestReconnectTimer: null,
    ingestReconnectAttempts: 0,
    ingestOutageQueue: [],
    ingestOutageQueueBytes: 0,
    ingestFlushQueue: null,
    monitorWatchdogTimer: null,
    mediaRecorder: null,
    recWorker: null,
    recTapNode: null,
    recSilenceGainNode: null,
    recChunks: []
};

export function formatDurationHms(totalSeconds) {
    const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    const hrs = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
}

export function formatBytesCompact(bytes) {
    const n = Math.max(0, Number(bytes) || 0);
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function normalizeRelayBaseUrl(rawUrl) {
    const clean = (rawUrl || '').trim();
    if (!clean) return '';
    try {
        const parsed = new URL(clean);
        parsed.pathname = parsed.pathname.replace(/\/(live|live\.m3u8|status|stats|healthz|ws-live|ws-ingest)\/?$/i, '');
        parsed.pathname = parsed.pathname.replace(/\/+$/, '');
        parsed.search = '';
        parsed.hash = '';
        return parsed.toString().replace(/\/+$/, '');
    } catch (_) {
        return '';
    }
}

export function deriveLiveUrlsFromRelay(relayBaseUrl) {
    const base = normalizeRelayBaseUrl(relayBaseUrl);
    if (!base) return { streamUrl: '', wsUrl: '', statusUrl: '', hlsUrl: '', ingestWsUrl: '' };
    const wsBase = base.replace(/^https/i, 'wss').replace(/^http/i, 'ws');
    return {
        streamUrl: `${base}/live`,
        wsUrl: `${wsBase}/ws-live`,
        statusUrl: `${base}/status`,
        hlsUrl: `${base}/live.m3u8`,
        ingestWsUrl: `${wsBase}/ws-ingest`
    };
}

export function deriveStatusEndpointUrl(streamUrl) {
    const clean = (streamUrl || '').trim();
    if (!clean) return '';
    try {
        const parsed = new URL(clean);
        if (/\/(live|stream|live\.m3u8)\/?$/i.test(parsed.pathname)) {
            parsed.pathname = '/status';
            parsed.search = '';
            return parsed.toString();
        }
        return '';
    } catch (_) {
        return '';
    }
}

export function getAdminNetworkInfo() {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (!conn) {
        return { supported: false, label: 'Browser Standard', downlinkMbps: null, effectiveType: '' };
    }
    const downlink = typeof conn.downlink === 'number' && conn.downlink > 0 ? conn.downlink : null;
    const eff = conn.effectiveType ? String(conn.effectiveType).toUpperCase() : '';
    const label = downlink ? `${downlink} Mbps (${eff || 'Online'})` : (eff || 'Online');
    return { supported: true, label, downlinkMbps: downlink, effectiveType: eff, rtt: conn.rtt || null };
}

function smoothParam(param, targetValue) {
    if (!param) return;
    const ctx = studioAudioState.audioCtx;
    if (ctx && typeof param.setTargetAtTime === 'function') {
        try {
            param.setTargetAtTime(targetValue, ctx.currentTime, 0.015);
            return;
        } catch (_) {}
    }
    param.value = targetValue;
}

function applyCompressorParams(node, enabled) {
    if (!node) return;
    if (enabled) {
        // Gentle broadcast peak limiter after EQ: preserves EQ tonal boosts without crushing volume
        node.threshold.value = -10;
        node.knee.value = 18;
        node.ratio.value = 2.5;
        node.attack.value = 0.008;
        node.release.value = 0.18;
    } else {
        node.threshold.value = 0;
        node.knee.value = 0;
        node.ratio.value = 1;
    }
}

function ensureSharedDspGraph() {
    if (!studioAudioState.audioEl) {
        const el = new Audio();
        el.preload = 'none';
        el.crossOrigin = 'anonymous';
        studioAudioState.audioEl = el;
    }

    if (studioAudioState.audioCtx) return true;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    let ctx;
    try {
        ctx = new AudioCtx({ latencyHint: 'balanced' });
    } catch (_) {
        ctx = new AudioCtx();
    }
    const dspInput = ctx.createGain();
    dspInput.gain.value = 1.0;

    const preamp = ctx.createGain();
    preamp.gain.value = studioAudioState.preampGain;

    const lowCut = ctx.createBiquadFilter();
    lowCut.type = 'highpass';
    lowCut.frequency.value = studioAudioState.lowCutEnabled ? (studioAudioState.lowCutFreq || 85) : 10;
    lowCut.Q.value = 0.707;

    const eqNodes = EQ_BANDS.map((band, idx) => {
        const filter = ctx.createBiquadFilter();
        filter.type = band.type;
        filter.frequency.value = band.freq;
        filter.Q.value = band.q || 1.41;
        filter.gain.value = studioAudioState.eqEnabled ? (studioAudioState.eqGains[idx] || 0) : 0;
        return filter;
    });

    const compressor = ctx.createDynamicsCompressor();
    applyCompressorParams(compressor, studioAudioState.compressorEnabled);

    const panner = ctx.createStereoPanner();
    panner.pan.value = studioAudioState.pan;

    const masterBroadcastGain = ctx.createGain();
    masterBroadcastGain.gain.value = (studioAudioState.inputPreviewActive || studioAudioState.broadcastActive || studioAudioState.videoAudioActive)
        ? (studioAudioState.masterMuted ? 0 : studioAudioState.masterVolume)
        : 1.0;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.78;

    const localMonitorGain = ctx.createGain();
    localMonitorGain.gain.value = 0;

    // Dedicated mono downmix bus into compact MediaStreamDestination so 18-20kbps Opus stays clear & <10MB/hr
    const recordMonoMix = ctx.createGain();
    recordMonoMix.gain.value = 1.0;
    recordMonoMix.channelCount = 1;
    recordMonoMix.channelCountMode = 'explicit';
    recordMonoMix.channelInterpretation = 'speakers';

    const recordDest = ctx.createMediaStreamDestination();
    recordDest.channelCount = 1;
    recordDest.channelCountMode = 'explicit';

    const videoDest = ctx.createMediaStreamDestination();

    // -96 dBFS keep-alive oscillator into videoDest so Chrome AAC/mp4a muxer always clocks frames from t=0ms
    let videoKeepAliveOsc = null;
    try {
        videoKeepAliveOsc = ctx.createOscillator();
        videoKeepAliveOsc.frequency.value = 30;
        const keepAliveGain = ctx.createGain();
        keepAliveGain.gain.value = 0.000015;
        videoKeepAliveOsc.connect(keepAliveGain);
        keepAliveGain.connect(videoDest);
        videoKeepAliveOsc.start();
    } catch (_) {}

    // Wire Master DSP Chain:
    // dspInput -> preamp -> lowCut -> eq[0..9] -> compressor -> panner -> masterBroadcastGain -> [analyser, recordMonoMix->recordDest, videoDest, localMonitor]
    dspInput.connect(preamp);
    preamp.connect(lowCut);

    let chainTail = lowCut;
    for (const node of eqNodes) {
        chainTail.connect(node);
        chainTail = node;
    }
    chainTail.connect(compressor);
    compressor.connect(panner);
    panner.connect(masterBroadcastGain);

    masterBroadcastGain.connect(analyser);
    masterBroadcastGain.connect(recordMonoMix);
    recordMonoMix.connect(recordDest);
    masterBroadcastGain.connect(videoDest);
    analyser.connect(localMonitorGain);
    localMonitorGain.connect(ctx.destination);

    studioAudioState.audioCtx = ctx;
    studioAudioState.dspInputNode = dspInput;
    studioAudioState.preampNode = preamp;
    studioAudioState.lowCutNode = lowCut;
    studioAudioState.eqNodes = eqNodes;
    studioAudioState.compressorNode = compressor;
    studioAudioState.panNode = panner;
    studioAudioState.masterBroadcastGainNode = masterBroadcastGain;
    studioAudioState.analyserNode = analyser;
    studioAudioState.localMonitorGainNode = localMonitorGain;
    studioAudioState.recordDestNode = recordDest;
    studioAudioState.videoDestNode = videoDest;
    studioAudioState.videoKeepAliveOscNode = videoKeepAliveOsc;
    return true;
}

export async function resumeStudioAudioContext() {
    ensureSharedDspGraph();
    const ctx = studioAudioState.audioCtx;
    if (!ctx) return 'unavailable';
    if (ctx.state === 'suspended') {
        try {
            await ctx.resume();
        } catch (_) {}
    }
    return ctx.state;
}

export async function connectExternalAudioStreamToDsp(externalAudioStream) {
    ensureSharedDspGraph();
    const ctx = studioAudioState.audioCtx;
    if (!ctx || !studioAudioState.dspInputNode || !studioAudioState.videoDestNode) {
        return { processedTracks: externalAudioStream ? externalAudioStream.getAudioTracks() : [] };
    }
    if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
    }
    if (studioAudioState.videoSourceNode) {
        try { studioAudioState.videoSourceNode.disconnect(); } catch (_) {}
        studioAudioState.videoSourceNode = null;
    }
    // Keep Video Studio DSP chain clean from any offline Audio Studio microphone stream
    if (!studioAudioState.broadcastActive) {
        if (studioAudioState.micSourceNode) {
            try { studioAudioState.micSourceNode.disconnect(); } catch (_) {}
            studioAudioState.micSourceNode = null;
        }
        if (studioAudioState.micStream) {
            studioAudioState.micStream.getTracks().forEach((t) => t.stop());
            studioAudioState.micStream = null;
        }
        studioAudioState.activeInputLabel = '';
        studioAudioState.inputPreviewActive = false;
    }
    const audioTracks = externalAudioStream?.getAudioTracks() || [];
    if (audioTracks.length === 0) {
        studioAudioState.videoAudioActive = false;
        applySoundSettingsToGraph();
        return { processedTracks: [] };
    }
    audioTracks[0].enabled = true;
    const sourceStream = new MediaStream([audioTracks[0]]);
    const srcNode = ctx.createMediaStreamSource(sourceStream);
    srcNode.connect(studioAudioState.dspInputNode);
    studioAudioState.videoSourceNode = srcNode;
    studioAudioState.videoAudioActive = true;
    applySoundSettingsToGraph();

    // Auto-heal videoDest if an upstream preview stream teardown stopped its singleton track
    const existingDestTracks = studioAudioState.videoDestNode.stream.getAudioTracks();
    if (existingDestTracks.length === 0 || existingDestTracks.some((t) => t.readyState !== 'live')) {
        const freshDest = ctx.createMediaStreamDestination();
        if (studioAudioState.masterBroadcastGainNode) {
            studioAudioState.masterBroadcastGainNode.connect(freshDest);
        }
        try {
            const osc = ctx.createOscillator();
            osc.frequency.value = 30;
            const g = ctx.createGain();
            g.gain.value = 0.000015;
            osc.connect(g);
            g.connect(freshDest);
            osc.start();
            studioAudioState.videoKeepAliveOscNode = osc;
        } catch (_) {}
        studioAudioState.videoDestNode = freshDest;
    }

    const processedTracks = studioAudioState.videoDestNode.stream.getAudioTracks();
    processedTracks.forEach((t) => { t.enabled = true; });
    return {
        processedTracks
    };
}

export function disconnectVideoAudioFromDsp() {
    if (studioAudioState.videoSourceNode) {
        try { studioAudioState.videoSourceNode.disconnect(); } catch (_) {}
        studioAudioState.videoSourceNode = null;
    }
    // Keep Video Studio DSP chain clean from any offline Audio Studio microphone stream
    if (!studioAudioState.broadcastActive) {
        if (studioAudioState.micSourceNode) {
            try { studioAudioState.micSourceNode.disconnect(); } catch (_) {}
            studioAudioState.micSourceNode = null;
        }
        if (studioAudioState.micStream) {
            studioAudioState.micStream.getTracks().forEach((t) => t.stop());
            studioAudioState.micStream = null;
        }
        studioAudioState.activeInputLabel = '';
        studioAudioState.inputPreviewActive = false;
    }
    studioAudioState.videoAudioActive = false;
    applySoundSettingsToGraph();
}

export function applySoundSettingsToGraph() {
    if (studioAudioState.audioCtx?.state === 'suspended') {
        studioAudioState.audioCtx.resume().catch(() => {});
    }
    if (studioAudioState.preampNode) {
        smoothParam(studioAudioState.preampNode.gain, studioAudioState.preampGain);
    }
    if (studioAudioState.lowCutNode) {
        const targetHz = studioAudioState.lowCutEnabled ? (studioAudioState.lowCutFreq || 85) : 10;
        smoothParam(studioAudioState.lowCutNode.frequency, targetHz);
    }
    if (studioAudioState.eqNodes?.length) {
        studioAudioState.eqNodes.forEach((node, idx) => {
            const db = studioAudioState.eqEnabled ? (studioAudioState.eqGains[idx] || 0) : 0;
            smoothParam(node.gain, db);
        });
    }
    if (studioAudioState.compressorNode) {
        applyCompressorParams(studioAudioState.compressorNode, studioAudioState.compressorEnabled);
    }
    if (studioAudioState.panNode) {
        smoothParam(studioAudioState.panNode.pan, studioAudioState.pan);
    }

    const inStudioCapture = studioAudioState.inputPreviewActive || studioAudioState.broadcastActive || studioAudioState.videoAudioActive;
    if (studioAudioState.masterBroadcastGainNode) {
        smoothParam(
            studioAudioState.masterBroadcastGainNode.gain,
            inStudioCapture ? (studioAudioState.masterMuted ? 0 : studioAudioState.masterVolume) : 1.0
        );
    }

    if (studioAudioState.localMonitorGainNode) {
        if (inStudioCapture) {
            // Protect against microphone feedback unless Admin explicitly enables headphone monitoring
            smoothParam(
                studioAudioState.localMonitorGainNode.gain,
                studioAudioState.headphoneMonitorEnabled ? (studioAudioState.muted ? 0 : studioAudioState.volume) : 0
            );
        } else {
            smoothParam(studioAudioState.localMonitorGainNode.gain, studioAudioState.muted ? 0 : studioAudioState.volume);
        }
    }

    if (studioAudioState.corsFallbackActive && studioAudioState.fallbackAudioEl) {
        studioAudioState.fallbackAudioEl.volume = studioAudioState.muted ? 0 : studioAudioState.volume;
        studioAudioState.fallbackAudioEl.muted = studioAudioState.muted;
    }
}

export function setEqBandGain(bandIdx, dbValue) {
    if (bandIdx < 0 || bandIdx >= EQ_BANDS.length) return;
    const clamped = Math.max(-15, Math.min(15, Number(dbValue) || 0));
    studioAudioState.eqGains[bandIdx] = clamped;
    studioAudioState.activePreset = 'custom';
    studioAudioState.eqEnabled = true;
    applySoundSettingsToGraph();
}

export function setEqEnabled(enabled) {
    studioAudioState.eqEnabled = Boolean(enabled);
    applySoundSettingsToGraph();
}

export function applyEqPreset(presetKey) {
    const preset = EQ_PRESETS[presetKey] || EQ_PRESETS.flat;
    studioAudioState.activePreset = presetKey in EQ_PRESETS ? presetKey : 'flat';
    studioAudioState.eqEnabled = true;
    preset.gains.forEach((db, idx) => {
        studioAudioState.eqGains[idx] = db;
    });
    applySoundSettingsToGraph();
}

export function computeEqCurveDb(freqs) {
    const totalDb = new Float32Array(freqs.length);
    const sr = studioAudioState.audioCtx?.sampleRate || 44100;

    if (studioAudioState.eqNodes?.length === EQ_BANDS.length) {
        const mag = new Float32Array(freqs.length);
        const phase = new Float32Array(freqs.length);
        const linear = new Float32Array(freqs.length).fill(1);

        if (studioAudioState.lowCutNode) {
            studioAudioState.lowCutNode.getFrequencyResponse(freqs, mag, phase);
            for (let i = 0; i < freqs.length; i++) linear[i] *= mag[i];
        }
        for (const node of studioAudioState.eqNodes) {
            node.getFrequencyResponse(freqs, mag, phase);
            for (let i = 0; i < freqs.length; i++) linear[i] *= mag[i];
        }
        for (let i = 0; i < freqs.length; i++) {
            totalDb[i] = 20 * Math.log10(Math.max(1e-4, linear[i]));
        }
        return totalDb;
    }

    const evalBandDb = (f, type, fc, q, gainDb) => {
        if (type === 'highpass') {
            if (fc <= 15) return 0;
            const r = f / fc;
            const magSq = (r ** 4) / (((1 - r * r) ** 2) + (r * r) / (q * q));
            return 10 * Math.log10(Math.max(1e-6, magSq));
        }
        if (Math.abs(gainDb) < 0.01) return 0;
        const w0 = (2 * Math.PI * fc) / sr;
        const w = (2 * Math.PI * f) / sr;
        const A = 10 ** (gainDb / 40);
        const alpha = Math.sin(w0) / (2 * q);
        const cosW0 = Math.cos(w0);
        let b0, b1, b2, a0, a1, a2;
        if (type === 'peaking') {
            b0 = 1 + alpha * A; b1 = -2 * cosW0; b2 = 1 - alpha * A;
            a0 = 1 + alpha / A; a1 = -2 * cosW0; a2 = 1 - alpha / A;
        } else if (type === 'lowshelf') {
            const s = 2 * Math.sqrt(A) * alpha;
            b0 = A * ((A + 1) - (A - 1) * cosW0 + s);
            b1 = 2 * A * ((A - 1) - (A + 1) * cosW0);
            b2 = A * ((A + 1) - (A - 1) * cosW0 - s);
            a0 = (A + 1) + (A - 1) * cosW0 + s;
            a1 = -2 * ((A - 1) + (A + 1) * cosW0);
            a2 = (A + 1) + (A - 1) * cosW0 - s;
        } else {
            const s = 2 * Math.sqrt(A) * alpha;
            b0 = A * ((A + 1) + (A - 1) * cosW0 + s);
            b1 = -2 * A * ((A - 1) + (A + 1) * cosW0);
            b2 = A * ((A + 1) + (A - 1) * cosW0 - s);
            a0 = (A + 1) - (A - 1) * cosW0 + s;
            a1 = 2 * ((A - 1) - (A + 1) * cosW0);
            a2 = (A + 1) - (A - 1) * cosW0 - s;
        }
        const cw = Math.cos(w), sw = Math.sin(w), c2w = Math.cos(2 * w), s2w = Math.sin(2 * w);
        const nr = b0 + b1 * cw + b2 * c2w, ni = -(b1 * sw + b2 * s2w);
        const dr = a0 + a1 * cw + a2 * c2w, di = -(a1 * sw + a2 * s2w);
        return 10 * Math.log10(Math.max(1e-8, (nr * nr + ni * ni) / (dr * dr + di * di)));
    };

    const hpfHz = studioAudioState.lowCutEnabled ? (studioAudioState.lowCutFreq || 85) : 10;
    for (let i = 0; i < freqs.length; i++) {
        let sum = evalBandDb(freqs[i], 'highpass', hpfHz, 0.707, 0);
        if (studioAudioState.eqEnabled) {
            for (let b = 0; b < EQ_BANDS.length; b++) {
                const band = EQ_BANDS[b];
                sum += evalBandDb(freqs[i], band.type, band.freq, band.q, studioAudioState.eqGains[b] || 0);
            }
        }
        totalDb[i] = sum;
    }
    return totalDb;
}

// ── Browser Audio Input Discovery & Direct Studio Broadcast ──

export async function refreshAudioInputDevices(requestPermission = false) {
    if (!navigator.mediaDevices?.enumerateDevices) {
        studioAudioState.broadcastError = 'This browser does not support audio input selection (requires HTTPS & modern Chrome/Edge/Safari).';
        return [];
    }

    if (requestPermission && navigator.mediaDevices.getUserMedia) {
        let tempStream = null;
        try {
            tempStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } finally {
            tempStream?.getTracks().forEach((t) => t.stop());
        }
        // Let Windows USB/virtual audio drivers finish releasing the temp handle
        await new Promise((r) => setTimeout(r, 140));
    }

    const devices = await navigator.mediaDevices.enumerateDevices();
    const rawAudios = devices.filter((d) => d.kind === 'audioinput');
    const physicalInputs = rawAudios.filter(
        (d) => Boolean(d.deviceId) && d.deviceId !== 'default' && d.deviceId !== 'communications'
    );
    const hasNonEmptyIds = rawAudios.some((d) => Boolean(d.deviceId));
    const filtered = physicalInputs.length > 0
        ? physicalInputs
        : (hasNonEmptyIds ? rawAudios.filter((d) => Boolean(d.deviceId)) : rawAudios);

    const inputs = filtered.map((d, idx) => ({
        deviceId: d.deviceId || '',
        label: d.label || `Audio Input ${idx + 1} (Tap "Detect Inputs" to show name)`
    }));
    studioAudioState.audioInputs = inputs;

    const validInputs = inputs.filter((i) => Boolean(i.deviceId));
    if (validInputs.length > 0) {
        if (!validInputs.some((i) => i.deviceId === studioAudioState.selectedDeviceId)) {
            // Prefer external/line-in/mixer devices over built-in laptop array when picking initial default
            const preferredExternal = validInputs.find((i) =>
                /mixer|line|usb|scarlett|behringer|focusrite|vmix|cable|virtual|interface|aux/i.test(i.label)
            );
            studioAudioState.selectedDeviceId = (preferredExternal || validInputs[0]).deviceId;
        }
    } else if (!studioAudioState.selectedDeviceId) {
        studioAudioState.selectedDeviceId = 'default';
    }
    return inputs;
}

function verifyStrictAudioMatch(stream, expectedDeviceId, expectedLabel) {
    const track = stream?.getAudioTracks?.()[0];
    if (!track) {
        return { ok: false, reason: `No active audio track returned for "${expectedLabel}".` };
    }
    const settingsId = track.getSettings?.()?.deviceId || '';
    if (expectedDeviceId && settingsId && settingsId !== expectedDeviceId) {
        return {
            ok: false,
            reason: `Browser returned "${track.label || 'System Microphone'}" instead of "${expectedLabel}".`
        };
    }
    const expLower = String(expectedLabel || '').toLowerCase();
    const gotLower = String(track.label || '').toLowerCase();
    const expExplicitExternal = /mixer|line|usb|vmix|cable|virtual|scarlett|behringer|interface/i.test(expLower);
    const gotBuiltInAlias = /^(default|communications)\s*-\s*/i.test(gotLower) || (/microphone array|internal mic/i.test(gotLower) && !expLower.includes('microphone array'));
    if (expExplicitExternal && gotBuiltInAlias && !settingsId) {
        return {
            ok: false,
            reason: `Browser fell back to "${track.label}" instead of "${expectedLabel}".`
        };
    }
    return { ok: true, track };
}

async function openSelectedMicCapture(deviceId, audioProfile) {
    if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone / Mixer input requires HTTPS in a modern browser.');
    }

    ensureSharedDspGraph();
    if (studioAudioState.audioCtx?.state === 'suspended') {
        await studioAudioState.audioCtx.resume();
    }

    // Disconnect ALL other competing audio sources from shared dspInputNode so System Mic never mixes in
    if (studioAudioState.monitorActive) {
        stopStudioMonitor();
    }
    if (studioAudioState.elementSourceNode) {
        try { studioAudioState.elementSourceNode.disconnect(); } catch (_) {}
    }
    if (studioAudioState.videoSourceNode) {
        try { studioAudioState.videoSourceNode.disconnect(); } catch (_) {}
        studioAudioState.videoSourceNode = null;
        studioAudioState.videoAudioActive = false;
    }

    const hadPriorMic = Boolean(studioAudioState.micStream || studioAudioState.micSourceNode);
    if (studioAudioState.micSourceNode) {
        try { studioAudioState.micSourceNode.disconnect(); } catch (_) {}
        studioAudioState.micSourceNode = null;
    }
    if (studioAudioState.micStream) {
        studioAudioState.micStream.getTracks().forEach((t) => t.stop());
        studioAudioState.micStream = null;
    }
    studioAudioState.activeInputLabel = '';
    if (hadPriorMic) {
        await new Promise((r) => setTimeout(r, 120));
    }

    const isVoice = audioProfile === 'voice';
    // Omit rigid channelCount:2 / sampleRate:44100 so Windows USB mixers & mono interfaces at native 48kHz open cleanly
    const baseConstraints = {
        echoCancellation: isVoice,
        noiseSuppression: isVoice,
        autoGainControl: false
    };

    const explicitSelected = Boolean(deviceId && deviceId !== 'default' && deviceId !== 'communications' && deviceId !== '');
    const selectedLabel = studioAudioState.audioInputs.find((d) => d.deviceId === deviceId)?.label || 'Selected Audio Input';

    let stream = null;
    if (explicitSelected) {
        const attempts = [
            { ...baseConstraints, deviceId: { exact: deviceId } },
            // Retry exact selected hardware device WITHOUT WebRTC processing hints if driver rejects DSP flags
            { deviceId: { exact: deviceId } }
        ];
        let lastErr = null;
        for (const audioConstraint of attempts) {
            try {
                const candidate = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint, video: false });
                const check = verifyStrictAudioMatch(candidate, deviceId, selectedLabel);
                if (check.ok) {
                    stream = candidate;
                    break;
                }
                candidate.getTracks().forEach((t) => t.stop());
                lastErr = new Error(check.reason);
            } catch (err) {
                lastErr = err;
            }
        }
        if (!stream) {
            studioAudioState.inputPreviewActive = false;
            const errMsg = lastErr?.message || lastErr?.name || 'Device unavailable';
            throw new Error(
                `Could not open "${selectedLabel}" (${errMsg}). System Mic fallback was blocked so unwanted room noise cannot mix into your stream. Check cable/USB connection and click Detect Inputs.`
            );
        }
    } else {
        try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: baseConstraints, video: false });
        } catch (_) {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        }
    }

    const activeTrack = stream.getAudioTracks()[0];
    const openedSettingsId = activeTrack?.getSettings?.()?.deviceId || '';
    const openedLabel = activeTrack?.label || selectedLabel;

    await refreshAudioInputDevices(false).catch(() => {});
    if (openedSettingsId) {
        studioAudioState.selectedDeviceId = openedSettingsId;
    }

    const ctx = studioAudioState.audioCtx;
    const micSource = ctx.createMediaStreamSource(stream);
    micSource.connect(studioAudioState.dspInputNode);

    studioAudioState.micStream = stream;
    studioAudioState.micSourceNode = micSource;
    studioAudioState.activeInputLabel = openedLabel;
    studioAudioState.inputPreviewActive = true;
    applySoundSettingsToGraph();
    return stream;
}

async function createPcmMonoTapNode(ctx, sourceNode, onMonoSamples) {
    const silenceSink = ctx.createGain();
    silenceSink.gain.value = 0;
    silenceSink.connect(ctx.destination);

    // Prefer crisp AudioWorklet off main thread; fallback cleanly to ScriptProcessorNode if CSP/browser restricts blob worklet
    if (ctx.audioWorklet) {
        try {
            if (!studioAudioState.workletModuleLoaded) {
                const processorCode = `
                    class BroadcastTapProcessor extends AudioWorkletProcessor {
                        constructor() {
                            super();
                            this._acc = new Float32Array(1152);
                            this._idx = 0;
                        }
                        process(inputs) {
                            const input = inputs[0];
                            if (!input || input.length === 0) return true;
                            const ch0 = input[0];
                            const ch1 = input.length > 1 ? input[1] : null;
                            if (!ch0) return true;
                            for (let i = 0; i < ch0.length; i++) {
                                const sample = ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i];
                                this._acc[this._idx++] = sample;
                                if (this._idx >= this._acc.length) {
                                    const out = this._acc.slice();
                                    this.port.postMessage(out.buffer, [out.buffer]);
                                    this._idx = 0;
                                }
                            }
                            return true;
                        }
                    }
                    registerProcessor('dclm-broadcast-tap', BroadcastTapProcessor);
                `;
                const blobUrl = URL.createObjectURL(new Blob([processorCode], { type: 'application/javascript' }));
                await ctx.audioWorklet.addModule(blobUrl);
                URL.revokeObjectURL(blobUrl);
                studioAudioState.workletModuleLoaded = true;
            }
            const workletNode = new AudioWorkletNode(ctx, 'dclm-broadcast-tap', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 2 });
            workletNode.port.onmessage = (ev) => {
                if (ev.data) onMonoSamples(new Float32Array(ev.data));
            };
            sourceNode.connect(workletNode);
            workletNode.connect(silenceSink);
            return { tapNode: workletNode, silenceSink };
        } catch (err) {
            console.warn('[StudioDSP] AudioWorklet unavailable, using ScriptProcessor fallback:', err?.message);
        }
    }

    const scriptNode = ctx.createScriptProcessor(2048, 2, 1);
    scriptNode.onaudioprocess = (ev) => {
        const ch0 = ev.inputBuffer.getChannelData(0);
        const ch1 = ev.inputBuffer.numberOfChannels > 1 ? ev.inputBuffer.getChannelData(1) : null;
        const mono = new Float32Array(ch0.length);
        for (let i = 0; i < ch0.length; i++) {
            mono[i] = ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i];
        }
        onMonoSamples(mono);
    };
    sourceNode.connect(scriptNode);
    scriptNode.connect(silenceSink);
    return { tapNode: scriptNode, silenceSink };
}

async function attachPcmTapAndEncoder(bitrateKbps, onEncodedMp3Chunk) {
    const ctx = studioAudioState.audioCtx;
    const sampleRate = ctx.sampleRate || 44100;

    if (studioAudioState.mp3Worker) {
        try { studioAudioState.mp3Worker.terminate(); } catch (_) {}
    }
    const worker = new Worker(new URL('./mp3EncoderWorker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (ev) => {
        if (ev.data?.type === 'mp3' && ev.data.buffer) {
            onEncodedMp3Chunk(ev.data.buffer);
        }
    };
    worker.postMessage({ type: 'init', sampleRate, bitrateKbps });
    studioAudioState.mp3Worker = worker;

    const handleFloatMono = (monoSamples) => {
        if (!studioAudioState.broadcastActive || !studioAudioState.mp3Worker) return;
        const copy = new Float32Array(monoSamples);
        studioAudioState.mp3Worker.postMessage({ type: 'encode', pcmBuffer: copy.buffer }, [copy.buffer]);
    };

    if (studioAudioState.pcmCaptureNode) {
        try { studioAudioState.pcmCaptureNode.disconnect(); } catch (_) {}
        studioAudioState.pcmCaptureNode = null;
    }
    if (studioAudioState.pcmSilenceGainNode) {
        try { studioAudioState.pcmSilenceGainNode.disconnect(); } catch (_) {}
        studioAudioState.pcmSilenceGainNode = null;
    }

    const { tapNode, silenceSink } = await createPcmMonoTapNode(
        ctx,
        studioAudioState.masterBroadcastGainNode,
        handleFloatMono
    );
    studioAudioState.pcmCaptureNode = tapNode;
    studioAudioState.pcmSilenceGainNode = silenceSink;
}

export async function startInputPreviewTest(deviceId, audioProfile, onUiSync) {
    studioAudioState.broadcastError = '';
    studioAudioState.selectedDeviceId = deviceId || studioAudioState.selectedDeviceId;
    studioAudioState.audioProfile = audioProfile || studioAudioState.audioProfile;
    try {
        await openSelectedMicCapture(studioAudioState.selectedDeviceId, studioAudioState.audioProfile);
        if (!studioAudioState.broadcastActive) {
            studioAudioState.broadcastStatusText = 'Input Tested Locally (Not Live Yet — Adjust EQ & Gain)';
        }
        if (onUiSync) onUiSync();
        return true;
    } catch (err) {
        studioAudioState.broadcastError = err?.message || 'Could not access audio input device.';
        if (!studioAudioState.broadcastActive) {
            studioAudioState.inputPreviewActive = false;
            studioAudioState.broadcastStatusText = 'Input Error (System Mic Blocked)';
        }
        if (onUiSync) onUiSync();
        return false;
    }
}

export async function probeRelayHealth(relayBaseUrl) {
    const clean = normalizeRelayBaseUrl(relayBaseUrl);
    if (!clean) {
        studioAudioState.relayProbeStatus = 'error';
        studioAudioState.relayProbeMessage = 'Enter a valid https://... Relay URL first.';
        return { ok: false };
    }
    studioAudioState.relayProbeStatus = 'probing';
    studioAudioState.relayProbeMessage = 'Waking & verifying cloud relay...';

    const t0 = performance.now();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 45000); // Generous for Render cold start (~30-40s)
    try {
        const res = await fetch(`${clean}/healthz`, { cache: 'no-store', signal: ctrl.signal });
        const rtt = Math.round(performance.now() - t0);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        studioAudioState.relayProbeStatus = 'ready';
        studioAudioState.relayProbeMessage = `Relay Online (${rtt} ms${json.browserIngestSupported ? ' • Browser Broadcast Ready' : ''})`;
        return { ok: true, rtt, data: json };
    } catch (err) {
        studioAudioState.relayProbeStatus = 'error';
        studioAudioState.relayProbeMessage = err?.name === 'AbortError'
            ? 'Relay timed out waking up (>45s). Click Check again.'
            : `Cannot reach relay: ${err?.message || 'Network error'}`;
        return { ok: false };
    } finally {
        clearTimeout(timer);
    }
}

function openIngestWebSocket({ ingestWsUrl, adminAuth, sampleRate, bitrateKbps, onTelemetry, onUiSync }) {
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(ingestWsUrl);
        ws.binaryType = 'arraybuffer';
        let settled = false;

        const connectTimeout = setTimeout(() => {
            if (!settled) {
                settled = true;
                try { ws.close(); } catch (_) {}
                reject(new Error('Relay ingest handshake timed out. Check Cloud Relay URL.'));
            }
        }, 20000);

        ws.onopen = () => {
            ws.send(JSON.stringify({
                type: 'auth',
                uid: adminAuth.uid,
                code: adminAuth.codeUsed,
                phone: adminAuth.phone,
                hostName: `${adminAuth.firstName || ''} ${adminAuth.lastName || ''}`.trim() || 'Admin Web Studio',
                bitrateKbps,
                sampleRate,
                channels: 1
            }));
        };

        ws.onmessage = (ev) => {
            if (typeof ev.data !== 'string') return;
            let msg;
            try { msg = JSON.parse(ev.data); } catch (_) { return; }
            if (msg.type === 'ready') {
                clearTimeout(connectTimeout);
                settled = true;
                if (msg.stats) {
                    studioAudioState.proxyStats = msg.stats;
                    studioAudioState.relayReachable = true;
                }
                resolve(ws);
            } else if (msg.type === 'telemetry' && msg.stats) {
                studioAudioState.proxyStats = msg.stats;
                studioAudioState.relayReachable = true;
                studioAudioState.lastPollAt = Date.now();
                if (onTelemetry) onTelemetry(msg.stats);
            } else if (msg.type === 'error') {
                clearTimeout(connectTimeout);
                const err = new Error(msg.message || 'Relay rejected studio credentials.');
                if (!settled) {
                    settled = true;
                    reject(err);
                } else {
                    studioAudioState.broadcastError = err.message;
                    if (onUiSync) onUiSync();
                }
            }
        };

        ws.onclose = (ev) => {
            clearTimeout(connectTimeout);
            if (!settled) {
                settled = true;
                reject(new Error(ev.reason || `Relay connection closed (${ev.code})`));
                return;
            }
            if (studioAudioState.ingestWs === ws) {
                studioAudioState.ingestWs = null;
            }
            // Unexpected drop while broadcast is active -> keep retrying across relay's 25s grace window
            if (studioAudioState.broadcastActive && ev.code !== 1000) {
                const scheduleRetry = () => {
                    if (!studioAudioState.broadcastActive || !studioAudioState.ingestAuthConfig) return;
                    studioAudioState.broadcastStatusText = 'Network blip — reconnecting studio stream...';
                    if (onUiSync) onUiSync();
                    if (studioAudioState.ingestReconnectTimer) clearTimeout(studioAudioState.ingestReconnectTimer);
                    const attempt = studioAudioState.ingestReconnectAttempts || 0;
                    const retryDelayMs = attempt === 0 ? 450 : (attempt === 1 ? 1000 : (attempt === 2 ? 2000 : 3500));
                    studioAudioState.ingestReconnectAttempts = Math.min(12, attempt + 1);
                    studioAudioState.ingestReconnectTimer = setTimeout(async () => {
                        if (!studioAudioState.broadcastActive || !studioAudioState.ingestAuthConfig) return;
                        try {
                            const freshWs = await openIngestWebSocket(studioAudioState.ingestAuthConfig);
                            studioAudioState.ingestWs = freshWs;
                            studioAudioState.ingestReconnectAttempts = 0;
                            studioAudioState.broadcastStatusText = 'LIVE FROM BROWSER STUDIO';
                            studioAudioState.broadcastError = '';
                            if (typeof studioAudioState.ingestFlushQueue === 'function') {
                                studioAudioState.ingestFlushQueue();
                            }
                            if (onUiSync) onUiSync();
                        } catch (reErr) {
                            studioAudioState.broadcastError = `Reconnecting: ${reErr.message}`;
                            if (onUiSync) onUiSync();
                            scheduleRetry();
                        }
                    }, retryDelayMs);
                };
                scheduleRetry();
            }
        };

        ws.onerror = () => {
            if (!settled) {
                clearTimeout(connectTimeout);
                settled = true;
                reject(new Error('Could not open WebSocket to Cloud Relay.'));
            }
        };
    });
}

export async function startBrowserBroadcast({
    relayBaseUrl,
    deviceId,
    audioProfile,
    bitrateKbps,
    adminAuth,
    onTelemetry,
    onUiSync
}) {
    const urls = deriveLiveUrlsFromRelay(relayBaseUrl);
    if (!urls.ingestWsUrl) {
        studioAudioState.broadcastError = 'Please enter a valid Cloud Relay URL (e.g. https://dclm-radio-relay.onrender.com).';
        if (onUiSync) onUiSync();
        return null;
    }

    studioAudioState.broadcastConnecting = true;
    studioAudioState.broadcastError = '';
    studioAudioState.broadcastStatusText = 'Opening audio input & waking Cloud Relay...';
    studioAudioState.selectedDeviceId = deviceId || studioAudioState.selectedDeviceId;
    studioAudioState.audioProfile = audioProfile || studioAudioState.audioProfile;
    studioAudioState.broadcastBitrateKbps = Number(bitrateKbps) || 24;
    if (onUiSync) onUiSync();

    try {
        // 1. Capture mic/mixer into DSP chain
        await openSelectedMicCapture(studioAudioState.selectedDeviceId, studioAudioState.audioProfile);

        // 2. Wake Render relay over HTTP first if it was sleeping
        const probe = await probeRelayHealth(relayBaseUrl);
        if (!probe.ok) {
            throw new Error(studioAudioState.relayProbeMessage || 'Cloud Relay could not be reached.');
        }

        // 3. Connect authenticated ingest WebSocket
        const rawSampleRate = studioAudioState.audioCtx?.sampleRate || 44100;
        const encodedSampleRate = (studioAudioState.broadcastBitrateKbps <= 32 && rawSampleRate >= 40000)
            ? Math.round(rawSampleRate / 2)
            : rawSampleRate;
        const ingestConfig = {
            ingestWsUrl: urls.ingestWsUrl,
            adminAuth,
            sampleRate: encodedSampleRate,
            bitrateKbps: studioAudioState.broadcastBitrateKbps,
            onTelemetry,
            onUiSync
        };
        studioAudioState.ingestAuthConfig = ingestConfig;
        const ws = await openIngestWebSocket(ingestConfig);
        studioAudioState.ingestWs = ws;

        // 4. Start Master DSP -> MP3 Web Worker -> Batched Zero-Drop WebSocket Uplink
        studioAudioState.broadcastActive = true;
        studioAudioState.broadcastConnecting = false;
        studioAudioState.broadcastBytesSent = 0;
        studioAudioState.broadcastStartedAt = Date.now();
        studioAudioState.ingestReconnectAttempts = 0;
        studioAudioState.ingestOutageQueue = [];
        studioAudioState.ingestOutageQueueBytes = 0;
        studioAudioState.broadcastStatusText = 'LIVE FROM BROWSER STUDIO';
        applySoundSettingsToGraph();

        const MAX_OUTAGE_QUEUE_BYTES = 65536; // ~21s outage cushion at 24 kbps
        const MAX_WS_SEND_BACKLOG = 32768;    // ~10.9s TCP send cushion before trimming drift
        const SEVERE_WS_CONGESTION = 65536;   // Recycle stalled TCP upload socket
        let frameAcc = [];
        let frameAccBytes = 0;
        let flushTimer = null;
        let congestionHighSince = 0;

        const pushToOutageQueue = (u8) => {
            studioAudioState.ingestOutageQueue.push(u8);
            studioAudioState.ingestOutageQueueBytes += u8.byteLength;
            while (studioAudioState.ingestOutageQueueBytes > MAX_OUTAGE_QUEUE_BYTES && studioAudioState.ingestOutageQueue.length > 1) {
                const dropped = studioAudioState.ingestOutageQueue.shift();
                studioAudioState.ingestOutageQueueBytes -= dropped.byteLength;
            }
        };

        const drainOutageQueue = () => {
            const sock = studioAudioState.ingestWs;
            if (!studioAudioState.broadcastActive || !sock || sock.readyState !== 1) return;
            while (studioAudioState.ingestOutageQueue.length > 0 && sock.bufferedAmount < MAX_WS_SEND_BACKLOG) {
                const nextBuf = studioAudioState.ingestOutageQueue.shift();
                studioAudioState.ingestOutageQueueBytes -= nextBuf.byteLength;
                sock.send(nextBuf);
                studioAudioState.broadcastBytesSent += nextBuf.byteLength;
            }
        };

        const flushFrameBatch = () => {
            if (flushTimer) {
                clearTimeout(flushTimer);
                flushTimer = null;
            }
            if (frameAcc.length === 0) return;
            let payload;
            if (frameAcc.length === 1) {
                payload = frameAcc[0];
            } else {
                payload = new Uint8Array(frameAccBytes);
                let offset = 0;
                for (const part of frameAcc) {
                    payload.set(part, offset);
                    offset += part.byteLength;
                }
            }
            frameAcc = [];
            frameAccBytes = 0;

            const sock = studioAudioState.ingestWs;
            if (!studioAudioState.broadcastActive) return;

            if (sock && sock.readyState === 1) {
                if (sock.bufferedAmount > SEVERE_WS_CONGESTION) {
                    if (!congestionHighSince) congestionHighSince = Date.now();
                    if (Date.now() - congestionHighSince > 3500) {
                        congestionHighSince = 0;
                        pushToOutageQueue(payload);
                        try { sock.close(4009, 'Reset congested uplink'); } catch (_) {}
                        return;
                    }
                } else {
                    congestionHighSince = 0;
                }

                drainOutageQueue();
                if (sock.bufferedAmount < MAX_WS_SEND_BACKLOG && studioAudioState.ingestOutageQueue.length === 0) {
                    sock.send(payload);
                    studioAudioState.broadcastBytesSent += payload.byteLength;
                } else {
                    pushToOutageQueue(payload);
                }
            } else {
                pushToOutageQueue(payload);
            }
        };

        studioAudioState.ingestFlushQueue = () => {
            flushFrameBatch();
            drainOutageQueue();
        };

        await attachPcmTapAndEncoder(studioAudioState.broadcastBitrateKbps, (mp3ArrayBuffer) => {
            if (!studioAudioState.broadcastActive) return;
            const part = new Uint8Array(mp3ArrayBuffer);
            if (!part.byteLength) return;
            frameAcc.push(part);
            frameAccBytes += part.byteLength;
            if (frameAcc.length >= 3 || frameAccBytes >= 512) {
                flushFrameBatch();
            } else if (!flushTimer) {
                flushTimer = setTimeout(flushFrameBatch, 85);
            }
        });

        if (onUiSync) onUiSync();
        return urls;
    } catch (err) {
        studioAudioState.broadcastConnecting = false;
        studioAudioState.broadcastActive = false;
        studioAudioState.broadcastError = err?.message || 'Could not start browser broadcast.';
        studioAudioState.broadcastStatusText = studioAudioState.inputPreviewActive ? 'Input Active (Offline)' : 'Browser Studio Idle';
        if (studioAudioState.ingestWs) {
            try { studioAudioState.ingestWs.close(); } catch (_) {}
            studioAudioState.ingestWs = null;
        }
        if (onUiSync) onUiSync();
        return null;
    }
}

export function stopBrowserBroadcast(onUiSync, { keepInputTest = false } = {}) {
    if (studioAudioState.ingestReconnectTimer) {
        clearTimeout(studioAudioState.ingestReconnectTimer);
        studioAudioState.ingestReconnectTimer = null;
    }
    studioAudioState.broadcastActive = false;
    studioAudioState.broadcastConnecting = false;
    studioAudioState.ingestAuthConfig = null;
    studioAudioState.ingestReconnectAttempts = 0;
    studioAudioState.ingestOutageQueue = [];
    studioAudioState.ingestOutageQueueBytes = 0;
    studioAudioState.ingestFlushQueue = null;

    if (studioAudioState.mp3Worker) {
        try {
            studioAudioState.mp3Worker.postMessage({ type: 'flush' });
            const w = studioAudioState.mp3Worker;
            setTimeout(() => { try { w.terminate(); } catch (_) {} }, 250);
        } catch (_) {}
        studioAudioState.mp3Worker = null;
    }

    if (studioAudioState.pcmCaptureNode) {
        try { studioAudioState.pcmCaptureNode.disconnect(); } catch (_) {}
        studioAudioState.pcmCaptureNode = null;
    }
    if (studioAudioState.pcmSilenceGainNode) {
        try { studioAudioState.pcmSilenceGainNode.disconnect(); } catch (_) {}
        studioAudioState.pcmSilenceGainNode = null;
    }

    if (studioAudioState.ingestWs) {
        try {
            if (studioAudioState.ingestWs.readyState === 1) {
                studioAudioState.ingestWs.send(JSON.stringify({ type: 'stop' }));
            }
            studioAudioState.ingestWs.close(1000, 'admin-stop');
        } catch (_) {}
        studioAudioState.ingestWs = null;
    }

    if (!keepInputTest) {
        if (studioAudioState.micSourceNode) {
            try { studioAudioState.micSourceNode.disconnect(); } catch (_) {}
            studioAudioState.micSourceNode = null;
        }
        if (studioAudioState.micStream) {
            studioAudioState.micStream.getTracks().forEach((t) => t.stop());
            studioAudioState.micStream = null;
        }
        studioAudioState.activeInputLabel = '';
        studioAudioState.inputPreviewActive = false;
        studioAudioState.broadcastStatusText = 'Browser Studio Idle';
    } else {
        studioAudioState.broadcastStatusText = 'Input Tested Locally (Stream Stopped)';
    }

    applySoundSettingsToGraph();
    if (onUiSync) onUiSync();
}

// ── Remote Stream Monitor Mode ──

export async function startStudioMonitor(streamUrl, onUiSync) {
    if (studioAudioState.broadcastActive || studioAudioState.inputPreviewActive) {
        studioAudioState.monitorError = 'Stop Browser Audio Input first — use the Headphone Monitor switch during live browser broadcasting.';
        if (onUiSync) onUiSync();
        return false;
    }

    const targetUrl = (streamUrl || '').trim();
    if (!targetUrl) {
        studioAudioState.monitorError = 'No Audio Stream URL available to monitor yet.';
        if (onUiSync) onUiSync();
        return false;
    }

    studioAudioState.monitorLoading = true;
    studioAudioState.monitorError = '';
    studioAudioState.corsFallbackActive = false;
    studioAudioState.monitorStatusText = 'Connecting DSP monitor...';
    if (onUiSync) onUiSync();

    try {
        if (studioAudioState.fallbackAudioEl) {
            try {
                studioAudioState.fallbackAudioEl.pause();
                studioAudioState.fallbackAudioEl.removeAttribute('src');
            } catch (_) {}
        }

        const hasGraph = ensureSharedDspGraph();
        const el = studioAudioState.audioEl;
        el.pause();
        el.crossOrigin = 'anonymous';
        const sep = targetUrl.includes('?') ? '&' : '?';
        el.src = `${targetUrl}${sep}studio_mon=${Date.now()}`;
        studioAudioState.activeStreamUrl = targetUrl;

        if (hasGraph) {
            if (!studioAudioState.elementSourceNode) {
                studioAudioState.elementSourceNode = studioAudioState.audioCtx.createMediaElementSource(el);
                studioAudioState.elementSourceNode.connect(studioAudioState.dspInputNode);
            }
            if (studioAudioState.audioCtx.state === 'suspended') {
                await studioAudioState.audioCtx.resume();
            }
        }
        applySoundSettingsToGraph();

        if ('preservesPitch' in el) el.preservesPitch = true;
        el.playbackRate = 1.0;

        await el.play();
        studioAudioState.monitorActive = true;
        studioAudioState.monitorLoading = false;
        studioAudioState.monitorStatusText = 'Local Monitor Active';

        if (studioAudioState.monitorWatchdogTimer) {
            clearInterval(studioAudioState.monitorWatchdogTimer);
        }
        let stallSince = 0;
        studioAudioState.monitorWatchdogTimer = setInterval(() => {
            if (!studioAudioState.monitorActive || studioAudioState.corsFallbackActive) return;
            const player = studioAudioState.audioEl;
            if (!player || player.paused) return;

            if (player.buffered && player.buffered.length > 0) {
                const ahead = player.buffered.end(player.buffered.length - 1) - (player.currentTime || 0);
                if (ahead > 4.5) {
                    player.playbackRate = 1.05;
                } else if (ahead < 0.65 && player.readyState < 4) {
                    player.playbackRate = 0.97;
                } else if (player.playbackRate !== 1.0) {
                    player.playbackRate = 1.0;
                }
            }

            if (player.readyState < 3) {
                if (!stallSince) stallSince = Date.now();
                if (Date.now() - stallSince > 6500) {
                    stallSince = Date.now();
                    const s = targetUrl.includes('?') ? '&' : '?';
                    player.src = `${targetUrl}${s}studio_mon=${Date.now()}`;
                    player.load();
                    player.play().catch(() => {});
                }
            } else {
                stallSince = 0;
            }
        }, 700);

        if (onUiSync) onUiSync();
        return true;
    } catch (err) {
        const errText = err?.message || '';
        const mediaErrCode = studioAudioState.audioEl?.error?.code || 0;
        const looksLikeCorsOnly = err?.name === 'SecurityError' || /cors|cross-origin/i.test(errText) || (mediaErrCode === 4 && !targetUrl.includes('onrender.com') && !targetUrl.includes('127.0.0.1'));
        if (!studioAudioState.corsFallbackActive && looksLikeCorsOnly) {
            try {
                if (studioAudioState.audioEl) studioAudioState.audioEl.pause();
                if (!studioAudioState.fallbackAudioEl) {
                    studioAudioState.fallbackAudioEl = new Audio();
                    studioAudioState.fallbackAudioEl.preload = 'none';
                }
                const fb = studioAudioState.fallbackAudioEl;
                const sep = targetUrl.includes('?') ? '&' : '?';
                fb.src = `${targetUrl}${sep}studio_mon_direct=${Date.now()}`;
                fb.volume = studioAudioState.muted ? 0 : studioAudioState.volume;
                fb.muted = studioAudioState.muted;
                await fb.play();
                studioAudioState.corsFallbackActive = true;
                studioAudioState.monitorActive = true;
                studioAudioState.monitorLoading = false;
                studioAudioState.monitorStatusText = 'Direct Monitor (Remote host blocks CORS EQ/REC)';
                studioAudioState.monitorError = '';
                applySoundSettingsToGraph();
                if (onUiSync) onUiSync();
                return true;
            } catch (fallbackErr) {
                studioAudioState.monitorError = fallbackErr?.message || errText || 'Monitor playback blocked or stream offline.';
            }
        } else {
            studioAudioState.monitorError = errText || 'Monitor could not start — ensure stream is currently live.';
        }
        studioAudioState.monitorActive = false;
        studioAudioState.monitorLoading = false;
        studioAudioState.monitorStatusText = 'Monitor Offline';
        if (onUiSync) onUiSync();
        return false;
    }
}

export function stopStudioMonitor(onUiSync) {
    if (studioAudioState.monitorWatchdogTimer) {
        clearInterval(studioAudioState.monitorWatchdogTimer);
        studioAudioState.monitorWatchdogTimer = null;
    }
    if (studioAudioState.audioEl) {
        try {
            studioAudioState.audioEl.pause();
            studioAudioState.audioEl.removeAttribute('src');
            studioAudioState.audioEl.load();
        } catch (_) {}
    }
    if (studioAudioState.fallbackAudioEl) {
        try {
            studioAudioState.fallbackAudioEl.pause();
            studioAudioState.fallbackAudioEl.removeAttribute('src');
            studioAudioState.fallbackAudioEl.load();
        } catch (_) {}
    }
    studioAudioState.monitorActive = false;
    studioAudioState.monitorLoading = false;
    studioAudioState.corsFallbackActive = false;
    studioAudioState.monitorStatusText = 'Monitor Stopped';
    studioAudioState.monitorError = '';
    if (onUiSync) onUiSync();
}

// ── Compact MP3 Broadcast Recording Engine (MP3 via Web Worker — Never WebM) ──

function releaseRecorderTapNodes() {
    if (studioAudioState.recTapNode) {
        try { studioAudioState.recTapNode.disconnect(); } catch (_) {}
        studioAudioState.recTapNode = null;
    }
    if (studioAudioState.recSilenceGainNode) {
        try { studioAudioState.recSilenceGainNode.disconnect(); } catch (_) {}
        studioAudioState.recSilenceGainNode = null;
    }
}

function finalizeMp3RecordingSession(onUiSync) {
    const worker = studioAudioState.recWorker;
    studioAudioState.recWorker = null;
    if (worker) {
        try { worker.terminate(); } catch (_) {}
    }
    releaseRecorderTapNodes();

    const elapsedMs = studioAudioState.recAccumulatedMs +
        (studioAudioState.recStartedAt ? Date.now() - studioAudioState.recStartedAt : 0);
    const totalSec = Math.max(1, Math.round(elapsedMs / 1000));
    const blob = new Blob(studioAudioState.recChunks, { type: 'audio/mpeg' });
    const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
    const capturedTitle = studioAudioState.recTitle || 'DCLM Broadcast';
    const safeName = capturedTitle.replace(/[^a-z0-9-_]+/gi, '_').replace(/^_+|_+$/g, '') || 'Broadcast';
    const url = URL.createObjectURL(blob);

    if (blob.size > 0) {
        studioAudioState.recordings.unshift({
            id: `rec_${Date.now()}`,
            title: capturedTitle,
            filename: `${safeName}_${stamp}.mp3`,
            mimeType: 'audio/mpeg',
            url,
            sizeBytes: blob.size,
            durationSec: totalSec,
            createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        });
        if (studioAudioState.recordings.length > 8) {
            const removed = studioAudioState.recordings.pop();
            if (removed?.url) URL.revokeObjectURL(removed.url);
        }
    } else {
        URL.revokeObjectURL(url);
    }

    studioAudioState.recStatus = 'idle';
    studioAudioState.recStartedAt = 0;
    studioAudioState.recAccumulatedMs = 0;
    studioAudioState.recChunks = [];
    studioAudioState.mediaRecorder = null;
    const syncCb = onUiSync || studioAudioState.recUiSync;
    if (syncCb) syncCb();
}

export async function startStudioRecording(streamUrl, programTitle, onUiSync) {
    const captureReady = studioAudioState.broadcastActive || studioAudioState.inputPreviewActive || studioAudioState.monitorActive;
    if (!captureReady) {
        const started = await startStudioMonitor(streamUrl, onUiSync);
        if (!started) return false;
    }

    ensureSharedDspGraph();
    if (studioAudioState.corsFallbackActive || !studioAudioState.audioCtx || !studioAudioState.masterBroadcastGainNode) {
        studioAudioState.monitorError = 'Cannot encode MP3 from an external URL that disables CORS headers. Use Browser Studio or DCLM Relay.';
        if (onUiSync) onUiSync();
        return false;
    }

    if (studioAudioState.audioCtx.state === 'suspended') {
        await studioAudioState.audioCtx.resume().catch(() => {});
    }

    if (studioAudioState.recWorker) {
        try { studioAudioState.recWorker.terminate(); } catch (_) {}
        studioAudioState.recWorker = null;
    }
    releaseRecorderTapNodes();

    const profile = RECORDING_PROFILES[studioAudioState.recProfile] || RECORDING_PROFILES.compact;
    const sampleRate = studioAudioState.audioCtx.sampleRate || 44100;
    const capturedTitle = (programTitle || 'DCLM Broadcast').trim();

    studioAudioState.recChunks = [];
    studioAudioState.recBytes = 0;
    studioAudioState.recStartedAt = Date.now();
    studioAudioState.recAccumulatedMs = 0;
    studioAudioState.recMimeType = 'audio/mpeg';
    studioAudioState.recTitle = capturedTitle;
    studioAudioState.recUiSync = onUiSync || null;
    studioAudioState.recStatus = 'recording';

    const worker = new Worker(new URL('./mp3EncoderWorker.js', import.meta.url), { type: 'module' });
    let finalized = false;
    worker.onmessage = (ev) => {
        if (ev.data?.type === 'mp3' && ev.data.buffer) {
            const part = new Uint8Array(ev.data.buffer);
            studioAudioState.recChunks.push(part);
            studioAudioState.recBytes += part.byteLength;
        } else if (ev.data?.type === 'flushed' && !finalized) {
            finalized = true;
            finalizeMp3RecordingSession(studioAudioState.recUiSync);
        }
    };
    worker.onerror = () => {
        if (studioAudioState.recStatus !== 'idle') {
            studioAudioState.monitorError = 'MP3 encoder encountered an error.';
            finalizeMp3RecordingSession(studioAudioState.recUiSync);
        }
    };
    worker.postMessage({ type: 'init', sampleRate, bitrateKbps: profile.kbps || 16 });
    studioAudioState.recWorker = worker;

    const { tapNode, silenceSink } = await createPcmMonoTapNode(
        studioAudioState.audioCtx,
        studioAudioState.masterBroadcastGainNode,
        (monoSamples) => {
            if (studioAudioState.recStatus !== 'recording' || !studioAudioState.recWorker) return;
            const copy = new Float32Array(monoSamples);
            studioAudioState.recWorker.postMessage({ type: 'encode', pcmBuffer: copy.buffer }, [copy.buffer]);
        }
    );
    studioAudioState.recTapNode = tapNode;
    studioAudioState.recSilenceGainNode = silenceSink;

    if (onUiSync) onUiSync();
    return true;
}

export function togglePauseStudioRecording(onUiSync) {
    if (onUiSync) studioAudioState.recUiSync = onUiSync;
    if (!studioAudioState.recWorker) return;
    if (studioAudioState.recStatus === 'recording') {
        studioAudioState.recAccumulatedMs += Date.now() - studioAudioState.recStartedAt;
        studioAudioState.recStartedAt = 0;
        studioAudioState.recStatus = 'paused';
    } else if (studioAudioState.recStatus === 'paused') {
        studioAudioState.recStartedAt = Date.now();
        studioAudioState.recStatus = 'recording';
    }
    if (onUiSync) onUiSync();
}

export function stopStudioRecording(onUiSync) {
    if (onUiSync) studioAudioState.recUiSync = onUiSync;
    const worker = studioAudioState.recWorker;
    if (!worker || studioAudioState.recStatus === 'idle') {
        studioAudioState.recStatus = 'idle';
        if (onUiSync) onUiSync();
        return;
    }
    if (studioAudioState.recStatus === 'recording' && studioAudioState.recStartedAt) {
        studioAudioState.recAccumulatedMs += Date.now() - studioAudioState.recStartedAt;
        studioAudioState.recStartedAt = 0;
    }
    studioAudioState.recStatus = 'idle';
    try {
        worker.postMessage({ type: 'flush' });
        setTimeout(() => {
            if (studioAudioState.recWorker === worker) {
                finalizeMp3RecordingSession(studioAudioState.recUiSync);
            }
        }, 1200);
    } catch (_) {
        finalizeMp3RecordingSession(studioAudioState.recUiSync);
    }
    if (onUiSync) onUiSync();
}

export function deleteStudioRecording(recId, onUiSync) {
    const idx = studioAudioState.recordings.findIndex((r) => r.id === recId);
    if (idx === -1) return;
    const [removed] = studioAudioState.recordings.splice(idx, 1);
    if (removed?.url) URL.revokeObjectURL(removed.url);
    if (onUiSync) onUiSync();
}

export function getActiveRecordingElapsedSec() {
    if (studioAudioState.recStatus === 'idle') return 0;
    const runningMs = studioAudioState.recStatus === 'recording' && studioAudioState.recStartedAt
        ? (Date.now() - studioAudioState.recStartedAt)
        : 0;
    return Math.floor((studioAudioState.recAccumulatedMs + runningMs) / 1000);
}

export async function pollStudioRelayStatus(streamUrl) {
    const statusUrl = deriveStatusEndpointUrl(streamUrl) || (studioAudioState.relayBaseUrl ? deriveLiveUrlsFromRelay(studioAudioState.relayBaseUrl).statusUrl : '');
    if (!statusUrl) {
        studioAudioState.nonStudioUrlHint = Boolean(streamUrl);
        studioAudioState.proxyStats = null;
        studioAudioState.relayReachable = null;
        studioAudioState.relayRttMs = null;
        studioAudioState.relayError = '';
        studioAudioState.lastPollAt = Date.now();
        return null;
    }

    studioAudioState.nonStudioUrlHint = false;
    const t0 = performance.now();
    const ctrl = new AbortController();
    const timeoutId = setTimeout(() => ctrl.abort(), 3200);

    try {
        const res = await fetch(statusUrl, { cache: 'no-store', signal: ctrl.signal });
        const rtt = Math.max(1, Math.round(performance.now() - t0));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        studioAudioState.proxyStats = json;
        studioAudioState.relayRttMs = rtt;
        studioAudioState.relayReachable = true;
        studioAudioState.relayError = '';
        studioAudioState.lastPollAt = Date.now();
        return json;
    } catch (err) {
        studioAudioState.relayRttMs = null;
        studioAudioState.relayReachable = false;
        studioAudioState.relayError = err?.name === 'AbortError'
            ? 'Relay waking up or slow (>3.2s)'
            : (err?.message || 'Relay unreachable');
        studioAudioState.lastPollAt = Date.now();
        return null;
    } finally {
        clearTimeout(timeoutId);
    }
}

export function evaluateStreamHealth({ isLive, isStaged, streamUrl, liveAudio, studioTelemetry }) {
    const proxy = studioAudioState.proxyStats;
    const hbFresh = studioTelemetry?.reportedAt && (Date.now() - new Date(studioTelemetry.reportedAt).getTime() < 35000);
    const hb = hbFresh && studioTelemetry?.online !== false ? studioTelemetry : null;

    const activeStats = proxy || hb || {};
    const upstreamOnline = activeStats.status === 'ONLINE';
    const rtt = studioAudioState.relayRttMs ?? hb?.supabaseRttMs ?? null;
    const bitrateKbps = Number(activeStats.bitrateKbps) || 0;
    const measuredKbps = Number(activeStats.measuredKbps) || 0;
    const bytesPerSec = Number(activeStats.bytesPerSec) || 0;
    const sampleRate = Number(activeStats.sampleRate) || 0;
    const channels = Number(activeStats.channels) || 0;
    const lastAudioAgeMs = activeStats.lastAudioAgeMs ?? null;
    const listeners = Number(activeStats.listeners) || 0;
    const httpListeners = Number(activeStats.httpListeners) || 0;
    const wsListeners = Number(activeStats.wsListeners) || 0;
    const recentDrops = Number(activeStats.recentDrops) || 0;
    const edgeDrops = Number(hb?.tunnelEdgeDrops) || 0;
    const tunnelState = activeStats.sourceMode === 'browser-studio'
        ? (studioAudioState.ingestWs?.readyState === 1 ? 'CONNECTED' : (studioAudioState.broadcastActive ? 'RECONNECTING' : 'CONNECTED'))
        : (hb?.tunnelState || (studioAudioState.relayReachable ? 'CONNECTED' : 'UNKNOWN'));

    let elapsedSec = 0;
    if (upstreamOnline && activeStats.uptimeSec) {
        elapsedSec = Number(activeStats.uptimeSec) || 0;
    } else if (studioAudioState.broadcastActive && studioAudioState.broadcastStartedAt) {
        elapsedSec = Math.max(0, Math.floor((Date.now() - studioAudioState.broadcastStartedAt) / 1000));
    } else if (isLive && liveAudio?.startedAt) {
        elapsedSec = Math.max(0, Math.floor((Date.now() - Number(liveAudio.startedAt)) / 1000));
    } else if (isLive && liveAudio?.lastUpdated) {
        elapsedSec = Math.max(0, Math.floor((Date.now() - new Date(liveAudio.lastUpdated).getTime()) / 1000));
    }

    const adminNet = getAdminNetworkInfo();

    let level = 'offline';
    let badgeText = 'STANDBY / 24-7 RADIO';
    let alertTitle = 'Studio Offline — 24/7 Playlist Active';
    let alertMessage = 'Set your broadcast title, flyer, and audio input below, then click Go Live Broadcast.';
    let strengthPct = 0;

    const hasStudioEndpoint = Boolean(deriveStatusEndpointUrl(streamUrl) || studioAudioState.relayBaseUrl);

    if (!isLive && !isStaged && !upstreamOnline && !studioAudioState.broadcastActive) {
        level = 'offline';
    } else if (studioAudioState.nonStudioUrlHint && isLive) {
        level = 'good';
        badgeText = 'EXTERNAL STREAM LIVE';
        alertTitle = 'Broadcasting External / 3rd-Party Audio URL';
        alertMessage = 'Relay diagnostics apply to DCLM Cloud Relay & Studio URLs.';
        strengthPct = 85;
    } else if (hasStudioEndpoint && studioAudioState.relayReachable === false && !upstreamOnline) {
        level = isLive ? 'critical' : 'weak';
        badgeText = isLive ? 'RELAY UNREACHABLE' : 'RELAY SLEEPING / UNREACHABLE';
        alertTitle = 'Cloud Relay Waking or Unreachable';
        alertMessage = `Cannot reach relay (${studioAudioState.relayError}). On Render Free tier, clicking Check Relay wakes it within ~30–50s.`;
        strengthPct = 15;
    } else if (!upstreamOnline) {
        level = isLive ? 'critical' : 'weak';
        badgeText = 'NOT RECEIVING AUDIO DATA';
        alertTitle = 'Relay Online — Waiting for Audio Input';
        alertMessage = 'Select your Mic/Mixer below and click Go Live Broadcast.';
        strengthPct = 20;
    } else {
        strengthPct = 100;
        if (lastAudioAgeMs !== null && lastAudioAgeMs > 1500) {
            strengthPct -= Math.min(35, Math.round((lastAudioAgeMs - 1000) / 90));
        }
        if (bitrateKbps > 0 && elapsedSec >= 6 && measuredKbps < bitrateKbps * 0.9) {
            const ratioLoss = Math.max(0, 1 - measuredKbps / bitrateKbps);
            strengthPct -= Math.min(28, Math.round(ratioLoss * 55));
        }
        if (rtt !== null && rtt > 550) {
            strengthPct -= Math.min(25, Math.round((rtt - 500) / 80));
        }
        if (tunnelState === 'RECONNECTING') strengthPct -= 18;
        if (recentDrops > 0) strengthPct -= Math.min(15, recentDrops * 3);
        strengthPct = Math.max(8, Math.min(100, strengthPct));

        if (lastAudioAgeMs !== null && lastAudioAgeMs > 4000) {
            level = 'critical';
            badgeText = 'NO AUDIO DATA';
            alertTitle = 'Not Receiving Enough Data From Audio Input';
            alertMessage = `No fresh MP3 frames for ${(lastAudioAgeMs / 1000).toFixed(1)}s. Check audio input selection or internet upload.`;
        } else if (
            tunnelState === 'RECONNECTING' ||
            (rtt !== null && rtt > 1200) ||
            (lastAudioAgeMs !== null && lastAudioAgeMs > 1800) ||
            (bitrateKbps > 0 && elapsedSec >= 6 && measuredKbps < bitrateKbps * 0.65)
        ) {
            level = 'weak';
            badgeText = 'WEAK NETWORK';
            if (bitrateKbps > 0 && measuredKbps < bitrateKbps * 0.65) {
                alertTitle = 'Not Receiving Enough Audio Data';
                alertMessage = `Receiving only ${measuredKbps} kbps vs ${bitrateKbps} kbps encoder rate. Check upload speed or browser CPU.`;
            } else {
                alertTitle = 'Weak Network — High Latency Detected';
                alertMessage = `High relay response (${rtt || 0} ms RTT / ${lastAudioAgeMs || 0} ms frame gap). Stream may buffer on weak mobile networks.`;
            }
        } else if (recentDrops >= 3 || (rtt !== null && rtt > 650) || edgeDrops > 0) {
            level = 'good';
            badgeText = 'GOOD CONNECTION';
            alertTitle = 'Stream Healthy (Minor Network Jitter Observed)';
            alertMessage = `Audio steady at ${measuredKbps || bitrateKbps} kbps (${rtt ?? '--'} ms relay ping).`;
        } else {
            level = 'excellent';
            badgeText = 'EXCELLENT CONNECTION';
            alertTitle = activeStats.sourceMode === 'browser-studio'
                ? 'Browser Broadcast Live — Master EQ & Volume Active on Listeners'
                : 'Excellent Stream Connection';
            alertMessage = `Receiving steady ${measuredKbps || bitrateKbps || 48} kbps ${sampleRate ? `${(sampleRate / 1000).toFixed(1)}kHz` : ''} Mono frames • Zero dropouts.`;
        }
    }

    const qualityTitle = upstreamOnline
        ? `${bitrateKbps || measuredKbps || 24} kbps ${activeStats.codec || 'MP3'}`
        : `${studioAudioState.broadcastBitrateKbps} kbps Ready`;
    const qualitySub = upstreamOnline
        ? `${sampleRate ? `${(sampleRate / 1000).toFixed(1)} kHz` : '24 kHz'} • ${channels === 1 ? 'Mono (Low-BW)' : 'Stereo'} • ${activeStats.hlsReady ? 'WS + HLS' : 'WS + HTTP'}`
        : '24 kbps Mono (Low-Data optimal)';

    let netQualityLabel = 'Idle';
    if (upstreamOnline || hb) {
        if (tunnelState === 'RECONNECTING' || studioAudioState.relayReachable === false) netQualityLabel = 'Poor (Reconnecting)';
        else if (rtt !== null && rtt <= 450 && edgeDrops === 0) netQualityLabel = 'Strong';
        else if (rtt !== null && rtt <= 1050) netQualityLabel = 'Moderate';
        else if (rtt !== null) netQualityLabel = 'Weak / High Ping';
        else netQualityLabel = 'Online';
    }

    const netQualitySub = rtt !== null
        ? `RTT: ${rtt} ms • Drops: ${edgeDrops + recentDrops}`
        : (activeStats.hostName || 'Ready');

    const studioSpeedStr = upstreamOnline
        ? `${(bytesPerSec / 1024).toFixed(1)} KB/s (${measuredKbps || bitrateKbps} kbps)`
        : '0.0 KB/s';
    const adminSpeedSub = `Console line: ${adminNet.label}`;

    return {
        isLive,
        level,
        badgeText,
        alertTitle,
        alertMessage,
        strengthPct,
        elapsedSec,
        upstreamOnline,
        listeners,
        httpListeners,
        wsListeners,
        lastAudioAgeMs,
        qualityTitle,
        qualitySub,
        netQualityLabel,
        netQualitySub,
        studioSpeedStr,
        adminSpeedSub,
        hostName: activeStats.hostName || hb?.hostName || ''
    };
}
