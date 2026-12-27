window.currentUserState = window.currentUserState || {
    isLoggedIn: false,
    isAdmin: false,
    firstName: "",
    lastName: "",
    phone: "",
    region: "",
    group: "",
    profileImage: ""
};

// Synchronously hydrate valid cached radio tracks for 0ms initial load (ignoring incomplete legacy caches)
try {
    localStorage.removeItem('dclm_radio_tracks_cache');
    const cachedTracksRaw = localStorage.getItem('dclm_radio_metadata_cache');
    if (cachedTracksRaw) {
        const parsedCache = JSON.parse(cachedTracksRaw);
        const isStale = !Array.isArray(parsedCache) ||
            parsedCache.length < 3 ||
            parsedCache.some(t => (t.id == 2 && t.duration !== 660) || (t.id == 3 && t.duration !== 368));
        if (isStale) {
            localStorage.removeItem('dclm_radio_metadata_cache');
        } else {
            window._currentRadioTracks = parsedCache;
        }
    }
} catch(e) {}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator && /^https?:$/i.test(window.location?.protocol || '')) {
    const regSw = () => navigator.serviceWorker.register('/sw.js').catch(() => {});
    if (document.readyState === 'complete') regSw();
    else window.addEventListener('load', regSw);
}

// Global Client-Server Clock Synchronization Engine
window.clockSkew = 0;

window.getSyncedTime = function() {
    return Date.now() + window.clockSkew;
};

// Global HTML and Attribute Sanitization Utility to prevent XSS
window.escapeHtml = function(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
};

window.escapeJsString = function(str) {
    if (!str) return '';
    return String(str)
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/"/g, '&quot;')
        .replace(/</g, '\\x3C')
        .replace(/>/g, '\\x3E');
};
const escapeHtml = window.escapeHtml;
const escapeJsString = window.escapeJsString;

// Automatically normalizes external storage links (Dropbox, Google Drive) to direct stream URLs
window.getDirectMediaUrl = function(url) {
    if (!url) return url;
    
    const trimmed = url.trim();

    // Catch Terabox links to notify the user/admin why they fail and suggest working alternatives
    if (trimmed.includes("terabox") || trimmed.includes("nephobox") || trimmed.includes("dubox") || trimmed.includes("mirrobox") || trimmed.includes("momobox")) {
        console.warn("[Media Player] TeraBox share link detected. Displaying helpful guidance.");
        setTimeout(() => {
            alert("⚠️ TeraBox links are webpages and cannot be streamed directly due to TeraBox's platform security and login restrictions.\n\nPlease upload this file to Google Drive or Dropbox instead. Our app has built-in auto-converters that will automatically make those links streamable for you instantly!");
        }, 300);
        return ""; // Stop playback loading of invalid source
    }
    
    // Dropbox share link normalization
    if (trimmed.includes("dropbox.com")) {
        if (trimmed.includes("dl=0")) {
            return trimmed.replace("dl=0", "raw=1");
        } else {
            return trimmed + (trimmed.includes("?") ? "&raw=1" : "?raw=1");
        }
    }
    
    // Google Drive share link normalization
    if (trimmed.includes("drive.google.com")) {
        let fileId = "";
        const matchD = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
        const matchId = trimmed.match(/id=([a-zA-Z0-9_-]+)/);
        if (matchD) fileId = matchD[1];
        else if (matchId) fileId = matchId[1];
        
        if (fileId) {
            return `https://docs.google.com/uc?export=download&id=${fileId}`;
        }
    }
    
    return trimmed;
};

async function calculateClockSkew() {
    if (window.Capacitor?.isNativePlatform?.()) return;
    try {
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const abortTimer = ctrl ? setTimeout(() => ctrl.abort(), 2500) : null;
        const start = Date.now();
        const response = await fetch(window.location.origin + '/?t=' + start, {
            method: 'HEAD',
            signal: ctrl ? ctrl.signal : undefined
        });
        if (abortTimer) clearTimeout(abortTimer);
        const dateHeader = response.headers.get('Date');
        if (dateHeader) {
            const serverTime = new Date(dateHeader).getTime();
            const end = Date.now();
            const latency = (end - start) / 2;
            const adjustedServerTime = serverTime + latency;
            window.clockSkew = adjustedServerTime - end;
        }
    } catch (err) {}
}
calculateClockSkew();

// Robust Firestore Timestamp parsing utility
window.parseStartedAt = function(startedAt) {
    if (!startedAt) return window.getSyncedTime();
    if (typeof startedAt.toMillis === 'function') return startedAt.toMillis();
    if (typeof startedAt.seconds === 'number') return startedAt.seconds * 1000;
    if (typeof startedAt === 'object') {
        if (startedAt._seconds !== undefined) return startedAt._seconds * 1000;
        if (startedAt.seconds !== undefined) return startedAt.seconds * 1000;
    }
    return Number(startedAt) || window.getSyncedTime();
};

// App Boot Hooks Trigger Listener
document.addEventListener("DOMContentLoaded", () => {
    initDynamicGreeting();
    evaluateAppGatewayLock();
    startImageCarousel();

    // Hide web APK download prompts when already running inside the native Android APK
    if (window.Capacitor?.isNativePlatform?.()) {
        document.querySelectorAll('.web-apk-download-only').forEach((el) => {
            el.style.display = 'none';
        });
    }

    window.handleApkDownloadClick = function(event) {
        const ua = navigator.userAgent || '';
        const isIos = /iPhone|iPad|iPod/i.test(ua);
        if (isIos) {
            if (event) event.preventDefault();
            alert('Android (.apk) apps cannot be installed on iPhone or iPad.\n\nTo install DCLM OSUN II on Apple devices: open in Safari, tap the Share button, and choose "Add to Home Screen".');
            return false;
        }
        const isRestrictedInApp = /FBAN|FBAV|Instagram|WhatsApp|Snapchat|TikTok|BytedanceWebview|Musical_ly/i.test(ua);
        if (isRestrictedInApp && typeof window._showNotifStatusToast === 'function') {
            window._showNotifStatusToast("Downloading v2.5 APK. If your chat browser blocks it, tap \u22ee and select 'Open in Chrome'.");
        }
        return true;
    };

    if (window.updateAccountNotificationPill) {
        window.updateAccountNotificationPill();
    }
    if (window.updateAccountBackgroundPill) {
        window.updateAccountBackgroundPill();
    }

    // Idle pre-warm for small Hymn & Doctrine catalogs after Home stabilizes (never hijacking screen with Settings dialogs on boot)
    const scheduleIdlePrewarm = window.requestIdleCallback || ((fn) => setTimeout(fn, 2500));
    scheduleIdlePrewarm(() => {
        if (!window.GHS_HYMNS && window.ensureOfflineScript) {
            window.ensureOfflineScript('/ghs-hymns.js', () => Boolean(window.GHS_HYMNS));
        }
        if (typeof DOCTRINES_DATABASE === 'undefined' && window.ensureOfflineScript) {
            window.ensureOfflineScript('/doctrines.js', () => typeof DOCTRINES_DATABASE !== 'undefined');
        }
    });

    // Check if redirecting from a logout action
    if (localStorage.getItem("dclm_logout_redirect") === "true") {
        localStorage.removeItem("dclm_logout_redirect");
        setTimeout(() => {
            if (window.setAuthScreenMode) {
                window.setAuthScreenMode('login');
            }
        }, 150);
    }
});

// Clock System Parsing Engine
function initDynamicGreeting() {
    const timeElement = document.getElementById("time-greeting");
    const currentHour = new Date().getHours();
    let greetingString = "Welcome";

    if (currentHour >= 0 && currentHour < 12) { greetingString = "Good morning"; }
    else if (currentHour >= 12 && currentHour < 16) { greetingString = "Good afternoon"; }
    else { greetingString = "Good evening"; }

    timeElement.textContent = greetingString;
}

// Controls Screen Intercept Layout Form States
// FIX: Exposed on window so firebase-config.js can call it from module scope
window.evaluateAppGatewayLock = function evaluateAppGatewayLock() {
    const authScreen = document.getElementById("auth-screen");
    if (window.currentUserState.isLoggedIn) {
        if (authScreen) authScreen.classList.remove("active");
        verifyUserAuthentication();
    } else {
        // Guest Mode: Do NOT force-show the authScreen overlay on startup!
        // Explicitly remove active class to bypass any cached active state in index.html
        if (authScreen) authScreen.classList.remove("active");
        verifyUserAuthentication();
    }
}

// Profile Rendering Engine Functions
function verifyUserAuthentication() {
    const nameLabel = document.getElementById("user-display-name");
    const avatarPic = document.getElementById("user-avatar");
    const accountTabBtn = document.getElementById("account-tab-btn");
    const accName = document.getElementById("account-user-name");
    const accStatus = document.getElementById("account-user-status");
    const accPic = document.getElementById("account-profile-pic");
    const logoutBtn = document.getElementById("account-logout-btn");
    const signupBtn = document.getElementById("account-signup-btn");

    if (window.currentUserState.isLoggedIn) {
        if (nameLabel) nameLabel.textContent = window.currentUserState.firstName;
        if (avatarPic) avatarPic.src = window.currentUserState.profileImage || "/dclm logo.png";
        if (accName) accName.textContent = `${window.currentUserState.firstName} ${window.currentUserState.lastName}`;
        if (accPic) accPic.src = window.currentUserState.profileImage || "/dclm logo.png";

        if (accountTabBtn && accountTabBtn.querySelector('span')) accountTabBtn.querySelector('span').textContent = "Account";
        if (accStatus) {
            accStatus.textContent = `Member • ${window.currentUserState.region}`;
            accStatus.style.backgroundColor = "rgba(56, 239, 125, 0.15)";
            accStatus.style.color = "#38ef7d";
        }

        if (logoutBtn) logoutBtn.style.display = "flex";
        if (signupBtn) signupBtn.style.display = "none";
    } else {
        if (nameLabel) nameLabel.textContent = "Guest";
        if (avatarPic) avatarPic.src = "/dclm logo.png";
        if (accName) accName.textContent = "Guest Account";
        if (accPic) accPic.src = "/dclm logo.png";
        if (accountTabBtn && accountTabBtn.querySelector('span')) accountTabBtn.querySelector('span').textContent = "Account";
        if (accStatus) {
            accStatus.textContent = "Not Signed In";
            accStatus.style.backgroundColor = "rgba(148, 163, 184, 0.15)";
            accStatus.style.color = "#94a3b8";
        }

        if (logoutBtn) logoutBtn.style.display = "none";
        if (signupBtn) signupBtn.style.display = "flex";
    }
}

// Slider Engine Function Rules
let carouselIntervalId = null;
function startImageCarousel() {
    if (carouselIntervalId) {
        clearInterval(carouselIntervalId);
        carouselIntervalId = null;
    }
    
    const oldContainer = document.getElementById("carousel");
    if (!oldContainer) return;
    
    // Purge old event handlers by replacing the element with its clean clone
    const container = oldContainer.cloneNode(true);
    oldContainer.parentNode.replaceChild(container, oldContainer);
    
    const slides = container.querySelectorAll(".carousel-slide");
    let currentSlideIndex = 0;
    if (slides.length <= 1) return;
    
    // Synchronize initial currentSlideIndex with active slide element
    slides.forEach((slide, idx) => {
        if (slide.classList.contains("active")) {
            currentSlideIndex = idx;
        }
    });
    
    function syncCarouselDots(idx) {
        const dotsWrap = document.getElementById("hero-carousel-dots");
        if (!dotsWrap) return;
        dotsWrap.querySelectorAll(".hero-dot").forEach((dot, i) => {
            dot.classList.toggle("active", i === idx);
        });
    }

    function showSlide(index) {
        const activeSlides = container.querySelectorAll(".carousel-slide");
        if (activeSlides.length <= 1) return;
        
        // Remove active class from the current slide
        activeSlides[currentSlideIndex].classList.remove("active");
        
        // Calculate new circular index
        currentSlideIndex = (index + activeSlides.length) % activeSlides.length;
        
        // Add active class to the target slide
        activeSlides[currentSlideIndex].classList.add("active");
        syncCarouselDots(currentSlideIndex);
    }

    const dotsWrap = document.getElementById("hero-carousel-dots");
    if (dotsWrap) {
        dotsWrap.querySelectorAll(".hero-dot").forEach((dot) => {
            dot.onclick = () => {
                const target = Number(dot.dataset.slideIdx || 0);
                showSlide(target);
                resetTimer();
            };
        });
    }
    syncCarouselDots(currentSlideIndex);
    
    function resetTimer() {
        if (carouselIntervalId) {
            clearInterval(carouselIntervalId);
        }
        carouselIntervalId = setInterval(() => {
            if (document.hidden || !document.getElementById("home-view")?.classList.contains("active")) {
                return;
            }
            showSlide(currentSlideIndex + 1);
        }, 6000); // 6-second transition interval
    }
    
    // Start initial auto-transition cycle
    resetTimer();
    
    // Track gesture coordinates
    let startX = 0;
    let startY = 0;
    let isMouseDown = false;
    
    // Touch Gestures support
    container.addEventListener("touchstart", (e) => {
        if (carouselIntervalId) {
            clearInterval(carouselIntervalId);
            carouselIntervalId = null;
        }
        if (e.touches.length > 0) {
            startX = e.touches[0].clientX;
            startY = e.touches[0].clientY;
        }
    }, { passive: true });
    
    container.addEventListener("touchend", (e) => {
        if (e.changedTouches.length > 0) {
            const endX = e.changedTouches[0].clientX;
            const endY = e.changedTouches[0].clientY;
            handleSwipe(startX, startY, endX, endY);
        }
        resetTimer(); // Resume automatic timer when touch stops
    }, { passive: true });
    
    // Mouse Drags support (for easy desktop and emulator testing)
    container.addEventListener("mousedown", (e) => {
        if (carouselIntervalId) {
            clearInterval(carouselIntervalId);
            carouselIntervalId = null;
        }
        isMouseDown = true;
        startX = e.clientX;
        startY = e.clientY;
    });
    
    container.addEventListener("mouseup", (e) => {
        if (!isMouseDown) return;
        isMouseDown = false;
        const endX = e.clientX;
        const endY = e.clientY;
        handleSwipe(startX, startY, endX, endY);
        resetTimer(); // Resume automatic timer when mouse stops dragging
    });
    
    container.addEventListener("mouseleave", () => {
        if (isMouseDown) {
            isMouseDown = false;
            resetTimer(); // Resume automatic timer if mouse leaves during drag
        }
    });

    // Prevent default browser image dragging which disrupts custom drag gestures
    container.addEventListener("dragstart", (e) => {
        e.preventDefault();
    });
    
    function handleSwipe(x1, y1, x2, y2) {
        const diffX = x1 - x2;
        const diffY = y1 - y2;
        
        // Enforce swipe axis and horizontal threshold limit (50px)
        if (Math.abs(diffX) > Math.abs(diffY) && Math.abs(diffX) > 50) {
            if (diffX > 50) {
                // Swipe Left -> Next Slide
                showSlide(currentSlideIndex + 1);
            } else {
                // Swipe Right -> Previous Slide
                showSlide(currentSlideIndex - 1);
            }
        }
    }
}
window.startImageCarousel = startImageCarousel;

/// Streaming Server Dynamic Audio Hook Trigger Interfaces
window.isAudioPlaying = false;
let currentPlayingTrackId = "";


const _blobUrlCache = new Map();
const MAX_MEMORY_BLOB_URLS = 6;

function setBlobUrlCacheEntry(cacheKey, url) {
    if (!cacheKey || !url) return url;
    if (_blobUrlCache.has(cacheKey)) {
        _blobUrlCache.delete(cacheKey);
    }
    _blobUrlCache.set(cacheKey, url);
    const activeSrc = document.getElementById("global-radio-player")?.src || "";
    while (_blobUrlCache.size > MAX_MEMORY_BLOB_URLS) {
        const oldestKey = _blobUrlCache.keys().next().value;
        const oldestVal = _blobUrlCache.get(oldestKey);
        if (oldestVal && oldestVal === activeSrc) {
            // Protect currently playing blob URI; move it to newest position
            _blobUrlCache.delete(oldestKey);
            _blobUrlCache.set(oldestKey, oldestVal);
            if (_blobUrlCache.size <= MAX_MEMORY_BLOB_URLS) break;
            const secondKey = _blobUrlCache.keys().next().value;
            const secondVal = _blobUrlCache.get(secondKey);
            _blobUrlCache.delete(secondKey);
            if (typeof secondVal === 'string' && secondVal.startsWith('blob:') && secondVal !== activeSrc) {
                try { URL.revokeObjectURL(secondVal); } catch (_) {}
            }
        } else {
            _blobUrlCache.delete(oldestKey);
            if (typeof oldestVal === 'string' && oldestVal.startsWith('blob:')) {
                try { URL.revokeObjectURL(oldestVal); } catch (_) {}
            }
        }
    }
    return url;
}

window.addEventListener("dclm-low-memory", () => {
    const activeSrc = document.getElementById("global-radio-player")?.src || "";
    for (const [key, val] of _blobUrlCache.entries()) {
        if (val !== activeSrc) {
            _blobUrlCache.delete(key);
            if (typeof val === 'string' && val.startsWith('blob:')) {
                try { URL.revokeObjectURL(val); } catch (_) {}
            }
        }
    }
    if (!document.getElementById("bible-view")?.classList.contains("active")) {
        const readingCanvas = document.getElementById("reading-text-canvas");
        if (readingCanvas) readingCanvas.innerHTML = "";
        const versesGrid = document.getElementById("verses-grid");
        if (versesGrid) versesGrid.innerHTML = "";
    }
});

// IndexedDB Audio Cache Store for persistent 0ms audio retrieval
const DB_NAME = 'dclm_radio_audio_db';
const DB_VERSION = 1;
const STORE_NAME = 'audio_blobs';

function openAudioDB() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME);
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function getCachedAudioBlob(trackId) {
    try {
        const db = await openAudioDB();
        return new Promise((resolve) => {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const store = tx.objectStore(STORE_NAME);
            const req = store.get(`track_${trackId}`);
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => resolve(null);
        });
    } catch(e) {
        return null;
    }
}

async function saveCachedAudioBlob(trackId, blob) {
    try {
        const db = await openAudioDB();
        return new Promise((resolve) => {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            const store = tx.objectStore(STORE_NAME);
            store.put(blob, `track_${trackId}`);
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
        });
    } catch(e) {}
}

async function dataURLtoBlob(dataurl) {
    try {
        if (!dataurl || typeof dataurl !== 'string') return null;
        // Multi-MB data URLs can fail fetch() IPC limits on mobile WebViews; use fast chunked atob directly above 512 KB.
        if (typeof fetch !== 'undefined' && dataurl.length <= 512 * 1024) {
            try {
                const res = await fetch(dataurl);
                return await res.blob();
            } catch (fetchErr) {
                console.warn("[Radio] Native fetch(dataurl) fallback to atob:", fetchErr);
            }
        }
        
        const commaIdx = dataurl.indexOf(',');
        if (commaIdx === -1) return null;
        
        const header = dataurl.substring(0, commaIdx);
        const base64Data = dataurl.substring(commaIdx + 1).replace(/[\r\n\s]/g, '');
        const mimeMatch = header.match(/:(.*?);/);
        const mime = mimeMatch ? mimeMatch[1] : 'audio/mpeg';
        
        const byteCharacters = atob(base64Data);
        const len = byteCharacters.length;
        const u8arr = new Uint8Array(len);
        const CHUNK = 65536;
        for (let offset = 0; offset < len; offset += CHUNK) {
            const limit = Math.min(len, offset + CHUNK);
            for (let i = offset; i < limit; i++) {
                u8arr[i] = byteCharacters.charCodeAt(i);
            }
        }
        
        return new Blob([u8arr], { type: mime });
    } catch (e) {
        console.error("[Radio] Fast data URL decode failed:", e);
        return null;
    }
}

async function getOrCreateBlobUrl(dataUrl, trackId) {
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
        return dataUrl;
    }
    const cacheKey = trackId ? `track_${trackId}` : dataUrl.substring(0, 100);
    if (_blobUrlCache.has(cacheKey)) {
        return _blobUrlCache.get(cacheKey);
    }
    const blob = await dataURLtoBlob(dataUrl);
    if (blob) {
        const blobUrl = URL.createObjectURL(blob);
        setBlobUrlCacheEntry(cacheKey, blobUrl);
        if (trackId) saveCachedAudioBlob(trackId, blob);
        return blobUrl;
    }
    return dataUrl;
}

window.resolveTrackAudioUrl = async function(trackId, audioUrlHint) {
    if (!trackId) return "";
    const cacheKey = `track_${trackId}`;
    
    // 1. In-memory URL cache (0ms)
    if (_blobUrlCache.has(cacheKey)) {
        return _blobUrlCache.get(cacheKey);
    }
    
    // 2. Direct HTTP/HTTPS/local path (not base64)
    if (audioUrlHint && typeof audioUrlHint === 'string' && !audioUrlHint.startsWith('data:')) {
        return audioUrlHint;
    }
    
    // 3. If base64 passed directly
    if (audioUrlHint && typeof audioUrlHint === 'string' && audioUrlHint.startsWith('data:')) {
        return await getOrCreateBlobUrl(audioUrlHint, trackId);
    }
    
    // 4. Check IndexedDB persistent cache (5ms)
    const cachedBlob = await getCachedAudioBlob(trackId);
    if (cachedBlob) {
        const blobUrl = URL.createObjectURL(cachedBlob);
        return setBlobUrlCacheEntry(cacheKey, blobUrl);
    }
    
    // 5. Fetch single track from Supabase (coalesced + 25s safety timeout so slow DB blobs never hang forever)
    if (window.supabaseClientInstance) {
        const keyStr = trackId.toString();
        if (window._pendingResolveMap && window._pendingResolveMap.has(keyStr)) {
            return await window._pendingResolveMap.get(keyStr);
        }
        window._pendingResolveMap = window._pendingResolveMap || new Map();
        const fetchPromise = (async () => {
            try {
                console.log(`[Radio] Fetching audio binary for track ${trackId} from Supabase...`);
                const queryPromise = window.supabaseClientInstance
                    .from('radio_tracks')
                    .select('audio_url')
                    .eq('id', trackId)
                    .single();
                const res = await Promise.race([
                    queryPromise,
                    new Promise((resolve) => setTimeout(() => resolve({ data: null, error: new Error('Supabase audio fetch timed out') }), 25000))
                ]);
                const data = res?.data;
                if (data && data.audio_url) {
                    if (data.audio_url.startsWith('data:')) {
                        const blob = await dataURLtoBlob(data.audio_url);
                        if (blob) {
                            const blobUrl = URL.createObjectURL(blob);
                            setBlobUrlCacheEntry(cacheKey, blobUrl);
                            saveCachedAudioBlob(trackId, blob);
                            return blobUrl;
                        }
                    } else {
                        const matchedTrack = (window._currentRadioTracks || []).find(t => t.id && t.id.toString() === trackId.toString());
                        if (matchedTrack) {
                            matchedTrack.audio_url = data.audio_url;
                            if (data.audio_url && !data.audio_url.startsWith('data:') && !data.audio_url.startsWith('blob:')) {
                                try {
                                    localStorage.setItem('dclm_radio_metadata_cache', JSON.stringify(
                                        (window._currentRadioTracks || []).map(t => ({
                                            ...t,
                                            audio_url: t.audio_url && !t.audio_url.startsWith('data:') ? t.audio_url : ''
                                        }))
                                    ));
                                } catch (_) {}
                            }
                        }
                        return setBlobUrlCacheEntry(cacheKey, data.audio_url);
                    }
                }
            } catch (e) {
                console.error("[Radio] Fetch audio source error:", e);
            }
            return "";
        })();
        window._pendingResolveMap.set(keyStr, fetchPromise);
        try {
            return await fetchPromise;
        } finally {
            window._pendingResolveMap.delete(keyStr);
        }
    }
    return "";
};

const _pendingPreWarmMap = new Map();
async function preWarmTrackAudio(track) {
    if (!track || track.id == null) return "";
    const trackId = track.id.toString();
    const cacheKey = `track_${trackId}`;

    if (_blobUrlCache.has(cacheKey)) {
        return _blobUrlCache.get(cacheKey);
    }
    if (_pendingPreWarmMap.has(trackId)) {
        return _pendingPreWarmMap.get(trackId);
    }

    const job = (async () => {
        try {
            const rawUrl = track.audio_url || track.audioUrl || '';
            // Do not clone already-local MP3s (/audio/*) or stream URLs into Blob RAM/IndexedDB
            if (rawUrl && typeof rawUrl === 'string' && !rawUrl.startsWith('data:')) {
                return rawUrl;
            }

            const cachedBlob = await getCachedAudioBlob(trackId);
            if (cachedBlob) {
                const blobUrl = URL.createObjectURL(cachedBlob);
                return setBlobUrlCacheEntry(cacheKey, blobUrl);
            }

            return await window.resolveTrackAudioUrl(trackId, rawUrl);
        } catch (e) {
            return track.audio_url || track.audioUrl || "";
        } finally {
            _pendingPreWarmMap.delete(trackId);
        }
    })();

    _pendingPreWarmMap.set(trackId, job);
    return job;
}

// Robust audio source comparison utility to normalize URL variations, query params, and browser differences
window.isSameAudioSource = function(src1, src2) {
    if (!src1 || !src2) return false;
    
    // Resolve any blob URL references back to the original source URL
    const player = document.getElementById("global-radio-player");
    if (player && player.originalSrc) {
        if (src1 === player.src || src1 === player.blobUrl) {
            src1 = player.originalSrc;
        }
        if (src2 === player.src || src2 === player.blobUrl) {
            src2 = player.originalSrc;
        }
    }
    
    // Normalize both URLs using getDirectMediaUrl
    if (window.getDirectMediaUrl) {
        src1 = window.getDirectMediaUrl(src1);
        src2 = window.getDirectMediaUrl(src2);
    }
    
    // Strip origin and leading/trailing slashes
    const origin = window.location.origin + '/';
    let path1 = src1.replace(origin, '').trim();
    let path2 = src2.replace(origin, '').trim();
    
    // Decode URI component to handle %2F vs / or space encodings
    try {
        path1 = decodeURIComponent(path1);
        path2 = decodeURIComponent(path2);
    } catch(e) {}
    
    // Strip query parameters to compare base media files
    path1 = path1.split('?')[0];
    path2 = path2.split('?')[0];
    
    // Remove any double slashes or trailing slashes
    path1 = path1.replace(/\/+/g, '/').replace(/\/$/, '');
    path2 = path2.replace(/\/+/g, '/').replace(/\/$/, '');
    
    return path1 === path2;
};


// HLS.js instance manager for live audio streams
let _radioHlsInstance = null;
function destroyRadioHls() {
    if (_radioHlsInstance) {
        try { _radioHlsInstance.destroy(); } catch(e) {}
        _radioHlsInstance = null;
    }
}
window.destroyRadioHls = destroyRadioHls;


// ── Ultra-Low-Latency Live Audio Engine (WebSocket + MSE with HTTP Adaptive Fallback) ──
window._liveAudioEngine = {
    active: false,
    mode: 'none',
    httpUrl: '',
    wsUrl: '',
    ws: null,
    mediaSource: null,
    mseObjectUrl: null,
    sourceBuffer: null,
    queue: [],
    hasReceivedAudio: false,
    wsReconnectTimer: null,
    wsFallbackTimer: null,
    latencyTimer: null,
    lastByteAt: 0,
    jitterScoreMs: 150,
    stutterBoostMs: 0,
    wsReconnectAttempt: 0,
    destroyed: false
};

function supportsStudioWsStream(httpUrl) {
    if (!httpUrl || typeof httpUrl !== 'string') return false;
    const lower = httpUrl.toLowerCase();
    return lower.includes('.onrender.com') ||
           lower.includes('.railway.app') ||
           lower.includes('.fly.dev') ||
           lower.includes('.trycloudflare.com') ||
           lower.includes('.lhr.life') ||
           lower.includes(':8001') ||
           lower.includes(':8000') ||
           lower.includes('localhost') ||
           lower.includes('127.0.0.1') ||
           /\/live(\/|$)/i.test(lower) ||
           Boolean(window._liveAudioSettings?.wsUrl);
}

function deriveLiveWsUrl(httpUrl) {
    try {
        const parsedHttp = new URL(httpUrl);
        if (window._liveAudioSettings?.wsUrl) {
            const parsedWs = new URL(window._liveAudioSettings.wsUrl);
            if (parsedWs.host === parsedHttp.host) return parsedWs.toString();
        }
        const wsProto = parsedHttp.protocol === 'https:' ? 'wss:' : 'ws:';
        return `${wsProto}//${parsedHttp.host}/ws-live`;
    } catch (e) {
        return '';
    }
}

function deriveStudioHlsUrl(httpUrl) {
    try {
        if (!supportsStudioWsStream(httpUrl)) return '';
        const parsedHttp = new URL(httpUrl);
        return `${parsedHttp.protocol}//${parsedHttp.host}/live.m3u8`;
    } catch (e) {
        return '';
    }
}

function isAppleIosDevice() {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    return /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
}

function updateRadioFlyerBanner(explicitBannerUrl = null, explicitLive = null) {
    const img = document.getElementById("radio-flyer-img");
    if (!img) return;

    const liveSettings = window._liveAudioSettings;
    const isLive = explicitLive !== null
        ? Boolean(explicitLive)
        : Boolean(liveSettings?.audioUrl && liveSettings?.audioUrl.trim().length > 0 && liveSettings?.isLive === true);

    const isOnDemand = window.currentPlaybackMode === 'library' || window.currentPlaybackMode === 'playlist';
    const rawBanner = explicitBannerUrl !== null
        ? (explicitBannerUrl || '').trim()
        : ((liveSettings?.bannerUrl || '').trim());

    const shouldShowCustom = isLive && !isOnDemand && rawBanner.length > 0;
    const targetSrc = shouldShowCustom ? rawBanner : '/dclm logo.png';

    const applyDetectedFlyerGeometry = () => {
        const w = img.naturalWidth || 0;
        const h = img.naturalHeight || 0;
        const wrapper = img.closest('.radio-flyer-wrapper');
        if (!w || !h) return;

        const ratio = w / h;
        const isLandscape = ratio >= 1.18;
        img.dataset.detectedShape = isLandscape ? 'landscape' : (ratio <= 0.85 ? 'portrait' : 'square');

        if (wrapper) {
            wrapper.classList.toggle('is-landscape', isLandscape);
            wrapper.classList.toggle('is-square', !isLandscape);
            wrapper.style.aspectRatio = isLandscape ? `${w} / ${h}` : (ratio >= 0.85 ? '1 / 1' : `${w} / ${h}`);
        }

        img.style.width = '100%';
        img.style.height = '100%';
        img.style.objectFit = 'contain';
        img.style.maxHeight = isLandscape ? '320px' : '300px';
    };

    if (!img.dataset.hasShapeDetection) {
        img.dataset.hasShapeDetection = '1';
        img.addEventListener('load', applyDetectedFlyerGeometry);
        img.addEventListener('error', () => {
            if (!img.getAttribute('src')?.includes('dclm logo.png')) {
                img.src = '/dclm logo.png';
            }
        });
    }

    if (img.getAttribute('src') !== targetSrc && img.src !== targetSrc) {
        img.src = targetSrc;
    } else if (img.complete && img.naturalWidth > 0) {
        applyDetectedFlyerGeometry();
    }

    img.alt = shouldShowCustom ? (liveSettings?.title || 'Live Broadcast Banner') : 'DCLM OSUN 2 Logo';
}
window.updateRadioFlyerBanner = updateRadioFlyerBanner;

function getPlayerBufferedAheadSec(player) {
    if (!player || !player.buffered || player.buffered.length === 0) return null;
    const nowTime = player.currentTime || 0;
    for (let i = 0; i < player.buffered.length; i++) {
        const start = player.buffered.start(i);
        const end = player.buffered.end(i);
        if (nowTime >= start - 0.5 && nowTime <= end + 0.5) {
            return Math.max(0, end - nowTime);
        }
    }
    return Math.max(0, player.buffered.end(player.buffered.length - 1) - nowTime);
}

function setPitchPreservedRate(player, rate) {
    if (!player) return;
    if ('preservesPitch' in player) player.preservesPitch = true;
    else if ('mozPreservesPitch' in player) player.mozPreservesPitch = true;
    else if ('webkitPreservesPitch' in player) player.webkitPreservesPitch = true;
    if (Math.abs((player.playbackRate || 1) - rate) > 0.005) {
        player.playbackRate = rate;
    }
}

function applyLiveAdaptiveRateLock(player, isWsMse) {
    if (!player || player.paused || !window.isAudioPlaying) return;
    const ahead = getPlayerBufferedAheadSec(player);
    if (ahead === null) return;

    const engine = window._liveAudioEngine;
    const canSnapSeek = isWsMse || (engine?.mode === 'hls' && !_radioHlsInstance);
    const effectiveJitterMs = Math.min(2400, (engine?.jitterScoreMs || 150) + (engine?.stutterBoostMs || 0));

    // Adaptive cushion: tight (~0.7s-1.3s) on stable connections, expands cleanly (~2.2s-2.9s) during cellular jitter
    const targetLowSec = Math.min(2.35, Math.max(0.65, 0.55 + effectiveJitterMs / 1350));
    const targetIdealSec = targetLowSec + 0.6;
    const snapCeilingSec = Math.max(5.5, targetIdealSec + 3.6);

    if (canSnapSeek) {
        if (ahead > snapCeilingSec && player.buffered && player.buffered.length > 0) {
            try {
                const bufEnd = player.buffered.end(player.buffered.length - 1);
                player.currentTime = Math.max(0, bufEnd - targetIdealSec);
                setPitchPreservedRate(player, 1.0);
                return;
            } catch (e) {}
        }
        if (ahead > targetIdealSec + 1.8) {
            setPitchPreservedRate(player, 1.05);
        } else if (ahead > targetIdealSec + 0.8) {
            setPitchPreservedRate(player, 1.02);
        } else if (ahead < targetLowSec * 0.65) {
            setPitchPreservedRate(player, 0.96);
        } else if (ahead < targetLowSec) {
            setPitchPreservedRate(player, 0.985);
        } else {
            setPitchPreservedRate(player, 1.0);
        }
    } else {
        // Progressive HTTP fallback tolerance: smooth glide during cellular spikes, catch up gradually
        if (ahead > Math.max(9.0, snapCeilingSec + 3.5)) {
            player._httpLagTicks = (player._httpLagTicks || 0) + 1;
            if (player._httpLagTicks >= 5 && engine?.httpUrl) {
                player._httpLagTicks = 0;
                console.warn(`[Live Engine] Progressive HTTP lagged ${ahead.toFixed(1)}s behind live — snapping to live edge...`);
                window._forceLiveReconnect = true;
                startHttpProgressiveLive(player, engine.httpUrl);
                return;
            }
        } else {
            player._httpLagTicks = 0;
        }

        if (ahead > targetIdealSec + 2.4) {
            setPitchPreservedRate(player, 1.06);
        } else if (ahead > targetIdealSec + 1.0) {
            setPitchPreservedRate(player, 1.03);
        } else if (ahead < targetLowSec * 0.85) {
            setPitchPreservedRate(player, 0.96);
        } else {
            setPitchPreservedRate(player, 1.0);
        }
    }
}

function stopLiveAudioEngine() {
    const engine = window._liveAudioEngine;
    if (!engine) return;

    engine.destroyed = true;
    engine.active = false;
    engine.mode = 'none';
    engine.queue = [];
    engine.hasReceivedAudio = false;

    if (engine.wsReconnectTimer) {
        clearTimeout(engine.wsReconnectTimer);
        engine.wsReconnectTimer = null;
    }
    if (engine.wsFallbackTimer) {
        clearTimeout(engine.wsFallbackTimer);
        engine.wsFallbackTimer = null;
    }
    if (engine.latencyTimer) {
        clearInterval(engine.latencyTimer);
        engine.latencyTimer = null;
    }
    if (engine.ws) {
        try {
            engine.ws.onclose = null;
            engine.ws.onerror = null;
            engine.ws.onmessage = null;
            engine.ws.close(1000, 'Engine stopped');
        } catch (e) {}
        engine.ws = null;
    }
    if (engine.mediaSource) {
        try {
            if (engine.mediaSource.readyState === 'open') {
                engine.mediaSource.endOfStream();
            }
        } catch (e) {}
        engine.mediaSource = null;
    }
    engine.sourceBuffer = null;
    if (engine.mseObjectUrl) {
        try { URL.revokeObjectURL(engine.mseObjectUrl); } catch (e) {}
        engine.mseObjectUrl = null;
    }

    destroyRadioHls();

    const player = document.getElementById("global-radio-player");
    if (player && player._liveLatencyMonitor) {
        clearInterval(player._liveLatencyMonitor);
        player._liveLatencyMonitor = null;
    }
}
window.stopLiveAudioEngine = stopLiveAudioEngine;

function startHttpProgressiveLive(player, cleanUrl) {
    const engine = window._liveAudioEngine;
    stopLiveAudioEngine();
    engine.destroyed = false;
    engine.active = true;
    engine.mode = 'http';
    engine.httpUrl = cleanUrl;

    delete player.pendingSeekTime;
    player.playbackRate = 1.0;

    const sep = cleanUrl.includes('?') ? '&' : '?';
    const playUrl = `${cleanUrl}${sep}_live=${Date.now()}`;
    player.src = playUrl;
    player.load();
    console.log("[Live Engine] Connected to low-burst HTTP live audio socket:", playUrl);

    player._liveLatencyMonitor = setInterval(() => {
        if (!window.isAudioPlaying || player.paused || player.playbackMode !== 'live') return;
        applyLiveAdaptiveRateLock(player, false);
    }, 700);

    const playPromise = player.play();
    if (playPromise !== undefined) {
        playPromise.then(() => {
            isAudioPlaying = true;
            window.isAudioPlaying = true;
            if (typeof _consecutiveAudioErrors !== 'undefined') _consecutiveAudioErrors = 0;
            if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
        }).catch(err => {
            console.warn("[Live Engine] HTTP audio play waiting for interaction:", err);
            isAudioPlaying = false;
            window.isAudioPlaying = false;
            if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
        });
    }
}

function startWsMseLive(player, cleanUrl, wsUrl) {
    const engine = window._liveAudioEngine;
    stopLiveAudioEngine();
    engine.destroyed = false;
    engine.active = true;
    engine.mode = 'ws-mse';
    engine.httpUrl = cleanUrl;
    engine.wsUrl = wsUrl;
    engine.lastByteAt = Date.now();
    engine.jitterScoreMs = 150;
    engine.stutterBoostMs = 0;
    engine.wsReconnectAttempt = 0;

    delete player.pendingSeekTime;
    setPitchPreservedRate(player, 1.0);

    const mediaSource = new MediaSource();
    const mseObjectUrl = URL.createObjectURL(mediaSource);
    engine.mediaSource = mediaSource;
    engine.mseObjectUrl = mseObjectUrl;

    let startedPlayback = false;
    let fellBack = false;

    const fallbackToHttp = (reason) => {
        if (fellBack || engine.destroyed || engine.mediaSource !== mediaSource) return;
        fellBack = true;
        const hlsUrl = deriveStudioHlsUrl(cleanUrl);
        if (hlsUrl && typeof Hls !== 'undefined' && Hls.isSupported()) {
            console.warn(`[Live Engine] Switching seamlessly to HLS stream (${reason}):`, hlsUrl);
            startStudioHlsLive(player, cleanUrl, hlsUrl);
            return;
        }
        console.warn(`[Live Engine] Switching seamlessly to HTTP progressive stream (${reason})`);
        startHttpProgressiveLive(player, cleanUrl);
    };

    const flushMseQueue = () => {
        const sb = engine.sourceBuffer;
        if (engine.destroyed || !sb || sb.updating || engine.mediaSource !== mediaSource) return;

        // Keep SourceBuffer footprint lean during multi-hour church broadcasts
        if (player.currentTime > 30 && sb.buffered && sb.buffered.length > 0) {
            try {
                const bufStart = sb.buffered.start(0);
                if (player.currentTime - bufStart > 25) {
                    sb.remove(bufStart, player.currentTime - 20);
                    return;
                }
            } catch (e) {}
        }

        if (engine.queue.length === 0) return;

        let merged;
        if (engine.queue.length === 1) {
            merged = engine.queue.shift();
        } else {
            let total = 0;
            for (const c of engine.queue) total += c.byteLength;
            merged = new Uint8Array(total);
            let off = 0;
            for (const c of engine.queue) {
                merged.set(c, off);
                off += c.byteLength;
            }
            engine.queue.length = 0;
        }

        try {
            sb.appendBuffer(merged);
        } catch (err) {
            if (err && err.name === 'QuotaExceededError' && sb.buffered && sb.buffered.length > 0 && player.currentTime > 8) {
                try {
                    engine.queue.unshift(merged);
                    sb.remove(sb.buffered.start(0), player.currentTime - 5);
                    return;
                } catch (e2) {}
            }
            fallbackToHttp(err?.message || 'SourceBuffer append failed');
        }
    };

    const connectWs = () => {
        if (engine.destroyed || engine.mediaSource !== mediaSource) return;
        if (engine.ws) {
            try {
                engine.ws.onclose = null;
                engine.ws.onerror = null;
                engine.ws.close();
            } catch (e) {}
        }

        let ws;
        try {
            ws = new WebSocket(wsUrl);
        } catch (err) {
            fallbackToHttp('WebSocket constructor failed');
            return;
        }

        ws.binaryType = 'arraybuffer';
        engine.ws = ws;

        if (!engine.hasReceivedAudio) {
            if (engine.wsFallbackTimer) clearTimeout(engine.wsFallbackTimer);
            engine.wsFallbackTimer = setTimeout(() => {
                if (!engine.hasReceivedAudio && !engine.destroyed) {
                    fallbackToHttp('WS initial frame timeout');
                }
            }, 6000);
        }

        ws.onmessage = (event) => {
            if (engine.destroyed || engine.ws !== ws) return;
            if (typeof event.data === 'string') return; // Metadata JSON frame

            const now = Date.now();
            if (engine.hasReceivedAudio && engine.lastByteAt) {
                const gapMs = Math.max(0, now - engine.lastByteAt);
                if (gapMs > 180) {
                    engine.jitterScoreMs = Math.max((engine.jitterScoreMs || 150) * 0.85, Math.min(2200, gapMs));
                } else {
                    engine.jitterScoreMs = Math.max(120, (engine.jitterScoreMs || 150) * 0.96);
                }
            }
            engine.hasReceivedAudio = true;
            engine.wsReconnectAttempt = 0;
            engine.lastByteAt = now;
            if (engine.wsFallbackTimer) {
                clearTimeout(engine.wsFallbackTimer);
                engine.wsFallbackTimer = null;
            }

            const chunk = new Uint8Array(event.data);
            if (chunk.byteLength > 0) {
                engine.queue.push(chunk);
                flushMseQueue();
            }

            if (!startedPlayback && window.isAudioPlaying) {
                const ahead = getPlayerBufferedAheadSec(player);
                if (ahead !== null && ahead >= 0.14) {
                    startedPlayback = true;
                    player.play().catch(err => {
                        console.warn("[Live Engine] MSE play waiting for interaction:", err);
                        isAudioPlaying = false;
                        window.isAudioPlaying = false;
                        if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
                    });
                }
            }
        };

        ws.onclose = (ev) => {
            if (engine.destroyed || engine.ws !== ws) return;
            if (!engine.hasReceivedAudio) {
                fallbackToHttp(`WS closed before first frame (${ev.code})`);
                return;
            }
            // SourceBuffer cushion keeps playing smoothly while WS silently reconnects!
            if (window.isAudioPlaying && !engine.wsReconnectTimer) {
                const attempt = engine.wsReconnectAttempt || 0;
                const retryDelayMs = attempt === 0 ? 280 : (attempt === 1 ? 650 : 1300);
                engine.wsReconnectAttempt = Math.min(6, attempt + 1);
                engine.stutterBoostMs = Math.min(1200, (engine.stutterBoostMs || 0) + 350);
                console.log(`[Live Engine] WS dropped (${ev.code}) — silently reconnecting in ${retryDelayMs}ms while buffer plays...`);
                engine.wsReconnectTimer = setTimeout(() => {
                    engine.wsReconnectTimer = null;
                    connectWs();
                }, retryDelayMs);
            }
        };

        ws.onerror = () => {
            if (!engine.hasReceivedAudio) {
                fallbackToHttp('WS connection error');
            }
        };
    };

    mediaSource.addEventListener('sourceopen', () => {
        if (engine.destroyed || engine.mediaSource !== mediaSource) return;
        try {
            const sb = mediaSource.addSourceBuffer('audio/mpeg');
            sb.mode = 'sequence';
            engine.sourceBuffer = sb;
            sb.addEventListener('updateend', () => {
                if (!startedPlayback && window.isAudioPlaying) {
                    const ahead = getPlayerBufferedAheadSec(player);
                    if (ahead !== null && ahead >= 0.14) {
                        startedPlayback = true;
                        player.play().catch((err) => {
                            console.warn("[Live Engine] MSE play waiting for interaction:", err);
                            isAudioPlaying = false;
                            window.isAudioPlaying = false;
                            const radioBtn = document.getElementById("radio-play-btn");
                            if (radioBtn) radioBtn.removeAttribute("data-loading");
                            if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
                        });
                    }
                }
                flushMseQueue();
            });
            sb.addEventListener('error', () => fallbackToHttp('SourceBuffer error'));
            connectWs();
        } catch (err) {
            fallbackToHttp(err?.message || 'MSE audio/mpeg unsupported');
        }
    }, { once: true });

    // Attach MediaSource cleanly; start play() once actual audio frames are appended
    player.src = mseObjectUrl;

    engine.latencyTimer = setInterval(() => {
        if (engine.destroyed || !window.isAudioPlaying || player.paused) return;

        if (engine.stutterBoostMs > 0) {
            engine.stutterBoostMs = Math.max(0, engine.stutterBoostMs - 45);
        }

        applyLiveAdaptiveRateLock(player, true);

            // Detect stalled silent WS TCP socket cleanly without resetting buffered playback
        if (engine.hasReceivedAudio && (Date.now() - engine.lastByteAt) > 6500 && !engine.wsReconnectTimer) {
            console.warn("[Live Engine] No audio bytes received for 6.5s — silently cycling WS connection without stopping playback...");
            engine.stutterBoostMs = Math.min(1200, (engine.stutterBoostMs || 0) + 400);
            engine.lastByteAt = Date.now();
            connectWs();
        }
    }, 450);

    if (!window._liveAudioOnlineHookAttached) {
        window._liveAudioOnlineHookAttached = true;
        window.addEventListener('online', () => {
            const eng = window._liveAudioEngine;
            const gp = document.getElementById("global-radio-player");
            if (eng && eng.active && !eng.destroyed && window.isAudioPlaying && gp?.playbackMode === 'live') {
                if (window.playAudioStream && eng.httpUrl) {
                    window._forceLiveReconnect = true;
                    window.syncPlayerWithGlobalBroadcast?.(true);
                }
            }
        });
    }

    console.log(`[Live Engine] ⚡ Initialized WebSocket+MSE sub-second live stream: ${wsUrl}`);
}

function startStudioHlsLive(player, cleanUrl, hlsUrl) {
    const engine = window._liveAudioEngine;
    stopLiveAudioEngine();
    destroyRadioHls();
    engine.destroyed = false;
    engine.active = true;
    engine.mode = 'hls';
    engine.httpUrl = cleanUrl;

    delete player.pendingSeekTime;
    player.playbackRate = 1.0;

    const resetBtnOnBlock = (err) => {
        console.warn("[Live Engine] HLS play waiting for interaction:", err);
        isAudioPlaying = false;
        window.isAudioPlaying = false;
        const radioBtn = document.getElementById("radio-play-btn");
        if (radioBtn) radioBtn.removeAttribute("data-loading");
        if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
    };

    const nativeAppleHls = Boolean(player.canPlayType('application/vnd.apple.mpegurl'));
    const useNativeHls = isAppleIosDevice() && nativeAppleHls;

    if (!useNativeHls && typeof Hls !== 'undefined' && Hls.isSupported()) {
        console.log("[Live Engine] Initializing resilient low-bandwidth HLS audio stream:", hlsUrl);
        _radioHlsInstance = new Hls({
            enableWorker: true,
            lowLatencyMode: false,
            liveSyncDurationCount: 2,
            liveMaxLatencyDurationCount: 6,
            maxLiveSyncPlaybackRate: 1.08,
            maxBufferLength: 10,
            maxMaxBufferLength: 24,
            manifestLoadingMaxRetry: 4,
            manifestLoadingRetryDelay: 800,
            fragLoadingMaxRetry: 6,
            fragLoadingRetryDelay: 800,
        });
        _radioHlsInstance.loadSource(hlsUrl);
        _radioHlsInstance.attachMedia(player);
        _radioHlsInstance.on(Hls.Events.MANIFEST_PARSED, () => {
            if (engine.destroyed || !window.isAudioPlaying) return;
            player.play().then(() => {
                isAudioPlaying = true;
                window.isAudioPlaying = true;
                const radioBtn = document.getElementById("radio-play-btn");
                if (radioBtn) radioBtn.removeAttribute("data-loading");
                if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
            }).catch(resetBtnOnBlock);
        });
        let fatalRecoveries = 0;
        _radioHlsInstance.on(Hls.Events.ERROR, (_, data) => {
            if (!data.fatal || engine.destroyed) return;
            fatalRecoveries += 1;
            const statusCode = data.response?.code || 0;
            if (statusCode === 404 || fatalRecoveries > 1) {
                console.warn(`[Live Engine] HLS unavailable (status=${statusCode}) — switching immediately to HTTP progressive stream.`);
                destroyRadioHls();
                startHttpProgressiveLive(player, cleanUrl);
                return;
            }
            if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
                _radioHlsInstance.startLoad();
            } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
                _radioHlsInstance.recoverMediaError();
            }
        });
    } else if (nativeAppleHls) {
        console.log("[Live Engine] Initializing native Safari/iOS HLS live audio stream:", hlsUrl);
        const playHls = `${hlsUrl}${hlsUrl.includes('?') ? '&' : '?'}_hls=${Date.now()}`;
        const onNativeErr = () => {
            player.removeEventListener('error', onNativeErr);
            if (!engine.destroyed && engine.mode === 'hls') {
                console.warn("[Live Engine] Native HLS reported error — falling back to HTTP progressive stream.");
                startHttpProgressiveLive(player, cleanUrl);
            }
        };
        player.addEventListener('error', onNativeErr, { once: true });
        player.src = playHls;
        player.load();
        player._liveLatencyMonitor = setInterval(() => {
            if (!window.isAudioPlaying || player.paused || player.playbackMode !== 'live') return;
            applyLiveAdaptiveRateLock(player, false);
        }, 700);
        const p = player.play();
        if (p !== undefined) {
            p.then(() => {
                isAudioPlaying = true;
                window.isAudioPlaying = true;
                const radioBtn = document.getElementById("radio-play-btn");
                if (radioBtn) radioBtn.removeAttribute("data-loading");
                if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
            }).catch(resetBtnOnBlock);
        }
    } else {
        startHttpProgressiveLive(player, cleanUrl);
    }
}

function playAudioStream(url, title, subtext, trackId = "", mode = null) {
    const player = document.getElementById("global-radio-player");
    const audioBar = document.getElementById("global-audio-bar");
    if (!player || !url) return;

    // Automatically normalize storage links (Dropbox, Google Drive)
    url = window.getDirectMediaUrl(url);

    // Track original source url
    player.originalSrc = url;

    // Only revoke ephemeral objectURLs, never persistent _blobUrlCache entries
    if (player._ephemeralObjectUrl) {
        try { URL.revokeObjectURL(player._ephemeralObjectUrl); } catch(e) {}
        player._ephemeralObjectUrl = null;
    }

    // Clean up any stale live sync handler so it NEVER attempts to seek unseekable live streams
    if (player._liveSyncHandler) {
        player.removeEventListener('timeupdate', player._liveSyncHandler);
        player._liveSyncHandler = null;
    }

    if (trackId && trackId !== 'fallback' && trackId !== 'live') {
        if (window.addToRecentlyPlayed) {
            window.addToRecentlyPlayed({ id: trackId, title, speaker: subtext, type: 'audio', url: url });
        }
    }

    // Pause other media elements to prevent simultaneous audio overlap
    const liveVideo = document.getElementById("live-video-player");
    if (liveVideo) liveVideo.pause();
    if (window.stopHymnAudio) window.stopHymnAudio();

    // Always destroy any previous HLS audio instance before loading a new source
    destroyRadioHls();

    const isHlsStream = url && url.toLowerCase().includes('.m3u8');
    const isLiveStream = trackId === 'live' || (window.isLiveStreamUrl && window.isLiveStreamUrl(url));

    if (!isLiveStream) {
        stopLiveAudioEngine();
    }

    if (mode) {
        player.playbackMode = mode;
        window.currentPlaybackMode = mode;
    } else if (isLiveStream) {
        player.playbackMode = 'live';
        window.currentPlaybackMode = 'live';
    } else if (trackId === 'radio') {
        player.playbackMode = 'radio';
        window.currentPlaybackMode = 'radio';
    } else {
        player.playbackMode = 'library';
        window.currentPlaybackMode = 'library';
    }

    if (isHlsStream && typeof Hls !== 'undefined') {
        stopLiveAudioEngine();
        if (Hls.isSupported()) {
            console.log("[Radio] HLS audio stream detected. Initializing low-latency hls.js engine...");
            _radioHlsInstance = new Hls({
                enableWorker: true,
                lowLatencyMode: true,
                liveSyncDurationCount: 2,
                liveMaxLatencyDurationCount: 4,
                maxBufferLength: 6,
                maxMaxBufferLength: 15
            });
            _radioHlsInstance.loadSource(url);
            _radioHlsInstance.attachMedia(player);
            _radioHlsInstance.on(Hls.Events.MANIFEST_PARSED, () => {
                console.log("[Radio] HLS audio manifest parsed. Autoplaying...");
                player.play().catch(e => console.warn("[Radio] HLS audio autoplay blocked:", e));
            });
            _radioHlsInstance.on(Hls.Events.ERROR, function(event, data) {
                if (data.fatal) {
                    if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
                        console.warn("[Radio] HLS network error — attempting reconnect...");
                        _radioHlsInstance.startLoad();
                    } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
                        console.warn("[Radio] HLS media error — attempting recovery...");
                        _radioHlsInstance.recoverMediaError();
                    } else {
                        console.error("[Radio] HLS fatal error — destroying instance.");
                        destroyRadioHls();
                    }
                }
            });
        } else if (player.canPlayType('application/x-mpegURL')) {
            // Native Safari/iOS HLS fallback
            console.log("[Radio] Using native HLS support (Safari/iOS).");
            player.src = url;
            player.load();
            player.play().catch(e => console.warn("[Radio] Native HLS autoplay blocked:", e));
        }
    } else if (isLiveStream) {
        delete player.pendingSeekTime;
        player.playbackRate = 1.0;
        const cleanUrl = url.split('?')[0];
        const engine = window._liveAudioEngine;
        const alreadyStreamingThis = engine.active &&
            engine.httpUrl === cleanUrl &&
            !player.paused &&
            !player.ended &&
            player.readyState >= 2 &&
            !window._forceLiveReconnect;
        delete window._forceLiveReconnect;

        if (!alreadyStreamingThis) {
            isAudioPlaying = true;
            window.isAudioPlaying = true;
            const canUseMse = typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported('audio/mpeg');
            const wsUrl = supportsStudioWsStream(cleanUrl) ? deriveLiveWsUrl(cleanUrl) : '';
            const studioHlsUrl = supportsStudioWsStream(cleanUrl) ? deriveStudioHlsUrl(cleanUrl) : '';
            const appleDevice = isAppleIosDevice();
            const preferProgressiveOnMobile = Boolean(
                window.Capacitor?.isNativePlatform?.() ||
                /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')
            );

            // Clear any prior live failover watchdog
            if (window._liveFailoverCheckTimer) {
                clearTimeout(window._liveFailoverCheckTimer);
                window._liveFailoverCheckTimer = null;
            }

            if (appleDevice && studioHlsUrl && player.canPlayType('application/vnd.apple.mpegurl')) {
                startStudioHlsLive(player, cleanUrl, studioHlsUrl);
            } else if (canUseMse && wsUrl && !window._preferMobileHttpFallback) {
                startWsMseLive(player, cleanUrl, wsUrl);
            } else if (studioHlsUrl && ((typeof Hls !== 'undefined' && Hls.isSupported()) || player.canPlayType('application/vnd.apple.mpegurl'))) {
                startStudioHlsLive(player, cleanUrl, studioHlsUrl);
            } else {
                startHttpProgressiveLive(player, cleanUrl);
            }

            // Live lock retry guard: NEVER fall back to 24/7 radio while Admin keeps live_audio.isLive === true.
            // If slow/offline network stalls playback for >10s, keep LIVE status and cycle resilient WS/HLS/HTTP reconnects.
            window._liveFailoverCheckTimer = setTimeout(() => {
                window._liveFailoverCheckTimer = null;
                if (!window.isAudioPlaying || window._userPausedRadio || window.currentPlaybackMode !== 'live') return;
                if (window._liveAudioSettings?.isLive !== true) return;
                const ahead = getPlayerBufferedAheadSec(player);
                if ((player.paused || player.readyState < 2) && (ahead === null || ahead < 0.05)) {
                    console.warn("[Live Engine] Live signal stalled (>10s) — staying on LIVE mode and cycling transport cleanly...");
                    if (studioHlsUrl && preferProgressiveOnMobile) {
                        window._preferMobileHttpFallback = !window._preferMobileHttpFallback;
                    }
                    const bannerEl = document.getElementById("radio-live-status-banner");
                    const bannerSpan = bannerEl?.querySelector("span");
                    if (bannerSpan) bannerSpan.textContent = "WAITING FOR LIVE SIGNAL (RECONNECTING...)";
                    stopLiveAudioEngine();
                    window._forceLiveReconnect = true;
                    window.syncPlayerWithGlobalBroadcast?.(true);
                }
            }, 10000);
        } else {
            console.log("[Live Engine] Retaining active low-latency live audio stream.");
        }
    } else {
        // Non-live tracks (24/7 radio, playlist, library)
        player.loop = false;
        player._primingSilentWav = false;
        player.playbackRate = 1.0;
        const playUrl = url;
        const isSameSource = window.isSameAudioSource(player.src, playUrl);
        if (!isSameSource || player.src !== playUrl) {
            player.src = playUrl;
            player.load();
        }

        const playPromise = player.play();
        if (playPromise !== undefined) {
            playPromise.then(() => {
                isAudioPlaying = true;
                window.isAudioPlaying = true;
                if (typeof _consecutiveAudioErrors !== 'undefined') _consecutiveAudioErrors = 0;
                if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
            }).catch(err => {
                console.warn("[Radio] Audio play waiting for user interaction:", err);
                isAudioPlaying = false;
                window.isAudioPlaying = false;
                if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
            });
        }
    }

    window.currentPlayingTrackId = trackId;
    currentPlayingTrackId = trackId;
    player.currentPlayingTrackId = trackId;

    const curTitleEl = document.getElementById("current-track-title");
    const curSpeakerEl = document.getElementById("current-track-speaker");
    if (curTitleEl) curTitleEl.textContent = title.toUpperCase();
    if (curSpeakerEl) curSpeakerEl.textContent = subtext;
    
    // Update both Detailed Playlist Card UI and Radio UI fields if present in the DOM
    const playlistTitle = document.getElementById("playlist-track-title");
    const playlistSpeaker = document.getElementById("playlist-track-speaker");
    if (playlistTitle) playlistTitle.textContent = title.toUpperCase();
    if (playlistSpeaker) playlistSpeaker.textContent = subtext;

    const radioTitle = document.getElementById("radio-player-title");
    const radioSpeaker = document.getElementById("radio-player-speaker");
    if (radioTitle) radioTitle.textContent = title.toUpperCase();
    if (radioSpeaker) radioSpeaker.textContent = subtext;
    updateRadioFlyerBanner();

    if (audioBar) audioBar.classList.add("visible");
    isAudioPlaying = true;
    
    // Update Play Buttons Class across all visible elements
    const globalPlayBtn = document.getElementById("global-play-btn");
    if (globalPlayBtn) globalPlayBtn.className = "fa-solid fa-pause play-btn";
    const playlistPlayBtn = document.getElementById("playlist-play-btn");
    const radioPlayBtn = document.getElementById("radio-play-btn");
    if (playlistPlayBtn) playlistPlayBtn.innerHTML = '<i class="fa-solid fa-pause"></i>';
    if (radioPlayBtn) radioPlayBtn.innerHTML = '<i class="fa-solid fa-pause"></i>';
    
    // Disk Spinning animations
    const discIcon = document.getElementById("playlist-disc-icon");
    if (discIcon) {
        discIcon.className = "fa-solid fa-compact-disc fa-spin";
        discIcon.style.animationDuration = "4s";
    }

    // Non-HLS streams: sync UI state after play
    if (!isHlsStream) {
        updateActivePlaylistTrackHighlight();
        if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
    }

    // Audio is now playing — register as active listener
    if (window.joinRadioPresence) window.joinRadioPresence();
    
    // Update OS / Lockscreen Media Session metadata & controls
    updateMediaSession(title, subtext);
}

function updateMediaSession(title, speaker) {
    if ('mediaSession' in navigator) {
        try {
            navigator.mediaSession.metadata = new MediaMetadata({
                title: (title || "DCLM OSUN II RADIO").toUpperCase(),
                artist: speaker || "Deeper Life Bible Church",
                album: "DCLM Osun State HQ Live Broadcast",
                artwork: [
                    { src: "/dclm logo.png", sizes: "96x96", type: "image/png" },
                    { src: "/dclm logo.png", sizes: "192x192", type: "image/png" },
                    { src: "/dclm logo.png", sizes: "512x512", type: "image/png" }
                ]
            });

            navigator.mediaSession.setActionHandler('play', () => {
                if (window.toggleRadioAudio) window.toggleRadioAudio();
            });
            navigator.mediaSession.setActionHandler('pause', () => {
                if (window.toggleRadioAudio) window.toggleRadioAudio();
            });
            navigator.mediaSession.setActionHandler('stop', () => {
                if (window.closeAudioBar) window.closeAudioBar();
            });
        } catch (e) {
            console.warn("[MediaSession] Registration notice:", e);
        }
    }
}

function closeAudioBar() {
    window._closingAudioBar = true;
    window._userPausedRadio = true;
    window._pendingAutoPlayRadio = false;
    window._forceLiveReconnect = false;
    if (window._liveReconnectTimeout) {
        clearTimeout(window._liveReconnectTimeout);
        window._liveReconnectTimeout = null;
    }
    const player = document.getElementById("global-radio-player");
    stopLiveAudioEngine();
    if (player) {
        player.pause();
        player.removeAttribute("src");
        player.load();
        player.playbackMode = null;
        player.currentPlayingTrackId = null;
        delete player.pendingSeekTime;
    }
    window.currentPlaybackMode = null;
    window.currentPlayingTrackId = null;
    currentPlayingTrackId = null;
    document.getElementById("global-audio-bar").classList.remove("visible");
    document.body.classList.remove("has-audio-bar");
    isAudioPlaying = false;
    window.isAudioPlaying = false;
    document.getElementById("global-play-btn").className = "fa-solid fa-play play-btn";
    
    const playlistPlayBtn = document.getElementById("playlist-play-btn");
    const radioPlayBtn = document.getElementById("radio-play-btn");
    if (playlistPlayBtn) playlistPlayBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
    if (radioPlayBtn) radioPlayBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
    
    const discIcon = document.getElementById("playlist-disc-icon");
    if (discIcon) discIcon.className = "fa-solid fa-compact-disc";

    // User cancelled the audio — remove them from the listener count immediately
    if (window.leaveRadioPresence) window.leaveRadioPresence();

    // Also destroy any active HLS audio instance
    if (window.destroyRadioHls) window.destroyRadioHls();

    updateActivePlaylistTrackHighlight();
    if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
    window.syncNativeRadioNotification?.({ activeSession: false, isPlaying: false });
    window._closingAudioBar = false;
}

function pauseGlobalRadioPlayback(isManualUserPause = false) {
    const player = document.getElementById("global-radio-player");
    if (!player) return;
    if (isManualUserPause) {
        window._userPausedRadio = true;
    }
    if (window._liveReconnectTimeout) {
        clearTimeout(window._liveReconnectTimeout);
        window._liveReconnectTimeout = null;
    }

    // Disconnect live socket/MSE/HLS so resuming later lands cleanly on live edge
    const wasLiveMode = player.playbackMode === 'live' ||
        window.currentPlaybackMode === 'live' ||
        window.currentPlayingTrackId === 'live' ||
        (window._liveAudioEngine && window._liveAudioEngine.active);
    if (wasLiveMode) {
        stopLiveAudioEngine();
    }

    if (!player.paused) {
        player.pause();
    }
    player.playbackRate = 1.0;
    isAudioPlaying = false;
    window.isAudioPlaying = false;

    const playBtnIcon = document.getElementById("global-play-btn");
    const playlistPlayBtn = document.getElementById("playlist-play-btn");
    const radioPlayBtn = document.getElementById("radio-play-btn");
    const discIcon = document.getElementById("playlist-disc-icon");

    if (playBtnIcon) {
        playBtnIcon.className = "fa-solid fa-play play-btn";
        playBtnIcon.style.color = "";
    }
    if (playlistPlayBtn) playlistPlayBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
    if (radioPlayBtn) {
        radioPlayBtn.removeAttribute("data-loading");
        radioPlayBtn.innerHTML = '<i class="fa-solid fa-play" style="margin-left: 3px;"></i>';
    }
    if (discIcon) {
        discIcon.className = "fa-solid fa-compact-disc";
        discIcon.style.animationDuration = "";
    }

    updateActivePlaylistTrackHighlight();
    if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
    if (window.leaveRadioPresence) window.leaveRadioPresence();

    if (!window._closingAudioBar && !window.isHymnAudioPlaying) {
        const barVisible = Boolean(document.getElementById("global-audio-bar")?.classList.contains("visible"));
        window.syncNativeRadioNotification?.({ activeSession: barVisible, isPlaying: false });
    }
}
window.pauseGlobalRadioForExternalAudio = pauseGlobalRadioPlayback;

function toggleSermonAudio() {
    const player = document.getElementById("global-radio-player");
    if (!player) return;

    if (player.paused || !isAudioPlaying) {
        // Pause conflicting video/hymn media
        const liveVideo = document.getElementById("live-video-player");
        if (liveVideo) liveVideo.pause();
        if (window.stopHymnAudio) window.stopHymnAudio();
        const expectedTrack = window.calculateVirtualRadioPlayback ? window.calculateVirtualRadioPlayback() : null;
        primeRadioAudioGesture(player, expectedTrack?.track?.id || null);

        // Make bottom audio bar visible
        const audioBar = document.getElementById("global-audio-bar");
        if (audioBar) audioBar.classList.add("visible");

        // 1. If currently in library mode (or user was listening to a library track/hymn):
        const isOnDemandMode = player.playbackMode === 'library' || window.currentPlaybackMode === 'library' || player.playbackMode === 'playlist' || window.currentPlaybackMode === 'playlist';
        if (isOnDemandMode && player.src) {
            console.log("[Audio] Synchronously resuming library on-demand audio playback...");
            const resumePromise = player.play();
            if (resumePromise !== undefined) {
                resumePromise.then(() => {
                    isAudioPlaying = true;
                    window.isAudioPlaying = true;
                    if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
                }).catch(e => console.warn("[Radio] Library resume error:", e));
            }
            isAudioPlaying = true;
            window.isAudioPlaying = true;
            if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
            return;
        }

        // 2. If 24/7 radio or live broadcast:
        window._userPausedRadio = false;
        if (window.syncPlayerWithGlobalBroadcast) {
            window.syncPlayerWithGlobalBroadcast(true);
        } else if (player.src) {
            player.play().catch(e => console.warn("[Radio] Direct play error:", e));
            isAudioPlaying = true;
            window.isAudioPlaying = true;
            if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
        }
    } else {
        pauseGlobalRadioPlayback(true);
    }
}

// Interactive tap seek handler for default playlist tab
window.handlePlaylistAudioSeek = function(e) {
    const player = document.getElementById("global-radio-player");
    const container = document.getElementById("playlist-audio-seeker-container");
    if (!player || !container || !player.duration || isNaN(player.duration) || !isFinite(player.duration)) return;
    if (currentPlayingTrackId === 'live' || window.currentPlayingTrackId === 'live' || player.currentPlayingTrackId === 'live') return;
    
    const rect = container.getBoundingClientRect();
    const offsetX = e.clientX - rect.left;
    const width = rect.width;
    const percentage = Math.max(0, Math.min(1, offsetX / width));
    
    player.currentTime = percentage * player.duration;
};

// Interactive tap seek handler for new fullscreen flyer-based Radio tab
window.handleRadioAudioSeek = function(e) {
    const player = document.getElementById("global-radio-player");
    const container = document.getElementById("radio-audio-seeker-container");
    if (!player || !container || !player.duration || isNaN(player.duration) || !isFinite(player.duration)) return;
    if (currentPlayingTrackId === 'live' || window.currentPlayingTrackId === 'live' || player.currentPlayingTrackId === 'live') return;
    
    const rect = container.getBoundingClientRect();
    const offsetX = e.clientX - rect.left;
    const width = rect.width;
    const percentage = Math.max(0, Math.min(1, offsetX / width));
    
    player.currentTime = percentage * player.duration;
};

// Autoplay next track sequence in lockstep with 24/7 time engine
function handleAudioEnded() {
    const player = document.getElementById("global-radio-player");
    const curSrc = player ? (player.getAttribute('src') || player.src || '') : '';
    const isSilentSrc = curSrc.startsWith('data:audio/wav;base64,UklGRigAAABXQVZF');
    if (player && (isSilentSrc || (player._primingSilentWav && !curSrc))) {
        player._primingSilentWav = false;
        return;
    }
    if (player) player._primingSilentWav = false;
    // If user was listening to an on-demand Library resource or Hymn, do NOT force switch to 24/7 radio!
    if (window.currentPlaybackMode === 'library' || (player && player.playbackMode === 'library') || window.currentPlaybackMode === 'playlist' || (player && player.playbackMode === 'playlist')) {
        console.log("[Audio] Library audio completed.");
        isAudioPlaying = false;
        window.isAudioPlaying = false;
        if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
        return;
    }

    // If currently on live stream, do NOT cycle tracks
    if (currentPlayingTrackId === 'live' || window.currentPlayingTrackId === 'live' || (player && player.playbackMode === 'live')) {
        console.warn("[Radio] Live stream ended or connection closed.");
        const isLiveOnline = Boolean(window._liveAudioSettings?.audioUrl && window._liveAudioSettings?.audioUrl.trim().length > 0 && window._liveAudioSettings?.isLive === true);
        if (isLiveOnline) {
            // Live broadcast is ongoing on server! The TCP connection dropped (e.g. mobile network blip).
            // Auto-reconnect seamlessly if listener was actively listening
            if (window.isAudioPlaying) {
                console.log("[Radio] Live audio connection dropped by network. Auto-reconnecting in 1.5s...");
                if (window._liveReconnectTimeout) clearTimeout(window._liveReconnectTimeout);
                window._liveReconnectTimeout = setTimeout(() => {
                    if (window.isAudioPlaying && window._liveAudioSettings?.isLive === true) {
                        window._forceLiveReconnect = true;
                        window.syncPlayerWithGlobalBroadcast(true);
                    }
                }, 1500);
            }
            return;
        }

        if (!isLiveOnline && window.syncPlayerWithGlobalBroadcast) {
            console.log("[Radio] Live broadcast concluded. Transitioning back to 24/7 radio playlist...");
            window.currentPlayingTrackId = null;
            window.syncPlayerWithGlobalBroadcast(window.isAudioPlaying);
        }
        return;
    }

    console.log("[Radio Playlist] Track completed naturally. Advancing seamlessly in lockstep...");
    const isPlayingRadioMode = player && (!player.playbackMode || player.playbackMode === 'radio');
    if (isPlayingRadioMode && window.calculateVirtualRadioPlayback) {
        const computed = window.calculateVirtualRadioPlayback();
        if (computed && computed.track && computed.nextTrack &&
            computed.track.id.toString() === (player.currentPlayingTrackId || '').toString() &&
            computed.remainingSec <= 8 &&
            computed.nextTrack.id.toString() !== computed.track.id.toString()) {
            const nt = computed.nextTrack;
            const nextId = nt.id.toString();
            const cachedUrl = _blobUrlCache.get(`track_${nextId}`);
            const targetUrl = cachedUrl || nt.audio_url || nt.audioUrl || '';
            if (targetUrl) {
                playAudioStream(targetUrl, nt.title, nt.speaker, nextId, 'radio');
                return;
            }
        }
    }
    if (window.syncPlayerWithGlobalBroadcast) {
        window.syncPlayerWithGlobalBroadcast(true);
    }
}

// Highlights current playing track visually inside the playlist view list
function updateActivePlaylistTrackHighlight() {
    document.querySelectorAll(".radio-track-item").forEach(item => {
        item.classList.remove("active");
        const playBtn = item.querySelector(".track-play-indicator");
        if (playBtn) {
            playBtn.innerHTML = '<i class="fa-solid fa-circle-play"></i>';
        }
    });

    if (!isAudioPlaying || !currentPlayingTrackId) return;

    const activeItem = document.getElementById(`radio-track-${currentPlayingTrackId}`);
    if (activeItem) {
        activeItem.classList.add("active");
        const playBtn = activeItem.querySelector(".track-play-indicator");
        if (playBtn) {
            playBtn.innerHTML = '<i class="fa-solid fa-volume-high fa-beat-fade" style="color: #a855f7;"></i>';
        }
    }
}
window.updateActivePlaylistTrackHighlight = updateActivePlaylistTrackHighlight;

// Helper to format raw seconds to MM:SS formats
function formatTimeStr(seconds) {
    if (isNaN(seconds)) return "0:00";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

// On-demand lazy loader for heavy offline JSON/JS databases (~5.2MB combined)
const _offlineScriptCache = new Map();
window.ensureOfflineScript = function(src, isReadyFn) {
    if (typeof isReadyFn === 'function' && isReadyFn()) {
        return Promise.resolve(true);
    }
    if (_offlineScriptCache.has(src)) {
        return _offlineScriptCache.get(src);
    }
    const job = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = src;
        s.async = true;
        s.onload = () => resolve(true);
        s.onerror = (err) => {
            _offlineScriptCache.delete(src);
            reject(err);
        };
        document.body.appendChild(s);
    }).catch(() => false);
    _offlineScriptCache.set(src, job);
    return job;
};

// Navigation Tab switching logic
function switchTab(clickedElement, targetView, skipInit = false) {
    // Intercept restricted views for Guests
    if (!window.currentUserState.isLoggedIn && (targetView === 'library' || targetView === 'playlist')) {
        window.showGatedAccessModal(targetView);
        return;
    }

    document.querySelectorAll(".nav-item").forEach(item => item.classList.remove("active"));
    if (clickedElement) clickedElement.classList.add("active");
    document.querySelectorAll(".app-view").forEach(view => view.classList.remove("active"));

    if (targetView === 'home') {
        document.getElementById("home-view").classList.add("active");
    } else if (targetView === 'account') {
        document.getElementById("account-view").classList.add("active");
        window.ensureSupabaseScope?.('account');
        window.updateAccountNotificationPill?.();
        window.updateAccountBackgroundPill?.();
    } else if (targetView === 'live') {
        document.getElementById("live-view").classList.add("active");
        window.ensureSupabaseScope?.('live');
        const cfg = window._liveVideoSettings || {};
        const isLiveConfigured = Boolean(cfg.videoUrl && String(cfg.videoUrl).trim() && cfg.isLive !== false && cfg.sourceMode !== 'offline');
        if (window.initializeLiveVideoPlayer) {
            window.initializeLiveVideoPlayer(isLiveConfigured ? cfg.videoUrl : "", cfg);
        }
        if (window.initializeVideoPresenceSync) window.initializeVideoPresenceSync();
        if (window.joinVideoPresence) window.joinVideoPresence();
    } else if (targetView === 'bible') {
        document.getElementById("bible-view").classList.add("active");
        if (!skipInit && window.initBibleReader) {
            window.initBibleReader();
        }
    } else if (targetView === 'hymns') {
        document.getElementById("hymns-view").classList.add("active");
        if (!window.GHS_HYMNS) {
            const listBox = document.getElementById("hymns-list-container");
            if (listBox && !listBox.children.length) {
                listBox.innerHTML = `<div class="bible-loading"><i class="fa-solid fa-spinner fa-spin"></i><span>Loading 260 Gospel Hymns...</span></div>`;
            }
            window.ensureOfflineScript('/ghs-hymns.js', () => Boolean(window.GHS_HYMNS)).then(() => {
                if (window.initHymnsReader) window.initHymnsReader();
            });
        } else if (window.initHymnsReader) {
            window.initHymnsReader();
        }
    } else if (targetView === 'doctrine') {
        document.getElementById("doctrine-view").classList.add("active");
        if (typeof DOCTRINES_DATABASE === 'undefined') {
            const docBox = document.getElementById("doctrines-list-container");
            if (docBox && !docBox.children.length) {
                docBox.innerHTML = `<div class="bible-loading"><i class="fa-solid fa-spinner fa-spin"></i><span>Loading Bible Doctrines...</span></div>`;
            }
            window.ensureOfflineScript('/doctrines.js', () => typeof DOCTRINES_DATABASE !== 'undefined').then(() => {
                if (window.initDoctrines) window.initDoctrines();
            });
        } else if (window.initDoctrines) {
            window.initDoctrines();
        }
    } else if (targetView === 'playlist') {
        document.getElementById("playlist-view").classList.add("active");
        if (window.renderFellowshipPlaylist) window.renderFellowshipPlaylist();
        if (window.refreshRecentlyPlayedUI) window.refreshRecentlyPlayedUI();
        if (window.initRadioPlaylist) window.initRadioPlaylist();
    } else if (targetView === 'radio') {
        document.getElementById("radio-view").classList.add("active");
        if (!window._pendingAutoPlayRadio && window.syncPlayerWithGlobalBroadcast) {
            window.syncPlayerWithGlobalBroadcast(false);
        }
        if (window.initRadioPlaylist) window.initRadioPlaylist();
    } else if (targetView === 'search') {
        document.getElementById("search-view").classList.add("active");
        window.ensureSupabaseScope?.('library');
        const searchInput = document.getElementById("main-search-input");
        if (searchInput) searchInput.value = "";
        if (window.renderSearchSuggestions) window.renderSearchSuggestions();
        if (!window.GHS_HYMNS) {
            window.ensureOfflineScript('/ghs-hymns.js', () => Boolean(window.GHS_HYMNS)).then(() => {
                const q = document.getElementById("main-search-input")?.value?.trim();
                if (q && window.handleMainSearch) window.handleMainSearch(q);
                else if (window.renderSearchSuggestions) window.renderSearchSuggestions();
            });
        }
    } else if (targetView === 'library') {
        document.getElementById("library-view").classList.add("active");
        window.ensureSupabaseScope?.('library');
        const searchInput = document.getElementById("library-search-input");
        if (searchInput) searchInput.value = "";
        if (window.switchLibrarySubTab) window.switchLibrarySubTab('audio');
        if (window.initRadioPlaylist) window.initRadioPlaylist();
        if (window.refreshAdminMediaCatalog) window.refreshAdminMediaCatalog();
    } else if (targetView === 'departments') {
        // Intercept restricted views for Guests
        if (!window.currentUserState.isLoggedIn) {
            window.showGatedAccessModal('departments');
            return;
        }
        document.getElementById("departments-view").classList.add("active");
        window.ensureSupabaseScope?.('departments');
        if (window.refreshClientDepartments) window.refreshClientDepartments();
    } else {
        alert(`Opening placeholder frame frame panel screen: [${targetView.toUpperCase()}]`);
    }

    if (targetView !== 'live') {
        const player = document.getElementById("live-video-player");
        if (player) player.pause();
        if (window.leaveVideoPresence) window.leaveVideoPresence();
        if (window.syncActiveLivestreamPlayer) window.syncActiveLivestreamPlayer(false);
    }
}

window.initializeLiveVideoPlayer = function(videoUrl, settings) {
    const offlineCard = document.getElementById("live-stream-offline-card");
    const onlineContent = document.getElementById("live-stream-online-content");
    const player = document.getElementById("live-video-player");
    const source = document.getElementById("video-stream-source");
    const iframeWrapper = document.getElementById("live-iframe-wrapper");
    const embedIframe = document.getElementById("live-embed-iframe");
    const statusText = document.getElementById("stream-status-text");

    const cfg = settings || window._liveVideoSettings || {};
    const hasVideo = Boolean(videoUrl && String(videoUrl).trim().length > 0 && cfg.isLive !== false && cfg.sourceMode !== 'offline' && cfg.sourceMode !== 'browser-relay');

    if (!hasVideo) {
        // Stream is offline: Hide video player & live stream features, show offline standby card
        if (offlineCard) offlineCard.style.display = "flex";
        if (onlineContent) onlineContent.style.display = "none";
        if (player) {
            player.pause();
            player.src = "";
        }
        if (embedIframe) embedIframe.src = "";
        if (iframeWrapper) iframeWrapper.style.display = "none";
        return;
    }

    // Stream is active: Show video player, toolbar, live chat, and hide offline standby card
    if (offlineCard) offlineCard.style.display = "none";
    if (onlineContent) onlineContent.style.display = "block";

    videoUrl = videoUrl.trim();

    // Check for YouTube / Facebook / Vimeo / iframe embed URLs
    const isYouTube = videoUrl.includes("youtube.com") || videoUrl.includes("youtu.be");
    const isFacebook = videoUrl.includes("facebook.com");
    const isIframeEmbed = isYouTube || isFacebook || videoUrl.includes("embed") || videoUrl.includes("player.vimeo.com");

    if (isIframeEmbed) {
        let embedSrc = videoUrl;
        if (isYouTube) {
            const matchYt = videoUrl.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/);
            if (matchYt && matchYt[1]) {
                embedSrc = `https://www.youtube-nocookie.com/embed/${matchYt[1]}?autoplay=1&rel=0`;
            }
        }
        if (player) {
            player.pause();
            player.style.display = "none";
        }
        if (iframeWrapper && embedIframe) {
            iframeWrapper.style.display = "block";
            if (embedIframe.src !== embedSrc) embedIframe.src = embedSrc;
        }
    } else {
        // Native HLS or direct video stream
        if (iframeWrapper) iframeWrapper.style.display = "none";
        if (embedIframe) embedIframe.src = "";
        if (player) {
            player.style.display = "block";
            if (source) source.src = videoUrl;
            player.src = videoUrl;
            player.load();
            player.play().catch(e => console.log("[Live Video] Autoplay waiting:", e));
        }
    }

    if (statusText) {
        statusText.textContent = "DCLM OSUN 2 sanctuary video feed active";
        statusText.style.color = "#38ef7d";
        statusText.style.backgroundColor = "rgba(56, 239, 125, 0.1)";
    }
};

function handleGridClick(featureName) {
    if (featureName === 'Watch Live Video Feed') {
        document.querySelectorAll(".nav-item").forEach(item => item.classList.remove("active"));
        document.querySelectorAll(".app-view").forEach(view => view.classList.remove("active"));
        document.getElementById("live-view").classList.add("active");
        window.ensureSupabaseScope?.('live');

        const cfg = window._liveVideoSettings || {};
        const isLiveConfigured = Boolean(cfg.videoUrl && String(cfg.videoUrl).trim() && cfg.isLive !== false && cfg.sourceMode !== 'offline');
        if (window.initializeLiveVideoPlayer) {
            window.initializeLiveVideoPlayer(isLiveConfigured ? cfg.videoUrl : "", cfg);
        }

        // Setup live viewers real-time presence
        if (window.initializeVideoPresenceSync) {
            window.initializeVideoPresenceSync();
        }
        if (window.joinVideoPresence) {
            window.joinVideoPresence();
        }

    } else if (featureName === 'Hymns & Anthems') {
        switchTab(null, 'hymns');
    } else if (featureName === 'Doctrine') {
        switchTab(null, 'doctrine');
    } else if (featureName === 'Library') {
        switchTab(null, 'library');
    } else if (featureName === 'Maximized Audio Panel') {
        const player = document.getElementById("global-radio-player");
        const tracks = window._currentRadioTracks || [];
        const isPlayingRadio = player && player.src && 
            (player.currentPlayingTrackId === 'live' || 
             player.currentPlayingTrackId === 'fallback' || 
             player.currentPlayingTrackId === 'fallback-all-gods-children' || 
             tracks.some(t => t.id === player.currentPlayingTrackId));
             
        if (isPlayingRadio) {
            // Find the Radio navigation item to keep nav bar highlighted
            const radioNavItem = Array.from(document.querySelectorAll(".nav-bar .nav-item, .bottom-nav .nav-item")).find(item => {
                const span = item.querySelector('span');
                return span && (span.textContent.trim().toLowerCase() === 'radio' || span.textContent.trim().toLowerCase() === 'playlist');
            });
            switchTab(radioNavItem || null, 'radio');
        }
    } else if (featureName === 'Departments') {
        // Switch to departments tab
        document.querySelectorAll(".nav-item").forEach(item => item.classList.remove("active"));
        document.querySelectorAll(".app-view").forEach(view => view.classList.remove("active"));
        
        // Hide overlay or account panel if open
        const detailsPanel = document.getElementById("account-basic-details-panel");
        if (detailsPanel) detailsPanel.classList.remove("active");
        
        const deptsView = document.getElementById("departments-view");
        if (deptsView) deptsView.classList.add("active");
        window.ensureSupabaseScope?.('departments');
        if (window.refreshClientDepartments) {
            window.refreshClientDepartments();
        }
    } else if (featureName === 'Cell Locator') {
        // Switch to cell locator tab
        document.querySelectorAll(".nav-item").forEach(item => item.classList.remove("active"));
        document.querySelectorAll(".app-view").forEach(view => view.classList.remove("active"));
        
        const detailsPanel = document.getElementById("account-basic-details-panel");
        if (detailsPanel) detailsPanel.classList.remove("active");
        
        const cellLocatorEl = document.getElementById("cell-locator-view");
        if (cellLocatorEl) cellLocatorEl.classList.add("active");
        window.ensureSupabaseScope?.('cells');
        if (window.refreshClientCells) {
            window.refreshClientCells();
        }
    } else {
        console.log(`[Navigation] Selected feature: ${featureName}`);
    }
}

function primeRadioAudioGesture(player, expectedTrackId = null) {
    if (!player) return;
    try {
        if (player.paused) {
            const attrSrc = player.getAttribute('src') || '';
            const staleTrack = Boolean(
                expectedTrackId &&
                player.currentPlayingTrackId &&
                player.currentPlayingTrackId.toString() !== expectedTrackId.toString()
            );
            if (!attrSrc || staleTrack) {
                player._primingSilentWav = true;
                player.loop = true;
                if (player._primingTimer) clearTimeout(player._primingTimer);
                player._primingTimer = setTimeout(() => { player._primingSilentWav = false; }, 12000);
                player.src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
            }
            const p = player.play();
            if (p && p.catch) p.catch(() => {});
        }
    } catch (e) {}
}

window.startRadioPlayback = function() {
    window._audioSelectionToken = (window._audioSelectionToken || 0) + 1;
    window._userPausedRadio = false;
    window._pendingAutoPlayRadio = true;

    const liveVideo = document.getElementById("live-video-player");
    if (liveVideo && !liveVideo.paused) liveVideo.pause();
    if (window.stopHymnAudio) window.stopHymnAudio();

    const player = document.getElementById("global-radio-player");
    if (player && player.playbackMode && player.playbackMode !== 'live' && player.playbackMode !== 'radio') {
        const isLiveNow = Boolean(window._liveAudioSettings?.audioUrl && window._liveAudioSettings?.audioUrl.trim().length > 0 && window._liveAudioSettings?.isLive === true);
        player.playbackMode = isLiveNow ? 'live' : 'radio';
        window.currentPlaybackMode = player.playbackMode;
    }
    primeRadioAudioGesture(player);

    switchTab(null, 'radio');
    window._pendingAutoPlayRadio = false;

    if (window.syncPlayerWithGlobalBroadcast) {
        window.syncPlayerWithGlobalBroadcast(true);
    }
};

window.preBufferActiveRadioTrack = function() {
    try {
        const radioOrPlaylistVisible = document.getElementById("radio-view")?.classList.contains("active") ||
            document.getElementById("playlist-view")?.classList.contains("active");
        if (!window.isAudioPlaying && !radioOrPlaylistVisible) {
            return;
        }
        const computed = window.calculateVirtualRadioPlayback ? window.calculateVirtualRadioPlayback() : null;
        if (computed && computed.track) {
            preWarmTrackAudio(computed.track);
        }
    } catch(e) {
        console.warn("[Radio Pre-buffer] Pre-cache notice:", e);
    }
};

window._defaultRadioTracks = [
    { id: 2, title: "THINGS ARE NOT THE SAME ANYMORE", speaker: "DLSO CHOIR", duration: 660, audio_url: "/audio/radio_track_2.mp3", created_at: "2026-06-14T11:51:12.705472+00:00" },
    { id: 3, title: "THATS ENOUGH", speaker: "DLCF CHOIR", duration: 368, audio_url: "/audio/radio_track_3.mp3", created_at: "2026-08-29T15:19:45.13627+00:00" },
    { id: 4, title: "GBA MBA DELE", speaker: "ADULT CHOIR", duration: 180, audio_url: "", created_at: "2026-09-28T15:05:47.273708+00:00" }
];

if (!window._currentRadioTracks || window._currentRadioTracks.length < 3) {
    try {
        const _cached = localStorage.getItem('dclm_radio_metadata_cache');
        if (_cached) {
            const _parsed = JSON.parse(_cached);
            const isStale = !Array.isArray(_parsed) ||
                _parsed.length < 3 ||
                _parsed.some(t => (t.id == 2 && t.duration !== 660) || (t.id == 3 && t.duration !== 368));
            if (isStale) {
                console.log("[Radio Sync] Purging stale localStorage radio metadata cache.");
                localStorage.removeItem('dclm_radio_metadata_cache');
            } else {
                window._currentRadioTracks = _parsed;
            }
        }
    } catch(e) {}
    if (!window._currentRadioTracks || window._currentRadioTracks.length < 3) {
        window._currentRadioTracks = window._defaultRadioTracks;
    }
}

window.calculateVirtualRadioPlayback = function() {
    let tracks = window._currentRadioTracks || [];
    if (tracks.length === 0) {
        tracks = window._defaultRadioTracks || [];
        window._currentRadioTracks = tracks;
    }

    // Sort tracks deterministically by created_at / id
    const sortedTracks = [...tracks].sort((a, b) => {
        const timeA = a.created_at ? new Date(a.created_at).getTime() : (a.createdAt ? (a.createdAt.seconds ? a.createdAt.seconds * 1000 : new Date(a.createdAt).getTime()) : (Number(a.id) || 0));
        const timeB = b.created_at ? new Date(b.created_at).getTime() : (b.createdAt ? (b.createdAt.seconds ? b.createdAt.seconds * 1000 : new Date(b.createdAt).getTime()) : (Number(b.id) || 0));
        return timeA - timeB;
    });

    // Stable fixed reference epoch (Friday, January 1, 2026 00:00:00 UTC)
    const epoch = 1767225600000;
    const now = window.getSyncedTime ? window.getSyncedTime() : Date.now();
    let elapsedMs = now - epoch;
    if (elapsedMs < 0) elapsedMs = now;

    const elapsedSec = elapsedMs / 1000;

    // Sum the durations
    let totalDurationSec = 0;
    const trackDurations = sortedTracks.map(t => {
        const dur = (t.duration && !isNaN(t.duration) && Number(t.duration) > 0) ? Number(t.duration) : 180;
        totalDurationSec += dur;
        return dur;
    });

    if (totalDurationSec <= 0) {
        totalDurationSec = 180 * sortedTracks.length;
    }

    // Calculate current cycle offset in seconds
    const cycleSec = elapsedSec % totalDurationSec;

    // Locate active track & next track inside the current cycle
    let runningSum = 0;
    for (let i = 0; i < sortedTracks.length; i++) {
        const track = sortedTracks[i];
        const dur = trackDurations[i];
        if (cycleSec >= runningSum && cycleSec < runningSum + dur) {
            const offset = cycleSec - runningSum;
            const calculatedStartedAt = now - Math.floor(offset * 1000);
            const nextTrack = sortedTracks[(i + 1) % sortedTracks.length];
            return {
                track: track,
                offset: offset,
                duration: dur,
                remainingSec: Math.max(0, dur - offset),
                startedAt: calculatedStartedAt,
                nextTrack: nextTrack
            };
        }
        runningSum += dur;
    }

    const first = sortedTracks[0];
    return {
        track: first,
        offset: 0,
        duration: trackDurations[0] || 180,
        remainingSec: trackDurations[0] || 180,
        startedAt: now,
        nextTrack: sortedTracks[sortedTracks.length > 1 ? 1 : 0]
    };
};

function ensurePreconnectHint(urlStr) {
    try {
        const u = new URL(urlStr, window.location.origin);
        if (u.origin === window.location.origin) return;
        const id = `preconnect-${u.hostname}`;
        if (!document.getElementById(id)) {
            const link = document.createElement('link');
            link.id = id;
            link.rel = 'preconnect';
            link.href = u.origin;
            link.crossOrigin = 'anonymous';
            document.head.appendChild(link);
        }
    } catch (e) {}
}

let _preWarmQueuePromise = null;
window.preWarmRadioCatalogSequential = function(priorityTrackId = null) {
    if (_preWarmQueuePromise) return _preWarmQueuePromise;
    _preWarmQueuePromise = (async () => {
        try {
            const tracks = [...(window._currentRadioTracks || [])];
            if (!tracks.length) return;
            // Prioritize HTTP/bundled URLs first and newest tracks ahead of heavy legacy DB rows so boot never chokes behind multi-MB WAVs
            tracks.sort((a, b) => {
                if (priorityTrackId) {
                    const aPri = a.id?.toString() === priorityTrackId.toString();
                    const bPri = b.id?.toString() === priorityTrackId.toString();
                    if (aPri !== bPri) return aPri ? -1 : 1;
                }
                const aHasUrl = Boolean(a.audio_url && !a.audio_url.startsWith('data:'));
                const bHasUrl = Boolean(b.audio_url && !b.audio_url.startsWith('data:'));
                if (aHasUrl !== bHasUrl) return aHasUrl ? -1 : 1;
                return (Number(b.id) || 0) - (Number(a.id) || 0);
            });
            for (const track of tracks) {
                const liveView = document.getElementById("live-view");
                if (liveView && liveView.classList.contains("active")) break;
                if (window._onDemandPlayInFlight) break;
                if (!track?.id) continue;
                if (_blobUrlCache.has(`track_${track.id}`)) continue;
                const cachedUrl = track.audio_url || track.audioUrl || '';
                // Only background-fetch uncached DB blobs if the user actually opened Radio or Playlist (never stall initial boot/network)
                const radioOrPlaylistVisible = document.getElementById("radio-view")?.classList.contains("active") ||
                    document.getElementById("playlist-view")?.classList.contains("active");
                if (!cachedUrl && !radioOrPlaylistVisible && !window.isAudioPlaying) continue;
                if (typeof preWarmTrackAudio === 'function') {
                    await preWarmTrackAudio(track);
                }
            }
        } catch (e) {
            console.warn('Background catalog pre-warm skipped:', e);
        } finally {
            _preWarmQueuePromise = null;
        }
    })();
    return _preWarmQueuePromise;
};

window.preloadRadioAudioInBackground = function() {
    const liveView = document.getElementById("live-view");
    if (liveView && liveView.classList.contains("active")) return;

    const player = document.getElementById("global-radio-player");
    if (!player) return;

    // Never interfere with active playback or on-demand Library / Playlist tracks
    const isOnDemand = window.currentPlaybackMode === 'library' || window.currentPlaybackMode === 'playlist' ||
        player.playbackMode === 'library' || player.playbackMode === 'playlist';
    if (isOnDemand || window.isAudioPlaying || !player.paused || window._onDemandPlayInFlight) {
        return;
    }
    setTimeout(() => {
        if (!window._onDemandPlayInFlight) window.preWarmRadioCatalogSequential?.();
    }, 1800);
    
    // Check if live stream is online
    const liveUrl = (window._liveAudioSettings?.audioUrl || "").trim();
    const isLive = Boolean(liveUrl && window._liveAudioSettings?.isLive === true);
    
    let targetUrl = '';
    let targetTitle = '';
    let targetSpeaker = '';
    let targetId = '';
    let targetOffset = 0;
    
    if (isLive) {
        targetUrl = liveUrl;
        targetTitle = window._liveAudioSettings?.title || "DCLM OSUN II LIVE BROADCAST";
        targetSpeaker = window._liveAudioSettings?.speaker || "Osun State HQ Pulpit";
        targetId = 'live';
    } else {
        const computed = window.calculateVirtualRadioPlayback ? window.calculateVirtualRadioPlayback() : null;
        if (computed && computed.track) {
            const cachedUrl = _blobUrlCache.get(`track_${computed.track.id}`);
            targetUrl = cachedUrl || computed.track.audio_url || computed.track.audioUrl || '';
            targetTitle = computed.track.title;
            targetSpeaker = computed.track.speaker;
            targetId = computed.track.id.toString();
            targetOffset = computed.offset || 0;
            // Only fetch full offline MP3 blobs once Radio/Playlist is active or playing to avoid choking boot bandwidth/CPU
            const radioOrPlaylistVisible = document.getElementById("radio-view")?.classList.contains("active") ||
                document.getElementById("playlist-view")?.classList.contains("active");
            if (window.isAudioPlaying || radioOrPlaylistVisible) {
                preWarmTrackAudio(computed.track);
            }
        }
    }
    
    // Update all labels immediately
    if (targetTitle) {
        const rTitle = document.getElementById("radio-player-title");
        const rSpeaker = document.getElementById("radio-player-speaker");
        const cTitle = document.getElementById("current-track-title");
        const cSpeaker = document.getElementById("current-track-speaker");
        const pTitle = document.getElementById("playlist-track-title");
        const pSpeaker = document.getElementById("playlist-track-speaker");
        const upperTitle = targetTitle.toUpperCase();
        if (rTitle && rTitle.textContent !== upperTitle) rTitle.textContent = upperTitle;
        if (rSpeaker && rSpeaker.textContent !== targetSpeaker) rSpeaker.textContent = targetSpeaker;
        if (cTitle && cTitle.textContent !== upperTitle) cTitle.textContent = upperTitle;
        if (cSpeaker && cSpeaker.textContent !== targetSpeaker) cSpeaker.textContent = targetSpeaker;
        if (pTitle && pTitle.textContent !== upperTitle) pTitle.textContent = upperTitle;
        if (pSpeaker && pSpeaker.textContent !== targetSpeaker) pSpeaker.textContent = targetSpeaker;
    }

    // For live stream: pre-warm DNS/TLS connection without opening stale idle audio bytes
    if (isLive) {
        ensurePreconnectHint(liveUrl);
        player.currentPlayingTrackId = 'live';
        window.currentPlayingTrackId = 'live';
        return;
    }
    
    // Preload metadata lazily when paused instead of eagerly buffering full tracks on launch
    if (targetUrl && !targetUrl.startsWith('data:')) {
        const trackChanged = player.currentPlayingTrackId !== targetId;
        if (!player.src || player.src === '' || player.src.endsWith('#') || trackChanged) {
            player.originalSrc = targetUrl;
            player.src = targetUrl;
            player.preload = "metadata";
            player.currentPlayingTrackId = targetId;
            window.currentPlayingTrackId = targetId;
            player.pendingSeekTime = targetOffset > 0 ? targetOffset : undefined;
            player.load();
        } else if (targetOffset > 0) {
            player.pendingSeekTime = targetOffset;
        }
    }
};

// Defer non-critical background audio metadata setup until after initial Home paint settles
if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => setTimeout(window.preloadRadioAudioInBackground, 1200));
} else {
    setTimeout(window.preloadRadioAudioInBackground, 1200);
}

window.syncPlayerWithGlobalBroadcast = function(forcePlay = false) {
    const player = document.getElementById("global-radio-player");
    if (!player) return;

    // Never allow passive UI/playlist syncs (forcePlay=false) to clobber active or loading Playlist/Library tracks
    const isOnDemandActive = window.currentPlaybackMode === 'library' || window.currentPlaybackMode === 'playlist' ||
        player.playbackMode === 'library' || player.playbackMode === 'playlist' || Boolean(window._onDemandPlayInFlight);
    if (!forcePlay && isOnDemandActive) {
        return;
    }

    // Strict live lock: whenever Admin has started live broadcast (isLive === true), NEVER switch back to
    // 24/7 scheduled audio until the Admin explicitly ends the stream.
    let liveUrl = (window._liveAudioSettings?.audioUrl || "").trim();
    let isLiveAudioOnline = Boolean(liveUrl && window._liveAudioSettings?.isLive === true);
    
    let state = null;
    
    if (isLiveAudioOnline) {
        state = {
            trackId: 'live',
            title: window._liveAudioSettings?.title || "DCLM OSUN II LIVE BROADCAST",
            speaker: window._liveAudioSettings?.speaker || "Osun State HQ Pulpit",
            audioUrl: liveUrl,
            duration: 0
        };
    } else {
        // 24/7 Virtual Radio Mode (Synchronized across all listeners)
        const computed = window.calculateVirtualRadioPlayback ? window.calculateVirtualRadioPlayback() : null;
        if (computed && computed.track) {
            state = {
                trackId: computed.track.id.toString(),
                startedAt: computed.startedAt,
                offset: computed.offset,
                title: computed.track.title,
                speaker: computed.track.speaker,
                audioUrl: computed.track.audio_url || computed.track.audioUrl,
                duration: computed.track.duration
            };
        } else {
            const defaultTrack = (window._defaultRadioTracks && window._defaultRadioTracks[0]) || {
                id: '2',
                title: "THINGS ARE NOT THE SAME ANYMORE",
                speaker: "DLSO CHOIR",
                audio_url: "/audio/radio_track_2.mp3",
                duration: 660,
                created_at: "2026-06-14T11:51:12.705472+00:00"
            };
            state = {
                trackId: defaultTrack.id.toString(),
                startedAt: Date.now(),
                offset: 0,
                title: defaultTrack.title,
                speaker: defaultTrack.speaker,
                audioUrl: defaultTrack.audio_url,
                duration: defaultTrack.duration
            };
        }
    }

    const isSyncLive = state.trackId === 'live';
    const startedAt = state.startedAt ? window.parseStartedAt(state.startedAt) : Date.now();
    const elapsedSeconds = !isSyncLive ? (state.offset !== undefined ? state.offset : Math.max(0, (window.getSyncedTime() - startedAt) / 1000)) : 0;

    // Set lockstep playback modes
    if (isSyncLive) {
        player.playbackMode = 'live';
        window.currentPlaybackMode = 'live';
    } else {
        player.playbackMode = 'radio';
        window.currentPlaybackMode = 'radio';
    }
    
    window._currentRadioPlaybackState = state;

    player.currentPlayingTrackId = state.trackId;
    window.currentPlayingTrackId = state.trackId;
    currentPlayingTrackId = state.trackId;

    // Update UI titles & labels everywhere
    const formattedTitle = (state.title || "DCLM OSUN II RADIO").toUpperCase();
    const formattedSpeaker = state.speaker || "Deeper Life Bible Church";

    const radioTitle = document.getElementById("radio-player-title");
    const radioSpeaker = document.getElementById("radio-player-speaker");
    if (radioTitle) radioTitle.textContent = formattedTitle;
    if (radioSpeaker) radioSpeaker.textContent = formattedSpeaker;

    const playlistTitle = document.getElementById("playlist-track-title");
    const playlistSpeaker = document.getElementById("playlist-track-speaker");
    if (playlistTitle) playlistTitle.textContent = formattedTitle;
    if (playlistSpeaker) playlistSpeaker.textContent = formattedSpeaker;

    const currentTitle = document.getElementById("current-track-title");
    const currentSpeaker = document.getElementById("current-track-speaker");
    if (currentTitle) currentTitle.textContent = formattedTitle;
    if (currentSpeaker) currentSpeaker.textContent = formattedSpeaker;
    updateRadioFlyerBanner();

    const shouldPlay = isAudioPlaying || forcePlay;
    
    if (shouldPlay) {
        window._userPausedRadio = false;
        const liveVideoEl = document.getElementById("live-video-player");
        if (liveVideoEl && !liveVideoEl.paused) liveVideoEl.pause();
        if (window.stopHymnAudio) window.stopHymnAudio();

        const audioBar = document.getElementById("global-audio-bar");
        if (audioBar) audioBar.classList.add("visible");
        
        if (isSyncLive) {
            delete player.pendingSeekTime;
            playAudioStream(state.audioUrl, state.title, state.speaker, 'live', 'live');
            return;
        }

        const syncToken = (window._audioSelectionToken = (window._audioSelectionToken || 0) + 1);
        const startOrResumeRadioSource = (resolvedUrl, origUrl) => {
            if (syncToken !== window._audioSelectionToken || window.currentPlaybackMode !== 'radio') return;
            player.loop = false;
            player._primingSilentWav = false;
            const targetSeek = Math.max(0, elapsedSeconds);
            const hardSync = Boolean(window._forceRadioHardSync);
            delete window._forceRadioHardSync;
            stopLiveAudioEngine();

            const isSameSrc = player.src && (
                player.src === resolvedUrl ||
                player.src.endsWith(resolvedUrl) ||
                (origUrl && player.originalSrc === origUrl) ||
                (origUrl && window.isSameAudioSource && window.isSameAudioSource(player.src, origUrl))
            );

            if (isSameSrc && !hardSync) {
                const currentDiff = Math.abs((player.currentTime || 0) - targetSeek);
                if (currentDiff > 25.0 && (player.readyState >= 1 || (player.duration && isFinite(player.duration)))) {
                    try { player.currentTime = targetSeek; } catch(e) {}
                }
                const p = player.play();
                if (p !== undefined) {
                    p.then(() => {
                        isAudioPlaying = true;
                        window.isAudioPlaying = true;
                        _consecutiveAudioErrors = 0;
                        if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
                        if (window.joinRadioPresence) window.joinRadioPresence();
                        updateMediaSession(state.title, state.speaker);
                    }).catch(err => {
                        console.warn("[Radio Sync] play rejected:", err);
                    });
                }
                isAudioPlaying = true;
                window.isAudioPlaying = true;
                if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
                return;
            }

            player.originalSrc = origUrl || resolvedUrl;
            if (!isSameSrc) {
                player.src = resolvedUrl;
            }
            player.playbackRate = 1.0;

            if (targetSeek > 0) {
                player.pendingSeekTime = targetSeek;
                if (player.readyState >= 1) {
                    try { player.currentTime = targetSeek; } catch(e) {}
                } else {
                    player.addEventListener('loadedmetadata', () => {
                        try { player.currentTime = targetSeek; } catch(e) {}
                    }, { once: true });
                }
            }

            const p = player.play();
            if (p !== undefined) {
                p.then(() => {
                    isAudioPlaying = true;
                    window.isAudioPlaying = true;
                    _consecutiveAudioErrors = 0;
                    if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
                    if (window.joinRadioPresence) window.joinRadioPresence();
                    updateMediaSession(state.title, state.speaker);
                }).catch(err => {
                    console.warn("[Radio Sync] play waiting for interaction or buffer:", err);
                });
            }
            isAudioPlaying = true;
            window.isAudioPlaying = true;
            if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
        };

        const cachedBlobUrl = _blobUrlCache.get(`track_${state.trackId}`);
        const rawUrl = state.audioUrl || '';

        // Synchronous start whenever cached in memory OR direct non-data URL (preserves mobile gesture token)
        if (cachedBlobUrl) {
            startOrResumeRadioSource(cachedBlobUrl, rawUrl || cachedBlobUrl);
        } else if (rawUrl && !rawUrl.startsWith('data:')) {
            startOrResumeRadioSource(rawUrl, rawUrl);
            const currObj = (window._currentRadioTracks || []).find(t => t.id?.toString() === state.trackId);
            if (currObj) preWarmTrackAudio(currObj);
        } else {
            // Uncached uploaded track: prime audio synchronously on gesture before awaiting full fetch (up to 25s)
            if (window.isAudioPlaying || !window._userPausedRadio) {
                primeRadioAudioGesture(player, state.trackId);
            }
            Promise.race([
                window.resolveTrackAudioUrl(state.trackId, rawUrl),
                new Promise((resolve) => setTimeout(() => resolve(""), 25000))
            ]).then(resolved => {
                if (syncToken !== window._audioSelectionToken) return;
                if (window.currentPlayingTrackId === state.trackId && window.currentPlaybackMode === 'radio') {
                    if (resolved) {
                        const matched = (window._currentRadioTracks || []).find(t => t.id?.toString() === state.trackId);
                        if (matched && !resolved.startsWith('data:') && !resolved.startsWith('blob:')) {
                            matched.audio_url = resolved;
                        }
                        startOrResumeRadioSource(resolved, rawUrl || resolved);
                    } else {
                        const fallbackTrack = (window._currentRadioTracks || []).find(t => t.id?.toString() === '2');
                        const fallbackUrl = (fallbackTrack?.audio_url && !fallbackTrack.audio_url.startsWith('data:'))
                            ? fallbackTrack.audio_url
                            : "/audio/radio_track_2.mp3";
                        window.currentPlayingTrackId = '2';
                        startOrResumeRadioSource(fallbackUrl, fallbackUrl);
                    }
                }
            });
        }
    } else {
        // UI sync without autoplay
        if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
    }
};

// Lockstep 24/7 Virtual Radio Watchdog: ensures ALL devices stay in sync smoothly without audio dropouts
if (window._radioLockstepWatchdogInterval) {
    clearInterval(window._radioLockstepWatchdogInterval);
}
window._radioLockstepWatchdogInterval = setInterval(() => {
    const player = document.getElementById("global-radio-player");
    if (!player) return;

    // Skip idle checks while backgrounded and not playing audio
    if (document.hidden && !window.isAudioPlaying && player.paused) {
        return;
    }

    // If user is playing an on-demand Library or Playlist track, do NOT interrupt or force radio lockstep!
    if (window.currentPlaybackMode === 'library' || player.playbackMode === 'library' || window.currentPlaybackMode === 'playlist' || player.playbackMode === 'playlist') {
        return;
    }

    // If live stream is active, do not sync virtual radio
    const isLiveOnline = Boolean(window._liveAudioSettings?.audioUrl && window._liveAudioSettings?.audioUrl.trim().length > 0 && window._liveAudioSettings?.isLive === true);
    if (isLiveOnline) {
        const isRadioMode = player.playbackMode === 'radio' || window.currentPlaybackMode === 'radio' || !player.playbackMode;
        if ((window.isAudioPlaying || !player.paused) && player.currentPlayingTrackId !== 'live' && isRadioMode) {
            console.log("[Radio Watchdog] Live stream is online. Transitioning active listener to live sanctuary feed...");
            window.syncPlayerWithGlobalBroadcast(true);
        }
        return;
    }
    if (!isLiveOnline && (player.currentPlayingTrackId === 'live' || window.currentPlayingTrackId === 'live')) {
        console.log("[Radio Watchdog] Live stream has concluded. Transitioning to scheduled 24/7 radio...");
        stopLiveAudioEngine();
        window.currentPlayingTrackId = null;
        player.currentPlayingTrackId = null;
        window.syncPlayerWithGlobalBroadcast(window.isAudioPlaying || !player.paused);
        return;
    }

    // Only apply 24/7 radio lockstep if in radio mode!
    if (player.playbackMode && player.playbackMode !== 'radio') {
        return;
    }

    const computed = window.calculateVirtualRadioPlayback ? window.calculateVirtualRadioPlayback() : null;
    if (!computed || !computed.track) return;

    const expectedTrackId = computed.track.id.toString();

    // 1. If currently playing: pre-warm upcoming song ~18s ahead for 0ms gapless transition & smooth drift lock
    if (window.isAudioPlaying && !player.paused) {
        if (computed.remainingSec <= 18 && computed.nextTrack && computed.nextTrack.id?.toString() !== expectedTrackId) {
            preWarmTrackAudio(computed.nextTrack);
        }

        if (player.currentPlayingTrackId && player.currentPlayingTrackId !== expectedTrackId) {
            console.log(`[Radio Lockstep] Engine transitioned to track ${expectedTrackId}. Switching smoothly in lockstep...`);
            window.syncPlayerWithGlobalBroadcast(true);
            return;
        }

        // NEVER tamper with playback while seeking or buffering
        if (player.seeking || player.readyState < 3) {
            return;
        }

        // Check drift within the current track
        const currentSec = player.currentTime || 0;
        const targetSec = computed.offset;
        const diff = targetSec - currentSec;
        const absDiff = Math.abs(diff);

        // Smooth subtle drift alignment WITHOUT ANY BUFFER-KILLING SEEKS
        if (absDiff <= 2.0) {
            if (player.playbackRate !== 1.0) player.playbackRate = 1.0;
        } else if (absDiff <= 15.0) {
            player.playbackRate = diff > 0 ? 1.03 : 0.98;
        } else {
            if (player.playbackRate !== 1.0) player.playbackRate = 1.0;
        }
    } else {
        // 2. Not playing: keep track ID updated cleanly without polling full audio downloads
        if (player.currentPlayingTrackId !== expectedTrackId) {
            const radioOrPlaylistVisible = document.getElementById("radio-view")?.classList.contains("active") ||
                document.getElementById("playlist-view")?.classList.contains("active");
            if (radioOrPlaylistVisible && window.preloadRadioAudioInBackground) {
                window.preloadRadioAudioInBackground();
            }
        }
    }
}, 3000);

let _consecutiveAudioErrors = 0;
let _lastAudioErrorTime = 0;

// Wire up global audio elements listeners when page load finished
document.addEventListener("DOMContentLoaded", () => {
    const globalPlayer = document.getElementById("global-radio-player");
    if (globalPlayer) {
        let _lastRenderedTimeStr = "";
        let _lastSeekPctStr = "";
        // Time updating listener
        globalPlayer.addEventListener("timeupdate", () => {
            const isLive = currentPlayingTrackId === 'live' || window.currentPlayingTrackId === 'live' || globalPlayer.currentPlayingTrackId === 'live';
            if (isLive) {
                if (_lastRenderedTimeStr !== "LIVE") {
                    _lastRenderedTimeStr = "LIVE";
                    const playlistCur = document.getElementById("playlist-audio-time-current");
                    if (playlistCur) playlistCur.textContent = "LIVE";
                    const radioCur = document.getElementById("radio-audio-time-current");
                    if (radioCur) radioCur.textContent = "LIVE";
                }
                if (_lastSeekPctStr !== "100%") {
                    _lastSeekPctStr = "100%";
                    const playlistSeek = document.getElementById("playlist-audio-seeker-bar");
                    const radioSeek = document.getElementById("radio-audio-seeker-bar");
                    if (playlistSeek) playlistSeek.style.width = "100%";
                    if (radioSeek) radioSeek.style.width = "100%";
                }
                return;
            }

            const formatTime = formatTimeStr(globalPlayer.currentTime);
            if (_lastRenderedTimeStr !== formatTime) {
                _lastRenderedTimeStr = formatTime;
                const playlistCur = document.getElementById("playlist-audio-time-current");
                if (playlistCur) playlistCur.textContent = formatTime;
                const radioCur = document.getElementById("radio-audio-time-current");
                if (radioCur) radioCur.textContent = formatTime;
            }

            if (globalPlayer.duration && !isNaN(globalPlayer.duration) && isFinite(globalPlayer.duration)) {
                const pctNum = Math.round(((globalPlayer.currentTime / globalPlayer.duration) * 100) * 10) / 10;
                const pctStr = `${pctNum}%`;
                if (_lastSeekPctStr !== pctStr) {
                    _lastSeekPctStr = pctStr;
                    const playlistSeek = document.getElementById("playlist-audio-seeker-bar");
                    const radioSeek = document.getElementById("radio-audio-seeker-bar");
                    if (playlistSeek) playlistSeek.style.width = pctStr;
                    if (radioSeek) radioSeek.style.width = pctStr;
                }
            }
        });

        const isSilentPrimerAudio = (el) => {
            if (!el) return false;
            const s = el.getAttribute('src') || el.src || '';
            const isSilentSrc = s.startsWith('data:audio/wav;base64,UklGRigAAABXQVZF');
            if (isSilentSrc || (el._primingSilentWav && !s)) return true;
            el._primingSilentWav = false;
            return false;
        };

        // Loaded metadata listener (updates total duration label & processes deferred seeks)
        globalPlayer.addEventListener("loadedmetadata", () => {
            if (isSilentPrimerAudio(globalPlayer)) return;
            const isLive = currentPlayingTrackId === 'live' || window.currentPlayingTrackId === 'live' || globalPlayer.currentPlayingTrackId === 'live';
            if (isLive) {
                const playlistTotal = document.getElementById("playlist-audio-time-total");
                if (playlistTotal) playlistTotal.textContent = "ON AIR";
                
                const radioTotal = document.getElementById("radio-audio-time-total");
                if (radioTotal) radioTotal.textContent = "ON AIR";
                delete globalPlayer.pendingSeekTime;
                return;
            }

            const formatDuration = formatTimeStr(globalPlayer.duration);
            
            const playlistTotal = document.getElementById("playlist-audio-time-total");
            if (playlistTotal) playlistTotal.textContent = formatDuration;
            
            const radioTotal = document.getElementById("radio-audio-time-total");
            if (radioTotal) radioTotal.textContent = formatDuration;
            
            // Dynamically write missing or incorrect track durations back to Firestore to perfect the loop math
            const duration = globalPlayer.duration;
            if (duration && !isNaN(duration) && isFinite(duration) && duration >= 1) {
                const trackId = globalPlayer.currentPlayingTrackId;
                if (trackId && trackId !== 'live' && trackId !== 'fallback') {
                    const tracks = window._currentRadioTracks || [];
                    const localTrack = tracks.find(t => t.id === trackId);
                    if (localTrack && (!localTrack.duration || Math.abs(localTrack.duration - duration) > 1.5)) {
                        console.log(`[Radio Sync] Auto-updating duration for track ${trackId} in Firestore: ${duration}s`);
                        if (window.updateRadioTrackDuration) {
                            window.updateRadioTrackDuration(trackId, duration);
                        }
                    }
                }
            }

            // Try to process deferred seek (only for virtual radio tracks, never live)
            if (globalPlayer.pendingSeekTime !== undefined && !isLive) {
                const maxDuration = globalPlayer.duration || 999999;
                if (globalPlayer.pendingSeekTime < maxDuration) {
                    globalPlayer.currentTime = globalPlayer.pendingSeekTime;
                    console.log("[Radio Sync] Deferred seek executed on loadedmetadata:", globalPlayer.pendingSeekTime);
                }
            }
        });

        // Canplay listener (HAVE_CURRENT_DATA - ensures seek is respected in all desktop/mobile browsers)
        globalPlayer.addEventListener("canplay", () => {
            if (isSilentPrimerAudio(globalPlayer)) return;
            const isLive = currentPlayingTrackId === 'live' || window.currentPlayingTrackId === 'live' || globalPlayer.currentPlayingTrackId === 'live';
            if (isLive) {
                delete globalPlayer.pendingSeekTime;
                return;
            }
            if (globalPlayer.pendingSeekTime !== undefined) {
                const maxDuration = globalPlayer.duration || 999999;
                if (globalPlayer.pendingSeekTime < maxDuration) {
                    globalPlayer.currentTime = globalPlayer.pendingSeekTime;
                    console.log("[Radio Sync] Deferred seek executed on canplay:", globalPlayer.pendingSeekTime);
                }
                delete globalPlayer.pendingSeekTime;
            }
        });

        // Audio track ended listener
        globalPlayer.addEventListener("ended", () => {
            handleAudioEnded();
        });

        // Audio track error listener (automatically handles stream blocks or skips broken files)
        globalPlayer.addEventListener("error", (e) => {
            // For live streams: show diagnostics and trigger auto-reconnect if broadcast is live
            if (currentPlayingTrackId === 'live' || window.currentPlayingTrackId === 'live' || globalPlayer.currentPlayingTrackId === 'live' || globalPlayer.playbackMode === 'live') {
                console.warn("[Radio] Live stream error/drop:", globalPlayer.src);
                const isLiveOnline = Boolean(window._liveAudioSettings?.audioUrl && window._liveAudioSettings?.audioUrl.trim().length > 0 && window._liveAudioSettings?.isLive === true);
                if (isLiveOnline && window.isAudioPlaying) {
                    console.log("[Radio] Live stream error encountered. Auto-reconnecting in 2s...");
                    if (window._liveReconnectTimeout) clearTimeout(window._liveReconnectTimeout);
                    window._liveReconnectTimeout = setTimeout(() => {
                        if (window.isAudioPlaying && window._liveAudioSettings?.isLive === true) {
                            window._forceLiveReconnect = true;
                            window.syncPlayerWithGlobalBroadcast(true);
                        }
                    }, 2000);
                }
                return;
            }
            
            // For virtual radio playlist tracks:
            const now = Date.now();
            if (now - _lastAudioErrorTime < 4000) {
                _consecutiveAudioErrors++;
            } else {
                _consecutiveAudioErrors = 1;
            }
            _lastAudioErrorTime = now;

            if (_consecutiveAudioErrors >= 3) {
                console.error("[Radio] Too many consecutive audio errors. Halting playback loop to prevent UI glitching.");
                _consecutiveAudioErrors = 0;
                isAudioPlaying = false;
                globalPlayer.pause();
                if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
                return;
            }

            console.warn("[Radio] Audio track error encountered. Skipping to next track in 2s...", e);
            setTimeout(() => {
                handleAudioEnded();
            }, 2000);
        });

        // Native play event listener (synchronizes all UI play states)
        globalPlayer.addEventListener("play", () => {
            if (isSilentPrimerAudio(globalPlayer)) return;
            isAudioPlaying = true;
            window.isAudioPlaying = true;

            // Stop hymn or live video immediately whenever global audio plays
            if (window.stopHymnAudio) window.stopHymnAudio();
            const liveVideo = document.getElementById("live-video-player");
            if (liveVideo && !liveVideo.paused) liveVideo.pause();
            
            // Ensure bottom audio bar is visible when playing
            const audioBar = document.getElementById("global-audio-bar");
            if (audioBar) audioBar.classList.add("visible");
            document.body.classList.add("has-audio-bar");
            
            // Sync bottom bar play icon
            const playBtnIcon = document.getElementById("global-play-btn");
            if (playBtnIcon) playBtnIcon.className = "fa-solid fa-pause play-btn";
            
            // Sync big radio play icon
            const radioPlayBtn = document.getElementById("radio-play-btn");
            if (radioPlayBtn) radioPlayBtn.innerHTML = '<i class="fa-solid fa-pause"></i>';
            
            // Sync playlist tab play icon
            const detailPlayBtn = document.getElementById("playlist-play-btn");
            if (detailPlayBtn) detailPlayBtn.innerHTML = '<i class="fa-solid fa-pause"></i>';
            
            // Sync music waves bouncing animation
            const wave = document.getElementById("radio-music-wave");
            if (wave) wave.classList.add("playing");

            if (window.updateActivePlaylistTrackHighlight) {
                window.updateActivePlaylistTrackHighlight();
            }

            // Sync presence count - joining active stream listener
            if (window.joinRadioPresence) window.joinRadioPresence();

            window.requestAppNotificationPermissionIfNeeded?.();
            window.syncNativeRadioNotification?.({ activeSession: true, isPlaying: true });
        });

        // Native pause event listener (synchronizes all UI pause states)
        globalPlayer.addEventListener("pause", () => {
            if (isSilentPrimerAudio(globalPlayer)) return;
            // Only toggle pause state and reset buttons if the pause was manual (track has NOT naturally ended)
            if (!globalPlayer.ended) {
                isAudioPlaying = false;
                window.isAudioPlaying = false;
                
                // Sync bottom bar play icon
                const playBtnIcon = document.getElementById("global-play-btn");
                if (playBtnIcon) playBtnIcon.className = "fa-solid fa-play play-btn";
                
                // Sync big radio play icon
                const radioPlayBtn = document.getElementById("radio-play-btn");
                if (radioPlayBtn) radioPlayBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
                
                // Sync playlist tab play icon
                const detailPlayBtn = document.getElementById("playlist-play-btn");
                if (detailPlayBtn) detailPlayBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
                
                // Sync music waves bouncing animation
                const wave = document.getElementById("radio-music-wave");
                if (wave) wave.classList.remove("playing");
    
                if (window.updateActivePlaylistTrackHighlight) {
                    window.updateActivePlaylistTrackHighlight();
                }
    
                // Sync presence count - leaving listener count (paused)
                if (window.leaveRadioPresence) window.leaveRadioPresence();

                if (!window._closingAudioBar && !window.isHymnAudioPlaying) {
                    const barVisible = Boolean(document.getElementById("global-audio-bar")?.classList.contains("visible"));
                    window.syncNativeRadioNotification?.({ activeSession: barVisible, isPlaying: false });
                }
            }
        });

        // Buffering and low-bandwidth network handlers:
        // When device is on low bandwidth, browser pauses to fill audio buffer.
        let _liveStallWatchdogTimer = null;
        const triggerLiveStallRecoveryIfNeeded = () => {
            const isLive = currentPlayingTrackId === 'live' || window.currentPlayingTrackId === 'live' || globalPlayer.playbackMode === 'live';
            // In WS+MSE mode, the WebSocket engine reconnects seamlessly without resetting <audio>;
            // only force hard reconnect if MSE buffer failed or HTTP mode stalled > 12s.
            if (isLive && window.isAudioPlaying) {
                if (_liveStallWatchdogTimer) clearTimeout(_liveStallWatchdogTimer);
                _liveStallWatchdogTimer = setTimeout(() => {
                    const stillLive = currentPlayingTrackId === 'live' || window.currentPlayingTrackId === 'live' || globalPlayer.playbackMode === 'live';
                    const usingSelfRecoveringEngine = window._liveAudioEngine?.active &&
                        (window._liveAudioEngine?.mode === 'ws-mse' || (window._liveAudioEngine?.mode === 'hls' && _radioHlsInstance));
                    if (window.isAudioPlaying && stillLive && globalPlayer.readyState < 3 && !usingSelfRecoveringEngine) {
                        console.warn("[Audio Engine] HTTP/native live audio stalled for >12s due to network starvation. Soft-reconnecting to stream edge...");
                        window._forceLiveReconnect = true;
                        window.syncPlayerWithGlobalBroadcast(true);
                    }
                }, 12000);
            }
        };

        const clearLiveStallWatchdog = () => {
            if (_liveStallWatchdogTimer) {
                clearTimeout(_liveStallWatchdogTimer);
                _liveStallWatchdogTimer = null;
            }
            if (window._liveFailoverCheckTimer) {
                clearTimeout(window._liveFailoverCheckTimer);
                window._liveFailoverCheckTimer = null;
            }
        };

        globalPlayer.addEventListener("waiting", () => {
            console.log("[Audio Engine] Buffering incoming audio stream frames...");
            if (window._liveAudioEngine?.active) {
                window._liveAudioEngine.stutterBoostMs = Math.min(1200, (window._liveAudioEngine.stutterBoostMs || 0) + 450);
            }
            triggerLiveStallRecoveryIfNeeded();
        });

        globalPlayer.addEventListener("stalled", () => {
            console.warn("[Audio Engine] Stream stalled (low network throughput). Waiting for buffer fill...");
            if (window._liveAudioEngine?.active) {
                window._liveAudioEngine.stutterBoostMs = Math.min(1200, (window._liveAudioEngine.stutterBoostMs || 0) + 450);
            }
            triggerLiveStallRecoveryIfNeeded();
        });

        globalPlayer.addEventListener("canplay", () => {
            clearLiveStallWatchdog();
        });

        globalPlayer.addEventListener("playing", () => {
            clearLiveStallWatchdog();
            isAudioPlaying = true;
            window.isAudioPlaying = true;
            if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
        });

        window.addEventListener("online", () => {
            const isLiveOn = Boolean(window._liveAudioSettings?.audioUrl?.trim() && window._liveAudioSettings?.isLive === true);
            if (isLiveOn && !window._userPausedRadio && (window.isAudioPlaying || window.currentPlaybackMode === 'live')) {
                console.log("[Audio Engine] Network connectivity restored — reconnecting to LIVE broadcast...");
                window._forceLiveReconnect = true;
                window.syncPlayerWithGlobalBroadcast?.(true);
            }
        });
    }

    // Native unload / tab close presence clean-up
    window.addEventListener("beforeunload", (e) => {
        if (window.leaveRadioPresence) {
            window.leaveRadioPresence();
        }

        // Warn active streaming admin before they close the tab
        const settings = window._currentCarouselSettings;
        const myUid = window.currentUserState?.uid;
        if (settings && myUid) {
            const isStreamingAudio = settings.audioStreamActive && settings.audioBroadcasterUid === myUid;
            const isStreamingVideo = settings.streamUrl && settings.streamUrl.trim().length > 0 && settings.videoBroadcasterUid === myUid;
            if (isStreamingAudio || isStreamingVideo) {
                const warningMsg = "You have an active live broadcast running! Please click 'End Stream' in the Admin Console before leaving to cleanly take the broadcast offline for all viewers.";
                e.preventDefault();
                e.returnValue = warningMsg;
                return warningMsg;
            }
        }
    });

    // App visibility tracking — only leave presence if not playing background audio
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") {
            // Only leave presence if audio is NOT playing (otherwise keep counted as background listener)
            if (!isAudioPlaying && window.leaveRadioPresence) {
                window.leaveRadioPresence();
            }
        } else {
            // App came back to foreground and audio is playing — make sure presence is active
            if (isAudioPlaying && window.joinRadioPresence) {
                window.joinRadioPresence();
            }
        }
    });

    // Real-time Presence Heartbeat: keep the listener record active in Firestore as long as audio is playing
    setInterval(() => {
        if (isAudioPlaying && window.joinRadioPresence) {
            console.log("[Radio Presence] Heartbeat update...");
            window.joinRadioPresence();
        }
    }, 2 * 60 * 1000); // Heartbeat every 2 minutes (sweeper cleans after 5 minutes of inactivity)
});

// Circular play/pause button state sync
window.syncRadioPlayButtonState = function() {
    const player = document.getElementById("global-radio-player");
    const detailPlayBtn = document.getElementById("radio-play-btn");
    const globalPlayBtn = document.getElementById("global-play-btn");
    const playlistPlayBtn = document.getElementById("playlist-play-btn");
    const wave = document.getElementById("radio-music-wave");
    
    if (!player) return;

    const isPaused = player.paused || !isAudioPlaying;

    if (detailPlayBtn && detailPlayBtn.getAttribute("data-loading") === "true") {
        if (!isPaused && player.readyState < 3 && !player.ended && window.isAudioPlaying) {
            return;
        }
        detailPlayBtn.removeAttribute("data-loading");
    }
    
    if (detailPlayBtn) {
        detailPlayBtn.innerHTML = isPaused ? '<i class="fa-solid fa-play" style="margin-left: 3px;"></i>' : '<i class="fa-solid fa-pause"></i>';
        detailPlayBtn.removeAttribute("data-loading");
    }
    if (globalPlayBtn) {
        globalPlayBtn.className = isPaused ? 'fa-solid fa-play play-btn' : 'fa-solid fa-pause play-btn';
        globalPlayBtn.style.color = "";
    }
    if (playlistPlayBtn) {
        playlistPlayBtn.innerHTML = isPaused ? '<i class="fa-solid fa-play"></i>' : '<i class="fa-solid fa-pause"></i>';
    }

    if (wave) {
        if (isPaused) {
            wave.classList.remove("playing");
        } else {
            wave.classList.add("playing");
        }
    }
};

// Shared on-demand playback helper for both Library and Playlist views
async function playOnDemandTrack(trackId, title, speaker, mode, urlHint = '') {
    if (!trackId) return;
    const myToken = (window._audioSelectionToken = (window._audioSelectionToken || 0) + 1);
    window._onDemandPlayInFlight = true;
    const player = document.getElementById("global-radio-player");
    if (player) player.playbackMode = mode;
    window.currentPlaybackMode = mode;
    window.currentPlayingTrackId = trackId;
    currentPlayingTrackId = trackId;
    stopLiveAudioEngine();
    if (window.stopHymnAudio) window.stopHymnAudio();

    const audioBar = document.getElementById("global-audio-bar");
    if (audioBar) audioBar.classList.add("visible");

    const radioTitle = document.getElementById("radio-player-title");
    const radioSpeaker = document.getElementById("radio-player-speaker");
    if (radioTitle) radioTitle.textContent = (title || "").toUpperCase();
    if (radioSpeaker) radioSpeaker.textContent = speaker || "";

    const playlistTitle = document.getElementById("playlist-track-title");
    const playlistSpeaker = document.getElementById("playlist-track-speaker");
    if (playlistTitle) playlistTitle.textContent = (title || "").toUpperCase();
    if (playlistSpeaker) playlistSpeaker.textContent = speaker || "";

    const currentTitle = document.getElementById("current-track-title");
    const currentSpeaker = document.getElementById("current-track-speaker");
    if (currentTitle) currentTitle.textContent = (title || "").toUpperCase();
    if (currentSpeaker) currentSpeaker.textContent = speaker || "";

    const playBtnIcon = document.getElementById("global-play-btn");
    if (playBtnIcon) playBtnIcon.className = "fa-solid fa-spinner fa-spin play-btn";
    const radioPlayBtn = document.getElementById("radio-play-btn");
    if (radioPlayBtn) radioPlayBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin" style="font-size:20px;"></i>';

    try {
        const trackObj = (window._currentRadioTracks || []).find(t => t.id && t.id.toString() === trackId.toString());
        const hintUrl = urlHint || trackObj?.audio_url || trackObj?.audioUrl || '';
        const cachedUrl = _blobUrlCache.get(`track_${trackId}`);

        // Synchronous path preserves mobile autoplay gesture token cleanly
        const fastUrl = cachedUrl || (hintUrl && !hintUrl.startsWith('data:') && !hintUrl.startsWith('blob:') ? hintUrl : '');
        if (!fastUrl && player) {
            player.playbackMode = mode;
            window.currentPlaybackMode = mode;
            if (typeof window.stopHymnAudio === 'function') window.stopHymnAudio();
            primeRadioAudioGesture(player, trackId);
        }
        const playUrl = fastUrl || await window.resolveTrackAudioUrl(trackId, hintUrl);
        if (myToken !== window._audioSelectionToken) return;

        if (playUrl) {
            playAudioStream(playUrl, title, speaker, trackId, mode);
        } else {
            console.error(`[Audio] Could not resolve audio URL for track ${trackId} (${mode})`);
            if (player) {
                player.loop = false;
                player._primingSilentWav = false;
            }
            if (currentSpeaker) currentSpeaker.textContent = 'Audio slow/unavailable — tap again to retry';
            if (playlistSpeaker) playlistSpeaker.textContent = 'Audio slow/unavailable — tap again to retry';
            isAudioPlaying = false;
            window.isAudioPlaying = false;
            if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
        }
    } catch (e) {
        if (myToken !== window._audioSelectionToken) return;
        console.error(`[Audio] playOnDemandTrack (${mode}) error:`, e);
        if (player) {
            player.loop = false;
            player._primingSilentWav = false;
        }
        isAudioPlaying = false;
        window.isAudioPlaying = false;
        if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
    } finally {
        if (myToken === window._audioSelectionToken) {
            window._onDemandPlayInFlight = false;
        }
    }
}

window.playLibraryAudioTrack = function(trackId, title, speaker, urlHint = '') {
    return playOnDemandTrack(trackId, title, speaker, 'library', urlHint);
};

window.playPlaylistTrack = function(trackId, title, speaker, urlHint = '') {
    return playOnDemandTrack(trackId, title, speaker, 'playlist', urlHint);
};

// Radio View card play/pause: switches cleanly back into standalone Radio/Live if currently on Library/Playlist
window.toggleRadioCardPlay = function() {
    const player = document.getElementById("global-radio-player");
    const isOnDemand = window.currentPlaybackMode === 'library' || window.currentPlaybackMode === 'playlist' ||
        (player && (player.playbackMode === 'library' || player.playbackMode === 'playlist'));

    if (isOnDemand) {
        console.log("[Radio] Switching from on-demand audio back to Radio broadcast mode...");
        if (window.stopHymnAudio) window.stopHymnAudio();
        const liveVideo = document.getElementById("live-video-player");
        if (liveVideo) liveVideo.pause();
        const isLive = Boolean(window._liveAudioSettings?.audioUrl && window._liveAudioSettings?.audioUrl.trim().length > 0 && window._liveAudioSettings?.isLive === true);
        window.currentPlaybackMode = isLive ? 'live' : 'radio';
        if (player) player.playbackMode = window.currentPlaybackMode;
        window.currentPlayingTrackId = null;
        if (window.syncPlayerWithGlobalBroadcast) {
            window.syncPlayerWithGlobalBroadcast(true);
        }
        setTimeout(window.syncRadioPlayButtonState, 150);
        return;
    }

    if (window.toggleSermonAudio) {
        window.toggleSermonAudio();
    }
    setTimeout(window.syncRadioPlayButtonState, 150);
};

// Global mini-bar / lockscreen play/pause: cleanly pauses/resumes whatever current stream/track is active
window.toggleRadioAudio = function() {
    if (window.toggleSermonAudio) {
        window.toggleSermonAudio();
    }
    setTimeout(window.syncRadioPlayButtonState, 150);
};

// ==========================================================================
// NATIVE ANDROID BACKGROUND PLAYBACK, LOCK-SCREEN & NOTIFICATION BRIDGE
// ==========================================================================
function _getRadioBridge() {
    return window.Capacitor?.Plugins?.RadioBridge || null;
}

window.updateAccountNotificationPill = async function() {
    const pill = document.getElementById("account-notif-status-pill");
    if (!pill) return;

    const bridge = _getRadioBridge();
    if (!bridge) {
        if (typeof Notification !== "undefined") {
            if (Notification.permission === "granted") {
                pill.textContent = "Allowed";
                pill.style.background = "rgba(56, 239, 125, 0.16)";
                pill.style.color = "#38ef7d";
            } else if (Notification.permission === "denied") {
                pill.textContent = "Blocked";
                pill.style.background = "rgba(239, 68, 68, 0.16)";
                pill.style.color = "#f87171";
            } else {
                pill.textContent = "Tap to Enable";
                pill.style.background = "rgba(0, 210, 255, 0.15)";
                pill.style.color = "#00d2ff";
            }
        } else {
            pill.textContent = "Android App";
            pill.style.background = "rgba(255, 255, 255, 0.08)";
            pill.style.color = "rgba(255, 255, 255, 0.72)";
        }
        return;
    }

    try {
        const res = await bridge.getNotificationPermissionStatus();
        if (res && res.granted) {
            const dockEnabled = localStorage.getItem("dclm_lockscreen_controls") !== "false";
            pill.textContent = dockEnabled ? "Allowed • On" : "Active • Dock Off";
            pill.style.background = "rgba(56, 239, 125, 0.16)";
            pill.style.color = "#38ef7d";
        } else {
            pill.textContent = "Tap to Allow";
            pill.style.background = "rgba(245, 158, 11, 0.18)";
            pill.style.color = "#fbbf24";
        }
    } catch (e) {
        pill.textContent = "Tap to Check";
    }
};

window.updateAccountBackgroundPill = async function() {
    const pill = document.getElementById("account-bg-status-pill");
    if (!pill) return;

    const bridge = _getRadioBridge();
    if (!bridge || !bridge.getBackgroundPermissionStatus) {
        pill.textContent = "Android App";
        pill.style.background = "rgba(255, 255, 255, 0.08)";
        pill.style.color = "rgba(255, 255, 255, 0.72)";
        return;
    }

    try {
        const res = await bridge.getBackgroundPermissionStatus();
        if (res && res.batteryOptimizationIgnored && res.keepAliveEnabled) {
            pill.textContent = "Unrestricted • On";
            pill.style.background = "rgba(56, 239, 125, 0.16)";
            pill.style.color = "#38ef7d";
        } else if (res && res.keepAliveEnabled) {
            pill.textContent = "Tap to Allow";
            pill.style.background = "rgba(245, 158, 11, 0.18)";
            pill.style.color = "#fbbf24";
        } else {
            pill.textContent = "Off";
            pill.style.background = "rgba(239, 68, 68, 0.16)";
            pill.style.color = "#f87171";
        }
    } catch (e) {
        pill.textContent = "Tap to Allow";
    }
};

window.requestAppBackgroundPermissionIfNeeded = async function({ forceOnceOnBoot = false } = {}) {
    const bridge = _getRadioBridge();
    if (!bridge || !bridge.getBackgroundPermissionStatus) return false;
    try {
        const status = await bridge.getBackgroundPermissionStatus();
        if (status && status.batteryOptimizationIgnored) {
            window.updateAccountBackgroundPill?.();
            return true;
        }
        if (forceOnceOnBoot && localStorage.getItem("dclm_bg_auto_asked") === "true") {
            return false;
        }
        if (sessionStorage.getItem("dclm_bg_prompted_session") === "true") {
            return false;
        }
        sessionStorage.setItem("dclm_bg_prompted_session", "true");
        localStorage.setItem("dclm_bg_auto_asked", "true");
        const req = await bridge.requestBackgroundPermission();
        window.updateAccountBackgroundPill?.();
        return Boolean(req && req.batteryOptimizationIgnored);
    } catch (e) {
        return false;
    }
};

window.toggleAppBackgroundPermission = async function() {
    const bridge = _getRadioBridge();
    if (!bridge || !bridge.getBackgroundPermissionStatus) {
        _showNotifStatusToast("Install the Android APK to allow unrestricted background running when minimized.");
        return;
    }

    try {
        const status = await bridge.getBackgroundPermissionStatus();
        if (!status || !status.batteryOptimizationIgnored) {
            const req = await bridge.requestBackgroundPermission();
            window.updateAccountBackgroundPill?.();
            if (req && req.batteryOptimizationIgnored) {
                _showNotifStatusToast("Background permission granted! The app can stay running even when minimized.");
            } else {
                _showNotifStatusToast("Select 'Don\\'t optimize' / 'Unrestricted' so Android will not close the app when minimized.");
            }
            return;
        }

        const nextKeepAlive = !(status && status.keepAliveEnabled);
        await bridge.setBackgroundKeepAlive({ enabled: nextKeepAlive });
        window.updateAccountBackgroundPill?.();
        _showNotifStatusToast(nextKeepAlive
            ? "App background keep-alive enabled — minimizing will not close the app."
            : "Minimize keep-alive paused when radio is off.");
    } catch (e) {
        console.warn("[Background] Permission check warning:", e);
    }
};

window.requestAppNotificationPermissionIfNeeded = async function({ forceOnceOnBoot = false } = {}) {
    const bridge = _getRadioBridge();
    if (!bridge) return false;
    try {
        const status = await bridge.getNotificationPermissionStatus();
        if (status && status.granted) {
            window.updateAccountNotificationPill?.();
            return true;
        }
        if (forceOnceOnBoot && localStorage.getItem("dclm_notif_auto_asked") === "true") {
            return false;
        }
        if (sessionStorage.getItem("dclm_notif_prompted_session") === "true") {
            return false;
        }
        sessionStorage.setItem("dclm_notif_prompted_session", "true");
        localStorage.setItem("dclm_notif_auto_asked", "true");
        const req = await bridge.requestNotificationPermission();
        window.updateAccountNotificationPill?.();
        return Boolean(req && req.granted);
    } catch (e) {
        return false;
    }
};

function _showNotifStatusToast(message) {
    if (window.showToast) {
        window.showToast(message);
        return;
    }
    document.querySelectorAll(".radio-toast").forEach((t) => t.remove());
    const toast = document.createElement("div");
    toast.className = "radio-toast";
    toast.innerHTML = `<i class="fa-solid fa-bell"></i> ${message}`;
    document.body.appendChild(toast);
    setTimeout(() => toast.classList.add("visible"), 30);
    setTimeout(() => {
        toast.classList.remove("visible");
        setTimeout(() => toast.remove(), 350);
    }, 3200);
}

window.toggleAppNotificationPermission = async function() {
    const bridge = _getRadioBridge();
    if (!bridge) {
        if (typeof Notification !== "undefined" && Notification.requestPermission) {
            try {
                await Notification.requestPermission();
            } catch (e) {}
            window.updateAccountNotificationPill?.();
        }
        _showNotifStatusToast("Background lock-screen media controls work automatically in the DCLM Osun II Android App.");
        return;
    }

    try {
        const status = await bridge.getNotificationPermissionStatus();
        if (!status || !status.granted) {
            const req = await bridge.requestNotificationPermission();
            window.updateAccountNotificationPill?.();
            if (req && req.granted) {
                localStorage.setItem("dclm_lockscreen_controls", "true");
                window.updateAccountNotificationPill?.();
                _showNotifStatusToast("Notifications enabled! Radio lock-screen & background controls are now active.");
                if (window.isAudioPlaying) {
                    window.syncNativeRadioNotification?.({ activeSession: true, isPlaying: true });
                }
            } else {
                _showNotifStatusToast("Notification permission is off. Enable it in Android Settings > Apps > DCLM Osun II > Notifications.");
            }
            return;
        }

        const currentlyEnabled = localStorage.getItem("dclm_lockscreen_controls") !== "false";
        const nextVal = !currentlyEnabled;
        localStorage.setItem("dclm_lockscreen_controls", nextVal ? "true" : "false");
        window.updateAccountNotificationPill?.();

        if (!nextVal && !window.isAudioPlaying && !window.isHymnAudioPlaying) {
            window.syncNativeRadioNotification?.({ activeSession: false, isPlaying: false });
        } else if (nextVal && (window.isAudioPlaying || document.getElementById("global-audio-bar")?.classList.contains("visible"))) {
            window.syncNativeRadioNotification?.({ activeSession: true, isPlaying: Boolean(window.isAudioPlaying) });
        }

        _showNotifStatusToast(nextVal
            ? "Lock-screen Radio controls enabled (play/pause even when locked or backgrounded)."
            : "Paused lock-screen dock disabled; background playback remains active while Radio is playing.");
    } catch (e) {
        console.warn("[Notification] Permission check warning:", e);
    }
};

window.syncNativeRadioNotification = function({ activeSession = false, isPlaying = false, title = "", speaker = "" } = {}) {
    const audioBar = document.getElementById("global-audio-bar");
    document.body.classList.toggle("has-audio-bar", Boolean(audioBar && audioBar.classList.contains("visible")));

    const resolvedTitle = (title ||
        document.getElementById("current-track-title")?.textContent ||
        document.getElementById("radio-player-title")?.textContent ||
        "DCLM Osun II Live Radio").trim();
    const resolvedSpeaker = (speaker ||
        document.getElementById("current-track-speaker")?.textContent ||
        document.getElementById("radio-player-speaker")?.textContent ||
        "Deeper Life Bible Church").trim();

    if ("mediaSession" in navigator) {
        try {
            navigator.mediaSession.playbackState = isPlaying ? "playing" : (activeSession ? "paused" : "none");
            if (typeof MediaMetadata !== "undefined" && activeSession) {
                navigator.mediaSession.metadata = new MediaMetadata({
                    title: resolvedTitle,
                    artist: resolvedSpeaker,
                    album: "DCLM Osun II Radio",
                    artwork: [{ src: "/images/dclm-logo.png", sizes: "512x512", type: "image/png" }]
                });
            }
        } catch (e) {}
    }

    const bridge = _getRadioBridge();
    if (!bridge) return;

    const dockAllowedWhenPaused = localStorage.getItem("dclm_lockscreen_controls") !== "false";
    const effectiveActive = Boolean(isPlaying || (activeSession && dockAllowedWhenPaused));

    bridge.syncPlayback({
        activeSession: effectiveActive,
        isPlaying: Boolean(isPlaying),
        title: resolvedTitle,
        speaker: resolvedSpeaker
    }).catch(() => {});
};

window.handleNativeMediaCommand = function(action) {
    const cmd = String(action || "toggle").toLowerCase();
    const player = document.getElementById("global-radio-player");

    if (cmd === "stop") {
        if (window.stopHymnAudio) window.stopHymnAudio();
        if (window.closeAudioBar) window.closeAudioBar();
        return;
    }

    if (cmd === "pause") {
        if (window.isHymnAudioPlaying && window.toggleHymnAudio) {
            window.toggleHymnAudio();
            return;
        }
        pauseGlobalRadioPlayback();
        window.syncNativeRadioNotification?.({
            activeSession: Boolean(document.getElementById("global-audio-bar")?.classList.contains("visible")),
            isPlaying: false
        });
        return;
    }

    if (cmd === "play") {
        if (!window.isAudioPlaying && (!player || player.paused)) {
            if (window.toggleSermonAudio) {
                window.toggleSermonAudio();
            } else if (player && player.src) {
                player.play().catch(() => {});
            }
        }
        return;
    }

    if (window.isHymnAudioPlaying && window.toggleHymnAudio) {
        window.toggleHymnAudio();
        return;
    }
    if (window.toggleRadioAudio) {
        window.toggleRadioAudio();
    }
};

// Real-time live presence listener hook
window.startRadioListenerCountPulse = function() {
    // Rely exclusively on real-time Supabase Presence synchronization
    if (window.joinRadioPresence && window.isAudioPlaying) {
        window.joinRadioPresence();
    }
};

// Language Dropdown Selector Custom Toast
window.handleRadioLanguageChange = function(lang) {
    const languages = {
        en: "English/Anglais",
        fr: "French/Français",
        yo: "Yoruba",
        ig: "Igbo",
        ha: "Hausa"
    };
    
    const langName = languages[lang] || "English";
    
    // Remove any existing radio toasts
    document.querySelectorAll(".radio-toast").forEach(t => t.remove());
    
    // Create a beautiful floating toast
    const toast = document.createElement("div");
    toast.className = "radio-toast";
    toast.innerHTML = `<i class="fa-solid fa-language"></i> Switched audio feed to <strong>${langName}</strong>`;
    
    document.body.appendChild(toast);
    
    // Animate in
    setTimeout(() => {
        toast.classList.add("visible");
    }, 50);
    
    // Remove after 3 seconds
    setTimeout(() => {
        toast.classList.remove("visible");
        setTimeout(() => toast.remove(), 400);
    }, 3000);
};

// ==========================================================================
// MEDIA VAULT — REAL-TIME ARCHIVE SEARCH ENGINE
// ==========================================================================

// Play sermon video in a beautiful popup modal directly inside the tab (supports direct MP4/Storage + YouTube/Facebook)
window.playVideoArchive = function(url, title, speaker) {
    url = window.getDirectMediaUrl(url) || '';
    const modal = document.getElementById("video-archive-modal");
    const player = document.getElementById("video-archive-player");
    const iframeEl = document.getElementById("video-archive-iframe");
    const titleEl = document.getElementById("video-archive-modal-title");
    const speakerEl = document.getElementById("video-archive-modal-speaker");

    if (!modal || !player) return;

    // Cache played video metadata into persistent recently played list
    if (url) {
        const videoId = url.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 30);
        if (window.addToRecentlyPlayed) {
            window.addToRecentlyPlayed({ id: videoId, title, speaker, type: 'video', url: url });
        }
    }

    // Pause other playing audios/videos to prevent overlapping sound
    if (window.closeAudioBar) window.closeAudioBar();
    const liveVideo = document.getElementById("live-video-player");
    if (liveVideo) liveVideo.pause();

    if (titleEl) titleEl.textContent = (title || 'Sermon Video').toUpperCase();
    if (speakerEl) speakerEl.innerHTML = `<i class="fa-solid fa-user-tie" style="color: #38bdf8;"></i> ${escapeHtml(speaker || 'DCLM Osun II')}`;

    const lower = url.toLowerCase();
    const isYouTube = lower.includes("youtube.com") || lower.includes("youtu.be");
    const isFacebook = lower.includes("facebook.com") || lower.includes("fb.watch");
    const isIframeEmbed = isYouTube || isFacebook || lower.includes("player.vimeo.com");

    if (isIframeEmbed && iframeEl) {
        let embedSrc = url;
        if (isYouTube) {
            const matchYt = url.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|live\/|watch\?v=|watch\?.+&v=))([\w-]{6,})/);
            if (matchYt && matchYt[1]) {
                embedSrc = `https://www.youtube-nocookie.com/embed/${matchYt[1]}?autoplay=1&rel=0`;
            }
        } else if (isFacebook) {
            embedSrc = `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=false&autoplay=true`;
        }
        player.pause();
        player.src = "";
        player.style.display = "none";
        iframeEl.src = embedSrc;
        iframeEl.style.display = "block";
    } else {
        if (iframeEl) {
            iframeEl.src = "";
            iframeEl.style.display = "none";
        }
        player.style.display = "block";
        player.src = url;
        player.load();
        player.play().catch(err => {
            console.log("[Video Archive] Autoplay blocked:", err);
        });
    }

    modal.classList.add("active");
};

// Close sermon video popup modal cleanly
window.closeVideoArchiveModal = function() {
    const modal = document.getElementById("video-archive-modal");
    const player = document.getElementById("video-archive-player");
    const iframeEl = document.getElementById("video-archive-iframe");

    if (modal) modal.classList.remove("active");
    if (player) {
        player.pause();
        player.src = "";
    }
    if (iframeEl) {
        iframeEl.src = "";
        iframeEl.style.display = "none";
    }
};

// Helper to get all available audio tracks (both uploaded fellowship audios and 260 GHS hymn audios)
window.getAllAvailableAudioTracks = function() {
    const radioItems = (window._currentRadioTracks || []).map(t => ({
        id: t.id ? t.id.toString() : 'track',
        title: t.title || "Radio Track",
        speaker: t.speaker || "DCLM Choir",
        audio_url: t.audio_url || t.audioUrl || '',
        category: 'Radio & Sermons',
        isHymn: false,
        type: 'audio'
    }));
    
    let hymnItems = [];
    const hymnsDb = window.GHS_HYMNS?.hymns || {};
    const hymnKeys = Object.keys(hymnsDb);
    if (hymnKeys.length > 0) {
        hymnItems = hymnKeys.map(k => {
            const h = hymnsDb[k];
            return {
                id: `ghs_${h.number}`,
                hymnNumber: h.number,
                title: `GHS ${h.number}: ${h.title}`,
                speaker: `Category: ${(h.category || 'GHS Hymnal').toUpperCase()}`,
                audio_url: `/audio/${h.number}.mp3`,
                category: 'GHS Hymns',
                isHymn: true,
                type: 'audio'
            };
        });
    }
    return [...radioItems, ...hymnItems];
};

// Render default suggestions (combines uploaded audios, GHS hymns, and videos)
window.renderSearchSuggestions = function() {
    const container = document.getElementById("search-results-container");
    const titleEl = document.getElementById("search-results-title");
    if (!container) return;

    const audios = window.getAllAvailableAudioTracks();
    const videos = window._currentVideoTracks || [];

    const suggestions = [];
    audios.forEach(a => suggestions.push(a));
    videos.forEach(v => suggestions.push({ type: 'video', ...v }));

    // Prioritize uploaded radio tracks and videos first, then classic hymns
    suggestions.sort((a, b) => {
        if (a.isHymn && !b.isHymn) return 1;
        if (!a.isHymn && b.isHymn) return -1;
        return 0;
    });

    if (suggestions.length === 0) {
        container.innerHTML = `
            <div style="background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.04); border-radius: 12px; padding: 24px; text-align: center; color: #64748b; font-size: 13px; width: 100%;">
                <i class="fa-solid fa-folder-open" style="font-size: 24px; margin-bottom: 8px; display: block; color: #475569;"></i>
                No uploaded sermons or video archives found in the media vault.
            </div>
        `;
        return;
    }

    if (titleEl) titleEl.textContent = `Suggestions (${suggestions.length})`;
    renderSearchResultsList(suggestions.slice(0, 50));
};

// Query search handler inside the main search bar
window.handleMainSearch = function(queryStr) {
    const term = queryStr.trim().toLowerCase();
    const container = document.getElementById("search-results-container");
    const titleEl = document.getElementById("search-results-title");
    if (!container) return;

    if (!term) {
        window.renderSearchSuggestions();
        return;
    }

    const audios = window.getAllAvailableAudioTracks();
    const videos = window._currentVideoTracks || [];

    const combined = [];
    audios.forEach(a => combined.push(a));
    videos.forEach(v => combined.push({ type: 'video', ...v }));

    const filtered = combined.filter(item =>
        (item.title && item.title.toLowerCase().includes(term)) ||
        (item.speaker && item.speaker.toLowerCase().includes(term)) ||
        (item.category && item.category.toLowerCase().includes(term)) ||
        (item.hymnNumber && item.hymnNumber.toString() === term)
    );

    if (titleEl) titleEl.textContent = `Search Results (${filtered.length})`;

    if (filtered.length === 0) {
        container.innerHTML = `
            <div style="background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.04); border-radius: 12px; padding: 24px; text-align: center; color: #64748b; font-size: 13px; width: 100%;">
                <i class="fa-solid fa-circle-exclamation" style="font-size: 24px; margin-bottom: 8px; display: block; color: #475569;"></i>
                No matching sermons, hymns, or videos found for "${queryStr}".
            </div>
        `;
        return;
    }

    renderSearchResultsList(filtered.slice(0, 100));
};

// Result items card list builder
function renderSearchResultsList(items) {
    const container = document.getElementById("search-results-container");
    if (!container) return;

    container.innerHTML = items.map(item => {
        const isAudio = item.type === 'audio';
        const typeLabel = item.isHymn ? 'GHS Hymn' : (isAudio ? 'Audio' : 'Video');
        const typeColor = item.isHymn ? '#38bdf8' : (isAudio ? '#a855f7' : '#ef4444');
        const iconClass = item.isHymn ? 'fa-music' : (isAudio ? 'fa-microphone' : 'fa-video');

        const titleEscaped = escapedString(item.title || "Untitled Resource");
        const speakerEscaped = escapedString(item.speaker || "DCLM Pulpit");

        const clickHandler = isAudio ?
            `window.playLibraryAudioTrack('${item.id}', '${titleEscaped}', '${speakerEscaped}', '${escapedString(item.audio_url || item.audioUrl || '')}')` :
            `window.playVideoArchive('${escapedString(item.video_url || item.videoUrl)}', '${titleEscaped}', '${speakerEscaped}')`;

        return `
            <div class="search-result-item search-result-card" onclick="${clickHandler}" style="display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 12px; background-color: rgba(13, 30, 49, 0.45); border: 1px solid rgba(255, 255, 255, 0.03); cursor: pointer; transition: all 0.2s;">
                <div style="width: 34px; height: 34px; background: rgba(${item.isHymn ? '56,189,248' : (isAudio ? '168,85,247' : '239,68,68')}, 0.1); border-radius: 50%; display: flex; align-items: center; justify-content: center; color: ${typeColor}; border: 1px solid rgba(${item.isHymn ? '56,189,248' : (isAudio ? '168,85,247' : '239,68,68')}, 0.25); flex-shrink: 0;">
                    <i class="fa-solid ${iconClass}" style="font-size: 13px;"></i>
                </div>
                <div style="flex: 1; overflow: hidden; min-width: 0;">
                    <span style="font-size: 13px; font-weight: 700; color: #ffffff; display: block; text-overflow: ellipsis; overflow: hidden; white-space: nowrap;">${escapeHtml(item.title)}</span>
                    <span style="font-size: 10px; color: #94a3b8; display: block; margin-top: 2px;">${escapeHtml(item.speaker)}</span>
                </div>
                <div style="font-size: 9.5px; font-weight: 700; color: ${typeColor}; background: rgba(${item.isHymn ? '56,189,248' : (isAudio ? '168,85,247' : '239,68,68')}, 0.1); border: 1px solid rgba(${item.isHymn ? '56,189,248' : (isAudio ? '168,85,247' : '239,68,68')}, 0.2); border-radius: 20px; padding: 3px 8px; flex-shrink: 0; text-transform: uppercase; letter-spacing: 0.5px;">${typeLabel}</div>
            </div>
        `;
    }).join('');
}

// String escaping helper to prevent quotes and script breaks inside tags
function escapedString(str) {
    return escapeJsString(str);
}

// ==========================================================================
// DCLM OSUN 2 MEDIA & RESOURCE LIBRARY — CORE BUSINESS LOGIC
// ==========================================================================
window._currentLibraryTabMode = 'audio'; // default tab
window._librarySearchQuery = '';

// Switch between library sub-tabs
window.switchLibrarySubTab = function(mode) {
    window._currentLibraryTabMode = mode;
    
    // Toggle active classes on tab buttons
    document.querySelectorAll("#library-view .role-tab").forEach(tab => {
        tab.classList.remove("active");
    });
    
    const activeTabBtn = document.getElementById(`lib-tab-${mode}`);
    if (activeTabBtn) activeTabBtn.classList.add("active");
    
    // Reset search query input on switch
    const searchInput = document.getElementById("library-search-input");
    if (searchInput) {
        searchInput.value = "";
    }
    window._librarySearchQuery = "";
    
    window.renderLibraryTab();
};

// Render results in library tab based on active category and optional search query
window.renderLibraryTab = function() {
    const container = document.getElementById("library-results-container");
    if (!container) return;
    
    const mode = window._currentLibraryTabMode;
    const queryStr = (window._librarySearchQuery || "").trim().toLowerCase();
    
    let items = [];
    
    if (mode === 'audio') {
        const rawTracks = (window._currentRadioTracks && window._currentRadioTracks.length > 0) ? window._currentRadioTracks : (window._defaultRadioTracks || []);
        items = rawTracks.map(t => ({
            id: t.id ? t.id.toString() : 'track',
            title: t.title || "Audio Track",
            speaker: t.speaker || "DCLM Pulpit",
            audio_url: t.audio_url || t.audioUrl || '',
            duration: t.duration,
            category: 'Audio Archive',
            isHymn: false,
            type: 'audio'
        }));
    } else if (mode === 'video') {
        items = window._currentVideoTracks || [];
    } else if (mode === 'outline') {
        items = window._currentLibraryOutlines || [];
    }
    
    // Apply search filter if query is present
    if (queryStr) {
        items = items.filter(item => {
            const parsedOutline = mode === 'outline' ? parseLibraryOutlineRecord(item) : null;
            return (item.title && item.title.toLowerCase().includes(queryStr)) ||
                (item.speaker && item.speaker.toLowerCase().includes(queryStr)) ||
                (item.author && item.author.toLowerCase().includes(queryStr)) ||
                (parsedOutline && parsedOutline.speaker.toLowerCase().includes(queryStr)) ||
                (parsedOutline && parsedOutline.text.toLowerCase().includes(queryStr)) ||
                (item.category && item.category.toLowerCase().includes(queryStr)) ||
                (item.hymnNumber && item.hymnNumber.toString() === queryStr);
        });
    }
    
    if (items.length === 0) {
        let msg = "No audio resources found in the library.";
        let icon = "fa-headphones";
        if (mode === 'video') {
            msg = "No video sermons found in the archives.";
            icon = "fa-video";
        } else if (mode === 'outline') {
            msg = "No study outlines or booklets uploaded yet.";
            icon = "fa-file-pdf";
        }
        
        if (queryStr) {
            msg = `No matching resource found for "${window._librarySearchQuery}".`;
            icon = "fa-circle-exclamation";
        }
        
        container.innerHTML = `
            <div style="background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.04); border-radius: 12px; padding: 24px; text-align: center; color: #64748b; font-size: 13px; width: 100%;">
                <i class="fa-solid ${icon}" style="font-size: 24px; margin-bottom: 8px; display: block; color: #475569;"></i>
                ${msg}
            </div>
        `;
        return;
    }
    
    container.innerHTML = items.map(item => {
        const titleEscaped = escapedString(item.title || "Untitled Resource");
        
        if (mode === 'audio') {
            const speakerEscaped = escapedString(item.speaker || "DCLM Pulpit");
            const audioHintEscaped = escapedString(item.audio_url || "");
            const durationStr = item.duration ? `${Math.floor(item.duration / 60)}:${(item.duration % 60).toString().padStart(2, '0')}` : '';
            return `
                <div class="search-result-item search-result-card" onclick="window.playLibraryAudioTrack('${item.id}', '${titleEscaped}', '${speakerEscaped}', '${audioHintEscaped}')" style="display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 14px; border-radius: 12px; background-color: rgba(13, 30, 49, 0.45); border: 1px solid rgba(255, 255, 255, 0.03); cursor: pointer; transition: all 0.2s;">
                    <div style="display: flex; align-items: center; gap: 12px; min-width: 0; flex: 1;">
                        <div style="width: 34px; height: 34px; background: rgba(168, 85, 247, 0.12); border-radius: 50%; display: flex; align-items: center; justify-content: center; color: #a855f7; border: 1px solid rgba(168, 85, 247, 0.25); flex-shrink: 0;">
                            <i class="fa-solid fa-microphone" style="font-size: 13px;"></i>
                        </div>
                        <div style="flex: 1; overflow: hidden; min-width: 0;">
                            <span style="font-size: 13px; font-weight: 700; color: #ffffff; display: block; text-overflow: ellipsis; overflow: hidden; white-space: nowrap;">${escapeHtml(item.title)}</span>
                            <span style="font-size: 10px; color: #94a3b8; display: block; margin-top: 2px;">${escapeHtml(item.speaker)}</span>
                        </div>
                    </div>
                    <div style="display: flex; align-items: center; gap: 8px; flex-shrink: 0;">
                        ${durationStr ? `<span style="font-size: 11px; font-weight: 700; color: #64748b; font-family: monospace;">${durationStr}</span>` : ''}
                        <div style="font-size: 9.5px; font-weight: 700; color: #a855f7; background: rgba(168, 85, 247, 0.12); border: 1px solid rgba(168, 85, 247, 0.25); border-radius: 20px; padding: 3px 8px; text-transform: uppercase; letter-spacing: 0.5px;">Play</div>
                    </div>
                </div>
            `;
        } else if (mode === 'video') {
            const speakerEscaped = escapedString(item.speaker || "Guest Preacher");
            const videoSrc = escapedString(item.video_url || item.videoUrl || "");
            return `
                <div class="search-result-item search-result-card" onclick="window.playVideoArchive('${videoSrc}', '${titleEscaped}', '${speakerEscaped}')" style="display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 12px; background-color: rgba(13, 30, 49, 0.45); border: 1px solid rgba(255, 255, 255, 0.03); cursor: pointer; transition: all 0.2s;">
                    <div style="width: 34px; height: 34px; background: rgba(239, 68, 68, 0.1); border-radius: 50%; display: flex; align-items: center; justify-content: center; color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.25); flex-shrink: 0;">
                        <i class="fa-solid fa-video" style="font-size: 13px;"></i>
                    </div>
                    <div style="flex: 1; overflow: hidden; min-width: 0;">
                        <span style="font-size: 13px; font-weight: 700; color: #ffffff; display: block; text-overflow: ellipsis; overflow: hidden; white-space: nowrap;">${escapeHtml(item.title)}</span>
                        <span style="font-size: 10px; color: #94a3b8; display: block; margin-top: 2px;">${escapeHtml(item.speaker)}</span>
                    </div>
                    <div style="font-size: 9.5px; font-weight: 700; color: #ef4444; background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.2); border-radius: 20px; padding: 3px 8px; flex-shrink: 0; text-transform: uppercase; letter-spacing: 0.5px;">Watch</div>
                </div>
            `;
        } else if (mode === 'outline') {
            const parsed = parseLibraryOutlineRecord(item);
            const speakerEscaped = escapeHtml(parsed.speaker || 'DCLM Pulpit');
            const badgeLabel = parsed.pdfUrl ? 'PDF' : 'Study';
            const outlineKey = escapedString(String(item.id || parsed.title || ''));
            return `
                <div class="search-result-item search-result-card" onclick="window.openOutlineById('${outlineKey}')" style="display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 14px; border-radius: 12px; background-color: rgba(13, 30, 49, 0.45); border: 1px solid rgba(255, 255, 255, 0.03); cursor: pointer; transition: all 0.2s;">
                    <div style="display: flex; align-items: center; gap: 12px; min-width: 0; flex: 1;">
                        <div style="width: 34px; height: 34px; background: rgba(56, 189, 248, 0.1); border-radius: 50%; display: flex; align-items: center; justify-content: center; color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.25); flex-shrink: 0;">
                            <i class="fa-solid ${parsed.pdfUrl ? 'fa-file-pdf' : 'fa-book-open'}" style="font-size: 13px;"></i>
                        </div>
                        <div style="flex: 1; overflow: hidden; min-width: 0;">
                            <span style="font-size: 13px; font-weight: 700; color: #ffffff; display: block; text-overflow: ellipsis; overflow: hidden; white-space: nowrap;">${escapeHtml(parsed.title)}</span>
                            <span style="font-size: 10px; color: #94a3b8; display: block; margin-top: 2px;">By ${speakerEscaped}</span>
                        </div>
                    </div>
                    <div style="font-size: 9.5px; font-weight: 700; color: #38bdf8; background: rgba(56, 189, 248, 0.1); border: 1px solid rgba(56, 189, 248, 0.2); border-radius: 20px; padding: 3px 8px; flex-shrink: 0; text-transform: uppercase; letter-spacing: 0.5px;">${badgeLabel}</div>
                </div>
            `;
        }
    }).join('');
};

function parseLibraryOutlineRecord(item) {
    const raw = String(item?.content || item?.outline_url || item?.outlineUrl || '').trim();
    let speaker = String(item?.author || item?.speaker || 'DCLM Pulpit').trim();
    let pdfUrl = String(item?.pdf_url || item?.file_url || '').trim();
    let text = '';

    if (raw.startsWith('{')) {
        try {
            const j = JSON.parse(raw);
            if (j.speaker || j.author) speaker = String(j.speaker || j.author).trim();
            if (!pdfUrl && (j.pdfUrl || j.pdf_url || j.url)) pdfUrl = String(j.pdfUrl || j.pdf_url || j.url).trim();
            if (j.text || j.summary) text = String(j.text || j.summary).trim();
        } catch (_) {
            text = raw;
        }
    } else if (/^(https?:\/\/|data:|\/)/i.test(raw)) {
        if (!pdfUrl) pdfUrl = raw;
    } else if (raw) {
        text = raw;
    }

    if (pdfUrl && window.getDirectMediaUrl) {
        pdfUrl = window.getDirectMediaUrl(pdfUrl);
    }

    return {
        title: String(item?.title || 'Study Outline').trim(),
        speaker: speaker || 'DCLM Pulpit',
        pdfUrl,
        text
    };
}

window.openOutlineById = function(idOrTitle) {
    const list = window._currentLibraryOutlines || [];
    const found = list.find((o) => String(o.id || o.title || '') === String(idOrTitle || ''));
    if (!found) return;
    const parsed = parseLibraryOutlineRecord(found);
    window.openOutlineResource(parsed.pdfUrl, parsed.title, parsed.speaker, parsed.text);
};

// Search outlines, sermons, or topics within active category
window.handleLibrarySearch = function(queryStr) {
    window._librarySearchQuery = queryStr;
    window.renderLibraryTab();
};

// Open the study outline modal player cleanly (supports PDF links/files, written notes, or both)
window.openOutlineResource = function(url, title, author, textNotes = '') {
    const modal = document.getElementById("outline-viewer-modal");
    const titleEl = document.getElementById("outline-modal-title");
    const authorEl = document.getElementById("outline-modal-author");
    const bodyEl = document.getElementById("outline-modal-body");
    const hintEl = document.getElementById("outline-modal-hint");
    const actionsEl = document.getElementById("outline-modal-actions");
    const readBtn = document.getElementById("outline-modal-read-btn");
    const downloadBtn = document.getElementById("outline-modal-download-btn");

    if (!modal) return;

    const cleanUrl = url && window.getDirectMediaUrl ? window.getDirectMediaUrl(url) : (url || '');

    if (cleanUrl) {
        const outlineId = cleanUrl.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 30);
        if (window.addToRecentlyPlayed) {
            window.addToRecentlyPlayed({ id: outlineId, title, speaker: author, type: 'outline', url: cleanUrl });
        }
    }

    if (titleEl) titleEl.textContent = (title || 'Study Outline').toUpperCase();
    if (authorEl) authorEl.innerHTML = `<i class="fa-solid fa-user-tie" style="color: #38bdf8;"></i> ${escapeHtml(author || 'DCLM Pulpit')}`;

    if (bodyEl) {
        if (textNotes && textNotes.trim()) {
            bodyEl.textContent = textNotes.trim();
            bodyEl.style.display = "block";
        } else {
            bodyEl.textContent = "";
            bodyEl.style.display = "none";
        }
    }

    if (cleanUrl) {
        if (actionsEl) actionsEl.style.display = "flex";
        if (hintEl) hintEl.style.display = textNotes ? "none" : "block";
        if (readBtn) readBtn.href = cleanUrl;
        if (downloadBtn) {
            downloadBtn.href = cleanUrl;
            downloadBtn.download = `${(title || 'DCLM_Outline').replace(/\s+/g, '_')}_Outline.pdf`;
        }
    } else {
        if (actionsEl) actionsEl.style.display = "none";
        if (hintEl) hintEl.style.display = "none";
    }

    modal.classList.add("active");
};

// Close outlines modal cleanly
window.closeOutlineViewerModal = function() {
    const modal = document.getElementById("outline-viewer-modal");
    if (modal) modal.classList.remove("active");
};

// ==========================================================================
// PERSISTENT PLAYLIST — RECENTLY PLAYED sermon caching logic
// ==========================================================================
window._recentlyPlayedMedia = [];
try {
    const raw = localStorage.getItem("dclm_recently_played");
    if (raw) {
        window._recentlyPlayedMedia = JSON.parse(raw);
    }
} catch (e) {
    console.warn("[Playlist] Error loading recently played list:", e);
}

// Add an item to the recently played array and persist in localStorage
window.addToRecentlyPlayed = function(item) {
    if (!item || !item.id || !item.type) return;
    
    const persistentUrl = (item.url && (item.url.startsWith('blob:') || item.url.startsWith('data:'))) ? '' : (item.url || '');
    const cleanedItem = {
        id: item.id,
        title: item.title || "Untitled Resource",
        speaker: item.speaker || "Guest Preacher",
        type: item.type, // 'audio' | 'video' | 'outline'
        url: persistentUrl,
        timestamp: Date.now()
    };
    
    let history = window._recentlyPlayedMedia || [];
    
    // De-duplicate: filter out previous occurrence
    history = history.filter(h => h.id !== cleanedItem.id);
    
    // Add to top
    history.unshift(cleanedItem);
    
    // Limit history to 10 entries
    if (history.length > 10) {
        history = history.slice(0, 10);
    }
    
    window._recentlyPlayedMedia = history;
    
    try {
        localStorage.setItem("dclm_recently_played", JSON.stringify(history));
    } catch (e) {
        console.warn("[Playlist] Error saving recently played list:", e);
    }
    
    // Refresh the view if it is present
    window.refreshRecentlyPlayedUI();
    if (window.renderFellowshipPlaylist) window.renderFellowshipPlaylist();
};

// Render active radio playlist tracks in the Playlist tab
window.renderFellowshipPlaylist = function(tracks) {
    const listEl = document.getElementById("fellowship-active-playlist-list");
    if (!listEl) return;
    
    tracks = (tracks && tracks.length > 0) ? tracks : ((window._currentRadioTracks && window._currentRadioTracks.length > 0) ? window._currentRadioTracks : window._defaultRadioTracks);
    if (!tracks || tracks.length === 0) {
        listEl.innerHTML = `
            <div style="background: rgba(255,255,255,0.02); border: 1px dashed rgba(255,255,255,0.05); border-radius: 12px; padding: 20px; text-align: center; color: #64748b; font-size: 12px;">
                <i class="fa-solid fa-music" style="font-size: 20px; margin-bottom: 6px; display: block; color: #475569;"></i>
                No audio tracks currently in the radio playlist.
            </div>
        `;
        return;
    }
    
    listEl.innerHTML = tracks.map(t => {
        const titleEscaped = escapedString(t.title || "Untitled Song");
        const speakerEscaped = escapedString(t.speaker || "DCLM Choir");
        const audioSrc = escapedString(t.audio_url || t.audioUrl || "");
        const durationStr = t.duration ? `${Math.floor(t.duration / 60)}:${(t.duration % 60).toString().padStart(2, '0')}` : '';
        const isCurrent = (t.id && (t.id.toString() === window.currentPlayingTrackId?.toString())) && isAudioPlaying;
        
        return `
            <div id="radio-track-${t.id}" class="radio-track-item search-result-card ${isCurrent ? 'active' : ''}" onclick="window.playPlaylistTrack('${t.id}', '${titleEscaped}', '${speakerEscaped}')" style="display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 14px; border-radius: 12px; background-color: rgba(13, 30, 49, 0.45); border: 1px solid rgba(255, 255, 255, 0.03); cursor: pointer; transition: all 0.2s;">
                <div style="display: flex; align-items: center; gap: 12px; min-width: 0; flex: 1;">
                    <div class="track-play-indicator" style="width: 32px; height: 32px; background: rgba(168, 85, 247, 0.1); border-radius: 50%; display: flex; align-items: center; justify-content: center; color: #a855f7; border: 1px solid rgba(168, 85, 247, 0.25); flex-shrink: 0;">
                        ${isCurrent ? '<i class="fa-solid fa-volume-high fa-beat-fade" style="color: #a855f7;"></i>' : '<i class="fa-solid fa-circle-play"></i>'}
                    </div>
                    <div style="overflow: hidden; min-width: 0; flex: 1;">
                        <span class="track-title" style="font-size: 13px; font-weight: 700; color: #ffffff; display: block; text-overflow: ellipsis; overflow: hidden; white-space: nowrap;">${t.title}</span>
                        <span class="track-speaker" style="font-size: 10.5px; color: #94a3b8; display: block; margin-top: 2px;">${t.speaker}</span>
                    </div>
                </div>
                ${durationStr ? `<span style="font-size: 11px; font-weight: 700; color: #64748b; font-family: monospace;">${durationStr}</span>` : ''}
            </div>
        `;
    }).join('');
};

try {
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", () => window.renderFellowshipPlaylist());
    } else {
        window.renderFellowshipPlaylist();
    }
} catch(e) {}

// Populate the recently played items list inside Playlist tab
window.refreshRecentlyPlayedUI = function() {
    const container = document.getElementById("radio-recently-played-list");
    if (!container) return;
    
    // Filter history to display only audio or video items
    const history = (window._recentlyPlayedMedia || []).filter(item => item.type === 'audio' || item.type === 'video');
    
    if (history.length === 0) {
        container.innerHTML = `
            <div style="background: rgba(255,255,255,0.02); border: 1px dashed rgba(255,255,255,0.05); border-radius: 16px; padding: 36px 20px; text-align: center; color: #64748b; font-size: 12.5px; width: 100%;">
                <i class="fa-solid fa-clock-rotate-left" style="font-size: 32px; margin-bottom: 12px; display: block; color: #475569;"></i>
                Your fellowship playlist is currently empty. Listen to an audio sermon or watch a video archive to add it here!
            </div>
        `;
        return;
    }
    
    container.innerHTML = history.map(item => {
        const isAudio = item.type === 'audio';
        const isVideo = item.type === 'video';
        
        let iconClass = 'fa-microphone';
        let typeColor = '#a855f7';
        let actionLabel = 'Listen Again';
        let cardBorderColor = 'rgba(168, 85, 247, 0.15)';
        
        if (isVideo) {
            iconClass = 'fa-video';
            typeColor = '#ef4444';
            actionLabel = 'Watch Again';
            cardBorderColor = 'rgba(239, 68, 68, 0.15)';
        }
        
        const titleEscaped = escapedString(item.title);
        const speakerEscaped = escapedString(item.speaker);
        
        let clickHandler = '';
        if (isAudio) {
            clickHandler = `window.playPlaylistTrack('${escapedString(item.id)}', '${titleEscaped}', '${speakerEscaped}', '${escapedString(item.url || '')}')`;
        } else if (isVideo) {
            clickHandler = `window.playVideoArchive('${escapedString(item.url)}', '${titleEscaped}', '${speakerEscaped}')`;
        }
        
        return `
            <div class="search-result-item search-result-card" onclick="${clickHandler}" style="display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 12px; background-color: rgba(13, 30, 49, 0.45); border: 1px solid ${cardBorderColor}; cursor: pointer; transition: all 0.2s;">
                <div style="width: 32px; height: 32px; background: rgba(${isAudio ? '168,85,247' : '239,68,68'}, 0.1); border-radius: 50%; display: flex; align-items: center; justify-content: center; color: ${typeColor}; border: 1px solid rgba(${isAudio ? '168,85,247' : '239,68,68'}, 0.25); flex-shrink: 0;">
                    <i class="fa-solid ${iconClass}" style="font-size: 12px;"></i>
                </div>
                <div style="flex: 1; overflow: hidden; min-width: 0;">
                    <span style="font-size: 12.5px; font-weight: 700; color: #ffffff; display: block; text-overflow: ellipsis; overflow: hidden; white-space: nowrap;">${item.title}</span>
                    <span style="font-size: 10px; color: #94a3b8; display: block; margin-top: 2px;">${item.speaker}</span>
                </div>
                <div style="font-size: 9px; font-weight: 700; color: ${typeColor}; background: rgba(${isAudio ? '168,85,247' : '239,68,68'}, 0.1); border: 1px solid rgba(${isAudio ? '168,85,247' : '239,68,68'}, 0.2); border-radius: 20px; padding: 3px 8px; flex-shrink: 0; text-transform: uppercase; letter-spacing: 0.5px;">${actionLabel}</div>
            </div>
        `;
    }).join('');
};

// Expose all functions globally
window.switchTab = switchTab;
window.handleGridClick = handleGridClick;
window.playAudioStream = playAudioStream;
window.closeAudioBar = closeAudioBar;
window.toggleSermonAudio = toggleSermonAudio;
window.openGivingModal = () => {
    const modal = document.getElementById("giving-modal");
    if (modal) modal.classList.add("active");
};
window.closeGivingModal = () => {
    const modal = document.getElementById("giving-modal");
    if (modal) modal.classList.remove("active");
};

window.addGivingPreset = function(amt) {
    const input = document.getElementById("giving-amount-input");
    if (!input) return;
    let currentVal = parseInt(input.value) || 0;
    input.value = currentVal + amt;
    
    const charge = document.getElementById("checkout-charge-amount");
    if (charge) {
        charge.textContent = "₦" + (currentVal + amt).toLocaleString();
    }
};

window.openSimulatedCheckout = function() {
    const formScreen = document.getElementById("giving-form-screen");
    const checkoutScreen = document.getElementById("giving-checkout-screen");
    const successScreen = document.getElementById("giving-success-screen");
    if (!formScreen || !checkoutScreen) return;

    const amountInput = document.getElementById("giving-amount-input");
    const amount = parseInt(amountInput ? amountInput.value : 0) || 0;
    if (amount < 100) {
        alert("Minimum contribution amount is ₦100.");
        return;
    }

    const chargeAmount = document.getElementById("checkout-charge-amount");
    if (chargeAmount) {
        chargeAmount.textContent = "₦" + amount.toLocaleString();
    }

    formScreen.style.display = "none";
    checkoutScreen.style.display = "flex";
    if (successScreen) successScreen.style.display = "none";
    
    window.switchGivingPayTab('card');
};

window.backToGivingForm = function() {
    const formScreen = document.getElementById("giving-form-screen");
    const checkoutScreen = document.getElementById("giving-checkout-screen");
    if (formScreen) formScreen.style.display = "flex";
    if (checkoutScreen) checkoutScreen.style.display = "none";
};

window.resetGivingModalFlow = function() {
    const amountInput = document.getElementById("giving-amount-input");
    if (amountInput) amountInput.value = "1000";
    
    const formScreen = document.getElementById("giving-form-screen");
    const checkoutScreen = document.getElementById("giving-checkout-screen");
    const successScreen = document.getElementById("giving-success-screen");
    if (formScreen) formScreen.style.display = "flex";
    if (checkoutScreen) checkoutScreen.style.display = "none";
    if (successScreen) successScreen.style.display = "none";
    
    window.closeGivingModal();
};

window.switchGivingPayTab = function(tabId) {
    const tabs = ['card', 'transfer', 'ussd'];
    tabs.forEach(t => {
        const btn = document.getElementById(`pay-tab-${t}-btn`);
        const view = document.getElementById(`pay-subview-${t}`);
        if (btn && view) {
            if (t === tabId) {
                btn.classList.add('active');
                view.style.display = t === 'transfer' ? 'flex' : 'block';
            } else {
                btn.classList.remove('active');
                view.style.display = 'none';
            }
        }
    });
    
    if (tabId === 'ussd') {
        window.updateUssdDialString();
    }
};

window.updateUssdDialString = function() {
    const bankSelect = document.getElementById("pay-ussd-bank-select");
    const bank = bankSelect ? bankSelect.value : "GTBank";
    const amountInput = document.getElementById("giving-amount-input");
    const amount = parseInt(amountInput ? amountInput.value : 0) || 0;
    
    let code = "*737*22*" + amount + "#";
    if (bank === "Zenith") {
        code = "*966*3*" + amount + "#";
    } else if (bank === "Access") {
        code = "*901*2*" + amount + "#";
    } else if (bank === "UBA") {
        code = "*919*3*" + amount + "#";
    }
    
    const display = document.getElementById("pay-ussd-code-display");
    if (display) {
        display.textContent = code;
    }
};

window.escapedString = escapedString;

// Toggle Account Profile Details Modals
window.toggleAccountBasicDetails = function(show) {
    if (show && !window.currentUserState.isLoggedIn) {
        window.showGatedAccessModal('basic_details');
        return;
    }
    const modal = document.getElementById("basic-details-modal");
    if (!modal) return;

    if (show) {
        // Populate profile details from window.currentUserState
        const state = window.currentUserState || {};
        
        const pic = document.getElementById("details-profile-pic");
        const role = document.getElementById("details-user-role");
        const fname = document.getElementById("details-firstname");
        const lname = document.getElementById("details-lastname");
        const phone = document.getElementById("details-phone");
        const region = document.getElementById("details-region");
        const group = document.getElementById("details-group");

        if (pic) pic.src = state.profileImage || "/dclm logo.png";
        if (role) {
            role.textContent = state.isAdmin ? "System Administrator" : "Church Member";
            role.style.backgroundColor = state.isAdmin ? "rgba(248, 113, 113, 0.15)" : "rgba(56, 239, 125, 0.15)";
            role.style.color = state.isAdmin ? "#f87171" : "#38ef7d";
        }
        if (fname) fname.textContent = state.firstName || "Guest";
        if (lname) lname.textContent = state.lastName || "User";
        if (phone) phone.textContent = state.phone || "N/A";
        if (region) region.textContent = state.region || "Osun II";
        if (group) group.textContent = state.group || "Group B";

        modal.classList.add("active");
    } else {
        modal.classList.remove("active");
    }
};

window.toggleAccountPrivacyPolicy = function(show) {
    const modal = document.getElementById("privacy-policy-modal");
    if (modal) {
        if (show) modal.classList.add("active");
        else modal.classList.remove("active");
    }
};

window.toggleAccountTerms = function(show) {
    const modal = document.getElementById("terms-conditions-modal");
    if (modal) {
        if (show) modal.classList.add("active");
        else modal.classList.remove("active");
    }
};

window.toggleAccountContactUs = function(show) {
    const modal = document.getElementById("contact-us-modal");
    if (modal) {
        if (show) {
            modal.classList.add("active");
            const txt = document.getElementById("support-message-text");
            if (txt) txt.value = "";
        } else {
            modal.classList.remove("active");
        }
    }
};

// Support message submission handled in firebase-config.js

// ============================================================
// LIVE CHAT FLOATING EMOJI REACTION EFFECTS
// ============================================================

// Toggles the visibility of the absolute-positioned chat reaction drawer
window.toggleReactionTray = function(show) {
    const tray = document.getElementById("chat-reaction-tray");
    if (!tray) return;
    if (typeof show === 'boolean') {
        tray.style.display = show ? 'flex' : 'none';
    } else {
        tray.style.display = (tray.style.display === 'none' || tray.style.display === '') ? 'flex' : 'none';
    }
};

// Spawns a floating emoji animation particle within the live chat card container
window.spawnFloatingEmoji = function(emoji, isLocal = true) {
    const chatCard = document.querySelector(".live-chat-card");
    if (!chatCard) return;

    const span = document.createElement("span");
    span.className = "floating-emoji-particle";
    span.textContent = emoji;

    // Sinusoidal swaying custom parameters
    const sway1 = (Math.random() * 40 - 20).toFixed(1); // -20px to 20px sway at 10%
    const sway2 = (Math.random() * 80 - 40).toFixed(1); // -40px to 40px sway at 45%
    const sway3 = (Math.random() * 120 - 60).toFixed(1); // -60px to 60px sway at 100%

    span.style.setProperty("--sway-x-1", `${sway1}px`);
    span.style.setProperty("--sway-x-2", `${sway2}px`);
    span.style.setProperty("--sway-x-3", `${sway3}px`);

    // Add randomized right-side offset so emojis don't stack on top of each other exactly
    const offsetRight = Math.floor(Math.random() * 35) + 15; // 15px to 50px
    span.style.right = `${offsetRight}px`;

    chatCard.appendChild(span);

    // Dynamic garbage collection of animated elements from the DOM after 1800ms
    setTimeout(() => {
        span.remove();
    }, 1800);
};

// ============================================================
// GUEST MODE ACCESS CONTROLLER (GATED PREMIUM PROMOS)
// ============================================================
window.showGatedAccessModal = function(featureKey) {
    const modal = document.getElementById("gated-access-modal");
    if (!modal) return;

    const titleEl = document.getElementById("gated-modal-title");
    const descEl = document.getElementById("gated-modal-desc");

    let titleText = "Premium Feature Access";
    let descText = "Before you can access this premium fellowship feature, you need to sign up or log in.";

    if (featureKey === 'library') {
        titleText = "Library Access Gated";
        descText = "Sign up to explore our comprehensive media vault archives, including full audio sermon tapes, video broadcasts, and study outline PDFs.";
    } else if (featureKey === 'playlist') {
        titleText = "Playlist Access Gated";
        descText = "Sign up to unlock your personal Fellowship Playlist queue and easily save your recently played audio and video archives.";
    } else if (featureKey === 'giving') {
        titleText = "Giving Portal Access Gated";
        descText = "Sign up to securely access the DCLM OSUN 2 Giving Portal, submit your tithe contributions, or plant a fellowship seed.";
    } else if (featureKey === 'basic_details') {
        titleText = "Profile Details Protected";
        descText = "Sign up or log in to create your personal profile and view your church region, cell fellowship details, and contact card.";
    } else if (featureKey === 'departments') {
        titleText = "Workforce Portal Protected";
        descText = "Sign up or log in to explore DCLM Osun II Workforce Departments, view duties/expectations, and submit service membership applications.";
    }

    if (titleEl) titleEl.textContent = titleText;
    if (descEl) descEl.textContent = descText;

    modal.classList.add("active");
};

window.closeGatedAccessModal = function() {
    const modal = document.getElementById("gated-access-modal");
    if (modal) modal.classList.remove("active");
};

window.triggerGatedAuth = function() {
    window.closeGatedAccessModal();
    if (window.showAuthOverlay) {
        window.showAuthOverlay();
    }
};

// ============================================================
// WORKFORCE CLIENT VIEWS, MODALS & SEARCH CONTROLLERS
// ============================================================
window.handleDepartmentsSearch = function(query) {
    const q = (query || "").trim().toLowerCase();
    const cards = document.querySelectorAll(".dept-card-wrapper");
    cards.forEach(card => {
        const name = (card.dataset.name || "").toLowerCase();
        const desc = (card.dataset.desc || "").toLowerCase();
        if (name.includes(q) || desc.includes(q)) {
            card.style.display = "block";
        } else {
            card.style.display = "none";
        }
    });
};

window.openDeptDetailsModal = function(deptId) {
    const dept = (window._cachedDepartments || []).find(d => d.id === deptId);
    if (!dept) return;
    
    const titleEl = document.getElementById("dept-detail-title");
    const bodyEl = document.getElementById("dept-detail-body");
    const footerEl = document.getElementById("dept-detail-footer");
    
    if (titleEl) {
        titleEl.innerHTML = `<i class="fa-solid ${dept.icon || 'fa-people-group'}" style="color: #38ef7d; margin-right: 6px;"></i> ${dept.name}`;
    }
    
    if (bodyEl) {
        const dutiesHtml = (dept.duties || []).map(d => `<li style="margin-left: 14px; margin-bottom: 4px;">${d}</li>`).join('');
        const announcHtml = dept.announcements ? `
            <div style="background: rgba(56, 239, 125, 0.05); border: 1px solid rgba(56, 239, 125, 0.15); border-radius: 12px; padding: 12px; margin-top: 8px;">
                <h4 style="color: #38ef7d; font-weight: 700; margin: 0 0 4px 0; font-size: 11.5px; text-transform: uppercase;"><i class="fa-solid fa-bullhorn"></i> Department Announcement</h4>
                <p style="margin: 0; font-size: 11.5px; color: #cbd5e1;">${dept.announcements}</p>
            </div>
        ` : '';
        
        bodyEl.innerHTML = `
            <p style="margin: 0 0 6px 0; font-style: italic; color: #94a3b8;">${dept.description || ''}</p>
            
            <div style="display: flex; flex-direction: column; gap: 4px; background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.05); border-radius: 12px; padding: 12px;">
                <p style="margin: 0;"><strong><i class="fa-solid fa-user-tie" style="color: #38bdf8; margin-right: 4px;"></i> Department Head:</strong> ${dept.leaderName || 'To Be Appointed'}</p>
                <p style="margin: 4px 0 0 0;"><strong><i class="fa-solid fa-clock" style="color: #fb923c; margin-right: 4px;"></i> Weekly Meetings:</strong> ${dept.meetingSchedule || 'Saturdays @ 5:00 PM'}</p>
            </div>
            
            <div style="margin-top: 4px;">
                <h4 style="margin: 0 0 6px 0; color: #ffffff; font-weight: 700;">Duties & Core Expectations:</h4>
                <ul style="margin: 0; padding: 0; list-style-type: square; color: #cbd5e1; font-size: 12px;">
                    ${dutiesHtml || '<li style="margin-left: 14px;">Serve faithfully according to scriptural guidelines.</li>'}
                </ul>
            </div>
            
            ${announcHtml}
        `;
    }
    
    // Bind Apply Button click
    const joinBtn = document.getElementById("dept-detail-join-btn");
    if (joinBtn) {
        const app = (window._cachedApplications || []).find(a => a.departmentId === deptId);
        if (app) {
            joinBtn.disabled = true;
            joinBtn.style.background = "#475569";
            joinBtn.innerHTML = `<i class="fa-solid fa-clock-rotate-left"></i> Application Status: ${app.status.toUpperCase()}`;
        } else {
            const otherApp = (window._cachedApplications || []).find(a => a.departmentId !== deptId);
            if (otherApp) {
                joinBtn.disabled = true;
                joinBtn.style.background = "#475569";
                joinBtn.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> Limited to 1 Unit (${otherApp.departmentName})`;
            } else {
                joinBtn.disabled = false;
                joinBtn.style.background = "linear-gradient(135deg, #38ef7d, #11998e)";
                joinBtn.innerHTML = `<i class="fa-solid fa-user-plus"></i> Apply to Join Department`;
                joinBtn.onclick = function() {
                    window.closeDeptDetailsModal();
                    window.openDeptApplyModal(dept.id, dept.name);
                };
            }
        }
    }
    
    const modal = document.getElementById("dept-details-modal");
    if (modal) modal.classList.add("active");
};

window.closeDeptDetailsModal = function() {
    const modal = document.getElementById("dept-details-modal");
    if (modal) modal.classList.remove("active");
};

window.openDeptApplyModal = function(deptId, deptName) {
    const deptIdInput = document.getElementById("apply-dept-id");
    const deptNameInput = document.getElementById("apply-dept-name");
    const labelEl = document.getElementById("apply-dept-label");
    
    if (deptIdInput) deptIdInput.value = deptId;
    if (deptNameInput) deptNameInput.value = deptName;
    if (labelEl) labelEl.textContent = deptName;
    
    // Reset form inputs
    const form = document.getElementById("dept-apply-form");
    if (form) form.reset();
    
    const modal = document.getElementById("dept-apply-modal");
    if (modal) modal.classList.add("active");
};

window.closeDeptApplyModal = function() {
    const modal = document.getElementById("dept-apply-modal");
    if (modal) modal.classList.remove("active");
};

// ============================================================
// CELL LOCATOR CLIENT SEARCH CONTROLLER
// ============================================================
window.handleCellsSearch = function(query) {
    const q = (query || "").trim().toLowerCase();
    const cards = document.querySelectorAll(".cell-card-wrapper");
    cards.forEach(card => {
        const name = (card.dataset.name || "").toLowerCase();
        const address = (card.dataset.address || "").toLowerCase();
        const region = (card.dataset.region || "").toLowerCase();
        if (name.includes(q) || address.includes(q) || region.includes(q)) {
            card.style.display = "block";
        } else {
            card.style.display = "none";
        }
    });
};

// ============================================================
// DYNAMIC CLIENT UI RENDERERS (Departments, Cells, Support, Giving)
// ============================================================

window.refreshClientDepartments = function() {
    const container = document.getElementById("departments-results-container");
    if (!container) return;

    const depts = window._cachedDepartments || [];
    const apps = window._cachedApplications || [];

    if (depts.length === 0) {
        container.innerHTML = `
            <div style="grid-column: 1 / -1; text-align: center; padding: 40px 20px; color: #94a3b8;">
                <i class="fa-solid fa-people-roof" style="font-size: 32px; color: #475569; margin-bottom: 12px; display: block;"></i>
                <p style="margin: 0; font-size: 13px;">Loading workforce departments catalog...</p>
            </div>
        `;
        return;
    }

    container.innerHTML = depts.map(dept => {
        const myApp = apps.find(a => a.departmentId === dept.id || a.departmentId?.toString() === dept.id?.toString());
        let badgeHtml = '';
        if (myApp) {
            const statusColor = myApp.status === 'approved' ? '#38ef7d' : (myApp.status === 'rejected' ? '#ef4444' : '#f59e0b');
            badgeHtml = `<span style="font-size: 9px; font-weight: 800; color: ${statusColor}; background: rgba(255,255,255,0.08); padding: 3px 8px; border-radius: 20px; text-transform: uppercase;">Status: ${escapeHtml(myApp.status)}</span>`;
        }

        const iconClass = dept.icon || 'fa-people-group';
        const deptColor = dept.color || '#38ef7d';

        return `
            <div class="dept-card-wrapper" data-name="${escapeHtml(dept.name || '')}" data-desc="${escapeHtml(dept.description || '')}" style="background: rgba(13, 27, 42, 0.7); border: 1px solid rgba(255,255,255,0.07); border-radius: 16px; padding: 16px; display: flex; flex-direction: column; justify-content: space-between; gap: 12px; transition: transform 0.2s ease, border-color 0.2s ease;">
                <div>
                    <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: 8px;">
                        <div style="width: 38px; height: 38px; border-radius: 10px; background: rgba(56, 239, 125, 0.1); border: 1px solid rgba(56, 239, 125, 0.2); display: flex; align-items: center; justify-content: center; color: #38ef7d; font-size: 16px; flex-shrink: 0;">
                            <i class="fa-solid ${escapeHtml(iconClass)}"></i>
                        </div>
                        ${badgeHtml}
                    </div>
                    <h3 style="font-size: 14px; font-weight: 800; color: #ffffff; margin: 0 0 4px 0; line-height: 1.3;">${escapeHtml(dept.name)}</h3>
                    <p style="font-size: 11px; color: #94a3b8; margin: 0 0 10px 0; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;">${escapeHtml(dept.description || '')}</p>
                    
                    <div style="font-size: 10.5px; color: #cbd5e1; display: flex; flex-direction: column; gap: 3px;">
                        <div><strong style="color: #64748b;"><i class="fa-solid fa-user-tie" style="color: #38bdf8;"></i> Head:</strong> ${escapeHtml(dept.leaderName || 'To Be Appointed')}</div>
                        <div><strong style="color: #64748b;"><i class="fa-solid fa-calendar-day" style="color: #fb923c;"></i> Meeting:</strong> ${escapeHtml(dept.meetingSchedule || 'Saturdays @ 5:00 PM')}</div>
                    </div>
                </div>

                <div style="display: flex; gap: 8px; margin-top: 4px;">
                    <button type="button" onclick="window.openDeptDetailsModal('${escapeJsString(dept.id)}')" style="flex: 1; height: 32px; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.1); border-radius: 8px; color: #ffffff; font-size: 11px; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 4px;">
                        <i class="fa-solid fa-circle-info"></i> Details
                    </button>
                    ${myApp ? `
                        <button type="button" onclick="window.openUnitDashboard('${escapeJsString(dept.id)}')" style="flex: 1; height: 32px; background: linear-gradient(135deg, #38bdf8, #0284c7); border: none; border-radius: 8px; color: #ffffff; font-size: 11px; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 4px;">
                            <i class="fa-solid fa-comments"></i> Desk
                        </button>
                    ` : `
                        <button type="button" onclick="window.openDeptApplyModal('${escapeJsString(dept.id)}', '${escapeJsString(dept.name)}')" style="flex: 1; height: 32px; background: linear-gradient(135deg, #a855f7, #7c3aed); border: none; border-radius: 8px; color: #ffffff; font-size: 11px; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 4px;">
                            <i class="fa-solid fa-user-plus"></i> Join
                        </button>
                    `}
                </div>
            </div>
        `;
    }).join('');
};

window.refreshClientCells = function() {
    const container = document.getElementById("cells-results-container");
    if (!container) return;

    const cells = window._cachedCells || [];

    if (cells.length === 0) {
        container.innerHTML = `
            <div style="grid-column: 1 / -1; text-align: center; padding: 40px 20px; color: #94a3b8;">
                <i class="fa-solid fa-location-dot" style="font-size: 32px; color: #475569; margin-bottom: 12px; display: block;"></i>
                <p style="margin: 0; font-size: 13px;">Loading cell fellowships locator...</p>
            </div>
        `;
        return;
    }

    container.innerHTML = cells.map(cell => {
        const mapQuery = (cell.latitude && cell.longitude) 
            ? `${cell.latitude},${cell.longitude}` 
            : encodeURIComponent(cell.address || cell.name);
        const mapUrl = `https://www.google.com/maps/search/?api=1&query=${mapQuery}`;

        return `
            <div class="cell-card-wrapper" data-name="${escapeHtml(cell.name || '')}" data-address="${escapeHtml(cell.address || '')}" data-region="${escapeHtml(cell.region || '')}" style="background: rgba(13, 27, 42, 0.7); border: 1px solid rgba(255,255,255,0.07); border-radius: 16px; padding: 16px; display: flex; flex-direction: column; justify-content: space-between; gap: 12px;">
                <div>
                    <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: 8px;">
                        <span style="font-size: 9.5px; font-weight: 800; color: #fb923c; background: rgba(251, 146, 60, 0.1); border: 1px solid rgba(251, 146, 60, 0.2); border-radius: 20px; padding: 3px 8px; text-transform: uppercase;">${escapeHtml(cell.region || 'Osun II')}</span>
                        <a href="${mapUrl}" target="_blank" rel="noopener noreferrer" style="color: #38bdf8; font-size: 13px; text-decoration: none;" title="Open in Maps">
                            <i class="fa-solid fa-diamond-turn-right"></i>
                        </a>
                    </div>
                    <h3 style="font-size: 14px; font-weight: 800; color: #ffffff; margin: 0 0 6px 0; line-height: 1.3;">${escapeHtml(cell.name)}</h3>
                    <p style="font-size: 11px; color: #94a3b8; margin: 0 0 10px 0; line-height: 1.4;"><i class="fa-solid fa-location-dot" style="color: #fb923c; margin-right: 4px;"></i> ${escapeHtml(cell.address || 'Address on file with regional headquarters')}</p>
                    
                    <div style="font-size: 10.5px; color: #cbd5e1; display: flex; flex-direction: column; gap: 3px;">
                        <div><strong style="color: #64748b;"><i class="fa-solid fa-user" style="color: #38bdf8;"></i> Center Leader:</strong> ${escapeHtml(cell.leaderName || 'Center Minister')}</div>
                        ${cell.leaderPhone ? `<div><strong style="color: #64748b;"><i class="fa-solid fa-phone" style="color: #38ef7d;"></i> Contact:</strong> <a href="tel:${escapeHtml(cell.leaderPhone)}" style="color: #38ef7d; text-decoration: none;">${escapeHtml(cell.leaderPhone)}</a></div>` : ''}
                        <div><strong style="color: #64748b;"><i class="fa-solid fa-clock" style="color: #fb923c;"></i> Schedule:</strong> ${escapeHtml(cell.meetingSchedule || 'Sundays @ 5:00 PM')}</div>
                    </div>
                </div>

                <a href="${mapUrl}" target="_blank" rel="noopener noreferrer" style="height: 32px; background: rgba(251, 146, 60, 0.1); border: 1px solid rgba(251, 146, 60, 0.25); border-radius: 8px; color: #fb923c; font-size: 11px; font-weight: 700; text-decoration: none; display: flex; align-items: center; justify-content: center; gap: 6px; margin-top: 4px;">
                    <i class="fa-solid fa-map-location-dot"></i> Get Center Directions
                </a>
            </div>
        `;
    }).join('');
};

window.refreshClientSupportTimeline = function() {
    const container = document.getElementById("support-tickets-history");
    if (!container) return;

    const tickets = window._mySupportTickets || [];
    if (tickets.length === 0) {
        container.innerHTML = '<p style="font-size: 10px; color: #64748b; text-align: center; margin: 12px 0;">No support inquiries submitted yet.</p>';
        return;
    }

    container.innerHTML = tickets.map(t => {
        const timeStr = new Date(t.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
        const badgeColor = t.status === 'resolved' ? '#38ef7d' : '#f59e0b';
        const badgeBg = t.status === 'resolved' ? 'rgba(56, 239, 125, 0.15)' : 'rgba(245, 158, 11, 0.15)';
        const statusLabel = t.status === 'resolved' ? 'Resolved' : 'Under Review';

        return `
            <div style="background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 8px; padding: 8px 10px; display: flex; flex-direction: column; gap: 4px;">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span style="font-size: 11px; font-weight: 700; color: #ffffff;">${escapeHtml(t.issueType || 'General Inquiry')}</span>
                    <span style="font-size: 8.5px; font-weight: 800; color: ${badgeColor}; background: ${badgeBg}; padding: 2px 6px; border-radius: 4px; text-transform: uppercase;">${statusLabel}</span>
                </div>
                <p style="font-size: 10.5px; color: #cbd5e1; margin: 0; line-height: 1.3;">${escapeHtml(t.details || '')}</p>
                ${t.reply ? `
                    <div style="margin-top: 4px; background: rgba(56, 189, 248, 0.08); border-left: 2px solid #38bdf8; padding: 4px 6px; border-radius: 4px;">
                        <span style="font-size: 9px; font-weight: 700; color: #38bdf8; display: block;">Response from HQ Desk:</span>
                        <p style="font-size: 10px; color: #e2e8f0; margin: 0;">${escapeHtml(t.reply)}</p>
                    </div>
                ` : ''}
                <span style="font-size: 8.5px; color: #64748b; margin-top: 2px;">${timeStr}</span>
            </div>
        `;
    }).join('');
};

window.refreshClientGivingTimeline = function() {
    const container = document.getElementById("giving-tickets-history");
    if (!container) return;

    const txs = window._myGivingTransactions || [];
    if (txs.length === 0) {
        container.innerHTML = '<p style="font-size: 10px; color: #64748b; text-align: center; margin: 12px 0;">No contributions logged yet.</p>';
        return;
    }

    container.innerHTML = txs.map(t => {
        const timeStr = new Date(t.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
        const formattedAmt = typeof t.amount === 'number' ? `₦${t.amount.toLocaleString()}` : (t.amount || '₦0');

        return `
            <div style="background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 8px; padding: 8px 10px; display: flex; justify-content: space-between; align-items: center; gap: 8px;">
                <div style="display: flex; flex-direction: column; gap: 2px; min-width: 0;">
                    <span style="font-size: 11px; font-weight: 700; color: #ffffff;">${escapeHtml(t.type || t.category || 'Tithe & Offering')}</span>
                    <span style="font-size: 8.5px; color: #94a3b8;">${timeStr}</span>
                </div>
                <div style="text-align: right; flex-shrink: 0;">
                    <span style="font-size: 12px; font-weight: 800; color: #38ef7d; display: block;">${escapeHtml(formattedAmt)}</span>
                    <span style="font-size: 8px; font-weight: 700; color: #38ef7d; text-transform: uppercase;">Completed</span>
                </div>
            </div>
        `;
    }).join('');
};

window.submitSimulatedCardPayment = async function() {
    const btn = document.getElementById("pay-card-submit-btn");
    const amountInput = document.getElementById("giving-amount-input");
    const amount = parseInt(amountInput ? amountInput.value : 1000) || 1000;
    const categorySelect = document.getElementById("giving-category-select");
    const category = categorySelect ? categorySelect.value : "Tithe";

    if (btn) {
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Processing Secure Seed...';
        btn.disabled = true;
    }

    try {
        if (window.submitGivingRecord) {
            await window.submitGivingRecord({
                amount: amount,
                type: category,
                category: category,
                paymentMethod: 'card',
                status: 'completed',
                created_at: new Date().toISOString()
            });
        }

        setTimeout(() => {
            const checkoutScreen = document.getElementById("giving-checkout-screen");
            const successScreen = document.getElementById("giving-success-screen");
            if (checkoutScreen) checkoutScreen.style.display = "none";
            if (successScreen) successScreen.style.display = "flex";
            if (btn) {
                btn.innerHTML = '<i class="fa-solid fa-lock"></i> Authorize Seed Offering';
                btn.disabled = false;
            }
            if (window.refreshClientGivingTimeline) window.refreshClientGivingTimeline();
        }, 1200);
    } catch (err) {
        console.warn("[Giving] Simulated payment notice:", err);
        if (btn) {
            btn.innerHTML = '<i class="fa-solid fa-lock"></i> Authorize Seed Offering';
            btn.disabled = false;
        }
    }
};