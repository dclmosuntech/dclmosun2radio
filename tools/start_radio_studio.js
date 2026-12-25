import { spawn, execSync } from 'child_process';
import path from 'path';
import fs from 'fs';

const projectDir = path.resolve('.');
const SUPABASE_URL = 'https://tllrbrrvhslwcqioguxy.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRsbHJicnJ2aHNsd2NxaW9ndXh5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEzODY0MzgsImV4cCI6MjA5Njk2MjQzOH0.qSPUCzF-sSEpDQhxrlR6oE0aHk9r9gbKI27B9NsCxCE';

function echo(msg) { console.log(msg); }

console.log('\n============================================================');
echo('   DCLM OSUN II -- ULTRA-LOW LATENCY RADIO STUDIO LAUNCHER  ');
console.log('============================================================\n');

// Ensure BUTT broadcaster is configured for high-efficiency 64 kbps mono low-latency broadcast
// and binds cleanly to CABLE Output instead of falling back to device = 0 (System Mic).
try {
    const buttrcPath = path.join(process.env.APPDATA || '', 'buttrc');
    if (fs.existsSync(buttrcPath)) {
        let conf = fs.readFileSync(buttrcPath, 'utf8');
        let changed = false;
        if (/bitrate\s*=\s*(?:128|192|256|320)/.test(conf)) {
            conf = conf.replace(/bitrate\s*=\s*(?:128|192|256|320)/g, 'bitrate = 64');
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
    }
} catch (e) {
    // Non-fatal
}

// 1. Check & Start Icecast
try {
    const taskList = execSync('tasklist /FI "IMAGENAME eq icecast.exe"', { encoding: 'utf8' });
    if (taskList.includes('icecast.exe')) {
        echo('✔ [1/4] Icecast Streaming Server is already running.');
    } else {
        echo('🚀 [1/4] Starting Icecast Streaming Server (Port 8000)...');
        const icecastXml = path.join(projectDir, 'tools', 'icecast.xml');
        spawn('cmd.exe', ['/c', 'start', '/min', 'Icecast Server', 'C:\\Program Files\\Icecast\\bin\\icecast.exe', '-c', icecastXml], {
            detached: true,
            stdio: 'ignore'
        });
        execSync('ping 127.0.0.1 -n 3 > NUL', { shell: 'cmd.exe' });
    }
} catch (e) {
    echo('⚠️ [1/4] Icecast start check notice: ' + e.message);
}

// 2. Check & Start BUTT
try {
    const taskList = execSync('tasklist /FI "IMAGENAME eq butt.exe"', { encoding: 'utf8' });
    if (taskList.includes('butt.exe')) {
        echo('✔ [2/4] BUTT Broadcaster is already running.');
    } else {
        echo('🚀 [2/4] Starting BUTT Broadcaster...');
        const buttPath = 'C:\\Users\\User\\AppData\\Local\\butt\\butt.exe';
        if (fs.existsSync(buttPath)) {
            spawn(buttPath, [], { detached: true, stdio: 'ignore' });
        } else {
            echo('⚠️ BUTT executable not found at AppData path. Please start BUTT manually if needed.');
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

async function autoPublishToSupabase(fullStreamUrl) {
    const fullWsUrl = fullStreamUrl.replace(/^http/i, 'ws').replace(/\/live\/?$/i, '/ws-live');
    try {
        echo('📡 Auto-publishing live stream + WebSocket URL to Supabase database...');

        const r1 = await fetch(`${SUPABASE_URL}/rest/v1/app_settings`, {
            method: 'POST',
            headers: {
                'apikey': SUPABASE_KEY,
                'Authorization': `Bearer ${SUPABASE_KEY}`,
                'Content-Type': 'application/json',
                'Prefer': 'resolution=merge-duplicates'
            },
            body: JSON.stringify({
                key: 'live_audio',
                value: {
                    title: 'DCLM OSUN II LIVE SANCTUARY BROADCAST',
                    isLive: true,
                    speaker: 'PASTOR W.F. KUMUYI / SANCTUARY FEED',
                    audioUrl: fullStreamUrl,
                    wsUrl: fullWsUrl,
                    updatedBy: 'Radio Studio Auto-Launcher',
                    lastUpdated: new Date().toISOString(),
                    announcement: 'DCLM Osun II Live Sanctuary Feed'
                },
                last_updated: new Date().toISOString()
            })
        });

        const r2 = await fetch(`${SUPABASE_URL}/rest/v1/app_settings`, {
            method: 'POST',
            headers: {
                'apikey': SUPABASE_KEY,
                'Authorization': `Bearer ${SUPABASE_KEY}`,
                'Content-Type': 'application/json',
                'Prefer': 'resolution=merge-duplicates'
            },
            body: JSON.stringify({
                key: 'radio_broadcast',
                value: {
                    title: 'DCLM OSUN II LIVE SANCTUARY BROADCAST',
                    speaker: 'PASTOR W.F. KUMUYI / SANCTUARY FEED',
                    audioUrl: fullStreamUrl,
                    wsUrl: fullWsUrl,
                    duration: 999999,
                    startedAt: Date.now(),
                    activeTrackId: 'live'
                },
                last_updated: new Date().toISOString()
            })
        });

        if (r1.ok && r2.ok) {
            echo('✅ LIVE STREAM URL AUTOMATICALLY SYNCED TO ALL CONNECTED DEVICES!');
        } else {
            echo(`⚠️ Supabase sync status: live_audio=${r1.status}, radio_broadcast=${r2.status}`);
        }
    } catch (err) {
        echo('⚠️ Auto-publish notice: ' + err.message);
    }
}

function handleTunnelUrl(baseUrl) {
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

    autoPublishToSupabase(fullStreamUrl);

    echo('\n============================================================');
    echo(' Leave this window open while streaming live!');
    echo('============================================================\n');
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

    // --protocol http2 uses TCP port 443 cleanly even when ISPs/OpenDNS throttle UDP QUIC
    const proc = spawn(cloudflaredPath, [
        'tunnel',
        '--protocol', 'http2',
        '--no-autoupdate',
        '--url', 'http://127.0.0.1:8001'
    ], { stdio: ['ignore', 'pipe', 'pipe'] });

    activeTunnel = proc;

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
        const match = text.match(/https:\/\/[a-zA-Z0-9-]+\.trycloudflare\.com/i);
        if (match) handleTunnelUrl(match[0]);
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
        echo(`\n⚠️ Cloudflare Tunnel exited (code ${code}). Reconnecting in 3s...`);
        capturedUrl = null;
        setTimeout(startCloudflareTunnel, 3000);
    });
}

function startBestTunnel() {
    startCloudflareTunnel();
}

startBestTunnel();

process.stdin.resume();

async function cleanShutdown() {
    if (isShuttingDown) return;
    isShuttingDown = true;
    if (cloudflareFallbackTimer) clearTimeout(cloudflareFallbackTimer);

    echo('\n🛑 Shutting down radio studio... Setting live status to OFFLINE in Supabase...');
    try {
        await fetch(`${SUPABASE_URL}/rest/v1/app_settings?key=eq.live_audio`, {
            method: 'PATCH',
            headers: {
                'apikey': SUPABASE_KEY,
                'Authorization': `Bearer ${SUPABASE_KEY}`,
                'Content-Type': 'application/json',
                'Prefer': 'return=minimal'
            },
            body: JSON.stringify({
                value: { audioUrl: '', wsUrl: '', isLive: false, announcement: 'DCLM OSUN 2 HQ Audio Feed Offline.' },
                last_updated: new Date().toISOString()
            })
        });
        await fetch(`${SUPABASE_URL}/rest/v1/app_settings?key=eq.radio_broadcast`, {
            method: 'DELETE',
            headers: {
                'apikey': SUPABASE_KEY,
                'Authorization': `Bearer ${SUPABASE_KEY}`
            }
        });
        echo('✅ Live status set to OFFLINE in Supabase.');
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
