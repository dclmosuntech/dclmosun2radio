// ============================================================================
// DCLM OSUN II — Broadcast Audio Studio DSP, Recorder & Stream Health Engine
// Handles real-time relay telemetry, YouTube-Studio-style health diagnostics,
// Web Audio API 5-band Equalizer, Dynamics Limiter, Spectrum Visualizer &
// MediaRecorder broadcast capture.
// ============================================================================

export const EQ_BANDS = [
    { id: 'eq60', freq: 60, type: 'lowshelf', label: '60Hz', role: 'Bass', q: 0.7 },
    { id: 'eq250', freq: 250, type: 'peaking', label: '250Hz', role: 'Warmth', q: 1.0 },
    { id: 'eq1k', freq: 1000, type: 'peaking', label: '1kHz', role: 'Voice', q: 1.0 },
    { id: 'eq4k', freq: 4000, type: 'peaking', label: '4kHz', role: 'Clarity', q: 1.1 },
    { id: 'eq10k', freq: 10000, type: 'highshelf', label: '10kHz', role: 'Air', q: 0.7 }
];

export const EQ_PRESETS = {
    flat: { label: 'Flat', gains: [0, 0, 0, 0, 0] },
    sermon: { label: 'Sermon Clarity', gains: [-3.5, -1.0, 3.0, 4.5, 1.5] },
    choir: { label: 'Choir Richness', gains: [3.0, 1.5, 0.0, 2.0, 3.5] },
    warm: { label: 'Warm Pulpit', gains: [1.5, 3.0, 1.5, -1.0, -2.0] }
};

export const studioAudioState = {
    // DSP & Sound Settings
    monitorActive: false,
    monitorLoading: false,
    monitorStatusText: 'Monitor Stopped',
    monitorError: '',
    corsFallbackActive: false,
    activeStreamUrl: '',
    volume: 0.85,
    muted: false,
    preampGain: 1.0,
    pan: 0,
    lowCutEnabled: false,
    compressorEnabled: true,
    eqGains: [0, 0, 0, 0, 0],
    activePreset: 'flat',

    // Recorder State
    recStatus: 'idle', // 'idle' | 'recording' | 'paused'
    recStartedAt: 0,
    recAccumulatedMs: 0,
    recBytes: 0,
    recMimeType: 'audio/webm',
    recordings: [],

    // Live Telemetry State
    proxyStats: null,
    relayRttMs: null,
    relayReachable: null,
    relayError: '',
    lastPollAt: 0,
    nonStudioUrlHint: false,

    // Runtime Graph Handles
    audioEl: null,
    fallbackAudioEl: null,
    audioCtx: null,
    sourceNode: null,
    preampNode: null,
    lowCutNode: null,
    eqNodes: [],
    compressorNode: null,
    panNode: null,
    analyserNode: null,
    monitorGainNode: null,
    recordDestNode: null,
    mediaRecorder: null,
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

export function deriveStatusEndpointUrl(streamUrl) {
    const clean = (streamUrl || '').trim();
    if (!clean) return '';
    try {
        const parsed = new URL(clean);
        if (/\/(live|stream)\/?$/i.test(parsed.pathname)) {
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

function ensureWebAudioGraph() {
    if (!studioAudioState.audioEl) {
        const el = new Audio();
        el.preload = 'none';
        el.crossOrigin = 'anonymous';
        studioAudioState.audioEl = el;
    }

    if (studioAudioState.audioCtx) return true;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    const ctx = new AudioCtx();
    const el = studioAudioState.audioEl;

    const source = ctx.createMediaElementSource(el);
    const preamp = ctx.createGain();
    preamp.gain.value = studioAudioState.preampGain;

    const lowCut = ctx.createBiquadFilter();
    lowCut.type = 'highpass';
    lowCut.frequency.value = studioAudioState.lowCutEnabled ? 85 : 10;
    lowCut.Q.value = 0.707;

    const eqNodes = EQ_BANDS.map((band, idx) => {
        const filter = ctx.createBiquadFilter();
        filter.type = band.type;
        filter.frequency.value = band.freq;
        filter.Q.value = band.q || 1.0;
        filter.gain.value = studioAudioState.eqGains[idx] || 0;
        return filter;
    });

    const compressor = ctx.createDynamicsCompressor();
    applyCompressorParams(compressor, studioAudioState.compressorEnabled);

    const panner = ctx.createStereoPanner();
    panner.pan.value = studioAudioState.pan;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.78;

    const monitorGain = ctx.createGain();
    monitorGain.gain.value = studioAudioState.muted ? 0 : studioAudioState.volume;

    const recordDest = ctx.createMediaStreamDestination();

    // Wire DSP Chain: source -> preamp -> lowCut -> eq[0..4] -> compressor -> panner
    source.connect(preamp);
    preamp.connect(lowCut);

    let chainTail = lowCut;
    for (const node of eqNodes) {
        chainTail.connect(node);
        chainTail = node;
    }
    chainTail.connect(compressor);
    compressor.connect(panner);

    // Split master output: Recording taps cleanly BEFORE speaker mute/volume
    panner.connect(analyser);
    analyser.connect(monitorGain);
    monitorGain.connect(ctx.destination);
    panner.connect(recordDest);

    studioAudioState.audioCtx = ctx;
    studioAudioState.sourceNode = source;
    studioAudioState.preampNode = preamp;
    studioAudioState.lowCutNode = lowCut;
    studioAudioState.eqNodes = eqNodes;
    studioAudioState.compressorNode = compressor;
    studioAudioState.panNode = panner;
    studioAudioState.analyserNode = analyser;
    studioAudioState.monitorGainNode = monitorGain;
    studioAudioState.recordDestNode = recordDest;
    return true;
}

function applyCompressorParams(node, enabled) {
    if (!node) return;
    if (enabled) {
        node.threshold.value = -18;
        node.knee.value = 12;
        node.ratio.value = 4;
        node.attack.value = 0.003;
        node.release.value = 0.16;
    } else {
        node.threshold.value = 0;
        node.knee.value = 0;
        node.ratio.value = 1;
    }
}

export function applySoundSettingsToGraph() {
    if (studioAudioState.preampNode) {
        studioAudioState.preampNode.gain.value = studioAudioState.preampGain;
    }
    if (studioAudioState.lowCutNode) {
        studioAudioState.lowCutNode.frequency.value = studioAudioState.lowCutEnabled ? 85 : 10;
    }
    if (studioAudioState.compressorNode) {
        applyCompressorParams(studioAudioState.compressorNode, studioAudioState.compressorEnabled);
    }
    if (studioAudioState.panNode) {
        studioAudioState.panNode.pan.value = studioAudioState.pan;
    }
    if (studioAudioState.monitorGainNode) {
        studioAudioState.monitorGainNode.gain.value = studioAudioState.muted ? 0 : studioAudioState.volume;
    }
    if (studioAudioState.corsFallbackActive && studioAudioState.fallbackAudioEl) {
        studioAudioState.fallbackAudioEl.volume = studioAudioState.muted ? 0 : studioAudioState.volume;
        studioAudioState.fallbackAudioEl.muted = studioAudioState.muted;
    }
}

export function setEqBandGain(bandIdx, dbValue) {
    const clamped = Math.max(-12, Math.min(12, Number(dbValue) || 0));
    studioAudioState.eqGains[bandIdx] = clamped;
    studioAudioState.activePreset = 'custom';
    const node = studioAudioState.eqNodes[bandIdx];
    if (node) {
        node.gain.value = clamped;
    }
}

export function applyEqPreset(presetKey) {
    const preset = EQ_PRESETS[presetKey] || EQ_PRESETS.flat;
    studioAudioState.activePreset = presetKey in EQ_PRESETS ? presetKey : 'flat';
    preset.gains.forEach((db, idx) => {
        studioAudioState.eqGains[idx] = db;
        if (studioAudioState.eqNodes[idx]) {
            studioAudioState.eqNodes[idx].gain.value = db;
        }
    });
}

export async function startStudioMonitor(streamUrl, onUiSync) {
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

        const hasGraph = ensureWebAudioGraph();
        const el = studioAudioState.audioEl;
        el.pause();
        el.crossOrigin = 'anonymous';
        const sep = targetUrl.includes('?') ? '&' : '?';
        el.src = `${targetUrl}${sep}studio_mon=${Date.now()}`;
        studioAudioState.activeStreamUrl = targetUrl;

        if (hasGraph && studioAudioState.audioCtx?.state === 'suspended') {
            await studioAudioState.audioCtx.resume();
        }
        applySoundSettingsToGraph();

        await el.play();
        studioAudioState.monitorActive = true;
        studioAudioState.monitorLoading = false;
        studioAudioState.monitorStatusText = 'Live DSP Monitor Active';
        if (onUiSync) onUiSync();
        return true;
    } catch (err) {
        // Separate element bypasses MediaElementAudioSource CORS taint if remote host omits ACAO header
        if (!studioAudioState.corsFallbackActive) {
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
                studioAudioState.monitorError = fallbackErr?.message || err?.message || 'Monitor playback blocked or stream offline.';
            }
        } else {
            studioAudioState.monitorError = err?.message || 'Monitor playback blocked or stream offline.';
        }
        studioAudioState.monitorActive = false;
        studioAudioState.monitorLoading = false;
        studioAudioState.monitorStatusText = 'Monitor Offline';
        if (onUiSync) onUiSync();
        return false;
    }
}

export function stopStudioMonitor(onUiSync) {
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

export async function startStudioRecording(streamUrl, programTitle, onUiSync) {
    if (typeof MediaRecorder === 'undefined') {
        studioAudioState.monitorError = 'Live browser recording (MediaRecorder) is not supported in this browser.';
        if (onUiSync) onUiSync();
        return false;
    }

    if (!studioAudioState.monitorActive) {
        const started = await startStudioMonitor(streamUrl, onUiSync);
        if (!started) return false;
    }

    if (studioAudioState.corsFallbackActive || !studioAudioState.recordDestNode) {
        studioAudioState.monitorError = 'Cannot record a remote external URL that disables CORS headers. Use DCLM Studio Tunnel (/live).';
        if (onUiSync) onUiSync();
        return false;
    }

    const mimeCandidates = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4'
    ];
    const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const stream = studioAudioState.recordDestNode.stream;
    const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime, audioBitsPerSecond: 96000 })
        : new MediaRecorder(stream);

    studioAudioState.recChunks = [];
    studioAudioState.recBytes = 0;
    studioAudioState.recStartedAt = Date.now();
    studioAudioState.recAccumulatedMs = 0;
    studioAudioState.recMimeType = chosenMime || recorder.mimeType || 'audio/webm';
    studioAudioState.recStatus = 'recording';
    studioAudioState.mediaRecorder = recorder;

    const capturedTitle = (programTitle || 'DCLM Broadcast').trim();

    recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
            studioAudioState.recChunks.push(ev.data);
            studioAudioState.recBytes += ev.data.size;
        }
    };

    recorder.onstop = () => {
        const elapsedMs = studioAudioState.recAccumulatedMs +
            (studioAudioState.recStartedAt ? Date.now() - studioAudioState.recStartedAt : 0);
        const totalSec = Math.max(1, Math.round(elapsedMs / 1000));
        const blob = new Blob(studioAudioState.recChunks, { type: studioAudioState.recMimeType });
        const ext = studioAudioState.recMimeType.includes('mp4') ? 'm4a' : 'webm';
        const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
        const safeName = capturedTitle.replace(/[^a-z0-9-_]+/gi, '_').replace(/^_+|_+$/g, '') || 'Broadcast';
        const url = URL.createObjectURL(blob);

        studioAudioState.recordings.unshift({
            id: `rec_${Date.now()}`,
            title: capturedTitle,
            filename: `${safeName}_${stamp}.${ext}`,
            url,
            sizeBytes: blob.size,
            durationSec: totalSec,
            createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        });
        if (studioAudioState.recordings.length > 8) {
            const removed = studioAudioState.recordings.pop();
            if (removed?.url) URL.revokeObjectURL(removed.url);
        }

        studioAudioState.recStatus = 'idle';
        studioAudioState.recStartedAt = 0;
        studioAudioState.recAccumulatedMs = 0;
        studioAudioState.mediaRecorder = null;
        if (onUiSync) onUiSync();
    };

    recorder.start(1000);
    if (onUiSync) onUiSync();
    return true;
}

export function togglePauseStudioRecording(onUiSync) {
    const rec = studioAudioState.mediaRecorder;
    if (!rec) return;
    if (studioAudioState.recStatus === 'recording' && typeof rec.pause === 'function') {
        rec.pause();
        studioAudioState.recAccumulatedMs += Date.now() - studioAudioState.recStartedAt;
        studioAudioState.recStartedAt = 0;
        studioAudioState.recStatus = 'paused';
    } else if (studioAudioState.recStatus === 'paused' && typeof rec.resume === 'function') {
        rec.resume();
        studioAudioState.recStartedAt = Date.now();
        studioAudioState.recStatus = 'recording';
    }
    if (onUiSync) onUiSync();
}

export function stopStudioRecording(onUiSync) {
    const rec = studioAudioState.mediaRecorder;
    if (rec && rec.state !== 'inactive') {
        rec.stop();
    } else {
        studioAudioState.recStatus = 'idle';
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
    const statusUrl = deriveStatusEndpointUrl(streamUrl);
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
            ? 'Tunnel timeout (>3.2s)'
            : (err?.message || 'Tunnel unreachable');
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
    const tunnelState = hb?.tunnelState || (studioAudioState.relayReachable ? 'CONNECTED' : 'UNKNOWN');

    // Elapsed Stream Time
    let elapsedSec = 0;
    if (upstreamOnline && activeStats.uptimeSec) {
        elapsedSec = Number(activeStats.uptimeSec) || 0;
    } else if (isLive && liveAudio?.startedAt) {
        elapsedSec = Math.max(0, Math.floor((Date.now() - Number(liveAudio.startedAt)) / 1000));
    } else if (isLive && liveAudio?.lastUpdated) {
        elapsedSec = Math.max(0, Math.floor((Date.now() - new Date(liveAudio.lastUpdated).getTime()) / 1000));
    }

    const adminNet = getAdminNetworkInfo();

    // Base diagnostics evaluation (YouTube Studio style)
    let level = 'offline';
    let badgeText = 'STANDBY / 24-7 RADIO';
    let alertTitle = 'Studio Offline — 24/7 Playlist Active';
    let alertMessage = 'Run START_RADIO_STUDIO.bat on the Studio PC or connect a public stream URL to inspect live telemetry.';
    let strengthPct = 0;

    const hasStudioEndpoint = Boolean(deriveStatusEndpointUrl(streamUrl));

    if (!isLive && !isStaged && !upstreamOnline) {
        level = 'offline';
    } else if (studioAudioState.nonStudioUrlHint && isLive) {
        level = 'good';
        badgeText = 'EXTERNAL STREAM LIVE';
        alertTitle = 'Broadcasting External / 3rd-Party Audio URL';
        alertMessage = 'Relay diagnostics are only available for DCLM Studio Tunnel URLs. Playback monitor and basic controls remain active.';
        strengthPct = 85;
    } else if (hasStudioEndpoint && studioAudioState.relayReachable === false && !upstreamOnline) {
        level = isLive ? 'critical' : 'weak';
        badgeText = isLive ? 'TUNNEL DISCONNECTED' : 'TUNNEL UNREACHABLE';
        alertTitle = 'Tunnel Connection Interrupted';
        alertMessage = `Cannot reach Studio Proxy (${studioAudioState.relayError}). Check Studio PC internet or Cloudflare Tunnel window.`;
        strengthPct = 10;
    } else if (hasStudioEndpoint && studioAudioState.relayReachable === false && upstreamOnline && hb) {
        level = 'weak';
        badgeText = 'WEAK NETWORK — TUNNEL RESET';
        alertTitle = 'Weak Network: Cloudflare Edge Resetting';
        alertMessage = `Studio audio is feeding locally (${measuredKbps || bitrateKbps || 48} kbps), but public Cloudflare tunnel failed (${studioAudioState.relayError || hb.lastTunnelError || 'edge closed'}). Auto-retrying tunnel...`;
        strengthPct = 35;
    } else if (!upstreamOnline) {
        level = isLive ? 'critical' : 'weak';
        badgeText = 'NOT RECEIVING AUDIO DATA';
        alertTitle = 'No Audio Data From Encoder (BUTT / Icecast)';
        alertMessage = 'Tunnel is online, but Icecast port 8000 is idle. Open BUTT on the Studio PC and verify Play is pressed and routed to CABLE Output.';
        strengthPct = 15;
    } else {
        // Upstream ONLINE — inspect feed stability & network latency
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
        if (tunnelState === 'RECONNECTING') {
            strengthPct -= 18;
        }
        if (recentDrops > 0) {
            strengthPct -= Math.min(15, recentDrops * 3);
        }
        strengthPct = Math.max(8, Math.min(100, strengthPct));

        if (lastAudioAgeMs !== null && lastAudioAgeMs > 4000) {
            level = 'critical';
            badgeText = 'NO AUDIO DATA';
            alertTitle = 'Not Receiving Enough Data From Studio';
            alertMessage = `No fresh MP3 frames for ${(lastAudioAgeMs / 1000).toFixed(1)}s. Check BUTT encoder or Studio audio cable.`;
        } else if (
            tunnelState === 'RECONNECTING' ||
            (rtt !== null && rtt > 1200) ||
            (lastAudioAgeMs !== null && lastAudioAgeMs > 1800) ||
            (bitrateKbps > 0 && elapsedSec >= 6 && measuredKbps < bitrateKbps * 0.65)
        ) {
            level = 'weak';
            badgeText = 'WEAK NETWORK';
            if (tunnelState === 'RECONNECTING') {
                alertTitle = 'Weak Network — Tunnel Edge Dropped';
                alertMessage = `Cloudflare tunnel reconnecting (${edgeDrops} edge drops). Listeners may hear a brief pause until IPv4 HTTP/2 stabilizes.`;
            } else if (bitrateKbps > 0 && measuredKbps < bitrateKbps * 0.65) {
                alertTitle = 'Not Receiving Enough Audio Data';
                alertMessage = `Receiving only ${measuredKbps} kbps vs ${bitrateKbps} kbps encoder rate. Check Studio internet bandwidth or CPU load.`;
            } else {
                alertTitle = 'Weak Network — High Latency Detected';
                alertMessage = `High relay response (${rtt || 0} ms RTT / ${lastAudioAgeMs || 0} ms frame gap). Stream may stutter on weak listener networks.`;
            }
        } else if (recentDrops >= 3 || (rtt !== null && rtt > 650) || edgeDrops > 0) {
            level = 'good';
            badgeText = 'GOOD CONNECTION';
            alertTitle = 'Stream Healthy (Minor Network Jitter Observed)';
            alertMessage = edgeDrops > 0
                ? `Audio stable at ${measuredKbps || bitrateKbps} kbps • ${edgeDrops} tunnel edge reset(s) recovered earlier this session.`
                : `Audio stable at ${measuredKbps || bitrateKbps} kbps (${rtt ?? '--'} ms relay ping).`;
        } else {
            level = 'excellent';
            badgeText = 'EXCELLENT CONNECTION';
            alertTitle = 'Excellent Stream Connection';
            alertMessage = `Receiving steady ${measuredKbps || bitrateKbps || 48} kbps ${sampleRate ? `${(sampleRate / 1000).toFixed(1)}kHz` : ''} ${channels === 1 ? 'Mono' : (channels === 2 ? 'Stereo' : '')} frames • Zero dropouts.`;
        }
    }

    // Quality string
    const qualityTitle = upstreamOnline
        ? `${bitrateKbps || measuredKbps || 48} kbps ${activeStats.codec || 'MP3'}`
        : (hb?.bitrateKbps ? `${hb.bitrateKbps} kbps (Standby)` : 'Standby');
    const qualitySub = upstreamOnline
        ? `${sampleRate ? `${(sampleRate / 1000).toFixed(1)} kHz` : '44.1 kHz'} • ${channels === 1 ? 'Mono (Low-BW)' : (channels === 2 ? 'Stereo' : 'MP3')} • ${activeStats.hlsReady ? 'WS + HLS' : 'WS + HTTP'}`
        : '48 kbps Mono optimal';

    // Internet Quality & Speed strings
    let netQualityLabel = 'Idle';
    if (upstreamOnline || hb) {
        if (tunnelState === 'RECONNECTING' || studioAudioState.relayReachable === false) netQualityLabel = 'Poor (Tunnel Retry)';
        else if (rtt !== null && rtt <= 400 && edgeDrops === 0) netQualityLabel = 'Strong';
        else if (rtt !== null && rtt <= 1000) netQualityLabel = 'Moderate';
        else if (rtt !== null) netQualityLabel = 'Weak / High Ping';
        else netQualityLabel = 'Online';
    }

    const netQualitySub = rtt !== null
        ? `RTT: ${rtt} ms • Edge drops: ${edgeDrops}`
        : (edgeDrops > 0 ? `Edge drops: ${edgeDrops}` : (hb?.hostName ? `Host: ${hb.hostName}` : 'No tunnel active'));

    const studioSpeedStr = upstreamOnline
        ? `${(bytesPerSec / 1024).toFixed(1)} KB/s (${measuredKbps || bitrateKbps} kbps)`
        : '0.0 KB/s';
    const adminSpeedSub = `Console line: ${adminNet.label}`;

    return {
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
        hostName: hb?.hostName || ''
    };
}
