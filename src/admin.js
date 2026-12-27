// ============================================================================
// DCLM OSUN II — Standalone Admin Console Module (/admin)
// Self-contained Admin Portal (Dashboard + 10 HQ Workspaces).
// Zero same-tab redirects back to the public Radio/Hymns homepage.
// ============================================================================

import { createClient } from '@supabase/supabase-js';
import {
    EQ_BANDS,
    EQ_PRESETS,
    RECORDING_PROFILES,
    studioAudioState,
    formatDurationHms,
    formatBytesCompact,
    normalizeRelayBaseUrl,
    deriveLiveUrlsFromRelay,
    probeRelayHealth,
    refreshAudioInputDevices,
    resumeStudioAudioContext,
    startInputPreviewTest,
    startBrowserBroadcast,
    stopBrowserBroadcast,
    applySoundSettingsToGraph,
    setEqBandGain,
    setEqEnabled,
    applyEqPreset,
    computeEqCurveDb,
    startStudioMonitor,
    stopStudioMonitor,
    startStudioRecording,
    togglePauseStudioRecording,
    stopStudioRecording,
    deleteStudioRecording,
    getActiveRecordingElapsedSec,
    pollStudioRelayStatus,
    evaluateStreamHealth
} from './adminAudioStudio.js';
import {
    VIDEO_QUALITY_PRESETS,
    studioVideoState,
    deriveVideoRelayUrls,
    getSupportedVideoMimeType,
    refreshVideoInputDevices,
    attachVideoDeviceWatcher,
    attachPreviewVideoElement,
    startVideoPreviewTest,
    pauseVideoPreview,
    startBrowserVideoBroadcast,
    stopBrowserVideoBroadcast,
    pollStudioVideoStatus,
    formatVideoSessionDuration,
    formatVideoSentSize
} from './adminVideoStudio.js';
import {
    MEDIA_BUCKET_NAME,
    probeMediaBucketStatus,
    renderStorageStatusBannerHtml,
    bindStorageSqlCopyButtons,
    uploadMediaFileToBucketOrFallback,
    migrateInlineAudioToBucket
} from './adminMediaUploader.js';
import { renderLibraryWorkspace } from './adminLibraryWorkspace.js';

const rawUrl = import.meta.env.VITE_SUPABASE_URL || 'https://tllrbrrvhslwcqioguxy.supabase.co';
const rawKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRsbHJicnJ2aHNsd2NxaW9ndXh5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEzODY0MzgsImV4cCI6MjA5Njk2MjQzOH0.qSPUCzF-sSEpDQhxrlR6oE0aHk9r9gbKI27B9NsCxCE';

const ADMIN_SESSION_KEY = 'dclm_admin_session_v1';
const RADIO_BROADCAST_CHANNEL = 'dclm_live_radio_listeners_v1';

const supabase = createClient(rawUrl, rawKey);

let currentAdmin = null;
let currentTask = 'dashboard';
let radioBroadcastChannel = null;
let isRadioChannelReady = false;
let previewAudioElement = null;
let previewingTrackId = null;
let calendarCursor = new Date();
let searchQuery = '';
let studioTelemetryPollTimer = null;
let studioTickTimer = null;
let studioFftRafId = null;
let videoTelemetryPollTimer = null;
let videoTickTimer = null;

const consoleState = {
    liveVideo: null,
    liveAudio: null,
    liveChatConfig: { locked: false, lockedMessage: 'Live comments are currently locked by Admin.' },
    studioStaging: null,
    studioTelemetry: null,
    cloudRelayConfig: null,
    appRelease: null,
    tracks: [],
    bannersCount: 0,
    chatCount: 0,
    departments: [],
    applications: [],
    cellsCount: 0,
    tickets: [],
    transactions: []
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

// ── Media Compressors (WebP/JPEG under ~90 KB) ──
async function compressBannerImage(file) {
    try {
        const prepared = await uploadMediaFileToBucketOrFallback(supabase, file, {
            folder: 'banners',
            defaultExt: 'webp',
            maxInlineBytes: 450 * 1024
        });
        return prepared.url;
    } catch (_) {
        // Offline / inline-only canvas WebP/JPEG fallback
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const img = new Image();
                img.onload = () => {
                    const canvas = document.createElement('canvas');
                    const MAX_DIM = 1000;
                    const scale = Math.min(1, MAX_DIM / img.width, MAX_DIM / img.height);
                    const w = Math.max(1, Math.round(img.width * scale));
                    const h = Math.max(1, Math.round(img.height * scale));
                    canvas.width = w;
                    canvas.height = h;
                    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
                    const webp = canvas.toDataURL('image/webp', 0.72);
                    resolve(webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.70));
                };
                img.onerror = reject;
                img.src = e.target.result;
            };
            reader.onerror = reject;
            reader.readAsDataURL(file);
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

// ── Live Telemetry & Supabase Sync ──
async function refreshConsoleOverviewData() {
    const [
        videoRes,
        audioRes,
        chatConfigRes,
        stagingRes,
        telemetryRes,
        relayConfigRes,
        appReleaseRes,
        tracksRes,
        bannersCountRes,
        chatCountRes,
        deptsRes,
        appsRes,
        cellsCountRes,
        ticketsRes,
        txsRes
    ] = await Promise.all([
        supabase.from('app_settings').select('*').eq('key', 'live_video').maybeSingle(),
        supabase.from('app_settings').select('*').eq('key', 'live_audio').maybeSingle(),
        supabase.from('app_settings').select('*').eq('key', 'live_chat_config').maybeSingle(),
        supabase.from('app_settings').select('*').eq('key', 'studio_staging').maybeSingle(),
        supabase.from('app_settings').select('*').eq('key', 'studio_telemetry').maybeSingle(),
        supabase.from('app_settings').select('*').eq('key', 'cloud_relay_config').maybeSingle(),
        supabase.from('app_settings').select('*').eq('key', 'app_release').maybeSingle(),
        supabase.from('radio_tracks').select('id, title, speaker, duration, created_at').order('created_at', { ascending: false }).limit(20),
        supabase.from('carousel_banners').select('id', { count: 'exact', head: true }),
        supabase.from('live_chat_messages').select('id', { count: 'exact', head: true }),
        supabase.from('workforce_departments').select('*'),
        supabase.from('workforce_applications').select('*'),
        supabase.from('cell_locations').select('id', { count: 'exact', head: true }),
        supabase.from('support_tickets').select('*').order('created_at', { ascending: false }),
        supabase.from('giving_transactions').select('*').order('created_at', { ascending: false })
    ]);

    if (videoRes.data?.value) consoleState.liveVideo = videoRes.data.value;
    if (audioRes.data?.value) consoleState.liveAudio = audioRes.data.value;
    if (chatConfigRes.data?.value) {
        consoleState.liveChatConfig = {
            locked: Boolean(chatConfigRes.data.value.locked),
            lockedMessage: chatConfigRes.data.value.lockedMessage || 'Live comments are currently locked by Admin.'
        };
    }
    if (stagingRes.data?.value) consoleState.studioStaging = stagingRes.data.value;
    if (telemetryRes.data?.value) consoleState.studioTelemetry = telemetryRes.data.value;
    if (appReleaseRes.data?.value) consoleState.appRelease = appReleaseRes.data.value;
    if (relayConfigRes.data?.value) {
        consoleState.cloudRelayConfig = relayConfigRes.data.value;
        if (!studioAudioState.relayBaseUrl && relayConfigRes.data.value.relayBaseUrl) {
            studioAudioState.relayBaseUrl = relayConfigRes.data.value.relayBaseUrl;
        }
        if (!studioVideoState.relayBaseUrl && relayConfigRes.data.value.relayBaseUrl) {
            studioVideoState.relayBaseUrl = relayConfigRes.data.value.relayBaseUrl;
        }
    }
    consoleState.tracks = tracksRes.data || [];
    consoleState.bannersCount = bannersCountRes.count || 0;
    consoleState.chatCount = chatCountRes.count || 0;
    consoleState.departments = deptsRes.data || [];
    consoleState.applications = appsRes.data || [];
    consoleState.cellsCount = cellsCountRes.count || 0;
    consoleState.tickets = ticketsRes.data || [];
    consoleState.transactions = txsRes.data || [];

    updateTopbarStatus();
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
            const changedKey = payload.new?.key || payload.old?.key;
            if (payload.new?.key === 'live_video') {
                consoleState.liveVideo = payload.new.value;
            } else if (payload.new?.key === 'live_audio') {
                consoleState.liveAudio = payload.new.value;
            } else if (payload.new?.key === 'live_chat_config') {
                consoleState.liveChatConfig = {
                    locked: Boolean(payload.new.value?.locked),
                    lockedMessage: payload.new.value?.lockedMessage || 'Live comments are currently locked by Admin.'
                };
                syncLiveChatLockButtonsUi();
            } else if (payload.new?.key === 'studio_staging') {
                consoleState.studioStaging = payload.new.value;
            } else if (payload.new?.key === 'studio_telemetry') {
                consoleState.studioTelemetry = payload.new.value;
            } else if (payload.new?.key === 'cloud_relay_config') {
                consoleState.cloudRelayConfig = payload.new.value;
                if (payload.new.value?.relayBaseUrl) {
                    studioAudioState.relayBaseUrl = payload.new.value.relayBaseUrl;
                    studioVideoState.relayBaseUrl = payload.new.value.relayBaseUrl;
                }
            }
            updateTopbarStatus();
            if (changedKey === 'live_chat_config') {
                return;
            }
            if (changedKey === 'studio_telemetry' || changedKey === 'cloud_relay_config') {
                if (currentTask === 'audio') {
                    updateAudioStudioTelemetryUi();
                } else if (currentTask === 'video') {
                    updateVideoStudioTelemetryUi();
                }
                return;
            }
            if (currentTask === 'dashboard') {
                renderDashboardWorkspace(document.getElementById('admin-workspace-canvas'));
            } else if (currentTask === 'audio' && ['studio_staging', 'live_audio'].includes(changedKey)) {
                const activeId = document.activeElement?.id || '';
                const editingAudio = [
                    'canvas-audio-title',
                    'canvas-audio-announcement',
                    'canvas-audio-banner-url',
                    'studio-relay-url',
                    'studio-audio-input-select',
                    'studio-audio-profile',
                    'studio-audio-bitrate'
                ].includes(activeId);
                if (!editingAudio && !studioAudioState.broadcastActive && !studioAudioState.broadcastConnecting) {
                    renderAudioWorkspace(document.getElementById('admin-workspace-canvas'));
                } else if (currentTask === 'audio') {
                    updateAudioStudioTelemetryUi();
                }
            } else if (currentTask === 'video' && changedKey === 'live_video') {
                const activeId = document.activeElement?.id || '';
                const editingVideo = [
                    'video-relay-url',
                    'video-studio-title',
                    'video-studio-announcement',
                    'video-studio-input-select',
                    'video-studio-audio-select',
                    'video-studio-audio-profile',
                    'video-studio-quality',
                    'canvas-video-url',
                    'canvas-video-title',
                    'canvas-video-announcement'
                ].includes(activeId);
                if (!editingVideo && !studioVideoState.broadcastActive && !studioVideoState.broadcastConnecting) {
                    renderVideoWorkspace(document.getElementById('admin-workspace-canvas'));
                } else {
                    updateVideoStudioTelemetryUi();
                }
            }
        })
        .subscribe();

    supabase.channel('admin_console_tables_watch')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'live_chat_messages' }, async () => {
            if (!currentAdmin) return;
            if (currentTask === 'chat') {
                loadChatMessagesList('admin-chat-moderation-list');
            } else if (currentTask === 'video') {
                loadChatMessagesList('video-inline-chat-list', 20);
            }
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'workforce_applications' }, async () => {
            if (!currentAdmin) return;
            await refreshConsoleOverviewData();
            if (currentTask === 'workforce') renderAdminWorkforceDesk();
            else if (currentTask === 'dashboard') renderDashboardWorkspace(document.getElementById('admin-workspace-canvas'));
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'support_tickets' }, async () => {
            if (!currentAdmin) return;
            await refreshConsoleOverviewData();
            if (currentTask === 'support') renderAdminSupportDesk();
            else if (currentTask === 'dashboard') renderDashboardWorkspace(document.getElementById('admin-workspace-canvas'));
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'giving_transactions' }, async () => {
            if (!currentAdmin) return;
            await refreshConsoleOverviewData();
            if (currentTask === 'giving') renderAdminGivingDesk();
            else if (currentTask === 'dashboard') renderDashboardWorkspace(document.getElementById('admin-workspace-canvas'));
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'cell_locations' }, async () => {
            if (!currentAdmin) return;
            await refreshConsoleOverviewData();
            if (currentTask === 'cells') renderAdminCellsDesk();
            else if (currentTask === 'dashboard') renderDashboardWorkspace(document.getElementById('admin-workspace-canvas'));
        })
        .subscribe();
}

function updateTopbarStatus() {
    const audioBadge = document.getElementById('hq-audio-status-badge');
    const bellCount = document.getElementById('hq-notif-count');

    if (audioBadge) {
        const audioLive = Boolean(consoleState.liveAudio?.audioUrl && consoleState.liveAudio?.isLive === true);
        const isStaged = !audioLive && Boolean(consoleState.studioStaging?.ready && consoleState.studioStaging?.audioUrl);
        if (audioLive) {
            audioBadge.className = 'hq-status-badge live';
            audioBadge.title = 'Click to edit live broadcast title or manage stream';
            audioBadge.innerHTML = '<i class="fa-solid fa-circle fa-beat-fade" style="font-size:8px;"></i> LIVE AUDIO ON';
        } else if (isStaged) {
            audioBadge.className = 'hq-status-badge staged';
            audioBadge.title = 'Studio feed ready! Click to edit program title and go live';
            audioBadge.innerHTML = '<i class="fa-solid fa-pen-to-square"></i> STAGED — EDIT TITLE';
        } else {
            audioBadge.className = 'hq-status-badge standby';
            audioBadge.title = 'Open Audio Studio';
            audioBadge.innerHTML = '<i class="fa-solid fa-radio"></i> 24/7 AUTO';
        }
    }

    if (bellCount) {
        const openTickets = consoleState.tickets.filter((t) => t.status === 'open').length;
        const pendingApps = consoleState.applications.filter((a) => a.status === 'pending').length;
        const totalAlerts = openTickets + pendingApps;
        bellCount.textContent = totalAlerts > 9 ? '9+' : String(totalAlerts);
        bellCount.style.display = totalAlerts > 0 ? 'inline-flex' : 'none';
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
    document.body.classList.remove('console-active');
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
    document.body.classList.add('console-active');
    const gate = document.getElementById('admin-auth-gate');
    const root = document.getElementById('admin-console-root');
    if (gate) gate.style.display = 'none';
    if (!root) return;

    root.style.display = 'block';
    renderConsoleShell(root);
    initAdminRealtimeSync();
    await refreshConsoleOverviewData();
    switchAdminTask('dashboard');
}

function stopAudioStudioUiLoops() {
    if (studioTelemetryPollTimer) {
        clearInterval(studioTelemetryPollTimer);
        studioTelemetryPollTimer = null;
    }
    if (studioTickTimer) {
        clearInterval(studioTickTimer);
        studioTickTimer = null;
    }
    if (studioFftRafId) {
        cancelAnimationFrame(studioFftRafId);
        studioFftRafId = null;
    }
}

function stopVideoStudioUiLoops() {
    if (videoTelemetryPollTimer) {
        clearInterval(videoTelemetryPollTimer);
        videoTelemetryPollTimer = null;
    }
    if (videoTickTimer) {
        clearInterval(videoTickTimer);
        videoTickTimer = null;
    }
    if (studioFftRafId) {
        cancelAnimationFrame(studioFftRafId);
        studioFftRafId = null;
    }
}

function logoutAdmin() {
    stopPreviewAudio();
    stopAudioStudioUiLoops();
    stopVideoStudioUiLoops();
    stopBrowserBroadcast();
    stopBrowserVideoBroadcast();
    stopStudioRecording();
    stopStudioMonitor();
    localStorage.removeItem(ADMIN_SESSION_KEY);
    showUnauthorizedGate();
}

// ── Render Cohesive Light-Teal Console Shell ──
function renderConsoleShell(root) {
    const fullName = escapeHtml(`${currentAdmin.firstName} ${currentAdmin.lastName}`);
    const defaultAvatar = 'https://cdn-icons-png.flaticon.com/512/1144/1144760.png';
    const avatar = escapeHtml(currentAdmin.profileImage || defaultAvatar);
    const region = escapeHtml(currentAdmin.region || 'HQ');

    const navItems = [
        { id: 'dashboard', icon: 'fa-border-all', label: 'Dashboard' },
        { id: 'video', icon: 'fa-video', label: 'Video Stream' },
        { id: 'audio', icon: 'fa-tower-broadcast', label: 'Audio Studio' },
        { id: 'offline', icon: 'fa-power-off', label: 'Offline Mode' },
        { id: 'updates', icon: 'fa-mobile-screen-button', label: 'App Updates' },
        { id: 'radio', icon: 'fa-radio', label: 'Radio & Audio Library' },
        { id: 'library', icon: 'fa-book-open', label: 'Video & PDF Library' },
        { id: 'carousel', icon: 'fa-images', label: 'Home Banners' },
        { id: 'chat', icon: 'fa-comments', label: 'Live Chat' },
        { id: 'workforce', icon: 'fa-users-gear', label: 'Workforce' },
        { id: 'cells', icon: 'fa-map-location-dot', label: 'Home Cells' },
        { id: 'support', icon: 'fa-headset', label: 'Support Desk' },
        { id: 'giving', icon: 'fa-hand-holding-dollar', label: 'Giving Ledger' }
    ];

    root.innerHTML = `
        <div class="hq-app">
            <aside class="hq-sidebar" id="hq-sidebar-drawer" aria-label="Admin Console Navigation">
                <button type="button" class="hq-logo-btn" id="hq-brand-home-btn" title="Return to Admin Dashboard">
                    <img src="/dclm logo.png" alt="DCLM Logo" class="hq-logo-img">
                    <div>
                        <div class="hq-logo-name">DCLM HQ</div>
                        <div class="hq-logo-sub">Admin Console</div>
                    </div>
                </button>

                <nav class="hq-nav-list">
                    ${navItems.map((item) => `
                        <button type="button" class="hq-nav-item" data-task="${item.id}">
                            <i class="fa-solid ${item.icon}"></i>
                            <span>${item.label}</span>
                        </button>
                    `).join('')}
                </nav>

                <div class="hq-sidebar-footer">
                    <div class="hq-admin-badge-card">
                        <img src="${avatar}" alt="${fullName}" class="hq-sidebar-avatar" onerror="this.onerror=null;this.src='${defaultAvatar}';">
                        <div class="hq-admin-meta">
                            <strong>${fullName}</strong>
                            <span>${region}</span>
                        </div>
                    </div>
                    <button type="button" id="hq-logout-btn" class="hq-signout-btn">
                        <i class="fa-solid fa-right-from-bracket"></i> Sign Out
                    </button>
                </div>
            </aside>

            <div class="hq-main-col">
                <header class="hq-topbar">
                    <button type="button" id="hq-mobile-menu-btn" class="hq-mobile-menu-btn" aria-label="Toggle Menu">
                        <i class="fa-solid fa-bars"></i>
                    </button>

                    <div class="hq-search-bar">
                        <i class="fa-solid fa-magnifying-glass"></i>
                        <input type="search" id="hq-global-search" placeholder="Search tracks, cells, tickets, departments or sections..." aria-label="Search Admin Console">
                    </div>

                    <div class="hq-topbar-actions">
                        <span id="hq-audio-status-badge" class="hq-status-badge standby">
                            <i class="fa-solid fa-radio"></i> Checking...
                        </span>
                        <button type="button" id="hq-settings-shortcut" class="hq-circle-icon-btn" title="Audio & Video Controls">
                            <i class="fa-solid fa-gear"></i>
                        </button>
                        <button type="button" id="hq-notif-shortcut" class="hq-circle-icon-btn" title="Alerts & Support Tickets">
                            <i class="fa-regular fa-bell"></i>
                            <span id="hq-notif-count" class="hq-notif-dot" style="display:none;">0</span>
                        </button>
                        <img src="${avatar}" alt="${fullName}" class="hq-top-avatar" onerror="this.onerror=null;this.src='${defaultAvatar}';">
                    </div>
                </header>

                <main id="admin-workspace-canvas" class="hq-canvas" aria-live="polite">
                    Loading dashboard...
                </main>
            </div>
        </div>
    `;

    const sidebar = document.getElementById('hq-sidebar-drawer');
    document.getElementById('hq-mobile-menu-btn')?.addEventListener('click', () => {
        sidebar?.classList.toggle('open');
    });

    document.getElementById('hq-brand-home-btn')?.addEventListener('click', () => {
        sidebar?.classList.remove('open');
        switchAdminTask('dashboard');
    });

    root.querySelectorAll('.hq-nav-item').forEach((btn) => {
        btn.addEventListener('click', () => {
            sidebar?.classList.remove('open');
            switchAdminTask(btn.dataset.task);
        });
    });

    document.getElementById('hq-logout-btn')?.addEventListener('click', logoutAdmin);
    document.getElementById('hq-audio-status-badge')?.addEventListener('click', () => switchAdminTask('audio', { focusTitle: true }));
    document.getElementById('hq-settings-shortcut')?.addEventListener('click', () => switchAdminTask('audio'));
    document.getElementById('hq-notif-shortcut')?.addEventListener('click', () => switchAdminTask('support'));

    document.getElementById('hq-global-search')?.addEventListener('input', (e) => {
        searchQuery = e.target.value.trim().toLowerCase();
        if (searchQuery) {
            if (searchQuery.includes('library') || searchQuery.includes('outline') || searchQuery.includes('pdf') || searchQuery.includes('book')) switchAdminTask('library');
            else if (searchQuery.includes('video')) switchAdminTask('video');
            else if (searchQuery.includes('audio') || searchQuery.includes('live')) switchAdminTask('audio');
            else if (searchQuery.includes('offline')) switchAdminTask('offline');
            else if (searchQuery.includes('update') || searchQuery.includes('apk') || searchQuery.includes('app')) switchAdminTask('updates');
            else if (searchQuery.includes('chat')) switchAdminTask('chat');
            else if (searchQuery.includes('banner') || searchQuery.includes('slide')) switchAdminTask('carousel');
            else if (searchQuery.includes('radio') || searchQuery.includes('track') || searchQuery.includes('playlist')) switchAdminTask('radio');
            else if (searchQuery.includes('work') || searchQuery.includes('dept')) switchAdminTask('workforce');
            else if (searchQuery.includes('cell')) switchAdminTask('cells');
            else if (searchQuery.includes('support') || searchQuery.includes('ticket')) switchAdminTask('support');
            else if (searchQuery.includes('giv') || searchQuery.includes('ledger')) switchAdminTask('giving');
            else if (currentTask === 'dashboard') {
                renderDashboardWorkspace(document.getElementById('admin-workspace-canvas'));
            }
        } else if (currentTask === 'dashboard') {
            renderDashboardWorkspace(document.getElementById('admin-workspace-canvas'));
        }
    });
}

// ── Workspace Router ──
function switchAdminTask(task, options = {}) {
    currentTask = task;
    stopPreviewAudio();
    if (task !== 'audio') {
        stopAudioStudioUiLoops();
    }
    if (task !== 'video') {
        stopVideoStudioUiLoops();
    }

    document.querySelectorAll('.hq-nav-item').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.task === task);
    });

    const canvas = document.getElementById('admin-workspace-canvas');
    if (!canvas) return;

    try {
        if (task === 'dashboard') renderDashboardWorkspace(canvas);
        else if (task === 'video') renderVideoWorkspace(canvas);
        else if (task === 'audio') renderAudioWorkspace(canvas, options);
        else if (task === 'offline') renderOfflineWorkspace(canvas);
        else if (task === 'updates') renderAppUpdatesWorkspace(canvas);
        else if (task === 'chat') renderChatWorkspace(canvas);
        else if (task === 'carousel') renderCarouselWorkspace(canvas);
        else if (task === 'radio') renderRadioWorkspace(canvas);
        else if (task === 'library') renderLibraryWorkspace({ canvas, supabase, consoleState, renderSubHeader, bindBackToDashButtons, escapeHtml });
        else if (task === 'workforce') renderWorkforceWorkspace(canvas);
        else if (task === 'cells') renderCellsWorkspace(canvas);
        else if (task === 'support') renderSupportWorkspace(canvas);
        else if (task === 'giving') renderGivingWorkspace(canvas);
    } catch (err) {
        console.error(`[AdminConsole] Failed rendering workspace "${task}":`, err);
        canvas.innerHTML = `
            ${renderSubHeader('Workspace Render Issue', 'Something unexpected interrupted loading this panel.', '')}
            <div class="hq-card" style="max-width:620px;">
                <div class="wave-inline-alert error" style="display:block; margin-bottom:12px;">
                    ${escapeHtml(err?.message || 'Unable to load workspace.')}
                </div>
                <button type="button" id="retry-workspace-btn" class="btn-pill-teal">
                    <i class="fa-solid fa-rotate-right"></i> Retry Section
                </button>
            </div>
        `;
        document.getElementById('retry-workspace-btn')?.addEventListener('click', () => switchAdminTask(task, options));
    }
}

// ── Helper: Real Dynamic Calendar Grid ──
function buildCalendarHtml() {
    const year = calendarCursor.getFullYear();
    const month = calendarCursor.getMonth();
    const monthName = calendarCursor.toLocaleString('en-US', { month: 'long', year: 'numeric' });
    const firstDow = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDays = new Date(year, month, 0).getDate();
    const today = new Date();
    const isCurrentMonth = today.getFullYear() === year && today.getMonth() === month;

    let cells = '';
    for (let i = firstDow - 1; i >= 0; i--) {
        cells += `<div class="cal-day muted">${prevMonthDays - i}</div>`;
    }
    for (let d = 1; d <= daysInMonth; d++) {
        const isToday = isCurrentMonth && today.getDate() === d;
        cells += `<div class="cal-day ${isToday ? 'today' : ''}">${d}</div>`;
    }
    const totalRendered = firstDow + daysInMonth;
    const trail = totalRendered % 7 === 0 ? 0 : 7 - (totalRendered % 7);
    for (let i = 1; i <= trail; i++) {
        cells += `<div class="cal-day muted">${i}</div>`;
    }

    return `
        <div class="hq-card" style="padding:15px 16px;">
            <div class="cal-header">
                <button type="button" class="cal-nav-btn" id="cal-prev-btn" aria-label="Previous Month"><i class="fa-solid fa-chevron-left"></i></button>
                <span>${escapeHtml(monthName)}</span>
                <button type="button" class="cal-nav-btn" id="cal-next-btn" aria-label="Next Month"><i class="fa-solid fa-chevron-right"></i></button>
            </div>
            <div class="cal-grid">
                <div class="cal-dow">SUN</div><div class="cal-dow">MON</div><div class="cal-dow">TUE</div>
                <div class="cal-dow">WED</div><div class="cal-dow">THU</div><div class="cal-dow">FRI</div><div class="cal-dow">SAT</div>
                ${cells}
            </div>
        </div>
    `;
}

// ── 0. Dashboard Overview Workspace (Holistic Aesthetic Match) ──
function renderDashboardWorkspace(canvas) {
    if (!canvas) return;
    const firstName = escapeHtml(currentAdmin?.firstName || 'Admin');
    const audioLive = Boolean(consoleState.liveAudio?.audioUrl && consoleState.liveAudio?.isLive === true);
    const studioStaged = !audioLive && Boolean(consoleState.studioStaging?.ready && consoleState.studioStaging?.audioUrl);
    const videoLive = Boolean(consoleState.liveVideo?.videoUrl);
    const openTickets = consoleState.tickets.filter((t) => t.status === 'open');
    const pendingApps = consoleState.applications.filter((a) => a.status === 'pending');
    const totalGiving = consoleState.transactions.reduce((sum, tx) => sum + (parseFloat(tx.amount) || 0), 0);

    // Recent playlist items filtered by search if typed
    const filteredTracks = consoleState.tracks.filter((t) =>
        !searchQuery ||
        (t.title || '').toLowerCase().includes(searchQuery) ||
        (t.speaker || '').toLowerCase().includes(searchQuery)
    ).slice(0, 5);

    // Dynamic bar heights based on live counts (scaled cleanly to 20..92 SVG units)
    const rawCounts = [
        consoleState.tracks.length,
        consoleState.bannersCount,
        consoleState.cellsCount,
        consoleState.departments.length,
        consoleState.chatCount,
        consoleState.tickets.length
    ];
    const maxCount = Math.max(10, ...rawCounts);
    const barLabels = ['Tracks', 'Slides', 'Cells', 'Depts', 'Chat', 'Tickets'];
    const barSvg = rawCounts.map((cnt, i) => {
        const h1 = Math.max(14, Math.round((cnt / maxCount) * 76));
        const h2 = Math.max(10, Math.round(h1 * 0.68));
        const x = 18 + i * 48;
        return `
            <rect x="${x}" y="${95 - h1}" width="10" height="${h1}" rx="4" fill="#196961"/>
            <rect x="${x + 13}" y="${95 - h2}" width="10" height="${h2}" rx="4" fill="#2ee5c2"/>
            <text x="${x + 11}" y="112" text-anchor="middle" font-size="9" fill="#94a3b8">${barLabels[i]}</text>
        `;
    }).join('');

    canvas.innerHTML = `
        <div class="dash-header-row">
            <div>
                <h1 class="dash-title">Dashboard</h1>
                <p class="dash-subtitle">Welcome back, ${firstName}! Here's what's happening across DCLM OSUN II HQ today.</p>
            </div>
            <div class="dash-header-ctas">
                <button type="button" id="dash-cta-offline" class="btn-pill-outline">
                    <i class="fa-solid fa-power-off"></i> Offline Controls
                </button>
                <button type="button" id="dash-cta-golive" class="btn-pill-teal">
                    <i class="fa-solid ${studioStaged || audioLive ? 'fa-pen-to-square' : 'fa-tower-broadcast'}"></i>
                    ${studioStaged ? 'Review Title & Go Live' : (audioLive ? 'Edit Live Title / Stream' : 'Go Live Audio')}
                </button>
            </div>
        </div>

        ${studioStaged ? `
            <div class="hq-staging-banner">
                <div>
                    <div class="hq-staging-title">
                        <i class="fa-solid fa-satellite-dish"></i> Studio Tunnel Ready on ${escapeHtml(consoleState.studioStaging?.hostName || 'Studio PC')} — Confirm Program Title Before Going Live
                    </div>
                    <div class="hq-staging-sub">
                        Detected stream: <strong>${escapeHtml(consoleState.studioStaging?.audioUrl || '')}</strong> &bull; Listeners are still hearing the 24/7 playlist until you approve &amp; go live.
                    </div>
                </div>
                <button type="button" id="dash-staged-edit-btn" class="btn-pill-teal">
                    <i class="fa-solid fa-pen-to-square"></i> Edit Title &amp; Go Live
                </button>
            </div>
        ` : ''}

        <div class="dash-layout-grid">
            <div class="dash-center-stack">
                <!-- 4 KPI Stat Cards -->
                <div class="kpi-grid">
                    <div class="kpi-card" data-jump="audio">
                        <div class="kpi-top">
                            <span class="kpi-label-wrap"><span class="kpi-icon-circle"><i class="fa-solid fa-tower-broadcast"></i></span> Audio Feed</span>
                            <i class="fa-solid fa-ellipsis" style="color:#cbd5e1;"></i>
                        </div>
                        <div class="kpi-mid">
                            <span class="kpi-val">${audioLive ? 'LIVE' : (studioStaged ? 'READY' : '24/7')}</span>
                            <span class="kpi-badge ${audioLive ? 'live' : ''}">${audioLive ? 'On Air' : (studioStaged ? 'Edit Title' : 'Auto')}</span>
                        </div>
                        <div class="kpi-sub">${audioLive ? escapeHtml(consoleState.liveAudio?.title || consoleState.liveAudio?.speaker || 'Sanctuary Pulpit') : (studioStaged ? 'Staged from Studio PC — click to confirm title' : 'Virtual Radio Playlist')}</div>
                    </div>

                    <div class="kpi-card" data-jump="radio">
                        <div class="kpi-top">
                            <span class="kpi-label-wrap"><span class="kpi-icon-circle"><i class="fa-solid fa-music"></i></span> Radio Tracks</span>
                            <i class="fa-solid fa-ellipsis" style="color:#cbd5e1;"></i>
                        </div>
                        <div class="kpi-mid">
                            <span class="kpi-val">${consoleState.tracks.length}</span>
                            <span class="kpi-badge">+Synced</span>
                        </div>
                        <div class="kpi-sub">Active playlist &amp; audio library</div>
                    </div>

                    <div class="kpi-card" data-jump="cells">
                        <div class="kpi-top">
                            <span class="kpi-label-wrap"><span class="kpi-icon-circle"><i class="fa-solid fa-map-pin"></i></span> Cells &amp; Depts</span>
                            <i class="fa-solid fa-ellipsis" style="color:#cbd5e1;"></i>
                        </div>
                        <div class="kpi-mid">
                            <span class="kpi-val">${consoleState.cellsCount + consoleState.departments.length}</span>
                            <span class="kpi-badge">${pendingApps.length} pending</span>
                        </div>
                        <div class="kpi-sub">${consoleState.cellsCount} Home Cells &bull; ${consoleState.departments.length} Depts</div>
                    </div>

                    <div class="kpi-card" data-jump="giving">
                        <div class="kpi-top">
                            <span class="kpi-label-wrap"><span class="kpi-icon-circle"><i class="fa-solid fa-wallet"></i></span> Giving Ledger</span>
                            <i class="fa-solid fa-ellipsis" style="color:#cbd5e1;"></i>
                        </div>
                        <div class="kpi-mid">
                            <span class="kpi-val">₦${Math.round(totalGiving).toLocaleString()}</span>
                            <span class="kpi-badge">${consoleState.transactions.length} tx</span>
                        </div>
                        <div class="kpi-sub">${openTickets.length} open support tickets</div>
                    </div>
                </div>

                <!-- Middle Dual Charts Row -->
                <div class="two-col-cards">
                    <div class="hq-card">
                        <div class="card-head">
                            <div>
                                <div class="card-title">Broadcast &amp; Engagement</div>
                            </div>
                            <div class="seg-pills">
                                <button type="button" class="active">Week</button>
                                <button type="button" id="chart-goto-giving">Giving</button>
                                <button type="button" id="chart-goto-radio">Library</button>
                            </div>
                        </div>
                        <div class="chart-legend">
                            <span><span class="legend-dot" style="background:#196961;"></span>Stream Uptime</span>
                            <span><span class="legend-dot" style="background:#2ee5c2;"></span>Listener Reach</span>
                        </div>
                        <svg viewBox="0 0 320 124" style="width:100%; height:138px; overflow:visible;">
                            <line x1="16" y1="20" x2="310" y2="20" stroke="#edf4f3" stroke-dasharray="3 3"/>
                            <line x1="16" y1="45" x2="310" y2="45" stroke="#edf4f3" stroke-dasharray="3 3"/>
                            <line x1="16" y1="70" x2="310" y2="70" stroke="#edf4f3" stroke-dasharray="3 3"/>
                            <line x1="16" y1="95" x2="310" y2="95" stroke="#edf4f3" stroke-dasharray="3 3"/>
                            <path d="M 22 65 C 58 64, 72 44, 114 54 C 155 64, 166 24, 198 62 C 228 96, 248 36, 274 44 C 292 49, 300 47, 308 45" fill="none" stroke="#196961" stroke-width="2.2" stroke-linecap="round"/>
                            <path d="M 22 52 C 58 62, 82 54, 114 82 C 148 106, 178 44, 212 46 C 244 48, 260 80, 308 72" fill="none" stroke="#2ee5c2" stroke-width="2" stroke-linecap="round"/>
                            <text x="22" y="116" font-size="9" fill="#94a3b8">Sun</text>
                            <text x="68" y="116" font-size="9" fill="#94a3b8">Mon</text>
                            <text x="115" y="116" font-size="9" fill="#94a3b8">Tue</text>
                            <text x="162" y="116" font-size="9" fill="#94a3b8">Wed</text>
                            <text x="210" y="116" font-size="9" fill="#94a3b8">Thu</text>
                            <text x="256" y="116" font-size="9" fill="#94a3b8">Fri</text>
                            <text x="298" y="116" font-size="9" fill="#94a3b8">Sat</text>
                        </svg>
                    </div>

                    <div class="hq-card">
                        <div class="card-head">
                            <div>
                                <div class="card-title">Platform Data Overview</div>
                            </div>
                            <div class="seg-pills">
                                <button type="button" class="active">Live DB</button>
                                <button type="button" id="chart-goto-cells">Cells</button>
                            </div>
                        </div>
                        <div class="chart-legend">
                            <span><span class="legend-dot" style="background:#196961;"></span>Records</span>
                            <span><span class="legend-dot" style="background:#2ee5c2;"></span>Active Index</span>
                        </div>
                        <svg viewBox="0 0 320 124" style="width:100%; height:138px; overflow:visible;">
                            <line x1="12" y1="20" x2="310" y2="20" stroke="#edf4f3" stroke-dasharray="3 3"/>
                            <line x1="12" y1="45" x2="310" y2="45" stroke="#edf4f3" stroke-dasharray="3 3"/>
                            <line x1="12" y1="70" x2="310" y2="70" stroke="#edf4f3" stroke-dasharray="3 3"/>
                            <line x1="12" y1="95" x2="310" y2="95" stroke="#e2eeec"/>
                            ${barSvg}
                        </svg>
                    </div>
                </div>

                <!-- Bottom Activity & Alerts Cards -->
                <div class="two-col-cards">
                    <div class="hq-card">
                        <div class="card-head" style="margin-bottom:10px;">
                            <div>
                                <div class="card-title">Radio Playlist &amp; Sermons</div>
                                <div class="card-subtitle">Synced audio catalog items</div>
                            </div>
                            <button type="button" class="btn-pill-outline" id="view-all-tracks-btn" style="height:30px; font-size:11px; padding:0 10px;">Manage</button>
                        </div>
                        <div class="dash-item-list">
                            ${filteredTracks.length === 0
                                ? '<div style="font-size:12px; color:#94a3b8; padding:12px 0;">No audio tracks uploaded yet.</div>'
                                : filteredTracks.map((t, idx) => {
                                    const dur = t.duration ? `${Math.floor(t.duration / 60)}m ${t.duration % 60}s` : 'MP3';
                                    const chipCls = idx === 0 && audioLive ? 'amber' : idx % 2 === 0 ? 'mint' : 'sky';
                                    const chipLabel = idx === 0 && audioLive ? 'Live Paused' : 'Ready';
                                    return `
                                        <div class="dash-item-row track-row-jump">
                                            <div class="dash-item-left">
                                                <div class="dash-row-avatar"><i class="fa-solid fa-headphones"></i></div>
                                                <div style="min-width:0;">
                                                    <div class="dash-row-title">${escapeHtml(t.title)}</div>
                                                    <div class="dash-row-meta">${escapeHtml(t.speaker || 'Minister')} &bull; ${escapeHtml(dur)}</div>
                                                </div>
                                            </div>
                                            <span class="status-chip ${chipCls}">${chipLabel}</span>
                                        </div>
                                    `;
                                }).join('')
                            }
                        </div>
                    </div>

                    <div class="hq-card">
                        <div class="card-head" style="margin-bottom:10px;">
                            <div>
                                <div class="card-title">Alerts &amp; Notifications</div>
                                <div class="card-subtitle">Important HQ updates</div>
                            </div>
                        </div>
                        <div style="display:flex; flex-direction:column; gap:8px;">
                            <div class="alert-mint-row" data-jump="support">
                                <i class="fa-solid fa-circle-info"></i>
                                <span>${openTickets.length} open technical support ticket${openTickets.length === 1 ? '' : 's'} waiting review</span>
                            </div>
                            <div class="alert-mint-row" data-jump="workforce">
                                <i class="fa-solid fa-circle-info"></i>
                                <span>${pendingApps.length} pending workforce department application${pendingApps.length === 1 ? '' : 's'}</span>
                            </div>
                            <div class="alert-mint-row" data-jump="video">
                                <i class="fa-solid fa-circle-info"></i>
                                <span>Video feed: ${videoLive ? 'Live Sanctuary Feed Active' : 'Standby / Offline Mode'}</span>
                            </div>

                            <div class="alert-metric-row" style="cursor:pointer;" data-jump="carousel">
                                <div>
                                    <div style="font-size:12px; font-weight:700; color:#0f172a;">Home Carousel Slides</div>
                                    <div style="font-size:10.5px; color:#94a3b8;">Displayed on member portal home</div>
                                </div>
                                <strong style="font-size:14px; color:#196961;">${consoleState.bannersCount}</strong>
                            </div>
                            <div class="alert-metric-row" style="cursor:pointer;" data-jump="chat">
                                <div>
                                    <div style="font-size:12px; font-weight:700; color:#0f172a;">Live Fellowship Chat</div>
                                    <div style="font-size:10.5px; color:#94a3b8;">Total messages in moderation DB</div>
                                </div>
                                <strong style="font-size:14px; color:#196961;">${consoleState.chatCount}</strong>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Right Calendar + Teal Quick-Action Rail -->
            <aside class="dash-right-rail">
                ${buildCalendarHtml()}

                <div class="teal-timeline-list">
                    <div class="teal-task-card">
                        <div class="teal-task-top">
                            <div>
                                <div class="teal-task-title">Live Audio Broadcast</div>
                                <div class="teal-task-desc">${audioLive ? escapeHtml(consoleState.liveAudio?.title || 'Sanctuary Live') : (studioStaged ? 'Staged — edit program title to go live' : 'Currently playing 24/7 playlist')}</div>
                            </div>
                            <span class="teal-task-tag">${audioLive ? 'ON AIR' : (studioStaged ? 'STAGED' : 'AUTO')}</span>
                        </div>
                        <div class="teal-task-bottom">
                            <span class="teal-task-meta"><i class="fa-solid fa-tower-broadcast"></i> Audio Studio</span>
                            <div class="teal-square-actions">
                                ${(audioLive || studioStaged) ? `<button type="button" id="rail-edit-audio-title-btn" class="teal-sq-btn" title="Edit Broadcast Title"><i class="fa-solid fa-pen-to-square"></i></button>` : ''}
                                ${audioLive ? `<button type="button" id="rail-kill-audio-btn" class="teal-sq-btn danger" title="End Live Audio"><i class="fa-solid fa-xmark"></i></button>` : ''}
                                <button type="button" data-jump="audio" class="teal-sq-btn" title="Open Audio Studio"><i class="fa-solid fa-check"></i></button>
                            </div>
                        </div>
                    </div>

                    <div class="teal-task-card">
                        <div class="teal-task-top">
                            <div>
                                <div class="teal-task-title">Live Video Stream</div>
                                <div class="teal-task-desc">${videoLive ? escapeHtml(consoleState.liveVideo?.title || (consoleState.liveVideo?.sourceMode === 'browser-relay' ? 'Browser Video Studio Live' : 'Streaming configured URL')) : 'Offline standby banner active'}</div>
                            </div>
                            <span class="teal-task-tag">${videoLive ? (studioVideoState.broadcastActive ? 'STUDIO LIVE' : 'LIVE') : 'STANDBY'}</span>
                        </div>
                        <div class="teal-task-bottom">
                            <span class="teal-task-meta"><i class="fa-solid fa-video"></i> Dual-Mode Video Studio</span>
                            <div class="teal-square-actions">
                                ${videoLive ? `<button type="button" id="rail-kill-video-btn" class="teal-sq-btn danger" title="Set Video Offline"><i class="fa-solid fa-xmark"></i></button>` : ''}
                                <button type="button" data-jump="video" class="teal-sq-btn" title="Configure Video"><i class="fa-solid fa-check"></i></button>
                            </div>
                        </div>
                    </div>

                    <div class="teal-task-card">
                        <div class="teal-task-top">
                            <div>
                                <div class="teal-task-title">Workforce Desk</div>
                                <div class="teal-task-desc">${pendingApps.length} pending application${pendingApps.length === 1 ? '' : 's'}</div>
                            </div>
                            <span class="teal-task-tag">${consoleState.departments.length} DEPTS</span>
                        </div>
                        <div class="teal-task-bottom">
                            <span class="teal-task-meta"><i class="fa-solid fa-users-gear"></i> Approvals</span>
                            <div class="teal-square-actions">
                                <button type="button" data-jump="workforce" class="teal-sq-btn" title="Manage Workforce"><i class="fa-solid fa-arrow-right"></i></button>
                            </div>
                        </div>
                    </div>

                    <div class="teal-task-card">
                        <div class="teal-task-top">
                            <div>
                                <div class="teal-task-title">Upload Banners &amp; Audio</div>
                                <div class="teal-task-desc">Sync promotional slides &amp; sermons</div>
                            </div>
                            <span class="teal-task-tag">MEDIA</span>
                        </div>
                        <div class="teal-task-bottom">
                            <span class="teal-task-meta"><i class="fa-solid fa-cloud-arrow-up"></i> Media Sync</span>
                            <div class="teal-square-actions">
                                <button type="button" data-jump="carousel" class="teal-sq-btn" title="Banners"><i class="fa-solid fa-images"></i></button>
                                <button type="button" data-jump="radio" class="teal-sq-btn" title="Radio Playlist"><i class="fa-solid fa-music"></i></button>
                            </div>
                        </div>
                    </div>
                </div>
            </aside>
        </div>
    `;

    // Bind navigation triggers strictly inside /admin
    canvas.querySelectorAll('[data-jump]').forEach((el) => {
        el.addEventListener('click', () => switchAdminTask(el.dataset.jump));
    });
    canvas.querySelectorAll('.track-row-jump').forEach((el) => {
        el.addEventListener('click', () => switchAdminTask('radio'));
    });

    document.getElementById('dash-cta-offline')?.addEventListener('click', () => switchAdminTask('offline'));
    document.getElementById('dash-cta-golive')?.addEventListener('click', () => switchAdminTask('audio', { focusTitle: true }));
    document.getElementById('dash-staged-edit-btn')?.addEventListener('click', () => switchAdminTask('audio', { focusTitle: true }));
    document.getElementById('rail-edit-audio-title-btn')?.addEventListener('click', () => switchAdminTask('audio', { focusTitle: true }));
    document.getElementById('chart-goto-giving')?.addEventListener('click', () => switchAdminTask('giving'));
    document.getElementById('chart-goto-radio')?.addEventListener('click', () => switchAdminTask('radio'));
    document.getElementById('chart-goto-cells')?.addEventListener('click', () => switchAdminTask('cells'));
    document.getElementById('view-all-tracks-btn')?.addEventListener('click', () => switchAdminTask('radio'));
    document.getElementById('rail-kill-audio-btn')?.addEventListener('click', setAudioStreamOffline);
    document.getElementById('rail-kill-video-btn')?.addEventListener('click', setVideoStreamOffline);

    document.getElementById('cal-prev-btn')?.addEventListener('click', () => {
        calendarCursor = new Date(calendarCursor.getFullYear(), calendarCursor.getMonth() - 1, 1);
        renderDashboardWorkspace(canvas);
    });
    document.getElementById('cal-next-btn')?.addEventListener('click', () => {
        calendarCursor = new Date(calendarCursor.getFullYear(), calendarCursor.getMonth() + 1, 1);
        renderDashboardWorkspace(canvas);
    });
}

function renderSubHeader(title, subtitle, rightHtml = '') {
    return `
        <div class="dash-header-row">
            <div>
                <h1 class="dash-title">${title}</h1>
                <p class="dash-subtitle">${subtitle}</p>
            </div>
            <div class="dash-header-ctas">
                ${rightHtml}
                <button type="button" class="btn-pill-outline back-to-dash-btn">
                    <i class="fa-solid fa-arrow-left"></i> Back to Dashboard
                </button>
            </div>
        </div>
    `;
}

function bindBackToDashButtons(container) {
    container?.querySelectorAll('.back-to-dash-btn').forEach((btn) => {
        btn.addEventListener('click', () => switchAdminTask('dashboard'));
    });
}

// ── 1. Dual-Mode Video Studio Workspace ──
function getEffectiveVideoRelayBase() {
    const typedRelay = document.getElementById('video-relay-url')?.value?.trim() || '';
    return normalizeRelayBaseUrl(
        typedRelay ||
        studioVideoState.relayBaseUrl ||
        studioAudioState.relayBaseUrl ||
        consoleState.cloudRelayConfig?.relayBaseUrl ||
        ''
    );
}

function evaluateVideoStreamHealth(relayStats, isDbLive, localLive) {
    const stats = relayStats || studioVideoState.relayStats || null;
    const upstreamOnline = stats?.status === 'ONLINE';
    const isLive = Boolean(isDbLive || localLive);
    const lastFrameAgeMs = typeof stats?.lastFrameAgeMs === 'number' ? stats.lastFrameAgeMs : null;
    const measuredKbps = Number(stats?.measuredKbps || 0);
    const bitrateKbps = Number(stats?.bitrateKbps || 0);
    const listeners = Number(stats?.listeners || 0);
    const wsListeners = Number(stats?.wsListeners || 0);
    const httpListeners = Number(stats?.httpListeners || 0);
    const resolution = stats?.width && stats?.height ? `${stats.width}x${stats.height}` : '--';
    const codec = stats?.codec || '--';
    const hlsReady = Boolean(stats?.hlsReady);
    const recentDrops = Number(stats?.recentDrops || 0);
    const elapsedSec = Number(stats?.uptimeSec || 0);

    let level = stats?.health || 'offline';
    if (!isLive && !upstreamOnline) {
        level = 'offline';
    } else if (upstreamOnline && !stats?.health) {
        level = 'good';
    }

    let strengthPct = 0;
    if (level === 'excellent') strengthPct = 98;
    else if (level === 'good') strengthPct = 82;
    else if (level === 'weak') strengthPct = 50;
    else if (level === 'critical') strengthPct = 22;

    let alertTitle = 'Video Studio Standby (Offline)';
    let badgeText = 'STANDBY';
    let alertMessage = 'Preview your camera/screen or enter a YouTube/Facebook Live link below.';

    if (studioVideoState.relayReachable === false && (studioVideoState.broadcastActive || isDbLive)) {
        level = 'weak';
        strengthPct = 38;
        alertTitle = 'Relay Telemetry Reconnecting';
        badgeText = studioVideoState.relayError || 'RECONNECTING';
        alertMessage = 'Checking Cloud Relay video buffer status...';
    } else if (level === 'excellent') {
        alertTitle = localLive ? 'LIVE VIDEO BROADCASTING' : 'Cloud Video Relay Online';
        badgeText = 'EXCELLENT';
        alertMessage = `Smooth frames to Cloud Relay (${measuredKbps || bitrateKbps} kbps).`;
    } else if (level === 'good') {
        alertTitle = localLive ? 'LIVE VIDEO STREAMING' : 'Video Feed Connected';
        badgeText = 'GOOD';
        alertMessage = stats?.healthReason || 'Video fragments flowing steadily.';
    } else if (level === 'weak') {
        alertTitle = 'Weak Video Upload Network';
        badgeText = 'WEAK NETWORK';
        alertMessage = stats?.healthReason || 'Frame gap detected — consider 480p Data Saver preset.';
    } else if (level === 'critical') {
        alertTitle = 'Not Receiving Enough Video Data';
        badgeText = 'LOW DATA';
        alertMessage = stats?.healthReason || 'Waiting for video frames from Studio camera/capture.';
    } else if (isDbLive && consoleState.liveVideo?.sourceMode === 'external') {
        level = 'excellent';
        strengthPct = 100;
        alertTitle = 'EXTERNAL CRUSADE STREAM LIVE';
        badgeText = 'CDN ACTIVE';
        alertMessage = 'Public Watch Live page is currently streaming your External / YouTube URL.';
    }

    return {
        isLive,
        upstreamOnline,
        level,
        strengthPct,
        alertTitle,
        badgeText,
        alertMessage,
        measuredKbps,
        bitrateKbps,
        listeners,
        wsListeners,
        httpListeners,
        resolution,
        codec,
        hlsReady,
        recentDrops,
        elapsedSec,
        lastFrameAgeMs
    };
}

function buildVideoHealthBannerHtml(health) {
    const iconMap = {
        excellent: 'fa-circle-check',
        good: 'fa-signal',
        weak: 'fa-triangle-exclamation',
        critical: 'fa-circle-exclamation',
        offline: 'fa-video'
    };
    const icon = iconMap[health.level] || 'fa-video';
    return `
        <div id="video-health-banner" class="studio-health-banner level-${escapeHtml(health.level)}">
            <div class="studio-health-main">
                <div class="studio-health-icon"><i class="fa-solid ${icon}"></i></div>
                <div>
                    <div class="studio-health-title-row">
                        <strong id="video-health-title">${escapeHtml(health.alertTitle)}</strong>
                        <span id="video-health-badge" class="studio-health-pill">${escapeHtml(health.badgeText)}</span>
                    </div>
                    <div id="video-health-msg" class="studio-health-msg">${escapeHtml(health.alertMessage)}</div>
                </div>
            </div>
            <div class="studio-health-right">
                <div class="studio-health-pill-meta">
                    <span class="meta-label">Video Upstream</span>
                    <strong id="video-upstream-state">${health.upstreamOnline ? 'ONLINE' : (consoleState.liveVideo?.sourceMode === 'external' && health.isLive ? 'EXTERNAL CDN' : 'STANDBY')}</strong>
                </div>
                <div class="studio-health-pill-meta">
                    <span class="meta-label">Watchers</span>
                    <strong id="video-viewer-count">${health.listeners} (${health.wsListeners} WS / ${health.httpListeners} HTTP)</strong>
                </div>
            </div>
        </div>
    `;
}

function buildVideoTelemetryGridHtml(health) {
    const activeTime = studioVideoState.broadcastActive
        ? formatVideoSessionDuration()
        : formatDurationHms(health.elapsedSec);
    return `
        <div class="studio-telemetry-grid">
            <div class="studio-metric-card">
                <div class="studio-metric-head">
                    <span><i class="fa-regular fa-clock"></i> Stream Time</span>
                    <span id="video-metric-time-tag" class="studio-metric-tag">${health.isLive || health.upstreamOnline ? 'LIVE' : 'IDLE'}</span>
                </div>
                <div id="video-metric-time" class="studio-metric-val mono">${activeTime}</div>
                <div id="video-metric-time-sub" class="studio-metric-sub">${studioVideoState.broadcastActive ? `Uploaded: ${formatVideoSentSize()}` : 'Starts when video goes live'}</div>
            </div>

            <div class="studio-metric-card">
                <div class="studio-metric-head">
                    <span><i class="fa-solid fa-signal"></i> Stream Signal</span>
                    <strong id="video-metric-strength-pct" class="studio-metric-pct">${health.strengthPct}%</strong>
                </div>
                <div class="studio-strength-bar-track">
                    <div id="video-metric-strength-bar" class="studio-strength-bar-fill level-${escapeHtml(health.level)}" style="width:${health.strengthPct}%"></div>
                </div>
                <div id="video-metric-strength-sub" class="studio-metric-sub">
                    ${health.lastFrameAgeMs !== null ? `Last fragment: ${health.lastFrameAgeMs} ms ago` : 'Awaiting video fragments'}
                </div>
            </div>

            <div class="studio-metric-card">
                <div class="studio-metric-head">
                    <span><i class="fa-solid fa-gauge-high"></i> Video Upload Speed</span>
                    <span class="studio-metric-tag">${escapeHtml(health.codec)}</span>
                </div>
                <div id="video-metric-speed" class="studio-metric-val mono">${health.measuredKbps > 0 ? `${health.measuredKbps} kbps` : '0 kbps'}</div>
                <div id="video-metric-speed-sub" class="studio-metric-sub">Target: ${health.bitrateKbps ? `${health.bitrateKbps} kbps` : '400 kbps'} &bull; Drops: ${health.recentDrops}</div>
            </div>

            <div class="studio-metric-card">
                <div class="studio-metric-head">
                    <span><i class="fa-solid fa-display"></i> Quality &amp; Apple HLS</span>
                    <span id="video-metric-hls-tag" class="studio-metric-tag">${health.hlsReady ? 'HLS READY' : 'LOW-LATENCY WS'}</span>
                </div>
                <div id="video-metric-quality" class="studio-metric-val mono">${escapeHtml(health.resolution)}</div>
                <div id="video-metric-quality-sub" class="studio-metric-sub">${health.hlsReady ? 'iOS/Safari fMP4 HLS + WS active' : 'Zero-transcode Cloud Relay'}</div>
            </div>
        </div>
    `;
}

function updateVideoStudioTelemetryUi() {
    if (currentTask !== 'video') return;
    const isDbLive = Boolean(consoleState.liveVideo?.videoUrl);
    const health = evaluateVideoStreamHealth(studioVideoState.relayStats, isDbLive, studioVideoState.broadcastActive);

    const banner = document.getElementById('video-health-banner');
    if (banner) {
        banner.className = `studio-health-banner level-${health.level}`;
    }
    const setTxt = (id, txt) => {
        const el = document.getElementById(id);
        if (el) el.textContent = txt;
    };
    setTxt('video-health-title', health.alertTitle);
    setTxt('video-health-badge', health.badgeText);
    setTxt('video-health-msg', health.alertMessage);
    setTxt('video-upstream-state', health.upstreamOnline ? 'ONLINE' : (consoleState.liveVideo?.sourceMode === 'external' && health.isLive ? 'EXTERNAL CDN' : 'STANDBY'));
    setTxt('video-viewer-count', `${health.listeners} (${health.wsListeners} WS / ${health.httpListeners} HTTP)`);

    setTxt('video-metric-time', studioVideoState.broadcastActive ? formatVideoSessionDuration() : formatDurationHms(health.elapsedSec));
    setTxt('video-metric-time-sub', studioVideoState.broadcastActive ? `Uploaded: ${formatVideoSentSize()}` : 'Starts when video goes live');
    setTxt('video-metric-time-tag', health.isLive || health.upstreamOnline ? 'LIVE' : 'IDLE');
    setTxt('video-metric-strength-pct', `${health.strengthPct}%`);
    const bar = document.getElementById('video-metric-strength-bar');
    if (bar) {
        bar.style.width = `${health.strengthPct}%`;
        bar.className = `studio-strength-bar-fill level-${health.level}`;
    }
    setTxt('video-metric-strength-sub', health.lastFrameAgeMs !== null ? `Last fragment: ${health.lastFrameAgeMs} ms ago` : 'Awaiting video fragments');
    setTxt('video-metric-speed', health.measuredKbps > 0 ? `${health.measuredKbps} kbps` : '0 kbps');
    setTxt('video-metric-speed-sub', `Target: ${health.bitrateKbps ? `${health.bitrateKbps} kbps` : '400 kbps'} \u2022 Drops: ${health.recentDrops}`);
    setTxt('video-metric-quality', health.resolution);
    setTxt('video-metric-hls-tag', health.hlsReady ? 'HLS READY' : 'LOW-LATENCY WS');
    setTxt('video-metric-quality-sub', health.hlsReady ? 'iOS/Safari fMP4 HLS + WS active' : 'Zero-transcode Cloud Relay');

    const badge = document.getElementById('video-preview-badge');
    const activeVidTrack = studioVideoState.mediaStream?.getVideoTracks?.()[0];
    const vidSettings = activeVidTrack?.getSettings?.() || {};
    const resTag = vidSettings.width && vidSettings.height ? ` \u2022 ${vidSettings.width}x${vidSettings.height}` : '';
    const activeSrcLabel = studioVideoState.activeVideoLabel || (activeVidTrack?.label ? `${activeVidTrack.label}${resTag}` : '');
    if (badge) {
        badge.className = `video-preview-badge ${studioVideoState.broadcastActive ? 'live' : ''}`;
        badge.textContent = studioVideoState.broadcastActive
            ? `LIVE ON AIR${resTag}`
            : (studioVideoState.previewActive ? `PREVIEW: ${activeSrcLabel ? `${activeSrcLabel}${resTag}` : 'CAMERA READY'}` : 'STANDBY');
    }
    const emptyEl = document.getElementById('video-preview-empty');
    if (emptyEl) {
        emptyEl.style.display = studioVideoState.previewActive && studioVideoState.mediaStream ? 'none' : 'flex';
    }
    setTxt(
        'video-active-cam-label',
        studioVideoState.previewActive
            ? (studioVideoState.activeVideoLabel || activeVidTrack?.label || 'Camera Active')
            : 'No camera active'
    );
    setTxt(
        'video-active-aud-label',
        studioVideoState.audioTrackActive
            ? (studioVideoState.activeAudioLabel || 'Audio Active')
            : (studioVideoState.activeAudioLabel || 'Audio not attached')
    );
    const audChip = document.getElementById('video-active-aud-chip');
    if (audChip) {
        audChip.className = `video-source-chip ${studioVideoState.audioTrackActive ? 'active' : 'warn'}`;
    }
    const audWarnEl = document.getElementById('video-audio-warning');
    if (audWarnEl) {
        audWarnEl.textContent = studioVideoState.audioWarning || '';
        audWarnEl.style.display = studioVideoState.audioWarning ? 'block' : 'none';
    }
    const errEl = document.getElementById('video-studio-error');
    if (errEl) {
        errEl.textContent = studioVideoState.broadcastError || '';
        errEl.style.display = studioVideoState.broadcastError ? 'block' : 'none';
    }
    const stopBtn = document.getElementById('video-studio-stop-btn');
    if (stopBtn) {
        stopBtn.disabled = !(studioVideoState.broadcastActive || studioVideoState.previewActive || isDbLive);
        stopBtn.innerHTML = studioVideoState.broadcastActive
            ? '<i class="fa-solid fa-stop"></i> End Live Video'
            : (studioVideoState.previewActive
                ? '<i class="fa-solid fa-pause"></i> Pause Preview'
                : '<i class="fa-solid fa-stop"></i> Set Video Offline');
    }
    const dspPill = document.getElementById('studio-monitor-pill');
    if (dspPill) {
        dspPill.className = `status-chip ${studioAudioState.videoAudioActive ? 'mint' : ''}`;
        dspPill.textContent = studioAudioState.videoAudioActive ? studioVideoState.broadcastStatusText : 'Video Audio Standby';
    }
}

function startVideoStudioUiLoops() {
    stopVideoStudioUiLoops();
    const runPoll = async () => {
        if (currentTask !== 'video') return;
        const relay = getEffectiveVideoRelayBase();
        await pollStudioVideoStatus(relay);
        updateVideoStudioTelemetryUi();
    };
    runPoll();
    videoTelemetryPollTimer = setInterval(runPoll, 2500);
    videoTickTimer = setInterval(updateVideoStudioTelemetryUi, 1000);
    startSharedSpectrumLoop('video');
}

function syncLiveChatLockButtonsUi() {
    const locked = Boolean(consoleState.liveChatConfig?.locked);
    document.querySelectorAll('.chat-lock-status-pill').forEach((el) => {
        el.className = `status-chip chat-lock-status-pill ${locked ? 'red' : 'mint'}`;
        el.textContent = locked ? 'COMMENTS LOCKED' : 'COMMENTS OPEN';
    });
    document.querySelectorAll('.chat-lock-toggle-btn').forEach((btn) => {
        btn.className = `${locked ? 'btn-pill-teal' : 'btn-pill-outline'} chat-lock-toggle-btn`;
        btn.innerHTML = locked
            ? '<i class="fa-solid fa-unlock"></i> Unlock Live Comments'
            : '<i class="fa-solid fa-lock"></i> Lock Live Comments';
    });
}

async function toggleLiveChatLock(nextLocked) {
    const adminName = `${currentAdmin.firstName} ${currentAdmin.lastName}`.trim();
    const payload = {
        locked: Boolean(nextLocked),
        lockedMessage: 'Live comments are currently locked by Admin.',
        updatedBy: adminName,
        updatedAt: new Date().toISOString()
    };
    const { error } = await supabase.from('app_settings').upsert({
        key: 'live_chat_config',
        value: payload,
        last_updated: new Date().toISOString(),
        updated_by: adminName
    });
    if (error) {
        alert('Could not update comment lock setting: ' + error.message);
        return;
    }
    consoleState.liveChatConfig = payload;
    syncLiveChatLockButtonsUi();
}

function buildInlineChatModerationCardHtml() {
    const locked = Boolean(consoleState.liveChatConfig?.locked);
    return `
        <div class="hq-card" style="margin-top:16px;">
            <div class="card-head" style="margin-bottom:10px; flex-wrap:wrap; gap:10px;">
                <div>
                    <div class="card-title"><i class="fa-solid fa-comments" style="color:var(--teal-primary);"></i> Live Fellowship Comments &amp; Lock Controls</div>
                    <div class="card-subtitle">Delete spam comments live or lock the comment section across Watch Live (Web &amp; Android App).</div>
                </div>
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                    <span class="status-chip chat-lock-status-pill ${locked ? 'red' : 'mint'}">${locked ? 'COMMENTS LOCKED' : 'COMMENTS OPEN'}</span>
                    <button type="button" class="${locked ? 'btn-pill-teal' : 'btn-pill-outline'} chat-lock-toggle-btn">
                        <i class="fa-solid ${locked ? 'fa-unlock' : 'fa-lock'}"></i> ${locked ? 'Unlock Live Comments' : 'Lock Live Comments'}
                    </button>
                    <button type="button" id="video-chat-purge-btn" class="btn-pill-danger">
                        <i class="fa-solid fa-trash-can"></i> Purge All
                    </button>
                </div>
            </div>
            <div id="video-inline-chat-list" class="hq-list" style="max-height:290px; overflow-y:auto;">Loading live comments...</div>
        </div>
    `;
}

function bindInlineChatModerationCard(container) {
    container?.querySelectorAll('.chat-lock-toggle-btn').forEach((btn) => {
        btn.addEventListener('click', () => toggleLiveChatLock(!Boolean(consoleState.liveChatConfig?.locked)));
    });
    document.getElementById('video-chat-purge-btn')?.addEventListener('click', clearAllChatMessages);
    loadChatMessagesList('video-inline-chat-list', 20);
}

async function publishLiveVideoRecord({ videoUrl, wsVideoUrl = '', hlsVideoUrl = '', mimeType = '', title = '', announcement = '', sourceMode = 'external' }) {
    const adminName = `${currentAdmin.firstName} ${currentAdmin.lastName}`.trim();
    const cleanUrl = String(videoUrl || '').trim();
    const isLive = Boolean(cleanUrl && sourceMode !== 'offline');
    const payload = {
        videoUrl: cleanUrl,
        wsVideoUrl,
        hlsVideoUrl,
        mimeType,
        title,
        announcement,
        sourceMode,
        isLive,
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
    updateTopbarStatus();
    return payload;
}

function renderVideoWorkspace(canvas) {
    if (!canvas) return;
    const isDbLive = Boolean(
        consoleState.liveVideo?.videoUrl &&
        consoleState.liveVideo?.isLive !== false &&
        consoleState.liveVideo?.sourceMode !== 'offline'
    );
    if (!studioVideoState.broadcastActive && isDbLive && consoleState.liveVideo?.sourceMode === 'external' && studioVideoState.studioMode === 'browser' && !studioVideoState.previewActive) {
        studioVideoState.studioMode = 'external';
    }
    const activeMode = studioVideoState.studioMode || 'browser';
    const relayBase = normalizeRelayBaseUrl(
        studioVideoState.relayBaseUrl || studioAudioState.relayBaseUrl || consoleState.cloudRelayConfig?.relayBaseUrl || ''
    );
    studioVideoState.relayBaseUrl = relayBase;
    const health = evaluateVideoStreamHealth(studioVideoState.relayStats, isDbLive, studioVideoState.broadcastActive);

    const isLiveBrowser = studioVideoState.broadcastActive;
    const isConnecting = studioVideoState.broadcastConnecting;
    const isPreview = studioVideoState.previewActive;
    const isDbBrowserLive = isDbLive && consoleState.liveVideo?.sourceMode === 'browser-relay';
    const supportedMime = getSupportedVideoMimeType();

    const currentTitle = escapeHtml(consoleState.liveVideo?.title || 'Sunday Worship Service');
    const currentAnnounce = escapeHtml(consoleState.liveVideo?.announcement || '');
    const currentExternalUrl = escapeHtml(consoleState.liveVideo?.sourceMode === 'external' ? (consoleState.liveVideo?.videoUrl || '') : '');
    const selectedPresetKey = studioVideoState.qualityPreset || 'compact';
    const activePreset = VIDEO_QUALITY_PRESETS[selectedPresetKey] || VIDEO_QUALITY_PRESETS.compact;
    const estViewerHours = Math.floor((100 * 1024) / activePreset.estMbPerHrPerViewer);

    const buildDeviceOptions = (items, selectedId, fallbackLabel) => {
        if (!items || items.length === 0) {
            return `<option value="default">${fallbackLabel}</option>`;
        }
        return items.map((d) => `<option value="${escapeHtml(d.deviceId)}" ${d.deviceId === selectedId ? 'selected' : ''}>${escapeHtml(d.label)}</option>`).join('');
    };

    const presetTitles = [
        'Sunday Worship Service',
        'Monday Bible Study',
        'Thursday Revival & Evangelism',
        'Global Crusade with Kumuyi'
    ];

    canvas.innerHTML = `
        ${renderSubHeader('Dual-Mode Video Studio', 'Go live directly from your browser camera/capture card via Cloud Relay, or publish an unlimited YouTube/Crusade feed.')}

        ${buildVideoHealthBannerHtml(health)}
        ${buildVideoTelemetryGridHtml(health)}

        <div class="video-mode-tabs">
            <button type="button" id="video-mode-tab-browser" class="video-mode-tab ${activeMode === 'browser' ? 'active' : ''}">
                <div class="video-mode-tab-icon"><i class="fa-solid fa-video"></i></div>
                <div>
                    <div class="video-mode-tab-title">Mode A: Direct Browser Video Studio</div>
                    <div class="video-mode-tab-sub">Camera / Capture Card / vMix &rarr; Render Free Cloud Relay (~1.5s latency)</div>
                </div>
            </button>
            <button type="button" id="video-mode-tab-external" class="video-mode-tab ${activeMode === 'external' ? 'active' : ''}">
                <div class="video-mode-tab-icon"><i class="fa-solid fa-globe"></i></div>
                <div>
                    <div class="video-mode-tab-title">Mode B: YouTube / Crusade Unlimited Stream</div>
                    <div class="video-mode-tab-sub">Unlimited Viewers &bull; Adaptive 144p&ndash;1080p CDN (GCK / State Crusades)</div>
                </div>
            </button>
        </div>

        ${activeMode === 'browser' ? `
            <div class="hq-card studio-browser-card">
                <div class="studio-browser-head">
                    <div>
                        <div class="card-title"><i class="fa-solid fa-clapperboard" style="color:#196961;"></i> Browser Video Broadcast Deck</div>
                        <div class="card-subtitle">No OBS/RTMP server configuration needed. Select your camera, USB HDMI capture card, or vMix Virtual Cam and click Go Live.</div>
                    </div>
                    <span class="studio-codec-badge ${supportedMime ? 'ready' : 'fallback'}">
                        ${supportedMime ? (supportedMime.includes('mp4') ? 'H.264 fMP4 + HLS Ready' : 'VP8 WebM Active') : 'Browser Capture Unavailable'}
                    </span>
                </div>

                <div class="video-studio-layout">
                    <div style="display:flex;flex-direction:column;gap:12px;">
                        <div class="video-preview-stage">
                            <span id="video-preview-badge" class="video-preview-badge ${isLiveBrowser ? 'live' : ''}">
                                ${isLiveBrowser ? 'LIVE ON AIR' : (isPreview ? 'CAMERA PREVIEW' : 'STANDBY')}
                            </span>
                            <video id="video-studio-preview" autoplay muted playsinline></video>
                            <div id="video-preview-empty" class="video-preview-empty" style="display:${isPreview && studioVideoState.mediaStream ? 'none' : 'flex'};">
                                <i class="fa-solid fa-video" style="font-size:28px;color:#2ee5c2;"></i>
                                <strong>Studio Viewfinder</strong>
                                <span>Selecting any camera loads it here automatically. For vMix Screen capture, switch to <b>Screen / vMix Window</b>.</span>
                                <button type="button" id="video-preview-retry-btn" class="btn-pill-mint" style="margin-top:4px;font-size:12px;padding:6px 14px;">
                                    <i class="fa-solid fa-play"></i> Start Viewfinder
                                </button>
                            </div>
                        </div>

                        <div id="video-source-info-strip" class="video-source-info-strip">
                            <div class="video-source-info-row">
                                <span class="video-source-chip"><i class="fa-solid fa-video"></i> <span id="video-active-cam-label">${escapeHtml(studioVideoState.activeVideoLabel || 'Detecting camera...')}</span></span>
                                <span class="video-source-chip ${studioVideoState.audioTrackActive ? 'active' : 'warn'}" id="video-active-aud-chip">
                                    <i class="fa-solid ${studioVideoState.audioTrackActive ? 'fa-microphone' : 'fa-microphone-slash'}"></i>
                                    <span id="video-active-aud-label">${escapeHtml(studioVideoState.activeAudioLabel || 'Audio standby')}</span>
                                </span>
                            </div>
                            <div class="video-vu-row">
                                <span class="video-vu-label">AUDIO IN</span>
                                <div class="video-vu-track"><div id="video-audio-vu-bar" class="video-vu-fill" style="width:0%;"></div></div>
                                <span id="video-audio-vu-db" class="video-vu-db">IDLE</span>
                            </div>
                            <div id="video-audio-warning" class="wave-inline-alert" style="margin:0;padding:7px 10px;font-size:11.5px;${studioVideoState.audioWarning ? 'display:block;' : 'display:none;'}">${escapeHtml(studioVideoState.audioWarning || '')}</div>
                        </div>

                        <div class="video-source-pills">
                            <button type="button" id="video-studio-source-camera" class="video-source-pill ${studioVideoState.captureSourceMode === 'camera' ? 'active' : ''}">
                                <i class="fa-solid fa-camera"></i> Camera / USB Capture / vMix
                            </button>
                            <button type="button" id="video-studio-source-screen" class="video-source-pill ${studioVideoState.captureSourceMode === 'screen' ? 'active' : ''}">
                                <i class="fa-solid fa-desktop"></i> Screen / vMix Window / Slides
                            </button>
                        </div>

                        <details class="video-vmix-guide-box">
                            <summary><i class="fa-solid fa-sliders"></i> vMix Video &amp; Audio Routing Checklist (If vMix shows blank/error)</summary>
                            <ul>
                                <li><b>Enable Output in vMix:</b> Click the red <b>External</b> button at the bottom bar of vMix so it stays lit (active).</li>
                                <li><b>Output Format:</b> In vMix <i>Settings &rarr; Outputs / NDI / SRT &rarr; External</i>, set Output Size to <b>1280x720</b> at <b>25p or 30p</b>.</li>
                                <li><b>Audio Into Stream:</b> Select <b>Line (vMix Audio)</b> or your mixer interface in <b>Audio Input</b> above and verify the <b>AUDIO IN</b> meter moves.</li>
                                <li><b>Zero-Block Alternative:</b> Switch source above to <b>Screen / vMix Window</b> to capture vMix output directly (works even if DirectShow is locked).</li>
                            </ul>
                        </details>

                        <div class="video-bandwidth-note">
                            <i class="fa-solid fa-circle-info" style="margin-top:2px;"></i>
                            <div>
                                <strong>Render Free Tier Guide:</strong> Free Cloud Relay includes <b>100 GB/month</b> egress (~<b>${estViewerHours} viewer-hours</b> at ${activePreset.videoBps / 1000} kbps). Perfect for regular sanctuary services; switch to <b>Mode B (YouTube Unlisted)</b> for large State Crusades.
                            </div>
                        </div>
                    </div>

                    <div style="display:flex;flex-direction:column;gap:12px;">
                        <div class="studio-relay-row" style="margin-bottom:0;">
                            <div style="flex:1;min-width:200px;">
                                <div class="hq-label-row">
                                    <label class="hq-label" for="video-relay-url">Cloud Relay Server URL (Shared with Audio)</label>
                                    <span id="video-relay-probe-pill" class="status-chip" style="font-size:10px;padding:2px 8px;display:none;"></span>
                                </div>
                                <input type="url" id="video-relay-url" class="hq-input" value="${escapeHtml(relayBase)}" placeholder="e.g. https://dclm-radio-relay.onrender.com">
                            </div>
                            <button type="button" id="video-save-relay-btn" class="btn-pill-outline" style="height:40px;align-self:flex-end;">
                                <i class="fa-solid fa-cloud-arrow-up"></i> Save &amp; Check Relay
                            </button>
                        </div>

                        <div>
                            <div class="hq-label-row">
                                <label class="hq-label" for="video-studio-input-select">Video Source (Camera / Capture Card)</label>
                                <button type="button" id="video-detect-inputs-btn" class="hq-inline-edit-btn">
                                    <i class="fa-solid fa-rotate"></i> Detect Cameras &amp; Mics
                                </button>
                            </div>
                            <select id="video-studio-input-select" class="hq-input">
                                ${buildDeviceOptions(studioVideoState.videoInputs, studioVideoState.selectedVideoDeviceId, 'Default Camera (Click Detect Cameras & Mics)')}
                            </select>
                        </div>

                        <div class="hq-field-grid">
                            <div>
                                <label class="hq-label" for="video-studio-audio-select">Audio Input (Mic / Console Line-In)</label>
                                <select id="video-studio-audio-select" class="hq-input">
                                    ${buildDeviceOptions(studioVideoState.audioInputs, studioVideoState.selectedAudioDeviceId, 'Default Microphone / Line-In')}
                                </select>
                            </div>
                            <div>
                                <label class="hq-label" for="video-studio-audio-profile">Sound Source Profile</label>
                                <select id="video-studio-audio-profile" class="hq-input">
                                    <option value="music" ${studioAudioState.audioProfile === 'music' ? 'selected' : ''}>Mixer / Choir / vMix Line-In (Clean Unfiltered)</option>
                                    <option value="voice" ${studioAudioState.audioProfile === 'voice' ? 'selected' : ''}>Spoken Mic Only (Echo &amp; Noise Filter)</option>
                                </select>
                            </div>
                        </div>

                        <div>
                            <label class="hq-label" for="video-studio-quality">Video Quality &amp; Data Saver</label>
                            <select id="video-studio-quality" class="hq-input">
                                ${Object.entries(VIDEO_QUALITY_PRESETS).map(([key, cfg]) => `<option value="${key}" ${selectedPresetKey === key ? 'selected' : ''}>${escapeHtml(cfg.label)}</option>`).join('')}
                            </select>
                        </div>

                        <div>
                            <label class="hq-label" for="video-studio-title">Program Service Title</label>
                            <input type="text" id="video-studio-title" class="hq-input" value="${currentTitle}" placeholder="e.g. Sunday Worship Service">
                            <div class="hq-preset-chips">
                                ${presetTitles.map((p) => `<button type="button" class="hq-preset-chip video-preset-chip" data-preset-title="${escapeHtml(p)}">${escapeHtml(p)}</button>`).join('')}
                            </div>
                        </div>

                        <div>
                            <label class="hq-label" for="video-studio-announcement">Live Scroll / ticker Announcement</label>
                            <input type="text" id="video-studio-announcement" class="hq-input" value="${currentAnnounce}" placeholder="Optional ticker shown below the video player">
                        </div>

                        <div id="video-studio-error" class="wave-inline-alert error" style="${studioVideoState.broadcastError ? 'display:block;' : 'display:none;'}">${escapeHtml(studioVideoState.broadcastError || '')}</div>

                        <div class="studio-btn-row" style="align-items:center;">
                            <button type="button" id="video-studio-golive-btn" class="btn-pill-teal" ${isConnecting || isLiveBrowser ? 'disabled' : ''}>
                                <i class="fa-solid ${isConnecting ? 'fa-spinner fa-spin' : (isLiveBrowser ? 'fa-circle fa-beat-fade' : 'fa-tower-broadcast')}"></i>
                                ${isConnecting ? 'Connecting Video...' : (isLiveBrowser ? 'LIVE ON AIR' : 'Go Live Video')}
                            </button>
                            <button type="button" id="video-studio-update-meta-btn" class="btn-pill-mint" ${(isDbBrowserLive || isLiveBrowser) ? '' : 'disabled'}>
                                <i class="fa-solid fa-check"></i> Update Title Only
                            </button>
                            <button type="button" id="video-studio-stop-btn" class="btn-pill-danger" ${(isLiveBrowser || isPreview || isDbLive) ? '' : 'disabled'}>
                                <i class="fa-solid ${isLiveBrowser ? 'fa-stop' : (isPreview ? 'fa-pause' : 'fa-stop')}"></i> ${isLiveBrowser ? 'End Live Video' : (isPreview ? 'Pause Preview' : 'Set Video Offline')}
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            ${buildAudioStudioMixerHtml({ mode: 'video' })}
        ` : `
            <div class="hq-card">
                <div class="video-bandwidth-note" style="margin-bottom:14px;">
                    <i class="fa-solid fa-circle-info" style="margin-top:2px;"></i>
                    <div>
                        <strong>Recommended for Crusades &amp; 500+ Viewers:</strong> Set a YouTube Live stream to <b>Unlisted</b> or <b>Public</b> (via OBS, vMix RTMP, or YouTube mobile), paste the link here, and every web/Android viewer gets automatic <b>144p&ndash;1080p adaptive streaming</b> at zero bandwidth cost to DCLM.
                    </div>
                </div>
                <form id="admin-video-stream-form" class="hq-form">
                    <div class="hq-field-grid">
                        <div>
                            <label class="hq-label" for="canvas-video-url">Video Stream URL (YouTube, Facebook, HLS .m3u8, MP4)</label>
                            <input type="text" id="canvas-video-url" class="hq-input" value="${currentExternalUrl}" placeholder="e.g. https://www.youtube.com/watch?v=... or https://domain.com/live.m3u8">
                        </div>
                        <div>
                            <label class="hq-label" for="canvas-video-title">Program Service Title</label>
                            <input type="text" id="canvas-video-title" class="hq-input" value="${currentTitle}" placeholder="e.g. State Miracle Crusade">
                        </div>
                    </div>
                    <div>
                        <label class="hq-label" for="canvas-video-announcement">Video Scroll Announcement</label>
                        <textarea id="canvas-video-announcement" class="hq-textarea" rows="3" placeholder="Enter scrolling notification text...">${currentAnnounce}</textarea>
                    </div>
                    <div style="display:flex; gap:10px; flex-wrap:wrap;">
                        <button type="submit" class="btn-pill-teal">
                            <i class="fa-solid fa-paper-plane"></i> Publish Unlimited External Stream
                        </button>
                        <button type="button" id="video-quick-offline-btn" class="btn-pill-outline">
                            <i class="fa-solid fa-video-slash"></i> Set Video Offline
                        </button>
                    </div>
                </form>
            </div>
        `}

        ${buildInlineChatModerationCardHtml()}
    `;

    bindBackToDashButtons(canvas);

    document.getElementById('video-mode-tab-browser')?.addEventListener('click', () => {
        if (studioVideoState.studioMode === 'browser') return;
        studioVideoState.studioMode = 'browser';
        renderVideoWorkspace(canvas);
    });
    document.getElementById('video-mode-tab-external')?.addEventListener('click', () => {
        if (studioVideoState.studioMode === 'external') return;
        studioVideoState.studioMode = 'external';
        renderVideoWorkspace(canvas);
    });

    if (activeMode === 'browser') {
        const previewEl = document.getElementById('video-studio-preview');
        attachPreviewVideoElement(previewEl);
        bindBroadcastDspControls();

        const syncDeviceDropdowns = ({ videoInputs, audioInputs }) => {
            const vidSel = document.getElementById('video-studio-input-select');
            const audSel = document.getElementById('video-studio-audio-select');
            if (vidSel && videoInputs) {
                vidSel.innerHTML = buildDeviceOptions(videoInputs, studioVideoState.selectedVideoDeviceId, 'No Camera Found (Click Detect)');
            }
            if (audSel && audioInputs) {
                audSel.innerHTML = buildDeviceOptions(audioInputs, studioVideoState.selectedAudioDeviceId, 'Default Microphone / Line-In');
            }
        };

        attachVideoDeviceWatcher((res) => {
            if (currentTask === 'video' && studioVideoState.studioMode === 'browser') {
                syncDeviceDropdowns(res);
            }
        });

        let isSwitchingVideoPreview = false;
        const runHotPreview = async (forceRefresh = false) => {
            if (studioVideoState.broadcastActive || isSwitchingVideoPreview) return;
            if (!forceRefresh && !studioVideoState.previewActive) return;
            isSwitchingVideoPreview = true;
            try {
                const ok = await startVideoPreviewTest({
                    captureSourceMode: studioVideoState.captureSourceMode,
                    videoDeviceId: document.getElementById('video-studio-input-select')?.value,
                    audioDeviceId: document.getElementById('video-studio-audio-select')?.value,
                    qualityPreset: document.getElementById('video-studio-quality')?.value
                }, document.getElementById('video-studio-preview'), updateVideoStudioTelemetryUi);
                if (ok) {
                    const stopBtn = document.getElementById('video-studio-stop-btn');
                    if (stopBtn) stopBtn.disabled = false;
                }
                updateVideoStudioTelemetryUi();
            } finally {
                isSwitchingVideoPreview = false;
            }
        };

        // Auto-detect camera & audio permissions if missing, then auto-start viewfinder live on entering Video Studio
        refreshVideoInputDevices(false).then(async (res) => {
            let devicesRes = res;
            const hasLabeledCam = res.videoInputs.some((d) => Boolean(d.deviceId) && !d.label.includes('Grant Camera Permission'));
            if (!hasLabeledCam && navigator.mediaDevices?.getUserMedia && !studioVideoState.userPausedPreview) {
                devicesRes = await refreshVideoInputDevices(true).catch(() => res);
            }
            if (devicesRes.videoInputs.length > 0 || devicesRes.audioInputs.length > 0) {
                syncDeviceDropdowns(devicesRes);
            }
            if (
                currentTask === 'video' &&
                studioVideoState.studioMode === 'browser' &&
                studioVideoState.captureSourceMode === 'camera' &&
                !studioVideoState.broadcastActive &&
                !studioVideoState.userPausedPreview &&
                !studioVideoState.previewActive
            ) {
                await runHotPreview(true);
            }
        }).catch(() => {});

        const setSourceMode = async (mode) => {
            studioVideoState.captureSourceMode = mode;
            document.getElementById('video-studio-source-camera')?.classList.toggle('active', mode === 'camera');
            document.getElementById('video-studio-source-screen')?.classList.toggle('active', mode === 'screen');
            if (!studioVideoState.broadcastActive) {
                await runHotPreview(true);
            }
        };

        document.getElementById('video-studio-source-camera')?.addEventListener('click', () => setSourceMode('camera'));
        document.getElementById('video-studio-source-screen')?.addEventListener('click', () => setSourceMode('screen'));
        document.getElementById('video-preview-retry-btn')?.addEventListener('click', () => runHotPreview(true));

        document.getElementById('video-studio-input-select')?.addEventListener('change', async (e) => {
            studioVideoState.selectedVideoDeviceId = e.target.value;
            // Switching camera (e.g. clicking vMix Video) immediately shows it in viewfinder when offline/previewing!
            if (!studioVideoState.broadcastActive) {
                await runHotPreview(true);
            }
        });
        document.getElementById('video-studio-audio-select')?.addEventListener('change', async (e) => {
            studioVideoState.selectedAudioDeviceId = e.target.value;
            if (!studioVideoState.broadcastActive) {
                await runHotPreview(true);
            }
        });
        document.getElementById('video-studio-audio-profile')?.addEventListener('change', async (e) => {
            studioAudioState.audioProfile = e.target.value;
            if (!studioVideoState.broadcastActive) {
                await runHotPreview(true);
            }
        });
        document.getElementById('video-studio-quality')?.addEventListener('change', (e) => {
            const key = e.target.value;
            studioVideoState.qualityPreset = key;
            const p = VIDEO_QUALITY_PRESETS[key] || VIDEO_QUALITY_PRESETS.compact;
            const guideEl = canvas.querySelector('.video-bandwidth-note div');
            if (guideEl) {
                const hrs = Math.floor((100 * 1024) / p.estMbPerHrPerViewer);
                guideEl.innerHTML = `<strong>Render Free Tier Guide:</strong> Free Cloud Relay includes <b>100 GB/month</b> egress (~<b>${hrs} viewer-hours</b> at ${p.videoBps / 1000} kbps). Perfect for regular sanctuary services; switch to <b>Mode B (YouTube Unlisted)</b> for large State Crusades.`;
            }
        });

        canvas.querySelectorAll('.video-preset-chip').forEach((chip) => {
            chip.addEventListener('click', () => {
                const input = document.getElementById('video-studio-title');
                if (input) input.value = chip.dataset.presetTitle || '';
            });
        });

        document.getElementById('video-detect-inputs-btn')?.addEventListener('click', async (e) => {
            const btn = e.currentTarget;
            btn.disabled = true;
            try {
                const res = await refreshVideoInputDevices(true);
                syncDeviceDropdowns(res);
                studioVideoState.broadcastError = '';
                if (!studioVideoState.broadcastActive && studioVideoState.captureSourceMode === 'camera' && !studioVideoState.userPausedPreview) {
                    await runHotPreview(true);
                }
            } catch (err) {
                studioVideoState.broadcastError = err?.message || 'Camera/Microphone permission denied.';
            } finally {
                btn.disabled = false;
                updateVideoStudioTelemetryUi();
            }
        });

        document.getElementById('video-save-relay-btn')?.addEventListener('click', async (e) => {
            const raw = document.getElementById('video-relay-url')?.value?.trim() || '';
            const normalized = normalizeRelayBaseUrl(raw);
            if (!normalized) {
                alert('Enter your Cloud Relay URL first (e.g. https://dclm-radio-relay.onrender.com).');
                return;
            }
            const btn = e.currentTarget;
            const pill = document.getElementById('video-relay-probe-pill');
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Checking Relay...';
            try {
                await saveCloudRelayUrlSetting(normalized);
                const probe = await probeRelayHealth(normalized);
                const vidStats = await pollStudioVideoStatus(normalized);
                if (pill) {
                    const ready = probe.ok && (probe.data?.videoIngestSupported || probe.data?.browserIngestSupported);
                    pill.textContent = probe.ok
                        ? (ready ? `Relay Online (${probe.rttMs} ms) \u2022 Video Ready` : `Relay Online (${probe.rttMs} ms)`)
                        : `Offline: ${probe.error}`;
                    pill.className = `status-chip ${probe.ok ? 'mint' : 'amber'}`;
                    pill.style.display = 'inline-flex';
                }
                if (vidStats) updateVideoStudioTelemetryUi();
            } catch (err) {
                alert('Could not save Relay URL: ' + err.message);
            } finally {
                btn.disabled = false;
                btn.innerHTML = '<i class="fa-solid fa-cloud-arrow-up"></i> Save &amp; Check Relay';
            }
        });

        document.getElementById('video-studio-golive-btn')?.addEventListener('click', async () => {
            resumeStudioAudioContext().catch(() => {});
            const normalizedRelay = getEffectiveVideoRelayBase();
            if (!normalizedRelay) {
                studioVideoState.broadcastError = 'Paste your Render Cloud Relay URL above first and click Save & Check Relay.';
                updateVideoStudioTelemetryUi();
                return;
            }
            await saveCloudRelayUrlSetting(normalizedRelay);

            const urls = await startBrowserVideoBroadcast({
                relayBaseUrl: normalizedRelay,
                captureSourceMode: studioVideoState.captureSourceMode,
                videoDeviceId: document.getElementById('video-studio-input-select')?.value || studioVideoState.selectedVideoDeviceId,
                audioDeviceId: document.getElementById('video-studio-audio-select')?.value || studioVideoState.selectedAudioDeviceId,
                qualityPreset: document.getElementById('video-studio-quality')?.value || studioVideoState.qualityPreset,
                adminAuth: currentAdmin,
                previewEl: document.getElementById('video-studio-preview'),
                onTelemetry: () => updateVideoStudioTelemetryUi(),
                onUiSync: () => updateVideoStudioTelemetryUi()
            });
            if (!urls) {
                renderVideoWorkspace(canvas);
                return;
            }

            const title = document.getElementById('video-studio-title')?.value?.trim() || 'Sunday Worship Service';
            const announcement = document.getElementById('video-studio-announcement')?.value?.trim() || '';
            try {
                await publishLiveVideoRecord({
                    videoUrl: urls.videoUrl,
                    wsVideoUrl: urls.wsVideoUrl,
                    hlsVideoUrl: urls.hlsVideoUrl,
                    mimeType: urls.mimeType,
                    title,
                    announcement,
                    sourceMode: 'browser-relay'
                });
                alert(`LIVE VIDEO ON AIR!\n"${title}" is now streaming to the Website and Android App Watch Live pages.`);
                renderVideoWorkspace(canvas);
            } catch (pubErr) {
                alert('Video relay is connected, but saving feed metadata failed: ' + pubErr.message);
            }
        });

        document.getElementById('video-studio-update-meta-btn')?.addEventListener('click', async () => {
            const existing = consoleState.liveVideo;
            if (!existing?.videoUrl && !studioVideoState.broadcastActive) return;
            const urls = deriveVideoRelayUrls(getEffectiveVideoRelayBase());
            const title = document.getElementById('video-studio-title')?.value?.trim() || 'Sunday Worship Service';
            const announcement = document.getElementById('video-studio-announcement')?.value?.trim() || '';
            try {
                await publishLiveVideoRecord({
                    videoUrl: existing?.videoUrl || urls.videoUrl,
                    wsVideoUrl: existing?.wsVideoUrl || urls.wsVideoUrl,
                    hlsVideoUrl: existing?.hlsVideoUrl || urls.hlsVideoUrl,
                    mimeType: existing?.mimeType || studioVideoState.activeMimeType,
                    title,
                    announcement,
                    sourceMode: 'browser-relay'
                });
                alert('Live Video title & ticker updated without interrupting viewers.');
            } catch (err) {
                alert('Update failed: ' + err.message);
            }
        });

        document.getElementById('video-studio-stop-btn')?.addEventListener('click', async () => {
            if (studioVideoState.broadcastActive) {
                if (!confirm('End the live video broadcast for all viewers?')) return;
                stopBrowserVideoBroadcast(updateVideoStudioTelemetryUi, { keepPreview: false });
                await setVideoStreamOffline({ skipConfirm: true });
                return;
            }
            if (studioVideoState.previewActive) {
                pauseVideoPreview(document.getElementById('video-studio-preview'), updateVideoStudioTelemetryUi);
                return;
            }
            await setVideoStreamOffline();
        });
    } else {
        document.getElementById('video-quick-offline-btn')?.addEventListener('click', () => setVideoStreamOffline());

        document.getElementById('admin-video-stream-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const url = document.getElementById('canvas-video-url').value.trim();
            const title = document.getElementById('canvas-video-title')?.value?.trim() || 'DCLM OSUN II Live Video';
            const text = document.getElementById('canvas-video-announcement').value.trim();
            const btn = e.target.querySelector("button[type='submit']");
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Publishing...';

            try {
                if (studioVideoState.broadcastActive || studioVideoState.previewActive) {
                    stopBrowserVideoBroadcast(null, { keepPreview: false });
                }
                await publishLiveVideoRecord({
                    videoUrl: url,
                    title,
                    announcement: text,
                    sourceMode: 'external'
                });
                alert('Unlimited External Video Stream published across Watch Live!');
                renderVideoWorkspace(canvas);
            } catch (err) {
                alert('Publish failed: ' + err.message);
            } finally {
                btn.disabled = false;
                btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Publish Unlimited External Stream';
            }
        });
    }

    bindInlineChatModerationCard(canvas);
    startVideoStudioUiLoops();
}

// ── 2. Live Audio Broadcast Workspace ──
function deriveWsUrlFromAudioUrl(audioUrl) {
    const cleanUrl = (audioUrl || '').trim();
    if (!cleanUrl) return '';
    if (/^https?:\/\/.+\/live\/?$/i.test(cleanUrl)) {
        return cleanUrl.replace(/^http/i, 'ws').replace(/\/live\/?$/i, '/ws-live');
    }
    if (consoleState.studioStaging?.audioUrl === cleanUrl && consoleState.studioStaging?.wsUrl) {
        return consoleState.studioStaging.wsUrl;
    }
    if (consoleState.liveAudio?.audioUrl === cleanUrl && consoleState.liveAudio?.wsUrl) {
        return consoleState.liveAudio.wsUrl;
    }
    return '';
}

function getCurrentStudioAudioContext() {
    const isLive = Boolean(consoleState.liveAudio?.audioUrl && consoleState.liveAudio?.isLive === true);
    const typedRelay = document.getElementById('studio-relay-url')?.value?.trim() || '';
    const effectiveRelay = normalizeRelayBaseUrl(
        typedRelay || studioAudioState.relayBaseUrl || consoleState.cloudRelayConfig?.relayBaseUrl || ''
    );
    const relayStreamUrl = effectiveRelay ? deriveLiveUrlsFromRelay(effectiveRelay).streamUrl : '';
    const streamUrl = isLive
        ? (consoleState.liveAudio?.audioUrl || relayStreamUrl)
        : (relayStreamUrl || consoleState.liveAudio?.audioUrl || '');

    return {
        isLive,
        isStaged: false,
        streamUrl,
        liveAudio: consoleState.liveAudio,
        studioTelemetry: consoleState.studioTelemetry
    };
}

function buildAudioHealthBannerHtml(health) {
    const iconMap = {
        excellent: 'fa-circle-check',
        good: 'fa-signal',
        weak: 'fa-triangle-exclamation',
        critical: 'fa-circle-exclamation',
        offline: 'fa-radio'
    };
    const icon = iconMap[health.level] || 'fa-radio';
    return `
        <div id="studio-health-banner" class="studio-health-banner level-${escapeHtml(health.level)}">
            <div class="studio-health-main">
                <div class="studio-health-icon"><i class="fa-solid ${icon}"></i></div>
                <div>
                    <div class="studio-health-title-row">
                        <strong id="studio-health-title">${escapeHtml(health.alertTitle)}</strong>
                        <span id="studio-health-badge" class="studio-health-pill">${escapeHtml(health.badgeText)}</span>
                    </div>
                    <div id="studio-health-msg" class="studio-health-msg">${escapeHtml(health.alertMessage)}</div>
                </div>
            </div>
            <div class="studio-health-right">
                <div class="studio-health-pill-meta">
                    <span class="meta-label">Encoder Upstream</span>
                    <strong id="studio-upstream-state">${health.upstreamOnline ? 'ONLINE' : 'STANDBY'}</strong>
                </div>
                <div class="studio-health-pill-meta">
                    <span class="meta-label">Listeners</span>
                    <strong id="studio-listener-count">${health.listeners} (${health.wsListeners} WS / ${health.httpListeners} HTTP)</strong>
                </div>
            </div>
        </div>
    `;
}

function buildAudioTelemetryGridHtml(health) {
    return `
        <div class="studio-telemetry-grid">
            <div class="studio-metric-card">
                <div class="studio-metric-head">
                    <span><i class="fa-regular fa-clock"></i> Stream Time</span>
                    <span class="studio-metric-tag">${health.isLive || health.upstreamOnline ? 'ACTIVE' : 'IDLE'}</span>
                </div>
                <div id="metric-stream-time" class="studio-metric-val mono">${formatDurationHms(health.elapsedSec)}</div>
                <div id="metric-stream-time-sub" class="studio-metric-sub">${health.upstreamOnline ? 'Continuous session uptime' : 'Starts when stream connects'}</div>
            </div>

            <div class="studio-metric-card">
                <div class="studio-metric-head">
                    <span><i class="fa-solid fa-signal"></i> Stream Strength</span>
                    <strong id="metric-strength-pct" class="studio-metric-pct">${health.strengthPct}%</strong>
                </div>
                <div class="studio-strength-bar-track">
                    <div id="metric-strength-bar" class="studio-strength-bar-fill level-${escapeHtml(health.level)}" style="width:${health.strengthPct}%"></div>
                </div>
                <div id="metric-strength-sub" class="studio-metric-sub">
                    ${health.lastAudioAgeMs !== null ? `Packet gap: ${health.lastAudioAgeMs} ms` : 'Waiting for MP3 frames'}
                </div>
            </div>

            <div class="studio-metric-card">
                <div class="studio-metric-head">
                    <span><i class="fa-solid fa-wave-square"></i> Stream Quality</span>
                </div>
                <div id="metric-quality-title" class="studio-metric-val">${escapeHtml(health.qualityTitle)}</div>
                <div id="metric-quality-sub" class="studio-metric-sub">${escapeHtml(health.qualitySub)}</div>
            </div>

            <div class="studio-metric-card">
                <div class="studio-metric-head">
                    <span><i class="fa-solid fa-globe"></i> Internet Quality</span>
                </div>
                <div id="metric-net-quality" class="studio-metric-val">${escapeHtml(health.netQualityLabel)}</div>
                <div id="metric-net-quality-sub" class="studio-metric-sub">${escapeHtml(health.netQualitySub)}</div>
            </div>

            <div class="studio-metric-card">
                <div class="studio-metric-head">
                    <span><i class="fa-solid fa-gauge-high"></i> Internet Speed</span>
                </div>
                <div id="metric-net-speed" class="studio-metric-val">${escapeHtml(health.studioSpeedStr)}</div>
                <div id="metric-net-speed-sub" class="studio-metric-sub">${escapeHtml(health.adminSpeedSub)}</div>
            </div>

            <div class="studio-metric-card">
                <div class="studio-metric-head">
                    <span><i class="fa-solid fa-server"></i> Studio Source</span>
                </div>
                <div id="metric-studio-source" class="studio-metric-val">${escapeHtml(health.hostName || 'Browser Studio / Cloud Relay')}</div>
                <div id="metric-studio-source-sub" class="studio-metric-sub">${health.upstreamOnline ? 'Live feed locked cleanly' : 'Cloud Relay Standby'}</div>
            </div>
        </div>
    `;
}

function buildRecordingsListHtml() {
    if (!studioAudioState.recordings.length) {
        return `<div class="studio-rec-empty">No session recordings yet. Click <b>Record Broadcast</b> while audio is active to capture &amp; download an MP3 copy.</div>`;
    }
    return studioAudioState.recordings.map((rec) => `
        <div class="studio-rec-item">
            <div class="studio-rec-meta">
                <strong>${escapeHtml(rec.title)} <span style="font-size:10px;background:#dcfce7;color:#166534;padding:1px 6px;border-radius:999px;font-weight:700;margin-left:4px;">MP3</span></strong>
                <span>${formatDurationHms(rec.durationSec)} &bull; ${formatBytesCompact(rec.sizeBytes)} &bull; ${escapeHtml(rec.createdAt)}</span>
            </div>
            <audio controls preload="metadata" src="${rec.url}" class="studio-rec-audio"></audio>
            <div class="studio-rec-actions">
                <a href="${rec.url}" download="${escapeHtml(rec.filename)}" class="hq-inline-edit-btn" style="text-decoration:none;">
                    <i class="fa-solid fa-download"></i> Save MP3
                </a>
                <button type="button" class="hq-inline-edit-btn danger" data-del-rec="${escapeHtml(rec.id)}">
                    <i class="fa-solid fa-trash"></i>
                </button>
            </div>
        </div>
    `).join('');
}

function buildBrowserStudioCardHtml(studioMeta = {}) {
    const {
        isLive = false,
        currentTitle = 'Sunday Worship Service',
        currentAnnounce = 'Pastor W.F. Kumuyi',
        presetTitles = [],
        previewBannerSrc = '/dclm logo.png',
        selectedBannerUrl = '',
        isDataBanner = false,
        urlInputBanner = ''
    } = studioMeta;

    const relayVal = escapeHtml(studioAudioState.relayBaseUrl || consoleState.cloudRelayConfig?.relayBaseUrl || '');
    const inputs = studioAudioState.audioInputs || [];
    const inputOptionsHtml = inputs.length > 0
        ? inputs.map((d) => `<option value="${escapeHtml(d.deviceId)}" ${d.deviceId === studioAudioState.selectedDeviceId ? 'selected' : ''}>${escapeHtml(d.label)}</option>`).join('')
        : `<option value="default">Default Microphone / Line-In (Tap Detect Inputs)</option>`;

    const isLiveBrowser = studioAudioState.broadcastActive;
    const isConnecting = studioAudioState.broadcastConnecting;
    const isPreviewing = studioAudioState.inputPreviewActive;
    const canStopAny = isLiveBrowser || isPreviewing || isLive;
    const stopBtnLabel = isLiveBrowser
        ? 'End Live Broadcast'
        : (isPreviewing ? 'Stop Input Test' : (isLive ? 'End Live Broadcast (All Devices)' : 'End Live Broadcast'));
    const probeClass = studioAudioState.relayProbeStatus === 'ready'
        ? 'mint'
        : (studioAudioState.relayProbeStatus === 'error' ? 'red' : (studioAudioState.relayProbeStatus === 'probing' ? 'amber' : ''));

    return `
        <div class="hq-card studio-browser-card">
            <div class="studio-console-head">
                <div>
                    <h3 class="card-title"><i class="fa-solid fa-microphone-lines" style="color:var(--teal-primary);"></i> Direct Browser Broadcast Studio</h3>
                    <p class="card-subtitle">Set your service title, speaker, live flyer, and audio input below, then go live directly to all web &amp; mobile listeners.</p>
                </div>
                <span id="studio-browser-pill" class="status-chip ${isLiveBrowser ? 'red' : (isPreviewing ? 'amber' : 'mint')}">
                    ${escapeHtml(studioAudioState.broadcastStatusText)}
                </span>
            </div>

            ${isLive ? `
                <div class="hq-staging-banner live-active" style="margin:0;">
                    <div>
                        <div class="hq-staging-title">
                            <i class="fa-solid fa-circle fa-beat-fade" style="font-size:10px;"></i> ON AIR NOW: ${currentTitle}
                        </div>
                        <div class="hq-staging-sub">
                            Speaker: <strong>${currentAnnounce}</strong> &bull; You can edit the Title, Speaker, or Flyer below and click <strong>Update Title &amp; Banner Only (Zero Drop)</strong> without interrupting listeners.
                        </div>
                    </div>
                </div>
            ` : ''}

            <div class="hq-field-grid">
                <div>
                    <div class="hq-label-row">
                        <label class="hq-label" for="canvas-audio-title">Broadcast Service Title</label>
                        <button type="button" id="edit-audio-title-btn" class="hq-inline-edit-btn">
                            <i class="fa-solid fa-pen"></i> Edit Title
                        </button>
                    </div>
                    <input type="text" id="canvas-audio-title" class="hq-input" value="${currentTitle}" placeholder="e.g. Sunday Worship Service">
                    <div class="hq-preset-chips">
                        ${presetTitles.map((preset) => `<button type="button" class="hq-preset-chip" data-preset-title="${escapeHtml(preset)}">${escapeHtml(preset)}</button>`).join('')}
                    </div>
                </div>
                <div>
                    <div class="hq-label-row">
                        <label class="hq-label" for="canvas-audio-announcement">Preacher / Speaker Name</label>
                    </div>
                    <input type="text" id="canvas-audio-announcement" class="hq-input" value="${currentAnnounce}" placeholder="e.g. Pastor W.F. Kumuyi">
                </div>
            </div>

            <div class="hq-banner-editor">
                <div class="hq-label-row" style="margin-bottom:10px;">
                    <label class="hq-label" for="canvas-audio-banner-file">Live Broadcast Flyer / Banner Image <span style="font-weight:500;color:#64748b;">(Shown only while live; 24/7 radio keeps default DCLM logo)</span></label>
                    <button type="button" id="reset-audio-banner-btn" class="hq-inline-edit-btn">
                        <i class="fa-solid fa-rotate-left"></i> Use Default Logo
                    </button>
                </div>
                <div class="hq-banner-editor-grid">
                    <img id="canvas-audio-banner-preview" src="${previewBannerSrc}" alt="Live Broadcast Flyer Preview" class="hq-banner-preview-thumb" onerror="this.onerror=null;this.src='/dclm logo.png';">
                    <div class="hq-banner-editor-controls">
                        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                            <label for="canvas-audio-banner-file" class="hq-inline-edit-btn" style="padding:6px 12px;cursor:pointer;">
                                <i class="fa-solid fa-image"></i> Upload Flyer / Program Image
                            </label>
                            <input type="file" id="canvas-audio-banner-file" accept="image/*" style="display:none;">
                            <span id="canvas-audio-banner-badge" style="font-size:11.5px;color:#0f766e;font-weight:600;">
                                ${selectedBannerUrl ? (isDataBanner ? 'Custom flyer uploaded' : 'Custom flyer URL active') : 'Default 24/7 DCLM Logo'}
                            </span>
                        </div>
                        <input type="text" id="canvas-audio-banner-url" class="hq-input" value="${urlInputBanner}" placeholder="${isDataBanner ? 'Uploaded flyer active (paste URL to replace or click Use Default Logo)' : 'Optional: paste an image URL or upload a flyer above'}">
                    </div>
                </div>
            </div>

            <div class="studio-relay-row">
                <div style="flex:1;min-width:240px;">
                    <div class="hq-label-row">
                        <label class="hq-label" for="studio-relay-url">Cloud Relay Server URL (Render / Railway)</label>
                        <span id="studio-relay-probe-pill" class="status-chip ${probeClass}" style="font-size:10.5px;padding:2px 8px;${studioAudioState.relayProbeMessage ? '' : 'display:none;'}">
                            ${escapeHtml(studioAudioState.relayProbeMessage || '')}
                        </span>
                    </div>
                    <input type="url" id="studio-relay-url" class="hq-input" value="${relayVal}" placeholder="e.g. https://dclm-radio-relay.onrender.com">
                </div>
                <button type="button" id="studio-save-relay-btn" class="btn-pill-outline" style="height:40px;align-self:flex-end;">
                    <i class="fa-solid fa-cloud-arrow-up"></i> Save &amp; Check Relay
                </button>
            </div>

            <div class="studio-input-grid">
                <div>
                    <div class="hq-label-row">
                        <label class="hq-label" for="studio-audio-input-select">Audio Input Device</label>
                        <button type="button" id="studio-detect-inputs-btn" class="hq-inline-edit-btn">
                            <i class="fa-solid fa-rotate"></i> Detect Inputs
                        </button>
                    </div>
                    <select id="studio-audio-input-select" class="hq-input">
                        ${inputOptionsHtml}
                    </select>
                    <div id="studio-active-input-badge" style="margin-top:6px;font-size:11px;font-weight:700;color:${studioAudioState.activeInputLabel ? (/microphone array|internal/i.test(studioAudioState.activeInputLabel) ? '#b45309' : '#0f766e') : '#64748b'};display:flex;align-items:center;gap:5px;">
                        <i class="fa-solid ${studioAudioState.activeInputLabel ? 'fa-circle-check' : 'fa-circle-dot'}"></i>
                        <span>${studioAudioState.activeInputLabel ? `Isolated Capture Active: ${escapeHtml(studioAudioState.activeInputLabel)}` : 'No hardware capture active yet (isolated mode)'}</span>
                    </div>
                </div>
                <div>
                    <label class="hq-label" for="studio-audio-profile">Sound Source Profile</label>
                    <select id="studio-audio-profile" class="hq-input">
                        <option value="music" ${studioAudioState.audioProfile === 'music' ? 'selected' : ''}>Mixer / Choir / Music (Clean Unfiltered)</option>
                        <option value="voice" ${studioAudioState.audioProfile === 'voice' ? 'selected' : ''}>Spoken Mic Only (Echo &amp; Noise Filter)</option>
                    </select>
                </div>
                <div>
                    <label class="hq-label" for="studio-audio-bitrate">Upload Bitrate</label>
                    <select id="studio-audio-bitrate" class="hq-input">
                        <option value="16" ${studioAudioState.broadcastBitrateKbps === 16 ? 'selected' : ''}>16 kbps Mono (~7.2 MB/hr — Extreme 2G Saver)</option>
                        <option value="24" ${studioAudioState.broadcastBitrateKbps === 24 ? 'selected' : ''}>24 kbps Mono (~10.8 MB/hr — Ultra-Low Data Default)</option>
                        <option value="32" ${studioAudioState.broadcastBitrateKbps === 32 ? 'selected' : ''}>32 kbps Mono (~14.4 MB/hr — Balanced Voice &amp; Choir)</option>
                        <option value="48" ${studioAudioState.broadcastBitrateKbps === 48 ? 'selected' : ''}>48 kbps Mono (~21.6 MB/hr — High Crispness)</option>
                    </select>
                </div>
            </div>

            <div id="studio-browser-error" class="wave-inline-alert error" style="${studioAudioState.broadcastError ? 'display:block;' : 'display:none;'}">${escapeHtml(studioAudioState.broadcastError)}</div>

            <div class="studio-btn-row" style="align-items:center;">
                <button type="button" id="studio-browser-golive-btn" class="btn-pill-teal" ${isConnecting || isLiveBrowser ? 'disabled' : ''}>
                    <i class="fa-solid fa-tower-broadcast"></i> ${isConnecting ? 'Connecting Studio & Relay...' : (isLiveBrowser ? 'Broadcasting Live' : 'Go Live Broadcast')}
                </button>
                <button type="button" id="studio-browser-test-btn" class="btn-pill-mint" ${isLiveBrowser ? 'disabled' : ''}>
                    <i class="fa-solid fa-ear-listen"></i> ${isPreviewing && !isLiveBrowser ? 'Re-Test Input & EQ' : 'Test Input & Equalizer (Offline)'}
                </button>
                ${isLive ? `
                    <button type="button" id="update-live-title-btn" class="btn-pill-outline">
                        <i class="fa-solid fa-pen-to-square"></i> Update Title &amp; Banner Only (Zero Drop)
                    </button>
                ` : ''}
                <button type="button" id="studio-browser-stop-btn" class="btn-pill-danger" ${canStopAny ? '' : 'disabled'}>
                    <i class="fa-solid fa-power-off"></i> ${stopBtnLabel}
                </button>
                <span id="studio-browser-sent-badge" style="font-size:11.5px;font-weight:700;color:var(--teal-deep);${isLiveBrowser ? '' : 'display:none;'}">
                    Sent: ${formatBytesCompact(studioAudioState.broadcastBytesSent)}
                </span>
            </div>
        </div>
    `;
}

function drawProEqCurveCanvas() {
    const canvasEl = document.getElementById('studio-eq-curve-canvas');
    if (!canvasEl) return;
    const width = Math.max(320, canvasEl.clientWidth || 640);
    if (canvasEl.width !== width) canvasEl.width = width;
    const height = canvasEl.height || 108;
    const ctx = canvasEl.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#071a18';
    ctx.fillRect(0, 0, width, height);

    const minFreq = 20;
    const maxFreq = 20000;
    const minLog = Math.log10(minFreq);
    const maxLog = Math.log10(maxFreq);
    const freqToX = (f) => ((Math.log10(f) - minLog) / (maxLog - minLog)) * width;
    const dbToY = (db) => {
        const clamped = Math.max(-16, Math.min(16, db));
        return (height / 2) - (clamped / 16) * (height * 0.44);
    };

    // dB horizontal grid lines (+15, +7.5, 0, -7.5, -15)
    [15, 7.5, 0, -7.5, -15].forEach((db) => {
        const y = dbToY(db);
        ctx.strokeStyle = db === 0 ? 'rgba(94, 234, 212, 0.35)' : 'rgba(148, 163, 184, 0.14)';
        ctx.lineWidth = db === 0 ? 1.2 : 1;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
    });

    // Vertical ISO frequency grid lines
    ctx.font = '10px Inter, sans-serif';
    ctx.fillStyle = 'rgba(153, 246, 228, 0.55)';
    EQ_BANDS.forEach((b) => {
        const x = freqToX(b.freq);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
    });

    const steps = 128;
    const freqs = new Float32Array(steps);
    for (let i = 0; i < steps; i++) {
        const logF = minLog + (i / (steps - 1)) * (maxLog - minLog);
        freqs[i] = Math.min(19800, 10 ** logF);
    }
    const dbCurve = computeEqCurveDb(freqs);

    const isActive = studioAudioState.eqEnabled !== false;
    ctx.beginPath();
    for (let i = 0; i < steps; i++) {
        const x = (i / (steps - 1)) * width;
        const y = dbToY(dbCurve[i]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = isActive ? '#2ee5c2' : '#94a3b8';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Soft area fill toward 0 dB center line
    const zeroY = dbToY(0);
    ctx.lineTo(width, zeroY);
    ctx.lineTo(0, zeroY);
    ctx.closePath();
    ctx.fillStyle = isActive ? 'rgba(46, 229, 194, 0.18)' : 'rgba(148, 163, 184, 0.10)';
    ctx.fill();

    // Band handles along curve
    EQ_BANDS.forEach((b, idx) => {
        const x = freqToX(b.freq);
        const y = dbToY(isActive ? (studioAudioState.eqGains[idx] || 0) : 0);
        ctx.beginPath();
        ctx.arc(x, y, 3.6, 0, Math.PI * 2);
        ctx.fillStyle = isActive ? '#ffffff' : '#94a3b8';
        ctx.fill();
        ctx.strokeStyle = isActive ? '#0d9488' : '#475569';
        ctx.lineWidth = 1.5;
        ctx.stroke();
    });
}

function buildAudioStudioMixerHtml({ mode = 'audio' } = {}) {
    const isVideoMode = mode === 'video';
    const recSec = getActiveRecordingElapsedSec();
    const isRec = studioAudioState.recStatus === 'recording';
    const isPaused = studioAudioState.recStatus === 'paused';
    const preampDb = ((studioAudioState.preampGain - 1) * 12).toFixed(1);
    const panText = studioAudioState.pan === 0
        ? 'Center'
        : (studioAudioState.pan < 0 ? `L ${Math.round(Math.abs(studioAudioState.pan) * 100)}%` : `R ${Math.round(studioAudioState.pan * 100)}%`);
    const inCapture = isVideoMode
        ? (studioAudioState.videoAudioActive || studioVideoState.previewActive || studioVideoState.broadcastActive)
        : (studioAudioState.broadcastActive || studioAudioState.inputPreviewActive);
    const eqOn = studioAudioState.eqEnabled !== false;
    const activeRecProfile = RECORDING_PROFILES[studioAudioState.recProfile] || RECORDING_PROFILES.compact;
    const statusText = isVideoMode
        ? (studioAudioState.videoAudioActive ? studioVideoState.broadcastStatusText : 'Video Audio Standby')
        : (inCapture ? studioAudioState.broadcastStatusText : studioAudioState.monitorStatusText);

    return `
        <div class="hq-card studio-console-card" style="${isVideoMode ? 'margin-top:16px;' : ''}">
            <div class="studio-console-head">
                <div>
                    <h3 class="card-title"><i class="fa-solid fa-sliders" style="color:var(--teal-primary);"></i> ${isVideoMode ? 'Video Studio Standard Audio Console &amp; Equalizer' : 'Broadcast Audio Console &amp; Studio Mixer'}</h3>
                    <p id="studio-dsp-scope-desc" class="card-subtitle">
                        ${isVideoMode
                            ? 'MASTER VIDEO AUDIO: Master Volume, Mute, 10-Band ISO Equalizer, Preamp, Peak Limiter &amp; High-Pass Filter apply directly to your live video stream audio.'
                            : (inCapture
                                ? 'MASTER MODE: Volume, Mute, 10-Band Pro Equalizer &amp; Sound Settings apply directly to all listeners and recordings.'
                                : 'MONITOR MODE: Adjust local monitor, 10-Band Pro EQ &amp; compact recorder (or use Browser Studio above so EQ applies to listeners).')}
                    </p>
                </div>
                <div class="studio-console-status-pills">
                    <span id="studio-master-scope-pill" class="studio-master-pill ${inCapture ? 'live-dsp' : ''}">
                        ${inCapture ? (isVideoMode ? 'LIVE ON VIDEO AUDIO' : 'LIVE ON ALL LISTENERS') : (isVideoMode ? 'READY FOR PREVIEW / LIVE' : 'LOCAL MONITOR ONLY')}
                    </span>
                    <span id="studio-monitor-pill" class="status-chip ${(isVideoMode ? studioAudioState.videoAudioActive : (studioAudioState.monitorActive || inCapture)) ? 'mint' : ''}">
                        ${escapeHtml(statusText)}
                    </span>
                    ${!isVideoMode ? `
                        <span id="studio-rec-pill" class="studio-rec-badge ${isRec ? 'is-recording' : (isPaused ? 'is-paused' : '')}" style="${isRec || isPaused ? '' : 'display:none;'}">
                            <i class="fa-solid fa-circle"></i>
                            <span id="studio-rec-timer">${formatDurationHms(recSec)}</span>
                            <span id="studio-rec-bytes" style="opacity:0.85;">(${formatBytesCompact(studioAudioState.recBytes)})</span>
                        </span>
                    ` : ''}
                </div>
            </div>

            <div class="studio-fft-wrap">
                <canvas id="studio-fft-canvas" height="68"></canvas>
                <div id="studio-fft-caption" class="studio-fft-caption">
                    ${inCapture || studioAudioState.monitorActive ? 'Live Master Spectrum (Post-EQ, Limiter & Broadcast Volume)' : (isVideoMode ? 'Click "Preview Camera / Screen" or "Go Live Video" to view live video audio spectrum' : 'Select Input above, click "Test Input", or click "Start Monitor" to view live audio spectrum')}
                </div>
            </div>

            <div id="studio-dsp-error" class="wave-inline-alert error" style="${studioAudioState.monitorError ? 'display:block;' : 'display:none;'}">${escapeHtml(studioAudioState.monitorError)}</div>

            <div class="studio-mixer-grid">
                <!-- Full-Width Pro Console Rack 1: 10-Band Parametric/Graphic Equalizer + Response Graph -->
                <div class="studio-panel studio-panel-pro-eq">
                    <div class="studio-panel-head-row" style="flex-wrap:wrap;gap:10px;">
                        <div>
                            <div class="studio-panel-title"><i class="fa-solid fa-sliders"></i> 10-Band Professional Graphic Equalizer (31Hz – 16kHz ISO)</div>
                            <span style="font-size:11px;color:#64748b;">Drag any fader (±15 dB) or double-click a fader to reset it cleanly to 0.0 dB.</span>
                        </div>
                        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                            <button type="button" id="studio-eq-enable-btn" class="${eqOn ? 'btn-pill-teal' : 'btn-pill-outline'}" style="padding:5px 12px;font-size:11.5px;">
                                <i class="fa-solid fa-power-off"></i> ${eqOn ? 'EQ ACTIVE (A/B)' : 'EQ BYPASSED'}
                            </button>
                            <button type="button" id="studio-eq-reset-btn" class="hq-inline-edit-btn">Flat Reset</button>
                        </div>
                    </div>

                    <div class="studio-preset-row">
                        ${Object.entries(EQ_PRESETS).map(([key, p]) => `
                            <button type="button" class="hq-preset-chip ${studioAudioState.activePreset === key ? 'active' : ''}" data-eq-preset="${key}">${escapeHtml(p.label)}</button>
                        `).join('')}
                    </div>

                    <div class="studio-eq-curve-wrap">
                        <canvas id="studio-eq-curve-canvas" height="108"></canvas>
                        <div class="studio-eq-curve-labels">
                            <span>+15 dB</span>
                            <span>0 dB</span>
                            <span>-15 dB</span>
                        </div>
                    </div>

                    <div class="studio-pro-eq-rack">
                        ${EQ_BANDS.map((band, idx) => {
                            const val = studioAudioState.eqGains[idx] || 0;
                            const valLabel = `${val > 0 ? '+' : ''}${val.toFixed(1)}`;
                            return `
                                <div class="studio-eq-col">
                                    <span class="studio-eq-col-db" id="studio-eq-val-${idx}">${valLabel}</span>
                                    <div class="studio-eq-fader-track">
                                        <span class="studio-eq-zero-line" aria-hidden="true"></span>
                                        <input type="range" class="studio-eq-vslider studio-eq-slider" data-eq-idx="${idx}" min="-15" max="15" step="0.5" value="${val}" title="${band.label}${band.unit} (${band.role}) — Double-click to reset">
                                    </div>
                                    <div class="studio-eq-col-meta">
                                        <strong>${band.label}${band.unit}</strong>
                                        <span>${band.role}</span>
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>

                <!-- Rack 2 Left: Master Output + Headphone Monitor ${!isVideoMode ? '+ Compact Recorder' : ''} -->
                <div class="studio-panel">
                    <div class="studio-panel-title"><i class="fa-solid fa-volume-high"></i> Master Output &amp; Monitoring</div>

                    <div class="studio-slider-row">
                        <div class="studio-slider-label">
                            <span>${isVideoMode ? 'Master Broadcast Audio Gain' : 'Master Broadcast Volume (All Listeners)'}</span>
                            <strong id="studio-master-vol-readout">${studioAudioState.masterMuted ? 'MUTED' : `${Math.round(studioAudioState.masterVolume * 100)}%`}</strong>
                        </div>
                        <input type="range" id="studio-master-vol-slider" min="0" max="150" value="${Math.round(studioAudioState.masterVolume * 100)}" class="studio-range">
                    </div>

                    <div class="studio-btn-row">
                        <button type="button" id="studio-master-mute-btn" class="${studioAudioState.masterMuted ? 'btn-pill-danger' : 'btn-pill-outline'}">
                            <i class="fa-solid ${studioAudioState.masterMuted ? 'fa-microphone-slash' : 'fa-microphone'}"></i>
                            ${studioAudioState.masterMuted ? 'Unmute Viewers' : 'Mute Broadcast Audio'}
                        </button>
                    </div>

                    <div class="studio-divider"></div>

                    <div class="studio-panel-subtitle"><i class="fa-solid fa-headphones"></i> Studio Monitor / EQ Preview</div>
                    ${(inCapture || isVideoMode) ? `
                        <label class="studio-toggle-row" style="padding:7px 10px;border-color:#5eead4;background:#f0fdfa;">
                            <div>
                                <strong>Hear Self &amp; Live EQ (Headphones)</strong>
                                <span>Turn ON with headphones to hear your 10-band EQ live (turn OFF on loudspeakers)</span>
                            </div>
                            <input type="checkbox" id="studio-headphone-toggle" ${studioAudioState.headphoneMonitorEnabled ? 'checked' : ''}>
                        </label>
                    ` : `
                        <div class="studio-btn-row">
                            <button type="button" id="studio-toggle-monitor-btn" class="${studioAudioState.monitorActive ? 'btn-pill-danger' : 'btn-pill-teal'}" ${studioAudioState.monitorLoading ? 'disabled' : ''}>
                                <i class="fa-solid ${studioAudioState.monitorActive ? 'fa-stop' : 'fa-play'}"></i>
                                ${studioAudioState.monitorLoading ? 'Connecting...' : (studioAudioState.monitorActive ? 'Stop Monitor' : 'Start Monitor')}
                            </button>
                            <button type="button" id="studio-mute-monitor-btn" class="btn-pill-outline">
                                <i class="fa-solid ${studioAudioState.muted ? 'fa-volume-xmark' : 'fa-volume-high'}"></i>
                                ${studioAudioState.muted ? 'Unmute' : 'Mute'}
                            </button>
                        </div>
                    `}

                    <div class="studio-slider-row">
                        <div class="studio-slider-label">
                            <span>Local Speaker / Headphone Volume</span>
                            <strong id="studio-vol-readout">${Math.round(studioAudioState.volume * 100)}%</strong>
                        </div>
                        <input type="range" id="studio-vol-slider" min="0" max="100" value="${Math.round(studioAudioState.volume * 100)}" class="studio-range">
                    </div>

                    ${!isVideoMode ? `
                        <div class="studio-divider"></div>

                        <div class="studio-panel-head-row">
                            <div class="studio-panel-subtitle"><i class="fa-solid fa-record-vinyl" style="color:#dc2626;"></i> Compact MP3 Session Recorder</div>
                            <span id="studio-rec-est-badge" style="font-size:10.5px;font-weight:700;color:#0f766e;">~${activeRecProfile.estMbPerHr.toFixed(1)} MB / 1 hr</span>
                        </div>

                        <select id="studio-rec-profile" class="hq-input" style="height:34px;font-size:12px;">
                            ${Object.entries(RECORDING_PROFILES).map(([key, cfg]) => `
                                <option value="${key}" ${studioAudioState.recProfile === key ? 'selected' : ''}>${escapeHtml(cfg.label)}</option>
                            `).join('')}
                        </select>

                        <div class="studio-btn-row">
                            <button type="button" id="studio-rec-start-btn" class="btn-pill-danger" ${isRec || isPaused ? 'disabled' : ''}>
                                <i class="fa-solid fa-circle"></i> Record Broadcast
                            </button>
                            <button type="button" id="studio-rec-pause-btn" class="btn-pill-outline" ${!(isRec || isPaused) ? 'disabled' : ''}>
                                <i class="fa-solid ${isPaused ? 'fa-play' : 'fa-pause'}"></i> ${isPaused ? 'Resume' : 'Pause'}
                            </button>
                            <button type="button" id="studio-rec-stop-btn" class="btn-pill-mint" ${!(isRec || isPaused) ? 'disabled' : ''}>
                                <i class="fa-solid fa-square"></i> Stop &amp; Save
                            </button>
                        </div>

                        <div id="studio-recordings-list" class="studio-rec-list">
                            ${buildRecordingsListHtml()}
                        </div>
                    ` : ''}
                </div>

                <!-- Rack 2 Right: Sound Settings & Mastering Processing -->
                <div class="studio-panel">
                    <div class="studio-panel-title"><i class="fa-solid fa-wave-square"></i> Sound Settings &amp; Mastering</div>

                    <div class="studio-slider-row">
                        <div class="studio-slider-label">
                            <span>Input Preamp Trim</span>
                            <strong id="studio-preamp-readout">${studioAudioState.preampGain.toFixed(2)}x (${Number(preampDb) > 0 ? '+' : ''}${preampDb} dB)</strong>
                        </div>
                        <input type="range" id="studio-preamp-slider" min="50" max="200" step="5" value="${Math.round(studioAudioState.preampGain * 100)}" class="studio-range">
                    </div>

                    <div class="studio-slider-row">
                        <div class="studio-slider-label">
                            <span>Stereo Balance (Pan)</span>
                            <strong id="studio-pan-readout">${panText}</strong>
                        </div>
                        <input type="range" id="studio-pan-slider" min="-100" max="100" step="5" value="${Math.round(studioAudioState.pan * 100)}" class="studio-range">
                    </div>

                    <div class="studio-divider"></div>

                    <label class="studio-toggle-row">
                        <div>
                            <strong>Soft Broadcast Peak Limiter</strong>
                            <span>Prevents distortion peaks while preserving full EQ punch &amp; warmth</span>
                        </div>
                        <input type="checkbox" id="studio-comp-toggle" ${studioAudioState.compressorEnabled ? 'checked' : ''}>
                    </label>

                    <div class="studio-toggle-row" style="flex-direction:column;align-items:stretch;gap:8px;">
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                            <div>
                                <strong>High-Pass Low-Cut Rumble Filter</strong>
                                <span>Eliminates mic stand thumps, AC hum &amp; wind noise</span>
                            </div>
                            <input type="checkbox" id="studio-lowcut-toggle" ${studioAudioState.lowCutEnabled ? 'checked' : ''}>
                        </div>
                        <select id="studio-lowcut-freq" class="hq-input" style="height:32px;font-size:11.5px;">
                            <option value="85" ${(studioAudioState.lowCutFreq || 85) === 85 ? 'selected' : ''}>85 Hz Cut (Standard Sermon / Vocals)</option>
                            <option value="120" ${studioAudioState.lowCutFreq === 120 ? 'selected' : ''}>120 Hz Cut (Heavy Floor / Stage Rumble Removal)</option>
                        </select>
                    </div>
                </div>
            </div>
        </div>
    `;
}

function updateAudioStudioTelemetryUi() {
    if (currentTask !== 'audio') return;
    const ctx = getCurrentStudioAudioContext();
    const health = evaluateStreamHealth(ctx);

    const bannerEl = document.getElementById('studio-health-banner');
    if (bannerEl) {
        bannerEl.className = `studio-health-banner level-${health.level}`;
        const iconEl = bannerEl.querySelector('.studio-health-icon i');
        const iconMap = {
            excellent: 'fa-circle-check',
            good: 'fa-signal',
            weak: 'fa-triangle-exclamation',
            critical: 'fa-circle-exclamation',
            offline: 'fa-radio'
        };
        if (iconEl) iconEl.className = `fa-solid ${iconMap[health.level] || 'fa-radio'}`;
    }

    const setText = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    };

    setText('studio-health-title', health.alertTitle);
    setText('studio-health-badge', health.badgeText);
    setText('studio-health-msg', health.alertMessage);
    setText('studio-upstream-state', health.upstreamOnline ? 'ONLINE' : 'STANDBY');
    setText('studio-listener-count', `${health.listeners} (${health.wsListeners} WS / ${health.httpListeners} HTTP)`);
    setText('metric-stream-time', formatDurationHms(health.elapsedSec));
    setText('metric-stream-time-sub', health.upstreamOnline ? 'Continuous session uptime' : 'Starts when stream connects');
    setText('metric-strength-pct', `${health.strengthPct}%`);
    setText('metric-strength-sub', health.lastAudioAgeMs !== null ? `Packet gap: ${health.lastAudioAgeMs} ms` : 'Waiting for MP3 frames');

    const barEl = document.getElementById('metric-strength-bar');
    if (barEl) {
        barEl.className = `studio-strength-bar-fill level-${health.level}`;
        barEl.style.width = `${health.strengthPct}%`;
    }

    setText('metric-quality-title', health.qualityTitle);
    setText('metric-quality-sub', health.qualitySub);
    setText('metric-net-quality', health.netQualityLabel);
    setText('metric-net-quality-sub', health.netQualitySub);
    setText('metric-net-speed', health.studioSpeedStr);
    setText('metric-net-speed-sub', health.adminSpeedSub);
    setText('metric-studio-source', health.hostName || 'Browser Studio / Cloud Relay');
    setText('metric-studio-source-sub', health.upstreamOnline ? 'Live feed locked cleanly' : 'Cloud Relay Standby');

    // Keep active REC timer & browser sent counter ticking
    const recBadge = document.getElementById('studio-rec-pill');
    if (recBadge) {
        const active = studioAudioState.recStatus === 'recording' || studioAudioState.recStatus === 'paused';
        recBadge.style.display = active ? 'inline-flex' : 'none';
        recBadge.className = `studio-rec-badge ${studioAudioState.recStatus === 'recording' ? 'is-recording' : (studioAudioState.recStatus === 'paused' ? 'is-paused' : '')}`;
        setText('studio-rec-timer', formatDurationHms(getActiveRecordingElapsedSec()));
        setText('studio-rec-bytes', `(${formatBytesCompact(studioAudioState.recBytes)})`);
    }

    const sentBadge = document.getElementById('studio-browser-sent-badge');
    if (sentBadge) {
        sentBadge.style.display = studioAudioState.broadcastActive ? 'inline-block' : 'none';
        sentBadge.textContent = `Sent: ${formatBytesCompact(studioAudioState.broadcastBytesSent)}`;
    }
}

function syncStudioMonitorAndRecUi() {
    if (currentTask !== 'audio') return;
    const inCapture = studioAudioState.broadcastActive || studioAudioState.inputPreviewActive;
    const isLiveBrowser = studioAudioState.broadcastActive;
    const isConnecting = studioAudioState.broadcastConnecting;
    const isPreviewing = studioAudioState.inputPreviewActive;

    const browserPill = document.getElementById('studio-browser-pill');
    if (browserPill) {
        browserPill.className = `status-chip ${isLiveBrowser ? 'red' : (isPreviewing ? 'amber' : 'mint')}`;
        browserPill.textContent = studioAudioState.broadcastStatusText;
    }

    const probePill = document.getElementById('studio-relay-probe-pill');
    if (probePill) {
        const probeCls = studioAudioState.relayProbeStatus === 'ready'
            ? 'mint'
            : (studioAudioState.relayProbeStatus === 'error' ? 'red' : (studioAudioState.relayProbeStatus === 'probing' ? 'amber' : ''));
        probePill.className = `status-chip ${probeCls}`;
        probePill.style.display = studioAudioState.relayProbeMessage ? 'inline-flex' : 'none';
        probePill.textContent = studioAudioState.relayProbeMessage || '';
    }

    const browserErr = document.getElementById('studio-browser-error');
    if (browserErr) {
        browserErr.textContent = studioAudioState.broadcastError || '';
        browserErr.style.display = studioAudioState.broadcastError ? 'block' : 'none';
    }

    const activeInputBadge = document.getElementById('studio-active-input-badge');
    if (activeInputBadge) {
        const lbl = studioAudioState.activeInputLabel || '';
        const isSysMic = /microphone array|internal mic/i.test(lbl);
        activeInputBadge.style.color = lbl ? (isSysMic ? '#b45309' : '#0f766e') : '#64748b';
        activeInputBadge.innerHTML = `<i class="fa-solid ${lbl ? 'fa-circle-check' : 'fa-circle-dot'}"></i> <span>${lbl ? `Isolated Capture Active: ${escapeHtml(lbl)}${isSysMic ? ' (Built-in System Mic — switch if using Mixer!)' : ''}` : 'No hardware capture active yet (isolated mode)'}</span>`;
    }

    const isDbLive = Boolean(consoleState.liveAudio?.audioUrl && consoleState.liveAudio?.isLive === true);

    const goLiveBtn = document.getElementById('studio-browser-golive-btn');
    if (goLiveBtn) {
        goLiveBtn.disabled = isConnecting || isLiveBrowser;
        goLiveBtn.innerHTML = `<i class="fa-solid fa-tower-broadcast"></i> ${isConnecting ? 'Connecting Studio & Relay...' : (isLiveBrowser ? 'Broadcasting Live' : 'Go Live Broadcast')}`;
    }

    const testBtn = document.getElementById('studio-browser-test-btn');
    if (testBtn) {
        testBtn.disabled = isLiveBrowser;
        testBtn.innerHTML = `<i class="fa-solid fa-ear-listen"></i> ${isPreviewing && !isLiveBrowser ? 'Re-Test Input & EQ' : 'Test Input & Equalizer (Offline)'}`;
    }

    const stopInputBtn = document.getElementById('studio-browser-stop-btn');
    if (stopInputBtn) {
        stopInputBtn.disabled = !(isLiveBrowser || isPreviewing || isDbLive);
        stopInputBtn.innerHTML = `<i class="fa-solid fa-power-off"></i> ${isLiveBrowser ? 'End Live Broadcast' : (isPreviewing ? 'Stop Input Test' : (isDbLive ? 'End Live Broadcast (All Devices)' : 'End Live Broadcast'))}`;
    }

    const monitorBtn = document.getElementById('studio-toggle-monitor-btn');
    const muteBtn = document.getElementById('studio-mute-monitor-btn');
    const monitorPill = document.getElementById('studio-monitor-pill');
    const masterScopePill = document.getElementById('studio-master-scope-pill');
    const errEl = document.getElementById('studio-dsp-error');
    const fftCap = document.getElementById('studio-fft-caption');
    const recStartBtn = document.getElementById('studio-rec-start-btn');
    const recPauseBtn = document.getElementById('studio-rec-pause-btn');
    const recStopBtn = document.getElementById('studio-rec-stop-btn');
    const recListEl = document.getElementById('studio-recordings-list');

    if (masterScopePill) {
        masterScopePill.className = `studio-master-pill ${inCapture ? 'live-dsp' : ''}`;
        masterScopePill.textContent = inCapture ? 'LIVE ON ALL LISTENERS' : 'LOCAL MONITOR ONLY';
    }
    if (monitorBtn) {
        monitorBtn.disabled = studioAudioState.monitorLoading;
        monitorBtn.className = studioAudioState.monitorActive ? 'btn-pill-danger' : 'btn-pill-teal';
        monitorBtn.innerHTML = `<i class="fa-solid ${studioAudioState.monitorActive ? 'fa-stop' : 'fa-play'}"></i> ${studioAudioState.monitorLoading ? 'Connecting...' : (studioAudioState.monitorActive ? 'Stop Monitor' : 'Start Monitor')}`;
    }
    if (muteBtn) {
        muteBtn.innerHTML = `<i class="fa-solid ${studioAudioState.muted ? 'fa-volume-xmark' : 'fa-volume-high'}"></i> ${studioAudioState.muted ? 'Unmute' : 'Mute'}`;
    }
    if (monitorPill) {
        monitorPill.className = `status-chip ${studioAudioState.monitorActive || inCapture ? 'mint' : ''}`;
        monitorPill.textContent = inCapture ? studioAudioState.broadcastStatusText : studioAudioState.monitorStatusText;
    }
    if (errEl) {
        errEl.textContent = studioAudioState.monitorError || '';
        errEl.style.display = studioAudioState.monitorError ? 'block' : 'none';
    }
    if (fftCap) {
        fftCap.textContent = (inCapture || studioAudioState.monitorActive)
            ? 'Live Master Spectrum (Post-EQ, Limiter & Broadcast Volume)'
            : 'Select Input above, click "Test Input", or click "Start Monitor" to view live audio spectrum';
    }

    const isRec = studioAudioState.recStatus === 'recording';
    const isPaused = studioAudioState.recStatus === 'paused';
    if (recStartBtn) recStartBtn.disabled = isRec || isPaused;
    if (recPauseBtn) {
        recPauseBtn.disabled = !(isRec || isPaused);
        recPauseBtn.innerHTML = `<i class="fa-solid ${isPaused ? 'fa-play' : 'fa-pause'}"></i> ${isPaused ? 'Resume' : 'Pause'}`;
    }
    if (recStopBtn) recStopBtn.disabled = !(isRec || isPaused);
    if (recListEl) {
        recListEl.innerHTML = buildRecordingsListHtml();
        recListEl.querySelectorAll('[data-del-rec]').forEach((btn) => {
            btn.addEventListener('click', () => deleteStudioRecording(btn.dataset.delRec, syncStudioMonitorAndRecUi));
        });
    }
    updateAudioStudioTelemetryUi();
}

function startSharedSpectrumLoop(expectedTask) {
    if (studioFftRafId) {
        cancelAnimationFrame(studioFftRafId);
        studioFftRafId = null;
    }
    let vuTimeDomainBuf = null;
    const drawSpectrum = () => {
        if (currentTask !== expectedTask) {
            studioFftRafId = null;
            return;
        }
        const analyser = studioAudioState.analyserNode;
        const signalLive =
            studioAudioState.broadcastActive ||
            studioAudioState.inputPreviewActive ||
            studioAudioState.monitorActive ||
            studioAudioState.videoAudioActive;

        const vuBar = document.getElementById('video-audio-vu-bar');
        const vuDb = document.getElementById('video-audio-vu-db');
        if (vuBar) {
            if (signalLive && analyser && !studioAudioState.corsFallbackActive) {
                if (!vuTimeDomainBuf || vuTimeDomainBuf.length !== analyser.fftSize) {
                    vuTimeDomainBuf = new Uint8Array(analyser.fftSize);
                }
                analyser.getByteTimeDomainData(vuTimeDomainBuf);
                let sumSq = 0;
                for (let i = 0; i < vuTimeDomainBuf.length; i++) {
                    const norm = (vuTimeDomainBuf[i] - 128) / 128;
                    sumSq += norm * norm;
                }
                const rms = Math.sqrt(sumSq / vuTimeDomainBuf.length);
                const pct = Math.min(100, Math.round(rms * 240));
                vuBar.style.width = `${pct}%`;
                if (vuDb) {
                    if (studioAudioState.masterMuted) {
                        vuDb.textContent = 'MUTED';
                    } else if (rms < 0.002) {
                        vuDb.textContent = 'SILENT';
                    } else {
                        const db = Math.max(-60, Math.round(20 * Math.log10(rms)));
                        vuDb.textContent = `${db} dB`;
                    }
                }
            } else {
                vuBar.style.width = '0%';
                if (vuDb) vuDb.textContent = 'IDLE';
            }
        }

        const canvasEl = document.getElementById('studio-fft-canvas');
        if (canvasEl) {
            const width = canvasEl.clientWidth || 600;
            if (canvasEl.width !== width) canvasEl.width = width;
            const ctx = canvasEl.getContext('2d');
            const h = canvasEl.height;
            ctx.clearRect(0, 0, width, h);

            if (signalLive && analyser && !studioAudioState.corsFallbackActive) {
                const bins = new Uint8Array(analyser.frequencyBinCount);
                analyser.getByteFrequencyData(bins);
                const barCount = Math.min(64, bins.length);
                const gap = 3;
                const barW = Math.max(3, (width - gap * barCount) / barCount);

                for (let i = 0; i < barCount; i++) {
                    const ratio = bins[i] / 255;
                    const barH = Math.max(4, ratio * (h - 10));
                    const x = i * (barW + gap);
                    const y = h - barH;
                    ctx.fillStyle = ratio > 0.78 ? '#f59e0b' : (ratio > 0.45 ? '#2ee5c2' : '#1c736a');
                    ctx.beginPath();
                    if (ctx.roundRect) ctx.roundRect(x, y, barW, barH, 2);
                    else ctx.rect(x, y, barW, barH);
                    ctx.fill();
                }
            } else {
                const barCount = 48;
                const gap = 4;
                const barW = Math.max(3, (width - gap * barCount) / barCount);
                ctx.fillStyle = '#d1fae5';
                for (let i = 0; i < barCount; i++) {
                    ctx.fillRect(i * (barW + gap), h - 6, barW, 4);
                }
            }
        }
        studioFftRafId = requestAnimationFrame(drawSpectrum);
    };
    studioFftRafId = requestAnimationFrame(drawSpectrum);
}

function startAudioStudioUiLoops() {
    stopAudioStudioUiLoops();

    const runPoll = async () => {
        if (currentTask !== 'audio') return;
        const { streamUrl } = getCurrentStudioAudioContext();
        await pollStudioRelayStatus(streamUrl);
        updateAudioStudioTelemetryUi();
    };
    runPoll();
    studioTelemetryPollTimer = setInterval(runPoll, 2500);
    studioTickTimer = setInterval(updateAudioStudioTelemetryUi, 1000);
    startSharedSpectrumLoop('audio');
}

async function saveCloudRelayUrlSetting(rawRelayUrl) {
    const normalized = normalizeRelayBaseUrl(rawRelayUrl);
    if (!normalized) return '';
    studioAudioState.relayBaseUrl = normalized;
    studioVideoState.relayBaseUrl = normalized;
    const adminName = `${currentAdmin.firstName} ${currentAdmin.lastName}`.trim();
    const payload = {
        relayBaseUrl: normalized,
        updatedBy: adminName,
        updatedAt: new Date().toISOString()
    };
    await supabase.from('app_settings').upsert({
        key: 'cloud_relay_config',
        value: payload,
        last_updated: new Date().toISOString(),
        updated_by: adminName
    });
    consoleState.cloudRelayConfig = payload;
    return normalized;
}

async function publishLiveAudioRecord({ url, wsUrl, title, speaker, bannerUrl }) {
    const adminName = `${currentAdmin.firstName} ${currentAdmin.lastName}`.trim();
    const startedAt = consoleState.liveAudio?.isLive && consoleState.liveAudio?.startedAt
        ? consoleState.liveAudio.startedAt
        : Date.now();
    const payload = {
        audioUrl: url,
        wsUrl,
        title,
        speaker,
        bannerUrl,
        announcement: speaker,
        isLive: true,
        startedAt,
        lastUpdated: new Date().toISOString(),
        updatedBy: adminName
    };

    const [res1, res2, res3] = await Promise.all([
        supabase.from('app_settings').upsert({
            key: 'live_audio',
            value: payload,
            last_updated: new Date().toISOString(),
            updated_by: adminName
        }),
        supabase.from('app_settings').upsert({
            key: 'radio_broadcast',
            value: {
                activeTrackId: 'live',
                startedAt,
                title,
                speaker,
                bannerUrl,
                audioUrl: url,
                wsUrl,
                duration: 999999
            },
            last_updated: new Date().toISOString()
        }),
        supabase.from('app_settings').upsert({
            key: 'studio_staging',
            value: {
                ...(consoleState.studioStaging || {}),
                ready: false,
                audioUrl: url,
                wsUrl,
                title,
                speaker,
                bannerUrl,
                publishedAt: new Date().toISOString()
            },
            last_updated: new Date().toISOString()
        })
    ]);
    if (res1.error) throw res1.error;
    if (res2.error) throw res2.error;
    if (res3.error) throw res3.error;

    consoleState.liveAudio = payload;
    if (consoleState.studioStaging) consoleState.studioStaging.ready = false;
    if (radioBroadcastChannel && isRadioChannelReady) {
        await radioBroadcastChannel.send({
            type: 'broadcast',
            event: 'REFRESH_LIVE_AUDIO',
            payload: { timestamp: Date.now() }
        });
    }
    updateTopbarStatus();
    return payload;
}

function bindBroadcastDspControls() {
    document.getElementById('studio-master-vol-slider')?.addEventListener('input', (ev) => {
        studioAudioState.masterVolume = Math.max(0, Math.min(1.5, Number(ev.target.value) / 100));
        if (studioAudioState.masterVolume > 0 && studioAudioState.masterMuted) {
            studioAudioState.masterMuted = false;
        }
        applySoundSettingsToGraph();
        const el = document.getElementById('studio-master-vol-readout');
        if (el) el.textContent = studioAudioState.masterMuted ? 'MUTED' : `${Math.round(studioAudioState.masterVolume * 100)}%`;
        const muteBtn = document.getElementById('studio-master-mute-btn');
        if (muteBtn) {
            muteBtn.className = studioAudioState.masterMuted ? 'btn-pill-danger' : 'btn-pill-outline';
            muteBtn.innerHTML = `<i class="fa-solid ${studioAudioState.masterMuted ? 'fa-microphone-slash' : 'fa-microphone'}"></i> ${studioAudioState.masterMuted ? 'Unmute Listeners' : 'Mute Broadcast'}`;
        }
    });

    document.getElementById('studio-master-mute-btn')?.addEventListener('click', () => {
        studioAudioState.masterMuted = !studioAudioState.masterMuted;
        applySoundSettingsToGraph();
        const el = document.getElementById('studio-master-vol-readout');
        if (el) el.textContent = studioAudioState.masterMuted ? 'MUTED' : `${Math.round(studioAudioState.masterVolume * 100)}%`;
        const muteBtn = document.getElementById('studio-master-mute-btn');
        if (muteBtn) {
            muteBtn.className = studioAudioState.masterMuted ? 'btn-pill-danger' : 'btn-pill-outline';
            muteBtn.innerHTML = `<i class="fa-solid ${studioAudioState.masterMuted ? 'fa-microphone-slash' : 'fa-microphone'}"></i> ${studioAudioState.masterMuted ? 'Unmute Listeners' : 'Mute Broadcast'}`;
        }
    });

    document.getElementById('studio-headphone-toggle')?.addEventListener('change', (ev) => {
        studioAudioState.headphoneMonitorEnabled = Boolean(ev.target.checked);
        applySoundSettingsToGraph();
    });

    document.getElementById('studio-vol-slider')?.addEventListener('input', (ev) => {
        studioAudioState.volume = Math.max(0, Math.min(1, Number(ev.target.value) / 100));
        if (studioAudioState.volume > 0 && studioAudioState.muted) {
            studioAudioState.muted = false;
        }
        applySoundSettingsToGraph();
        const el = document.getElementById('studio-vol-readout');
        if (el) el.textContent = `${Math.round(studioAudioState.volume * 100)}%`;
        const muteBtn = document.getElementById('studio-mute-monitor-btn');
        if (muteBtn) {
            muteBtn.innerHTML = `<i class="fa-solid ${studioAudioState.muted ? 'fa-volume-xmark' : 'fa-volume-high'}"></i> ${studioAudioState.muted ? 'Unmute' : 'Mute'}`;
        }
    });

    const syncEqSlidersDom = () => {
        const eqOn = studioAudioState.eqEnabled !== false;
        const enableBtn = document.getElementById('studio-eq-enable-btn');
        if (enableBtn) {
            enableBtn.className = eqOn ? 'btn-pill-teal' : 'btn-pill-outline';
            enableBtn.innerHTML = `<i class="fa-solid fa-power-off"></i> ${eqOn ? 'EQ ACTIVE (A/B)' : 'EQ BYPASSED'}`;
        }
        EQ_BANDS.forEach((_, idx) => {
            const slider = document.querySelector(`.studio-eq-slider[data-eq-idx="${idx}"]`);
            const readout = document.getElementById(`studio-eq-val-${idx}`);
            const g = studioAudioState.eqGains[idx] || 0;
            if (slider) slider.value = String(g);
            if (readout) readout.textContent = `${g > 0 ? '+' : ''}${g.toFixed(1)}`;
        });
        document.querySelectorAll('[data-eq-preset]').forEach((chip) => {
            chip.classList.toggle('active', eqOn && chip.dataset.eqPreset === studioAudioState.activePreset);
        });
        drawProEqCurveCanvas();
    };

    document.getElementById('studio-eq-enable-btn')?.addEventListener('click', () => {
        setEqEnabled(!(studioAudioState.eqEnabled !== false));
        syncEqSlidersDom();
    });

    document.querySelectorAll('.studio-eq-slider').forEach((slider) => {
        slider.addEventListener('input', (ev) => {
            const idx = Number(ev.target.dataset.eqIdx);
            setEqBandGain(idx, Number(ev.target.value));
            syncEqSlidersDom();
        });
        slider.addEventListener('dblclick', (ev) => {
            const idx = Number(ev.target.dataset.eqIdx);
            setEqBandGain(idx, 0);
            syncEqSlidersDom();
        });
    });

    document.querySelectorAll('[data-eq-preset]').forEach((chip) => {
        chip.addEventListener('click', () => {
            applyEqPreset(chip.dataset.eqPreset);
            syncEqSlidersDom();
        });
    });

    document.getElementById('studio-eq-reset-btn')?.addEventListener('click', () => {
        applyEqPreset('flat');
        syncEqSlidersDom();
    });

    document.getElementById('studio-preamp-slider')?.addEventListener('input', (ev) => {
        studioAudioState.preampGain = Math.max(0.5, Math.min(2.0, Number(ev.target.value) / 100));
        applySoundSettingsToGraph();
        const db = ((studioAudioState.preampGain - 1) * 12).toFixed(1);
        const out = document.getElementById('studio-preamp-readout');
        if (out) out.textContent = `${studioAudioState.preampGain.toFixed(2)}x (${Number(db) > 0 ? '+' : ''}${db} dB)`;
    });

    document.getElementById('studio-pan-slider')?.addEventListener('input', (ev) => {
        studioAudioState.pan = Math.max(-1, Math.min(1, Number(ev.target.value) / 100));
        applySoundSettingsToGraph();
        const out = document.getElementById('studio-pan-readout');
        if (out) {
            out.textContent = studioAudioState.pan === 0
                ? 'Center'
                : (studioAudioState.pan < 0 ? `L ${Math.round(Math.abs(studioAudioState.pan) * 100)}%` : `R ${Math.round(studioAudioState.pan * 100)}%`);
        }
    });

    document.getElementById('studio-comp-toggle')?.addEventListener('change', (ev) => {
        studioAudioState.compressorEnabled = Boolean(ev.target.checked);
        applySoundSettingsToGraph();
    });

    document.getElementById('studio-lowcut-toggle')?.addEventListener('change', (ev) => {
        studioAudioState.lowCutEnabled = Boolean(ev.target.checked);
        applySoundSettingsToGraph();
        drawProEqCurveCanvas();
    });

    document.getElementById('studio-lowcut-freq')?.addEventListener('change', (ev) => {
        studioAudioState.lowCutFreq = Number(ev.target.value) || 85;
        studioAudioState.lowCutEnabled = true;
        const chk = document.getElementById('studio-lowcut-toggle');
        if (chk) chk.checked = true;
        applySoundSettingsToGraph();
        drawProEqCurveCanvas();
    });

    syncEqSlidersDom();
}

function bindAudioStudioConsole(getBannerUrl) {
    bindBroadcastDspControls();

    // Save & Wake Cloud Relay URL
    document.getElementById('studio-save-relay-btn')?.addEventListener('click', async () => {
        const inputEl = document.getElementById('studio-relay-url');
        const raw = inputEl?.value?.trim() || '';
        const normalized = normalizeRelayBaseUrl(raw);
        if (!normalized) {
            studioAudioState.relayProbeStatus = 'error';
            studioAudioState.relayProbeMessage = 'Enter a valid URL starting with https://';
            syncStudioMonitorAndRecUi();
            return;
        }
        inputEl.value = normalized;
        await saveCloudRelayUrlSetting(normalized);
        studioAudioState.relayProbeStatus = 'probing';
        studioAudioState.relayProbeMessage = 'Waking & verifying cloud relay...';
        syncStudioMonitorAndRecUi();
        await probeRelayHealth(normalized);
        syncStudioMonitorAndRecUi();
    });

    // Audio Input Device Discovery
    const populateInputsSelect = (inputs) => {
        const sel = document.getElementById('studio-audio-input-select');
        if (!sel) return;
        if (!inputs.length) {
            sel.innerHTML = '<option value="default">No Audio Input Found</option>';
            return;
        }
        sel.innerHTML = inputs.map((d) => `<option value="${escapeHtml(d.deviceId)}" ${d.deviceId === studioAudioState.selectedDeviceId ? 'selected' : ''}>${escapeHtml(d.label)}</option>`).join('');
    };

    document.getElementById('studio-detect-inputs-btn')?.addEventListener('click', async () => {
        try {
            const inputs = await refreshAudioInputDevices(true);
            populateInputsSelect(inputs);
            studioAudioState.broadcastError = '';
        } catch (err) {
            studioAudioState.broadcastError = err?.message || 'Microphone permission denied.';
        }
        syncStudioMonitorAndRecUi();
    });

    document.getElementById('studio-audio-input-select')?.addEventListener('change', async (ev) => {
        studioAudioState.selectedDeviceId = ev.target.value;
        // If already previewing or broadcasting, immediately swap hardware capture cleanly so prior mic closes!
        if (studioAudioState.inputPreviewActive || studioAudioState.broadcastActive) {
            await startInputPreviewTest(
                studioAudioState.selectedDeviceId,
                document.getElementById('studio-audio-profile')?.value || studioAudioState.audioProfile,
                () => {
                    populateInputsSelect(studioAudioState.audioInputs);
                    syncStudioMonitorAndRecUi();
                }
            );
        } else {
            syncStudioMonitorAndRecUi();
        }
    });
    document.getElementById('studio-audio-profile')?.addEventListener('change', async (ev) => {
        studioAudioState.audioProfile = ev.target.value;
        if (studioAudioState.inputPreviewActive || studioAudioState.broadcastActive) {
            await startInputPreviewTest(
                document.getElementById('studio-audio-input-select')?.value || studioAudioState.selectedDeviceId,
                studioAudioState.audioProfile,
                () => {
                    populateInputsSelect(studioAudioState.audioInputs);
                    syncStudioMonitorAndRecUi();
                }
            );
        }
    });
    document.getElementById('studio-audio-bitrate')?.addEventListener('change', (ev) => {
        studioAudioState.broadcastBitrateKbps = Number(ev.target.value) || 48;
    });

    // Offline Input Test
    document.getElementById('studio-browser-test-btn')?.addEventListener('click', async () => {
        const devId = document.getElementById('studio-audio-input-select')?.value || studioAudioState.selectedDeviceId;
        const prof = document.getElementById('studio-audio-profile')?.value || studioAudioState.audioProfile;
        await startInputPreviewTest(devId, prof, () => {
            populateInputsSelect(studioAudioState.audioInputs);
            syncStudioMonitorAndRecUi();
        });
    });

    // Go Live Direct from Browser Studio
    document.getElementById('studio-browser-golive-btn')?.addEventListener('click', async () => {
        const relayInput = document.getElementById('studio-relay-url')?.value?.trim() || studioAudioState.relayBaseUrl;
        const normalizedRelay = normalizeRelayBaseUrl(relayInput);
        if (!normalizedRelay) {
            studioAudioState.broadcastError = 'Please paste your Render Cloud Relay URL above first and click Save & Check Relay.';
            syncStudioMonitorAndRecUi();
            return;
        }
        await saveCloudRelayUrlSetting(normalizedRelay);

        const devId = document.getElementById('studio-audio-input-select')?.value || studioAudioState.selectedDeviceId;
        const prof = document.getElementById('studio-audio-profile')?.value || studioAudioState.audioProfile;
        const bitrate = Number(document.getElementById('studio-audio-bitrate')?.value || studioAudioState.broadcastBitrateKbps) || 48;

        const urls = await startBrowserBroadcast({
            relayBaseUrl: normalizedRelay,
            deviceId: devId,
            audioProfile: prof,
            bitrateKbps: bitrate,
            adminAuth: currentAdmin,
            onTelemetry: () => updateAudioStudioTelemetryUi(),
            onUiSync: () => {
                populateInputsSelect(studioAudioState.audioInputs);
                syncStudioMonitorAndRecUi();
            }
        });
        if (!urls) return;

        // Publish automatically to Supabase so all Mobile App & Website listeners receive the stream
        const title = document.getElementById('canvas-audio-title')?.value?.trim() || 'Sunday Worship Service';
        const speaker = document.getElementById('canvas-audio-announcement')?.value?.trim() || 'Pastor W.F. Kumuyi';
        const bannerUrl = getBannerUrl ? getBannerUrl() : '';

        try {
            await publishLiveAudioRecord({
                url: urls.streamUrl,
                wsUrl: urls.wsUrl,
                title,
                speaker,
                bannerUrl
            });
            alert(`LIVE FROM BROWSER STUDIO!\n"${title}" is now broadcasting to all app & web listeners.\nYour Master Broadcast Volume & Equalizer controls apply directly to all listeners.`);
            renderAudioWorkspace(document.getElementById('admin-workspace-canvas'));
        } catch (pubErr) {
            alert('Stream is connected to relay, but publishing metadata failed: ' + pubErr.message);
        }
    });

    // End Live Broadcast / Input Test
    document.getElementById('studio-browser-stop-btn')?.addEventListener('click', async () => {
        const wasLiveBrowser = studioAudioState.broadcastActive;
        const wasPreview = studioAudioState.inputPreviewActive;
        const wasDbLive = Boolean(consoleState.liveAudio?.audioUrl && consoleState.liveAudio?.isLive === true);

        if (wasLiveBrowser) {
            if (!confirm('End Live Broadcast for all listener devices?')) return;
            stopBrowserBroadcast(syncStudioMonitorAndRecUi, { keepInputTest: false });
            await setAudioStreamOffline({ skipConfirm: true });
            return;
        }
        if (wasPreview) {
            stopBrowserBroadcast(syncStudioMonitorAndRecUi, { keepInputTest: false });
            return;
        }
        if (wasDbLive) {
            await setAudioStreamOffline();
        }
    });

    document.getElementById('studio-toggle-monitor-btn')?.addEventListener('click', async () => {
        if (studioAudioState.monitorActive) {
            stopStudioMonitor(syncStudioMonitorAndRecUi);
        } else {
            const { streamUrl } = getCurrentStudioAudioContext();
            await startStudioMonitor(streamUrl, syncStudioMonitorAndRecUi);
        }
    });

    document.getElementById('studio-mute-monitor-btn')?.addEventListener('click', () => {
        studioAudioState.muted = !studioAudioState.muted;
        applySoundSettingsToGraph();
        syncStudioMonitorAndRecUi();
    });

    document.getElementById('studio-rec-profile')?.addEventListener('change', (ev) => {
        const key = ev.target.value;
        if (key in RECORDING_PROFILES) {
            studioAudioState.recProfile = key;
            const estEl = document.getElementById('studio-rec-est-badge');
            if (estEl) estEl.textContent = `~${RECORDING_PROFILES[key].estMbPerHr.toFixed(1)} MB / 1 hr`;
        }
    });

    document.getElementById('studio-rec-start-btn')?.addEventListener('click', async () => {
        const { streamUrl } = getCurrentStudioAudioContext();
        const title = document.getElementById('canvas-audio-title')?.value?.trim() || 'DCLM Broadcast';
        await startStudioRecording(streamUrl, title, syncStudioMonitorAndRecUi);
    });

    document.getElementById('studio-rec-pause-btn')?.addEventListener('click', () => {
        togglePauseStudioRecording(syncStudioMonitorAndRecUi);
    });

    document.getElementById('studio-rec-stop-btn')?.addEventListener('click', () => {
        stopStudioRecording(syncStudioMonitorAndRecUi);
    });

    document.querySelectorAll('[data-del-rec]').forEach((btn) => {
        btn.addEventListener('click', () => deleteStudioRecording(btn.dataset.delRec, syncStudioMonitorAndRecUi));
    });

    refreshAudioInputDevices(false).then(async (inputs) => {
        const hasRealNamed = inputs.some((d) => Boolean(d.deviceId) && !d.label.includes('Tap "Detect Inputs"'));
        if (!hasRealNamed && navigator.mediaDevices?.getUserMedia) {
            const permitted = await refreshAudioInputDevices(true).catch(() => inputs);
            populateInputsSelect(permitted);
        } else {
            populateInputsSelect(inputs);
        }
    }).catch(() => {});
}

function renderAudioWorkspace(canvas, options = {}) {
    // Release offline Video Studio mic/camera so Video Studio's laptop mic never mixes into Audio Studio
    if (!studioVideoState.broadcastActive && (studioVideoState.previewActive || studioAudioState.videoSourceNode)) {
        pauseVideoPreview(null);
    }
    const isLive = Boolean(consoleState.liveAudio?.audioUrl && consoleState.liveAudio?.isLive === true);
    if (!studioAudioState.relayBaseUrl && consoleState.cloudRelayConfig?.relayBaseUrl) {
        studioAudioState.relayBaseUrl = consoleState.cloudRelayConfig.relayBaseUrl;
    }

    const effectiveRelay = normalizeRelayBaseUrl(
        studioAudioState.relayBaseUrl || consoleState.cloudRelayConfig?.relayBaseUrl || ''
    );
    const defaultRelayStream = effectiveRelay ? deriveLiveUrlsFromRelay(effectiveRelay).streamUrl : '';
    const rawUrl = isLive
        ? (consoleState.liveAudio?.audioUrl || defaultRelayStream)
        : (defaultRelayStream || consoleState.liveAudio?.audioUrl || '');
    const rawTitle = isLive
        ? (consoleState.liveAudio?.title || 'DCLM OSUN II LIVE SANCTUARY BROADCAST')
        : (consoleState.liveAudio?.title || consoleState.liveAudio?.lastTitle || 'Sunday Worship Service');
    const fallbackOfflineSpeaker = consoleState.liveAudio?.speaker || consoleState.liveAudio?.lastSpeaker ||
        (consoleState.liveAudio?.announcement && !/offline/i.test(consoleState.liveAudio.announcement) ? consoleState.liveAudio.announcement : '');
    const rawAnnounce = isLive
        ? (consoleState.liveAudio?.speaker || consoleState.liveAudio?.announcement || 'Pastor W.F. Kumuyi')
        : (fallbackOfflineSpeaker || 'Pastor W.F. Kumuyi');
    const rawBanner = isLive
        ? (consoleState.liveAudio?.bannerUrl || '')
        : (consoleState.liveAudio?.bannerUrl || consoleState.liveAudio?.lastBannerUrl || '');

    let selectedBannerUrl = (rawBanner || '').trim();
    const isDataBanner = selectedBannerUrl.startsWith('data:');

    const currentAnnounce = escapeHtml(rawAnnounce);
    const currentTitle = escapeHtml(rawTitle);
    const previewBannerSrc = escapeHtml(selectedBannerUrl || '/dclm logo.png');
    const urlInputBanner = isDataBanner ? '' : escapeHtml(selectedBannerUrl);
    const presetTitles = [
        'Sunday Worship Service',
        'Monday Bible Study',
        'Thursday Revival & Evangelism Service',
        'GCK Special Crusade',
        'Workers & Leaders Training'
    ];

    const initialHealth = evaluateStreamHealth({
        isLive,
        isStaged: false,
        streamUrl: rawUrl,
        liveAudio: consoleState.liveAudio,
        studioTelemetry: consoleState.studioTelemetry
    });

    canvas.innerHTML = `
        ${renderSubHeader(
            'Live Audio Broadcast Studio',
            'Configure your service title, speaker, live flyer, audio input, and studio DSP mixer directly from this browser.',
            `<span class="status-chip ${isLive ? 'red' : 'mint'}">${isLive ? 'LIVE STREAM ON AIR' : '24/7 PLAYLIST ACTIVE'}</span>`
        )}
        ${buildAudioHealthBannerHtml(initialHealth)}
        ${buildAudioTelemetryGridHtml(initialHealth)}
        ${buildBrowserStudioCardHtml({
            isLive,
            currentTitle,
            currentAnnounce,
            presetTitles,
            previewBannerSrc,
            selectedBannerUrl,
            isDataBanner,
            urlInputBanner
        })}
        ${buildAudioStudioMixerHtml()}
    `;

    bindBackToDashButtons(canvas);
    bindAudioStudioConsole(() => selectedBannerUrl);
    startAudioStudioUiLoops();

    const bannerPreviewEl = document.getElementById('canvas-audio-banner-preview');
    const bannerBadgeEl = document.getElementById('canvas-audio-banner-badge');
    const bannerUrlInputEl = document.getElementById('canvas-audio-banner-url');
    const bannerFileInputEl = document.getElementById('canvas-audio-banner-file');

    const syncBannerPreviewUi = (statusLabel) => {
        if (bannerPreviewEl) {
            bannerPreviewEl.src = selectedBannerUrl || '/dclm logo.png';
        }
        if (bannerBadgeEl) {
            bannerBadgeEl.dataset.baseStatus = statusLabel || (selectedBannerUrl ? 'Custom live flyer' : 'Default 24/7 DCLM Logo');
            bannerBadgeEl.textContent = bannerBadgeEl.dataset.baseStatus;
        }
    };

    if (bannerPreviewEl) {
        const applyPreviewShape = () => {
            const w = bannerPreviewEl.naturalWidth || 0;
            const h = bannerPreviewEl.naturalHeight || 0;
            if (!w || !h) return;
            const ratio = w / h;
            const isLandscape = ratio >= 1.18;
            bannerPreviewEl.classList.toggle('is-landscape', isLandscape);
            bannerPreviewEl.classList.toggle('is-square', !isLandscape);
            if (bannerBadgeEl) {
                const shapeTag = isLandscape ? `Landscape (${w}×${h})` : (ratio <= 0.85 ? `Portrait (${w}×${h})` : `Square (${w}×${h})`);
                const base = bannerBadgeEl.dataset.baseStatus || (selectedBannerUrl ? 'Custom flyer' : 'Default 24/7 DCLM Logo');
                bannerBadgeEl.textContent = `${base} — ${shapeTag}`;
            }
        };
        bannerPreviewEl.addEventListener('load', applyPreviewShape);
        if (bannerPreviewEl.complete && bannerPreviewEl.naturalWidth > 0) applyPreviewShape();
    }

    bannerFileInputEl?.addEventListener('change', async (ev) => {
        const file = ev.target.files?.[0];
        if (!file) return;
        syncBannerPreviewUi('Compressing flyer image...');
        try {
            selectedBannerUrl = await compressBannerImage(file);
            if (bannerUrlInputEl) {
                bannerUrlInputEl.value = '';
                bannerUrlInputEl.placeholder = 'Uploaded flyer ready (paste URL to replace or click Use Default Logo)';
            }
            syncBannerPreviewUi('Custom flyer uploaded');
        } catch (err) {
            alert('Could not process selected image: ' + err.message);
            syncBannerPreviewUi();
        }
    });

    bannerUrlInputEl?.addEventListener('input', (ev) => {
        const typed = ev.target.value.trim();
        selectedBannerUrl = typed;
        syncBannerPreviewUi(typed ? 'Custom flyer URL set' : 'Default 24/7 DCLM Logo');
    });

    document.getElementById('reset-audio-banner-btn')?.addEventListener('click', () => {
        selectedBannerUrl = '';
        if (bannerFileInputEl) bannerFileInputEl.value = '';
        if (bannerUrlInputEl) {
            bannerUrlInputEl.value = '';
            bannerUrlInputEl.placeholder = 'Optional: paste an image URL or upload a flyer above';
        }
        syncBannerPreviewUi('Default 24/7 DCLM Logo');
    });

    const titleInputEl = document.getElementById('canvas-audio-title');
    const focusTitleInput = () => {
        if (!titleInputEl) return;
        titleInputEl.focus();
        titleInputEl.select();
    };
    if (options.focusTitle) {
        setTimeout(focusTitleInput, 40);
    }

    document.getElementById('edit-audio-title-btn')?.addEventListener('click', focusTitleInput);
    canvas.querySelectorAll('.hq-preset-chip[data-preset-title]').forEach((chip) => {
        chip.addEventListener('click', () => {
            if (titleInputEl) {
                titleInputEl.value = chip.dataset.presetTitle || '';
                titleInputEl.focus();
            }
        });
    });

    document.getElementById('update-live-title-btn')?.addEventListener('click', async () => {
        const btn = document.getElementById('update-live-title-btn');
        const title = document.getElementById('canvas-audio-title')?.value?.trim() || '';
        const speaker = document.getElementById('canvas-audio-announcement')?.value?.trim() || 'Osun State HQ Pulpit';
        if (!title) {
            alert('Please enter a Program Title.');
            focusTitleInput();
            return;
        }

        const relayInputVal = normalizeRelayBaseUrl(
            document.getElementById('studio-relay-url')?.value?.trim() ||
            studioAudioState.relayBaseUrl ||
            consoleState.cloudRelayConfig?.relayBaseUrl ||
            ''
        );
        const derivedUrls = relayInputVal ? deriveLiveUrlsFromRelay(relayInputVal) : { streamUrl: '', wsUrl: '' };
        const url = consoleState.liveAudio?.audioUrl || derivedUrls.streamUrl;
        const wsUrl = consoleState.liveAudio?.wsUrl || derivedUrls.wsUrl || deriveWsUrlFromAudioUrl(url);
        if (!url) {
            alert('Cloud Relay URL is missing. Enter your Cloud Relay URL above first.');
            return;
        }

        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Updating Title & Banner...';
        try {
            await publishLiveAudioRecord({ url, wsUrl, title, speaker, bannerUrl: selectedBannerUrl });
            alert(`Live Title & Banner updated ("${title}") seamlessly across all listeners!`);
            renderAudioWorkspace(canvas);
        } catch (err) {
            alert('Update failed: ' + err.message);
        } finally {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-pen-to-square"></i> Update Title & Banner Only (Zero Drop)';
        }
    });
}

// ── 3. Offline Controls Workspace ──
function renderOfflineWorkspace(canvas) {
    canvas.innerHTML = `
        ${renderSubHeader('Offline & Standby Controls', 'Immediately put live video or audio broadcasts into standby mode across all listeners.')}
        <div class="hq-card" style="display:flex; flex-direction:column; gap:14px; max-width:560px;">
            <button type="button" id="offline-video-btn" class="btn-pill-danger" style="height:44px;">
                <i class="fa-solid fa-video-slash"></i> Turn Live Video Offline
            </button>
            <button type="button" id="offline-audio-btn" class="btn-pill-teal" style="height:44px;">
                <i class="fa-solid fa-microphone-slash"></i> Turn Live Audio Offline (Resume 24/7 Playlist)
            </button>
            <hr style="border:none; border-top:1px solid #e2e8f0; margin:4px 0;">
            <button type="button" id="offline-open-updates-btn" class="btn-pill-outline" style="height:42px;">
                <i class="fa-solid fa-mobile-screen-button"></i> Manage &amp; Push Android App Updates (OTA)
            </button>
        </div>
    `;

    bindBackToDashButtons(canvas);
    document.getElementById('offline-video-btn')?.addEventListener('click', setVideoStreamOffline);
    document.getElementById('offline-audio-btn')?.addEventListener('click', setAudioStreamOffline);
    document.getElementById('offline-open-updates-btn')?.addEventListener('click', () => switchAdminTask('updates'));
}

function renderAppUpdatesWorkspace(canvas) {
    const rel = consoleState.appRelease || {};
    const curName = rel.versionName || '2.5';
    const curCode = Number(rel.versionCode) || 7;
    const curUrl = rel.apkUrl || 'https://dclmosun2.vercel.app/downloads/DCLM-OSUN-II.apk?v=2.5';
    const curNotes = rel.releaseNotes || 'Standard YouTube-style Watch Live video player & in-app automatic APK updates.';
    const curMandatory = Boolean(rel.mandatory);
    const updatedInfo = rel.publishedAt
        ? `Last pushed: ${new Date(rel.publishedAt).toLocaleString()} by ${escapeHtml(rel.updatedBy || 'Admin')}`
        : 'Not pushed to Supabase yet';

    canvas.innerHTML = `
        ${renderSubHeader(
            'Mobile App Updates (OTA Release)',
            'Push an Android APK update notification directly to users running v2.5+ and manage the live APK release feed.',
            `<span class="status-chip mint">LIVE MANIFEST: v${escapeHtml(curName)} (Code ${curCode})</span>`
        )}
        <div class="hq-card" style="max-width:660px;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:14px; padding:12px 14px; border-radius:12px; background:#f0fdfa; border:1px solid #99f6e4;">
                <div>
                    <div style="font-weight:700; color:#0f766e; font-size:13.5px;">Over-the-Air Android App Release</div>
                    <div style="font-size:12px; color:#475569; margin-top:2px;">${updatedInfo}</div>
                </div>
                <a href="${escapeHtml(curUrl)}" target="_blank" rel="noopener noreferrer" class="btn-pill-outline" style="font-size:12px; text-decoration:none;">
                    <i class="fa-solid fa-download"></i> Test APK Link
                </a>
            </div>

            <form id="admin-app-release-form" style="display:flex; flex-direction:column; gap:14px;">
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
                    <div>
                        <label for="app-release-version-name" style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:6px;">Version Name (shown to users)</label>
                        <input type="text" id="app-release-version-name" class="hq-input" value="${escapeHtml(curName)}" placeholder="e.g. 2.5 or 2.6" required>
                    </div>
                    <div>
                        <label for="app-release-version-code" style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:6px;">Android Version Code (must increase)</label>
                        <input type="number" id="app-release-version-code" class="hq-input" value="${curCode}" min="1" step="1" required>
                    </div>
                </div>

                <div>
                    <label for="app-release-apk-url" style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:6px;">HTTPS APK Download URL</label>
                    <input type="url" id="app-release-apk-url" class="hq-input" value="${escapeHtml(curUrl)}" placeholder="https://dclmosun2.vercel.app/downloads/DCLM-OSUN-II.apk?v=2.5" required>
                </div>

                <div>
                    <label for="app-release-notes" style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:6px;">Release Notes (What's New)</label>
                    <textarea id="app-release-notes" class="hq-input" rows="3" placeholder="Summarize improvements for church members...">${escapeHtml(curNotes)}</textarea>
                </div>

                <label style="display:flex; align-items:center; gap:9px; font-size:13px; color:#334155; cursor:pointer;">
                    <input type="checkbox" id="app-release-mandatory" ${curMandatory ? 'checked' : ''} style="width:16px; height:16px;">
                    <span><strong>Mandatory Update</strong> (hide "Later" button until updated)</span>
                </label>

                <button type="submit" id="push-app-release-btn" class="btn-pill-teal" style="height:44px; font-weight:700;">
                    <i class="fa-solid fa-paper-plane"></i> Push App Update to Installed Apps
                </button>
            </form>
        </div>
    `;

    bindBackToDashButtons(canvas);

    document.getElementById('admin-app-release-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const versionName = document.getElementById('app-release-version-name')?.value?.trim() || '';
        const versionCode = parseInt(document.getElementById('app-release-version-code')?.value || '0', 10);
        const apkUrl = document.getElementById('app-release-apk-url')?.value?.trim() || '';
        const releaseNotes = document.getElementById('app-release-notes')?.value?.trim() || '';
        const mandatory = Boolean(document.getElementById('app-release-mandatory')?.checked);

        if (!versionName || !Number.isFinite(versionCode) || versionCode < 1) {
            alert('Enter a valid Version Name and numeric Android Version Code.');
            return;
        }
        if (!/^https:\/\/.+/i.test(apkUrl)) {
            alert('APK Download URL must start with https://');
            return;
        }

        const btn = document.getElementById('push-app-release-btn');
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Pushing Update...';
        }

        try {
            const adminName = `${currentAdmin.firstName} ${currentAdmin.lastName}`.trim() || 'Admin';
            const nowIso = new Date().toISOString();
            const payload = {
                versionCode,
                versionName,
                apkUrl,
                releaseNotes,
                mandatory,
                publishedAt: nowIso,
                updatedBy: adminName
            };
            const { error } = await supabase.from('app_settings').upsert({
                key: 'app_release',
                value: payload,
                last_updated: nowIso,
                updated_by: adminName
            });
            if (error) throw error;

            consoleState.appRelease = payload;
            alert(`Android App Update v${versionName} (Code ${versionCode}) pushed! Connected apps will now receive the update prompt.`);
            renderAppUpdatesWorkspace(canvas);
        } catch (err) {
            alert('Failed to push app update: ' + (err?.message || err));
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Push App Update to Installed Apps';
            }
        }
    });
}

async function setVideoStreamOffline(options = {}) {
    const skipConfirm = Boolean(options && options.skipConfirm === true);
    if (!skipConfirm && !confirm('Confirm turning the live video feed offline on the main website?')) return;
    if (studioVideoState.broadcastActive || studioVideoState.previewActive) {
        stopBrowserVideoBroadcast(null, { keepPreview: false });
    }
    try {
        const adminName = `${currentAdmin.firstName} ${currentAdmin.lastName}`.trim();
        const payload = {
            videoUrl: '',
            wsVideoUrl: '',
            hlsVideoUrl: '',
            mimeType: '',
            title: '',
            sourceMode: 'offline',
            isLive: false,
            announcement: 'No live stream currently ongoing. Check back later or join Radio to listen to soul-inspiring sermons and music.',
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
        updateTopbarStatus();
        if (!skipConfirm) {
            alert('Video feed set offline.');
        }
        if (currentTask === 'dashboard') renderDashboardWorkspace(document.getElementById('admin-workspace-canvas'));
        else if (currentTask === 'video') renderVideoWorkspace(document.getElementById('admin-workspace-canvas'));
    } catch (err) {
        alert('Offline toggle failed: ' + err.message);
    }
}

async function setAudioStreamOffline(options = {}) {
    const skipConfirm = Boolean(options && options.skipConfirm === true);
    if (!skipConfirm && !confirm('Confirm ending live audio? All connected listeners will resume the 24/7 radio playlist.')) return;
    if (studioAudioState.broadcastActive) {
        stopBrowserBroadcast(null, { keepInputTest: false });
    }
    try {
        const adminName = `${currentAdmin.firstName} ${currentAdmin.lastName}`.trim();
        const payload = {
            audioUrl: '',
            bannerUrl: '',
            isLive: false,
            lastTitle: consoleState.liveAudio?.title || consoleState.liveAudio?.lastTitle || '',
            lastSpeaker: consoleState.liveAudio?.speaker || consoleState.liveAudio?.lastSpeaker || '',
            lastBannerUrl: consoleState.liveAudio?.bannerUrl || consoleState.liveAudio?.lastBannerUrl || '',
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

        await supabase.from('app_settings').upsert({
            key: 'studio_staging',
            value: {
                ...(consoleState.studioStaging || {}),
                ready: false,
                stoppedAt: new Date().toISOString()
            },
            last_updated: new Date().toISOString()
        });
        await supabase.from('app_settings').delete().eq('key', 'radio_broadcast');

        if (radioBroadcastChannel && isRadioChannelReady) {
            await radioBroadcastChannel.send({
                type: 'broadcast',
                event: 'FORCE_END_LIVE_STREAM',
                payload: { timestamp: Date.now() }
            });
        }

        consoleState.liveAudio = payload;
        if (consoleState.studioStaging) consoleState.studioStaging.ready = false;
        updateTopbarStatus();
        alert('Live audio ended across all listener devices.');
        if (currentTask === 'audio' || currentTask === 'dashboard') switchAdminTask(currentTask);
    } catch (err) {
        alert('Offline toggle failed: ' + err.message);
    }
}

// ── 4. Chat Moderation Workspace ──
async function renderChatWorkspace(canvas) {
    const locked = Boolean(consoleState.liveChatConfig?.locked);
    canvas.innerHTML = `
        ${renderSubHeader(
            'Moderate Live Chat',
            'Delete individual comments, lock/unlock the live comment section, or purge the entire fellowship chat.',
            `<div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                <span class="status-chip chat-lock-status-pill ${locked ? 'red' : 'mint'}">${locked ? 'COMMENTS LOCKED' : 'COMMENTS OPEN'}</span>
                <button type="button" class="${locked ? 'btn-pill-teal' : 'btn-pill-outline'} chat-lock-toggle-btn">
                    <i class="fa-solid ${locked ? 'fa-unlock' : 'fa-lock'}"></i> ${locked ? 'Unlock Live Comments' : 'Lock Live Comments'}
                </button>
                <button type="button" id="purge-all-chat-btn" class="btn-pill-danger"><i class="fa-solid fa-trash-can"></i> Purge All Messages</button>
            </div>`
        )}
        <div class="hq-card">
            <div id="admin-chat-moderation-list" class="hq-list">Loading chat history...</div>
        </div>
    `;

    bindBackToDashButtons(canvas);
    canvas.querySelectorAll('.chat-lock-toggle-btn').forEach((btn) => {
        btn.addEventListener('click', () => toggleLiveChatLock(!Boolean(consoleState.liveChatConfig?.locked)));
    });
    document.getElementById('purge-all-chat-btn')?.addEventListener('click', clearAllChatMessages);
    await loadChatMessagesList('admin-chat-moderation-list', 80);
}

async function loadChatMessagesList(targetElId = 'admin-chat-moderation-list', limitRows = 80) {
    const listEl = document.getElementById(targetElId);
    if (!listEl) return;

    const { data, error } = await supabase
        .from('live_chat_messages')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limitRows);

    if (error) {
        listEl.innerHTML = `<span style="color:#dc2626;font-size:12px;">${escapeHtml(error.message)}</span>`;
        return;
    }

    if (targetElId === 'admin-chat-moderation-list') {
        consoleState.chatCount = data?.length || 0;
    }
    if (!data || data.length === 0) {
        listEl.innerHTML = '<span style="color:#94a3b8;font-size:12px;padding:14px 0;text-align:center;">Live chat database is empty.</span>';
        return;
    }

    listEl.innerHTML = data.map((m) => {
        const msgBody = m.message_text || m.text || m.message || '';
        return `
            <div class="hq-list-item">
                <div style="flex:1; min-width:0;">
                    <div style="font-size:12.5px; font-weight:700; color:#0f172a;">
                        ${escapeHtml(m.sender_name || m.username || 'Member')}
                        <span style="font-size:10.5px; font-weight:500; color:#64748b; margin-left:6px;">${escapeHtml(m.location || '')}</span>
                    </div>
                    <div style="font-size:12px; color:#475569; margin-top:3px; word-break:break-word;">${escapeHtml(msgBody)}</div>
                </div>
                <button type="button" class="hq-icon-btn chat-del-btn" data-id="${escapeHtml(m.id)}" style="background:#fef2f2; color:#dc2626;" title="Delete message">
                    <i class="fa-solid fa-trash-can"></i>
                </button>
            </div>
        `;
    }).join('');

    listEl.querySelectorAll('.chat-del-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            btn.disabled = true;
            await supabase.from('live_chat_messages').delete().eq('id', btn.dataset.id);
            await loadChatMessagesList(targetElId, limitRows);
        });
    });
}

async function clearAllChatMessages() {
    if (!confirm('Are you sure you want to permanently clear all live chat messages?')) return;
    try {
        const { error } = await supabase.from('live_chat_messages').delete().not('id', 'is', null);
        if (error) throw error;
        alert('All live chat messages purged!');
        if (document.getElementById('admin-chat-moderation-list')) await loadChatMessagesList('admin-chat-moderation-list', 80);
        if (document.getElementById('video-inline-chat-list')) await loadChatMessagesList('video-inline-chat-list', 20);
    } catch (err) {
        alert('Failed to clear chat: ' + err.message);
    }
}

// ── 5. Home Banners Workspace ──
function renderCarouselWorkspace(canvas) {
    canvas.innerHTML = `
        ${renderSubHeader('Home Banner Slides', 'Upload promotional slides and manage active homepage banners.')}
        <div class="hq-card">
            <form id="admin-carousel-form" class="hq-form">
                <div>
                    <label class="hq-label" for="banner-file-input">Select Slide Image File</label>
                    <input type="file" id="banner-file-input" class="hq-input" accept="image/*" required>
                </div>
                <button type="submit" class="btn-pill-teal" style="align-self:flex-start;">
                    <i class="fa-solid fa-cloud-arrow-up"></i> Upload &amp; Add Banner Slide
                </button>
            </form>
            <hr class="hq-divider">
            <div id="admin-banners-list" class="hq-list">Loading slides...</div>
        </div>
    `;

    bindBackToDashButtons(canvas);
    document.getElementById('admin-carousel-form')?.addEventListener('submit', handleAddCarouselBanner);
    renderAdminBannersList();
}

async function renderAdminBannersList() {
    const listEl = document.getElementById('admin-banners-list');
    if (!listEl) return;

    const { data, error } = await supabase.from('carousel_banners').select('*').order('created_at', { ascending: false });
    if (error) {
        listEl.innerHTML = `<span style="color:#dc2626;font-size:12px;">${escapeHtml(error.message)}</span>`;
        return;
    }

    consoleState.bannersCount = data?.length || 0;
    if (!data || data.length === 0) {
        listEl.innerHTML = '<span style="color:#94a3b8;font-size:12px;text-align:center;">No active banner slides.</span>';
        return;
    }

    listEl.innerHTML = data.map((b) => `
        <div class="hq-list-item">
            <img src="${escapeHtml(b.image_url)}" alt="Banner Slide" style="width:72px;height:44px;object-fit:cover;border-radius:8px;flex-shrink:0;">
            <div style="flex:1;min-width:0;">
                <div style="font-size:12.5px;font-weight:700;color:#0f172a;">Slide #${escapeHtml(b.id)}</div>
                <div style="font-size:11px;color:#64748b;">Added ${new Date(b.created_at).toLocaleDateString()}</div>
            </div>
            <button type="button" class="hq-icon-btn banner-del-btn" data-id="${escapeHtml(b.id)}" data-url="${escapeHtml(b.image_url)}" style="background:#fef2f2;color:#dc2626;" title="Delete Slide">
                <i class="fa-solid fa-trash-can"></i>
            </button>
        </div>
    `).join('');

    listEl.querySelectorAll('.banner-del-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            if (!confirm('Delete this banner slide?')) return;
            const marker = `/storage/v1/object/public/${MEDIA_BUCKET_NAME}/`;
            const idx = String(btn.dataset.url || '').indexOf(marker);
            await supabase.from('carousel_banners').delete().eq('id', btn.dataset.id);
            if (idx !== -1) {
                const storagePath = decodeURIComponent(String(btn.dataset.url).slice(idx + marker.length).split('?')[0]);
                await supabase.storage.from(MEDIA_BUCKET_NAME).remove([storagePath]).catch(() => {});
            }
            if (radioBroadcastChannel && isRadioChannelReady) {
                await radioBroadcastChannel.send({
                    type: 'broadcast',
                    event: 'REFRESH_HOME_BANNERS',
                    payload: { timestamp: Date.now() }
                });
            }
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
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Uploading...';

    try {
        const compressed = await compressBannerImage(file);
        const { error } = await supabase.from('carousel_banners').insert({ image_url: compressed });
        if (error) throw error;
        if (radioBroadcastChannel && isRadioChannelReady) {
            await radioBroadcastChannel.send({
                type: 'broadcast',
                event: 'REFRESH_HOME_BANNERS',
                payload: { timestamp: Date.now() }
            });
        }
        e.target.reset();
        renderAdminBannersList();
        alert('Banner slide added across all Home screens!');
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
        ${renderSubHeader(
            'Radio Playlist & Audio Library',
            'Upload sermons or choir tracks synced directly to the 24/7 radio engine and member Audio Library.',
            `<button type="button" id="radio-open-library-btn" class="btn-pill-outline">
                <i class="fa-solid fa-book-open"></i> Open Video &amp; PDF Library
            </button>`
        )}
        <div id="admin-radio-storage-banner"></div>
        <div class="hq-card">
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
                    <label class="hq-label" for="radio-file-input">Select Audio File (.MP3 / .WAV / .M4A &mdash; Auto-compressed to compact MP3)</label>
                    <input type="file" id="radio-file-input" class="hq-input" accept="audio/mpeg,audio/mp3,audio/*">
                </div>
                <button type="submit" class="btn-pill-teal" style="align-self:flex-start;">
                    <i class="fa-solid fa-plus"></i> Add Track to Radio Playlist
                </button>
            </form>

            <hr class="hq-divider">
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
                <span style="font-size:12px; color:#64748b; font-weight:600;">Uploaded Playlist &amp; 24/7 Catalog</span>
                <button type="button" id="migrate-radio-storage-btn" class="btn-pill-outline" style="font-size:11.5px; padding:6px 12px; display:none;">
                    <i class="fa-solid fa-cloud-arrow-up"></i> Optimize &amp; Move DB Audio &rarr; Cloud Bucket
                </button>
            </div>
            <div id="admin-tracks-list" class="hq-list">Loading playlist...</div>
        </div>
    `;

    bindBackToDashButtons(canvas);
    document.getElementById('radio-open-library-btn')?.addEventListener('click', () => switchAdminTask('library'));
    probeMediaBucketStatus(supabase).then((status) => {
        const host = document.getElementById('admin-radio-storage-banner');
        if (host) {
            host.innerHTML = renderStorageStatusBannerHtml(status, escapeHtml);
            bindStorageSqlCopyButtons(host);
        }
        const migBtn = document.getElementById('migrate-radio-storage-btn');
        if (migBtn && status.ready) {
            migBtn.style.display = 'inline-flex';
            migBtn.addEventListener('click', () => handleMigrateRadioTracksToStorage(migBtn));
        }
    });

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
        listEl.innerHTML = `<span style="color:#dc2626;font-size:12px;">${escapeHtml(error.message)}</span>`;
        return;
    }

    consoleState.tracks = data || [];
    if (consoleState.tracks.length === 0) {
        listEl.innerHTML = '<span style="color:#94a3b8;font-size:12px;text-align:center;">No audio tracks in database.</span>';
        return;
    }

    listEl.innerHTML = consoleState.tracks.map((t) => {
        const dur = t.duration ? `${Math.floor(t.duration / 60)}m ${t.duration % 60}s` : 'Unknown duration';
        const isPlaying = String(previewingTrackId) === String(t.id);
        return `
            <div class="hq-list-item">
                <div style="flex:1; min-width:0;">
                    <div style="font-size:13px; font-weight:700; color:#0f172a; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(t.title)}</div>
                    <div style="font-size:11px; color:#64748b;">${escapeHtml(t.speaker)} &bull; ${escapeHtml(dur)}</div>
                </div>
                <div style="display:flex; gap:6px;">
                    <button type="button" class="hq-icon-btn track-preview-btn" data-id="${escapeHtml(t.id)}" style="background:#e6f7f4;color:#155d56;" title="${isPlaying ? 'Stop Preview' : 'Preview Track'}">
                        <i class="fa-solid ${isPlaying ? 'fa-stop' : 'fa-play'}"></i>
                    </button>
                    <button type="button" class="hq-icon-btn track-del-btn" data-id="${escapeHtml(t.id)}" style="background:#fef2f2;color:#dc2626;" title="Delete Track">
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
            const { data: rowMeta } = await supabase.from('radio_tracks').select('audio_url').eq('id', btn.dataset.id).maybeSingle();
            await supabase.from('radio_tracks').delete().eq('id', btn.dataset.id);
            const marker = `/storage/v1/object/public/${MEDIA_BUCKET_NAME}/`;
            const urlStr = String(rowMeta?.audio_url || '');
            const idx = urlStr.indexOf(marker);
            if (idx !== -1) {
                const pathPart = decodeURIComponent(urlStr.slice(idx + marker.length).split('?')[0]);
                await supabase.storage.from(MEDIA_BUCKET_NAME).remove([pathPart]).catch(() => {});
            }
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
            const uploaded = await uploadMediaFileToBucketOrFallback(supabase, file, {
                folder: 'audio',
                defaultExt: 'mp3',
                maxInlineBytes: 2.2 * 1024 * 1024,
                onStatus: (msg) => {
                    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> ${escapeHtml(msg)}`;
                }
            });
            finalUrl = uploaded.url;
            duration = uploaded.duration || 180;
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

        if (radioBroadcastChannel && isRadioChannelReady) {
            await radioBroadcastChannel.send({
                type: 'broadcast',
                event: 'REFRESH_RADIO_TRACKS',
                payload: {
                    timestamp: Date.now(),
                    title,
                    audioUrl: finalUrl && !finalUrl.startsWith('data:') ? finalUrl : ''
                }
            }).catch(() => {});
        }

        e.target.reset();
        document.getElementById('radio-url-group').style.display = 'block';
        document.getElementById('radio-file-group').style.display = 'none';
        document.getElementById('radio-url-input').required = true;
        document.getElementById('radio-file-input').required = false;
        renderAdminTracksList();
        alert('Audio track added cleanly!');
    } catch (err) {
        alert('Failed to add track: ' + err.message);
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-plus"></i> Add Track to Radio Playlist';
    }
}

async function handleMigrateRadioTracksToStorage(btn) {
    if (!btn) return;
    btn.disabled = true;
    const prevHtml = btn.innerHTML;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Scanning DB tracks...';
    try {
        const { data: rows, error } = await supabase
            .from('radio_tracks')
            .select('id, title, duration')
            .order('created_at', { ascending: false });
        if (error) throw error;

        let migrated = 0;
        for (const row of (rows || [])) {
            btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Checking "${escapeHtml(row.title)}"...`;
            const { data: detail, error: rowErr } = await supabase
                .from('radio_tracks')
                .select('audio_url')
                .eq('id', row.id)
                .maybeSingle();
            if (rowErr || !detail?.audio_url || !detail.audio_url.startsWith('data:')) continue;

            const result = await migrateInlineAudioToBucket(supabase, detail.audio_url, row.title || `track_${row.id}`, (msg) => {
                btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> ${escapeHtml(row.title)}: ${escapeHtml(msg)}`;
            });
            if (result && result.viaStorage && result.url) {
                const { error: upErr } = await supabase
                    .from('radio_tracks')
                    .update({ audio_url: result.url, duration: result.duration || row.duration || 180 })
                    .eq('id', row.id);
                if (upErr) throw upErr;
                migrated += 1;
            }
        }

        if (migrated > 0 && radioBroadcastChannel && isRadioChannelReady) {
            await radioBroadcastChannel.send({
                type: 'broadcast',
                event: 'REFRESH_RADIO_TRACKS',
                payload: { timestamp: Date.now(), migrated }
            }).catch(() => {});
        }
        renderAdminTracksList();
        alert(migrated > 0
            ? `Done! Compressed & moved ${migrated} audio track(s) out of Postgres onto fast Cloud CDN Storage so listeners play immediately.`
            : 'All playlist tracks are already lightweight URLs or stored externally — nothing heavy left in Postgres!');
    } catch (err) {
        alert('Migration error: ' + (err?.message || err));
    } finally {
        btn.disabled = false;
        btn.innerHTML = prevHtml;
    }
}

// ── 7. Workforce Desk Workspace ──
function renderWorkforceWorkspace(canvas) {
    canvas.innerHTML = `
        ${renderSubHeader('Workforce Desk', 'Approve member department applications and manage church departments.')}
        <div class="two-col-cards">
            <div class="hq-card">
                <div class="card-head"><div class="card-title">Pending Applications</div></div>
                <div id="admin-workforce-apps" class="hq-list">Loading...</div>
                <hr class="hq-divider">
                <div class="card-head"><div class="card-title">Active Departments</div></div>
                <div id="admin-workforce-depts" class="hq-list">Loading...</div>
            </div>

            <div class="hq-card">
                <div class="card-head"><div class="card-title">Create New Department</div></div>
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
                        <input type="text" id="add-dept-color" class="hq-input" placeholder="Hex Color (e.g. #196961)" required>
                        <input type="text" id="add-dept-announce" class="hq-input" placeholder="Active Announcement" required>
                    </div>
                    <textarea id="add-dept-desc" class="hq-textarea" rows="2" placeholder="Brief description..." required></textarea>
                    <textarea id="add-dept-duties" class="hq-textarea" rows="2" placeholder="Duties (one per line)..." required></textarea>
                    <button type="submit" class="btn-pill-teal" style="align-self:flex-start;">
                        <i class="fa-solid fa-plus"></i> Create Department
                    </button>
                </form>
            </div>
        </div>
    `;

    bindBackToDashButtons(canvas);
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
    consoleState.departments = depts;
    consoleState.applications = appsRes.data || [];

    if (apps.length === 0) {
        appsEl.innerHTML = '<span style="color:#94a3b8;font-size:12px;">No pending workforce applications.</span>';
    } else {
        appsEl.innerHTML = apps.map((a) => {
            const dept = depts.find((d) => String(d.id) === String(a.department_id));
            return `
                <div class="hq-list-item">
                    <div style="flex:1; min-width:0;">
                        <div style="font-size:12.5px; font-weight:700; color:#0f172a;">Applicant: ${escapeHtml(String(a.user_id || '').substring(0, 8))}...</div>
                        <div style="font-size:11px; color:#64748b;">Department: ${escapeHtml(dept ? dept.name : a.department_id)}</div>
                    </div>
                    <div style="display:flex; gap:6px;">
                        <button type="button" class="hq-icon-btn app-status-btn" data-id="${escapeHtml(a.id)}" data-status="approved" style="background:#d1fae5;color:#047857;" title="Approve">
                            <i class="fa-solid fa-check"></i>
                        </button>
                        <button type="button" class="hq-icon-btn app-status-btn" data-id="${escapeHtml(a.id)}" data-status="rejected" style="background:#fef2f2;color:#dc2626;" title="Reject">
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
                updateTopbarStatus();
            });
        });
    }

    if (depts.length === 0) {
        deptsEl.innerHTML = '<span style="color:#94a3b8;font-size:12px;">No active departments.</span>';
    } else {
        deptsEl.innerHTML = depts.map((d) => `
            <div class="hq-list-item">
                <div style="flex:1; min-width:0;">
                    <div style="font-size:12.5px; font-weight:700; color:#0f172a;">${escapeHtml(d.name)}</div>
                    <div style="font-size:11px; color:#64748b;">Leader: ${escapeHtml(d.leader_name || 'N/A')} &bull; ${escapeHtml(d.meeting_schedule || '')}</div>
                </div>
                <button type="button" class="hq-icon-btn dept-del-btn" data-id="${escapeHtml(d.id)}" data-name="${escapeHtml(d.name)}" style="background:#fef2f2;color:#dc2626;" title="Delete Department">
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
        ${renderSubHeader('Home Cell Locator', 'Manage home cell fellowship locations synced to the member Cell Locator map.')}
        <div class="two-col-cards">
            <div class="hq-card">
                <div class="card-head"><div class="card-title">Active Home Cells</div></div>
                <div id="admin-cells-list" class="hq-list">Loading cells...</div>
            </div>
            <div class="hq-card">
                <div class="card-head"><div class="card-title">Register New Home Cell</div></div>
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
                            <input type="number" step="any" id="cl-new-lat" class="hq-input" placeholder="Lat" required>
                            <input type="number" step="any" id="cl-new-lng" class="hq-input" placeholder="Lng" required>
                        </div>
                    </div>
                    <textarea id="cl-new-address" class="hq-textarea" rows="2" placeholder="Full meeting address details..." required></textarea>
                    <button type="submit" class="btn-pill-teal" style="align-self:flex-start;">
                        <i class="fa-solid fa-plus"></i> Register Home Cell
                    </button>
                </form>
            </div>
        </div>
    `;

    bindBackToDashButtons(canvas);
    document.getElementById('admin-cell-form')?.addEventListener('submit', handleAddCell);
    renderAdminCellsDesk();
}

async function renderAdminCellsDesk() {
    const listEl = document.getElementById('admin-cells-list');
    if (!listEl) return;

    const { data, error } = await supabase.from('cell_locations').select('*').order('name', { ascending: true });
    if (error) {
        listEl.innerHTML = `<span style="color:#dc2626;font-size:12px;">${escapeHtml(error.message)}</span>`;
        return;
    }

    consoleState.cellsCount = data?.length || 0;
    if (!data || data.length === 0) {
        listEl.innerHTML = '<span style="color:#94a3b8;font-size:12px;">No registered home cells.</span>';
        return;
    }

    listEl.innerHTML = data.map((c) => `
        <div class="hq-list-item">
            <div style="flex:1; min-width:0;">
                <div style="font-size:12.5px; font-weight:700; color:#0f172a;">${escapeHtml(c.name)}</div>
                <div style="font-size:11px; color:#64748b;">Leader: ${escapeHtml(c.leader_name || 'N/A')} (${escapeHtml(c.region || '')})</div>
            </div>
            <button type="button" class="hq-icon-btn cell-del-btn" data-id="${escapeHtml(c.id)}" data-name="${escapeHtml(c.name)}" style="background:#fef2f2;color:#dc2626;" title="Delete Cell">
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
        ${renderSubHeader('Support Desk Tickets', 'Review and resolve member inquiries submitted from the app.')}
        <div class="hq-card">
            <div id="admin-support-tickets" class="hq-list">Loading tickets...</div>
        </div>
    `;
    bindBackToDashButtons(canvas);
    renderAdminSupportDesk();
}

async function renderAdminSupportDesk() {
    const listEl = document.getElementById('admin-support-tickets');
    if (!listEl) return;

    const { data, error } = await supabase.from('support_tickets').select('*').order('created_at', { ascending: false });
    if (error) {
        listEl.innerHTML = `<span style="color:#dc2626;font-size:12px;">${escapeHtml(error.message)}</span>`;
        return;
    }

    consoleState.tickets = data || [];
    updateTopbarStatus();

    if (consoleState.tickets.length === 0) {
        listEl.innerHTML = '<span style="color:#94a3b8;font-size:12px;">No support tickets submitted.</span>';
        return;
    }

    listEl.innerHTML = consoleState.tickets.map((t) => {
        const isOpen = t.status === 'open';
        return `
            <div class="hq-list-item" style="flex-direction:column; align-items:stretch;">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                    <span style="font-size:13px; font-weight:700; color:#0f172a;">${escapeHtml(t.issue_type)}</span>
                    <span class="status-chip ${isOpen ? 'amber' : 'mint'}">${escapeHtml(t.status)}</span>
                </div>
                <p style="font-size:12px; color:#475569; margin:4px 0;">${escapeHtml(t.details)}</p>
                <div style="display:flex; justify-content:space-between; align-items:center; padding-top:8px; border-top:1px solid #e2eeec;">
                    <span style="font-size:11px; color:#64748b;">User: ${escapeHtml(String(t.user_id || 'Guest').substring(0, 8))} &bull; ${new Date(t.created_at).toLocaleDateString()}</span>
                    <div style="display:flex; gap:6px;">
                        ${isOpen ? `<button type="button" class="btn-pill-teal ticket-resolve-btn" data-id="${escapeHtml(t.id)}" style="height:28px; padding:0 12px; font-size:11px;">Resolve</button>` : ''}
                        <button type="button" class="hq-icon-btn ticket-del-btn" data-id="${escapeHtml(t.id)}" style="width:28px;height:28px;background:#fef2f2;color:#dc2626;">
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
        ${renderSubHeader(
            'Giving Ledger Records',
            'Review logged tithe & offering contributions across the platform.',
            `<button type="button" id="purge-giving-btn" class="btn-pill-danger"><i class="fa-solid fa-trash-can"></i> Purge All Records</button>`
        )}
        <div class="hq-card">
            <div id="admin-giving-list" class="hq-list">Loading transactions...</div>
        </div>
    `;

    bindBackToDashButtons(canvas);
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
        listEl.innerHTML = `<span style="color:#dc2626;font-size:12px;">${escapeHtml(error.message)}</span>`;
        return;
    }

    consoleState.transactions = data || [];
    if (consoleState.transactions.length === 0) {
        listEl.innerHTML = '<span style="color:#94a3b8;font-size:12px;">No transaction records logged.</span>';
        return;
    }

    listEl.innerHTML = consoleState.transactions.map((t) => `
        <div class="hq-list-item">
            <div style="flex:1; min-width:0;">
                <div style="font-size:13px; font-weight:700; color:#155d56;">₦${(parseFloat(t.amount) || 0).toLocaleString()} (${escapeHtml(t.type)})</div>
                <div style="font-size:11px; color:#64748b;">Donor: ${escapeHtml(String(t.user_id || 'Guest').substring(0, 8))} &bull; ${new Date(t.created_at).toLocaleDateString()}</div>
            </div>
            <button type="button" class="hq-icon-btn giving-del-btn" data-id="${escapeHtml(t.id)}" style="background:#fef2f2;color:#dc2626;" title="Delete Record">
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

    // Self-contained login footer icons (stay cleanly inside /admin)
    const infoMessages = {
        security: 'Authorized HQ Clearance Only: Both a registered admin phone number and assigned Security ID are verified.',
        broadcast: 'HQ Console changes sync directly to the member portal in real time via Supabase.',
        help: 'Need access or a reset? Contact the DCLM OSUN II State Media Coordinator.'
    };
    document.querySelectorAll('.footer-info-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            showInlineAlert('admin-login-error', infoMessages[btn.dataset.info] || '', 'info');
        });
    });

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

    window.addEventListener('pagehide', () => {
        if (studioVideoState.broadcastActive) {
            const adminName = currentAdmin ? `${currentAdmin.firstName} ${currentAdmin.lastName}`.trim() : 'Admin Studio';
            const nowIso = new Date().toISOString();
            const offlineBody = {
                key: 'live_video',
                value: {
                    videoUrl: '',
                    wsVideoUrl: '',
                    hlsVideoUrl: '',
                    mimeType: '',
                    title: '',
                    sourceMode: 'offline',
                    isLive: false,
                    announcement: 'No live stream currently ongoing. Check back later or join Radio to listen to soul-inspiring sermons and music.',
                    lastUpdated: nowIso,
                    updatedBy: adminName
                },
                last_updated: nowIso,
                updated_by: adminName
            };
            try {
                if (studioVideoState.ingestWs && studioVideoState.ingestWs.readyState === 1) {
                    studioVideoState.ingestWs.send(JSON.stringify({ type: 'stop' }));
                    studioVideoState.ingestWs.close(1000, 'tab-closed');
                }
            } catch (_) {}
            try {
                fetch(`${rawUrl}/rest/v1/app_settings?on_conflict=key`, {
                    method: 'POST',
                    keepalive: true,
                    headers: {
                        apikey: rawKey,
                        Authorization: `Bearer ${rawKey}`,
                        'Content-Type': 'application/json',
                        Prefer: 'resolution=merge-duplicates'
                    },
                    body: JSON.stringify(offlineBody)
                }).catch(() => {});
            } catch (_) {}
        }
    });

    restoreExistingAdminSession();
});
