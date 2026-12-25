// ============================================================================
// DCLM OSUN II — Standalone Admin Console Module (/admin)
// Handles strict admin authentication against Supabase & operates all
// HQ Console controls synced live to the main public portal.
// ============================================================================

import { createClient } from '@supabase/supabase-js';

const rawUrl = import.meta.env.VITE_SUPABASE_URL || 'https://tllrbrrvhslwcqioguxy.supabase.co';
const rawKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRsbHJicnJ2aHNsd2NxaW9ndXh5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEzODY0MzgsImV4cCI6MjA5Njk2MjQzOH0.qSPUCzF-sSEpDQhxrlR6oE0aHk9r9gbKI27B9NsCxCE';

const ADMIN_SESSION_KEY = 'dclm_admin_session_v1';
const RADIO_BROADCAST_CHANNEL = 'dclm_live_radio_listeners_v1';

const supabase = createClient(rawUrl, rawKey);

let currentAdmin = null;
let currentTask = 'video';
let radioBroadcastChannel = null;
let isRadioChannelReady = false;
let previewAudioElement = null;
let previewingTrackId = null;

const consoleState = {
    liveVideo: null,
    liveAudio: null,
    departments: [],
    applications: []
};

// ── Security & Formatting Helpers ──
function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function normalizeName(str) {
    return String(str || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function getPhoneFormats(phoneVal) {
    if (!phoneVal) return [];
    const clean = phoneVal.trim().replace(/\s+/g, '');
    let cleanDigits = clean.replace(/\D/g, '');

    if (cleanDigits.length === 10 && /^[789]/.test(cleanDigits)) {
        cleanDigits = '0' + cleanDigits;
    }

    const formats = [clean, cleanDigits];
    if (cleanDigits.startsWith('0') && cleanDigits.length > 1) {
        const local = cleanDigits.substring(1);
        formats.push(local, '234' + local, '+234' + local);
    } else if (cleanDigits.startsWith('234') && cleanDigits.length > 3) {
        const local = cleanDigits.substring(3);
        formats.push(local, '0' + local, '+' + cleanDigits);
    }
    return [...new Set(formats.filter(Boolean))];
}

function normalizePhoneForStorage(phoneVal) {
    const clean = phoneVal.trim().replace(/[^\d+]/g, '');
    if (clean.startsWith('+')) return clean;
    const digits = clean.replace(/\D/g, '');
    if (!digits) return '';
    if (digits.startsWith('234') && digits.length >= 13) return `+${digits}`;
    const raw = digits.startsWith('0') ? digits.substring(1) : digits;
    return `+234${raw}`;
}

function withTimeout(promise, ms = 7000, errorMsg = 'Connection timeout') {
    return Promise.race([
        promise,
        new Promise((_, reject) => setTimeout(() => reject(new Error(errorMsg)), ms))
    ]);
}

function showInlineAlert(elId, message, type = 'error') {
    const el = document.getElementById(elId);
    if (!el) return;
    if (!message) {
        el.style.display = 'none';
        el.textContent = '';
        return;
    }
    el.className = `wave-inline-alert ${type}`;
    el.textContent = message;
    el.style.display = 'block';
}

// ── Media Compressors (Matching Public Site Storage Format) ──
function compressBannerImage(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const MAX_W = 1000;
                let w = img.width;
                let h = img.height;
                if (w > MAX_W) {
                    h = Math.round((h * MAX_W) / w);
                    w = MAX_W;
                }
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, w, h);
                resolve(canvas.toDataURL('image/jpeg', 0.75));
            };
            img.onerror = reject;
            img.src = e.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

function writeWavString(view, offset, str) {
    for (let i = 0; i < str.length; i++) {
        view.setUint8(offset + i, str.charCodeAt(i));
    }
}

function audioBufferToWavBlob(buffer) {
    const numChannels = 1;
    const sampleRate = buffer.sampleRate;
    const bitDepth = 16;
    const channelData = buffer.getChannelData(0);
    const dataLength = channelData.length * 2;
    const arrayBuffer = new ArrayBuffer(44 + dataLength);
    const view = new DataView(arrayBuffer);

    writeWavString(view, 0, 'RIFF');
    view.setUint32(4, 36 + dataLength, true);
    writeWavString(view, 8, 'WAVE');
    writeWavString(view, 12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, bitDepth, true);
    writeWavString(view, 36, 'data');
    view.setUint32(40, dataLength, true);

    let offset = 44;
    for (let i = 0; i < channelData.length; i++, offset += 2) {
        let s = Math.max(-1, Math.min(1, channelData[i]));
        s = s < 0 ? s * 0x8000 : s * 0x7FFF;
        view.setInt16(offset, s, true);
    }
    return new Blob([view], { type: 'audio/wav' });
}

async function compressAudioFile(file) {
    if (file.size <= 700 * 1024) {
        return new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onload = (e) => resolve({
                dataUrl: e.target.result,
                duration: 180,
                sizeMB: (file.size / (1024 * 1024)).toFixed(2)
            });
            r.onerror = reject;
            r.readAsDataURL(file);
        });
    }

    try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const buf = await file.arrayBuffer();
        const decoded = await audioCtx.decodeAudioData(buf);
        const duration = Math.round(decoded.duration) || 180;
        const rate = 22050;
        const offline = new OfflineAudioContext(1, Math.ceil(duration * rate), rate);
        const src = offline.createBufferSource();
        src.buffer = decoded;
        src.connect(offline.destination);
        src.start(0);
        const rendered = await offline.startRendering();
        audioCtx.close();

        const wav = audioBufferToWavBlob(rendered);
        const sizeMB = (wav.size / (1024 * 1024)).toFixed(2);
        return await new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onload = (e) => resolve({ dataUrl: e.target.result, duration, sizeMB });
            r.onerror = reject;
            r.readAsDataURL(wav);
        });
    } catch {
        return new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onload = (e) => resolve({
                dataUrl: e.target.result,
                duration: 180,
                sizeMB: (file.size / (1024 * 1024)).toFixed(2)
            });
            r.onerror = reject;
            r.readAsDataURL(file);
        });
    }
}

// ── Strict Admin Verification Against Supabase ──
async function verifyAdminCredentials(phoneRaw, securityCodeRaw) {
    const formats = getPhoneFormats(phoneRaw);
    if (formats.length === 0) {
        return { ok: false, reason: 'Please enter a valid registered admin phone number.' };
    }

    const secret = String(securityCodeRaw || '').trim();
    if (!secret) {
        return { ok: false, reason: 'Please enter your Special Admin Security ID.' };
    }

    const { data: userRows, error: userErr } = await withTimeout(
        supabase.from('users').select('*').in('phone', formats).eq('is_admin', true).limit(1),
        7000,
        'Unable to reach server. Please check your internet connection.'
    );
    if (userErr) throw userErr;

    const userRow = userRows?.[0];
    if (!userRow) {
        return {
            ok: false,
            reason: 'Access denied. This phone number is not authorized for administrator access.'
        };
    }

    const { data: codeRows, error: codeErr } = await withTimeout(
        supabase.from('admin_codes').select('*').eq('code', secret).limit(5),
        7000,
        'Security code verification timed out.'
    );
    if (codeErr) throw codeErr;

    const expectedName = normalizeName(`${userRow.first_name} ${userRow.last_name}`);
    const matchingCode = (codeRows || []).find((c) => {
        if (c.used_by && normalizeName(c.used_by) === expectedName) {
            return true;
        }
        return false;
    });

    if (!matchingCode) {
        // Also allow unclaimed active admin_codes ONLY if this admin has no assigned code yet
        const validUnclaimed = (codeRows || []).find((c) => c.is_valid === true && !c.used_by);
        if (!validUnclaimed) {
            return {
                ok: false,
                reason: 'Invalid Special Admin Security ID for this administrator account.'
            };
        }
        const { data: existingClaim } = await supabase
            .from('admin_codes')
            .select('id')
            .ilike('used_by', expectedName)
            .limit(1);
        if (existingClaim && existingClaim.length > 0) {
            return {
                ok: false,
                reason: 'Security ID does not match the ID assigned to this administrator.'
            };
        }
    }

    return {
        ok: true,
        admin: {
            uid: userRow.id,
            firstName: userRow.first_name,
            lastName: userRow.last_name,
            phone: userRow.phone,
            region: userRow.region,
            group: userRow.group_name,
            profileImage: userRow.profile_image || 'https://cdn-icons-png.flaticon.com/512/1144/1144760.png',
            codeUsed: secret
        }
    };
}

// ── Realtime & Initial Data Sync for Admin Console ──
async function refreshBroadcastSettings() {
    const [videoRes, audioRes] = await Promise.all([
        supabase.from('app_settings').select('*').eq('key', 'live_video').maybeSingle(),
        supabase.from('app_settings').select('*').eq('key', 'live_audio').maybeSingle()
    ]);

    if (videoRes.data?.value) consoleState.liveVideo = videoRes.data.value;
    if (audioRes.data?.value) consoleState.liveAudio = audioRes.data.value;
    updateHeaderStatusPills();
}

function initAdminRealtimeSync() {
    if (radioBroadcastChannel) return;

    radioBroadcastChannel = supabase.channel(RADIO_BROADCAST_CHANNEL, {
        config: { broadcast: { self: true } }
    });
    radioBroadcastChannel.subscribe((status) => {
        isRadioChannelReady = status === 'SUBSCRIBED';
    });

    supabase.channel('admin_console_settings_watch')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'app_settings' }, (payload) => {
            if (!currentAdmin) return;
            if (payload.new?.key === 'live_video') {
                consoleState.liveVideo = payload.new.value;
                updateHeaderStatusPills();
            } else if (payload.new?.key === 'live_audio') {
                consoleState.liveAudio = payload.new.value;
                updateHeaderStatusPills();
            }
        })
        .subscribe();

    supabase.channel('admin_console_tables_watch')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'workforce_applications' }, () => {
            if (currentAdmin && currentTask === 'workforce') renderAdminWorkforceDesk();
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'support_tickets' }, () => {
            if (currentAdmin && currentTask === 'support') renderAdminSupportDesk();
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'giving_transactions' }, () => {
            if (currentAdmin && currentTask === 'giving') renderAdminGivingDesk();
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'cell_locations' }, () => {
            if (currentAdmin && currentTask === 'cells') renderAdminCellsDesk();
        })
        .subscribe();
}

function updateHeaderStatusPills() {
    const audioPill = document.getElementById('hq-audio-status-pill');
    const videoPill = document.getElementById('hq-video-status-pill');

    if (audioPill) {
        const audioLive = Boolean(consoleState.liveAudio?.audioUrl && consoleState.liveAudio?.isLive === true);
        audioPill.className = `hq-status-pill ${audioLive ? 'live' : 'standby'}`;
        audioPill.innerHTML = audioLive
            ? '<i class="fa-solid fa-circle fa-beat-fade" style="font-size:8px;"></i> LIVE AUDIO ON AIR'
            : '<i class="fa-solid fa-radio"></i> 24/7 PLAYLIST';
    }

    if (videoPill) {
        const videoLive = Boolean(consoleState.liveVideo?.videoUrl);
        videoPill.className = `hq-status-pill ${videoLive ? 'live' : 'standby'}`;
        videoPill.innerHTML = videoLive
            ? '<i class="fa-solid fa-video"></i> LIVE VIDEO ON'
            : '<i class="fa-solid fa-video-slash"></i> VIDEO OFFLINE';
    }
}

// ── Gate Switchers & Authentication Lifecycle ──
function setAuthGateMode(mode) {
    const loginSec = document.getElementById('admin-login-section');
    const signupSec = document.getElementById('admin-signup-section');
    showInlineAlert('admin-login-error', '');
    showInlineAlert('admin-signup-error', '');

    if (mode === 'signup') {
        if (loginSec) loginSec.style.display = 'none';
        if (signupSec) signupSec.style.display = 'flex';
    } else {
        if (signupSec) signupSec.style.display = 'none';
        if (loginSec) loginSec.style.display = 'flex';
    }
}

function showUnauthorizedGate() {
    currentAdmin = null;
    const gate = document.getElementById('admin-auth-gate');
    const root = document.getElementById('admin-console-root');
    if (root) {
        root.style.display = 'none';
        root.innerHTML = '';
    }
    if (gate) gate.style.display = 'flex';
}

async function enterAuthorizedConsole(adminProfile) {
    currentAdmin = adminProfile;
    const gate = document.getElementById('admin-auth-gate');
    const root = document.getElementById('admin-console-root');
    if (gate) gate.style.display = 'none';
    if (!root) return;

    root.style.display = 'block';
    renderConsoleShell(root);
    initAdminRealtimeSync();
    await refreshBroadcastSettings();
    switchAdminTask('video');
}

function logoutAdmin() {
    stopPreviewAudio();
    localStorage.removeItem(ADMIN_SESSION_KEY);
    showUnauthorizedGate();
}

// ── Render Authorized Standalone HQ Console Shell ──
function renderConsoleShell(root) {
    const fullName = escapeHtml(`${currentAdmin.firstName} ${currentAdmin.lastName}`);
    const avatar = escapeHtml(currentAdmin.profileImage || 'https://cdn-icons-png.flaticon.com/512/1144/1144760.png');
    const region = escapeHtml(currentAdmin.region || 'HQ');

    const navItems = [
        { id: 'video', icon: 'fa-video', color: '#ef4444', label: 'Manage Video Stream' },
        { id: 'audio', icon: 'fa-tower-broadcast', color: '#f59e0b', label: 'Live Audio Broadcast' },
        { id: 'offline', icon: 'fa-power-off', color: '#f59e0b', label: 'Offline Controls' },
        { id: 'chat', icon: 'fa-comments', color: '#ef4444', label: 'Moderate Live Chat' },
        { id: 'carousel', icon: 'fa-images', color: '#38ef7d', label: 'Home Banner Slides' },
        { id: 'radio', icon: 'fa-radio', color: '#a855f7', label: 'Radio Playlist & Library' },
        { id: 'workforce', icon: 'fa-users-gear', color: '#38bdf8', label: 'Workforce Desk' },
        { id: 'cells', icon: 'fa-map-location-dot', color: '#fb923c', label: 'Home Cell Locator' },
        { id: 'support', icon: 'fa-envelope-open-text', color: '#fb923c', label: 'Support Tickets' },
        { id: 'giving', icon: 'fa-hand-holding-dollar', color: '#38ef7d', label: 'Giving Ledger' }
    ];

    root.innerHTML = `
        <div class="hq-shell">
            <header class="hq-topbar">
                <div class="hq-brand">
                    <img src="/dclm logo.png" alt="DCLM Logo">
                    <div>
                        <div class="hq-brand-title">
                            DCLM OSUN II HQ CONSOLE
                            <span class="hq-badge"><i class="fa-solid fa-shield-halved"></i> Verified Admin</span>
                        </div>
                        <div class="hq-brand-sub">${fullName} &bull; ${region}</div>
                    </div>
                </div>

                <div class="hq-top-right">
                    <span id="hq-audio-status-pill" class="hq-status-pill standby">
                        <i class="fa-solid fa-radio"></i> Checking Audio...
                    </span>
                    <span id="hq-video-status-pill" class="hq-status-pill standby">
                        <i class="fa-solid fa-video-slash"></i> Checking Video...
                    </span>
                    <img src="${avatar}" alt="${fullName}" style="width:32px;height:32px;border-radius:50%;object-fit:cover;border:1px solid rgba(255,255,255,0.2);">
                    <a href="/" class="hq-action-btn" title="Open Main Public Portal">
                        <i class="fa-solid fa-arrow-up-right-from-square"></i> Public Site
                    </a>
                    <button type="button" id="hq-logout-btn" class="hq-action-btn danger">
                        <i class="fa-solid fa-right-from-bracket"></i> Log Out
                    </button>
                </div>
            </header>

            <div class="hq-body">
                <nav class="hq-nav" aria-label="HQ Operations Navigation">
                    ${navItems.map((item) => `
                        <button type="button" class="hq-nav-btn" data-task="${item.id}">
                            <i class="fa-solid ${item.icon}" style="color:${item.color}; width:16px; text-align:center;"></i>
                            <span>${item.label}</span>
                        </button>
                    `).join('')}
                </nav>

                <section id="admin-workspace-canvas" class="hq-workspace" aria-live="polite">
                    Loading workspace...
                </section>
            </div>
        </div>
    `;

    root.querySelectorAll('.hq-nav-btn').forEach((btn) => {
        btn.addEventListener('click', () => switchAdminTask(btn.dataset.task));
    });

    const logoutBtn = document.getElementById('hq-logout-btn');
    if (logoutBtn) logoutBtn.addEventListener('click', logoutAdmin);
}

// ── Workspace Task Router ──
function switchAdminTask(task) {
    currentTask = task;
    stopPreviewAudio();

    document.querySelectorAll('.hq-nav-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.task === task);
    });

    const canvas = document.getElementById('admin-workspace-canvas');
    if (!canvas) return;

    if (task === 'video') renderVideoWorkspace(canvas);
    else if (task === 'audio') renderAudioWorkspace(canvas);
    else if (task === 'offline') renderOfflineWorkspace(canvas);
    else if (task === 'chat') renderChatWorkspace(canvas);
    else if (task === 'carousel') renderCarouselWorkspace(canvas);
    else if (task === 'radio') renderRadioWorkspace(canvas);
    else if (task === 'workforce') renderWorkforceWorkspace(canvas);
    else if (task === 'cells') renderCellsWorkspace(canvas);
    else if (task === 'support') renderSupportWorkspace(canvas);
    else if (task === 'giving') renderGivingWorkspace(canvas);
}

// ── 1. Video Stream Workspace ──
function renderVideoWorkspace(canvas) {
    const currentUrl = escapeHtml(consoleState.liveVideo?.videoUrl || '');
    const currentAnnounce = escapeHtml(consoleState.liveVideo?.announcement || '');

    canvas.innerHTML = `
        <div class="hq-ws-header">
            <h2 class="hq-ws-title" style="color:#f87171;">
                <i class="fa-solid fa-video"></i> Live Video Stream Settings
            </h2>
        </div>
        <p class="hq-ws-desc">Configure sanctuary live feeds synced directly to all members on the Watch Live page — supports YouTube Live, Facebook Live, HLS (.m3u8), and direct MP4 URLs.</p>

        <form id="admin-video-stream-form" class="hq-form">
            <div>
                <label class="hq-label" for="canvas-video-url">Video Stream URL (YouTube, Facebook, HLS .m3u8, MP4)</label>
                <input type="text" id="canvas-video-url" class="hq-input" value="${currentUrl}" placeholder="e.g. https://www.youtube.com/watch?v=... or https://domain.com/live.m3u8">
            </div>
            <div>
                <label class="hq-label" for="canvas-video-announcement">Video Scroll Announcement</label>
                <textarea id="canvas-video-announcement" class="hq-textarea" rows="3" placeholder="Enter scrolling notification text...">${currentAnnounce}</textarea>
            </div>
            <div style="display:flex; gap:10px; flex-wrap:wrap;">
                <button type="submit" class="hq-btn hq-btn-red" style="flex:1;">
                    <i class="fa-solid fa-paper-plane"></i> Publish Live Video Feed
                </button>
                <button type="button" id="video-quick-offline-btn" class="hq-btn hq-btn-amber">
                    <i class="fa-solid fa-video-slash"></i> Set Offline
                </button>
            </div>
        </form>
    `;

    document.getElementById('video-quick-offline-btn')?.addEventListener('click', setVideoStreamOffline);

    document.getElementById('admin-video-stream-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const url = document.getElementById('canvas-video-url').value.trim();
        const text = document.getElementById('canvas-video-announcement').value.trim();
        const btn = e.target.querySelector("button[type='submit']");
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Publishing Video...';

        try {
            const adminName = `${currentAdmin.firstName} ${currentAdmin.lastName}`.trim();
            const payload = {
                videoUrl: url,
                announcement: text,
                lastUpdated: new Date().toISOString(),
                updatedBy: adminName
            };
            const { error } = await supabase.from('app_settings').upsert({
                key: 'live_video',
                value: payload,
                last_updated: new Date().toISOString(),
                updated_by: adminName
            });
            if (error) throw error;

            consoleState.liveVideo = payload;
            updateHeaderStatusPills();
            alert('Live Video Feed published to the main portal!');
        } catch (err) {
            alert('Publish failed: ' + err.message);
        } finally {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Publish Live Video Feed';
        }
    });
}

// ── 2. Live Audio Broadcast Workspace ──
function renderAudioWorkspace(canvas) {
    const currentUrl = escapeHtml(consoleState.liveAudio?.audioUrl || '');
    const currentAnnounce = escapeHtml(consoleState.liveAudio?.announcement || '');
    const currentTitle = escapeHtml(consoleState.liveAudio?.title || 'DCLM OSUN II LIVE SANCTUARY BROADCAST');
    const isLive = Boolean(consoleState.liveAudio?.audioUrl && consoleState.liveAudio?.isLive === true);

    canvas.innerHTML = `
        <div class="hq-ws-header">
            <h2 class="hq-ws-title" style="color:#fbbf24;">
                <i class="fa-solid fa-tower-broadcast"></i> Live Audio Broadcast Studio
            </h2>
            <span class="hq-status-pill ${isLive ? 'live' : 'standby'}">
                ${isLive ? 'LIVE STREAM ONLINE' : '24/7 PLAYLIST ACTIVE'}
            </span>
        </div>
        <p class="hq-ws-desc">Broadcast live service audio (WebSocket/Icecast/BUTT/Shoutcast/Zeno/HLS) to every listener on the main website with sub-second live switching.</p>

        <form id="admin-audio-stream-form" class="hq-form">
            <div>
                <label class="hq-label" for="canvas-audio-url">Audio Stream URL</label>
                <input type="text" id="canvas-audio-url" class="hq-input" value="${currentUrl}" placeholder="e.g. https://your-tunnel.trycloudflare.com/live" required>
            </div>
            <div>
                <label class="hq-label" for="canvas-audio-title">Broadcast Service Title</label>
                <input type="text" id="canvas-audio-title" class="hq-input" value="${currentTitle}" placeholder="e.g. Sunday Worship Service - Pastor W.F. Kumuyi">
            </div>
            <div>
                <label class="hq-label" for="canvas-audio-announcement">Live Preacher / Speaker Name</label>
                <textarea id="canvas-audio-announcement" class="hq-textarea" rows="2" placeholder="e.g. Pastor W.F. Kumuyi / Osun State HQ Pulpit">${currentAnnounce}</textarea>
            </div>

            <div style="display:flex; flex-direction:column; gap:10px; margin-top:4px;">
                <button type="submit" class="hq-btn hq-btn-primary">
                    <i class="fa-solid fa-tower-broadcast"></i> Publish &amp; Go Live (All Devices)
                </button>
                <button type="button" id="force-kill-audio-btn" class="hq-btn hq-btn-red">
                    <i class="fa-solid fa-power-off"></i> FORCE END &amp; KILL ALL STREAMS (ALL DEVICES)
                </button>
            </div>
        </form>

        <div class="hq-guide-box">
            <div style="font-size:11.5px; font-weight:800; color:#38bdf8; text-transform:uppercase; letter-spacing:0.4px;">
                <i class="fa-solid fa-sliders"></i> Ultra-Low Latency Studio &amp; vMix / BUTT Setup
            </div>
            <div>
                <strong style="color:#fbbf24;">1. Routing Audio from vMix / PC:</strong> Set vMix Bus A to <b>VB-Audio Cable</b> and pick <b>CABLE Output</b> in BUTT Audio Device.
            </div>
            <div>
                <strong style="color:#38ef7d;">2. Zero-Dropout Mobile Stream:</strong> Set BUTT bitrate to <b>64 kbps (or 48 kbps) Mono</b> (~8 KB/s) so listeners on 2G/3G networks stay smooth.
            </div>
            <div>
                <strong style="color:#38bdf8;">3. Sub-Second Delay:</strong> Set BUTT buffer size to <b>50ms</b>; local relay streams frame-aligned MP3 over WebSocket (/ws-live) &amp; 12KB burst HTTP.
            </div>
        </div>
    `;

    document.getElementById('force-kill-audio-btn')?.addEventListener('click', setAudioStreamOffline);

    document.getElementById('admin-audio-stream-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const url = document.getElementById('canvas-audio-url').value.trim();
        const title = document.getElementById('canvas-audio-title').value.trim() || 'DCLM OSUN II LIVE BROADCAST';
        const speaker = document.getElementById('canvas-audio-announcement').value.trim() || 'Osun State HQ Pulpit';
        const btn = e.target.querySelector("button[type='submit']");

        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Publishing Audio...';

        try {
            const adminName = `${currentAdmin.firstName} ${currentAdmin.lastName}`.trim();
            const payload = {
                audioUrl: url,
                title,
                speaker,
                announcement: speaker,
                isLive: true,
                lastUpdated: new Date().toISOString(),
                updatedBy: adminName
            };

            const { error: err1 } = await supabase.from('app_settings').upsert({
                key: 'live_audio',
                value: payload,
                last_updated: new Date().toISOString(),
                updated_by: adminName
            });
            if (err1) throw err1;

            const { error: err2 } = await supabase.from('app_settings').upsert({
                key: 'radio_broadcast',
                value: {
                    activeTrackId: 'live',
                    startedAt: Date.now(),
                    title,
                    speaker,
                    audioUrl: url,
                    duration: 999999
                },
                last_updated: new Date().toISOString()
            });
            if (err2) throw err2;

            consoleState.liveAudio = payload;
            updateHeaderStatusPills();
            alert('Live Audio Broadcast is now active across all listener devices!');
            switchAdminTask('audio');
        } catch (err) {
            alert('Publish failed: ' + err.message);
        } finally {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-tower-broadcast"></i> Publish & Go Live (All Devices)';
        }
    });
}

// ── 3. Offline & Standby Workspace ──
function renderOfflineWorkspace(canvas) {
    canvas.innerHTML = `
        <h2 class="hq-ws-title" style="color:#fbbf24; margin-bottom:6px;">
            <i class="fa-solid fa-power-off"></i> Standby &amp; Offline Controls
        </h2>
        <p class="hq-ws-desc">Switch live video and live radio streams offline immediately across the entire public website.</p>
        <div style="display:flex; flex-direction:column; gap:12px; max-width:460px;">
            <button type="button" id="offline-video-btn" class="hq-btn hq-btn-red">
                <i class="fa-solid fa-video-slash"></i> Turn Live Video Offline
            </button>
            <button type="button" id="offline-audio-btn" class="hq-btn hq-btn-amber">
                <i class="fa-solid fa-microphone-slash"></i> Turn Live Audio Offline (Resume 24/7 Playlist)
            </button>
        </div>
    `;

    document.getElementById('offline-video-btn')?.addEventListener('click', setVideoStreamOffline);
    document.getElementById('offline-audio-btn')?.addEventListener('click', setAudioStreamOffline);
}

async function setVideoStreamOffline() {
    if (!confirm('Confirm turning the live video feed offline on the public portal?')) return;
    try {
        const adminName = `${currentAdmin.firstName} ${currentAdmin.lastName}`.trim();
        const payload = {
            videoUrl: '',
            announcement: 'DCLM OSUN 2 HQ Video Feed Offline. Enjoy our offline resources.',
            lastUpdated: new Date().toISOString(),
            updatedBy: adminName
        };
        const { error } = await supabase.from('app_settings').upsert({
            key: 'live_video',
            value: payload,
            last_updated: new Date().toISOString(),
            updated_by: adminName
        });
        if (error) throw error;

        consoleState.liveVideo = payload;
        updateHeaderStatusPills();
        alert('Video feed set offline on the public website.');
    } catch (err) {
        alert('Offline toggle failed: ' + err.message);
    }
}

async function setAudioStreamOffline() {
    if (!confirm('Confirm ending live audio? All connected public listeners will disconnect from live audio and resume the 24/7 playlist.')) return;
    try {
        const adminName = `${currentAdmin.firstName} ${currentAdmin.lastName}`.trim();
        const payload = {
            audioUrl: '',
            isLive: false,
            announcement: 'DCLM OSUN 2 HQ Audio Feed Offline.',
            lastUpdated: new Date().toISOString(),
            updatedBy: adminName
        };

        const { error } = await supabase.from('app_settings').upsert({
            key: 'live_audio',
            value: payload,
            last_updated: new Date().toISOString(),
            updated_by: adminName
        });
        if (error) throw error;

        await supabase.from('app_settings').delete().eq('key', 'radio_broadcast');

        if (radioBroadcastChannel && isRadioChannelReady) {
            await radioBroadcastChannel.send({
                type: 'broadcast',
                event: 'FORCE_END_LIVE_STREAM',
                payload: { timestamp: Date.now() }
            });
        }

        consoleState.liveAudio = payload;
        updateHeaderStatusPills();
        alert('Live audio ended and broadcast kill signal delivered to all devices.');
        if (currentTask === 'audio') switchAdminTask('audio');
    } catch (err) {
        alert('Offline toggle failed: ' + err.message);
    }
}

// ── 4. Chat Moderation Workspace ──
async function renderChatWorkspace(canvas) {
    canvas.innerHTML = `
        <div class="hq-ws-header">
            <h2 class="hq-ws-title" style="color:#f87171;">
                <i class="fa-solid fa-comments"></i> Moderate Live Chat
            </h2>
            <button type="button" id="purge-all-chat-btn" class="hq-btn hq-btn-red" style="padding:8px 14px; font-size:12px;">
                <i class="fa-solid fa-trash-can"></i> Purge All Messages
            </button>
        </div>
        <p class="hq-ws-desc">Review and delete individual messages or clear all live fellowship chat messages from the database.</p>
        <div id="admin-chat-moderation-list" class="hq-list">Loading chat history...</div>
    `;

    document.getElementById('purge-all-chat-btn')?.addEventListener('click', clearAllChatMessages);
    await loadChatMessagesList();
}

async function loadChatMessagesList() {
    const listEl = document.getElementById('admin-chat-moderation-list');
    if (!listEl) return;

    const { data, error } = await supabase
        .from('live_chat_messages')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(80);

    if (error) {
        listEl.innerHTML = `<span style="color:#f87171;font-size:12px;">Failed to load messages: ${escapeHtml(error.message)}</span>`;
        return;
    }

    if (!data || data.length === 0) {
        listEl.innerHTML = '<span style="color:#94a3b8;font-size:12px;padding:12px 0;text-align:center;">Live chat database is empty.</span>';
        return;
    }

    listEl.innerHTML = data.map((m) => `
        <div class="hq-list-item">
            <div style="flex:1; min-width:0;">
                <div style="font-size:12px; font-weight:700; color:#ffffff;">
                    ${escapeHtml(m.sender_name || 'Member')}
                    <span style="font-size:10px; font-weight:500; color:#94a3b8; margin-left:6px;">${escapeHtml(m.location || '')}</span>
                </div>
                <div style="font-size:12px; color:#cbd5e1; margin-top:3px; word-break:break-word;">${escapeHtml(m.message)}</div>
            </div>
            <button type="button" class="hq-icon-btn chat-del-btn" data-id="${escapeHtml(m.id)}" style="background:rgba(239,68,68,0.15);color:#f87171;" title="Delete message">
                <i class="fa-solid fa-trash-can"></i>
            </button>
        </div>
    `).join('');

    listEl.querySelectorAll('.chat-del-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            await supabase.from('live_chat_messages').delete().eq('id', btn.dataset.id);
            loadChatMessagesList();
        });
    });
}

async function clearAllChatMessages() {
    if (!confirm('Are you sure you want to permanently clear all live chat messages?')) return;
    try {
        const { error } = await supabase.from('live_chat_messages').delete().neq('id', 0);
        if (error) throw error;
        alert('All live chat messages purged!');
        loadChatMessagesList();
    } catch (err) {
        alert('Failed to clear chat: ' + err.message);
    }
}

// ── 5. Home Carousel Banners Workspace ──
function renderCarouselWorkspace(canvas) {
    canvas.innerHTML = `
        <h2 class="hq-ws-title" style="color:#38ef7d; margin-bottom:6px;">
            <i class="fa-solid fa-images"></i> Manage Home Banner Slides
        </h2>
        <p class="hq-ws-desc">Upload compressed promotional graphics or remove outdated slides on the main app home screen.</p>

        <form id="admin-carousel-form" class="hq-form">
            <div>
                <label class="hq-label" for="banner-file-input">Select Slide Image File</label>
                <input type="file" id="banner-file-input" class="hq-input" accept="image/*" required>
            </div>
            <button type="submit" class="hq-btn hq-btn-primary">
                <i class="fa-solid fa-cloud-arrow-up"></i> Upload &amp; Add Banner Slide
            </button>
        </form>

        <hr class="hq-divider">
        <div id="admin-banners-list" class="hq-list">Loading slides...</div>
    `;

    document.getElementById('admin-carousel-form')?.addEventListener('submit', handleAddCarouselBanner);
    renderAdminBannersList();
}

async function renderAdminBannersList() {
    const listEl = document.getElementById('admin-banners-list');
    if (!listEl) return;

    const { data, error } = await supabase.from('carousel_banners').select('*').order('created_at', { ascending: false });
    if (error) {
        listEl.innerHTML = `<span style="color:#f87171;font-size:12px;">${escapeHtml(error.message)}</span>`;
        return;
    }

    if (!data || data.length === 0) {
        listEl.innerHTML = '<span style="color:#94a3b8;font-size:12px;text-align:center;">No active banner slides.</span>';
        return;
    }

    listEl.innerHTML = data.map((b) => `
        <div class="hq-list-item">
            <img src="${escapeHtml(b.image_url)}" alt="Banner Slide" style="width:68px;height:42px;object-fit:cover;border-radius:6px;flex-shrink:0;">
            <div style="flex:1;min-width:0;">
                <div style="font-size:12px;font-weight:700;color:#ffffff;">Slide #${escapeHtml(b.id)}</div>
                <div style="font-size:10.5px;color:#94a3b8;">Added ${new Date(b.created_at).toLocaleDateString()}</div>
            </div>
            <button type="button" class="hq-icon-btn banner-del-btn" data-id="${escapeHtml(b.id)}" style="background:rgba(239,68,68,0.15);color:#f87171;" title="Delete Slide">
                <i class="fa-solid fa-trash-can"></i>
            </button>
        </div>
    `).join('');

    listEl.querySelectorAll('.banner-del-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            if (!confirm('Delete this banner slide?')) return;
            await supabase.from('carousel_banners').delete().eq('id', btn.dataset.id);
            renderAdminBannersList();
        });
    });
}

async function handleAddCarouselBanner(e) {
    e.preventDefault();
    const file = document.getElementById('banner-file-input')?.files?.[0];
    if (!file) return;

    const btn = e.target.querySelector("button[type='submit']");
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Uploading Slide...';

    try {
        const compressed = await compressBannerImage(file);
        const { error } = await supabase.from('carousel_banners').insert({ image_url: compressed });
        if (error) throw error;
        e.target.reset();
        renderAdminBannersList();
        alert('Banner slide added to main home screen!');
    } catch (err) {
        alert('Failed to add banner: ' + err.message);
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-cloud-arrow-up"></i> Upload & Add Banner Slide';
    }
}

// ── 6. Radio Playlist & Library Workspace ──
function stopPreviewAudio() {
    if (previewAudioElement) {
        previewAudioElement.pause();
        previewAudioElement.src = '';
        previewAudioElement = null;
    }
    previewingTrackId = null;
}

function renderRadioWorkspace(canvas) {
    canvas.innerHTML = `
        <h2 class="hq-ws-title" style="color:#c084fc; margin-bottom:6px;">
            <i class="fa-solid fa-radio"></i> Manage Radio Playlists &amp; Audio Library
        </h2>
        <p class="hq-ws-desc">Upload sermons or choir tracks synced directly to both the 24/7 radio engine and member Audio Library.</p>

        <form id="admin-radio-form" class="hq-form">
            <div class="hq-field-grid">
                <div>
                    <label class="hq-label" for="radio-title-input">Audio Track Title</label>
                    <input type="text" id="radio-title-input" class="hq-input" placeholder="e.g. Holiness Message" required>
                </div>
                <div>
                    <label class="hq-label" for="radio-speaker-input">Speaker / Minister</label>
                    <input type="text" id="radio-speaker-input" class="hq-input" placeholder="e.g. Pastor W.F. Kumuyi" required>
                </div>
            </div>

            <div>
                <label class="hq-label" for="radio-input-method">Source Method</label>
                <select id="radio-input-method" class="hq-select">
                    <option value="url">Audio Media URL (.MP3)</option>
                    <option value="file">Upload Audio File from Device</option>
                </select>
            </div>

            <div id="radio-url-group">
                <label class="hq-label" for="radio-url-input">Audio Media URL (.MP3)</label>
                <input type="url" id="radio-url-input" class="hq-input" placeholder="https://domain.com/audio/track.mp3" required>
            </div>

            <div id="radio-file-group" style="display:none;">
                <label class="hq-label" for="radio-file-input">Select Audio File (.MP3 / .WAV / .M4A)</label>
                <input type="file" id="radio-file-input" class="hq-input" accept="audio/mpeg,audio/mp3,audio/*">
            </div>

            <button type="submit" class="hq-btn hq-btn-purple">
                <i class="fa-solid fa-plus"></i> Add Track to Radio Playlist
            </button>
        </form>

        <hr class="hq-divider">
        <div id="admin-tracks-list" class="hq-list">Loading playlist...</div>
    `;

    const methodSel = document.getElementById('radio-input-method');
    methodSel?.addEventListener('change', () => {
        const isUrl = methodSel.value === 'url';
        document.getElementById('radio-url-group').style.display = isUrl ? 'block' : 'none';
        document.getElementById('radio-file-group').style.display = isUrl ? 'none' : 'block';
        document.getElementById('radio-url-input').required = isUrl;
        document.getElementById('radio-file-input').required = !isUrl;
    });

    document.getElementById('admin-radio-form')?.addEventListener('submit', handleAddRadioTrack);
    renderAdminTracksList();
}

async function renderAdminTracksList() {
    const listEl = document.getElementById('admin-tracks-list');
    if (!listEl) return;

    const { data, error } = await supabase
        .from('radio_tracks')
        .select('id, title, speaker, duration, created_at')
        .order('created_at', { ascending: false });

    if (error) {
        listEl.innerHTML = `<span style="color:#f87171;font-size:12px;">${escapeHtml(error.message)}</span>`;
        return;
    }

    if (!data || data.length === 0) {
        listEl.innerHTML = '<span style="color:#94a3b8;font-size:12px;text-align:center;">No audio tracks in database.</span>';
        return;
    }

    listEl.innerHTML = data.map((t) => {
        const dur = t.duration ? `${Math.floor(t.duration / 60)}m ${t.duration % 60}s` : 'Unknown duration';
        const isPlaying = String(previewingTrackId) === String(t.id);
        return `
            <div class="hq-list-item">
                <div style="flex:1; min-width:0;">
                    <div style="font-size:12.5px; font-weight:700; color:#ffffff; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(t.title)}</div>
                    <div style="font-size:10.5px; color:#cbd5e1;">${escapeHtml(t.speaker)} &bull; ${escapeHtml(dur)}</div>
                </div>
                <div style="display:flex; gap:6px;">
                    <button type="button" class="hq-icon-btn track-preview-btn" data-id="${escapeHtml(t.id)}" style="background:rgba(168,85,247,0.2);color:#c084fc;" title="${isPlaying ? 'Stop Preview' : 'Preview Track'}">
                        <i class="fa-solid ${isPlaying ? 'fa-stop' : 'fa-play'}"></i>
                    </button>
                    <button type="button" class="hq-icon-btn track-del-btn" data-id="${escapeHtml(t.id)}" style="background:rgba(239,68,68,0.15);color:#f87171;" title="Delete Track">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </div>
            </div>
        `;
    }).join('');

    listEl.querySelectorAll('.track-preview-btn').forEach((btn) => {
        btn.addEventListener('click', () => toggleAdminTrackPreview(btn.dataset.id));
    });

    listEl.querySelectorAll('.track-del-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            if (!confirm('Confirm deleting this audio track?')) return;
            await supabase.from('radio_tracks').delete().eq('id', btn.dataset.id);
            renderAdminTracksList();
        });
    });
}

async function toggleAdminTrackPreview(trackId) {
    if (String(previewingTrackId) === String(trackId)) {
        stopPreviewAudio();
        renderAdminTracksList();
        return;
    }

    stopPreviewAudio();
    const { data, error } = await supabase.from('radio_tracks').select('audio_url').eq('id', trackId).maybeSingle();
    if (error || !data?.audio_url) {
        alert('Unable to load track audio URL.');
        return;
    }

    previewAudioElement = new Audio(data.audio_url);
    previewingTrackId = trackId;
    previewAudioElement.onended = () => {
        stopPreviewAudio();
        renderAdminTracksList();
    };
    previewAudioElement.play().catch((err) => {
        alert('Playback error: ' + err.message);
        stopPreviewAudio();
    });
    renderAdminTracksList();
}

async function handleAddRadioTrack(e) {
    e.preventDefault();
    const title = document.getElementById('radio-title-input').value.trim();
    const speaker = document.getElementById('radio-speaker-input').value.trim();
    const method = document.getElementById('radio-input-method').value;
    const btn = e.target.querySelector("button[type='submit']");

    let finalUrl = '';
    let file = null;
    if (method === 'url') {
        finalUrl = document.getElementById('radio-url-input').value.trim();
        if (!finalUrl) return;
    } else {
        file = document.getElementById('radio-file-input')?.files?.[0];
        if (!file) return;
    }

    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Processing Audio...';

    try {
        let duration = 180;
        if (file) {
            const compressed = await compressAudioFile(file);
            finalUrl = compressed.dataUrl;
            duration = compressed.duration || 180;
        } else {
            duration = await new Promise((resolve) => {
                const audio = new Audio();
                audio.addEventListener('loadedmetadata', () => resolve(Math.round(audio.duration) || 180));
                audio.addEventListener('error', () => resolve(180));
                audio.src = finalUrl;
                setTimeout(() => resolve(180), 2200);
            });
        }

        const { error } = await supabase.from('radio_tracks').insert({
            title,
            speaker,
            audio_url: finalUrl,
            duration
        });
        if (error) throw error;

        e.target.reset();
        document.getElementById('radio-url-group').style.display = 'block';
        document.getElementById('radio-file-group').style.display = 'none';
        renderAdminTracksList();
        alert('Audio track added cleanly!');
    } catch (err) {
        alert('Failed to add track: ' + err.message);
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-plus"></i> Add Track to Radio Playlist';
    }
}

// ── 7. Workforce Desk Workspace ──
function renderWorkforceWorkspace(canvas) {
    canvas.innerHTML = `
        <h2 class="hq-ws-title" style="color:#38bdf8; margin-bottom:6px;">
            <i class="fa-solid fa-users-gear"></i> Workforce &amp; Ministry Departments Desk
        </h2>
        <p class="hq-ws-desc">Approve or reject member department applications and manage church departments.</p>

        <h3 style="font-size:12px; color:#cbd5e1; text-transform:uppercase; margin-bottom:8px;">Pending Applications</h3>
        <div id="admin-workforce-apps" class="hq-list" style="margin-bottom:20px;">Loading applications...</div>

        <h3 style="font-size:12px; color:#cbd5e1; text-transform:uppercase; margin-bottom:8px;">Active Departments</h3>
        <div id="admin-workforce-depts" class="hq-list" style="margin-bottom:20px;">Loading departments...</div>

        <hr class="hq-divider">
        <h3 style="font-size:12px; color:#cbd5e1; text-transform:uppercase; margin-bottom:10px;">Create New Department</h3>
        <form id="admin-dept-form" class="hq-form">
            <div class="hq-field-grid">
                <input type="text" id="add-dept-name" class="hq-input" placeholder="Department Name" required>
                <input type="text" id="add-dept-leader" class="hq-input" placeholder="Leader Name" required>
            </div>
            <div class="hq-field-grid">
                <input type="text" id="add-dept-schedule" class="hq-input" placeholder="Meeting Schedule" required>
                <select id="add-dept-icon" class="hq-select">
                    <option value="fa-music">Music Icon</option>
                    <option value="fa-users">Users Icon</option>
                    <option value="fa-shield-halved">Shield Icon</option>
                    <option value="fa-video">Video Icon</option>
                    <option value="fa-book">Book Icon</option>
                </select>
            </div>
            <div class="hq-field-grid">
                <input type="text" id="add-dept-color" class="hq-input" placeholder="Hex Color (e.g. #38bdf8)" required>
                <input type="text" id="add-dept-announce" class="hq-input" placeholder="Active Announcement" required>
            </div>
            <textarea id="add-dept-desc" class="hq-textarea" rows="2" placeholder="Brief description..." required></textarea>
            <textarea id="add-dept-duties" class="hq-textarea" rows="2" placeholder="Duties (one per line)..." required></textarea>
            <button type="submit" class="hq-btn hq-btn-blue">
                <i class="fa-solid fa-plus"></i> Create Department
            </button>
        </form>
    `;

    document.getElementById('admin-dept-form')?.addEventListener('submit', handleAddDepartment);
    renderAdminWorkforceDesk();
}

async function renderAdminWorkforceDesk() {
    const appsEl = document.getElementById('admin-workforce-apps');
    const deptsEl = document.getElementById('admin-workforce-depts');
    if (!appsEl || !deptsEl) return;

    const [deptsRes, appsRes] = await Promise.all([
        supabase.from('workforce_departments').select('*'),
        supabase.from('workforce_applications').select('*')
    ]);

    const depts = deptsRes.data || [];
    const apps = (appsRes.data || []).filter((a) => a.status === 'pending');

    if (apps.length === 0) {
        appsEl.innerHTML = '<span style="color:#94a3b8;font-size:12px;">No pending workforce applications.</span>';
    } else {
        appsEl.innerHTML = apps.map((a) => {
            const dept = depts.find((d) => String(d.id) === String(a.department_id));
            return `
                <div class="hq-list-item">
                    <div style="flex:1; min-width:0;">
                        <div style="font-size:12px; font-weight:700; color:#ffffff;">Applicant: ${escapeHtml(String(a.user_id || '').substring(0, 8))}...</div>
                        <div style="font-size:11px; color:#cbd5e1;">Department: ${escapeHtml(dept ? dept.name : a.department_id)}</div>
                    </div>
                    <div style="display:flex; gap:6px;">
                        <button type="button" class="hq-icon-btn app-status-btn" data-id="${escapeHtml(a.id)}" data-status="approved" style="background:rgba(56,239,125,0.16);color:#38ef7d;" title="Approve">
                            <i class="fa-solid fa-check"></i>
                        </button>
                        <button type="button" class="hq-icon-btn app-status-btn" data-id="${escapeHtml(a.id)}" data-status="rejected" style="background:rgba(239,68,68,0.15);color:#f87171;" title="Reject">
                            <i class="fa-solid fa-xmark"></i>
                        </button>
                    </div>
                </div>
            `;
        }).join('');

        appsEl.querySelectorAll('.app-status-btn').forEach((btn) => {
            btn.addEventListener('click', async () => {
                await supabase.from('workforce_applications').update({ status: btn.dataset.status }).eq('id', btn.dataset.id);
                renderAdminWorkforceDesk();
            });
        });
    }

    if (depts.length === 0) {
        deptsEl.innerHTML = '<span style="color:#94a3b8;font-size:12px;">No active departments.</span>';
    } else {
        deptsEl.innerHTML = depts.map((d) => `
            <div class="hq-list-item">
                <div style="flex:1; min-width:0;">
                    <div style="font-size:12px; font-weight:700; color:#ffffff;">${escapeHtml(d.name)}</div>
                    <div style="font-size:11px; color:#cbd5e1;">Leader: ${escapeHtml(d.leader_name || 'N/A')} &bull; ${escapeHtml(d.meeting_schedule || '')}</div>
                </div>
                <button type="button" class="hq-icon-btn dept-del-btn" data-id="${escapeHtml(d.id)}" data-name="${escapeHtml(d.name)}" style="background:rgba(239,68,68,0.15);color:#f87171;" title="Delete Department">
                    <i class="fa-solid fa-trash-can"></i>
                </button>
            </div>
        `).join('');

        deptsEl.querySelectorAll('.dept-del-btn').forEach((btn) => {
            btn.addEventListener('click', async () => {
                if (!confirm(`Delete department "${btn.dataset.name}"?`)) return;
                await supabase.from('workforce_departments').delete().eq('id', btn.dataset.id);
                renderAdminWorkforceDesk();
            });
        });
    }
}

async function handleAddDepartment(e) {
    e.preventDefault();
    const name = document.getElementById('add-dept-name').value.trim();
    const id = 'dept_' + name.toLowerCase().replace(/[^a-z0-9]/g, '_');
    const duties = document.getElementById('add-dept-duties').value.split('\n').map((d) => d.trim()).filter(Boolean);

    try {
        const { error } = await supabase.from('workforce_departments').insert({
            id,
            name,
            icon: document.getElementById('add-dept-icon').value,
            color: document.getElementById('add-dept-color').value.trim(),
            description: document.getElementById('add-dept-desc').value.trim(),
            meeting_schedule: document.getElementById('add-dept-schedule').value.trim(),
            leader_name: document.getElementById('add-dept-leader').value.trim(),
            duties,
            announcements: document.getElementById('add-dept-announce').value.trim()
        });
        if (error) throw error;
        e.target.reset();
        renderAdminWorkforceDesk();
        alert('Department created!');
    } catch (err) {
        alert('Create department failed: ' + err.message);
    }
}

// ── 8. Home Cell Locator Workspace ──
function renderCellsWorkspace(canvas) {
    canvas.innerHTML = `
        <h2 class="hq-ws-title" style="color:#fb923c; margin-bottom:6px;">
            <i class="fa-solid fa-map-location-dot"></i> Manage Home Cells
        </h2>
        <p class="hq-ws-desc">Add or remove fellowship home cell centers synced directly to the member Cell Locator map.</p>

        <h3 style="font-size:12px; color:#cbd5e1; text-transform:uppercase; margin-bottom:8px;">Active Home Cells</h3>
        <div id="admin-cells-list" class="hq-list" style="margin-bottom:20px;">Loading cells...</div>

        <hr class="hq-divider">
        <h3 style="font-size:12px; color:#cbd5e1; text-transform:uppercase; margin-bottom:10px;">Register New Home Cell</h3>
        <form id="admin-cell-form" class="hq-form">
            <div class="hq-field-grid">
                <input type="text" id="cl-new-name" class="hq-input" placeholder="Cell Name" required>
                <input type="text" id="cl-new-leader" class="hq-input" placeholder="Leader Name" required>
            </div>
            <div class="hq-field-grid">
                <input type="text" id="cl-new-phone" class="hq-input" placeholder="Leader Phone" required>
                <input type="text" id="cl-new-region" class="hq-input" placeholder="Region / Location" required>
            </div>
            <div class="hq-field-grid">
                <input type="text" id="cl-new-schedule" class="hq-input" placeholder="Meeting Schedule" required>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                    <input type="number" step="any" id="cl-new-lat" class="hq-input" placeholder="Latitude" required>
                    <input type="number" step="any" id="cl-new-lng" class="hq-input" placeholder="Longitude" required>
                </div>
            </div>
            <textarea id="cl-new-address" class="hq-textarea" rows="2" placeholder="Full meeting address details..." required></textarea>
            <button type="submit" class="hq-btn hq-btn-amber">
                <i class="fa-solid fa-plus"></i> Register Home Cell
            </button>
        </form>
    `;

    document.getElementById('admin-cell-form')?.addEventListener('submit', handleAddCell);
    renderAdminCellsDesk();
}

async function renderAdminCellsDesk() {
    const listEl = document.getElementById('admin-cells-list');
    if (!listEl) return;

    const { data, error } = await supabase.from('cell_locations').select('*').order('name', { ascending: true });
    if (error) {
        listEl.innerHTML = `<span style="color:#f87171;font-size:12px;">${escapeHtml(error.message)}</span>`;
        return;
    }

    if (!data || data.length === 0) {
        listEl.innerHTML = '<span style="color:#94a3b8;font-size:12px;">No registered home cells.</span>';
        return;
    }

    listEl.innerHTML = data.map((c) => `
        <div class="hq-list-item">
            <div style="flex:1; min-width:0;">
                <div style="font-size:12px; font-weight:700; color:#ffffff;">${escapeHtml(c.name)}</div>
                <div style="font-size:11px; color:#cbd5e1;">Leader: ${escapeHtml(c.leader_name || 'N/A')} (${escapeHtml(c.region || '')})</div>
            </div>
            <button type="button" class="hq-icon-btn cell-del-btn" data-id="${escapeHtml(c.id)}" data-name="${escapeHtml(c.name)}" style="background:rgba(239,68,68,0.15);color:#f87171;" title="Delete Cell">
                <i class="fa-solid fa-trash-can"></i>
            </button>
        </div>
    `).join('');

    listEl.querySelectorAll('.cell-del-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            if (!confirm(`Delete home cell "${btn.dataset.name}"?`)) return;
            await supabase.from('cell_locations').delete().eq('id', btn.dataset.id);
            renderAdminCellsDesk();
        });
    });
}

async function handleAddCell(e) {
    e.preventDefault();
    const name = document.getElementById('cl-new-name').value.trim();
    const id = 'cell_' + name.toLowerCase().replace(/[^a-z0-9]/g, '_');

    try {
        const { error } = await supabase.from('cell_locations').insert({
            id,
            name,
            address: document.getElementById('cl-new-address').value.trim(),
            leader_name: document.getElementById('cl-new-leader').value.trim(),
            leader_phone: document.getElementById('cl-new-phone').value.trim(),
            meeting_schedule: document.getElementById('cl-new-schedule').value.trim(),
            region: document.getElementById('cl-new-region').value.trim(),
            latitude: parseFloat(document.getElementById('cl-new-lat').value) || 0,
            longitude: parseFloat(document.getElementById('cl-new-lng').value) || 0
        });
        if (error) throw error;
        e.target.reset();
        renderAdminCellsDesk();
        alert('Home cell created!');
    } catch (err) {
        alert('Create cell failed: ' + err.message);
    }
}

// ── 9. Support Desk Workspace ──
function renderSupportWorkspace(canvas) {
    canvas.innerHTML = `
        <h2 class="hq-ws-title" style="color:#fb923c; margin-bottom:6px;">
            <i class="fa-solid fa-envelope-open-text"></i> Support Desk Tickets
        </h2>
        <p class="hq-ws-desc">Manage and resolve technical or fellowship inquiries submitted from the public app.</p>
        <div id="admin-support-tickets" class="hq-list">Loading tickets...</div>
    `;
    renderAdminSupportDesk();
}

async function renderAdminSupportDesk() {
    const listEl = document.getElementById('admin-support-tickets');
    if (!listEl) return;

    const { data, error } = await supabase.from('support_tickets').select('*').order('created_at', { ascending: false });
    if (error) {
        listEl.innerHTML = `<span style="color:#f87171;font-size:12px;">${escapeHtml(error.message)}</span>`;
        return;
    }

    if (!data || data.length === 0) {
        listEl.innerHTML = '<span style="color:#94a3b8;font-size:12px;">No support tickets submitted.</span>';
        return;
    }

    listEl.innerHTML = data.map((t) => {
        const isOpen = t.status === 'open';
        const color = isOpen ? '#f59e0b' : '#38ef7d';
        return `
            <div class="hq-list-item" style="flex-direction:column; align-items:stretch;">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                    <span style="font-size:12.5px; font-weight:700; color:#ffffff;">${escapeHtml(t.issue_type)}</span>
                    <span style="font-size:10px; font-weight:700; color:${color}; text-transform:uppercase;">${escapeHtml(t.status)}</span>
                </div>
                <p style="font-size:11.5px; color:#cbd5e1; margin:4px 0;">${escapeHtml(t.details)}</p>
                <div style="display:flex; justify-content:space-between; align-items:center; padding-top:6px; border-top:1px solid rgba(255,255,255,0.06);">
                    <span style="font-size:10px; color:#94a3b8;">User: ${escapeHtml(String(t.user_id || 'Guest').substring(0, 8))} &bull; ${new Date(t.created_at).toLocaleDateString()}</span>
                    <div style="display:flex; gap:6px;">
                        ${isOpen ? `<button type="button" class="hq-action-btn ticket-resolve-btn" data-id="${escapeHtml(t.id)}" style="padding:4px 10px; font-size:11px; color:#38ef7d;">Resolve</button>` : ''}
                        <button type="button" class="hq-icon-btn ticket-del-btn" data-id="${escapeHtml(t.id)}" style="background:rgba(239,68,68,0.15);color:#f87171;">
                            <i class="fa-solid fa-trash-can"></i>
                        </button>
                    </div>
                </div>
            </div>
        `;
    }).join('');

    listEl.querySelectorAll('.ticket-resolve-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            await supabase.from('support_tickets').update({ status: 'resolved' }).eq('id', btn.dataset.id);
            renderAdminSupportDesk();
        });
    });

    listEl.querySelectorAll('.ticket-del-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            if (!confirm('Delete this support ticket?')) return;
            await supabase.from('support_tickets').delete().eq('id', btn.dataset.id);
            renderAdminSupportDesk();
        });
    });
}

// ── 10. Giving Ledger Workspace ──
function renderGivingWorkspace(canvas) {
    canvas.innerHTML = `
        <div class="hq-ws-header">
            <h2 class="hq-ws-title" style="color:#38ef7d;">
                <i class="fa-solid fa-hand-holding-dollar"></i> Giving Ledger Records
            </h2>
            <button type="button" id="purge-giving-btn" class="hq-btn hq-btn-red" style="padding:8px 14px; font-size:12px;">
                <i class="fa-solid fa-trash-can"></i> Purge All Records
            </button>
        </div>
        <p class="hq-ws-desc">Review logged tithe/offering contributions from members across the platform.</p>
        <div id="admin-giving-list" class="hq-list">Loading transactions...</div>
    `;

    document.getElementById('purge-giving-btn')?.addEventListener('click', async () => {
        if (!confirm('CRITICAL WARNING: Purge ALL transaction records from the ledger?')) return;
        await supabase.from('giving_transactions').delete().neq('id', 0);
        renderAdminGivingDesk();
    });

    renderAdminGivingDesk();
}

async function renderAdminGivingDesk() {
    const listEl = document.getElementById('admin-giving-list');
    if (!listEl) return;

    const { data, error } = await supabase.from('giving_transactions').select('*').order('created_at', { ascending: false });
    if (error) {
        listEl.innerHTML = `<span style="color:#f87171;font-size:12px;">${escapeHtml(error.message)}</span>`;
        return;
    }

    if (!data || data.length === 0) {
        listEl.innerHTML = '<span style="color:#94a3b8;font-size:12px;">No transaction records logged.</span>';
        return;
    }

    listEl.innerHTML = data.map((t) => `
        <div class="hq-list-item">
            <div style="flex:1; min-width:0;">
                <div style="font-size:12.5px; font-weight:700; color:#38ef7d;">₦${(parseFloat(t.amount) || 0).toLocaleString()} (${escapeHtml(t.type)})</div>
                <div style="font-size:10.5px; color:#cbd5e1;">Donor: ${escapeHtml(String(t.user_id || 'Guest').substring(0, 8))} &bull; ${new Date(t.created_at).toLocaleDateString()}</div>
            </div>
            <button type="button" class="hq-icon-btn giving-del-btn" data-id="${escapeHtml(t.id)}" style="background:rgba(239,68,68,0.15);color:#f87171;" title="Delete Record">
                <i class="fa-solid fa-trash-can"></i>
            </button>
        </div>
    `).join('');

    listEl.querySelectorAll('.giving-del-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            if (!confirm('Delete this transaction record?')) return;
            await supabase.from('giving_transactions').delete().eq('id', btn.dataset.id);
            renderAdminGivingDesk();
        });
    });
}

// ── Boot & Event Bindings ──
async function restoreExistingAdminSession() {
    const raw = localStorage.getItem(ADMIN_SESSION_KEY);
    if (!raw) {
        showUnauthorizedGate();
        return;
    }

    const banner = document.getElementById('auth-checking-banner');
    if (banner) banner.style.display = 'flex';

    try {
        const parsed = JSON.parse(raw);
        if (!parsed?.phone || !parsed?.codeUsed) {
            throw new Error('Incomplete session');
        }
        const verified = await verifyAdminCredentials(parsed.phone, parsed.codeUsed);
        if (!verified.ok) {
            throw new Error(verified.reason);
        }
        await enterAuthorizedConsole(verified.admin);
    } catch {
        localStorage.removeItem(ADMIN_SESSION_KEY);
        showUnauthorizedGate();
    } finally {
        if (banner) banner.style.display = 'none';
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const loginForm = document.getElementById('admin-login-form');
    const signupForm = document.getElementById('admin-signup-form');
    const showSignupBtn = document.getElementById('show-admin-signup-btn');
    const showLoginBtn = document.getElementById('show-admin-login-btn');
    const toggleEyeBtn = document.getElementById('toggle-login-secret-btn');
    const forgotBtn = document.getElementById('forgot-secret-btn');
    const closeForgotBtn = document.getElementById('close-forgot-modal-btn');

    showSignupBtn?.addEventListener('click', () => setAuthGateMode('signup'));
    showLoginBtn?.addEventListener('click', () => setAuthGateMode('login'));

    toggleEyeBtn?.addEventListener('click', () => {
        const input = document.getElementById('admin-login-secret');
        const icon = toggleEyeBtn.querySelector('i');
        if (!input) return;
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        if (icon) icon.className = show ? 'fa-regular fa-eye-slash' : 'fa-regular fa-eye';
    });

    forgotBtn?.addEventListener('click', () => {
        const modal = document.getElementById('forgot-secret-modal');
        if (modal) modal.style.display = 'flex';
    });

    closeForgotBtn?.addEventListener('click', () => {
        const modal = document.getElementById('forgot-secret-modal');
        if (modal) modal.style.display = 'none';
    });

    // Admin Sign In Submit
    loginForm?.addEventListener('submit', async (e) => {
        e.preventDefault();
        showInlineAlert('admin-login-error', '');

        const phone = document.getElementById('admin-login-phone')?.value || '';
        const secret = document.getElementById('admin-login-secret')?.value || '';
        const submitBtn = document.getElementById('admin-login-submit');

        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Verifying...';

        try {
            const result = await verifyAdminCredentials(phone, secret);
            if (!result.ok) {
                showInlineAlert('admin-login-error', result.reason, 'error');
                return;
            }

            localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify({
                phone: result.admin.phone,
                codeUsed: result.admin.codeUsed,
                uid: result.admin.uid
            }));
            await enterAuthorizedConsole(result.admin);
        } catch (err) {
            showInlineAlert('admin-login-error', err.message || 'Authentication failed. Check connection.', 'error');
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Log In';
        }
    });

    // Admin Register Submit
    signupForm?.addEventListener('submit', async (e) => {
        e.preventDefault();
        showInlineAlert('admin-signup-error', '');

        const firstName = (document.getElementById('admin-reg-firstname')?.value || '').trim();
        const lastName = (document.getElementById('admin-reg-lastname')?.value || '').trim();
        const phoneRaw = (document.getElementById('admin-reg-phone')?.value || '').trim();
        const region = document.getElementById('admin-reg-region')?.value || '';
        const group = (document.getElementById('admin-reg-group')?.value || '').trim();
        const codeEntered = (document.getElementById('admin-reg-code')?.value || '').trim();
        const submitBtn = document.getElementById('admin-signup-submit');

        if (!firstName || !lastName || !phoneRaw || !region || !group || !codeEntered) {
            showInlineAlert('admin-signup-error', 'Please fill out all required admin fields.', 'error');
            return;
        }

        const phoneNormalized = normalizePhoneForStorage(phoneRaw);
        if (!phoneNormalized) {
            showInlineAlert('admin-signup-error', 'Please enter a valid phone number.', 'error');
            return;
        }

        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Creating...';

        try {
            const { data: codeRow, error: codeErr } = await withTimeout(
                supabase.from('admin_codes').select('*').eq('code', codeEntered).eq('is_valid', true).maybeSingle(),
                7000,
                'Verification timed out.'
            );
            if (codeErr) throw codeErr;
            if (!codeRow) {
                showInlineAlert('admin-signup-error', 'Invalid or already redeemed Admin Security ID.', 'error');
                return;
            }

            const newUid = crypto.randomUUID();
            const fullName = `${firstName} ${lastName}`;

            const { error: updateErr } = await supabase.from('admin_codes').update({
                is_valid: false,
                used_by: fullName,
                used_at: new Date().toISOString()
            }).eq('id', codeRow.id);
            if (updateErr) throw updateErr;

            const { error: userErr } = await supabase.from('users').upsert({
                id: newUid,
                first_name: firstName,
                last_name: lastName,
                phone: phoneNormalized,
                region,
                group_name: group,
                profile_image: 'https://cdn-icons-png.flaticon.com/512/1144/1144760.png',
                is_admin: true,
                role: 'admin'
            });
            if (userErr) throw userErr;

            const adminObj = {
                uid: newUid,
                firstName,
                lastName,
                phone: phoneNormalized,
                region,
                group,
                profileImage: 'https://cdn-icons-png.flaticon.com/512/1144/1144760.png',
                codeUsed: codeEntered
            };
            localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify({
                phone: phoneNormalized,
                codeUsed: codeEntered,
                uid: newUid
            }));
            await enterAuthorizedConsole(adminObj);
        } catch (err) {
            showInlineAlert('admin-signup-error', err.message || 'Admin registration failed.', 'error');
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Register Admin';
        }
    });

    restoreExistingAdminSession();
});
