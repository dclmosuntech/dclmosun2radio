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
    initYtPlayerControls();
    const player = document.getElementById("live-video-player");
    if (player && !player.dataset.unmuteListenerAttached) {
        player.dataset.unmuteListenerAttached = "1";
        player.addEventListener("volumechange", () => { syncUnmuteOverlayState(player); updateYtPlayerUi(); });
        player.addEventListener("play", () => { syncUnmuteOverlayState(player); wakeYtControls(); updateYtPlayerUi(); });
        player.addEventListener("pause", () => { syncUnmuteOverlayState(player); wakeYtControls(true); updateYtPlayerUi(); });
        player.addEventListener("waiting", () => updateYtPlayerUi());
        player.addEventListener("playing", () => updateYtPlayerUi());
        player.addEventListener("timeupdate", () => updateYtPlayerUi());
        player.addEventListener("ratechange", () => updateYtPlayerUi());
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
    stopRelayStandbyWatcher();
    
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
let relayProbeSeq = 0;
let relayStandbyTimer = null;
const relayOnlineCache = { signature: '', online: false, checkedAt: 0 };

function deriveVideoStatusUrlFromParsed(parsed) {
    if (!parsed) return '';
    const ref = parsed.url || parsed.hlsUrl || parsed.wsUrl || '';
    if (!ref) return '';
    try {
        const u = new URL(ref.replace(/^wss:/i, 'https:').replace(/^ws:/i, 'http:'));
        u.pathname = '/video-status';
        u.search = '';
        u.hash = '';
        return u.toString();
    } catch (_) {
        return '';
    }
}

async function checkRelayVideoOnline(parsed, forceFresh = false) {
    const statusUrl = deriveVideoStatusUrlFromParsed(parsed);
    if (!statusUrl) return { checked: false, online: true };
    const now = Date.now();
    if (!forceFresh && relayOnlineCache.signature === statusUrl && (now - relayOnlineCache.checkedAt) < 3500) {
        return { checked: true, online: relayOnlineCache.online };
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3600);
    try {
        const res = await fetch(`${statusUrl}?t=${now}`, { cache: 'no-store', signal: ctrl.signal });
        if (!res.ok) {
            relayOnlineCache.signature = statusUrl;
            relayOnlineCache.online = false;
            relayOnlineCache.checkedAt = Date.now();
            return { checked: true, online: false };
        }
        const data = await res.json();
        const online = data?.status === 'ONLINE';
        relayOnlineCache.signature = statusUrl;
        relayOnlineCache.online = online;
        relayOnlineCache.checkedAt = Date.now();
        return { checked: true, online };
    } catch (_) {
        return { checked: false, online: false };
    } finally {
        clearTimeout(timer);
    }
}

function stopRelayStandbyWatcher() {
    if (relayStandbyTimer) {
        clearInterval(relayStandbyTimer);
        relayStandbyTimer = null;
    }
}

function isStreamOfflineInAdminSettings(settingsOverride) {
    const s = settingsOverride || window._liveVideoSettings || {};
    const url = (s.videoUrl || document.getElementById("stream-url-input")?.value || "").trim();
    return Boolean(s.isLive === false || s.sourceMode === 'offline' || !url);
}

function startRelayStandbyWatcher() {
    if (relayStandbyTimer) return;
    relayStandbyTimer = setInterval(() => {
        const liveView = document.getElementById("live-view");
        if (!liveView || !liveView.classList.contains("active")) {
            stopRelayStandbyWatcher();
            return;
        }
        if (document.visibilityState === 'hidden') return;
        syncActiveLivestreamPlayer(false);
    }, 3500);
}

function showLiveStandbyScreen(options = {}) {
    const videoElement = document.getElementById("live-video-player");
    const iframeWrapper = document.getElementById("live-iframe-wrapper");
    const iframeElement = document.getElementById("live-embed-iframe");
    const offlineCard = document.getElementById("live-stream-offline-card");
    const onlineContent = document.getElementById("live-stream-online-content");
    const wrapper = document.getElementById("video-player-wrapper");
    const streamContainer = document.querySelector(".live-stream-container");

    activeStreamSignature = '';
    liveDvrState.activeParsed = null;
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
    if (wrapper) wrapper.classList.remove("theater-mode", "mini-pip-float", "css-fullscreen");
    if (streamContainer) streamContainer.classList.remove("theater-mode");
    document.body.style.overflow = "";
    if (videoElement) {
        videoElement.pause();
        videoElement.removeAttribute("src");
        videoElement.style.display = "none";
    }
    if (iframeWrapper) iframeWrapper.style.display = "none";
    if (iframeElement) iframeElement.src = "";
    if (window.leaveVideoPresence) window.leaveVideoPresence();

    const liveView = document.getElementById("live-view");
    if (options.watchRelay && liveView && liveView.classList.contains("active")) {
        startRelayStandbyWatcher();
    } else if (!options.watchRelay) {
        stopRelayStandbyWatcher();
    }
}

const liveDvrState = {
    followLive: true,
    userSpeed: 1.0,
    scrubbing: false,
    scrubRatio: 1.0,
    serverDvrSec: 0,
    activeParsed: null,
    controlsTimer: null,
    toastTimer: null,
    uiTickTimer: null,
    controlsInitialized: false,
    reconnecting: false,
    reconnectReason: '',
    lastTapAt: 0,
    lastTapSide: ''
};

function formatDvrOffset(sec) {
    const s = Math.max(0, Math.round(sec || 0));
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return `-${mins}:${String(rem).padStart(2, '0')}`;
}

function getLiveTimelineRange(videoElement) {
    if (!videoElement) return { start: 0, bufStart: 0, end: 0, cur: 0, isLiveStream: true };

    if (wsVideoController && wsVideoController.active && wsVideoController.sb && wsVideoController.sb.buffered?.length > 0) {
        const buf = wsVideoController.sb.buffered;
        const bufStart = buf.start(0);
        const end = buf.end(buf.length - 1);
        const localSpan = Math.max(0, end - bufStart);
        const serverSpan = Math.max(localSpan, liveDvrState.serverDvrSec || 0);
        const virtualStart = Math.min(bufStart, end - serverSpan);
        const cur = Math.min(end, Math.max(bufStart, videoElement.currentTime || 0));
        return { start: virtualStart, bufStart, end, cur, isLiveStream: true };
    }

    if (videoElement.seekable && videoElement.seekable.length > 0) {
        const bufStart = videoElement.seekable.start(0);
        const end = videoElement.seekable.end(videoElement.seekable.length - 1);
        const cur = Math.min(end, Math.max(bufStart, videoElement.currentTime || 0));
        const isLive = liveDvrState.activeParsed?.type !== 'video';
        return { start: bufStart, bufStart, end, cur, isLiveStream: isLive };
    }

    const dur = Number.isFinite(videoElement.duration) ? videoElement.duration : 0;
    return {
        start: 0,
        bufStart: 0,
        end: dur,
        cur: Math.min(dur, Math.max(0, videoElement.currentTime || 0)),
        isLiveStream: liveDvrState.activeParsed?.type !== 'video'
    };
}

function wakeYtControls(keepPersistent = false) {
    const overlay = document.getElementById("yt-player-overlay");
    if (!overlay) return;
    overlay.classList.add("yt-controls-visible");
    if (liveDvrState.controlsTimer) {
        clearTimeout(liveDvrState.controlsTimer);
        liveDvrState.controlsTimer = null;
    }
    const videoEl = document.getElementById("live-video-player");
    if (!keepPersistent && !liveDvrState.scrubbing && videoEl && !videoEl.paused) {
        liveDvrState.controlsTimer = setTimeout(() => {
            const v = document.getElementById("live-video-player");
            if (v && !v.paused && !liveDvrState.scrubbing) {
                overlay.classList.remove("yt-controls-visible");
            }
        }, 3200);
    }
}

function triggerSeekToast(side, text) {
    const el = document.getElementById(side === 'left' ? "yt-seek-feedback-left" : "yt-seek-feedback-right");
    if (!el) return;
    const span = el.querySelector('span');
    if (span) span.textContent = text;
    el.classList.add("active");
    if (liveDvrState.toastTimer) clearTimeout(liveDvrState.toastTimer);
    liveDvrState.toastTimer = setTimeout(() => {
        el.classList.remove("active");
    }, 520);
}

function updateYtPlayerUi() {
    const liveView = document.getElementById("live-view");
    if (liveView && !liveView.classList.contains("active")) return;

    const videoEl = document.getElementById("live-video-player");
    const overlay = document.getElementById("yt-player-overlay");
    const liveBadge = document.getElementById("live-badge-tag");
    const iframeWrap = document.getElementById("live-iframe-wrapper");
    const isIframe = iframeWrap && iframeWrap.style.display !== 'none';
    const isNativePlayer = Boolean(!isIframe && videoEl && videoEl.style.display !== 'none');

    if (overlay) {
        const nextOv = isNativePlayer ? "flex" : "none";
        if (overlay.style.display !== nextOv) overlay.style.display = nextOv;
    }
    if (liveBadge) {
        const nextLb = isIframe ? "flex" : "none";
        if (liveBadge.style.display !== nextLb) liveBadge.style.display = nextLb;
    }
    const viewerBadge = document.getElementById("viewer-count-tag");
    if (viewerBadge) {
        const nextVb = isIframe ? "flex" : "none";
        if (viewerBadge.style.display !== nextVb) viewerBadge.style.display = nextVb;
    }
    const quickToolbar = document.getElementById("player-quick-toolbar");
    if (quickToolbar) {
        const nextQt = isNativePlayer ? "none" : "flex";
        if (quickToolbar.style.display !== nextQt) quickToolbar.style.display = nextQt;
    }
    if (isIframe) {
        const toolbarLiveBtn = document.getElementById("btn-sync-live-toolbar");
        if (toolbarLiveBtn) {
            toolbarLiveBtn.classList.remove("active");
            const spanEl = toolbarLiveBtn.querySelector("span");
            if (spanEl && spanEl.textContent !== "Sync to Live") spanEl.textContent = "Sync to Live";
        }
    }
    if (!isNativePlayer) return;

    const topTitleEl = document.getElementById("yt-top-title");
    const mainTitleEl = document.getElementById("stream-broadcast-title");
    if (topTitleEl && mainTitleEl && topTitleEl.textContent !== mainTitleEl.textContent) {
        topTitleEl.textContent = mainTitleEl.textContent;
    }
    const topViewerEl = document.getElementById("yt-top-viewer-count");
    const mainViewerEl = document.getElementById("live-viewer-count");
    if (topViewerEl && mainViewerEl && topViewerEl.textContent !== mainViewerEl.textContent) {
        topViewerEl.textContent = mainViewerEl.textContent;
    }

    const range = getLiveTimelineRange(videoEl);
    const span = Math.max(4, range.end - range.start);
    const behindSec = Math.max(0, range.end - range.cur);
    const aheadSec = Math.max(0, range.end - range.cur);
    const activelyPlaying = Boolean(!videoEl.paused && videoEl.readyState >= 3 && aheadSec > 0.25);
    if (activelyPlaying && liveDvrState.reconnecting) {
        liveDvrState.reconnecting = false;
        liveDvrState.reconnectReason = '';
    }
    const atLive = liveDvrState.followLive && !videoEl.paused && behindSec <= 3.0;
    const msSinceWsByte = wsVideoController?.active ? (Date.now() - (wsVideoController.lastByteAt || 0)) : 0;
    // YouTube-authentic roller rule: NEVER display roller over smoothly playing video!
    // Only show when decoder is actually stopped/starved (readyState < 3) or network connection actively failed.
    const isBufferingWait = Boolean(
        !activelyPlaying &&
        !videoEl.paused && (
            liveDvrState.reconnecting ||
            navigator.onLine === false ||
            videoEl.readyState < 3
        )
    );

    const playBtn = document.getElementById("yt-play-btn");
    if (playBtn) {
        const nextPlayState = videoEl.paused ? 'play' : 'pause';
        if (playBtn.dataset.iconState !== nextPlayState) {
            playBtn.dataset.iconState = nextPlayState;
            playBtn.innerHTML = videoEl.paused ? '<i class="fa-solid fa-play"></i>' : '<i class="fa-solid fa-pause"></i>';
        }
    }
    const centerPlay = document.getElementById("yt-center-play-btn");
    if (centerPlay) {
        const nextCenterDisp = (videoEl.paused && !liveDvrState.scrubbing && !isBufferingWait) ? "flex" : "none";
        if (centerPlay.style.display !== nextCenterDisp) centerPlay.style.display = nextCenterDisp;
    }
    const spinner = document.getElementById("yt-buffer-spinner");
    const spinnerText = document.getElementById("yt-buffer-text");
    if (spinner) {
        const nextSpinDisp = isBufferingWait ? "flex" : "none";
        if (spinner.style.display !== nextSpinDisp) spinner.style.display = nextSpinDisp;
    }
    if (spinnerText) {
        const showReason = Boolean(
            isBufferingWait &&
            (navigator.onLine === false || (liveDvrState.reconnecting && (msSinceWsByte > 3500 || videoEl.readyState === 0)))
        );
        const nextTxtDisp = showReason ? "inline-block" : "none";
        if (spinnerText.style.display !== nextTxtDisp) spinnerText.style.display = nextTxtDisp;
        const msg = navigator.onLine === false
            ? "No internet · Waiting to reconnect…"
            : (liveDvrState.reconnectReason || "Reconnecting live broadcast…");
        if (spinnerText.textContent !== msg) spinnerText.textContent = msg;
    }

    const topLiveChip = document.getElementById("yt-top-live-chip");
    const topStatusLabel = document.getElementById("yt-top-status-label");
    if (topLiveChip) topLiveChip.classList.toggle("is-live", atLive && !isBufferingWait);
    if (topStatusLabel) {
        const nextTopLbl = isBufferingWait ? "BUFFERING" : (range.isLiveStream ? (atLive ? "LIVE" : "DVR") : "VIDEO");
        if (topStatusLabel.textContent !== nextTopLbl) topStatusLabel.textContent = nextTopLbl;
    }

    const muteBtn = document.getElementById("yt-mute-btn");
    const volSlider = document.getElementById("yt-volume-slider");
    const effVol = videoEl.muted ? 0 : videoEl.volume;
    if (muteBtn) {
        const nextVolState = effVol === 0 ? '0' : (effVol < 0.5 ? 'low' : 'high');
        if (muteBtn.dataset.volState !== nextVolState) {
            muteBtn.dataset.volState = nextVolState;
            muteBtn.innerHTML = effVol === 0
                ? '<i class="fa-solid fa-volume-xmark"></i>'
                : (effVol < 0.5 ? '<i class="fa-solid fa-volume-low"></i>' : '<i class="fa-solid fa-volume-high"></i>');
        }
    }
    if (volSlider && document.activeElement !== volSlider && volSlider.value !== String(effVol)) {
        volSlider.value = String(effVol);
    }

    const livePill = document.getElementById("yt-live-sync-btn");
    const liveText = document.getElementById("yt-live-pill-text");
    const readout = document.getElementById("yt-time-readout");
    const toolbarLiveBtn = document.getElementById("btn-sync-live-toolbar");
    if (range.isLiveStream) {
        if (livePill) livePill.classList.toggle("is-live", atLive);
        const nextPillTxt = atLive ? "LIVE" : `GO LIVE (${formatDvrOffset(behindSec)})`;
        if (liveText && liveText.textContent !== nextPillTxt) liveText.textContent = nextPillTxt;
        const nextReadout = atLive ? "LIVE" : `${formatDvrOffset(behindSec)} behind`;
        if (readout && readout.textContent !== nextReadout) readout.textContent = nextReadout;
        if (toolbarLiveBtn) {
            toolbarLiveBtn.classList.toggle("active", !atLive);
            const spanEl = toolbarLiveBtn.querySelector("span");
            const nextBtnTxt = atLive ? "Live Synced" : `Go Live (${formatDvrOffset(behindSec)})`;
            if (spanEl && spanEl.textContent !== nextBtnTxt) spanEl.textContent = nextBtnTxt;
        }
    } else {
        if (livePill) livePill.classList.remove("is-live");
        if (liveText && liveText.textContent !== "VIDEO") liveText.textContent = "VIDEO";
        const nextVodTxt = `${Math.floor(range.cur)}s / ${Math.floor(range.end)}s`;
        if (readout && readout.textContent !== nextVodTxt) readout.textContent = nextVodTxt;
    }

    const speedBtn = document.getElementById("yt-speed-btn");
    if (speedBtn) {
        const shownSpeed = atLive ? 1 : (liveDvrState.userSpeed || videoEl.playbackRate || 1);
        const nextSpd = `${Number(shownSpeed.toFixed(2))}x`;
        if (speedBtn.textContent !== nextSpd) speedBtn.textContent = nextSpd;
    }

    const progressEl = document.getElementById("yt-seekbar-progress");
    const bufferedEl = document.getElementById("yt-seekbar-buffered");
    const thumbEl = document.getElementById("yt-seekbar-thumb");
    const pct = liveDvrState.scrubbing
        ? Math.max(0, Math.min(100, liveDvrState.scrubRatio * 100))
        : (atLive ? 100 : Math.max(0, Math.min(100, ((range.cur - range.start) / span) * 100)));
    const pctStr = `${pct.toFixed(2)}%`;
    if (progressEl && progressEl.style.width !== pctStr) progressEl.style.width = pctStr;
    if (bufferedEl && bufferedEl.style.width !== '100%') bufferedEl.style.width = '100%';
    if (thumbEl && thumbEl.style.left !== pctStr) thumbEl.style.left = pctStr;
}

window.syncToLiveEdge = function() {
    const videoEl = document.getElementById("live-video-player");
    const iframeWrap = document.getElementById("live-iframe-wrapper");
    const iframeEl = document.getElementById("live-embed-iframe");
    if (iframeWrap && iframeWrap.style.display !== 'none' && iframeEl) {
        syncActiveLivestreamPlayer(true);
        return;
    }
    if (!videoEl) return;

    liveDvrState.followLive = true;
    liveDvrState.userSpeed = 1.0;

    if (wsVideoController && wsVideoController.active && wsVideoController.sb?.buffered?.length > 0) {
        const buf = wsVideoController.sb.buffered;
        const start = buf.start(0);
        const end = buf.end(buf.length - 1);
        if (end > start) {
            videoEl.currentTime = Math.max(start, end - 0.18);
        }
        videoEl.playbackRate = 1.0;
        videoEl.play().catch(() => {});
        wakeYtControls();
        updateYtPlayerUi();
        return;
    }

    if (hlsInstance && Number.isFinite(hlsInstance.liveSyncPosition)) {
        videoEl.currentTime = Math.max(0, hlsInstance.liveSyncPosition - 0.2);
        videoEl.playbackRate = 1.0;
        videoEl.play().catch(() => {});
        wakeYtControls();
        updateYtPlayerUi();
        return;
    }

    const range = getLiveTimelineRange(videoEl);
    if (range.end > range.bufStart) {
        videoEl.currentTime = Math.max(range.bufStart, range.end - 0.25);
    }
    videoEl.playbackRate = 1.0;
    videoEl.play().catch(() => {});
    wakeYtControls();
    updateYtPlayerUi();
};

function seekLiveByTargetTime(targetTime) {
    const videoEl = document.getElementById("live-video-player");
    if (!videoEl) return;
    const range = getLiveTimelineRange(videoEl);
    if (range.end <= range.start) return;

    // Snap right to live edge when within 1.2s of live head
    if (targetTime >= range.end - 1.2) {
        window.syncToLiveEdge();
        return;
    }

    liveDvrState.followLive = false;
    const clampedTarget = Math.max(range.start, Math.min(range.end - 0.25, targetTime));

    if (clampedTarget >= range.bufStart) {
        try {
            videoEl.currentTime = clampedTarget;
        } catch (_) {}
        if (videoEl.playbackRate !== liveDvrState.userSpeed) {
            videoEl.playbackRate = liveDvrState.userSpeed || 1.0;
        }
        if (videoEl.paused) {
            videoEl.play().catch(() => {});
        }
        wakeYtControls();
        updateYtPlayerUi();
        return;
    }

    // Requested timestamp is earlier than local browser buffer but exists on Relay DVR history
    if (liveDvrState.activeParsed?.type === 'relay-video' && liveDvrState.serverDvrSec > 2) {
        const backSec = Math.min(Math.ceil(liveDvrState.serverDvrSec), Math.max(5, Math.ceil(range.end - clampedTarget)));
        startWsMseVideoLive(videoEl, liveDvrState.activeParsed, {
            initialBackSec: backSec,
            seekBackAfterLoad: Math.max(1.5, range.end - clampedTarget)
        });
        return;
    }

    try { videoEl.currentTime = range.bufStart; } catch (_) {}
    wakeYtControls();
    updateYtPlayerUi();
}

window.seekLiveRelative = function(deltaSec) {
    const videoEl = document.getElementById("live-video-player");
    if (!videoEl || videoEl.style.display === 'none') return;
    const range = getLiveTimelineRange(videoEl);
    const nextTime = (range.cur || 0) + deltaSec;
    triggerSeekToast(deltaSec < 0 ? 'left' : 'right', `${Math.abs(deltaSec)}s`);
    seekLiveByTargetTime(nextTime);
};

window.toggleLiveVideoPlayPause = function() {
    const videoEl = document.getElementById("live-video-player");
    if (!videoEl || videoEl.style.display === 'none') return;
    if (videoEl.paused) {
        videoEl.play().catch(() => {});
        wakeYtControls();
    } else {
        liveDvrState.followLive = false;
        videoEl.pause();
        wakeYtControls(true);
    }
    updateYtPlayerUi();
};

function initYtPlayerControls() {
    if (liveDvrState.controlsInitialized) return;
    const wrapper = document.getElementById("video-player-wrapper");
    const overlay = document.getElementById("yt-player-overlay");
    if (!wrapper || !overlay) return;
    liveDvrState.controlsInitialized = true;

    const seekWrap = document.getElementById("yt-seekbar-wrap");
    const seekTooltip = document.getElementById("yt-seek-tooltip");

    const ratioFromClientX = (clientX) => {
        if (!seekWrap) return 1;
        const rect = seekWrap.getBoundingClientRect();
        if (!rect.width) return 1;
        return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    };

    const updateTooltipForRatio = (ratio) => {
        if (!seekTooltip) return;
        const videoEl = document.getElementById("live-video-player");
        const range = getLiveTimelineRange(videoEl);
        const span = Math.max(4, range.end - range.start);
        const behind = (1 - ratio) * span;
        seekTooltip.textContent = behind <= 1.4 ? "LIVE" : formatDvrOffset(behind);
        seekTooltip.style.left = `${(ratio * 100).toFixed(1)}%`;
        seekTooltip.style.display = "block";
    };

    if (seekWrap) {
        seekWrap.addEventListener("pointermove", (e) => {
            if (!liveDvrState.scrubbing) {
                updateTooltipForRatio(ratioFromClientX(e.clientX));
            }
        });
        seekWrap.addEventListener("pointerleave", () => {
            if (!liveDvrState.scrubbing && seekTooltip) seekTooltip.style.display = "none";
        });
        seekWrap.addEventListener("pointerdown", (e) => {
            e.preventDefault();
            e.stopPropagation();
            liveDvrState.scrubbing = true;
            seekWrap.classList.add("scrubbing");
            try { seekWrap.setPointerCapture(e.pointerId); } catch (_) {}
            const ratio = ratioFromClientX(e.clientX);
            liveDvrState.scrubRatio = ratio;
            updateTooltipForRatio(ratio);
            wakeYtControls(true);
            updateYtPlayerUi();
        });
        seekWrap.addEventListener("pointermove", (e) => {
            if (!liveDvrState.scrubbing) return;
            const ratio = ratioFromClientX(e.clientX);
            liveDvrState.scrubRatio = ratio;
            updateTooltipForRatio(ratio);
            updateYtPlayerUi();
        });
        const finishScrub = (e) => {
            if (!liveDvrState.scrubbing) return;
            liveDvrState.scrubbing = false;
            seekWrap.classList.remove("scrubbing");
            if (seekTooltip) seekTooltip.style.display = "none";
            try { seekWrap.releasePointerCapture(e.pointerId); } catch (_) {}
            const ratio = ratioFromClientX(e.clientX);
            const videoEl = document.getElementById("live-video-player");
            const range = getLiveTimelineRange(videoEl);
            const span = Math.max(4, range.end - range.start);
            seekLiveByTargetTime(range.start + ratio * span);
        };
        seekWrap.addEventListener("pointerup", finishScrub);
        seekWrap.addEventListener("pointercancel", finishScrub);
    }

    document.getElementById("yt-play-btn")?.addEventListener("click", (e) => { e.stopPropagation(); window.toggleLiveVideoPlayPause(); });
    document.getElementById("yt-center-play-btn")?.addEventListener("click", (e) => { e.stopPropagation(); window.toggleLiveVideoPlayPause(); });
    document.getElementById("yt-back10-btn")?.addEventListener("click", (e) => { e.stopPropagation(); window.seekLiveRelative(-10); });
    document.getElementById("yt-fwd10-btn")?.addEventListener("click", (e) => { e.stopPropagation(); window.seekLiveRelative(10); });
    document.getElementById("yt-live-sync-btn")?.addEventListener("click", (e) => { e.stopPropagation(); window.syncToLiveEdge(); });

    document.getElementById("yt-mute-btn")?.addEventListener("click", (e) => {
        e.stopPropagation();
        const v = document.getElementById("live-video-player");
        if (!v) return;
        v.muted = !v.muted;
        if (!v.muted && v.volume === 0) v.volume = 1.0;
        syncUnmuteOverlayState(v);
        updateYtPlayerUi();
    });

    document.getElementById("yt-volume-slider")?.addEventListener("input", (e) => {
        e.stopPropagation();
        const v = document.getElementById("live-video-player");
        if (!v) return;
        const val = Math.max(0, Math.min(1, Number(e.target.value)));
        v.volume = val;
        v.muted = val === 0;
        syncUnmuteOverlayState(v);
        updateYtPlayerUi();
    });

    const speeds = [1.0, 1.25, 1.5, 2.0, 0.5];
    document.getElementById("yt-speed-btn")?.addEventListener("click", (e) => {
        e.stopPropagation();
        const v = document.getElementById("live-video-player");
        if (!v) return;
        const idx = speeds.indexOf(liveDvrState.userSpeed);
        const next = speeds[(idx + 1) % speeds.length];
        liveDvrState.userSpeed = next;
        const range = getLiveTimelineRange(v);
        if (next < 1.0 || (range.end - range.cur) > 1.5) {
            if (next < 1.0) liveDvrState.followLive = false;
            v.playbackRate = next;
        } else {
            // At live edge cleanly keep 1x unless rewound first
            v.playbackRate = next === 0.5 ? 0.5 : 1.0;
        }
        updateYtPlayerUi();
    });

    const hitarea = document.getElementById("yt-stage-hitarea");
    if (hitarea) {
        hitarea.addEventListener("pointerup", (e) => {
            if (e.target.closest("#yt-center-play-btn")) return;
            const now = Date.now();
            const rect = hitarea.getBoundingClientRect();
            const relX = rect.width ? (e.clientX - rect.left) / rect.width : 0.5;
            const side = relX < 0.35 ? 'left' : (relX > 0.65 ? 'right' : 'center');

            if (now - liveDvrState.lastTapAt < 350 && side !== 'center' && liveDvrState.lastTapSide === side) {
                liveDvrState.lastTapAt = 0;
                if (liveDvrState.controlsTimer) {
                    clearTimeout(liveDvrState.controlsTimer);
                    liveDvrState.controlsTimer = null;
                }
                window.seekLiveRelative(side === 'left' ? -10 : 10);
                return;
            }
            liveDvrState.lastTapAt = now;
            liveDvrState.lastTapSide = side;

            if (e.pointerType === 'touch') {
                const isVis = overlay.classList.contains("yt-controls-visible");
                if (isVis) {
                    const v = document.getElementById("live-video-player");
                    if (v && !v.paused && !liveDvrState.scrubbing) overlay.classList.remove("yt-controls-visible");
                } else {
                    wakeYtControls();
                }
            } else {
                window.toggleLiveVideoPlayPause();
            }
        });
        hitarea.addEventListener("dblclick", (e) => {
            if (e.pointerType === 'touch') return;
            const rect = hitarea.getBoundingClientRect();
            const relX = rect.width ? (e.clientX - rect.left) / rect.width : 0.5;
            if (relX >= 0.35 && relX <= 0.65) {
                window.toggleVideoFullscreen();
            }
        });
    }

    wrapper.addEventListener("mousemove", () => wakeYtControls());
    wrapper.addEventListener("mouseleave", () => {
        const v = document.getElementById("live-video-player");
        if (v && !v.paused && !liveDvrState.scrubbing) {
            overlay.classList.remove("yt-controls-visible");
        }
    });

    if (!document.body.dataset.ytHotkeysAttached) {
        document.body.dataset.ytHotkeysAttached = "1";
        document.addEventListener("keydown", (e) => {
            const liveView = document.getElementById("live-view");
            if (!liveView || !liveView.classList.contains("active")) return;
            const tag = (e.target?.tagName || '').toLowerCase();
            if (tag === 'input' || tag === 'textarea' || e.target?.isContentEditable) return;
            const videoEl = document.getElementById("live-video-player");
            if (!videoEl || videoEl.style.display === 'none') return;

            const k = e.key.toLowerCase();
            if (k === ' ' || k === 'k') { e.preventDefault(); window.toggleLiveVideoPlayPause(); }
            else if (k === 'j') { e.preventDefault(); window.seekLiveRelative(-10); }
            else if (k === 'l') { e.preventDefault(); window.seekLiveRelative(10); }
            else if (e.key === 'ArrowLeft') { e.preventDefault(); window.seekLiveRelative(-5); }
            else if (e.key === 'ArrowRight') { e.preventDefault(); window.seekLiveRelative(5); }
            else if (k === 'm') { e.preventDefault(); document.getElementById("yt-mute-btn")?.click(); }
            else if (k === 'f') { e.preventDefault(); window.toggleVideoFullscreen(); }
            else if (k === 't') { e.preventDefault(); window.toggleTheaterMode(); }
            else if (k === 'i') { e.preventDefault(); window.toggleVideoPiP(); }
        });
    }

    if (liveDvrState.uiTickTimer) clearInterval(liveDvrState.uiTickTimer);
    liveDvrState.uiTickTimer = setInterval(updateYtPlayerUi, 250);

    const videoElAttach = document.getElementById("live-video-player");
    if (videoElAttach && !videoElAttach.dataset.rollerClearAttached) {
        videoElAttach.dataset.rollerClearAttached = "1";
        const clearRollerOnPlay = () => {
            if (videoElAttach.readyState >= 3 && !videoElAttach.paused) {
                liveDvrState.reconnecting = false;
                liveDvrState.reconnectReason = '';
                updateYtPlayerUi();
            }
        };
        videoElAttach.addEventListener("playing", clearRollerOnPlay);
        videoElAttach.addEventListener("canplay", clearRollerOnPlay);
        videoElAttach.addEventListener("canplaythrough", clearRollerOnPlay);
    }

    if (!window._liveVideoNetworkHooksAttached) {
        window._liveVideoNetworkHooksAttached = true;
        window.addEventListener("online", () => {
            const liveView = document.getElementById("live-view");
            if (liveView && liveView.classList.contains("active") && !isStreamOfflineInAdminSettings()) {
                liveDvrState.reconnecting = true;
                liveDvrState.reconnectReason = "Network restored · Reconnecting stream…";
                updateYtPlayerUi();
                syncActiveLivestreamPlayer(true);
            }
        });
        window.addEventListener("offline", () => {
            const liveView = document.getElementById("live-view");
            if (liveView && liveView.classList.contains("active") && !isStreamOfflineInAdminSettings()) {
                liveDvrState.reconnecting = true;
                liveDvrState.reconnectReason = "No internet · Waiting to reconnect…";
                updateYtPlayerUi();
            }
        });
    }
}

function pauseBackgroundAudioForVideo() {
    if (window.pauseGlobalRadioForExternalAudio) {
        window.pauseGlobalRadioForExternalAudio(false);
    } else {
        const gp = document.getElementById("global-radio-player");
        if (gp && !gp.paused) {
            try { gp.pause(); } catch (_) {}
        }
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
            liveSyncDurationCount: 2,
            liveMaxLatencyDurationCount: 4,
            maxLiveSyncPlaybackRate: 1.08,
            backBufferLength: 300,
            maxBufferLength: 8,
            maxMaxBufferLength: 16,
            manifestLoadingMaxRetry: 12,
            manifestLoadingRetryDelay: 1000,
            fragLoadingMaxRetry: 12,
            fragLoadingRetryDelay: 1000
        });
        hlsInstance.loadSource(targetHls);
        hlsInstance.attachMedia(videoElement);
        hlsInstance.on(Hls.Events.MANIFEST_PARSED, () => {
            liveDvrState.reconnecting = false;
            liveDvrState.reconnectReason = '';
            liveDvrState.followLive = true;
            attemptAutoPlayVideo(videoElement, "Sanctuary Live (Adaptive Low-Data HLS)");
            updateYtPlayerUi();
        });
        hlsInstance.on(Hls.Events.FRAG_BUFFERED, () => {
            if (liveDvrState.reconnecting) {
                liveDvrState.reconnecting = false;
                liveDvrState.reconnectReason = '';
                updateYtPlayerUi();
            }
        });
        hlsInstance.on(Hls.Events.ERROR, (event, data) => {
            if (!data.fatal) return;
            if (isStreamOfflineInAdminSettings()) {
                showLiveStandbyScreen({ watchRelay: false });
                return;
            }
            liveDvrState.reconnecting = true;
            liveDvrState.reconnectReason = navigator.onLine === false
                ? "No internet · Waiting to reconnect…"
                : "Weak signal · Reconnecting video stream…";
            setVideoStatusBadge("Weak signal · Reconnecting stream...", "#facc15", "rgba(250, 204, 21, 0.12)");
            updateYtPlayerUi();

            if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
                setTimeout(() => {
                    if (!hlsInstance || isStreamOfflineInAdminSettings()) return;
                    hlsInstance.startLoad();
                }, 1400);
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
        liveDvrState.reconnecting = false;
        videoElement.src = targetHls;
        videoElement.onloadedmetadata = () => attemptAutoPlayVideo(videoElement, "Sanctuary HQ Feed Active");
    } else if (directUrl) {
        liveDvrState.reconnecting = false;
        videoElement.src = directUrl;
        attemptAutoPlayVideo(videoElement, "Sanctuary HQ Feed Active");
    }
}

function startWsMseVideoLive(videoElement, parsed, opts = {}) {
    stopWsMseVideoLive(videoElement);

    const hasMse = typeof window.MediaSource !== 'undefined';
    if (!hasMse || !parsed.wsUrl) {
        startHlsOrDirectVideo(videoElement, parsed.hlsUrl, parsed.url);
        return;
    }

    const initialBackSec = Math.max(0, Number(opts.initialBackSec) || 0);
    const seekBackAfterLoad = Math.max(0, Number(opts.seekBackAfterLoad) || 0);
    if (initialBackSec <= 0) {
        liveDvrState.followLive = true;
        liveDvrState.userSpeed = 1.0;
    } else {
        liveDvrState.followLive = false;
    }

    liveDvrState.reconnecting = true;
    liveDvrState.reconnectReason = initialBackSec > 0 ? `Loading ${initialBackSec}s DVR replay…` : "Connecting to broadcast…";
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
        initialBackSec,
        seekBackAfterLoad,
        backfillSeekDone: initialBackSec <= 0,
        expectedSnapshotCount: 0,
        appendedCount: 0,
        lastByteAt: Date.now(),
        reconnectAttempts: 0,
        reconnectTimer: null,
        latencySyncTimer: null
    };
    wsVideoController = ctrl;

    const srcChild = videoElement.querySelector('source');
    if (srcChild) srcChild.removeAttribute('src');
    videoElement.dataset.wsMseActive = '1';
    videoElement.src = objectUrl;
    setVideoStatusBadge(
        initialBackSec > 0 ? `Loading ${initialBackSec}s DVR replay...` : "Connecting to Ultra-Low Latency Studio...",
        "#38bdf8",
        "rgba(56, 189, 248, 0.12)"
    );

    const dvrRetentionSec = window.innerWidth <= 768 ? 180 : 300;
    const pruneAndCatchUp = () => {
        if (!ctrl.active || !ctrl.sb || ctrl.sb.updating || ms.readyState !== 'open') return;
        try {
            const buf = ctrl.sb.buffered;
            if (!buf || buf.length === 0) return;
            const start = buf.start(0);
            const end = buf.end(buf.length - 1);
            const cur = videoElement.currentTime || 0;

            // Keep full 3-5 min DVR window locally for scrubbing back; evict only oldest tail beyond cap
            if (end - start > dvrRetentionSec + 12) {
                const trimEnd = Math.min(cur - 15, end - dvrRetentionSec);
                if (trimEnd > start + 1) {
                    ctrl.sb.remove(start, trimEnd);
                    return;
                }
            }

            if (liveDvrState.scrubbing || videoElement.paused || !ctrl.backfillSeekDone) return;

            const drift = end - cur;
            if (liveDvrState.followLive) {
                // Smooth bandwidth-adaptive pacing: ease speed gently if buffer dips low so playback continues uninterrupted
                if (drift > 7.5 && videoElement.readyState >= 3) {
                    videoElement.currentTime = Math.max(start, end - 1.4);
                    videoElement.playbackRate = 1.0;
                } else if (drift > 3.6) {
                    videoElement.playbackRate = 1.12;
                } else if (drift > 2.4) {
                    videoElement.playbackRate = 1.06;
                } else if (drift < 0.45 && (end - start) > 0.6) {
                    videoElement.playbackRate = 0.96;
                } else if (drift >= 0.55 && drift <= 2.2 && videoElement.playbackRate !== 1.0) {
                    videoElement.playbackRate = 1.0;
                }
            } else if ((liveDvrState.userSpeed || 1) > 1.0 && drift <= 0.9) {
                // Rewound viewer fast-forwarding (>1x) caught up to live edge -> auto-lock LIVE
                window.syncToLiveEdge();
            }

            // Detect stalled upstream or mobile packet loss while live ONLY when decoder buffer actually runs dry
            const idleMs = Date.now() - (ctrl.lastByteAt || 0);
            const isActuallyStarved = videoElement.readyState < 3 || (end - cur) <= 0.3;
            if (idleMs > 5000 && !videoElement.paused && isActuallyStarved) {
                liveDvrState.reconnecting = true;
                liveDvrState.reconnectReason = navigator.onLine === false
                    ? "No internet · Waiting to reconnect…"
                    : "Reconnecting to video stream…";
                if (idleMs > 8500 && ctrl.ws && ctrl.ws.readyState <= 1) {
                    ctrl.lastByteAt = Date.now();
                    try { ctrl.ws.close(4009, 'stall-reconnect'); } catch (_) {}
                }
            }
        } catch (_) {}
    };

    ctrl.latencySyncTimer = setInterval(pruneAndCatchUp, 350);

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
                    const trimEnd = Math.min((videoElement.currentTime || 0) - 12, buf.length > 0 ? buf.start(0) + 45 : 0);
                    if (buf.length > 0 && trimEnd > buf.start(0)) {
                        ctrl.appendQueue.unshift(chunk);
                        ctrl.sb.remove(buf.start(0), trimEnd);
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
            'video/mp4;codecs=avc1.64001F,mp4a.40.2',
            'video/mp4;codecs=avc1.4D401F,mp4a.40.2',
            'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
            'video/webm;codecs=vp9,opus',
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
            ctrl.appendedCount += 1;
            if (ctrl.sb?.buffered?.length > 0) {
                const bStart = ctrl.sb.buffered.start(0);
                const bEnd = ctrl.sb.buffered.end(ctrl.sb.buffered.length - 1);
                const backfillReady = ctrl.expectedSnapshotCount > 0
                    ? ctrl.appendedCount >= ctrl.expectedSnapshotCount
                    : ctrl.appendQueue.length === 0;
                if (!ctrl.backfillSeekDone && backfillReady) {
                    ctrl.backfillSeekDone = true;
                    liveDvrState.followLive = false;
                    try {
                        videoElement.currentTime = Math.max(bStart, bEnd - Math.min(ctrl.seekBackAfterLoad, Math.max(0.2, bEnd - bStart - 0.25)));
                    } catch (_) {}
                    if (!ctrl.firstPlayTried) {
                        ctrl.firstPlayTried = true;
                        attemptAutoPlayVideo(videoElement, "Sanctuary Live DVR Playback");
                    }
                } else if (!ctrl.firstPlayTried && ctrl.backfillSeekDone) {
                    const bufferedSpan = bEnd - bStart;
                    if (bufferedSpan >= 0.20) {
                        ctrl.firstPlayTried = true;
                        try {
                            videoElement.playsInline = true;
                            videoElement.setAttribute('playsinline', '');
                            // Preserve the snapshot buffer cushion (~1.4s) so playback starts immediately and rides out jitter smoothly
                            videoElement.currentTime = Math.max(bStart, bEnd - Math.min(1.6, Math.max(0.22, bufferedSpan * 0.78)));
                        } catch (_) {}
                        attemptAutoPlayVideo(videoElement, "Sanctuary Live Active");
                    }
                }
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
        const params = [];
        if (isReconnect && ctrl.sessionId) {
            params.push(`resumeSession=${encodeURIComponent(ctrl.sessionId)}`);
        } else if (!isReconnect && ctrl.initialBackSec > 0) {
            params.push(`backSec=${encodeURIComponent(String(ctrl.initialBackSec))}`);
        }
        const qs = params.length > 0 ? `${parsed.wsUrl.includes('?') ? '&' : '?'}${params.join('&')}` : '';
        const ws = new WebSocket(`${parsed.wsUrl}${qs}`);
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
                    if (typeof meta.dvrAvailableSec === 'number') {
                        liveDvrState.serverDvrSec = Math.max(liveDvrState.serverDvrSec, meta.dvrAvailableSec);
                    }
                    if (typeof meta.snapshotCount === 'number' && !isReconnect) {
                        ctrl.expectedSnapshotCount = meta.snapshotCount;
                    }
                    if (meta.mimeType) ctrl.mimeType = meta.mimeType;
                    ctrl.reconnectAttempts = 0;
                    if (ms.readyState === 'open' && !ctrl.sb) {
                        setupSourceBuffer(ctrl.mimeType);
                    }
                }
                return;
            }
            if (ev.data instanceof ArrayBuffer) {
                ctrl.lastByteAt = Date.now();
                liveDvrState.reconnecting = false;
                liveDvrState.reconnectReason = '';
                const bytes = new Uint8Array(ev.data);
                if (ctrl.initialBackSec <= 0 && ctrl.appendQueue.length > 48) {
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

            // Keep the video player mounted with YouTube roller spinner whenever Admin still has live enabled!
            if (isStreamOfflineInAdminSettings()) {
                liveDvrState.reconnecting = false;
                showLiveStandbyScreen({ watchRelay: false });
                return;
            }

            liveDvrState.reconnecting = true;
            liveDvrState.reconnectReason = navigator.onLine === false
                ? "No internet · Waiting to reconnect…"
                : "Reconnecting to video stream…";
            setVideoStatusBadge("Reconnecting video signal...", "#facc15", "rgba(250, 204, 21, 0.12)");
            updateYtPlayerUi();

            ctrl.reconnectAttempts += 1;
            const delayMs = ctrl.reconnectAttempts <= 1 ? 500 : (ctrl.reconnectAttempts === 2 ? 1200 : (ctrl.reconnectAttempts === 3 ? 2500 : 4000));

            if (ctrl.reconnectAttempts === 5 && parsed.hlsUrl) {
                setVideoStatusBadge("Switching to Low-Data Adaptive HLS...", "#facc15", "rgba(250, 204, 21, 0.12)");
                stopWsMseVideoLive(videoElement);
                startHlsOrDirectVideo(videoElement, parsed.hlsUrl, parsed.url);
                return;
            }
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

function activateVerifiedLivestream(parsed, settings, forceReload) {
    const liveView = document.getElementById("live-view");
    const isLiveViewActive = Boolean(liveView && liveView.classList.contains("active"));
    const videoElement = document.getElementById("live-video-player");
    const iframeWrapper = document.getElementById("live-iframe-wrapper");
    const iframeElement = document.getElementById("live-embed-iframe");
    const offlineCard = document.getElementById("live-stream-offline-card");
    const onlineContent = document.getElementById("live-stream-online-content");
    const liveBadge = document.getElementById("live-badge-tag");
    const viewerBadge = document.getElementById("viewer-count-tag");

    stopRelayStandbyWatcher();
    liveDvrState.activeParsed = parsed;

    // Stream verified active: reveal Watch Live container instead of Offline notice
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
                          parsed.type === 'relay-video' ? 'Sanctuary Browser Video Live (<1s sync)' : 'Sanctuary HQ Feed Active';
    setVideoStatusBadge(platformLabel);
    initYtPlayerControls();
    liveDvrState.serverDvrSec = 0;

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
        updateYtPlayerUi();
    } else if (parsed.type === 'relay-video') {
        if (iframeWrapper) iframeWrapper.style.display = "none";
        if (iframeElement) iframeElement.src = "";
        videoElement.style.display = "block";
        startWsMseVideoLive(videoElement, parsed);
        updateYtPlayerUi();
    } else if (parsed.type === 'video') {
        if (iframeWrapper) iframeWrapper.style.display = "none";
        if (iframeElement) iframeElement.src = "";
        videoElement.style.display = "block";
        videoElement.src = parsed.url;
        attemptAutoPlayVideo(videoElement, platformLabel);
        updateYtPlayerUi();
    } else {
        if (iframeWrapper) iframeWrapper.style.display = "none";
        if (iframeElement) iframeElement.src = "";
        videoElement.style.display = "block";
        startHlsOrDirectVideo(videoElement, parsed.url, parsed.url);
        updateYtPlayerUi();
    }
}

function syncActiveLivestreamPlayer(forceReload = false) {
    const titleEl = document.getElementById("stream-broadcast-title");
    const offlineCard = document.getElementById("live-stream-offline-card");
    const onlineContent = document.getElementById("live-stream-online-content");
    const settings = window._liveVideoSettings || {};
    const isExplicitlyOffline = settings.isLive === false || settings.sourceMode === 'offline';

    const streamUrlInput = document.getElementById("stream-url-input");
    let streamUrl = streamUrlInput ? streamUrlInput.value.trim() : "";
    if (!streamUrl && settings.videoUrl && !isExplicitlyOffline) {
        streamUrl = settings.videoUrl;
        if (streamUrlInput) streamUrlInput.value = streamUrl;
    }

    if (titleEl && settings.title && !isExplicitlyOffline) {
        titleEl.textContent = settings.title;
    }

    const parsed = isExplicitlyOffline ? { type: 'empty', url: '' } : parseVideoStreamUrl(streamUrl, settings);
    if (parsed.type === 'empty') {
        relayProbeSeq += 1;
        const alreadyStandingBy = Boolean(
            offlineCard && offlineCard.style.display !== 'none' &&
            onlineContent && onlineContent.style.display === 'none' &&
            !activeStreamSignature
        );
        if (!alreadyStandingBy) {
            showLiveStandbyScreen({ watchRelay: false });
        }
        return;
    }

    // For Browser Studio Relay streams: NEVER bounce back to "No Live Stream" while Admin still has isLive active!
    // Keep the player open with the YouTube roller spinner during network drops / relay reconnects.
    if (parsed.type === 'relay-video') {
        const mySeq = ++relayProbeSeq;
        activateVerifiedLivestream(parsed, settings, forceReload);
        checkRelayVideoOnline(parsed, Boolean(forceReload)).then((status) => {
            if (mySeq !== relayProbeSeq) return;
            const latestSettings = window._liveVideoSettings || {};
            if (isStreamOfflineInAdminSettings(latestSettings)) {
                liveDvrState.reconnecting = false;
                if (activeStreamSignature || (onlineContent && onlineContent.style.display !== 'none')) {
                    showLiveStandbyScreen({ watchRelay: false });
                }
                return;
            }
            if (!status.online) {
                const videoEl = document.getElementById("live-video-player");
                const currentlyPlayingSmoothly = Boolean(
                    wsVideoController?.active &&
                    wsVideoController.firstPlayTried &&
                    videoEl &&
                    !videoEl.paused &&
                    videoEl.readyState >= 3
                );
                if (!currentlyPlayingSmoothly) {
                    liveDvrState.reconnecting = true;
                    liveDvrState.reconnectReason = navigator.onLine === false
                        ? "No internet · Waiting to reconnect…"
                        : "Reconnecting to video stream…";
                    setVideoStatusBadge("Waiting for broadcast signal...", "#facc15", "rgba(250, 204, 21, 0.12)");
                    updateYtPlayerUi();
                }
                startRelayStandbyWatcher();
                return;
            }
            const wasRecovering = liveDvrState.reconnecting;
            liveDvrState.reconnecting = false;
            liveDvrState.reconnectReason = '';
            stopRelayStandbyWatcher();
            activateVerifiedLivestream(parsed, latestSettings, Boolean(forceReload || wasRecovering));
        });
        return;
    }

    relayProbeSeq += 1;
    activateVerifiedLivestream(parsed, settings, forceReload);
}
window.syncActiveLivestreamPlayer = syncActiveLivestreamPlayer;

// ==========================================================================
// THEATER MODE, PICTURE-IN-PICTURE & FULLSCREEN CONTROLS
// ==========================================================================
window.toggleTheaterMode = function() {
    const container = document.querySelector(".live-stream-container");
    const wrapper = document.getElementById("video-player-wrapper");
    const btn = document.getElementById("btn-theater-mode");
    const ytTheaterBtn = document.getElementById("yt-theater-btn");
    if (!wrapper) return;

    const isTheater = wrapper.classList.toggle("theater-mode");
    if (container) container.classList.toggle("theater-mode", isTheater);
    if (btn) {
        btn.classList.toggle("active", isTheater);
        btn.innerHTML = isTheater ? '<i class="fa-solid fa-compress"></i> <span id="theater-btn-label">Exit Theater</span>' :
                                    '<i class="fa-solid fa-expand"></i> <span id="theater-btn-label">Theater Mode</span>';
    }
    if (ytTheaterBtn) {
        ytTheaterBtn.classList.toggle("active", isTheater);
        ytTheaterBtn.title = isTheater ? 'Exit Theater Mode (T)' : 'Theater Mode (T)';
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
    const ytPipBtn = document.getElementById("yt-pip-btn");

    const isIframeActive = iframeWrapper && iframeWrapper.style.display !== 'none';

    // If native video is active and PiP is supported, use native browser PiP
    if (!isIframeActive && videoElement && videoElement.style.display !== 'none' && document.pictureInPictureEnabled) {
        try {
            if (document.pictureInPictureElement) {
                await document.exitPictureInPicture();
                if (btn) btn.classList.remove("active");
                if (ytPipBtn) ytPipBtn.classList.remove("active");
            } else {
                await videoElement.requestPictureInPicture();
                if (btn) btn.classList.add("active");
                if (ytPipBtn) ytPipBtn.classList.add("active");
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
        if (ytPipBtn) ytPipBtn.classList.toggle("active", isFloating);
    }
};

function updateFullscreenButtonsUi(active) {
    const ytFsBtn = document.getElementById("yt-fs-btn");
    if (ytFsBtn) {
        ytFsBtn.innerHTML = active ? '<i class="fa-solid fa-compress"></i>' : '<i class="fa-solid fa-expand"></i>';
        ytFsBtn.title = active ? 'Exit Full Screen (F)' : 'Full Screen (F)';
    }
}

function lockMobileLandscapeFullscreen() {
    try {
        if (window.innerWidth <= 900 && screen.orientation && typeof screen.orientation.lock === 'function') {
            screen.orientation.lock('landscape').catch(() => {});
        }
    } catch (_) {}
}

function unlockMobileOrientation() {
    try {
        if (screen.orientation && typeof screen.orientation.unlock === 'function') {
            screen.orientation.unlock();
        }
    } catch (_) {}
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
        document.body.classList.remove("video-css-fs-active");
        document.body.style.overflow = "";
        unlockMobileOrientation();
        updateFullscreenButtonsUi(false);
        return;
    }

    if (isCssFs) {
        wrapper.classList.remove("css-fullscreen");
        document.body.classList.remove("video-css-fs-active");
        document.body.style.overflow = "";
        unlockMobileOrientation();
        updateFullscreenButtonsUi(false);
        return;
    }

    const isIframe = iframeWrapper && iframeWrapper.style.display !== 'none';
    const reqFn = wrapper.requestFullscreen || wrapper.webkitRequestFullscreen || wrapper.msRequestFullscreen;

    // On iOS Safari where div requestFullscreen isn't available, open native iOS full-screen video directly
    if (!reqFn && !isIframe && videoEl && typeof videoEl.webkitEnterFullscreen === 'function') {
        try {
            videoEl.webkitEnterFullscreen();
            return;
        } catch (_) {}
    }

    if (reqFn) {
        try {
            const p = wrapper.requestFullscreen
                ? wrapper.requestFullscreen({ navigationUI: 'hide' })
                : reqFn.call(wrapper);
            if (p && typeof p.then === 'function') {
                p.then(() => {
                    lockMobileLandscapeFullscreen();
                    updateFullscreenButtonsUi(true);
                }).catch(() => {
                    if (!isIframe && videoEl && typeof videoEl.webkitEnterFullscreen === 'function') {
                        try { videoEl.webkitEnterFullscreen(); return; } catch (_) {}
                    }
                    wrapper.classList.add("css-fullscreen");
                    document.body.classList.add("video-css-fs-active");
                    document.body.style.overflow = "hidden";
                    lockMobileLandscapeFullscreen();
                    updateFullscreenButtonsUi(true);
                });
                return;
            }
            lockMobileLandscapeFullscreen();
            updateFullscreenButtonsUi(true);
            return;
        } catch (_) {}
    }

    if (!isIframe && videoEl && typeof videoEl.webkitEnterFullscreen === 'function') {
        try {
            videoEl.webkitEnterFullscreen();
            return;
        } catch (_) {}
    }

    wrapper.classList.add("css-fullscreen");
    document.body.classList.add("video-css-fs-active");
    document.body.style.overflow = "hidden";
    lockMobileLandscapeFullscreen();
    updateFullscreenButtonsUi(true);
};

// Listen to native fullscreen changes and Escape key for CSS fullscreen fallback
const handleFsChange = () => {
    const active = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    const wrapper = document.getElementById("video-player-wrapper");
    if (active) {
        lockMobileLandscapeFullscreen();
    } else {
        unlockMobileOrientation();
        if (wrapper) {
            wrapper.classList.remove("css-fullscreen");
            document.body.classList.remove("video-css-fs-active");
            document.body.style.overflow = "";
        }
    }
    updateFullscreenButtonsUi(active);
};
document.addEventListener("fullscreenchange", handleFsChange);
document.addEventListener("webkitfullscreenchange", handleFsChange);

document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
        const wrapper = document.getElementById("video-player-wrapper");
        if (wrapper?.classList.contains("css-fullscreen")) {
            wrapper.classList.remove("css-fullscreen");
            document.body.classList.remove("video-css-fs-active");
            document.body.style.overflow = "";
            unlockMobileOrientation();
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
