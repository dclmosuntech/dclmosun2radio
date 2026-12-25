import net from 'net';
import http from 'http';
import os from 'os';
import path from 'path';
import fs from 'fs';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import { Mp3FrameParser, FrameBurstRing } from './tools/mp3_framer.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 8000;
const MOUNT = '/live';

// Low-latency aligned burst cushions at 64 kbps (8 KB/s):
// 12 KB (~1.5s) for HTTP progressive /live; 3 KB (~0.38s) for WebSocket /ws-live
const HTTP_BURST_BYTES = 12288;
const WS_BURST_BYTES = 3072;
const MAX_HTTP_BACKLOG = 2097152; // 2 MB dead-socket reaper
const MAX_WS_BACKLOG = 524288;    // 512 KB stalled-WS reaper

let activeSourceSocket = null;
const webListeners = new Set();
const wsListeners = new Set();
let cloudflareProc = null;
let publicHttpsStreamUrl = null;
let lastAudioAt = 0;

const mp3Parser = new Mp3FrameParser();
const httpBurst = new FrameBurstRing(HTTP_BURST_BYTES);
const wsBurst = new FrameBurstRing(WS_BURST_BYTES);

function getLocalIp() {
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                return iface.address;
            }
        }
    }
    return '127.0.0.1';
}
const localIp = getLocalIp();

// Internal HTTP + WebSocket Upgrade handler for /ws-live
const internalHttp = http.createServer((req, res) => {
    res.writeHead(404);
    res.end();
});
const wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
});

internalHttp.on('upgrade', (request, socket, head) => {
    const reqPath = (request.url || '/').split('?')[0];
    if (reqPath !== '/ws-live' && reqPath !== '/live-ws') {
        socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
        socket.destroy();
        return;
    }

    if (!activeSourceSocket) {
        socket.write('HTTP/1.1 503 Service Unavailable\r\nAccess-Control-Allow-Origin: *\r\n\r\n');
        socket.destroy();
        return;
    }

    socket.setNoDelay(true);
    socket.setKeepAlive(true, 10000);

    wss.handleUpgrade(request, socket, head, (ws) => {
        ws.isAlive = true;
        ws.on('pong', () => { ws.isAlive = true; });

        ws.send(JSON.stringify({
            type: 'meta',
            codec: 'audio/mpeg',
            lowLatency: true,
        }));

        const initialWsBurst = wsBurst.snapshot();
        if (initialWsBurst.length > 0) {
            try { ws.send(initialWsBurst, { binary: true, compress: false }); } catch (e) {}
        }

        wsListeners.add(ws);
        console.log(`[Stream Server] ⚡ WS Low-Latency listener joined! Total listeners: ${webListeners.size + wsListeners.size}`);
        ws.on('close', () => { wsListeners.delete(ws); });
        ws.on('error', () => { wsListeners.delete(ws); });
    });
});

// Keep WS sockets alive through mobile NAT & tunnel proxies
setInterval(() => {
    for (const ws of wsListeners) {
        if (!ws.isAlive) {
            wsListeners.delete(ws);
            try { ws.terminate(); } catch (e) {}
            continue;
        }
        ws.isAlive = false;
        try { ws.ping(); } catch (e) {}
    }
}, 10000);

function emitAudioBuffer(alignedChunk) {
    if (!alignedChunk || alignedChunk.length === 0) return;

    lastAudioAt = Date.now();
    httpBurst.push(alignedChunk);
    wsBurst.push(alignedChunk);

    for (const listener of webListeners) {
        try {
            if (listener.destroyed || !listener.writable) {
                webListeners.delete(listener);
                continue;
            }
            if (listener.writableLength && listener.writableLength > MAX_HTTP_BACKLOG) {
                console.warn('[Stream Server] HTTP listener socket stalled (>2MB backlog). Terminating stale socket.');
                try { listener.destroy(); } catch (e) {}
                webListeners.delete(listener);
                continue;
            }
            listener.write(alignedChunk);
        } catch (e) {
            webListeners.delete(listener);
        }
    }

    for (const ws of wsListeners) {
        try {
            if (ws.readyState !== 1) {
                wsListeners.delete(ws);
                continue;
            }
            if (ws.bufferedAmount > MAX_WS_BACKLOG) {
                console.warn('[Stream Server] WS listener stalled (>512KB backlog). Cycling socket.');
                wsListeners.delete(ws);
                try { ws.close(4008, 'Backpressure reconnect'); } catch (e) {}
                continue;
            }
            ws.send(alignedChunk, { binary: true, compress: false });
        } catch (e) {
            wsListeners.delete(ws);
        }
    }
}

let nonMp3ByteFallback = 0;

function broadcastAudio(chunk) {
    const aligned = mp3Parser.push(chunk);
    if (aligned) {
        nonMp3ByteFallback = 0;
        emitAudioBuffer(aligned);
    } else {
        nonMp3ByteFallback += chunk.length;
        if (nonMp3ByteFallback > 16384 && mp3Parser.pending.length > 0) {
            const raw = mp3Parser.pending;
            mp3Parser.reset();
            nonMp3ByteFallback = 0;
            emitAudioBuffer(raw);
        }
    }
}

// Create raw TCP server handling BUTT (SOURCE/PUT), Web Browsers (GET /live, /status), and WS Upgrades (/ws-live)
const server = net.createServer((socket) => {
    socket.setNoDelay(true);
    socket.setKeepAlive(true, 10000);

    let isSource = false;
    let isListener = false;
    let buffer = Buffer.alloc(0);
    let headersParsed = false;

    const onData = (chunk) => {
        if (!headersParsed) {
            buffer = Buffer.concat([buffer, chunk]);
            const headerEndIndex = buffer.indexOf('\r\n\r\n');
            if (headerEndIndex === -1) return;

            const headerString = buffer.slice(0, headerEndIndex).toString('utf-8');
            const [requestLine] = headerString.split('\r\n');
            const [method, requestPath] = (requestLine || '').split(' ');

            headersParsed = true;
            const remainingData = buffer.slice(headerEndIndex + 4);

            // ── 0. WebSocket Upgrade Dispatch (/ws-live) ──
            if (headerString.toLowerCase().includes('upgrade: websocket')) {
                socket.pause();
                socket.off('data', onData);
                socket.off('close', onClose);
                socket.off('error', onError);
                internalHttp.emit('connection', socket);
                socket.unshift(buffer);
                socket.resume();
                return;
            }

            console.log(`[Stream Server] 📡 Incoming request: ${method} ${requestPath}`);

            // ── 1. BUTT Broadcast Source (SOURCE or PUT) ──
            if (method === 'SOURCE' || method === 'PUT') {
                isSource = true;
                socket.setNoDelay(true);
                console.log(`[Stream Server] 🎙️ BUTT Encoder CONNECTED (Studio Live)!`);

                if (activeSourceSocket && activeSourceSocket !== socket) {
                    try { activeSourceSocket.destroy(); } catch (e) {}
                }
                activeSourceSocket = socket;
                mp3Parser.reset();
                httpBurst.clear();
                wsBurst.clear();
                nonMp3ByteFallback = 0;

                socket.write('HTTP/1.0 200 OK\r\n\r\n');
                console.log(`[Stream Server] 🔴 BROADCAST IS ON AIR (Low-Latency Frame Aligned)!`);

                if (remainingData.length > 0) {
                    broadcastAudio(remainingData);
                }
                return;
            }

            // ── 2. Web Browser Listener or Control API (GET / HEAD / OPTIONS) ──
            if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
                const cleanPath = (requestPath || '/').split('?')[0];

                if (method === 'OPTIONS') {
                    socket.write(
                        'HTTP/1.1 200 OK\r\n' +
                        'Access-Control-Allow-Origin: *\r\n' +
                        'Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n' +
                        'Access-Control-Allow-Headers: *\r\n\r\n'
                    );
                    socket.end();
                    return;
                }

                if (method === 'HEAD') {
                    if (cleanPath === '/live' || cleanPath === '/stream') {
                        const code = activeSourceSocket ? '200 OK' : '503 Service Unavailable';
                        socket.write(
                            `HTTP/1.1 ${code}\r\n` +
                            'Content-Type: audio/mpeg\r\n' +
                            'Access-Control-Allow-Origin: *\r\n' +
                            'Cache-Control: no-cache, no-store, must-revalidate, max-age=0, no-transform\r\n' +
                            'Connection: keep-alive\r\n\r\n'
                        );
                        socket.end();
                        return;
                    }
                    if (cleanPath === '/status' || cleanPath === '/stats' || cleanPath === '/status-json.xsl') {
                        socket.write(
                            'HTTP/1.1 200 OK\r\n' +
                            'Content-Type: application/json\r\n' +
                            'Access-Control-Allow-Origin: *\r\n\r\n'
                        );
                        socket.end();
                        return;
                    }
                    socket.write('HTTP/1.0 404 Not Found\r\n\r\n');
                    socket.end();
                    return;
                }

                if (cleanPath === '/status' || cleanPath === '/stats' || cleanPath === '/status-json.xsl') {
                    const json = JSON.stringify({
                        status: activeSourceSocket ? 'ONLINE' : 'STANDBY',
                        mount: MOUNT,
                        listeners: webListeners.size + wsListeners.size,
                        httpListeners: webListeners.size,
                        wsListeners: wsListeners.size,
                        wsSupported: true,
                        lastAudioAgeMs: lastAudioAt ? Date.now() - lastAudioAt : null,
                        localUrl: `http://localhost:${PORT}${MOUNT}`,
                        networkUrl: `http://${localIp}:${PORT}${MOUNT}`,
                        publicUrl: publicHttpsStreamUrl || `http://localhost:${PORT}${MOUNT}`,
                        publicHttpsUrl: publicHttpsStreamUrl || null
                    }, null, 2);
                    socket.write(
                        'HTTP/1.1 200 OK\r\n' +
                        'Content-Type: application/json\r\n' +
                        'Access-Control-Allow-Origin: *\r\n' +
                        'Cache-Control: no-cache, no-store, max-age=0\r\n' +
                        `Content-Length: ${Buffer.byteLength(json)}\r\n\r\n` +
                        json
                    );
                    socket.end();
                    return;
                }

                if (cleanPath === '/api/launch-studio' || cleanPath === '/api/launch-butt') {
                    launchButtStudio();
                    const json = JSON.stringify({
                        success: true,
                        serverStatus: activeSourceSocket ? 'ONLINE' : 'STANDBY',
                        streamUrl: `http://localhost:${PORT}${MOUNT}`,
                        lanStreamUrl: `http://${localIp}:${PORT}${MOUNT}`,
                        publicHttpsUrl: publicHttpsStreamUrl || null,
                        message: "BUTT studio launched successfully!"
                    });
                    socket.write(
                        'HTTP/1.1 200 OK\r\n' +
                        'Content-Type: application/json\r\n' +
                        'Access-Control-Allow-Origin: *\r\n' +
                        `Content-Length: ${Buffer.byteLength(json)}\r\n\r\n` +
                        json
                    );
                    socket.end();
                    return;
                }

                if (cleanPath !== '/live' && cleanPath !== '/live/' && cleanPath !== '/stream') {
                    socket.write('HTTP/1.0 404 Not Found\r\n\r\n');
                    socket.end();
                    return;
                }

                if (!activeSourceSocket) {
                    socket.write(
                        'HTTP/1.1 503 Service Unavailable\r\n' +
                        'Access-Control-Allow-Origin: *\r\n' +
                        'Cache-Control: no-cache, no-store, max-age=0\r\n' +
                        'Retry-After: 2\r\n\r\n' +
                        'Live stream standby.'
                    );
                    socket.end();
                    return;
                }

                // Streaming HTTP Audio Listener (/live or /stream)
                isListener = true;
                socket.setNoDelay(true);

                socket.write(
                    'HTTP/1.0 200 OK\r\n' +
                    'Content-Type: audio/mpeg\r\n' +
                    'Access-Control-Allow-Origin: *\r\n' +
                    'Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n' +
                    'Access-Control-Allow-Headers: *\r\n' +
                    'Cache-Control: no-cache, no-store, must-revalidate, max-age=0, no-transform\r\n' +
                    'Pragma: no-cache\r\n' +
                    'Expires: 0\r\n' +
                    'X-Accel-Buffering: no\r\n' +
                    'X-Content-Type-Options: nosniff\r\n' +
                    'icy-name: DCLM OSUN 2 RADIO\r\n' +
                    'icy-genre: Gospel\r\n' +
                    'icy-br: 64\r\n' +
                    'icy-pub: 1\r\n' +
                    'Connection: close\r\n\r\n'
                );

                const initialHttpBurst = httpBurst.snapshot();
                if (initialHttpBurst.length > 0) {
                    try { socket.write(initialHttpBurst); } catch (e) {}
                }

                webListeners.add(socket);
                console.log(`[Stream Server] 🎧 HTTP Listener connected! Total listeners: ${webListeners.size + wsListeners.size}`);
                return;
            }

            socket.write('HTTP/1.0 404 Not Found\r\n\r\n');
            socket.end();
        } else {
            if (isSource) {
                broadcastAudio(chunk);
            }
        }
    };

    const onClose = () => {
        if (isSource) {
            console.log('[Stream Server] ⏹️ BUTT Encoder disconnected.');
            if (activeSourceSocket === socket) {
                activeSourceSocket = null;
                httpBurst.clear();
                wsBurst.clear();
                for (const listener of webListeners) {
                    try { listener.end(); } catch (e) {}
                }
                webListeners.clear();
                for (const ws of wsListeners) {
                    try { ws.close(1001, 'Broadcast offline'); } catch (e) {}
                }
                wsListeners.clear();
            }
        }
        if (isListener) {
            webListeners.delete(socket);
            console.log(`[Stream Server] Listener disconnected. Total active: ${webListeners.size + wsListeners.size}`);
        }
    };

    const onError = (err) => {
        if (isSource) {
            console.warn('[Stream Server] Source socket notice:', err.message);
            if (activeSourceSocket === socket) activeSourceSocket = null;
        } else {
            webListeners.delete(socket);
        }
    };

    socket.on('data', onData);
    socket.on('close', onClose);
    socket.on('error', onError);
});

process.on('uncaughtException', (err) => {
    console.warn('[Stream Server] Caught unhandled exception:', err.message);
});

process.on('unhandledRejection', (reason) => {
    console.warn('[Stream Server] Caught unhandled rejection:', reason);
});

function launchButtStudio() {
    const buttPath = path.join(process.env.LOCALAPPDATA || 'C:\\Users\\User\\AppData\\Local', 'butt', 'butt.exe');
    try {
        const child = spawn(buttPath, [], {
            detached: true,
            stdio: 'ignore',
            cwd: path.dirname(buttPath)
        });
        child.unref();
        console.log("[Stream Server] 🚀 BUTT Studio process triggered.");
    } catch (e) {
        console.warn("[Stream Server] Launch BUTT notice:", e.message);
    }
}

function copyToClipboard(text) {
    if (process.platform === 'win32') {
        try {
            const ps = spawn('powershell', [
                '-NoProfile',
                '-ExecutionPolicy', 'Bypass',
                '-Command', `Set-Clipboard -Value '${text}'`
            ]);
            ps.on('error', () => {});
        } catch (e) {}
    }
}

let isShuttingDown = false;

function startCloudflareTunnel() {
    if (isShuttingDown) return;
    const cloudflaredExe = path.join(__dirname, 'tools', 'cloudflared.exe');
    if (!fs.existsSync(cloudflaredExe)) {
        console.log(`[Stream Server] ℹ️ Cloudflare Tunnel binary not found at: ${cloudflaredExe}`);
        return;
    }

    console.log(`[Stream Server] 🔒 Launching Cloudflare HTTP/2 Tunnel for secure HTTPS + WSS streaming...`);

    try {
        cloudflareProc = spawn(cloudflaredExe, [
            'tunnel',
            '--protocol', 'http2',
            '--no-autoupdate',
            '--url', `http://127.0.0.1:${PORT}`
        ], {
            stdio: ['ignore', 'pipe', 'pipe']
        });

        const handleTunnelOutput = (data) => {
            const text = data.toString();
            const match = text.match(/https:\/\/[a-zA-Z0-9-]+\.trycloudflare\.com/);
            if (match && !publicHttpsStreamUrl) {
                publicHttpsStreamUrl = `${match[0]}${MOUNT}`;
                const urlFile = path.join(__dirname, 'tools', 'stream_url.txt');
                try { fs.writeFileSync(urlFile, publicHttpsStreamUrl, 'utf8'); } catch (e) {}

                copyToClipboard(publicHttpsStreamUrl);

                console.log(`\n========================================================`);
                console.log(`🔒 SECURE HTTPS + WSS STREAM ACTIVE (Vercel & Worldwide):`);
                console.log(`   HTTP : ${publicHttpsStreamUrl}`);
                console.log(`   WSS  : ${match[0].replace(/^http/, 'ws')}/ws-live`);
                console.log(`📋 (COPIED TO YOUR CLIPBOARD!)`);
                console.log(`👉 Paste into Admin Console "Audio Stream URL" & Go Live!`);
                console.log(`========================================================\n`);
            }
        };

        cloudflareProc.stdout.on('data', handleTunnelOutput);
        cloudflareProc.stderr.on('data', handleTunnelOutput);

        cloudflareProc.on('close', (code) => {
            console.log(`[Stream Server] Cloudflare tunnel closed (code: ${code}).`);
            cloudflareProc = null;
            publicHttpsStreamUrl = null;
            if (!isShuttingDown) {
                console.log(`[Stream Server] 🔄 Re-establishing Cloudflare tunnel in 3 seconds...`);
                setTimeout(startCloudflareTunnel, 3000);
            }
        });

        cloudflareProc.on('error', (err) => {
            console.warn(`[Stream Server] Cloudflare tunnel notice:`, err.message);
        });
    } catch (e) {
        console.warn(`[Stream Server] Could not launch Cloudflare tunnel:`, e.message);
    }
}

function cleanup() {
    isShuttingDown = true;
    if (cloudflareProc) {
        try {
            if (process.platform === 'win32') {
                spawn('taskkill', ['/F', '/T', '/PID', cloudflareProc.pid]);
            } else {
                cloudflareProc.kill('SIGKILL');
            }
        } catch (e) {}
        cloudflareProc = null;
    }
}

process.on('exit', cleanup);
process.on('SIGINT', () => { cleanup(); process.exit(0); });
process.on('SIGTERM', () => { cleanup(); process.exit(0); });

server.listen(PORT, '0.0.0.0', () => {
    console.log(`\n========================================================`);
    console.log(`📻 DCLM OSUN II — ULTRA-LOW LATENCY STREAMING SERVER`);
    console.log(`========================================================`);
    console.log(`📡 Port:            ${PORT}`);
    console.log(`📍 HTTP Mount:      http://localhost:${PORT}${MOUNT}`);
    console.log(`⚡ WS Low-Latency:  ws://localhost:${PORT}/ws-live`);
    console.log(`🌐 Network Stream:  http://${localIp}:${PORT}${MOUNT}`);
    console.log(`========================================================\n`);

    startCloudflareTunnel();
});
