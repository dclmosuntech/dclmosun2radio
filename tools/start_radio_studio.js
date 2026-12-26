import { spawn, execSync } from 'child_process';
import path from 'path';
import fs from 'fs';
import os from 'os';
import readline from 'readline';

const projectDir = path.resolve('.');
const SUPABASE_URL = 'https://tllrbrrvhslwcqioguxy.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRsbHJicnJ2aHNsd2NxaW9ndXh5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEzODY0MzgsImV4cCI6MjA5Njk2MjQzOH0.qSPUCzF-sSEpDQhxrlR6oE0aHk9r9gbKI27B9NsCxCE';

function echo(msg) { console.log(msg); }

console.log('\n============================================================');
echo('   DCLM OSUN II -- ULTRA-LOW LATENCY RADIO STUDIO LAUNCHER  ');
console.log('============================================================\n');

// Ensure BUTT broadcaster is configured for high-efficiency 48 kbps mono low-bandwidth broadcast
// and binds cleanly to CABLE Output instead of falling back to device = 0 (System Mic).
try {
    const buttrcPath = path.join(process.env.APPDATA || '', 'buttrc');
    if (fs.existsSync(buttrcPath)) {
        let conf = fs.readFileSync(buttrcPath, 'utf8');
        let changed = false;
        if (/bitrate\s*=\s*(?:64|96|128|192|256|320)/.test(conf)) {
            conf = conf.replace(/bitrate\s*=\s*(?:64|96|128|192|256|320)/g, 'bitrate = 48');
            changed = true;
        }
        if (/channel\s*=\s*2/.test(conf)) {
            conf = conf.replace(/channel\s*=\s*2/g, 'channel = 1');
            changed = true;
        }
        if (/^dev_name\s*=\s*CABLE Output \(VB-Audio Virtual Cable\)\s*$/m.test(conf)) {
            conf = conf.replace(
                /^dev_name\s*=\s*CABLE Output \(VB-Audio Virtual Cable\)\s*$/m,
                'dev_name = CABLE Output (VB-Audio Virtual  [MME]'
            );
            changed = true;
        }
        if (/^dev_remember\s*=\s*0\s*$/m.test(conf)) {
            conf = conf.replace(/^dev_remember\s*=\s*0\s*$/m, 'dev_remember = 1');
            changed = true;
        }
        if (changed) {
            fs.writeFileSync(buttrcPath, conf, 'utf8');
            echo('✔ [Audio Engine] Optimized BUTT encoder (64 kbps Mono) & CABLE Output device binding.');
        }
    } else if (process.env.APPDATA) {
        const defaultButtrc = [
            '[main]',
            'server = DCLM_Live',
            'srv_ent = DCLM_Live',
            'num_of_srv = 1',
            'connect_at_startup = 1',
            'force_reconnecting = 1',
            'reconnect_delay = 1',
            '',
            '[audio]',
            'device = 0',
            'dev_remember = 1',
            'dev_name = CABLE Output (VB-Audio Virtual  [MME]',
            'samplerate = 44100',
            'bitrate = 48',
            'channel = 1',
            'codec = mp3',
            'buffer_ms = 50',
            '',
            '[DCLM_Live]',
            'address = 127.0.0.1',
            'port = 8000',
            'password = hackme',
            'type = 1',
            'mount = /live',
            'usr = source',
            ''
        ].join('\r\n');
        fs.writeFileSync(buttrcPath, defaultButtrc, 'utf8');
        echo('✔ [Audio Engine] Created starter BUTT configuration for DCLM_Live (127.0.0.1:8000/live).');
    }
} catch (e) {
    // Non-fatal
}

// 1. Check & Start Icecast (portable across any Windows user & install drive)
try {
    const taskList = execSync('tasklist /FI "IMAGENAME eq icecast.exe"', { encoding: 'utf8' });
    if (taskList.includes('icecast.exe')) {
        echo('✔ [1/4] Icecast Streaming Server is already running.');
    } else {
        const icecastCandidates = [
            'C:\\Program Files\\Icecast\\bin\\icecast.exe',
            'C:\\Program Files (x86)\\Icecast\\bin\\icecast.exe'
        ];
        const icecastExe = icecastCandidates.find((p) => fs.existsSync(p));
        if (icecastExe) {
            echo('🚀 [1/4] Starting Icecast Streaming Server (Port 8000)...');
            const templateXmlPath = path.join(projectDir, 'tools', 'icecast.xml');
            let icecastXmlToUse = templateXmlPath;
            try {
                const rawXml = fs.readFileSync(templateXmlPath, 'utf8');
                const safeTemp = os.tmpdir().replace(/\\/g, '/');
                const safeRoot = path.dirname(path.dirname(icecastExe)).replace(/\\/g, '/');
                const runtimeXml = rawXml
                    .replace(/C:\/Users\/User\/AppData\/Local\/Temp/gi, safeTemp)
                    .replace(/C:\/Program Files\/Icecast/gi, safeRoot);
                const runtimeXmlPath = path.join(os.tmpdir(), 'dclm_icecast_runtime.xml');
                fs.writeFileSync(runtimeXmlPath, runtimeXml, 'utf8');
                icecastXmlToUse = runtimeXmlPath;
            } catch (xmlErr) {}
            spawn('cmd.exe', ['/c', 'start', '/min', 'Icecast Server', icecastExe, '-c', icecastXmlToUse], {
                detached: true,
                stdio: 'ignore'
            });
            execSync('ping 127.0.0.1 -n 3 > NUL', { shell: 'cmd.exe' });
        } else {
            echo('⚠️ [1/4] Icecast not found. Install Icecast Win64 (Port 8000) to broadcast from this PC.');
        }
    }
} catch (e) {
    echo('⚠️ [1/4] Icecast start check notice: ' + e.message);
}

// 2. Check & Start BUTT (portable across any Windows username)
try {
    const taskList = execSync('tasklist /FI "IMAGENAME eq butt.exe"', { encoding: 'utf8' });
    if (taskList.includes('butt.exe')) {
        echo('✔ [2/4] BUTT Broadcaster is already running.');
    } else {
        echo('🚀 [2/4] Starting BUTT Broadcaster...');
        const buttCandidates = [
            path.join(process.env.LOCALAPPDATA || '', 'butt', 'butt.exe'),
            'C:\\Program Files\\butt\\butt.exe',
            'C:\\Program Files (x86)\\butt\\butt.exe'
        ];
        const buttPath = buttCandidates.find((p) => p && fs.existsSync(p));
        if (buttPath) {
            spawn(buttPath, [], { detached: true, stdio: 'ignore' });
        } else {
            echo('⚠️ BUTT executable not found on this PC. Install BUTT and point it to 127.0.0.1:8000/live.');
        }
    }
} catch (e) {
    echo('⚠️ [2/4] BUTT start check notice: ' + e.message);
}

// 3a. Start Node.js Low-Latency Stream & WebSocket Proxy (port 8001)
echo('🔗 [3/4] Starting Low-Latency HTTP + WebSocket Stream Proxy (Port 8001)...');
const proxyProcess = spawn(process.execPath, ['tools/stream_proxy.js'], {
    cwd: projectDir,
    stdio: ['ignore', 'pipe', 'pipe']
});
proxyProcess.stdout.on('data', d => process.stdout.write(d));
proxyProcess.stderr.on('data', d => process.stderr.write(d));

let activeTunnel = null;
let capturedUrl = null;
let isShuttingDown = false;
let cloudflareFallbackTimer = null;
let activeReadline = null;
let interactivePromptShown = false;
let telemetryTimer = null;
let tunnelEdgeDrops = 0;
let tunnelClientDisconnects = 0;
let tunnelState = 'CONNECTING';
let lastTunnelError = '';
let lastTunnelErrorAt = null;
let lastTelemetryPushKey = '';
let lastTelemetryPushAt = 0;
let lastSupabaseRttMs = null;

const DEFAULT_PROGRAM_TITLE = 'DCLM OSUN II LIVE SANCTUARY BROADCAST';
const DEFAULT_SPEAKER_NAME = 'PASTOR W.F. KUMUYI / SANCTUARY FEED';

async function fetchExistingLiveAudio() {
    try {
        const res = await fetch(`${SUPABASE_URL}/rest/v1/app_settings?key=eq.live_audio&select=value`, {
            headers: {
                'apikey': SUPABASE_KEY,
                'Authorization': `Bearer ${SUPABASE_KEY}`
            }
        });
        if (!res.ok) return null;
        const rows = await res.json();
        return rows?.[0]?.value || null;
    } catch (_) {
        return null;
    }
}

async function upsertAppSetting(key, value) {
    return fetch(`${SUPABASE_URL}/rest/v1/app_settings`, {
        method: 'POST',
        headers: {
            'apikey': SUPABASE_KEY,
            'Authorization': `Bearer ${SUPABASE_KEY}`,
            'Content-Type': 'application/json',
            'Prefer': 'resolution=merge-duplicates'
        },
        body: JSON.stringify({
            key,
            value,
            last_updated: new Date().toISOString()
        })
    });
}

async function publishLiveAudioToSupabase(fullStreamUrl, fullWsUrl, title, speaker, bannerUrl = '') {
    const finalTitle = (title || DEFAULT_PROGRAM_TITLE).trim();
    const finalSpeaker = (speaker || DEFAULT_SPEAKER_NAME).trim();
    const finalBanner = (bannerUrl || '').trim();
    const hostLabel = `Radio Studio (${os.hostname()})`;

    try {
        echo(`📡 Publishing LIVE stream as "${finalTitle}" (${finalSpeaker})...`);
        const [r1, r2, r3] = await Promise.all([
            upsertAppSetting('live_audio', {
                title: finalTitle,
                isLive: true,
                speaker: finalSpeaker,
                bannerUrl: finalBanner,
                audioUrl: fullStreamUrl,
                wsUrl: fullWsUrl,
                updatedBy: hostLabel,
                lastUpdated: new Date().toISOString(),
                announcement: finalSpeaker
            }),
            upsertAppSetting('radio_broadcast', {
                title: finalTitle,
                speaker: finalSpeaker,
                bannerUrl: finalBanner,
                audioUrl: fullStreamUrl,
                wsUrl: fullWsUrl,
                duration: 999999,
                startedAt: Date.now(),
                activeTrackId: 'live'
            }),
            upsertAppSetting('studio_staging', {
                ready: false,
                audioUrl: fullStreamUrl,
                wsUrl: fullWsUrl,
                title: finalTitle,
                speaker: finalSpeaker,
                bannerUrl: finalBanner,
                hostName: os.hostname(),
                publishedAt: new Date().toISOString()
            })
        ]);

        if (r1.ok && r2.ok) {
            echo('✅ LIVE STREAM ACTIVE & SYNCED TO ALL LISTENER DEVICES!');
            echo(`   Edit the title or banner anytime in Admin Console (https://dclmosun2-admin.vercel.app -> Audio Studio) without dropping listeners.\n`);
        } else {
            echo(`⚠️ Supabase sync status: live_audio=${r1.status}, radio_broadcast=${r2.status}`);
        }
    } catch (err) {
        echo('⚠️ Live publish notice: ' + err.message);
    }
}

async function stageStreamToSupabase(fullStreamUrl, fullWsUrl) {
    try {
        const existingLive = await fetchExistingLiveAudio();
        const alreadyLive = Boolean(existingLive && existingLive.isLive === true);

        if (alreadyLive) {
            echo('🔄 Active broadcast detected — refreshing stream URL seamlessly while keeping current Program Title...');
            await publishLiveAudioToSupabase(
                fullStreamUrl,
                fullWsUrl,
                existingLive.title || DEFAULT_PROGRAM_TITLE,
                existingLive.speaker || existingLive.announcement || DEFAULT_SPEAKER_NAME,
                existingLive.bannerUrl || ''
            );
            return { alreadyLive: true };
        }

        const rawExistingSpeaker = existingLive?.speaker || existingLive?.lastSpeaker ||
            (existingLive?.announcement && !/offline/i.test(existingLive.announcement) ? existingLive.announcement : '');
        const rStage = await upsertAppSetting('studio_staging', {
            ready: true,
            audioUrl: fullStreamUrl,
            wsUrl: fullWsUrl,
            suggestedTitle: existingLive?.title || existingLive?.lastTitle || DEFAULT_PROGRAM_TITLE,
            suggestedSpeaker: rawExistingSpeaker || DEFAULT_SPEAKER_NAME,
            suggestedBannerUrl: existingLive?.bannerUrl || existingLive?.lastBannerUrl || '',
            hostName: os.hostname(),
            detectedAt: new Date().toISOString()
        });

        if (rStage.ok) {
            echo('✅ STREAM STAGED TO ADMIN CONSOLE (https://dclmosun2-admin.vercel.app -> Audio Studio).');
            echo('   Listeners remain on 24/7 playlist until an admin confirms the Program Title & clicks Go Live!');
        } else {
            echo(`⚠️ Studio staging sync status: ${rStage.status}`);
        }
        return { alreadyLive: false };
    } catch (err) {
        echo('⚠️ Staging sync notice: ' + err.message);
        return { alreadyLive: false };
    }
}

function promptTerminalGoLive(fullStreamUrl, fullWsUrl) {
    if (!process.stdin.isTTY || interactivePromptShown || isShuttingDown) return;
    interactivePromptShown = true;

    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    activeReadline = rl;
    rl.on('SIGINT', () => cleanShutdown());

    echo('📝 CONFIRM PROGRAM TITLE BEFORE GOING LIVE:');
    echo('   • Recommended: Open https://dclmosun2-admin.vercel.app -> Audio Studio on any browser to edit Title & click "Go Live".');
    echo('   • Or type the Program Title right here and press Enter to go live immediately.');
    rl.question('\nProgram Title (leave blank + Enter to confirm from Admin Console instead): ', (titleInput) => {
        if (isShuttingDown) {
            rl.close();
            return;
        }
        const trimmedTitle = titleInput.trim();
        if (!trimmedTitle) {
            echo('\n✅ Left staged in Admin Console (https://dclmosun2-admin.vercel.app -> Audio Studio). Review/Edit the Program Title there and click Publish & Go Live!\n');
            rl.close();
            activeReadline = null;
            return;
        }
        rl.question(`Speaker / Preacher [Enter = ${DEFAULT_SPEAKER_NAME}]: `, async (speakerInput) => {
            rl.close();
            activeReadline = null;
            if (isShuttingDown) return;
            await publishLiveAudioToSupabase(
                fullStreamUrl,
                fullWsUrl,
                trimmedTitle,
                speakerInput.trim() || DEFAULT_SPEAKER_NAME
            );
        });
    });
}

async function handleTunnelUrl(baseUrl) {
    if (capturedUrl === baseUrl) return;
    capturedUrl = baseUrl;
    if (cloudflareFallbackTimer) {
        clearTimeout(cloudflareFallbackTimer);
        cloudflareFallbackTimer = null;
    }

    const fullStreamUrl = `${baseUrl}/live`;
    const fullWsUrl = `${baseUrl.replace(/^http/i, 'ws')}/ws-live`;

    echo('\n============================================================');
    echo(' 🎉 LOW-LATENCY STREAMING TUNNEL ESTABLISHED!');
    echo('============================================================');
    echo(`\n 🌐 LIVE HTTPS STREAM URL : ${fullStreamUrl}`);
    echo(` ⚡ SUB-SECOND WS URL     : ${fullWsUrl}\n`);

    try {
        execSync(`powershell -Command "Set-Clipboard -Value '${fullStreamUrl}'"`);
        echo(' 📋 HTTP URL COPIED TO CLIPBOARD!');
    } catch (clipErr) {
        echo(' ⚠️ Copy to clipboard notice: ' + clipErr.message);
    }

    const { alreadyLive } = await stageStreamToSupabase(fullStreamUrl, fullWsUrl);

    echo('\n============================================================');
    echo(' Leave this window open while streaming live!');
    echo('============================================================\n');

    if (!alreadyLive) {
        promptTerminalGoLive(fullStreamUrl, fullWsUrl);
    }
}

function startSshTunnel() {
    if (isShuttingDown) return;
    capturedUrl = null;
    echo('📡 [4/4] Establishing SSH Streaming Tunnel (localhost.run fallback)...');

    const proc = spawn('ssh', [
        '-o', 'StrictHostKeyChecking=no',
        '-o', 'ServerAliveInterval=20',
        '-o', 'ExitOnForwardFailure=yes',
        '-o', 'ConnectTimeout=15',
        '-R', '80:127.0.0.1:8001',
        'nokey@localhost.run'
    ], { stdio: ['ignore', 'pipe', 'pipe'] });

    activeTunnel = proc;

    const onOutput = (chunk) => {
        const text = chunk.toString();
        process.stdout.write(text);
        const match = text.match(/(https:\/\/[a-z0-9-]+\.lhr\.life)/i);
        if (match) handleTunnelUrl(match[1]);
    };

    proc.stdout.on('data', onOutput);
    proc.stderr.on('data', onOutput);

    proc.on('close', (code) => {
        if (isShuttingDown) return;
        echo(`\n⚠️ SSH Tunnel exited (code ${code}). Reconnecting in 4s...`);
        capturedUrl = null;
        setTimeout(startBestTunnel, 4000);
    });
}

function startCloudflareTunnel() {
    const cloudflaredPath = path.join(projectDir, 'tools', 'cloudflared.exe');
    if (!fs.existsSync(cloudflaredPath)) {
        echo('⚠️ cloudflared.exe not found in tools/, falling back to SSH tunnel...');
        startSshTunnel();
        return;
    }

    if (isShuttingDown) return;
    capturedUrl = null;
    echo('📡 [4/4] Establishing Cloudflare HTTP/2 Streaming Tunnel (HTTPS + WSS)...');

    // --protocol http2 + --edge-ip-version 4 uses stable IPv4 TCP/443 and avoids ISP UDP/IPv6 resets
    const proc = spawn(cloudflaredPath, [
        'tunnel',
        '--protocol', 'http2',
        '--edge-ip-version', '4',
        '--retries', '15',
        '--no-autoupdate',
        '--url', 'http://127.0.0.1:8001'
    ], { stdio: ['ignore', 'pipe', 'pipe'] });

    activeTunnel = proc;
    tunnelState = 'CONNECTING';

    // Fallback to SSH if Cloudflare does not assign a URL within 25 seconds
    if (cloudflareFallbackTimer) clearTimeout(cloudflareFallbackTimer);
    cloudflareFallbackTimer = setTimeout(() => {
        if (!capturedUrl && !isShuttingDown) {
            echo('⚠️ Cloudflare tunnel timed out waiting for URL. Falling back to SSH tunnel...');
            try { proc.kill(); } catch (e) {}
            startSshTunnel();
        }
    }, 25000);

    const onOutput = (chunk) => {
        const text = chunk.toString();
        process.stdout.write(text);

        if (/connection with edge closed|Serve tunnel error|Connection terminated/i.test(text)) {
            tunnelEdgeDrops += 1;
            tunnelState = 'RECONNECTING';
            lastTunnelError = 'Cloudflare edge connection dropped — auto-retrying';
            lastTunnelErrorAt = new Date().toISOString();
        } else if (/client disconnected|context canceled/i.test(text)) {
            tunnelClientDisconnects += 1;
        } else if (/Registered tunnel connection/i.test(text)) {
            tunnelState = 'CONNECTED';
        }

        const match = text.match(/https:\/\/[a-zA-Z0-9-]+\.trycloudflare\.com/i);
        if (match) {
            tunnelState = 'CONNECTED';
            handleTunnelUrl(match[0]);
        }
    };

    proc.stdout.on('data', onOutput);
    proc.stderr.on('data', onOutput);

    proc.on('close', (code) => {
        if (cloudflareFallbackTimer) {
            clearTimeout(cloudflareFallbackTimer);
            cloudflareFallbackTimer = null;
        }
        if (isShuttingDown) return;
        if (activeTunnel !== proc) return;
        tunnelState = 'DOWN';
        echo(`\n⚠️ Cloudflare Tunnel exited (code ${code}). Reconnecting in 3s...`);
        capturedUrl = null;
        setTimeout(startCloudflareTunnel, 3000);
    });
}

function startStudioTelemetryReporter() {
    if (telemetryTimer) return;
    telemetryTimer = setInterval(async () => {
        if (isShuttingDown) return;
        try {
            const localRes = await fetch('http://127.0.0.1:8001/status', { signal: AbortSignal.timeout(2500) });
            if (!localRes.ok) return;
            const stats = await localRes.json();

            const summaryKey = [
                stats.status,
                stats.health,
                tunnelState,
                tunnelEdgeDrops,
                stats.listeners,
                capturedUrl || ''
            ].join('|');

            const now = Date.now();
            if (summaryKey === lastTelemetryPushKey && now - lastTelemetryPushAt < 12000) {
                return;
            }
            lastTelemetryPushKey = summaryKey;
            lastTelemetryPushAt = now;

            const t0 = Date.now();
            const res = await upsertAppSetting('studio_telemetry', {
                hostName: os.hostname(),
                online: true,
                status: stats.status,
                contentType: stats.contentType,
                codec: stats.codec,
                bitrateKbps: stats.bitrateKbps,
                measuredKbps: stats.measuredKbps,
                bytesPerSec: stats.bytesPerSec,
                sampleRate: stats.sampleRate,
                channels: stats.channels,
                upstreamStartedAt: stats.upstreamStartedAt,
                uptimeSec: stats.uptimeSec,
                lastAudioAgeMs: stats.lastAudioAgeMs,
                listeners: stats.listeners,
                httpListeners: stats.httpListeners,
                wsListeners: stats.wsListeners,
                recentDrops: stats.recentDrops,
                upstreamDrops: stats.upstreamDrops,
                health: stats.health,
                healthReason: stats.healthReason,
                tunnelState,
                tunnelEdgeDrops,
                tunnelClientDisconnects,
                lastTunnelError,
                lastTunnelErrorAt,
                supabaseRttMs: lastSupabaseRttMs,
                streamUrl: capturedUrl ? `${capturedUrl}/live` : '',
                reportedAt: new Date().toISOString()
            });
            if (res && res.ok) {
                lastSupabaseRttMs = Date.now() - t0;
            }
        } catch (_) {
            // Best-effort heartbeat
        }
    }, 4000);
}

function startBestTunnel() {
    startStudioTelemetryReporter();
    startCloudflareTunnel();
}

startBestTunnel();

process.stdin.resume();

async function cleanShutdown() {
    if (isShuttingDown) return;
    isShuttingDown = true;
    if (cloudflareFallbackTimer) clearTimeout(cloudflareFallbackTimer);
    if (telemetryTimer) {
        clearInterval(telemetryTimer);
        telemetryTimer = null;
    }
    try { if (activeReadline) activeReadline.close(); } catch (e) {}

    echo('\n🛑 Shutting down radio studio... Setting live status to OFFLINE in Supabase...');
    try {
        const existingLive = await fetchExistingLiveAudio();
        await Promise.allSettled([
            fetch(`${SUPABASE_URL}/rest/v1/app_settings?key=eq.live_audio`, {
                method: 'PATCH',
                headers: {
                    'apikey': SUPABASE_KEY,
                    'Authorization': `Bearer ${SUPABASE_KEY}`,
                    'Content-Type': 'application/json',
                    'Prefer': 'return=minimal'
                },
                body: JSON.stringify({
                    value: {
                        audioUrl: '',
                        wsUrl: '',
                        bannerUrl: '',
                        isLive: false,
                        lastTitle: existingLive?.title || existingLive?.lastTitle || '',
                        lastSpeaker: existingLive?.speaker || existingLive?.lastSpeaker || '',
                        lastBannerUrl: existingLive?.bannerUrl || existingLive?.lastBannerUrl || '',
                        announcement: 'DCLM OSUN 2 HQ Audio Feed Offline.'
                    },
                    last_updated: new Date().toISOString()
                })
            }),
            upsertAppSetting('studio_staging', {
                ready: false,
                audioUrl: '',
                wsUrl: '',
                title: '',
                speaker: '',
                hostName: os.hostname(),
                stoppedAt: new Date().toISOString()
            }),
            upsertAppSetting('studio_telemetry', {
                online: false,
                status: 'OFFLINE',
                health: 'offline',
                tunnelState: 'OFFLINE',
                hostName: os.hostname(),
                reportedAt: new Date().toISOString()
            }),
            fetch(`${SUPABASE_URL}/rest/v1/app_settings?key=eq.radio_broadcast`, {
                method: 'DELETE',
                headers: {
                    'apikey': SUPABASE_KEY,
                    'Authorization': `Bearer ${SUPABASE_KEY}`
                }
            })
        ]);
        echo('✅ Live & staged studio status set to OFFLINE in Supabase.');
    } catch (e) {
        echo('Notice during cleanup: ' + e.message);
    }

    try { if (activeTunnel) activeTunnel.kill(); } catch (e) {}
    try { if (proxyProcess) proxyProcess.kill(); } catch (e) {}
    process.exit(0);
}

process.on('SIGINT', cleanShutdown);
process.on('SIGTERM', cleanShutdown);
process.on('SIGHUP', cleanShutdown);
process.on('SIGBREAK', cleanShutdown);
