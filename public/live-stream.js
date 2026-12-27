// ==========================================================================
// DCLM OSUN II — Watch Live Premium Streaming & Interactive Logic Controller
// Features: HLS.js Engine, Sermon Notepad Auto-save/Export, Clipboard Sharing,
// Support Ticketing Overlay, Pulsing Viewer Counts, and Database Chat Delegation.
// ==========================================================================

const liveStreamState = {
    notesFontSize: 14,
    viewerBaseCount: 345,
    viewerIntervalId: null
};

// Global Boot Trigger Hooks
document.addEventListener("DOMContentLoaded", () => {
    const player = document.getElementById("live-video-player");
    if (player && !player.dataset.unmuteListenerAttached) {
        player.dataset.unmuteListenerAttached = "1";
        player.addEventListener("volumechange", () => syncUnmuteOverlayState(player));
        player.addEventListener("play", () => syncUnmuteOverlayState(player));
        player.addEventListener("pause", () => syncUnmuteOverlayState(player));
    }
    // Check if we are currently active on the live view tab
    const liveView = document.getElementById("live-view");
    if (liveView && liveView.classList.contains("active")) {
        activateLiveViewSystems();
    }
});

// Intercept routing switches from app.js to trigger systems boot
const originalSwitchTab = window.switchTab;
window.switchTab = function(clickedElement, targetView) {
    if (originalSwitchTab) {
        originalSwitchTab(clickedElement, targetView);
    }
    
    if (targetView === 'live') {
        setTimeout(activateLiveViewSystems, 100);
    } else {
        deactivateLiveViewSystems();
    }
};

// ==========================================================================
// CORE BOOT SYSTEM INITIALIZERS
// ==========================================================================
function activateLiveViewSystems() {
    console.log("[Live-Stream] Booting active streaming and interactive engines...");
    
    // Load local notepad
    loadSermonNotes();
    
    // Check stream URLs and initialize player / presence
    syncActiveLivestreamPlayer();
}

function deactivateLiveViewSystems() {
    console.log("[Live-Stream] Leaving live view tab / pausing active streams...");
    
    // Announce departure from multi-device live viewer presence
    if (window.leaveVideoPresence) {
        window.leaveVideoPresence();
    }
    
    if (liveStreamState.viewerIntervalId) {
        clearInterval(liveStreamState.viewerIntervalId);
        liveStreamState.viewerIntervalId = null;
    }

    // Tear down WebSocket + MSE low-latency engine if active
    stopWsMseVideoLive(document.getElementById("live-video-player"));
    activeStreamSignature = '';
    if (hlsInstance) {
        try { hlsInstance.destroy(); } catch (_) {}
        hlsInstance = null;
    }

    const wrapper = document.getElementById("video-player-wrapper");
    if (wrapper?.classList.contains("css-fullscreen")) {
        wrapper.classList.remove("css-fullscreen");
        document.body.style.overflow = "";
        updateFullscreenButtonsUi(false);
    }
    
    // Pause native video player
    const player = document.getElementById("live-video-player");
    if (player) {
        player.pause();
        player.playbackRate = 1.0;
    }
    const unmuteBtn = document.getElementById("video-unmute-overlay-btn");
    if (unmuteBtn) unmuteBtn.style.display = "none";

    // Mute/pause iframe embed
    const iframeWrapper = document.getElementById("live-iframe-wrapper");
    const iframe = document.getElementById("live-embed-iframe");
    if (iframeWrapper && iframe) {
        const currentSrc = iframe.src;
        if (currentSrc && currentSrc !== "about:blank") {
            iframe.dataset.pausedSrc = currentSrc;
            iframe.src = "";
        }
    }
}

// ==========================================================================
// UNIVERSAL VIDEO STREAM ENGINE CONTROLLER (YouTube, Facebook, Relay WS/MSE, HLS, MP4)
// ==========================================================================
let hlsInstance = null;
let wsVideoController = null;
let activeStreamSignature = '';

function pauseBackgroundAudioForVideo() {
    const gp = document.getElementById("global-radio-player");
    if (gp && !gp.paused) {
        try { gp.pause(); } catch (_) {}
    }
}

function setVideoStatusBadge(text, color = "#38ef7d", bg = "rgba(56, 239, 125, 0.1)") {
    const statusText = document.getElementById("stream-status-text");
    if (!statusText) return;
    statusText.textContent = text;
    statusText.style.color = color;
    statusText.style.backgroundColor = bg;
}

function syncUnmuteOverlayState(videoElement) {
    const unmuteBtn = document.getElementById("video-unmute-overlay-btn");
    if (!unmuteBtn || !videoElement) return;
    const show = Boolean(videoElement.muted && !videoElement.paused && videoElement.style.display !== 'none');
    unmuteBtn.style.display = show ? "inline-flex" : "none";
}

window.unmuteLiveVideo = function() {
    const player = document.getElementById("live-video-player");
    if (!player) return;
    player.muted = false;
    player.volume = 1.0;
    player.play().catch(() => {});
    syncUnmuteOverlayState(player);
    setVideoStatusBadge("Sanctuary Live Video (Audio Active)");
};

function attemptAutoPlayVideo(videoElement, liveLabel) {
    if (!videoElement) return;
    if (!videoElement.dataset.unmuteListenerAttached) {
        videoElement.dataset.unmuteListenerAttached = "1";
        videoElement.addEventListener("volumechange", () => syncUnmuteOverlayState(videoElement));
        videoElement.addEventListener("play", () => syncUnmuteOverlayState(videoElement));
    }
    const playPromise = videoElement.play();
    if (!playPromise || typeof playPromise.then !== 'function') {
        pauseBackgroundAudioForVideo();
        syncUnmuteOverlayState(videoElement);
        return;
    }
    playPromise.then(() => {
        pauseBackgroundAudioForVideo();
        syncUnmuteOverlayState(videoElement);
        if (liveLabel && !videoElement.muted) setVideoStatusBadge(liveLabel);
    }).catch((err) => {
        if (err && (err.name === 'NotAllowedError' || /user/i.test(err.message || ''))) {
            videoElement.muted = true;
            videoElement.play().then(() => {
                pauseBackgroundAudioForVideo();
                syncUnmuteOverlayState(videoElement);
                setVideoStatusBadge("Live Video Playing (Tap Unmute for sound)", "#facc15", "rgba(250, 204, 21, 0.12)");
            }).catch(() => {
                setVideoStatusBadge("Tap Play to start Live Video", "#facc15", "rgba(250, 204, 21, 0.12)");
            });
        }
    });
}

// Universal Video Stream URL Parser
function parseVideoStreamUrl(rawUrl, settings) {
    if (!rawUrl || typeof rawUrl !== 'string') {
        return { type: 'empty', url: '' };
    }
    const url = rawUrl.trim();
    if (!url) return { type: 'empty', url: '' };

    const meta = settings || window._liveVideoSettings || {};

    // 1. YouTube (watch?v=, youtu.be/, /live/, /embed/, /shorts/)
    const ytMatch = url.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?|live)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/ ]{11})/i);
    if (ytMatch && ytMatch[1]) {
        const videoId = ytMatch[1];
        return {
            type: 'youtube',
            videoId: videoId,
            embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1`,
            url: url
        };
    }

    // 2. Facebook Live / Videos (facebook.com/.../videos/... or fb.watch/...)
    if (/facebook\.com|fb\.watch/i.test(url)) {
        return {
            type: 'facebook',
            embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=false&autoplay=true`,
            url: url
        };
    }

    // 3. Direct Browser Studio Cloud Relay (/video-live + /ws-video-live + /video-live.m3u8)
    if (meta.sourceMode === 'browser-relay' || meta.wsVideoUrl || /\/video-live(?:$|\?)/i.test(url)) {
        const wsVideoUrl = meta.wsVideoUrl || url.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:').replace(/\/video-live(?:$|\?.*)/i, '/ws-video-live');
        const hlsVideoUrl = meta.hlsVideoUrl || url.replace(/\/video-live(?:$|\?.*)/i, '/video-live.m3u8');
        return {
            type: 'relay-video',
            url: url,
            wsUrl: wsVideoUrl,
            hlsUrl: hlsVideoUrl,
            mimeType: meta.mimeType || 'video/mp4;codecs=avc1.42E01E,mp4a.40.2'
        };
    }

    // 4. HLS (.m3u8)
    if (/\.m3u8(?:$|\?)/i.test(url)) {
        return {
            type: 'hls',
            url: url
        };
    }

    // 5. Direct HTML5 Video (mp4, webm, ogg)
    if (/\.(mp4|webm|ogg)(?:$|\?)/i.test(url)) {
        return {
            type: 'video',
            url: url
        };
    }

    // 6. Generic embed / iframe
    if (url.includes('/embed') || url.includes('player.')) {
        return {
            type: 'iframe',
            embedUrl: url,
            url: url
        };
    }

    // Default fallback: treat as HLS / direct stream
    return {
        type: 'hls',
        url: url
    };
}
window.parseVideoStreamUrl = parseVideoStreamUrl;

function stopWsMseVideoLive(videoElement) {
    const ctrl = wsVideoController;
    wsVideoController = null;
    if (ctrl) {
        ctrl.active = false;
        if (ctrl.reconnectTimer) {
            clearTimeout(ctrl.reconnectTimer);
            ctrl.reconnectTimer = null;
        }
        if (ctrl.latencySyncTimer) {
            clearInterval(ctrl.latencySyncTimer);
            ctrl.latencySyncTimer = null;
        }
        if (ctrl.ws) {
            try { ctrl.ws.close(1000, 'viewer-stop'); } catch (_) {}
            ctrl.ws = null;
        }
        if (ctrl.ms && ctrl.ms.readyState === 'open' && ctrl.sb && !ctrl.sb.updating) {
            try { ctrl.ms.endOfStream(); } catch (_) {}
        }
        if (ctrl.objectUrl) {
            try { URL.revokeObjectURL(ctrl.objectUrl); } catch (_) {}
        }
    }
    if (videoElement) {
        videoElement.playbackRate = 1.0;
        if (videoElement.dataset && videoElement.dataset.wsMseActive === '1') {
            videoElement.removeAttribute('src');
            try { videoElement.load(); } catch (_) {}
            delete videoElement.dataset.wsMseActive;
        }
    }
}

function startHlsOrDirectVideo(videoElement, hlsUrl, directUrl) {
    if (!videoElement) return;
    const targetHls = hlsUrl || directUrl;
    if (!targetHls) return;

    if (hlsInstance) {
        try { hlsInstance.destroy(); } catch (_) {}
        hlsInstance = null;
    }

    const canNativeHls = videoElement.canPlayType('application/vnd.apple.mpegurl') || videoElement.canPlayType('application/x-mpegURL');
    if (typeof Hls !== 'undefined' && Hls.isSupported() && /\.m3u8(?:$|\?)/i.test(targetHls)) {
        hlsInstance = new Hls({
            enableWorker: true,
            lowLatencyMode: true,
            liveSyncDurationCount: 1,
            liveMaxLatencyDurationCount: 2,
            backBufferLength: 10,
            maxBufferLength: 3,
            maxMaxBufferLength: 6
        });
        hlsInstance.loadSource(targetHls);
        hlsInstance.attachMedia(videoElement);
        hlsInstance.on(Hls.Events.MANIFEST_PARSED, () => {
            attemptAutoPlayVideo(videoElement, "Sanctuary HQ Feed Active (HLS)");
        });
        hlsInstance.on(Hls.Events.ERROR, (event, data) => {
            if (!data.fatal) return;
            if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
                hlsInstance?.startLoad();
            } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
                hlsInstance?.recoverMediaError();
            } else if (directUrl && directUrl !== targetHls) {
                try { hlsInstance?.destroy(); } catch (_) {}
                hlsInstance = null;
                videoElement.src = directUrl;
                attemptAutoPlayVideo(videoElement, "Sanctuary HQ Feed Active");
            }
        });
    } else if (canNativeHls && /\.m3u8(?:$|\?)/i.test(targetHls)) {
        videoElement.src = targetHls;
        videoElement.onloadedmetadata = () => attemptAutoPlayVideo(videoElement, "Sanctuary HQ Feed Active");
    } else if (directUrl) {
        videoElement.src = directUrl;
        attemptAutoPlayVideo(videoElement, "Sanctuary HQ Feed Active");
    }
}

function startWsMseVideoLive(videoElement, parsed) {
    stopWsMseVideoLive(videoElement);

    const hasMse = typeof window.MediaSource !== 'undefined';
    if (!hasMse || !parsed.wsUrl) {
        startHlsOrDirectVideo(videoElement, parsed.hlsUrl, parsed.url);
        return;
    }

    const ms = new MediaSource();
    const objectUrl = URL.createObjectURL(ms);
    const ctrl = {
        active: true,
        ms,
        sb: null,
        ws: null,
        objectUrl,
        sessionId: '',
        mimeType: parsed.mimeType || 'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        appendQueue: [],
        firstPlayTried: false,
        reconnectAttempts: 0,
        reconnectTimer: null,
        latencySyncTimer: null
    };
    wsVideoController = ctrl;

    videoElement.dataset.wsMseActive = '1';
    videoElement.src = objectUrl;
    setVideoStatusBadge("Connecting to Low-Latency Video Studio...", "#38bdf8", "rgba(56, 189, 248, 0.12)");

    const pruneAndCatchUp = () => {
        if (!ctrl.active || !ctrl.sb || ctrl.sb.updating || ms.readyState !== 'open') return;
        try {
            const buf = ctrl.sb.buffered;
            if (!buf || buf.length === 0) return;
            const start = buf.start(0);
            const end = buf.end(buf.length - 1);
            const cur = videoElement.currentTime || 0;
            if (cur - start > 14 && cur - 8 > start) {
                ctrl.sb.remove(start, cur - 8);
                return;
            }
            const drift = end - cur;
            if (!videoElement.paused && drift > 2.4) {
                videoElement.currentTime = Math.max(start, end - 0.4);
                videoElement.playbackRate = 1.0;
            } else if (!videoElement.paused && drift > 1.05) {
                videoElement.playbackRate = 1.08;
            } else if (drift <= 0.65 && videoElement.playbackRate !== 1.0) {
                videoElement.playbackRate = 1.0;
            }
        } catch (_) {}
    };

    ctrl.latencySyncTimer = setInterval(pruneAndCatchUp, 650);

    const flushAppendQueue = () => {
        if (!ctrl.active || !ctrl.sb || ctrl.sb.updating || ms.readyState !== 'open') return;
        if (ctrl.appendQueue.length === 0) {
            pruneAndCatchUp();
            return;
        }
        const chunk = ctrl.appendQueue.shift();
        try {
            ctrl.sb.appendBuffer(chunk);
        } catch (err) {
            if (err && err.name === 'QuotaExceededError') {
                try {
                    const buf = ctrl.sb.buffered;
                    if (buf.length > 0 && videoElement.currentTime - buf.start(0) > 4) {
                        ctrl.appendQueue.unshift(chunk);
                        ctrl.sb.remove(buf.start(0), videoElement.currentTime - 2);
                        return;
                    }
                } catch (_) {}
            }
            console.warn("[Live-Stream] MSE append error, switching to HLS fallback:", err?.message || err);
            stopWsMseVideoLive(videoElement);
            startHlsOrDirectVideo(videoElement, parsed.hlsUrl, parsed.url);
        }
    };

    const setupSourceBuffer = (mime) => {
        if (!ctrl.active || ms.readyState !== 'open') return true;
        if (ctrl.sb) return true;
        const chosenMime = [
            mime,
            parsed.mimeType,
            'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
            'video/webm;codecs=vp8,opus',
            'video/webm'
        ].find((m) => m && MediaSource.isTypeSupported(m));

        if (!chosenMime) {
            stopWsMseVideoLive(videoElement);
            startHlsOrDirectVideo(videoElement, parsed.hlsUrl, parsed.url);
            return false;
        }
        ctrl.mimeType = chosenMime;
        const sb = ms.addSourceBuffer(chosenMime);
        try { sb.mode = 'sequence'; } catch (_) {}
        sb.addEventListener('updateend', () => {
            if (!ctrl.active) return;
            if (!ctrl.firstPlayTried && ctrl.sb?.buffered?.length > 0) {
                ctrl.firstPlayTried = true;
                try {
                    const bEnd = ctrl.sb.buffered.end(ctrl.sb.buffered.length - 1);
                    if (bEnd > 0.5) {
                        videoElement.currentTime = Math.max(ctrl.sb.buffered.start(0), bEnd - 0.35);
                    }
                } catch (_) {}
                attemptAutoPlayVideo(videoElement, "Sanctuary Live Video (<1s ultra-low latency)");
            }
            flushAppendQueue();
        });
        sb.addEventListener('error', () => {
            if (!ctrl.active) return;
            stopWsMseVideoLive(videoElement);
            startHlsOrDirectVideo(videoElement, parsed.hlsUrl, parsed.url);
        });
        ctrl.sb = sb;
        flushAppendQueue();
        return true;
    };

    const connectVideoWs = (isReconnect = false) => {
        if (!ctrl.active) return;
        const resumeParam = isReconnect && ctrl.sessionId
            ? `${parsed.wsUrl.includes('?') ? '&' : '?'}resumeSession=${encodeURIComponent(ctrl.sessionId)}`
            : '';
        const ws = new WebSocket(`${parsed.wsUrl}${resumeParam}`);
        ws.binaryType = 'arraybuffer';
        ctrl.ws = ws;

        ws.onmessage = (ev) => {
            if (!ctrl.active || ctrl.ws !== ws) return;
            if (typeof ev.data === 'string') {
                let meta;
                try { meta = JSON.parse(ev.data); } catch (_) { return; }
                if (meta.type === 'video-meta') {
                    const prevSid = ctrl.sessionId;
                    const nextSid = meta.sessionId || '';
                    if (isReconnect && prevSid && nextSid && prevSid !== nextSid) {
                        // Broadcast session restarted on server — cleanly rebuild MSE to receive new init header
                        stopWsMseVideoLive(videoElement);
                        startWsMseVideoLive(videoElement, parsed);
                        return;
                    }
                    ctrl.sessionId = nextSid;
                    if (meta.mimeType) ctrl.mimeType = meta.mimeType;
                    ctrl.reconnectAttempts = 0;
                    if (ms.readyState === 'open' && !ctrl.sb) {
                        setupSourceBuffer(ctrl.mimeType);
                    }
                }
                return;
            }
            if (ev.data instanceof ArrayBuffer) {
                const bytes = new Uint8Array(ev.data);
                if (ctrl.appendQueue.length > 48) {
                    ctrl.appendQueue.splice(0, ctrl.appendQueue.length - 24);
                }
                ctrl.appendQueue.push(bytes);
                if (ms.readyState === 'open' && !ctrl.sb) {
                    setupSourceBuffer(ctrl.mimeType);
                } else {
                    flushAppendQueue();
                }
            }
        };

        ws.onclose = (ev) => {
            if (!ctrl.active || ctrl.ws !== ws) return;
            ctrl.ws = null;
            if (ev.code === 1000) return;

            ctrl.reconnectAttempts += 1;
            if (ctrl.reconnectAttempts > 4) {
                setVideoStatusBadge("Switching to Smooth Adaptive HLS...", "#facc15", "rgba(250, 204, 21, 0.12)");
                stopWsMseVideoLive(videoElement);
                startHlsOrDirectVideo(videoElement, parsed.hlsUrl, parsed.url);
                return;
            }
            const delayMs = ctrl.reconnectAttempts === 1 ? 350 : (ctrl.reconnectAttempts === 2 ? 900 : 1700);
            setVideoStatusBadge("Reconnecting video signal...", "#facc15", "rgba(250, 204, 21, 0.12)");
            ctrl.reconnectTimer = setTimeout(() => {
                connectVideoWs(true);
            }, delayMs);
        };

        ws.onerror = () => {};
    };

    ms.addEventListener('sourceopen', () => {
        if (!ctrl.active) return;
        setupSourceBuffer(ctrl.mimeType);
    }, { once: true });

    connectVideoWs(false);
}

function syncActiveLivestreamPlayer(forceReload = false) {
    const liveView = document.getElementById("live-view");
    const isLiveViewActive = Boolean(liveView && liveView.classList.contains("active"));
    const videoElement = document.getElementById("live-video-player");
    const iframeWrapper = document.getElementById("live-iframe-wrapper");
    const iframeElement = document.getElementById("live-embed-iframe");
    const offlineCard = document.getElementById("live-stream-offline-card");
    const onlineContent = document.getElementById("live-stream-online-content");
    const liveBadge = document.getElementById("live-badge-tag");
    const viewerBadge = document.getElementById("viewer-count-tag");
    const wrapper = document.getElementById("video-player-wrapper");
    const streamContainer = document.querySelector(".live-stream-container");
    const titleEl = document.getElementById("stream-broadcast-title");

    const settings = window._liveVideoSettings || {};
    const streamUrlInput = document.getElementById("stream-url-input");
    let streamUrl = streamUrlInput ? streamUrlInput.value.trim() : "";
    if (!streamUrl && settings.videoUrl) {
        streamUrl = settings.videoUrl;
        if (streamUrlInput) streamUrlInput.value = streamUrl;
    }

    if (titleEl && settings.title) {
        titleEl.textContent = settings.title;
    }

    const parsed = parseVideoStreamUrl(streamUrl, settings);
    if (parsed.type === 'empty') {
        activeStreamSignature = '';
        stopWsMseVideoLive(videoElement);
        if (hlsInstance) {
            try { hlsInstance.destroy(); } catch (_) {}
            hlsInstance = null;
        }
        if (onlineContent) onlineContent.style.display = "none";
        if (offlineCard) {
            offlineCard.style.display = "flex";
            offlineCard.classList.add("active");
        }
        if (wrapper) wrapper.classList.remove("theater-mode", "mini-pip-float");
        if (streamContainer) streamContainer.classList.remove("theater-mode");
        if (videoElement) {
            videoElement.pause();
            videoElement.removeAttribute("src");
            videoElement.style.display = "none";
        }
        if (iframeWrapper) iframeWrapper.style.display = "none";
        if (iframeElement) iframeElement.src = "";
        if (window.leaveVideoPresence) window.leaveVideoPresence();
        return;
    }

    // Stream published: reveal Watch Live container instead of Offline notice
    if (offlineCard) {
        offlineCard.style.display = "none";
        offlineCard.classList.remove("active");
    }
    if (onlineContent) {
        onlineContent.style.display = "flex";
        onlineContent.style.flexDirection = "column";
        onlineContent.style.gap = "16px";
    }
    if (liveBadge) liveBadge.style.display = "flex";
    if (viewerBadge) viewerBadge.style.display = "flex";

    // Avoid opening background video streams while user is on another tab (Radio/Home/Library)
    if (!isLiveViewActive) {
        return;
    }

    const signature = `${parsed.type}|${parsed.url}|${parsed.wsUrl || ''}|${parsed.hlsUrl || ''}|${parsed.mimeType || ''}`;
    if (!forceReload && activeStreamSignature === signature) {
        return;
    }
    activeStreamSignature = signature;

    stopWsMseVideoLive(videoElement);
    if (hlsInstance) {
        try { hlsInstance.destroy(); } catch (_) {}
        hlsInstance = null;
    }

    if (window.joinVideoPresence) {
        window.joinVideoPresence();
    }

    const platformLabel = parsed.type === 'youtube' ? 'YouTube Live Active' :
                          parsed.type === 'facebook' ? 'Facebook Live Active' :
                          parsed.type === 'relay-video' ? 'Sanctuary Browser Video Live (~1.5s latency)' : 'Sanctuary HQ Feed Active';
    setVideoStatusBadge(platformLabel);

    if (parsed.type === 'youtube' || parsed.type === 'facebook' || parsed.type === 'iframe') {
        pauseBackgroundAudioForVideo();
        videoElement.pause();
        videoElement.style.display = "none";
        if (iframeWrapper && iframeElement) {
            iframeWrapper.style.display = "block";
            if (iframeElement.src !== parsed.embedUrl) {
                iframeElement.src = parsed.embedUrl;
            }
        }
    } else if (parsed.type === 'relay-video') {
        if (iframeWrapper) iframeWrapper.style.display = "none";
        if (iframeElement) iframeElement.src = "";
        videoElement.style.display = "block";
        startWsMseVideoLive(videoElement, parsed);
    } else if (parsed.type === 'video') {
        if (iframeWrapper) iframeWrapper.style.display = "none";
        if (iframeElement) iframeElement.src = "";
        videoElement.style.display = "block";
        videoElement.src = parsed.url;
        attemptAutoPlayVideo(videoElement, platformLabel);
    } else {
        if (iframeWrapper) iframeWrapper.style.display = "none";
        if (iframeElement) iframeElement.src = "";
        videoElement.style.display = "block";
        startHlsOrDirectVideo(videoElement, parsed.url, parsed.url);
    }
}
window.syncActiveLivestreamPlayer = syncActiveLivestreamPlayer;

// ==========================================================================
// THEATER MODE, PICTURE-IN-PICTURE & FULLSCREEN CONTROLS
// ==========================================================================
window.toggleTheaterMode = function() {
    const container = document.querySelector(".live-stream-container");
    const wrapper = document.getElementById("video-player-wrapper");
    const btn = document.getElementById("btn-theater-mode");
    if (!wrapper) return;

    const isTheater = wrapper.classList.toggle("theater-mode");
    if (container) container.classList.toggle("theater-mode", isTheater);
    if (btn) {
        btn.classList.toggle("active", isTheater);
        btn.innerHTML = isTheater ? '<i class="fa-solid fa-compress"></i> <span id="theater-btn-label">Exit Theater</span>' :
                                    '<i class="fa-solid fa-expand"></i> <span id="theater-btn-label">Theater Mode</span>';
    }

    if (isTheater) {
        wrapper.scrollIntoView({ behavior: "smooth", block: "start" });
    }
};

window.toggleVideoPiP = async function() {
    const videoElement = document.getElementById("live-video-player");
    const iframeWrapper = document.getElementById("live-iframe-wrapper");
    const wrapper = document.getElementById("video-player-wrapper");
    const btn = document.getElementById("btn-pip-mode");

    const isIframeActive = iframeWrapper && iframeWrapper.style.display !== 'none';

    // If native video is active and PiP is supported, use native browser PiP
    if (!isIframeActive && videoElement && videoElement.style.display !== 'none' && document.pictureInPictureEnabled) {
        try {
            if (document.pictureInPictureElement) {
                await document.exitPictureInPicture();
                if (btn) btn.classList.remove("active");
            } else {
                await videoElement.requestPictureInPicture();
                if (btn) btn.classList.add("active");
            }
            return;
        } catch (err) {
            console.warn("[Live-Stream] Native PiP unavailable, falling back to mini player:", err);
        }
    }

    // Mini floating player fallback (works smoothly for YouTube, Facebook, and native video)
    if (wrapper) {
        const isFloating = wrapper.classList.toggle("mini-pip-float");
        if (btn) btn.classList.toggle("active", isFloating);
    }
};

function updateFullscreenButtonsUi(active) {
    const btn = document.getElementById("btn-fullscreen-mode");
    const overlayBtn = document.getElementById("video-overlay-fs-btn");
    if (btn) {
        btn.classList.toggle("active", active);
        btn.innerHTML = active
            ? '<i class="fa-solid fa-compress"></i> <span>Exit Full Screen</span>'
            : '<i class="fa-solid fa-maximize"></i> <span>Full Screen</span>';
    }
    if (overlayBtn) {
        overlayBtn.innerHTML = active
            ? '<i class="fa-solid fa-compress"></i> <span>Exit Full Screen</span>'
            : '<i class="fa-solid fa-expand"></i> <span>Full Screen</span>';
    }
}

window.toggleVideoFullscreen = function() {
    const wrapper = document.getElementById("video-player-wrapper");
    const videoEl = document.getElementById("live-video-player");
    const iframeWrapper = document.getElementById("live-iframe-wrapper");
    if (!wrapper) return;

    const nativeFsEl = document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement;
    const isCssFs = wrapper.classList.contains("css-fullscreen");

    if (nativeFsEl) {
        const exitFn = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
        if (exitFn) exitFn.call(document);
        wrapper.classList.remove("css-fullscreen");
        updateFullscreenButtonsUi(false);
        return;
    }

    if (isCssFs) {
        wrapper.classList.remove("css-fullscreen");
        document.body.style.overflow = "";
        updateFullscreenButtonsUi(false);
        return;
    }

    // Native fullscreen on wrapper (works across YouTube iframe + native video), fallback seamlessly to CSS viewport fullscreen on Android WebView/iOS
    const reqFn = wrapper.requestFullscreen || wrapper.webkitRequestFullscreen || wrapper.msRequestFullscreen;
    if (reqFn) {
        try {
            const p = reqFn.call(wrapper);
            if (p && typeof p.then === 'function') {
                p.then(() => updateFullscreenButtonsUi(true)).catch(() => {
                    const isIframe = iframeWrapper && iframeWrapper.style.display !== 'none';
                    if (!isIframe && videoEl && typeof videoEl.webkitEnterFullscreen === 'function') {
                        try { videoEl.webkitEnterFullscreen(); return; } catch (_) {}
                    }
                    wrapper.classList.add("css-fullscreen");
                    document.body.style.overflow = "hidden";
                    updateFullscreenButtonsUi(true);
                });
                return;
            }
            updateFullscreenButtonsUi(true);
            return;
        } catch (_) {}
    }

    const isIframe = iframeWrapper && iframeWrapper.style.display !== 'none';
    if (!isIframe && videoEl && typeof videoEl.webkitEnterFullscreen === 'function') {
        try {
            videoEl.webkitEnterFullscreen();
            return;
        } catch (_) {}
    }

    wrapper.classList.add("css-fullscreen");
    document.body.style.overflow = "hidden";
    updateFullscreenButtonsUi(true);
};

// Listen to native fullscreen changes and Escape key for CSS fullscreen fallback
document.addEventListener("fullscreenchange", () => {
    const active = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    const wrapper = document.getElementById("video-player-wrapper");
    if (!active && wrapper) {
        wrapper.classList.remove("css-fullscreen");
        document.body.style.overflow = "";
    }
    updateFullscreenButtonsUi(active);
});

document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
        const wrapper = document.getElementById("video-player-wrapper");
        if (wrapper?.classList.contains("css-fullscreen")) {
            wrapper.classList.remove("css-fullscreen");
            document.body.style.overflow = "";
            updateFullscreenButtonsUi(false);
        }
    }
});

// Intercept admin publish form submission inside firebase-config to reload player instantly
const originalAdminUpdateForm = document.getElementById("admin-update-form");
if (originalAdminUpdateForm) {
    originalAdminUpdateForm.addEventListener("submit", () => {
        setTimeout(syncActiveLivestreamPlayer, 500);
    });
}

// ==========================================================================
// INTERACTIVE SERMON NOTEBOOK OVERLAY
// ==========================================================================
function toggleSermonNotes(show) {
    const overlay = document.getElementById("sermon-notes-overlay");
    if (!overlay) return;
    
    if (show) {
        overlay.classList.add("active");
    } else {
        overlay.classList.remove("active");
    }
}
window.toggleSermonNotes = toggleSermonNotes;

function saveSermonNotes() {
    const editor = document.getElementById("sermon-notes-editor");
    if (editor) {
        localStorage.setItem("dclm_sermon_notes", editor.value);
    }
}
window.saveSermonNotes = saveSermonNotes;

function loadSermonNotes() {
    const editor = document.getElementById("sermon-notes-editor");
    if (editor) {
        const saved = localStorage.getItem("dclm_sermon_notes");
        editor.value = saved ? saved : "";
        editor.style.fontSize = liveStreamState.notesFontSize + "px";
    }
}

function adjustNotesFontSize(delta) {
    liveStreamState.notesFontSize = Math.min(24, Math.max(12, liveStreamState.notesFontSize + delta));
    const editor = document.getElementById("sermon-notes-editor");
    if (editor) {
        editor.style.fontSize = liveStreamState.notesFontSize + "px";
    }
}
window.adjustNotesFontSize = adjustNotesFontSize;

function exportSermonNotes() {
    const editor = document.getElementById("sermon-notes-editor");
    if (!editor || !editor.value.trim()) {
        alert("Your Sermon Notebook is empty. Type some notes before exporting!");
        return;
    }
    
    const notesText = editor.value;
    const dateStamp = new Date().toLocaleDateString().replace(/\//g, "-");
    const filename = `DCLM_Sermon_Notes_${dateStamp}.txt`;
    
    const blob = new Blob([notesText], { type: "text/plain;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}
window.exportSermonNotes = exportSermonNotes;

// ==========================================================================
// GLASSMORPHIC SHARE DIALOG PANEL
// ==========================================================================
function toggleShareService(show) {
    const overlay = document.getElementById("share-service-overlay");
    const copiedMsg = document.getElementById("share-copied-notification");
    
    if (!overlay) return;
    
    if (show) {
        if (copiedMsg) copiedMsg.style.display = "none";
        overlay.classList.add("active");
    } else {
        overlay.classList.remove("active");
    }
}
window.toggleShareService = toggleShareService;

function copyShareLink() {
    const input = document.getElementById("share-link-input");
    const copiedMsg = document.getElementById("share-copied-notification");
    const copyBtn = document.getElementById("share-copy-btn");
    
    if (!input) return;
    
    input.select();
    input.setSelectionRange(0, 99999); // Mobile compatibility
    
    navigator.clipboard.writeText(input.value)
        .then(() => {
            if (copiedMsg) copiedMsg.style.display = "flex";
            if (copyBtn) {
                copyBtn.innerHTML = '<i class="fa-solid fa-check"></i> Copied';
                setTimeout(() => {
                    copyBtn.innerHTML = '<i class="fa-solid fa-copy"></i> Copy';
                }, 2000);
            }
        })
        .catch(err => {
            console.error("[Live-Stream] Failed to copy link: ", err);
        });
}
window.copyShareLink = copyShareLink;

// ==========================================================================
// TECHNICAL SUPPORT DESK PORTAL (REPORT ISSUE)
// ==========================================================================
function toggleReportIssue(show) {
    const overlay = document.getElementById("report-issue-overlay");
    const form = document.getElementById("media-report-form");
    const successScreen = document.getElementById("media-report-success");
    
    if (!overlay) return;
    
    if (show) {
        if (form) form.style.display = "flex";
        if (successScreen) successScreen.style.display = "none";
        overlay.classList.add("active");
    } else {
        overlay.classList.remove("active");
    }
}
window.toggleReportIssue = toggleReportIssue;

function submitMediaReport(event) {
    event.preventDefault();
    
    const form = document.getElementById("media-report-form");
    const successScreen = document.getElementById("media-report-success");
    const issueType = document.getElementById("report-issue-type");
    const issueDesc = document.getElementById("report-issue-desc");
    
    if (!form || !successScreen) return;
    
    console.log(`[Support Portal] Submitting media desk ticket: [Type: ${issueType?.value}], [Details: ${issueDesc ? issueDesc.value : ""}]`);
    
    if (window.submitSupportMessage) {
        window.submitSupportMessage(event);
    }

    // Trigger sleek success transition
    form.style.display = "none";
    successScreen.style.display = "flex";
    
    // Reset forms
    if (issueType) issueType.value = "";
    if (issueDesc) issueDesc.value = "";
}
window.submitMediaReport = submitMediaReport;

// ==========================================================================
// INTERACTIVE FELLOWSHIP LIVE CHAT DELEGATOR
// ==========================================================================
function handleUserChatSubmit(event) {
    event.preventDefault();
    
    const input = document.getElementById("chat-input-field");
    if (!input || !input.value.trim()) return;
    
    const message = input.value.trim();
    
    // Delegate the write operation directly to the real-time Firestore database synchronizer
    if (window.sendLiveChatMessage) {
        window.sendLiveChatMessage(message);
    } else {
        console.warn("[Live-Stream] sendLiveChatMessage is not loaded yet in the context.");
    }
    
    // Clear input instantly
    input.value = "";
}
window.handleUserChatSubmit = handleUserChatSubmit;

// ==========================================================================
// REAL-TIME MULTI-DEVICE VIEWER COUNT INTEGRATION
// ==========================================================================
function initViewerCountPulse() {
    if (liveStreamState.viewerIntervalId) {
        clearInterval(liveStreamState.viewerIntervalId);
        liveStreamState.viewerIntervalId = null;
    }
    
    // Connect to real-time multi-device Supabase presence engine
    if (window.joinVideoPresence) {
        window.joinVideoPresence();
    }
}

function updateViewerBadgeDisplay(count) {
    const label = document.getElementById("live-viewer-count");
    if (label) label.textContent = count;
}

// Wrapper called by Supabase configuration or Watch Live grid navigation to refresh player
window.initializeLiveVideoPlayer = function(url, settings) {
    if (settings && typeof settings === 'object') {
        window._liveVideoSettings = settings;
    }
    const input = document.getElementById("stream-url-input");
    if (input) input.value = url || '';
    syncActiveLivestreamPlayer(false);
};
