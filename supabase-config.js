// ============================================================
// DCLM OSUN II — Supabase Core Integration Module
// Services: Supabase Client Auth + Realtime + Database
// ============================================================

import { createClient } from '@supabase/supabase-js';

// ── Check Env Variables & Require Configuration ──
const rawUrl = import.meta.env.VITE_SUPABASE_URL || 'https://tllrbrrvhslwcqioguxy.supabase.co';
const rawKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRsbHJicnJ2aHNsd2NxaW9ndXh5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEzODY0MzgsImV4cCI6MjA5Njk2MjQzOH0.qSPUCzF-sSEpDQhxrlR6oE0aHk9r9gbKI27B9NsCxCE';

if (!rawUrl || !rawKey || rawUrl.includes('your-project-id') || rawKey.includes('your-key-here')) {
    alert("⚠️ Missing Supabase Configuration!\n\nPlease configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your .env file.");
    throw new Error("Supabase credentials not configured.");
}

const isRealSupabase = true;
let supabase = null;

// Global Subscription Handles to prevent Temporal Dead Zone (TDZ) reference errors
let chatSubscription = null;
let reactionsSubscription = null;
let radioPresenceChannel = null;
const activeChannels = {};

function getFreshChannel(name) {
    if (activeChannels[name]) {
        try {
            supabase.removeChannel(activeChannels[name]);
        } catch (e) {
            console.warn(`[DCLM] Error removing channel ${name}:`, e);
        }
        delete activeChannels[name];
    }
    const ch = supabase.channel(name);
    activeChannels[name] = ch;
    return ch;
}

try {
    supabase = createClient(rawUrl, rawKey);
    console.log("[DCLM] Live Supabase Client successfully initialized!");
} catch (err) {
    console.error("[DCLM] Live Supabase init failed.", err);
    alert("❌ Failed to connect to Supabase: " + err.message);
    throw err;
}

// Global variable definitions/exposures
window.supabaseClientInstance = supabase;
window._isLocalMockDatabase = false;
window.currentUserState = window.currentUserState || {
    isLoggedIn: false,
    uid: null,
    isAdmin: false,
    firstName: "",
    lastName: "",
    phone: "",
    region: "",
    group: "",
    profileImage: "/dclm logo.png"
};

// ── Helper to compress profile images (Base64 under 200KB) ──
function compressImage(file) {
    const defaultAvatar = "/dclm logo.png";
    if (!file) return Promise.resolve(defaultAvatar);
    return new Promise((resolve) => {
        let finished = false;
        const timer = setTimeout(() => {
            if (!finished) {
                finished = true;
                console.warn("[DCLM] Image compression timed out. Using default avatar.");
                resolve(defaultAvatar);
            }
        }, 4000);

        try {
            const reader = new FileReader();
            reader.onerror = function () {
                if (finished) return;
                finished = true;
                clearTimeout(timer);
                resolve(defaultAvatar);
            };
            reader.onload = function (e) {
                const img = new Image();
                img.onerror = function () {
                    if (finished) return;
                    finished = true;
                    clearTimeout(timer);
                    resolve(defaultAvatar);
                };
                img.onload = function () {
                    if (finished) return;
                    finished = true;
                    clearTimeout(timer);
                    try {
                        const canvas = document.createElement("canvas");
                        const MAX_SIZE = 200;
                        let width = img.width || 200;
                        let height = img.height || 200;

                        if (width > height) {
                            if (width > MAX_SIZE) { height = Math.round(height * MAX_SIZE / width); width = MAX_SIZE; }
                        } else {
                            if (height > MAX_SIZE) { width = Math.round(width * MAX_SIZE / height); height = MAX_SIZE; }
                        }

                        canvas.width = width;
                        canvas.height = height;
                        const ctx = canvas.getContext("2d");
                        ctx.drawImage(img, 0, 0, width, height);
                        const webp = canvas.toDataURL("image/webp", 0.68);
                        resolve(webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", 0.65));
                    } catch (err) {
                        resolve(defaultAvatar);
                    }
                };
                img.src = e.target.result;
            };
            reader.readAsDataURL(file);
        } catch (err) {
            clearTimeout(timer);
            resolve(defaultAvatar);
        }
    });
}

// ── Helper to compress banner images (Base64 under 1MB) ──
function compressBannerImage(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = function (e) {
            const img = new Image();
            img.onload = function () {
                const canvas = document.createElement("canvas");
                const MAX_W = 960;
                let w = img.width;
                let h = img.height;
                if (w > MAX_W) { h = Math.round(h * MAX_W / w); w = MAX_W; }
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext("2d");
                ctx.drawImage(img, 0, 0, w, h);
                const webp = canvas.toDataURL("image/webp", 0.70);
                resolve(webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", 0.68));
            };
            img.onerror = reject;
            img.src = e.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

// ── Robust HTML & JS string escaping to prevent XSS injection ──
function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}
if (!window.escapeHtml) window.escapeHtml = escapeHtml;

// ── Helper to compress audio files (downsamples to optimized 22kHz mono for fast 1s downloads) ──
async function compressAudioFile(file, maxTargetMB = 2.0) {
    return new Promise(async (resolve, reject) => {
        try {
            const originalSizeMB = (file.size / (1024 * 1024)).toFixed(2);
            console.log(`[Audio Compressor] Original file: ${file.name} (${originalSizeMB} MB)`);

            // If file is already tiny (< 700KB), read directly
            if (file.size <= 700 * 1024) {
                const reader = new FileReader();
                reader.onload = (e) => resolve({
                    dataUrl: e.target.result,
                    duration: 180,
                    sizeMB: originalSizeMB
                });
                reader.onerror = reject;
                reader.readAsDataURL(file);
                return;
            }

            const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            const arrayBuffer = await file.arrayBuffer();
            const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
            const duration = Math.round(audioBuffer.duration) || 180;

            // Target audio encoding at 22050Hz mono for speech/choir clarity while cutting size by ~80%
            const targetSampleRate = 22050;
            const offlineCtx = new OfflineAudioContext(1, Math.ceil(duration * targetSampleRate), targetSampleRate);
            
            const source = offlineCtx.createBufferSource();
            source.buffer = audioBuffer;
            source.connect(offlineCtx.destination);
            source.start(0);

            const renderedBuffer = await offlineCtx.startRendering();
            audioCtx.close();

            // Encode to compact 16-bit WAV Blob
            const wavBlob = audioBufferToWavBlob(renderedBuffer);
            const compressedSizeMB = (wavBlob.size / (1024 * 1024)).toFixed(2);
            console.log(`[Audio Compressor] Compressed to ${targetSampleRate}Hz: ${compressedSizeMB} MB (Duration: ${duration}s)`);

            const reader = new FileReader();
            reader.onload = (e) => {
                resolve({
                    dataUrl: e.target.result,
                    duration: duration,
                    sizeMB: compressedSizeMB
                });
            };
            reader.onerror = reject;
            reader.readAsDataURL(wavBlob);
        } catch (err) {
            console.warn("[Audio Compressor] Compression fallback to standard reader:", err);
            const reader = new FileReader();
            reader.onload = (e) => resolve({
                dataUrl: e.target.result,
                duration: 180,
                sizeMB: (file.size / (1024 * 1024)).toFixed(2)
            });
            reader.onerror = reject;
            reader.readAsDataURL(file);
        }
    });
}

function audioBufferToWavBlob(buffer) {
    const numChannels = 1;
    const sampleRate = buffer.sampleRate;
    const bitDepth = 16;
    
    const channelData = buffer.getChannelData(0);
    const dataLength = channelData.length * (bitDepth / 8);
    const headerLength = 44;
    const totalLength = headerLength + dataLength;
    
    const arrayBuffer = new ArrayBuffer(totalLength);
    const view = new DataView(arrayBuffer);
    
    writeWavString(view, 0, 'RIFF');
    view.setUint32(4, 36 + dataLength, true);
    writeWavString(view, 8, 'WAVE');
    
    writeWavString(view, 12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * numChannels * (bitDepth / 8), true);
    view.setUint16(32, numChannels * (bitDepth / 8), true);
    view.setUint16(34, bitDepth, true);
    
    writeWavString(view, 36, 'data');
    view.setUint32(40, dataLength, true);
    
    let offset = 44;
    for (let i = 0; i < channelData.length; i++, offset += 2) {
        let sample = Math.max(-1, Math.min(1, channelData[i]));
        sample = sample < 0 ? sample * 0x8000 : sample * 0x7FFF;
        view.setInt16(offset, sample, true);
    }
    
    return new Blob([view], { type: 'audio/wav' });
}

function writeWavString(view, offset, string) {
    for (let i = 0; i < string.length; i++) {
        view.setUint8(offset + i, string.charCodeAt(i));
    }
}

// ── Phone validation helper formats ──
function getPhoneFormats(phoneVal) {
    if (!phoneVal) return [];
    let clean = phoneVal.trim();
    let cleanDigits = clean.replace(/\D/g, '');
    
    // Support 10-digit numbers without leading 0 (e.g. 8105742618 -> 08105742618)
    if (cleanDigits.length === 10 && (cleanDigits.startsWith('7') || cleanDigits.startsWith('8') || cleanDigits.startsWith('9'))) {
        cleanDigits = '0' + cleanDigits;
    }
    
    const formats = [clean, cleanDigits];
    
    // Support common phone lookups (e.g. 080... vs 23480... vs 80...)
    if (cleanDigits.startsWith('0') && cleanDigits.length > 1) {
        formats.push(cleanDigits.substring(1));
        formats.push('234' + cleanDigits.substring(1));
        formats.push('+234' + cleanDigits.substring(1));
    } else if (cleanDigits.startsWith('234') && cleanDigits.length > 3) {
        formats.push(cleanDigits.substring(3));
        formats.push('0' + cleanDigits.substring(3));
        formats.push('+' + cleanDigits);
    }
    return [...new Set(formats)];
}

// Helper: Timeout wrapper for database queries to prevent UI hanging
function withTimeout(promise, ms = 5000, errorMsg = "Network timeout") {
    return Promise.race([
        promise,
        new Promise((_, reject) => setTimeout(() => reject(new Error(errorMsg)), ms))
    ]);
}

// ── Auth Handling & Boot Sequence ──
let activeSessionUserId = null;
const anonSessionId = localStorage.getItem('dclm_anon_uid') || crypto.randomUUID();
localStorage.setItem('dclm_anon_uid', anonSessionId);

async function checkUserSession() {
    const loggedInUid = localStorage.getItem('dclm_logged_in_uid');
    const cachedProfileRaw = localStorage.getItem('dclm_cached_user_profile');
    
    // 1. Instant 0ms Local Storage account restoration
    if (cachedProfileRaw) {
        try {
            const cachedProfile = JSON.parse(cachedProfileRaw);
            if (cachedProfile && cachedProfile.firstName) {
                const uidToUse = loggedInUid || cachedProfile.uid || anonSessionId;
                activeSessionUserId = uidToUse;
                restoreProfileToState(cachedProfile, uidToUse);
                console.log("[DCLM] ⚡ Instant account loaded from local storage cache:", cachedProfile.firstName);
            }
        } catch (e) {
            console.warn("[DCLM] Cached profile parse error:", e);
        }
    }

    if (loggedInUid) {
        activeSessionUserId = loggedInUid;
        initializeBannersSync();
        initializeRealtimeSettingsSync();
        if (window.initRadioPlaylist) window.initRadioPlaylist();
        await loadUserProfile(loggedInUid);
    } else {
        fallbackAnonSession();
    }
}

const _syncedFeatureScopes = new Set();
window.ensureSupabaseScope = function(scope) {
    if (!scope || _syncedFeatureScopes.has(scope)) return;
    _syncedFeatureScopes.add(scope);

    if (scope === 'live') {
        initializeLiveChatSyncBridge();
        initializeLiveReactionsSyncBridge();
        initializeVideoPresenceSync();
    } else if (scope === 'library' || scope === 'search') {
        initializeOutlinesSync();
        if (window.refreshAdminMediaCatalog) window.refreshAdminMediaCatalog();
    } else if (scope === 'departments') {
        initializeWorkforceSyncBridges();
    } else if (scope === 'cells') {
        initializeCellsSyncBridges();
    } else if (scope === 'account') {
        initializeSupportSyncBridges();
        initializeGivingSyncBridges();
    }
};

function fallbackAnonSession() {
    activeSessionUserId = anonSessionId;
    window._pendingFirebaseUID = anonSessionId;
    
    window.currentUserState = window.currentUserState || {};
    window.currentUserState.isLoggedIn = false;
    window.currentUserState.uid = anonSessionId;
    window.currentUserState.isAdmin = false;
    window.currentUserState.firstName = "";
    window.currentUserState.lastName = "";
    window.currentUserState.phone = "";
    window.currentUserState.region = "";
    window.currentUserState.group = "";
    window.currentUserState.profileImage = "/dclm logo.png";

    if (window.evaluateAppGatewayLock) window.evaluateAppGatewayLock();
    
    // Critical Home + Radio boot syncs only (other channels/tables load on demand)
    initializeRealtimeSettingsSync();
    initializePresenceSync();
    initializeBannersSync();
    if (window.initRadioPlaylist) window.initRadioPlaylist();
}

async function loadUserProfile(userId) {
    try {
        const { data, error } = await withTimeout(
            supabase.from('users').select('*').eq('id', userId).maybeSingle(),
            5000,
            "Profile verification timeout"
        );
        if (error) throw error;
        if (data) {
            const profile = {
                firstName: data.first_name,
                lastName: data.last_name,
                phone: data.phone,
                region: data.region,
                group: data.group_name,
                profileImage: data.profile_image,
                isAdmin: data.is_admin,
                role: data.role,
                uid: userId
            };
            restoreProfileToState(profile, userId);
            localStorage.setItem('dclm_cached_user_profile', JSON.stringify(profile));
            localStorage.setItem('dclm_logged_in_uid', userId);
        }
    } catch (err) {
        console.warn("[DCLM] Profile sync warning (retaining offline session):", err.message);
        // Do NOT log out user on network drop/timeout!
    }
    
    initializeRealtimeSettingsSync();
    initializePresenceSync();
    initializeBannersSync();
}

window.logoutUser = function() {
    localStorage.removeItem('dclm_logged_in_uid');
    localStorage.removeItem('dclm_cached_user_profile');
    activeSessionUserId = anonSessionId;
    
    window.currentUserState = window.currentUserState || {};
    window.currentUserState.isLoggedIn = false;
    window.currentUserState.isAdmin = false;
    window.currentUserState.firstName = "";
    window.currentUserState.lastName = "";
    window.currentUserState.phone = "";
    window.currentUserState.region = "";
    window.currentUserState.group = "";
    window.currentUserState.profileImage = "/dclm logo.png";
    
    localStorage.setItem("dclm_logout_redirect", "true");
    window.location.reload();
};

function restoreProfileToState(profile, userId) {
    window.currentUserState = window.currentUserState || {};
    window.currentUserState.isLoggedIn = true;
    window.currentUserState.uid = userId;
    window.currentUserState.isAdmin = profile.isAdmin || false;
    window.currentUserState.firstName = profile.firstName || "";
    window.currentUserState.lastName = profile.lastName || "";
    window.currentUserState.phone = profile.phone || "";
    window.currentUserState.region = profile.region || "";
    window.currentUserState.group = profile.group || "";
    window.currentUserState.profileImage = profile.profileImage || "/dclm logo.png";

    try {
        localStorage.setItem('dclm_cached_user_profile', JSON.stringify({
            firstName: window.currentUserState.firstName,
            lastName: window.currentUserState.lastName,
            phone: window.currentUserState.phone,
            region: window.currentUserState.region,
            group: window.currentUserState.group,
            profileImage: window.currentUserState.profileImage,
            isAdmin: window.currentUserState.isAdmin,
            uid: userId
        }));
        localStorage.setItem('dclm_logged_in_uid', userId);
    } catch (e) {}

    if (window.evaluateAppGatewayLock) window.evaluateAppGatewayLock();
    console.log(`[DCLM] Session Restored: ${profile.firstName} (${profile.isAdmin ? 'Admin' : 'Member'})`);
}

// Boot setup moved to end of file to prevent premature execution errors

// Auth UI display trigger
window.showAuthOverlay = function() {
    const authScreen = document.getElementById("auth-screen");
    if (authScreen) authScreen.classList.add("active");
};

// ── Registration (Sign Up) ──
window.handleUserSignup = async function (event) {
    event.preventDefault();
    const submitBtn = event.target.querySelector(".auth-submit-btn");
    if (submitBtn) {
        submitBtn.textContent = "Creating Account...";
        submitBtn.disabled = true;
    }

    try {
        const firstName = (document.getElementById("reg-firstname")?.value || "").trim();
        const lastName = (document.getElementById("reg-lastname")?.value || "").trim();
        const region = document.getElementById("reg-region")?.value || "";
        const group = (document.getElementById("reg-group")?.value || "").trim();
        const avatarFile = document.getElementById("reg-avatar")?.files?.[0];

        // Safe phone extraction (check hidden normalized field, then fallback to visible input)
        const phoneInputEl = document.getElementById("reg-phone-input");
        const hiddenPhoneEl = document.getElementById("reg-phone");
        let phoneVal = (hiddenPhoneEl?.value || phoneInputEl?.value || "").trim();

        if (!phoneVal) {
            alert("❌ Please enter your phone number.");
            return;
        }

        // Auto-normalize phone if user entered local format (e.g. 080... or 80...)
        if (!phoneVal.startsWith('+')) {
            const cleanDigits = phoneVal.replace(/\D/g, '');
            const rawDigits = cleanDigits.startsWith('0') ? cleanDigits.substring(1) : cleanDigits;
            phoneVal = `+234${rawDigits}`;
        }

        if (!firstName || !lastName) {
            alert("❌ Please enter your First and Last name.");
            return;
        }

        if (!region) {
            alert("❌ Please select your Region in Osun State II.");
            return;
        }

        if (!group) {
            alert("❌ Please enter your District / Group.");
            return;
        }

        let avatarBase64 = "/dclm logo.png";
        if (avatarFile) {
            avatarBase64 = await compressImage(avatarFile);
        }

        const isAdmin = false;
        const role = 'member';

        const currentUid = activeSessionUserId || anonSessionId || crypto.randomUUID();
        const profile = {
            firstName,
            lastName,
            phone: phoneVal,
            region,
            group,
            profileImage: avatarBase64,
            isAdmin,
            role,
            uid: currentUid
        };

        const { error: upsertError } = await supabase.from('users').upsert({
            id: currentUid,
            first_name: firstName,
            last_name: lastName,
            phone: phoneVal,
            region,
            group_name: group,
            profile_image: avatarBase64,
            is_admin: isAdmin,
            role: role
        });
        if (upsertError) throw upsertError;

        localStorage.setItem('dclm_logged_in_uid', currentUid);
        activeSessionUserId = currentUid;

        restoreProfileToState(profile, currentUid);
        alert(`🎉 Registration successful! Welcome to the fellowship, ${firstName}.`);
        
        const authScreen = document.getElementById("auth-screen");
        if (authScreen) authScreen.classList.remove("active");

    } catch (error) {
        console.error("[DCLM] Registration error:", error);
        alert(`❌ Registration failed: ${error.message || error}`);
    } finally {
        if (submitBtn) {
            submitBtn.innerHTML = "Complete Registration";
            submitBtn.disabled = false;
        }
    }
};

// ── Phone Sign In (Login) ──
window.handleUserLogin = async function (event) {
    event.preventDefault();
    const phoneInput = document.getElementById("login-phone");
    const phoneVal = phoneInput ? phoneInput.value.trim() : "";
    const submitBtn = event.target.querySelector(".auth-submit-btn");

    if (!phoneVal) {
        alert("Please enter your registered phone number.");
        return;
    }

    submitBtn.textContent = "Verifying Account...";
    submitBtn.disabled = true;

    try {
        let matchedProfile = null;
        let oldUid = null;

        const formats = getPhoneFormats(phoneVal);

        try {
            const { data, error } = await withTimeout(
                supabase.from('users').select('*').in('phone', formats).maybeSingle(),
                6000,
                "Connection timeout"
            );
            if (error) throw error;
            if (data) {
                matchedProfile = {
                    firstName: data.first_name,
                    lastName: data.last_name,
                    phone: data.phone,
                    region: data.region,
                    group: data.group_name,
                    profileImage: data.profile_image,
                    isAdmin: data.is_admin,
                    role: data.role
                };
                oldUid = data.id;
            }
        } catch (netErr) {
            console.warn("[DCLM] Network query error/timeout on login:", netErr.message);
            // Check if phone matches locally cached profile
            const cachedRaw = localStorage.getItem('dclm_cached_user_profile');
            if (cachedRaw) {
                try {
                    const cached = JSON.parse(cachedRaw);
                    if (cached && formats.some(f => cached.phone && (cached.phone === f || cached.phone.includes(f)))) {
                        matchedProfile = cached;
                        oldUid = cached.uid || localStorage.getItem('dclm_logged_in_uid') || anonSessionId;
                        console.log("[DCLM] Restoring login from cached profile offline!");
                    }
                } catch (e) {}
            }
            if (!matchedProfile) {
                throw new Error("Unable to connect to church database. Please check your internet connection and try again.");
            }
        }

        if (!matchedProfile) {
            alert("❌ The entered phone number is not registered on this platform.\n\nPlease check the number and try again, or create a new account.");
            submitBtn.innerHTML = '<i class="fa-solid fa-right-to-bracket"></i> Sign In to Account';
            submitBtn.disabled = false;
            return;
        }

        // Save login session using the persistent ID from the database
        localStorage.setItem('dclm_logged_in_uid', oldUid);
        localStorage.setItem('dclm_cached_user_profile', JSON.stringify({ ...matchedProfile, uid: oldUid }));
        activeSessionUserId = oldUid;

        restoreProfileToState(matchedProfile, oldUid);
        alert(`🎉 Welcome back, ${matchedProfile.firstName}! Your online fellowship access has been restored.`);
        
        const authScreen = document.getElementById("auth-screen");
        if (authScreen) authScreen.classList.remove("active");

    } catch (err) {
        console.error("[DCLM] Login error:", err);
        alert(`❌ ${err.message || "Authentication failed. Please check network."}`);
    } finally {
        submitBtn.innerHTML = '<i class="fa-solid fa-right-to-bracket"></i> Sign In to Account';
        submitBtn.disabled = false;
    }
};



// ── Realtime Settings Sync ──
let _realtimeSettingsSyncStarted = false;
window._liveVideoSettings = { videoUrl: '', announcement: '' };
window._liveAudioSettings = { audioUrl: '', announcement: '' };

let _liveAudioLastUpdatedSeen = null;
async function refreshLiveAudioSettingsFromServer(forceApply = false) {
    try {
        if (!forceApply && _liveAudioLastUpdatedSeen !== null) {
            const { data: metaRow } = await supabase
                .from('app_settings')
                .select('last_updated')
                .eq('key', 'live_audio')
                .maybeSingle();
            if (!metaRow || metaRow.last_updated === _liveAudioLastUpdatedSeen) {
                return;
            }
        }
        const { data } = await supabase
            .from('app_settings')
            .select('value, last_updated')
            .eq('key', 'live_audio')
            .maybeSingle();
        if (!data?.value) return;
        _liveAudioLastUpdatedSeen = data.last_updated || data.value?.lastUpdated || null;
        const prev = window._liveAudioSettings || {};
        const next = data.value;
        const changed = forceApply ||
            prev.lastUpdated !== next.lastUpdated ||
            prev.audioUrl !== next.audioUrl ||
            Boolean(prev.isLive) !== Boolean(next.isLive) ||
            (prev.title || '') !== (next.title || '') ||
            (prev.bannerUrl || '') !== (next.bannerUrl || '');
        if (changed) {
            applyAudioSettingsUI(next);
        }
    } catch (_) {}
}

function initializeRealtimeSettingsSync() {
        if (_realtimeSettingsSyncStarted) return;
        _realtimeSettingsSyncStarted = true;
    
        // Fetch initial video
        supabase.from('app_settings').select('*').eq('key', 'live_video').maybeSingle().then(({ data }) => {
            if (data?.value) {
                applyVideoSettingsUI(data.value);
            }
        });

        // Fetch initial live chat lock config
        supabase.from('app_settings').select('*').eq('key', 'live_chat_config').maybeSingle().then(({ data }) => {
            applyLiveChatConfigUI(data?.value || { locked: false });
        });
        
        // Fetch initial audio
        refreshLiveAudioSettingsFromServer(true);
        
        // Subscribe
        getFreshChannel('app_settings_sync')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'app_settings' }, payload => {
                if (payload.new?.key === 'live_video' && payload.new?.value) {
                    applyVideoSettingsUI(payload.new.value);
                }
                if (payload.new?.key === 'live_audio' && payload.new?.value) {
                    applyAudioSettingsUI(payload.new.value);
                }
                if (payload.new?.key === 'live_chat_config' && payload.new?.value) {
                    applyLiveChatConfigUI(payload.new.value);
                }
            })
            .subscribe();

        // Lightweight metadata-first safety poll (45s) saves Supabase DB egress while catching rare missed Realtime events
        let _liveVideoLastUpdatedSeen = null;
        if (!window._liveAudioSyncInterval) {
            window._liveAudioSyncInterval = setInterval(async () => {
                if (document.visibilityState === 'hidden') return;
                refreshLiveAudioSettingsFromServer(false);
                try {
                    const { data: vMeta } = await supabase
                        .from('app_settings')
                        .select('last_updated')
                        .eq('key', 'live_video')
                        .maybeSingle();
                    if (!vMeta || vMeta.last_updated === _liveVideoLastUpdatedSeen) return;
                    const { data } = await supabase
                        .from('app_settings')
                        .select('value, last_updated')
                        .eq('key', 'live_video')
                        .maybeSingle();
                    if (data?.value) {
                        _liveVideoLastUpdatedSeen = data.last_updated || null;
                        applyVideoSettingsUI(data.value);
                    }
                } catch (_) {}
            }, 45000);
        }
    
}

function applyLiveChatConfigUI(cfg) {
    const config = cfg && typeof cfg === 'object' ? cfg : { locked: false };
    window._liveChatConfig = config;
    const locked = Boolean(config.locked);

    const badge = document.getElementById("chat-lock-status-badge");
    if (badge) badge.style.display = locked ? "inline-flex" : "none";

    const notice = document.getElementById("chat-locked-notice");
    if (notice) {
        notice.style.display = locked ? "block" : "none";
        if (config.lockedMessage) {
            notice.innerHTML = `<i class="fa-solid fa-lock"></i> ${escapeHtml(config.lockedMessage)}`;
        }
    }

    const quickBadges = document.getElementById("chat-quick-badges");
    if (quickBadges) {
        quickBadges.querySelectorAll("button").forEach((b) => { b.disabled = locked; });
        quickBadges.style.opacity = locked ? "0.45" : "1";
        quickBadges.style.pointerEvents = locked ? "none" : "auto";
    }

    const input = document.getElementById("chat-input-field");
    if (input) {
        input.disabled = locked;
        input.placeholder = locked ? "Comments locked by Admin" : "Say something edifying...";
    }

    const form = document.getElementById("live-chat-form");
    if (form) {
        const sendBtn = form.querySelector("button[type='submit']");
        if (sendBtn) sendBtn.disabled = locked;
    }
}
window.applyLiveChatConfigUI = applyLiveChatConfigUI;

function applyVideoSettingsUI(value) {
    const settings = value && typeof value === 'object' ? value : {};
    window._liveVideoSettings = settings;
    const isConfiguredLive = Boolean(
        settings?.videoUrl &&
        String(settings.videoUrl).trim().length > 0 &&
        settings?.isLive !== false &&
        settings?.sourceMode !== 'offline'
    );

    const titleEl = document.getElementById("stream-broadcast-title");
    if (titleEl) {
        titleEl.textContent = isConfiguredLive
            ? (settings?.title || "DCLM Osun State II Live Broadcast")
            : "DCLM Osun State II Live Broadcast";
    }

    // Update live announcement text
    const annBox = document.getElementById("stream-announcement-text");
    if (annBox && settings?.announcement !== undefined) {
        annBox.textContent = settings.announcement || "";
    }

    // Refresh live-stream player if on stream page
    if (window.initializeLiveVideoPlayer) {
        window.initializeLiveVideoPlayer(isConfiguredLive ? settings.videoUrl : "", settings);
    }
}

function isLiveStreamUrl(url) {
    if (!url || typeof url !== 'string') return false;
    const lower = url.toLowerCase();
    return lower.includes('/live') || lower.includes('lhr.life') || lower.includes(':8001') || lower.includes(':8000') || lower.includes('icecast') || lower.includes('butt') || lower.includes('zeno.fm') || lower.includes('.m3u8') || lower.includes('trycloudflare.com') || lower.includes('cloudflare');
}
window.isLiveStreamUrl = isLiveStreamUrl;

function applyAudioSettingsUI(value) {
    window._liveAudioSettings = value || { audioUrl: '', isLive: false };
    const isLive = Boolean(value?.audioUrl && value?.audioUrl.trim().length > 0 && value?.isLive === true);
    
    // Update live banner & flyer image in radio UI
    if (window.updateRadioFlyerBanner) {
        window.updateRadioFlyerBanner(isLive ? (value?.bannerUrl || '') : '', isLive);
    }
    const liveStatusBanner = document.getElementById("radio-live-status-banner");
    if (liveStatusBanner) {
        if (isLive) {
            liveStatusBanner.style.display = "flex";
            liveStatusBanner.innerHTML = `<i class="fa-solid fa-signal live-pulse-badge" style="color: #c084fc;"></i> <span>LIVE STREAM SYNCHRONIZED</span>`;
        } else {
            liveStatusBanner.style.display = "none";
        }
    }
    
    const player = document.getElementById("global-radio-player");
    const currentSrc = player ? (player.src || player.originalSrc || '') : '';
    const isCurrentlyLiveUrl = isLiveStreamUrl(currentSrc);

    // If live stream went offline AND player is attached to live stream: force socket abort & switch to 24/7 playlist
    if (!isLive && isCurrentlyLiveUrl) {
        console.log("[DCLM Radio] Live broadcast ended — closing live stream socket & resuming 24/7 playlist.");
        if (window.stopLiveAudioEngine) window.stopLiveAudioEngine();
        if (player) {
            player.pause();
            player.removeAttribute('src');
            player.load();
            player.currentPlayingTrackId = null;
            window.currentPlayingTrackId = null;
        }
        if (window.resumeVirtualPlaylist) {
            window.resumeVirtualPlaylist();
        }
    } else if (isLive) {
        const liveUrl = (value.audioUrl || '').trim();
        const cleanLiveUrl = liveUrl.split('?')[0];
        const liveEngineUrl = (window._liveAudioEngine?.httpUrl || '').split('?')[0];
        const activeTargetSrc = currentSrc || liveEngineUrl;
        const isAlreadyPlayingThisLive = (activeTargetSrc.includes(cleanLiveUrl) || (liveEngineUrl && liveEngineUrl === cleanLiveUrl)) && !player.paused;

        // Switch immediately if listener is on Radio OR an older Live URL (e.g. studio tunnel reconnected), never interrupting Library/Playlist
        const isOnDemand = player?.playbackMode === 'library' || window.currentPlaybackMode === 'library' || player?.playbackMode === 'playlist' || window.currentPlaybackMode === 'playlist';
        const isBroadcastMode = !isOnDemand && (player?.playbackMode === 'radio' || window.currentPlaybackMode === 'radio' || player?.playbackMode === 'live' || window.currentPlaybackMode === 'live' || !player?.playbackMode);
        if (!isAlreadyPlayingThisLive && (window.isAudioPlaying || (player && !player.paused)) && isBroadcastMode) {
            console.log("[DCLM Radio] 🔴 Live broadcast online/updated! Seamlessly transitioning active radio listener to live stream:", liveUrl);
            window._forceLiveReconnect = true;
            if (window.playAudioStream) {
                window.playAudioStream(liveUrl, value.title || "DCLM OSUN II LIVE BROADCAST", value.speaker || "Osun State HQ Pulpit", 'live', 'live');
            } else if (window.syncPlayerWithGlobalBroadcast) {
                window.syncPlayerWithGlobalBroadcast(true);
            }
            return;
        }
    }

    // Update UI labels cleanly without interrupting ongoing playback
    if (window.syncPlayerWithGlobalBroadcast) {
        window.syncPlayerWithGlobalBroadcast(false);
    }
}

// ── Continuous Safety Watchdog for Live Audio Socket Enforcement ──
setInterval(() => {
    const player = document.getElementById("global-radio-player");
    if (!player) return;
    if (document.hidden && !window.isAudioPlaying && player.paused) return;

    // Do NOT interrupt on-demand Library resource or Playlist track playback!
    const isOnDemand = window.currentPlaybackMode === 'library' || player.playbackMode === 'library' || window.currentPlaybackMode === 'playlist' || player.playbackMode === 'playlist';
    if (isOnDemand) {
        return;
    }

    const liveAudio = window._liveAudioSettings;
    const isLive = Boolean(liveAudio?.audioUrl && liveAudio?.audioUrl.trim().length > 0 && liveAudio?.isLive === true);

    if (!isLive) {
        const currentSrc = player.src || player.originalSrc || '';
        const isLiveAttached = isLiveStreamUrl(currentSrc, player.currentPlayingTrackId) || Boolean(window._liveAudioEngine?.active);
        if (isLiveAttached) {
            console.warn("[DCLM Watchdog] 🚨 Live stream socket active while broadcast is OFFLINE! Force disconnecting socket and switching to 24/7 playlist.");
            if (window.stopLiveAudioEngine) window.stopLiveAudioEngine();
            player.pause();
            player.removeAttribute('src');
            player.load();
            player.currentPlayingTrackId = null;
            window.currentPlayingTrackId = null;
            if (window.resumeVirtualPlaylist) {
                window.resumeVirtualPlaylist();
            }
        }
    } else {
        // Live stream is ONLINE: If user is actively listening to radio or outdated live feed, ensure player is attached to latest live stream!
        const liveUrl = (liveAudio.audioUrl || '').trim();
        const cleanLiveUrl = liveUrl.split('?')[0];
        const currentSrc = player.src || player.originalSrc || '';
        const liveEngineUrl = (window._liveAudioEngine?.httpUrl || '').split('?')[0];
        const isAttachedToLive = (isLiveStreamUrl(currentSrc) && currentSrc.includes(cleanLiveUrl)) || (window._liveAudioEngine?.active && liveEngineUrl === cleanLiveUrl);
        const isBroadcastMode = (player?.playbackMode === 'radio' || window.currentPlaybackMode === 'radio' || player?.playbackMode === 'live' || window.currentPlaybackMode === 'live') && !isOnDemand;
        if ((window.isAudioPlaying || !player.paused) && !isAttachedToLive && isBroadcastMode) {
            console.log("[DCLM Watchdog] 🔴 Live broadcast online/changed. Transitioning to latest live stream...");
            window._forceLiveReconnect = true;
            if (window.playAudioStream) {
                window.playAudioStream(liveUrl, liveAudio.title || "DCLM OSUN II LIVE BROADCAST", liveAudio.speaker || "Osun State HQ Pulpit", 'live', 'live');
            } else if (window.syncPlayerWithGlobalBroadcast) {
                window.syncPlayerWithGlobalBroadcast(true);
            }
        }
    }
}, 4000);

// ── Live Chat Sync & Posting ──

function initializeLiveChatSyncBridge() {
    const chatBox = document.getElementById("chat-messages-box");
    if (!chatBox) return;

    
        // Fetch latest 50
        supabase.from('live_chat_messages').select('*').order('timestamp', { ascending: false }).limit(50).then(({ data }) => {
            if (data) {
                chatBox.innerHTML = `
                    <div class="system-message">Welcome to the DCLM Osun State II live stream channel. Keep conversations edifying and Christ-centered.</div>
                `;
                const messages = data.map(row => ({
                    id: row.id,
                    senderName: row.sender_name || row.username || 'Guest',
                    messageText: row.message_text || row.text || '',
                    location: row.location || 'Osun II',
                    isAdmin: row.is_admin || row.role === 'admin'
                })).reverse();

                messages.forEach(msg => {
                    appendChatBubbleUI(msg.senderName, msg.messageText, msg.location, msg.isAdmin, msg.id);
                });
                chatBox.scrollTo({ top: chatBox.scrollHeight, behavior: "smooth" });
            }
        });

        // Subscribe to inserts & admin deletions
        chatSubscription = getFreshChannel('public:live_chat_messages')
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'live_chat_messages' }, payload => {
                const row = payload.new;
                appendChatBubbleUI(
                    row.sender_name || row.username || 'Guest',
                    row.message_text || row.text || '',
                    row.location || 'Osun II',
                    row.is_admin || row.role === 'admin',
                    row.id
                );
                chatBox.scrollTo({ top: chatBox.scrollHeight, behavior: "smooth" });
            })
            .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'live_chat_messages' }, payload => {
                const delId = payload.old?.id;
                if (delId !== undefined && delId !== null) {
                    const el = document.getElementById("chat-msg-" + delId);
                    if (el) el.remove();
                } else {
                    const existing = chatBox.querySelectorAll(".chat-bubble");
                    existing.forEach((b) => b.remove());
                }
            })
            .subscribe();
    
}

function appendChatBubbleUI(senderName, messageText, location = "", isAdmin = false, docId = "") {
    const chatBox = document.getElementById("chat-messages-box");
    if (!chatBox) return;
    if (docId && document.getElementById("chat-msg-" + docId)) return;

    const bubble = document.createElement("div");
    bubble.className = "chat-bubble" + (isAdmin ? " admin-bubble" : "");
    bubble.id = "chat-msg-" + docId;

    const locTag = location ? ` <span class="bubble-location">• ${escapeHtml(location)}</span>` : '';
    const adminTag = isAdmin ? ` <span class="bubble-admin-badge"><i class="fa-solid fa-shield-halved"></i> Admin</span>` : '';

    bubble.innerHTML = `
        <div class="bubble-meta">
            <span class="bubble-sender">${escapeHtml(senderName)}</span>
            ${locTag}
            ${adminTag}
        </div>
        <div class="bubble-body">${escapeHtml(messageText)}</div>
    `;

    chatBox.appendChild(bubble);
    // Cap retained live-chat DOM bubbles at 50 to prevent low-RAM memory bloat
    while (chatBox.children.length > 50) {
        const firstNonSystem = chatBox.children[0]?.classList?.contains("system-message")
            ? chatBox.children[1]
            : chatBox.children[0];
        if (!firstNonSystem) break;
        chatBox.removeChild(firstNonSystem);
    }
}

window.sendLiveChatMessage = async function(text) {
    if (!text.trim()) return;
    if (window._liveChatConfig?.locked === true) {
        applyLiveChatConfigUI(window._liveChatConfig);
        return;
    }

    let senderName = "Guest User";
    let location = "Osun II";
    let isAdmin = false;
    let role = 'member';

    if (window.currentUserState && window.currentUserState.isLoggedIn) {
        senderName = `${window.currentUserState.firstName} ${window.currentUserState.lastName}`;
        location = window.currentUserState.region || "Osun II";
        isAdmin = window.currentUserState.isAdmin || false;
        role = window.currentUserState.isAdmin ? 'admin' : 'member';
    }

    try {
        
            const { error } = await supabase.from('live_chat_messages').insert({
                user_id: window.currentUserState.isLoggedIn ? activeSessionUserId : null,
                username: senderName,
                text: text.trim(),
                role: role,
                sender_name: senderName,
                message_text: text.trim(),
                location: location,
                is_admin: isAdmin
            });
            if (error) throw error;
        
    } catch (err) {
        console.error("[DCLM] Send chat failed:", err);
    }
};

// ── Live Reactions (Exploding Emojis) ──

// Particle animation dispatcher for floating emojis on chat and video screen
window.triggerEmojiExplosion = function(emoji) {
    if (!emoji) return;

    // 1. Live Chat floating emoji particle
    if (window.spawnFloatingEmoji) {
        window.spawnFloatingEmoji(emoji, false);
    }

    // 2. Video Player Frame floating reaction
    const canvas = document.getElementById("live-floating-reactions-canvas");
    if (canvas) {
        const el = document.createElement("span");
        el.className = "floating-video-reaction";
        el.textContent = emoji;

        const driftX = (Math.random() * 50 - 25).toFixed(1);
        const driftXEnd = (Math.random() * 80 - 40).toFixed(1);
        const rot = (Math.random() * 30 - 15).toFixed(1);
        const startX = Math.floor(Math.random() * 30) + 10;

        el.style.left = `${startX}px`;
        el.style.setProperty("--drift-x", `${driftX}px`);
        el.style.setProperty("--drift-x-end", `${driftXEnd}px`);
        el.style.setProperty("--rot", `${rot}deg`);

        canvas.appendChild(el);
        setTimeout(() => {
            el.remove();
        }, 2300);
    }
};

function initializeLiveReactionsSyncBridge() {
    reactionsSubscription = getFreshChannel('public:live_reactions')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'live_reactions' }, payload => {
            const row = payload.new;
            if (window.triggerEmojiExplosion && row?.emoji) {
                window.triggerEmojiExplosion(row.emoji);
            }
        })
        .subscribe();
}

window.sendLiveReaction = async function(emoji) {
    if (!emoji) return;
    
    // Immediate client feedback
    if (window.triggerEmojiExplosion) {
        window.triggerEmojiExplosion(emoji);
    }

    try {
        await supabase.from('live_reactions').insert({ emoji });
    } catch (err) {
        console.error("[DCLM] Reaction send failed:", err);
    }
};

// ── Real-Time Multi-Device Radio Broadcast Listener Sync Engine ──
let isRadioListeningActive = false;
let radioBroadcastChannel = null;
let isRadioChannelReady = false;
let pendingRadioStateBroadcast = null;
const activeLiveListenersMap = new Map();

// Tab/Device unique persistent identifier (unique across tabs and separate physical devices)
let myTabSessionKey = sessionStorage.getItem('dclm_tab_listener_id');
if (!myTabSessionKey) {
    myTabSessionKey = 'dev_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36);
    try { sessionStorage.setItem('dclm_tab_listener_id', myTabSessionKey); } catch (e) {}
}

function updateListenerCountUI() {
    const now = Date.now();
    // Purge devices that haven't sent a heartbeat in 35 seconds
    for (const [id, lastSeen] of activeLiveListenersMap.entries()) {
        if (id !== myTabSessionKey && (now - lastSeen > 35000)) {
            activeLiveListenersMap.delete(id);
        }
    }

    if (isRadioListeningActive) {
        activeLiveListenersMap.set(myTabSessionKey, now);
    } else {
        activeLiveListenersMap.delete(myTabSessionKey);
    }

    const currentCount = activeLiveListenersMap.size;
    const countEl = document.getElementById("radio-listener-number");

    if (countEl && countEl.textContent !== String(currentCount)) {
        countEl.textContent = currentCount;
    }
}

function broadcastMyListenerState(isListening) {
    if (!radioBroadcastChannel || !isRadioChannelReady) {
        pendingRadioStateBroadcast = isListening;
        return;
    }

    try {
        radioBroadcastChannel.send({
            type: 'broadcast',
            event: 'radio_listener_state',
            payload: {
                deviceId: myTabSessionKey,
                isListening: isListening,
                timestamp: Date.now()
            }
        });
        console.log(`[Radio Sync] 📡 Broadcasted listener state: ${isListening ? 'LISTENING (JOIN)' : 'PAUSED (LEAVE)'}`);
    } catch (e) {
        console.warn("[Radio Sync] Broadcast error:", e);
    }
}

function initializePresenceSync() {
    if (radioBroadcastChannel) {
        updateListenerCountUI();
        return;
    }

    radioBroadcastChannel = supabase.channel('dclm_live_radio_listeners_v1', {
        config: {
            broadcast: {
                self: true
            }
        }
    });

    radioBroadcastChannel
        // Listen for peer device state announcements (join or leave)
        .on('broadcast', { event: 'radio_listener_state' }, ({ payload }) => {
            if (!payload || !payload.deviceId) return;

            if (payload.isListening === true) {
                activeLiveListenersMap.set(payload.deviceId, payload.timestamp || Date.now());
                console.log(`[Radio Sync] 🟢 Peer device joined broadcast: ${payload.deviceId}`);
            } else {
                activeLiveListenersMap.delete(payload.deviceId);
                console.log(`[Radio Sync] 🔴 Peer device paused/left broadcast: ${payload.deviceId}`);
            }
            updateListenerCountUI();
        })
        // Instant REST re-fetch signal when Admin edits live Title / Banner / Stream URL
        .on('broadcast', { event: 'REFRESH_LIVE_AUDIO' }, () => {
            console.log("[Radio Sync] 🔔 Admin broadcast update received — syncing live stream metadata & banner...");
            refreshLiveAudioSettingsFromServer(true);
        })
        // Instant Home Banner Carousel sync when Admin adds/deletes promotional slides
        .on('broadcast', { event: 'REFRESH_HOME_BANNERS' }, () => {
            console.log("[Home Banners] 🔔 Admin banner update received — refreshing carousel slides...");
            if (window.refreshBanners) window.refreshBanners(true);
        })
        // Instant Radio Playlist & Audio Library sync when Admin adds/updates tracks
        .on('broadcast', { event: 'REFRESH_RADIO_TRACKS' }, async () => {
            console.log("[Radio Sync] 🔔 Admin track catalog update received — refreshing & pre-warming new tracks...");
            const { data: updated } = await supabase
                .from('radio_tracks')
                .select('id, title, speaker, duration, created_at')
                .order('created_at', { ascending: true });
            if (updated && window.refreshRadioPlaylistUI) {
                window.refreshRadioPlaylistUI(mergeRadioMetadataWithKnownUrls(updated));
                const latestTrack = updated[updated.length - 1];
                setTimeout(() => window.preWarmRadioCatalogSequential?.(latestTrack?.id), 300);
            }
        })
        // Listen for Admin emergency force-end stream signal across all devices
        .on('broadcast', { event: 'FORCE_END_LIVE_STREAM' }, () => {
            console.warn("[Radio Sync] 🛑 FORCE_END_LIVE_STREAM signal received from Admin! Closing live audio socket and switching to 24/7 playlist.");
            window._liveAudioSettings = { audioUrl: '', isLive: false };
            if (window.stopLiveAudioEngine) window.stopLiveAudioEngine();
            const player = document.getElementById("global-radio-player");
            if (player) {
                player.pause();
                player.removeAttribute('src');
                player.load();
                player.currentPlayingTrackId = null;
                window.currentPlayingTrackId = null;
            }
            applyAudioSettingsUI({ audioUrl: '', isLive: false });
            if (window.resumeVirtualPlaylist) {
                window.resumeVirtualPlaylist();
            }
        })
        // When a new device opens the page, it asks "who is listening?"
        .on('broadcast', { event: 'radio_who_is_listening' }, () => {
            if (isRadioListeningActive) {
                broadcastMyListenerState(true);
            }
        })
        .subscribe((status) => {
            console.log('[Radio Sync] Channel status:', status);
            if (status === 'SUBSCRIBED') {
                isRadioChannelReady = true;
                // Ask the network who is already listening so we instantly get the real count
                radioBroadcastChannel.send({
                    type: 'broadcast',
                    event: 'radio_who_is_listening',
                    payload: { from: myTabSessionKey }
                });

                if (pendingRadioStateBroadcast !== null) {
                    broadcastMyListenerState(pendingRadioStateBroadcast);
                    pendingRadioStateBroadcast = null;
                }
                updateListenerCountUI();
            } else {
                isRadioChannelReady = false;
            }
        });

    // Native tab close / navigation: immediately announce departure to all peer devices
    window.addEventListener('beforeunload', () => {
        if (isRadioListeningActive) {
            broadcastMyListenerState(false);
        }
    });

    // Periodic sweep & UI sync every 5 seconds when active/visible
    setInterval(() => {
        if (document.visibilityState === 'hidden') return;
        if (!isRadioListeningActive && activeLiveListenersMap.size === 0) return;
        updateListenerCountUI();
    }, 5000);

    // Heartbeat every 15 seconds to keep active state alive across the network
    setInterval(() => {
        if (isRadioListeningActive && isRadioChannelReady) {
            broadcastMyListenerState(true);
        }
    }, 15000);
}

window.joinRadioPresence = function() {
    isRadioListeningActive = true;
    activeLiveListenersMap.set(myTabSessionKey, Date.now());
    updateListenerCountUI();
    broadcastMyListenerState(true);
};

window.leaveRadioPresence = function() {
    isRadioListeningActive = false;
    activeLiveListenersMap.delete(myTabSessionKey);
    updateListenerCountUI();
    broadcastMyListenerState(false);
};

// ── Real-Time Multi-Device Live Video Viewer Presence Engine ──
let isVideoWatchingActive = false;
let videoBroadcastChannel = null;
let isVideoChannelReady = false;
let pendingVideoStateBroadcast = null;
const activeLiveVideoViewersMap = new Map();

function updateVideoViewerCountUI() {
    const now = Date.now();
    // Purge devices that haven't sent a heartbeat in 35 seconds
    for (const [id, lastSeen] of activeLiveVideoViewersMap.entries()) {
        if (id !== myTabSessionKey && (now - lastSeen > 35000)) {
            activeLiveVideoViewersMap.delete(id);
        }
    }

    if (isVideoWatchingActive) {
        activeLiveVideoViewersMap.set(myTabSessionKey, now);
    } else {
        activeLiveVideoViewersMap.delete(myTabSessionKey);
    }

    const currentCount = activeLiveVideoViewersMap.size;
    const liveViewerEl = document.getElementById("live-viewer-count");

    if (liveViewerEl && liveViewerEl.textContent !== String(currentCount)) {
        liveViewerEl.textContent = currentCount;
    }
}

function broadcastMyVideoViewerState(isWatching) {
    if (!videoBroadcastChannel || !isVideoChannelReady) {
        pendingVideoStateBroadcast = isWatching;
        return;
    }

    try {
        videoBroadcastChannel.send({
            type: 'broadcast',
            event: 'video_viewer_state',
            payload: {
                deviceId: myTabSessionKey,
                isWatching: isWatching,
                timestamp: Date.now()
            }
        });
        console.log(`[Video Sync] 📡 Broadcasted video viewer state: ${isWatching ? 'WATCHING (JOIN)' : 'LEFT (LEAVE)'}`);
    } catch (e) {
        console.warn("[Video Sync] Broadcast error:", e);
    }
}

function initializeVideoPresenceSync() {
    if (videoBroadcastChannel) {
        updateVideoViewerCountUI();
        return;
    }

    videoBroadcastChannel = supabase.channel('dclm_live_video_viewers_v1', {
        config: {
            broadcast: {
                self: true
            }
        }
    });

    videoBroadcastChannel
        // Listen for peer device announcements
        .on('broadcast', { event: 'video_viewer_state' }, ({ payload }) => {
            if (!payload || !payload.deviceId) return;

            if (payload.isWatching === true) {
                activeLiveVideoViewersMap.set(payload.deviceId, payload.timestamp || Date.now());
                console.log(`[Video Sync] 🟢 Peer device joined live video: ${payload.deviceId}`);
            } else {
                activeLiveVideoViewersMap.delete(payload.deviceId);
                console.log(`[Video Sync] 🔴 Peer device left live video: ${payload.deviceId}`);
            }
            updateVideoViewerCountUI();
        })
        // When a new device opens the page, it asks "who is watching video?"
        .on('broadcast', { event: 'video_who_is_watching' }, () => {
            if (isVideoWatchingActive) {
                broadcastMyVideoViewerState(true);
            }
        })
        .subscribe((status) => {
            console.log('[Video Sync] Channel status:', status);
            if (status === 'SUBSCRIBED') {
                isVideoChannelReady = true;
                // Query who is already watching video
                videoBroadcastChannel.send({
                    type: 'broadcast',
                    event: 'video_who_is_watching',
                    payload: { from: myTabSessionKey }
                });

                if (pendingVideoStateBroadcast !== null) {
                    broadcastMyVideoViewerState(pendingVideoStateBroadcast);
                    pendingVideoStateBroadcast = null;
                }
                updateVideoViewerCountUI();
            } else {
                isVideoChannelReady = false;
            }
        });

    // Native tab close / navigation: announce departure
    window.addEventListener('beforeunload', () => {
        if (isVideoWatchingActive) {
            broadcastMyVideoViewerState(false);
        }
    });

    // Periodic sweep & UI sync every 5 seconds when active/visible
    setInterval(() => {
        if (document.visibilityState === 'hidden') return;
        if (!isVideoWatchingActive && activeLiveVideoViewersMap.size === 0) return;
        updateVideoViewerCountUI();
    }, 5000);

    // Heartbeat every 15 seconds to keep active state alive
    setInterval(() => {
        if (isVideoWatchingActive && isVideoChannelReady) {
            broadcastMyVideoViewerState(true);
        }
    }, 15000);
}

window.initializeVideoPresenceSync = initializeVideoPresenceSync;

window.joinVideoPresence = function() {
    isVideoWatchingActive = true;
    activeLiveVideoViewersMap.set(myTabSessionKey, Date.now());
    updateVideoViewerCountUI();
    broadcastMyVideoViewerState(true);
};

window.leaveVideoPresence = function() {
    isVideoWatchingActive = false;
    activeLiveVideoViewersMap.delete(myTabSessionKey);
    updateVideoViewerCountUI();
    broadcastMyVideoViewerState(false);
};

// ── Radio Global Playlist & Sync ──
window._currentRadioTracks = [];
window._currentRadioPlaybackState = null;

window._defaultRadioTracks = [
    { id: 2, title: "THINGS ARE NOT THE SAME ANYMORE", speaker: "DLSO CHOIR", duration: 660, audio_url: "/audio/radio_track_2.mp3", created_at: "2026-06-14T11:51:12.705472+00:00" },
    { id: 3, title: "THATS ENOUGH", speaker: "DLCF CHOIR", duration: 368, audio_url: "/audio/radio_track_3.mp3", created_at: "2026-08-29T15:19:45.13627+00:00" },
    { id: 4, title: "GBA MBA DELE", speaker: "ADULT CHOIR", duration: 180, audio_url: "", created_at: "2026-09-28T15:05:47.273708+00:00" }
];
if (!window._currentRadioTracks || window._currentRadioTracks.length === 0) {
    window._currentRadioTracks = window._defaultRadioTracks;
}

// Synchronously restore cached tracks metadata from localStorage on initial script evaluation (0ms boot)
try {
    localStorage.removeItem('dclm_radio_tracks_cache');
    const cachedTracksJson = localStorage.getItem('dclm_radio_metadata_cache');
    if (cachedTracksJson) {
        const cachedTracks = JSON.parse(cachedTracksJson);
        if (Array.isArray(cachedTracks)) {
            const isStale = cachedTracks.some(t => (t.id == 2 && t.duration !== 660) || (t.id == 3 && t.duration !== 368)) || cachedTracks.length < 3;
            if (isStale) {
                console.log("[DCLM] Refreshing radio metadata cache with complete tracks.");
                localStorage.removeItem('dclm_radio_metadata_cache');
                window._currentRadioTracks = window._defaultRadioTracks;
            } else if (cachedTracks.length > 0) {
                window._currentRadioTracks = cachedTracks;
                console.log(`[DCLM] Boot: loaded ${cachedTracks.length} radio tracks metadata instantly from cache (0ms).`);
                setTimeout(() => {
                    if (window.refreshRadioPlaylistUI) {
                        window.refreshRadioPlaylistUI(cachedTracks, true);
                    }
                }, 0);
            }
        }
    }
} catch (e) {
    console.warn("[DCLM] Cache load notice:", e);
}

window.refreshRadioPlaylistUI = function(tracks, fromCache = false) {
    if (!tracks || !Array.isArray(tracks) || tracks.length === 0) return;
    
    window._currentRadioTracks = tracks;
    if (window.preloadRadioAudioInBackground) {
        window.preloadRadioAudioInBackground();
    }
    
    // Save to localStorage cache for 0ms instant loads
    if (!fromCache) {
        try {
            // Strip any raw audio payload from localStorage cache to prevent quota exceptions
            const lightweightTracks = tracks.map(t => ({
                id: t.id,
                title: t.title,
                speaker: t.speaker,
                duration: t.duration,
                audio_url: (t.audio_url && t.audio_url.startsWith('data:')) ? '' : (t.audio_url || t.audioUrl || ''),
                created_at: t.created_at
            }));
            localStorage.setItem('dclm_radio_metadata_cache', JSON.stringify(lightweightTracks));
        } catch(e) {
            console.warn("[DCLM] Cache storage notice:", e);
        }
    }

    const container = document.getElementById("radio-playlist-container");
    if (container) {
        container.innerHTML = tracks.map(track => `
            <div class="radio-track-item" data-id="${track.id}" data-src="${track.audio_url || track.audioUrl || ''}" data-duration="${track.duration}">
                <span class="track-title">${track.title}</span>
                <span class="track-speaker">${track.speaker}</span>
            </div>
        `).join('');
    }
    
    // Refresh Fellowship Playlist view
    if (window.renderFellowshipPlaylist) {
        window.renderFellowshipPlaylist(tracks);
    }
    
    // Refresh Resource Library audio tab
    if (window.renderLibraryTab) {
        window.renderLibraryTab();
    }
    
    // Refresh Search Media suggestions
    if (window.renderSearchSuggestions) {
        window.renderSearchSuggestions();
    }
    
    // Refresh Admin track list if present
    if (window.renderAdminTracksList) {
        window.renderAdminTracksList();
    }

    // Pre-decode and buffer active track in memory for instant playback
    if (window.preBufferActiveRadioTrack) {
        window.preBufferActiveRadioTrack();
    }
    
    // Update Radio page labels immediately so it NEVER shows "RADIO STANDBY"
    if (window.syncPlayerWithGlobalBroadcast) {
        const shouldAutoPlay = Boolean(window._pendingAutoPlayRadio);
        window.syncPlayerWithGlobalBroadcast(shouldAutoPlay);
        if (shouldAutoPlay) window._pendingAutoPlayRadio = false;
    }
    
    console.log("[DCLM] Radio Playlist refreshed. Total tracks:", tracks.length);
};

function mergeRadioMetadataWithKnownUrls(metaRows) {
    const existingMap = new Map();
    for (const t of [...(window._defaultRadioTracks || []), ...(window._currentRadioTracks || [])]) {
        if (t && t.id != null && t.audio_url && !t.audio_url.startsWith('data:')) {
            existingMap.set(t.id.toString(), t.audio_url);
        }
    }
    return metaRows.map(row => ({
        ...row,
        audio_url: row.audio_url || existingMap.get(row.id?.toString()) || ''
    }));
}

let _radioPlaylistChannelsSubscribed = false;
window.initRadioPlaylist = async function() {
    try {
        // Fast lightweight metadata query (<100ms) avoids pulling multi-MB inline audio payloads on initial boot
        const { data } = await supabase
            .from('radio_tracks')
            .select('id, title, speaker, duration, created_at')
            .order('created_at', { ascending: true });
        if (data && data.length > 0) {
            window.refreshRadioPlaylistUI(mergeRadioMetadataWithKnownUrls(data));
        }

        if (_radioPlaylistChannelsSubscribed) return;
        _radioPlaylistChannelsSubscribed = true;
        
        // Listen for tracks changes in real-time
        getFreshChannel('radio_tracks_sync')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'radio_tracks' }, async () => {
                const { data: updated } = await supabase
                    .from('radio_tracks')
                    .select('id, title, speaker, duration, created_at')
                    .order('created_at', { ascending: true });
                if (updated) {
                    window.refreshRadioPlaylistUI(mergeRadioMetadataWithKnownUrls(updated));
                    const latestTrack = updated[updated.length - 1];
                    setTimeout(() => window.preWarmRadioCatalogSequential?.(latestTrack?.id), 400);
                }
            }).subscribe();

        // Listen to radio active playback setting row
        supabase.from('app_settings').select('*').eq('key', 'radio_broadcast').maybeSingle().then(({ data }) => {
            if (data?.value) {
                window._currentRadioPlaybackState = data.value;
            }
        });
        getFreshChannel('radio_playback_sync')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'app_settings', filter: "key=eq.radio_broadcast" }, payload => {
                if (payload.new?.value) {
                    window._currentRadioPlaybackState = payload.new.value;
                }
            }).subscribe();
        
    } catch (err) {
        console.error("[DCLM] Radio tracks failed:", err);
    }
};

function updateAllPlayerLabels(title, speaker) {
    const formattedTitle = (title || "DCLM OSUN II LIVE SANCTUARY BROADCAST").toUpperCase();
    const formattedSpeaker = (speaker || "Deeper Life Bible Church").toUpperCase();

    // 1. Radio View Card Labels
    const rTitle = document.getElementById("radio-player-title");
    const rSpeaker = document.getElementById("radio-player-speaker");
    if (rTitle) rTitle.textContent = formattedTitle;
    if (rSpeaker) rSpeaker.textContent = formattedSpeaker;

    // 2. Sticky Bottom Audio Player Bar Labels
    const bTitle = document.getElementById("current-track-title");
    const bSpeaker = document.getElementById("current-track-speaker");
    if (bTitle) bTitle.textContent = formattedTitle;
    if (bSpeaker) bSpeaker.textContent = formattedSpeaker;

    if (window.syncNativeRadioNotification && window.isAudioPlaying) {
        window.syncNativeRadioNotification({
            activeSession: true,
            isPlaying: true,
            title: formattedTitle,
            speaker: formattedSpeaker
        });
    }

    // 3. Sticky Bottom Audio Player Bar Labels & Live Banner
    const bBar = document.getElementById("global-audio-bar");
    if (bBar) bBar.style.display = "flex";
    if (window.updateRadioFlyerBanner) window.updateRadioFlyerBanner();
}

// ── Global Radio Player Functions ──
const _priorAppPlayAudioStream = window.playAudioStream;
window.playAudioStream = function(url, title, speaker, trackId, mode = null) {
    const player = document.getElementById("global-radio-player");
    if (!player || !url) return;

    if (window.stopHymnAudio) window.stopHymnAudio();
    updateAllPlayerLabels(title, speaker);

    if (_priorAppPlayAudioStream && _priorAppPlayAudioStream !== window.playAudioStream) {
        return _priorAppPlayAudioStream(url, title, speaker, trackId, mode);
    }

    const isLiveStream = isLiveStreamUrl(url) || trackId === 'live';
    const isRadioMode = trackId === 'radio';
    const targetTrackId = trackId || (isLiveStream ? 'live' : 'track');

    // Check if ALREADY playing or loaded with this exact stream URL
    const cleanTarget = url.split('?')[0];
    const currentSrc = (player.src || player.originalSrc || '').split('?')[0];
    const isSameSource = currentSrc.includes(cleanTarget) || (window.isSameAudioSource && window.isSameAudioSource(currentSrc, cleanTarget));

    player.currentPlayingTrackId = targetTrackId;
    window.currentPlayingTrackId = targetTrackId;
    player.originalSrc = url;

    if (isLiveStream) {
        player.playbackMode = 'live';
        window.currentPlaybackMode = 'live';
    } else if (isRadioMode) {
        player.playbackMode = 'radio';
        window.currentPlaybackMode = 'radio';
    } else {
        player.playbackMode = 'library';
        window.currentPlaybackMode = 'library';
    }
    
    // If ALREADY on this exact source:
    if (isSameSource) {
        if (!player.paused) {
            console.log("[DCLM Audio] Active playback of this exact stream already in progress.");
            return;
        }
        // Resuming from pause on the same track: SYNCHRONOUS play keeps user gesture!
        console.log("[DCLM Audio] Resuming playback on current track synchronously:", cleanTarget);
        const playPromise = player.play();
        if (playPromise !== undefined) {
            playPromise.then(() => {
                window.isAudioPlaying = true;
                if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
            }).catch(err => {
                console.warn("[DCLM Audio] Resume error:", err);
            });
        }
        window.isAudioPlaying = true;
        if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
        return;
    }

    let finalUrl = url;
    if (isLiveStream) {
        const cleanUrl = url.split('?')[0];
        const sep = cleanUrl.includes('?') ? '&' : '?';
        finalUrl = `${cleanUrl}${sep}_live=${Date.now()}`;
        delete player.pendingSeekTime;
    }

    // Switch to new source and play synchronously
    player.src = finalUrl;

    const playPromise = player.play();
    if (playPromise !== undefined) {
        playPromise.then(() => {
            window.isAudioPlaying = true;
            if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
            console.log("[DCLM Audio] Playing stream successfully:", finalUrl);
        }).catch(err => {
            console.warn("[DCLM Audio] Play waiting for user interaction/buffer:", err);
            window.isAudioPlaying = false;
            if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
        });
    }
    window.isAudioPlaying = true;
    if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
};

window.resumeVirtualPlaylist = function() {
    console.log("[DCLM Radio] Transitioning to 24/7 Virtual Radio Playlist...");
    if (window.syncPlayerWithGlobalBroadcast) {
        window.syncPlayerWithGlobalBroadcast(true);
    }
};

if (!window.toggleRadioAudio) {
    window.toggleRadioAudio = function() {
        if (window.toggleSermonAudio) {
            window.toggleSermonAudio();
        } else if (window.syncPlayerWithGlobalBroadcast) {
            const player = document.getElementById("global-radio-player");
            if (player && !player.paused) {
                player.pause();
                window.isAudioPlaying = false;
                if (window.syncRadioPlayButtonState) window.syncRadioPlayButtonState();
            } else {
                if (window.stopHymnAudio) window.stopHymnAudio();
                window.syncPlayerWithGlobalBroadcast(true);
            }
        }
    };
}

// Ensure syncPlayerWithGlobalBroadcast delegates to the 24/7 background playing engine
if (!window.syncPlayerWithGlobalBroadcast || window.syncPlayerWithGlobalBroadcast._isFallback) {
    window.syncPlayerWithGlobalBroadcast = function(autoPlay = false) {
        const liveAudio = window._liveAudioSettings;
        const isLive = Boolean(liveAudio?.audioUrl && liveAudio?.audioUrl.trim().length > 0 && liveAudio?.isLive === true);

        if (isLive) {
            updateAllPlayerLabels(liveAudio.title, liveAudio.speaker || 'LIVE BROADCAST');
            if (autoPlay && window.playAudioStream) {
                window.playAudioStream(liveAudio.audioUrl.trim(), liveAudio.title, liveAudio.speaker, 'live');
            }
        } else if (window.calculateVirtualRadioPlayback) {
            const computed = window.calculateVirtualRadioPlayback();
            if (computed && computed.track) {
                updateAllPlayerLabels(computed.track.title, computed.track.speaker);
                if (autoPlay && window.playAudioStream) {
                    window.playAudioStream(computed.track.audio_url || computed.track.audioUrl, computed.track.title, computed.track.speaker, computed.track.id);
                }
            }
        }
    };
    window.syncPlayerWithGlobalBroadcast._isFallback = true;
}

window.updateGlobalRadioPlaybackState = async function(track, customStartedAt) {
    const startedAt = customStartedAt || Date.now();
    const payload = {
        activeTrackId: track.id.toString(),
        startedAt,
        title: track.title,
        speaker: track.speaker,
        audioUrl: track.audio_url,
        duration: track.duration
    };

    try {
        
            await supabase.from('app_settings').upsert({
                key: 'radio_broadcast',
                value: payload,
                last_updated: new Date().toISOString()
            });
        
    } catch (err) {
        console.error("[DCLM] Playback state update failed:", err);
    }
};

window.updateRadioTrackDuration = async function(trackId, duration) {
    if (!trackId || !duration) return;
    try {
        
            await supabase.from('radio_tracks').update({ duration }).eq('id', trackId);
        
    } catch (err) {
        console.error("[DCLM] Duration update failed:", err);
    }
};

// ── Video tracks sync ──
window._currentVideoTracks = [];
let _videoTracksSyncSubscribed = false;
let _lastVideoCatalogSyncAt = 0;
window.refreshAdminMediaCatalog = async function(force = false) {
    const now = Date.now();
    if (!force && window._currentVideoTracks.length > 0 && (now - _lastVideoCatalogSyncAt) < 15000) {
        return;
    }
    try {
        const { data } = await supabase.from('video_tracks').select('id, title, speaker, video_url, created_at').order('created_at', { ascending: false });
        if (data) {
            _lastVideoCatalogSyncAt = Date.now();
            window._currentVideoTracks = data;
            if (window.renderLibraryVideos) window.renderLibraryVideos();
            if (window.renderLibraryTab && window._currentLibraryTabMode === 'video') window.renderLibraryTab();
        }
        if (!_videoTracksSyncSubscribed) {
            _videoTracksSyncSubscribed = true;
            getFreshChannel('video_tracks_sync')
                .on('postgres_changes', { event: '*', schema: 'public', table: 'video_tracks' }, async () => {
                    const { data: updated } = await supabase.from('video_tracks').select('id, title, speaker, video_url, created_at').order('created_at', { ascending: false });
                    if (updated) {
                        _lastVideoCatalogSyncAt = Date.now();
                        window._currentVideoTracks = updated;
                        if (window.renderLibraryVideos) window.renderLibraryVideos();
                        if (window.renderLibraryTab && window._currentLibraryTabMode === 'video') window.renderLibraryTab();
                    }
                })
                .subscribe();
        }
    } catch (err) {
        console.error("[DCLM] Library videos load error:", err);
    }
};

// ── Outlines and Doctrines Sync ──
window._currentLibraryOutlines = [];
function initializeOutlinesSync() {
    
        supabase.from('library_outlines').select('*').order('created_at', { ascending: false }).then(({ data }) => {
            if (data) {
                window._currentLibraryOutlines = data;
                if (window.renderLibraryTab && window._currentLibraryTabMode === 'outline') window.renderLibraryTab();
            }
        });
        
        getFreshChannel('outlines_sync')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'library_outlines' }, async () => {
                const { data } = await supabase.from('library_outlines').select('*').order('created_at', { ascending: false });
                if (data) {
                    window._currentLibraryOutlines = data;
                    if (window.renderLibraryTab && window._currentLibraryTabMode === 'outline') window.renderLibraryTab();
                }
            }).subscribe();
    
}
// Outlines sync runs on demand via ensureSupabaseScope('library') to keep startup instant

// ── Workforce Departments Core ──
window._cachedDepartments = [];
window._cachedApplications = [];
window._allApplications = [];

async function initializeWorkforceDatabaseSeed() {
    const defaults = [
        {
            id: "dept_media",
            name: "Media & Technical",
            icon: "fa-video",
            color: "linear-gradient(135deg, #3b82f6, #1d4ed8)",
            description: "Livestream, video projection, camera feeds, sound reinforcement.",
            meeting_schedule: "Saturdays @ 4:00 PM",
            leader_name: "Brother Isaac Williams",
            duties: [
                "Manage livestream broadcasting during Sunday Worship and Crusades.",
                "Coordinate sound system balancing and amplifier settings.",
                "Execute video coverage, angles, camera panning, and screen projection.",
                "Setup and tear down media instruments for outreach rallies."
            ],
            announcements: "Special media workshop holds this Saturday at 2:00 PM in the technical booth. All media workers must attend."
        },
        {
            id: "dept_choir",
            name: "Choir & Orchestral Music",
            icon: "fa-music",
            color: "linear-gradient(135deg, #ec4899, #be185d)",
            description: "Singing, anthems, orchestra rehearsals, and special music presentations.",
            meeting_schedule: "Fridays @ 5:00 PM & Saturdays @ 3:00 PM",
            leader_name: "Sister Helen Johnson",
            duties: [
                "Attend weekly voice training and choir rehearsals faithfully.",
                "Minister in song during Sunday services, Bible study, and special revival meetings.",
                "Maintain the orderliness and proper care of choir robes and orchestral instruments.",
                "Assist in writing and arranging sheet music for Sunday specials."
            ],
            announcements: "Rehearsal for the upcoming State Crusade begins this Friday. We will practice the new anthem 'Hallelujah Chorus'."
        }
    ];

    try {
        
            // Count departments
            const { count } = await supabase.from('workforce_departments').select('*', { count: 'exact', head: true });
            if (count === 0) {
                // Seed
                await supabase.from('workforce_departments').insert(defaults);
                console.log("[Workforce] Seeding default departments completed.");
            }
        
    } catch (err) {
        console.error("[Workforce] Seeding error:", err);
    }
}

function initializeWorkforceSyncBridges() {
    
        // Sync depts
        supabase.from('workforce_departments').select('*').then(({ data }) => {
            if (data) {
                window._cachedDepartments = data.map(d => ({
                    id: d.id,
                    name: d.name,
                    icon: d.icon,
                    color: d.color,
                    description: d.description,
                    meetingSchedule: d.meeting_schedule,
                    leaderName: d.leader_name,
                    duties: d.duties,
                    announcements: d.announcements
                }));
                if (window.refreshClientDepartments) window.refreshClientDepartments();
            }
        });
        
        getFreshChannel('workforce_depts_sync')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'workforce_departments' }, async () => {
                const { data } = await supabase.from('workforce_departments').select('*');
                if (data) {
                    window._cachedDepartments = data.map(d => ({
                        id: d.id,
                        name: d.name,
                        icon: d.icon,
                        color: d.color,
                        description: d.description,
                        meetingSchedule: d.meeting_schedule,
                        leaderName: d.leader_name,
                        duties: d.duties,
                        announcements: d.announcements
                    }));
                    if (window.refreshClientDepartments) window.refreshClientDepartments();
                }
            }).subscribe();

        // Sync apps
        const syncApps = async () => {
            const { data } = await supabase.from('workforce_applications').select('*');
            if (data) {
                const mapped = data.map(a => ({
                    id: a.id,
                    userId: a.user_id,
                    departmentId: a.department_id,
                    status: a.status,
                    submittedAt: a.submitted_at
                }));
                window._allApplications = mapped;
                window._cachedApplications = mapped.filter(a => a.userId === activeSessionUserId);
                
                if (window.refreshClientDepartments) window.refreshClientDepartments();
            }
        };
        syncApps();
        
        getFreshChannel('workforce_apps_sync')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'workforce_applications' }, () => {
                syncApps();
            }).subscribe();
    
}

window.submitDeptApplication = async function(event) {
    if (event) event.preventDefault();
    const deptId = document.getElementById("apply-dept-id")?.value;
    if (!deptId) return;

    try {
        const payload = {
            user_id: activeSessionUserId,
            department_id: deptId,
            status: 'pending',
            submitted_at: new Date().toISOString()
        };

        
            await supabase.from('workforce_applications').insert(payload);
        

        alert("🎉 Application submitted successfully! The department leader will review your profile shortly.");
        // Hide details modal
        const modal = document.getElementById("dept-detail-modal");
        if (modal) modal.classList.remove("active");

    } catch (err) {
        console.error("[Workforce] Apply error:", err);
        alert("Failed to submit application: " + err.message);
    }
};

// ── Department Chat Room Messages ──
window._unsubscribeUnitMessages = null;

window.openUnitDashboard = function(deptId) {
    const modal = document.getElementById("unit-message-board-modal");
    const feedEl = document.getElementById("unit-message-board-feed");
    if (!feedEl) return;

    feedEl.innerHTML = `<div style="text-align: center; padding: 20px; color: #94a3b8;"><i class="fa-solid fa-spinner fa-spin"></i> Loading unit communications...</div>`;

    
        const syncUnitMsgs = async () => {
            const { data } = await supabase.from('workforce_unit_messages').select('*').eq('department_id', deptId).order('timestamp', { ascending: true });
            if (data && feedEl) {
                feedEl.innerHTML = data.length === 0 ? `
                    <div style="text-align: center; padding: 40px 20px; color: #94a3b8; font-size: 12px;">
                        <i class="fa-solid fa-comments" style="font-size: 24px; color: #475569; margin-bottom: 8px;"></i>
                        <p>No messages posted in this department dashboard yet. Be the first to start the discussion!</p>
                    </div>
                ` : data.map(msg => `
                    <div style="margin-bottom: 12px; background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.04); border-radius: 8px; padding: 10px;">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                            <span style="font-size: 10.5px; font-weight: 800; color: #38bdf8;">${escapeHtml(msg.username || 'Member')}</span>
                            <span style="font-size: 8.5px; color: #64748b;">${new Date(msg.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                        </div>
                        <p style="font-size: 11.5px; color: #cbd5e1; margin: 0; line-height: 1.4;">${escapeHtml(msg.text || '')}</p>
                    </div>
                `).join('');
                feedEl.scrollTo({ top: feedEl.scrollHeight, behavior: "smooth" });
            }
        };
        syncUnitMsgs();
        
        window._unsubscribeUnitMessages = getFreshChannel(`unit_messages:${deptId}`)
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'workforce_unit_messages', filter: `department_id=eq.${deptId}` }, () => {
                syncUnitMsgs();
            }).subscribe();
    

    if (modal) modal.classList.add("active");
};

window.closeUnitDashboard = function() {
    const modal = document.getElementById("unit-message-board-modal");
    if (modal) modal.classList.remove("active");

    if (window._unsubscribeUnitMessages) {
        
            supabase.removeChannel(window._unsubscribeUnitMessages);
        
        window._unsubscribeUnitMessages = null;
    }
};

window.submitUnitMessage = async function(event, deptId) {
    if (event) event.preventDefault();
    const inputEl = document.getElementById("unit-chat-input");
    const val = inputEl ? inputEl.value.trim() : "";
    if (!val) return;

    const myUid = activeSessionUserId;
    const myFullName = `${window.currentUserState.firstName} ${window.currentUserState.lastName}`;

    try {
        
            await supabase.from('workforce_unit_messages').insert({
                department_id: deptId,
                user_id: myUid,
                username: myFullName,
                text: val,
                timestamp: new Date().toISOString()
            });
        
        if (inputEl) inputEl.value = "";
    } catch (err) {
        console.error("[Workforce] Chat send failed:", err);
    }
};

// ── Cell Locations locator ──
window._cachedCells = [];
window._currentCellsAdminTab = 'list';

async function initializeCellLocationsSeed() {
    const defaults = [
        {
            id: "cell_osogbo",
            name: "Osogbo Central Cell",
            leader_name: "Pastor Timothy Adeola",
            leader_phone: "+2348031234567",
            address: "12, Faith Avenue, Gbongan Road, Osogbo",
            meeting_schedule: "Sundays @ 5:00 PM",
            region: "Osogbo Region",
            latitude: 7.7827,
            longitude: 4.5419
        },
        {
            id: "cell_ife",
            name: "Ile-Ife Grace Center",
            leader_name: "Brother Silas Abraham",
            leader_phone: "+2348039876543",
            address: "8, Hope Close, Near OAU, Ile-Ife",
            meeting_schedule: "Sundays @ 5:00 PM",
            region: "Ile-Ife Region",
            latitude: 7.5212,
            longitude: 4.5123
        }
    ];

    try {
        
            const { count } = await supabase.from('cell_locations').select('*', { count: 'exact', head: true });
            if (count === 0) {
                await supabase.from('cell_locations').insert(defaults);
                console.log("[Cells] Seeding default cells completed.");
            }
        
    } catch (err) {
        console.error("[Cells] Seeding error:", err);
    }
}

function initializeCellsSyncBridges() {
    
        const fetchCells = async () => {
            const { data } = await supabase.from('cell_locations').select('*');
            if (data) {
                window._cachedCells = data.map(c => ({
                    id: c.id,
                    name: c.name,
                    address: c.address,
                    leaderName: c.leader_name,
                    leaderPhone: c.leader_phone,
                    meetingSchedule: c.meeting_schedule,
                    region: c.region,
                    latitude: c.latitude,
                    longitude: c.longitude
                }));
                if (window.refreshClientCells) window.refreshClientCells();
            }
        };
        fetchCells();
        
        getFreshChannel('cells_sync')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'cell_locations' }, () => {
                fetchCells();
            }).subscribe();
    
}

// ── Technical Support desk ──
window._allSupportTickets = [];
window._mySupportTickets = [];

function initializeSupportSyncBridges() {
    
        const fetchTickets = async () => {
            const { data } = await supabase.from('support_tickets').select('*');
            if (data) {
                const mapped = data.map(t => ({
                    id: t.id,
                    userId: t.user_id,
                    issueType: t.issue_type,
                    details: t.details,
                    status: t.status,
                    createdAt: t.created_at,
                    repliedBy: t.replied_by,
                    reply: t.reply,
                    repliedAt: t.replied_at
                }));
                window._allSupportTickets = mapped;
                window._mySupportTickets = mapped.filter(t => t.userId === activeSessionUserId);

                if (window.refreshClientSupportTimeline) window.refreshClientSupportTimeline();
            }
        };
        fetchTickets();
        
        getFreshChannel('support_sync')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'support_tickets' }, () => {
                fetchTickets();
            }).subscribe();
    
}

window.submitSupportMessage = async function(event) {
    if (event) event.preventDefault();
    const issueTypeEl = document.getElementById("report-issue-type") || document.getElementById("support-category-select");
    const detailsEl = document.getElementById("report-issue-desc") || document.getElementById("support-message-text");
    const issueType = issueTypeEl ? issueTypeEl.value : "General Inquiry";
    const details = detailsEl ? detailsEl.value.trim() : "";
    const submitBtn = event?.target?.querySelector ? event.target.querySelector("button[type='submit']") : null;

    if (submitBtn) {
        submitBtn.textContent = "Submitting...";
        submitBtn.disabled = true;
    }

    try {
        const payload = {
            user_id: activeSessionUserId,
            issue_type: issueType,
            details,
            status: 'open',
            created_at: new Date().toISOString()
        };

        await supabase.from('support_tickets').insert(payload);

        alert("✅ Support ticket submitted successfully! A media desk officer will address it shortly.");
        if (event?.target?.reset) event.target.reset();
        
        // Hide Support Overlay Panel & Inquiries modal
        const modal = document.getElementById("report-issue-overlay");
        if (modal) modal.classList.remove("active");
        const inquiriesModal = document.getElementById("support-inquiry-modal");
        if (inquiriesModal) inquiriesModal.classList.remove("active");

        if (window.refreshClientSupportTimeline) window.refreshClientSupportTimeline();

    } catch (err) {
        console.error("[Support] Submit ticket failed:", err);
        alert("Failed to submit ticket: " + err.message);
    } finally {
        if (submitBtn) {
            submitBtn.textContent = "Submit Issue Report";
            submitBtn.disabled = false;
        }
    }
};

window.submitSupportReply = async function(ticketId) {
    const inputEl = document.getElementById("reply-input-" + ticketId);
    const replyText = inputEl ? inputEl.value.trim() : "";
    if (!replyText) return;

    try {
        const payload = {
            status: 'resolved',
            replied_by: `${window.currentUserState.firstName} ${window.currentUserState.lastName}`,
            reply: replyText,
            replied_at: new Date().toISOString()
        };

        
            await supabase.from('support_tickets').update(payload).eq('id', ticketId);
        
        alert("✅ Reply published and ticket marked as resolved.");
    } catch (err) {
        console.error("[Support] Reply failed:", err);
    }
};

window.deleteSupportTicket = async function(ticketId, ticketName) {
    if (!confirm(`Are you sure you want to delete this ticket?`)) return;
    try {
        
            await supabase.from('support_tickets').delete().eq('id', ticketId);
        
        alert("Ticket deleted.");
    } catch (err) {
        console.error("[Support] Delete failed:", err);
    }
};

// ── Giving/Tithe Transactions ──
window._allGivingTransactions = [];
window._myGivingTransactions = [];

function initializeGivingSyncBridges() {
    
        const fetchTransactions = async () => {
            const { data } = await supabase.from('giving_transactions').select('*');
            if (data) {
                const mapped = data.map(g => ({
                    id: g.id,
                    userId: g.user_id,
                    amount: g.amount,
                    type: g.type,
                    status: g.status,
                    createdAt: g.created_at,
                    category: g.category,
                    paymentMethod: g.payment_method
                }));
                window._allGivingTransactions = mapped;
                window._myGivingTransactions = mapped.filter(g => g.userId === activeSessionUserId);

                if (window.refreshClientGivingTimeline) window.refreshClientGivingTimeline();
            }
        };
        fetchTransactions();
        
        getFreshChannel('giving_sync')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'giving_transactions' }, () => {
                fetchTransactions();
            }).subscribe();
    
}

window.completeSimulatedGivingTransaction = async function(category, amount, paymentMethod) {
    window.toggleGivingPaymentLoading(true, "Logging security clearance details on blockchain ledger...");

    try {
        const payload = {
            user_id: activeSessionUserId,
            amount,
            type: category,
            status: 'successful',
            created_at: new Date().toISOString(),
            category,
            payment_method: paymentMethod
        };

        
            await supabase.from('giving_transactions').insert(payload);
        

        setTimeout(() => {
            window.toggleGivingPaymentLoading(false);
            
            // Show custom success window
            const successPortal = document.getElementById("giving-success-portal");
            const checkoutPortal = document.getElementById("giving-checkout-portal");
            
            if (successPortal) successPortal.style.display = "block";
            if (checkoutPortal) checkoutPortal.style.display = "none";
            
            const amtLabel = document.getElementById("giving-success-amount");
            if (amtLabel) amtLabel.textContent = `â‚¦${amount.toLocaleString()}`;
            
            const catLabel = document.getElementById("giving-success-category");
            if (catLabel) catLabel.textContent = category.toUpperCase();
        }, 1500);

    } catch (err) {
        console.error("[Giving] Transaction failed:", err);
        window.toggleGivingPaymentLoading(false);
        alert("Transaction failed: " + err.message);
    }
};

window.deleteGivingTransaction = async function(id, memberName) {
    if (!confirm(`Are you sure you want to delete the transaction of ${memberName}?`)) return;
    try {
        
            await supabase.from('giving_transactions').delete().eq('id', id);
        
        alert("Transaction deleted successfully.");
    } catch (err) {
        console.error("[Giving] Delete transaction failed:", err);
    }
};

// ── Auth Screen Custom Swapper ──
window.setAuthScreenMode = function(mode) {
    const registerWorkspace = document.getElementById("register-workspace");
    const loginWorkspace = document.getElementById("login-workspace");
    const registerBtn = document.getElementById("auth-mode-register-btn");
    const loginBtn = document.getElementById("auth-mode-login-btn");
    const desc = document.getElementById("auth-header-desc");

    if (mode === 'register') {
        if (registerWorkspace) registerWorkspace.style.display = 'block';
        if (loginWorkspace) loginWorkspace.style.display = 'none';
        if (registerBtn) registerBtn.classList.add("active");
        if (loginBtn) loginBtn.classList.remove("active");
        if (desc) desc.textContent = "Register to join our online gospel fellowship community";
    } else {
        if (registerWorkspace) registerWorkspace.style.display = 'none';
        if (loginWorkspace) loginWorkspace.style.display = 'block';
        if (registerBtn) registerBtn.classList.remove("active");
        if (loginBtn) loginBtn.classList.add("active");
        if (desc) desc.textContent = "Restore your fellowship workspace access with your phone number";
    }
};

let _bannersSyncStarted = false;
window._lastBannersSignature = null;

window.refreshBanners = async function(forceRender = false) {
    let banners = [];
    const { data, error } = await supabase
        .from('carousel_banners')
        .select('*')
        .order('created_at', { ascending: false });
    if (error) {
        console.warn("[Home Banners] Fetch notice:", error.message);
        return;
    }
    if (data) banners = data;

    const sig = banners.map((b) => `${b.id}:${b.created_at || ''}`).join('|');
    if (!forceRender && window._lastBannersSignature === sig) {
        return;
    }
    window._lastBannersSignature = sig;

    const container = document.getElementById("carousel");
    if (!container) return;

    if (banners.length === 0) {
        container.innerHTML = `
            <div class="carousel-slide active">
                <img src="/dclm logo.png" alt="DCLM OSUN 2" class="slide-img" style="object-fit: contain; background: #0a1628;">
            </div>
        `;
    } else {
        container.innerHTML = banners.map((b, idx) => `
            <div class="carousel-slide ${idx === 0 ? 'active' : ''}">
                <img src="${b.image_url}" alt="DCLM OSUN 2 Banner" class="slide-img" decoding="async"${idx > 0 ? ' loading="lazy"' : ''}>
            </div>
        `).join('');
    }

    const heroSection = container.closest('.hero-banner');
    if (heroSection) {
        let dotsEl = document.getElementById('hero-carousel-dots');
        if (!dotsEl) {
            dotsEl = document.createElement('div');
            dotsEl.id = 'hero-carousel-dots';
            dotsEl.className = 'hero-carousel-dots';
            heroSection.appendChild(dotsEl);
        }
        if (banners.length > 1) {
            dotsEl.style.display = 'flex';
            dotsEl.innerHTML = banners.map((_, idx) =>
                `<button type="button" class="hero-dot ${idx === 0 ? 'active' : ''}" data-slide-idx="${idx}" aria-label="Slide ${idx + 1}"></button>`
            ).join('');
        } else {
            dotsEl.style.display = 'none';
            dotsEl.innerHTML = '';
        }
    }

    if (window.startImageCarousel) window.startImageCarousel();
};

function initializeBannersSync() {
    if (_bannersSyncStarted) return;
    _bannersSyncStarted = true;

    window.refreshBanners(true);

    getFreshChannel('banners_sync')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'carousel_banners' }, () => {
            window.refreshBanners(true);
        }).subscribe();

    // Lightweight metadata poll (~100 bytes / 60s) catches missed TOAST banner changes with minimal DB egress
    if (!window._homeBannersPollInterval) {
        window._homeBannersPollInterval = setInterval(async () => {
            if (document.visibilityState === 'hidden') return;
            try {
                const { data } = await supabase
                    .from('carousel_banners')
                    .select('id, created_at')
                    .order('created_at', { ascending: false });
                if (!data) return;
                const sig = data.map((b) => `${b.id}:${b.created_at || ''}`).join('|');
                if (window._lastBannersSignature !== sig) {
                    window.refreshBanners(true);
                }
            } catch (_) {}
        }, 60000);
    }
}

if (document.readyState === "complete" || document.readyState === "interactive") {
    checkUserSession();
} else {
    document.addEventListener("DOMContentLoaded", () => {
        checkUserSession();
    });
}


