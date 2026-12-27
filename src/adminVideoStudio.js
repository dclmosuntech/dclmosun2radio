// ============================================================================
// DCLM OSUN II — Dual-Mode Browser Video Studio & Cloud Relay Telemetry Engine
// Supports:
//   1. Mode A: Direct Browser Camera / Screen / vMix Virtual Cam -> fMP4/WebM -> Relay /ws-video-ingest
//   2. Mode B: Unlimited External CDN Stream (YouTube Unlisted / Facebook / HLS .m3u8)
// ============================================================================

import {
    formatDurationHms,
    formatBytesCompact,
    normalizeRelayBaseUrl,
    probeRelayHealth
} from './adminAudioStudio.js';

export const VIDEO_QUALITY_PRESETS = {
    compact: {
        label: '360p Low-Bandwidth (~400 kbps — Smooth 3G/4G & Max Render Free Hours)',
        width: 640,
        height: 360,
        frameRate: 18,
        videoBps: 400000,
        audioBps: 32000,
        estMbPerHrPerViewer: 194
    },
    standard: {
        label: '480p Standard Sanctuary (~650 kbps — Balanced Wi-Fi/4G)',
        width: 854,
        height: 480,
        frameRate: 24,
        videoBps: 650000,
        audioBps: 48000,
        estMbPerHrPerViewer: 314
    },
    hd: {
        label: '720p HD Crisp (~1.1 Mbps — High Clarity / Small Audience)',
        width: 1280,
        height: 720,
        frameRate: 24,
        videoBps: 1100000,
        audioBps: 64000,
        estMbPerHrPerViewer: 524
    }
};

export const studioVideoState = {
    studioMode: 'browser', // 'browser' | 'external'
    relayBaseUrl: '',
    captureSourceMode: 'camera', // 'camera' | 'screen'
    qualityPreset: 'compact',
    videoInputs: [],
    audioInputs: [],
    selectedVideoDeviceId: 'default',
    selectedAudioDeviceId: 'default',

    previewActive: false,
    broadcastActive: false,
    broadcastConnecting: false,
    broadcastStatusText: 'Video Studio Idle',
    broadcastError: '',
    broadcastBytesSent: 0,
    broadcastStartedAt: 0,
    activeMimeType: '',

    relayStats: null,
    relayRttMs: null,
    relayReachable: null,
    relayError: '',

    mediaStream: null,
    mediaRecorder: null,
    ingestWs: null,
    ingestAuthConfig: null,
    ingestReconnectTimer: null,
    ingestReconnectAttempts: 0,
    outageQueue: [],
    outageQueueBytes: 0,
    flushQueueFn: null
};

export function deriveVideoRelayUrls(relayBaseUrl) {
    const base = normalizeRelayBaseUrl(relayBaseUrl);
    if (!base) {
        return { videoUrl: '', wsVideoUrl: '', hlsVideoUrl: '', ingestWsUrl: '', statusUrl: '' };
    }
    const wsBase = base.replace(/^https/i, 'wss').replace(/^http/i, 'ws');
    return {
        videoUrl: `${base}/video-live`,
        wsVideoUrl: `${wsBase}/ws-video-live`,
        hlsVideoUrl: `${base}/video-live.m3u8`,
        ingestWsUrl: `${wsBase}/ws-video-ingest`,
        statusUrl: `${base}/video-status`
    };
}

export function getSupportedVideoMimeType() {
    if (typeof MediaRecorder === 'undefined') return '';
    const candidates = [
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4;codecs=avc1,mp4a.40.2',
        'video/mp4',
        'video/webm;codecs=vp8,opus',
        'video/webm;codecs=vp9,opus',
        'video/webm'
    ];
    return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}

export async function refreshVideoInputDevices(requestPermission = false) {
    if (!navigator.mediaDevices?.enumerateDevices) {
        studioVideoState.broadcastError = 'Camera & capture selection requires HTTPS in a modern browser (Chrome/Edge).';
        return { videoInputs: [], audioInputs: [] };
    }

    if (requestPermission && navigator.mediaDevices.getUserMedia) {
        let tempStream = null;
        try {
            tempStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        } catch (_) {
            // Fall back to video-only if mic unavailable
            try {
                tempStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
            } catch (err) {
                throw err;
            }
        } finally {
            tempStream?.getTracks().forEach((t) => t.stop());
        }
    }

    const devices = await navigator.mediaDevices.enumerateDevices();
    const videoInputs = devices
        .filter((d) => d.kind === 'videoinput')
        .map((d, i) => ({
            deviceId: d.deviceId,
            label: d.label || `Camera / Capture Card ${i + 1} (Tap Detect)`
        }));
    const audioInputs = devices
        .filter((d) => d.kind === 'audioinput')
        .map((d, i) => ({
            deviceId: d.deviceId,
            label: d.label || `Microphone / Line-In ${i + 1}`
        }));

    studioVideoState.videoInputs = videoInputs;
    studioVideoState.audioInputs = audioInputs;
    if (videoInputs.length > 0 && !videoInputs.some((d) => d.deviceId === studioVideoState.selectedVideoDeviceId)) {
        studioVideoState.selectedVideoDeviceId = videoInputs[0].deviceId;
    }
    if (audioInputs.length > 0 && !audioInputs.some((d) => d.deviceId === studioVideoState.selectedAudioDeviceId)) {
        studioVideoState.selectedAudioDeviceId = audioInputs[0].deviceId;
    }
    return { videoInputs, audioInputs };
}

export function attachPreviewVideoElement(videoEl) {
    if (!videoEl) return;
    if (studioVideoState.mediaStream) {
        if (videoEl.srcObject !== studioVideoState.mediaStream) {
            videoEl.srcObject = studioVideoState.mediaStream;
        }
        videoEl.muted = true;
        videoEl.play().catch(() => {});
    } else if (videoEl.srcObject) {
        videoEl.srcObject = null;
    }
}

async function openSelectedVideoCapture({ captureSourceMode, videoDeviceId, audioDeviceId, qualityPreset }) {
    if (!navigator.mediaDevices) {
        throw new Error('Camera & screen capture requires HTTPS.');
    }

    if (studioVideoState.mediaStream) {
        studioVideoState.mediaStream.getTracks().forEach((t) => t.stop());
        studioVideoState.mediaStream = null;
    }

    const preset = VIDEO_QUALITY_PRESETS[qualityPreset] || VIDEO_QUALITY_PRESETS.compact;
    let stream = null;

    if (captureSourceMode === 'screen') {
        if (!navigator.mediaDevices.getDisplayMedia) {
            throw new Error('Screen / window capture is not supported in this browser.');
        }
        const screenStream = await navigator.mediaDevices.getDisplayMedia({
            video: {
                width: { ideal: preset.width },
                height: { ideal: preset.height },
                frameRate: { ideal: preset.frameRate }
            },
            audio: true
        });

        const tracks = [...screenStream.getVideoTracks()];
        if (screenStream.getAudioTracks().length > 0) {
            tracks.push(...screenStream.getAudioTracks());
        } else if (navigator.mediaDevices.getUserMedia) {
            // Mix selected mic/mixer audio when screen capture didn't include system audio
            try {
                const audioCons = {
                    echoCancellation: false,
                    noiseSuppression: false,
                    autoGainControl: false
                };
                if (audioDeviceId && audioDeviceId !== 'default') {
                    audioCons.deviceId = { exact: audioDeviceId };
                }
                const mic = await navigator.mediaDevices.getUserMedia({ audio: audioCons, video: false });
                tracks.push(...mic.getAudioTracks());
            } catch (_) {}
        }
        stream = new MediaStream(tracks);
    } else {
        const vidCons = {
            width: { ideal: preset.width },
            height: { ideal: preset.height },
            frameRate: { ideal: preset.frameRate }
        };
        if (videoDeviceId && videoDeviceId !== 'default') {
            vidCons.deviceId = { exact: videoDeviceId };
        }
        const audCons = {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false
        };
        if (audioDeviceId && audioDeviceId !== 'default') {
            audCons.deviceId = { exact: audioDeviceId };
        }

        try {
            stream = await navigator.mediaDevices.getUserMedia({ video: vidCons, audio: audCons });
        } catch (_) {
            // Fallback gracefully without strict deviceId constraints
            delete vidCons.deviceId;
            try {
                delete audCons.deviceId;
                stream = await navigator.mediaDevices.getUserMedia({ video: vidCons, audio: audCons });
            } catch (_) {
                stream = await navigator.mediaDevices.getUserMedia({ video: vidCons, audio: false });
            }
        }
    }

    await refreshVideoInputDevices(false).catch(() => {});
    studioVideoState.mediaStream = stream;
    studioVideoState.previewActive = true;
    return stream;
}

export async function startVideoPreviewTest({ captureSourceMode, videoDeviceId, audioDeviceId, qualityPreset }, previewEl, onUiSync) {
    studioVideoState.broadcastError = '';
    studioVideoState.captureSourceMode = captureSourceMode || studioVideoState.captureSourceMode;
    studioVideoState.selectedVideoDeviceId = videoDeviceId || studioVideoState.selectedVideoDeviceId;
    studioVideoState.selectedAudioDeviceId = audioDeviceId || studioVideoState.selectedAudioDeviceId;
    studioVideoState.qualityPreset = qualityPreset || studioVideoState.qualityPreset;

    try {
        await openSelectedVideoCapture(studioVideoState);
        attachPreviewVideoElement(previewEl);
        studioVideoState.broadcastStatusText = 'Camera Preview Ready (Offline)';
        if (onUiSync) onUiSync();
        return true;
    } catch (err) {
        studioVideoState.broadcastError = err?.message || 'Could not access camera or screen source.';
        studioVideoState.previewActive = false;
        if (onUiSync) onUiSync();
        return false;
    }
}

function openVideoIngestWebSocket({ ingestWsUrl, adminAuth, mimeType, preset, newSession, onTelemetry, onUiSync }) {
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(ingestWsUrl);
        ws.binaryType = 'arraybuffer';
        let settled = false;

        const connectTimeout = setTimeout(() => {
            if (!settled) {
                settled = true;
                try { ws.close(); } catch (_) {}
                reject(new Error('Video relay ingest handshake timed out. Check Cloud Relay URL.'));
            }
        }, 20000);

        ws.onopen = () => {
            ws.send(JSON.stringify({
                type: 'auth',
                uid: adminAuth.uid,
                code: adminAuth.codeUsed,
                phone: adminAuth.phone,
                hostName: `${adminAuth.firstName || ''} ${adminAuth.lastName || ''}`.trim() || 'Admin Video Studio',
                mimeType,
                width: preset.width,
                height: preset.height,
                videoKbps: Math.round(preset.videoBps / 1000),
                audioKbps: Math.round(preset.audioBps / 1000),
                newSession: Boolean(newSession)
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
                    studioVideoState.relayStats = msg.stats;
                    studioVideoState.relayReachable = true;
                }
                resolve(ws);
            } else if (msg.type === 'telemetry' && msg.stats) {
                studioVideoState.relayStats = msg.stats;
                studioVideoState.relayReachable = true;
                if (onTelemetry) onTelemetry(msg.stats);
            } else if (msg.type === 'error') {
                clearTimeout(connectTimeout);
                const err = new Error(msg.message || 'Relay rejected video credentials.');
                if (!settled) {
                    settled = true;
                    reject(err);
                } else {
                    studioVideoState.broadcastError = err.message;
                    if (onUiSync) onUiSync();
                }
            }
        };

        ws.onclose = (ev) => {
            clearTimeout(connectTimeout);
            if (!settled) {
                settled = true;
                reject(new Error(ev.reason || `Video relay closed (${ev.code})`));
                return;
            }
            if (studioVideoState.ingestWs === ws) {
                studioVideoState.ingestWs = null;
            }
            if (studioVideoState.broadcastActive && ev.code !== 1000) {
                studioVideoState.broadcastStatusText = 'Network blip — reconnecting video stream...';
                if (onUiSync) onUiSync();
                if (studioVideoState.ingestReconnectTimer) clearTimeout(studioVideoState.ingestReconnectTimer);
                const attempt = studioVideoState.ingestReconnectAttempts || 0;
                const delayMs = attempt === 0 ? 450 : (attempt === 1 ? 950 : 1600);
                studioVideoState.ingestReconnectAttempts = Math.min(8, attempt + 1);
                studioVideoState.ingestReconnectTimer = setTimeout(async () => {
                    if (!studioVideoState.broadcastActive || !studioVideoState.ingestAuthConfig) return;
                    try {
                        const freshWs = await openVideoIngestWebSocket({
                            ...studioVideoState.ingestAuthConfig,
                            newSession: false
                        });
                        studioVideoState.ingestWs = freshWs;
                        studioVideoState.ingestReconnectAttempts = 0;
                        studioVideoState.broadcastStatusText = 'LIVE VIDEO FROM BROWSER';
                        studioVideoState.broadcastError = '';
                        if (typeof studioVideoState.flushQueueFn === 'function') {
                            studioVideoState.flushQueueFn();
                        }
                        if (onUiSync) onUiSync();
                    } catch (reErr) {
                        studioVideoState.broadcastError = `Reconnecting video: ${reErr.message}`;
                        if (onUiSync) onUiSync();
                    }
                }, delayMs);
            }
        };

        ws.onerror = () => {
            if (!settled) {
                clearTimeout(connectTimeout);
                settled = true;
                reject(new Error('Could not open video WebSocket to Cloud Relay.'));
            }
        };
    });
}

export async function startBrowserVideoBroadcast({
    relayBaseUrl,
    captureSourceMode,
    videoDeviceId,
    audioDeviceId,
    qualityPreset,
    adminAuth,
    previewEl,
    onTelemetry,
    onUiSync
}) {
    const urls = deriveVideoRelayUrls(relayBaseUrl);
    if (!urls.ingestWsUrl) {
        studioVideoState.broadcastError = 'Please enter a valid Cloud Relay URL first.';
        if (onUiSync) onUiSync();
        return null;
    }

    const mimeType = getSupportedVideoMimeType();
    if (!mimeType) {
        studioVideoState.broadcastError = 'This browser does not support MediaRecorder live video encoding. Use Chrome or Edge.';
        if (onUiSync) onUiSync();
        return null;
    }

    const preset = VIDEO_QUALITY_PRESETS[qualityPreset || studioVideoState.qualityPreset] || VIDEO_QUALITY_PRESETS.compact;
    studioVideoState.broadcastConnecting = true;
    studioVideoState.broadcastError = '';
    studioVideoState.captureSourceMode = captureSourceMode || studioVideoState.captureSourceMode;
    studioVideoState.selectedVideoDeviceId = videoDeviceId || studioVideoState.selectedVideoDeviceId;
    studioVideoState.selectedAudioDeviceId = audioDeviceId || studioVideoState.selectedAudioDeviceId;
    studioVideoState.qualityPreset = qualityPreset || studioVideoState.qualityPreset;
    studioVideoState.activeMimeType = mimeType;
    studioVideoState.broadcastStatusText = 'Opening camera & waking Cloud Relay...';
    if (onUiSync) onUiSync();

    try {
        const stream = await openSelectedVideoCapture(studioVideoState);
        attachPreviewVideoElement(previewEl);

        const probe = await probeRelayHealth(relayBaseUrl);
        if (!probe.ok) {
            throw new Error('Cloud Relay is offline or waking up. Wait a moment and retry.');
        }

        const ingestConfig = {
            ingestWsUrl: urls.ingestWsUrl,
            adminAuth,
            mimeType,
            preset,
            newSession: true,
            onTelemetry,
            onUiSync
        };
        studioVideoState.ingestAuthConfig = ingestConfig;
        const ws = await openVideoIngestWebSocket(ingestConfig);
        studioVideoState.ingestWs = ws;

        studioVideoState.broadcastActive = true;
        studioVideoState.broadcastConnecting = false;
        studioVideoState.broadcastBytesSent = 0;
        studioVideoState.broadcastStartedAt = Date.now();
        studioVideoState.ingestReconnectAttempts = 0;
        studioVideoState.outageQueue = [];
        studioVideoState.outageQueueBytes = 0;
        studioVideoState.broadcastStatusText = 'LIVE VIDEO FROM BROWSER';

        const MAX_VIDEO_OUTAGE_BYTES = 262144;
        const MAX_VIDEO_SEND_BACKLOG = 393216;
        const SEVERE_VIDEO_CONGESTION = 786432;
        let congestionHighSince = 0;

        const pushOutage = (buf) => {
            studioVideoState.outageQueue.push(buf);
            studioVideoState.outageQueueBytes += buf.byteLength;
            while (studioVideoState.outageQueueBytes > MAX_VIDEO_OUTAGE_BYTES && studioVideoState.outageQueue.length > 1) {
                const dropped = studioVideoState.outageQueue.shift();
                studioVideoState.outageQueueBytes -= dropped.byteLength;
            }
        };

        const drainQueue = () => {
            const sock = studioVideoState.ingestWs;
            if (!studioVideoState.broadcastActive || !sock || sock.readyState !== 1) return;
            while (studioVideoState.outageQueue.length > 0 && sock.bufferedAmount < MAX_VIDEO_SEND_BACKLOG) {
                const next = studioVideoState.outageQueue.shift();
                studioVideoState.outageQueueBytes -= next.byteLength;
                sock.send(next);
                studioVideoState.broadcastBytesSent += next.byteLength;
            }
        };
        studioVideoState.flushQueueFn = drainQueue;

        let recorder;
        try {
            recorder = new MediaRecorder(stream, {
                mimeType,
                videoBitsPerSecond: preset.videoBps,
                audioBitsPerSecond: preset.audioBps
            });
        } catch (_) {
            recorder = new MediaRecorder(stream, { mimeType });
        }
        studioVideoState.mediaRecorder = recorder;

        recorder.ondataavailable = async (ev) => {
            if (!studioVideoState.broadcastActive || !ev.data || ev.data.size === 0) return;
            const buf = await ev.data.arrayBuffer();
            const u8 = new Uint8Array(buf);
            const sock = studioVideoState.ingestWs;
            if (sock && sock.readyState === 1) {
                if (sock.bufferedAmount > SEVERE_VIDEO_CONGESTION) {
                    if (!congestionHighSince) congestionHighSince = Date.now();
                    if (Date.now() - congestionHighSince > 4000) {
                        congestionHighSince = 0;
                        pushOutage(u8);
                        try { sock.close(4009, 'Reset congested video uplink'); } catch (_) {}
                        return;
                    }
                } else {
                    congestionHighSince = 0;
                }
                drainQueue();
                if (sock.bufferedAmount < MAX_VIDEO_SEND_BACKLOG && studioVideoState.outageQueue.length === 0) {
                    sock.send(u8);
                    studioVideoState.broadcastBytesSent += u8.byteLength;
                } else {
                    pushOutage(u8);
                }
            } else {
                pushOutage(u8);
            }
        };

        recorder.start(500);
        if (onUiSync) onUiSync();
        return { ...urls, mimeType };
    } catch (err) {
        studioVideoState.broadcastConnecting = false;
        studioVideoState.broadcastActive = false;
        studioVideoState.broadcastError = err?.message || 'Could not start video broadcast.';
        studioVideoState.broadcastStatusText = studioVideoState.previewActive ? 'Camera Preview Ready (Offline)' : 'Video Studio Idle';
        if (studioVideoState.ingestWs) {
            try { studioVideoState.ingestWs.close(); } catch (_) {}
            studioVideoState.ingestWs = null;
        }
        if (onUiSync) onUiSync();
        return null;
    }
}

export function stopBrowserVideoBroadcast(onUiSync, { keepPreview = false } = {}) {
    if (studioVideoState.ingestReconnectTimer) {
        clearTimeout(studioVideoState.ingestReconnectTimer);
        studioVideoState.ingestReconnectTimer = null;
    }
    studioVideoState.broadcastActive = false;
    studioVideoState.broadcastConnecting = false;
    studioVideoState.ingestAuthConfig = null;
    studioVideoState.ingestReconnectAttempts = 0;
    studioVideoState.outageQueue = [];
    studioVideoState.outageQueueBytes = 0;
    studioVideoState.flushQueueFn = null;

    if (studioVideoState.mediaRecorder) {
        try {
            if (studioVideoState.mediaRecorder.state !== 'inactive') {
                studioVideoState.mediaRecorder.stop();
            }
        } catch (_) {}
        studioVideoState.mediaRecorder = null;
    }

    if (studioVideoState.ingestWs) {
        try {
            if (studioVideoState.ingestWs.readyState === 1) {
                studioVideoState.ingestWs.send(JSON.stringify({ type: 'stop' }));
            }
            studioVideoState.ingestWs.close(1000, 'admin-stop');
        } catch (_) {}
        studioVideoState.ingestWs = null;
    }

    if (!keepPreview) {
        if (studioVideoState.mediaStream) {
            studioVideoState.mediaStream.getTracks().forEach((t) => t.stop());
            studioVideoState.mediaStream = null;
        }
        studioVideoState.previewActive = false;
        studioVideoState.broadcastStatusText = 'Video Studio Idle';
    } else {
        studioVideoState.broadcastStatusText = 'Camera Preview Ready (Offline)';
    }

    if (onUiSync) onUiSync();
}

export async function pollStudioVideoStatus(relayBaseUrl) {
    const urls = deriveVideoRelayUrls(relayBaseUrl);
    if (!urls.statusUrl) {
        studioVideoState.relayStats = null;
        studioVideoState.relayReachable = null;
        studioVideoState.relayRttMs = null;
        studioVideoState.relayError = '';
        return null;
    }
    const t0 = performance.now();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3200);
    try {
        const res = await fetch(urls.statusUrl, { cache: 'no-store', signal: ctrl.signal });
        const rtt = Math.max(1, Math.round(performance.now() - t0));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        studioVideoState.relayStats = json;
        studioVideoState.relayRttMs = rtt;
        studioVideoState.relayReachable = true;
        studioVideoState.relayError = '';
        return json;
    } catch (err) {
        studioVideoState.relayReachable = false;
        studioVideoState.relayRttMs = null;
        studioVideoState.relayError = err?.name === 'AbortError' ? 'Relay waking (>3.2s)' : (err?.message || 'Unreachable');
        return null;
    } finally {
        clearTimeout(timer);
    }
}

export function formatVideoSessionDuration() {
    if (!studioVideoState.broadcastActive || !studioVideoState.broadcastStartedAt) {
        return formatDurationHms(studioVideoState.relayStats?.uptimeSec || 0);
    }
    return formatDurationHms(Math.floor((Date.now() - studioVideoState.broadcastStartedAt) / 1000));
}

export function formatVideoSentSize() {
    return formatBytesCompact(studioVideoState.broadcastBytesSent);
}
