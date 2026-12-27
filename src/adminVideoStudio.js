// ============================================================================
// DCLM OSUN II — Dual-Mode Browser Video Studio & Cloud Relay Telemetry Engine
// Supports:
//   1. Mode A: Direct Browser Camera / Screen / vMix Virtual Cam -> fMP4/WebM -> Relay /ws-video-ingest
//   2. Mode B: Unlimited External CDN Stream (YouTube Unlisted / Facebook / HLS .m3u8)
// ============================================================================

import {
    studioAudioState,
    formatDurationHms,
    formatBytesCompact,
    normalizeRelayBaseUrl,
    probeRelayHealth,
    resumeStudioAudioContext,
    connectExternalAudioStreamToDsp,
    disconnectVideoAudioFromDsp
} from './adminAudioStudio.js';

export const VIDEO_QUALITY_PRESETS = {
    economy: {
        label: '360p Ultra-Low Data (~350 kbps / 168 MB/hr — 2G/3G Mobile)',
        width: 640,
        height: 360,
        frameRate: 20,
        videoBps: 350000,
        audioBps: 24000,
        estMbPerHrPerViewer: 168
    },
    compact: {
        label: '480p Crisp Balanced (~580 kbps / 275 MB/hr — Sharp Mobile + Desktop Default)',
        width: 854,
        height: 480,
        frameRate: 24,
        videoBps: 580000,
        audioBps: 32000,
        estMbPerHrPerViewer: 275
    },
    standard: {
        label: '720p HD Smooth (~950 kbps / 449 MB/hr — Crisp 4G / Wi-Fi)',
        width: 1280,
        height: 720,
        frameRate: 24,
        videoBps: 950000,
        audioBps: 48000,
        estMbPerHrPerViewer: 449
    },
    hd: {
        label: '720p 30fps Studio (~1.45 Mbps / 681 MB/hr — High-Speed Fiber/Wi-Fi)',
        width: 1280,
        height: 720,
        frameRate: 30,
        videoBps: 1450000,
        audioBps: 64000,
        estMbPerHrPerViewer: 681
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
    userPausedPreview: false,
    broadcastActive: false,
    broadcastConnecting: false,
    broadcastStatusText: 'Video Studio Idle',
    broadcastError: '',
    activeVideoLabel: '',
    activeAudioLabel: '',
    audioTrackActive: false,
    audioWarning: '',
    broadcastBytesSent: 0,
    broadcastStartedAt: 0,
    activeMimeType: '',

    relayStats: null,
    relayRttMs: null,
    relayReachable: null,
    relayError: '',

    mediaStream: null,
    rawVideoStream: null,
    rawAudioStream: null,
    mediaRecorder: null,
    ingestWs: null,
    ingestAuthConfig: null,
    ingestReconnectTimer: null,
    ingestReconnectAttempts: 0,
    outageQueue: [],
    outageQueueBytes: 0,
    cachedInitSegment: null,
    flushQueueFn: null,
    recreateRecorderFn: null
};

function captureContainerInitHeader(u8, mimeType) {
    if (!u8 || u8.byteLength < 12) return null;
    if (String(mimeType || '').toLowerCase().includes('webm')) {
        const ebmlOk = u8[0] === 0x1a && u8[1] === 0x45 && u8[2] === 0xdf && u8[3] === 0xa3;
        if (!ebmlOk) return null;
        for (let i = 4; i + 3 < u8.length; i++) {
            if (u8[i] === 0x1f && u8[i + 1] === 0x43 && u8[i + 2] === 0xb6 && u8[i + 3] === 0x75) {
                return u8.slice(0, i);
            }
        }
        return null;
    }
    const parts = [];
    let pos = 0;
    let sawMoov = false;
    while (pos + 8 <= u8.length) {
        const size = ((u8[pos] << 24) | (u8[pos + 1] << 16) | (u8[pos + 2] << 8) | u8[pos + 3]) >>> 0;
        const type = String.fromCharCode(u8[pos + 4], u8[pos + 5], u8[pos + 6], u8[pos + 7]);
        if (size < 8 || pos + size > u8.length) break;
        if (type === 'moof' || type === 'mdat') break;
        parts.push(u8.subarray(pos, pos + size));
        if (type === 'moov') {
            sawMoov = true;
            pos += size;
            break;
        }
        pos += size;
    }
    if (!sawMoov || parts.length === 0) return null;
    const total = parts.reduce((s, p) => s + p.byteLength, 0);
    const out = new Uint8Array(total);
    let off = 0;
    for (const p of parts) {
        out.set(p, off);
        off += p.byteLength;
    }
    return out;
}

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
        'video/mp4;codecs=avc1.64001F,mp4a.40.2',
        'video/mp4;codecs=avc1.4D401F,mp4a.40.2',
        'video/mp4;codecs=avc1.64001E,mp4a.40.2',
        'video/mp4;codecs=avc1.4D401E,mp4a.40.2',
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/mp4',
        'video/webm'
    ];
    return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}

function releaseActiveCaptureStreams() {
    disconnectVideoAudioFromDsp();
    const stopStream = (s) => {
        if (!s) return;
        try { s.getTracks().forEach((t) => t.stop()); } catch (_) {}
    };
    // Only stop hardware capture streams (rawVideoStream & rawAudioStream).
    // Do NOT stop composed mediaStream tracks here because its audio track is the singleton DSP videoDestNode track!
    stopStream(studioVideoState.rawVideoStream);
    stopStream(studioVideoState.rawAudioStream);
    studioVideoState.rawVideoStream = null;
    studioVideoState.rawAudioStream = null;
    studioVideoState.mediaStream = null;
    studioVideoState.activeVideoLabel = '';
    studioVideoState.activeAudioLabel = '';
    studioVideoState.audioTrackActive = false;
}

export function pauseVideoPreview(previewEl, onUiSync) {
    studioVideoState.userPausedPreview = true;
    activeCaptureSignature = '';
    releaseActiveCaptureStreams();
    attachPreviewVideoElement(previewEl);
    studioVideoState.previewActive = false;
    studioVideoState.audioWarning = '';
    if (!studioVideoState.broadcastActive) {
        studioVideoState.broadcastStatusText = 'Video Studio Idle';
    }
    if (onUiSync) onUiSync();
}

export async function refreshVideoInputDevices(requestPermission = false) {
    if (!navigator.mediaDevices?.enumerateDevices) {
        studioVideoState.broadcastError = 'Camera & capture selection requires HTTPS in a modern browser (Chrome/Edge).';
        return { videoInputs: [], audioInputs: [] };
    }

    if (requestPermission && navigator.mediaDevices.getUserMedia) {
        // Request permission on video and audio cleanly, then release immediately so all virtual cameras (vMix/OBS) remain unlocked
        let tempVid = null;
        let tempAud = null;
        try {
            tempVid = await navigator.mediaDevices.getUserMedia({ video: true, audio: false }).catch(() => null);
            tempAud = await navigator.mediaDevices.getUserMedia({ audio: true, video: false }).catch(() => null);
        } finally {
            tempVid?.getTracks().forEach((t) => t.stop());
            tempAud?.getTracks().forEach((t) => t.stop());
        }
        // Breather lets Windows DirectShow/MediaFoundation virtual cameras (vMix Video) finish releasing handles
        await new Promise((r) => setTimeout(r, 160));
    }

    const devices = await navigator.mediaDevices.enumerateDevices();
    const rawVideos = devices.filter((d) => d.kind === 'videoinput');
    const hasRealVideoIds = rawVideos.some((d) => Boolean(d.deviceId));
    const videoInputs = (hasRealVideoIds ? rawVideos.filter((d) => Boolean(d.deviceId)) : rawVideos)
        .map((d, i) => ({
            deviceId: d.deviceId || '',
            label: d.label || `Camera / Capture Device ${i + 1} (Grant Camera Permission)`
        }));

    const rawAudios = devices.filter((d) => d.kind === 'audioinput');
    const hasRealAudioIds = rawAudios.some((d) => Boolean(d.deviceId));
    const audioInputs = (hasRealAudioIds ? rawAudios.filter((d) => Boolean(d.deviceId)) : rawAudios)
        .map((d, i) => ({
            deviceId: d.deviceId || '',
            label: d.label || `Microphone / Line-In ${i + 1}`
        }));

    studioVideoState.videoInputs = videoInputs;
    studioVideoState.audioInputs = audioInputs;

    const validVideos = videoInputs.filter((d) => Boolean(d.deviceId));
    if (validVideos.length > 0) {
        if (!validVideos.some((d) => d.deviceId === studioVideoState.selectedVideoDeviceId)) {
            studioVideoState.selectedVideoDeviceId = validVideos[0].deviceId;
        }
    } else if (!studioVideoState.selectedVideoDeviceId) {
        studioVideoState.selectedVideoDeviceId = 'default';
    }

    const validAudios = audioInputs.filter((d) => Boolean(d.deviceId));
    if (validAudios.length > 0) {
        if (!validAudios.some((d) => d.deviceId === studioVideoState.selectedAudioDeviceId)) {
            studioVideoState.selectedAudioDeviceId = validAudios[0].deviceId;
        }
    } else if (!studioVideoState.selectedAudioDeviceId) {
        studioVideoState.selectedAudioDeviceId = 'default';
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

function verifyStrictCameraMatch(stream, expectedDeviceId, expectedLabel) {
    const track = stream?.getVideoTracks?.()[0];
    if (!track) {
        return { ok: false, reason: `No active video track returned for "${expectedLabel}".` };
    }
    const settingsId = track.getSettings?.()?.deviceId || '';
    if (expectedDeviceId && settingsId && settingsId !== expectedDeviceId) {
        return {
            ok: false,
            reason: `Browser returned "${track.label || 'System Camera'}" instead of "${expectedLabel}".`
        };
    }
    const expLower = String(expectedLabel || '').toLowerCase();
    const gotLower = String(track.label || '').toLowerCase();
    if ((expLower.includes('vmix') || expLower.includes('obs') || expLower.includes('virtual')) && gotLower && !settingsId) {
        if (!gotLower.includes('vmix') && !gotLower.includes('obs') && !gotLower.includes('virtual')) {
            return {
                ok: false,
                reason: `Browser fell back to "${track.label}" instead of "${expectedLabel}".`
            };
        }
    }
    return { ok: true, track };
}

async function openVideoTrackOnly({ captureSourceMode, videoDeviceId, preset }) {
    if (captureSourceMode === 'screen') {
        if (!navigator.mediaDevices.getDisplayMedia) {
            throw new Error('Screen / window capture is not supported in this browser.');
        }
        return navigator.mediaDevices.getDisplayMedia({
            video: {
                width: { ideal: preset.width },
                height: { ideal: preset.height },
                frameRate: { ideal: preset.frameRate }
            },
            audio: true
        });
    }

    const explicitSelected = Boolean(videoDeviceId && videoDeviceId !== 'default');
    const selectedLabel = studioVideoState.videoInputs.find((d) => d.deviceId === videoDeviceId)?.label || 'Selected Camera / vMix';
    const isVirtualCam = /vmix|obs|virtual|ndi|capture/i.test(selectedLabel);

    if (explicitSelected) {
        const attempts = [
            {
                deviceId: { exact: videoDeviceId },
                width: { ideal: preset.width },
                height: { ideal: preset.height },
                frameRate: { ideal: preset.frameRate }
            },
            // Virtual cams (vMix Video, OBS) frequently lock native 1280x720 25p/30p output on DirectShow
            {
                deviceId: { exact: videoDeviceId },
                width: { ideal: 1280 },
                height: { ideal: 720 }
            },
            {
                deviceId: { exact: videoDeviceId }
            }
        ];

        let lastErr = null;
        for (const videoConstraint of attempts) {
            try {
                const candidate = await navigator.mediaDevices.getUserMedia({
                    video: videoConstraint,
                    audio: false
                });
                const check = verifyStrictCameraMatch(candidate, videoDeviceId, selectedLabel);
                if (check.ok) {
                    return candidate;
                }
                candidate.getTracks().forEach((t) => t.stop());
                lastErr = new Error(check.reason);
            } catch (err) {
                lastErr = err;
            }
        }

        const errLabel = lastErr?.message || lastErr?.name || 'Camera unavailable';
        if (isVirtualCam) {
            throw new Error(
                `Could not open "${selectedLabel}" (${errLabel}). On vMix: click the red "External" button ON at the bottom bar, set External Output to 1280x720 25p/30p, or switch Source Mode above to "Screen / vMix Window" to share vMix directly.`
            );
        }
        throw new Error(
            `Could not open "${selectedLabel}" (${errLabel}). Check browser camera permission and ensure no other app holds this camera.`
        );
    }

    try {
        return await navigator.mediaDevices.getUserMedia({
            video: {
                width: { ideal: preset.width },
                height: { ideal: preset.height },
                frameRate: { ideal: preset.frameRate }
            },
            audio: false
        });
    } catch (_) {
        return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    }
}

async function openAudioTrackForVideo({ screenStream, audioDeviceId, audioProfile }) {
    // If Screen Share already includes system audio, process it via Broadcast DSP
    if (screenStream && screenStream.getAudioTracks().length > 0) {
        return {
            stream: screenStream,
            warning: '',
            label: screenStream.getAudioTracks()[0]?.label || 'Screen / Tab Audio'
        };
    }
    if (!navigator.mediaDevices?.getUserMedia) {
        return { stream: null, warning: 'Audio capture unavailable in this browser.', label: 'None' };
    }

    const isVoice = audioProfile === 'voice';
    // Omit rigid sampleRate/channelCount so Windows WASAPI & vMix Audio (48kHz) connect reliably at native rate
    const baseConstraints = {
        echoCancellation: isVoice,
        noiseSuppression: isVoice,
        autoGainControl: false
    };

    const explicitSelected = Boolean(audioDeviceId && audioDeviceId !== 'default');
    const selectedLabel = studioVideoState.audioInputs.find((d) => d.deviceId === audioDeviceId)?.label || 'Selected Audio Input';
    let explicitErr = '';

    if (explicitSelected) {
        try {
            const s = await navigator.mediaDevices.getUserMedia({
                audio: { ...baseConstraints, deviceId: { exact: audioDeviceId } },
                video: false
            });
            return { stream: s, warning: '', label: s.getAudioTracks()[0]?.label || selectedLabel };
        } catch (err1) {
            explicitErr = err1?.name || err1?.message || 'Unavailable';
            try {
                const s = await navigator.mediaDevices.getUserMedia({
                    audio: { deviceId: { exact: audioDeviceId } },
                    video: false
                });
                return { stream: s, warning: '', label: s.getAudioTracks()[0]?.label || selectedLabel };
            } catch (err2) {
                explicitErr = err2?.name || err2?.message || explicitErr;
            }
        }
    }

    try {
        const fallback = await navigator.mediaDevices.getUserMedia({ audio: baseConstraints, video: false });
        const fbLabel = fallback.getAudioTracks()[0]?.label || 'Default Microphone';
        const warning = explicitSelected
            ? `Could not open "${selectedLabel}" (${explicitErr}); using "${fbLabel}" instead.`
            : '';
        return { stream: fallback, warning, label: fbLabel };
    } catch (errFallback) {
        const simple = await navigator.mediaDevices.getUserMedia({ audio: true, video: false }).catch(() => null);
        if (simple) {
            const fbLabel = simple.getAudioTracks()[0]?.label || 'Default Microphone';
            const warning = explicitSelected
                ? `Could not open "${selectedLabel}" (${explicitErr}); using "${fbLabel}" instead.`
                : '';
            return { stream: simple, warning, label: fbLabel };
        }
        return {
            stream: null,
            warning: explicitSelected
                ? `No audio entering video: "${selectedLabel}" failed (${explicitErr}) and no fallback mic was permitted.`
                : `No microphone / Line-In audio detected (${errFallback?.name || 'Permission or hardware missing'}).`,
            label: 'None (Video Silent)'
        };
    }
}

let activeCaptureSignature = '';
let deviceWatcherAttached = false;

export function attachVideoDeviceWatcher(onChanged) {
    if (deviceWatcherAttached || !navigator.mediaDevices?.addEventListener) return;
    deviceWatcherAttached = true;
    navigator.mediaDevices.addEventListener('devicechange', async () => {
        const res = await refreshVideoInputDevices(false).catch(() => null);
        if (res && typeof onChanged === 'function') onChanged(res);
    });
}

async function openSelectedVideoCapture({ captureSourceMode = 'camera', videoDeviceId, selectedVideoDeviceId, audioDeviceId, selectedAudioDeviceId, qualityPreset = 'standard' } = {}) {
    if (!navigator.mediaDevices) {
        throw new Error('Camera & screen capture requires HTTPS.');
    }

    const resolvedVideoId = videoDeviceId || selectedVideoDeviceId || 'default';
    const resolvedAudioId = audioDeviceId || selectedAudioDeviceId || 'default';

    const reqSig = `${captureSourceMode || ''}|${resolvedVideoId || ''}|${resolvedAudioId || ''}|${qualityPreset || ''}|${studioAudioState.audioProfile || 'music'}`;
    const existingVid = studioVideoState.mediaStream?.getVideoTracks?.()[0];
    if (studioVideoState.previewActive && activeCaptureSignature === reqSig && existingVid && existingVid.readyState === 'live') {
        return studioVideoState.mediaStream;
    }

    const hadPriorStream = Boolean(studioVideoState.rawVideoStream || studioVideoState.mediaStream);
    // Release prior camera handles BEFORE opening vMix/USB devices (avoids DirectShow NotReadableError)
    releaseActiveCaptureStreams();
    activeCaptureSignature = '';
    if (hadPriorStream) {
        await new Promise((r) => setTimeout(r, 180));
    }

    const preset = VIDEO_QUALITY_PRESETS[qualityPreset] || VIDEO_QUALITY_PRESETS.standard;
    const rawVideoStream = await openVideoTrackOnly({ captureSourceMode, videoDeviceId: resolvedVideoId, preset });
    const rawVideoTrack = rawVideoStream.getVideoTracks()[0];
    if (rawVideoTrack && 'contentHint' in rawVideoTrack) {
        try { rawVideoTrack.contentHint = captureSourceMode === 'screen' ? 'detail' : 'motion'; } catch (_) {}
    }
    const audioResult = await openAudioTrackForVideo({
        screenStream: captureSourceMode === 'screen' ? rawVideoStream : null,
        audioDeviceId: resolvedAudioId,
        audioProfile: studioAudioState.audioProfile || 'music'
    });
    const rawAudioStream = audioResult.stream;

    let finalAudioTracks = [];
    if (rawAudioStream && rawAudioStream.getAudioTracks().length > 0) {
        const dspOut = await connectExternalAudioStreamToDsp(rawAudioStream);
        finalAudioTracks = dspOut.processedTracks || rawAudioStream.getAudioTracks();
    }

    const composed = new MediaStream([
        ...rawVideoStream.getVideoTracks(),
        ...finalAudioTracks
    ]);

    await refreshVideoInputDevices(false).catch(() => {});
    studioVideoState.rawVideoStream = rawVideoStream;
    studioVideoState.rawAudioStream = rawAudioStream && rawAudioStream !== rawVideoStream ? rawAudioStream : null;
    studioVideoState.mediaStream = composed;
    studioVideoState.activeVideoLabel = rawVideoTrack?.label || (captureSourceMode === 'screen' ? 'Screen / Window Share' : 'Camera');
    studioVideoState.activeAudioLabel = audioResult.label || (finalAudioTracks[0]?.label || 'None');
    studioVideoState.audioTrackActive = finalAudioTracks.length > 0;
    studioVideoState.audioWarning = audioResult.warning || (finalAudioTracks.length === 0 ? 'No audio input attached — check Microphone or vMix Audio permission.' : '');
    studioVideoState.previewActive = true;
    activeCaptureSignature = reqSig;
    return composed;
}

export async function startVideoPreviewTest({ captureSourceMode, videoDeviceId, audioDeviceId, qualityPreset }, previewEl, onUiSync) {
    studioVideoState.broadcastError = '';
    studioVideoState.userPausedPreview = false;
    studioVideoState.captureSourceMode = captureSourceMode || studioVideoState.captureSourceMode;
    if (videoDeviceId) studioVideoState.selectedVideoDeviceId = videoDeviceId;
    if (audioDeviceId) studioVideoState.selectedAudioDeviceId = audioDeviceId;
    studioVideoState.qualityPreset = qualityPreset || studioVideoState.qualityPreset;
    resumeStudioAudioContext().catch(() => {});

    try {
        await openSelectedVideoCapture({
            captureSourceMode: studioVideoState.captureSourceMode,
            videoDeviceId: studioVideoState.selectedVideoDeviceId,
            audioDeviceId: studioVideoState.selectedAudioDeviceId,
            qualityPreset: studioVideoState.qualityPreset
        });
        attachPreviewVideoElement(previewEl);
        studioVideoState.broadcastStatusText = 'Camera Preview Ready (Offline)';
        if (onUiSync) onUiSync();
        return true;
    } catch (err) {
        releaseActiveCaptureStreams();
        attachPreviewVideoElement(previewEl);
        activeCaptureSignature = '';
        studioVideoState.broadcastError = err?.message || 'Could not access camera or screen source.';
        studioVideoState.previewActive = false;
        studioVideoState.broadcastStatusText = 'Camera Error (Preview Cleared)';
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
                if (msg.hasInit === false) {
                    if (studioVideoState.cachedInitSegment && ws.readyState === 1) {
                        try { ws.send(studioVideoState.cachedInitSegment); } catch (_) {}
                    } else if (typeof studioVideoState.recreateRecorderFn === 'function') {
                        studioVideoState.recreateRecorderFn();
                    }
                }
                resolve(ws);
            } else if (msg.type === 'need-init') {
                if (studioVideoState.cachedInitSegment && ws.readyState === 1) {
                    try { ws.send(studioVideoState.cachedInitSegment); } catch (_) {}
                } else if (typeof studioVideoState.recreateRecorderFn === 'function') {
                    studioVideoState.recreateRecorderFn();
                }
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
                const scheduleVideoRetry = () => {
                    if (!studioVideoState.broadcastActive || !studioVideoState.ingestAuthConfig) return;
                    studioVideoState.broadcastStatusText = 'Network blip — reconnecting video stream...';
                    if (onUiSync) onUiSync();
                    if (studioVideoState.ingestReconnectTimer) clearTimeout(studioVideoState.ingestReconnectTimer);
                    const attempt = studioVideoState.ingestReconnectAttempts || 0;
                    const delayMs = attempt === 0 ? 450 : (attempt === 1 ? 1000 : (attempt === 2 ? 2000 : 3500));
                    studioVideoState.ingestReconnectAttempts = Math.min(12, attempt + 1);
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
                            scheduleVideoRetry();
                        }
                    }, delayMs);
                };
                scheduleVideoRetry();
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

    const preset = VIDEO_QUALITY_PRESETS[qualityPreset || studioVideoState.qualityPreset] || VIDEO_QUALITY_PRESETS.standard;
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
        await resumeStudioAudioContext().catch(() => {});
        const stream = await openSelectedVideoCapture({
            captureSourceMode: studioVideoState.captureSourceMode,
            videoDeviceId: studioVideoState.selectedVideoDeviceId,
            audioDeviceId: studioVideoState.selectedAudioDeviceId,
            qualityPreset: studioVideoState.qualityPreset
        });
        attachPreviewVideoElement(previewEl);
        if (stream.getAudioTracks().length === 0 && !studioVideoState.audioWarning) {
            studioVideoState.audioWarning = 'Broadcasting video without audio: no microphone or vMix Audio input detected.';
        }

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
        studioVideoState.cachedInitSegment = null;
        studioVideoState.broadcastStatusText = 'LIVE VIDEO FROM BROWSER';

        const MAX_VIDEO_OUTAGE_BYTES = 2097152; // ~40s cushion during cellular blips
        const MAX_VIDEO_SEND_BACKLOG = 2097152;
        const SEVERE_VIDEO_CONGESTION = 4194304;
        let congestionHighSince = 0;
        let initAcc = new Uint8Array(0);
        let needInitSentOnConnect = false;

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

        const createAndStartRecorder = () => {
            if (studioVideoState.mediaRecorder) {
                try {
                    studioVideoState.mediaRecorder.ondataavailable = null;
                    if (studioVideoState.mediaRecorder.state !== 'inactive') {
                        studioVideoState.mediaRecorder.stop();
                    }
                } catch (_) {}
            }
            initAcc = new Uint8Array(0);
            needInitSentOnConnect = false;

            let recorder;
            try {
                recorder = new MediaRecorder(stream, {
                    mimeType,
                    videoBitsPerSecond: preset.videoBps,
                    audioBitsPerSecond: preset.audioBps,
                    videoKeyFrameIntervalDuration: 1500
                });
            } catch (_) {
                try {
                    recorder = new MediaRecorder(stream, {
                        mimeType,
                        videoBitsPerSecond: preset.videoBps,
                        audioBitsPerSecond: preset.audioBps
                    });
                } catch (_) {
                    recorder = new MediaRecorder(stream, { mimeType });
                }
            }
            studioVideoState.mediaRecorder = recorder;

            recorder.ondataavailable = async (ev) => {
                if (!studioVideoState.broadcastActive || !ev.data || ev.data.size === 0) return;
                const buf = await ev.data.arrayBuffer();
                const u8 = new Uint8Array(buf);

                if (!studioVideoState.cachedInitSegment && initAcc.byteLength < 262144) {
                    const combined = new Uint8Array(initAcc.byteLength + u8.byteLength);
                    combined.set(initAcc, 0);
                    combined.set(u8, initAcc.byteLength);
                    initAcc = combined;
                    const extracted = captureContainerInitHeader(initAcc, mimeType);
                    if (extracted) {
                        studioVideoState.cachedInitSegment = extracted;
                        initAcc = new Uint8Array(0);
                    }
                }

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

            recorder.start(400);
        };
        studioVideoState.recreateRecorderFn = createAndStartRecorder;
        createAndStartRecorder();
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
        studioVideoState.userPausedPreview = true;
        activeCaptureSignature = '';
        releaseActiveCaptureStreams();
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
