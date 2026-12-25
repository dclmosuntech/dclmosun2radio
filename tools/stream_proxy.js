/**
 * DCLM OSUN II - Ultra-Low Latency Stream Proxy & WebSocket Relay
 * Sits between Cloudflare Tunnel / Public Edge and Icecast (127.0.0.1:8000/live).
 * - Maintains one shared Icecast upstream relay for 0ms listener startup
 * - Aligns MP3 chunks on exact MPEG frame boundaries via Mp3FrameParser
 * - Serves both HTTP /live (~1.5s frame-aligned burst) and WebSocket /ws-live (~0.4s sub-second latency)
 */
import http from 'http';
import { WebSocketServer } from 'ws';
import { Mp3FrameParser, FrameBurstRing } from './mp3_framer.js';
import { HlsAudioSegmenter } from './hls_muxer.js';

const ICECAST_HOST = '127.0.0.1';
const ICECAST_PORT = 8000;
const PROXY_PORT = 8001;

// Tuned at 64 kbps (8 KB/s): 6 KB = ~0.75s HTTP startup cushion; 2 KB = ~0.25s WebSocket sub-second startup
const HTTP_BURST_BYTES = 6144;
const WS_BURST_BYTES = 2048;
const MAX_HTTP_BACKLOG = 131072; // 128 KB (~16s) tolerance before dropping stalled HTTP socket
const MAX_WS_BACKLOG = 65536;    // 64 KB (~8s) tolerance before cycling stalled WS client

const httpListeners = new Set();
const wsListeners = new Set();

const mp3Parser = new Mp3FrameParser();
const httpBurst = new FrameBurstRing(HTTP_BURST_BYTES);
const wsBurst = new FrameBurstRing(WS_BURST_BYTES);
const hlsSegmenter = new HlsAudioSegmenter({ targetSec: 0.75, maxRetained: 16, playlistWindow: 3 });

let upstreamActive = false;
let upstreamContentType = 'audio/mpeg';
let upstreamReq = null;
let reconnectTimer = null;
let lastStatusLog = null;
let lastAudioAt = 0;

function logStateOnce(state, message) {
    if (lastStatusLog !== state) {
        lastStatusLog = state;
        console.log(message);
    }
}

function broadcastAudioBuffer(alignedChunk) {
    if (!alignedChunk || alignedChunk.length === 0) return;

    lastAudioAt = Date.now();
    httpBurst.push(alignedChunk);
    wsBurst.push(alignedChunk);
    if (upstreamContentType.toLowerCase().includes('mpeg') || upstreamContentType.toLowerCase().includes('mp3')) {
        hlsSegmenter.pushAlignedBuffer(alignedChunk);
    }

    for (const res of httpListeners) {
        try {
            if (res.writableEnded || res.destroyed) {
                httpListeners.delete(res);
                continue;
            }
            if (res.socket && res.socket.writableLength > MAX_HTTP_BACKLOG) {
                console.warn('[Proxy] Reaping unresponsive HTTP listener (>2MB backlog).');
                httpListeners.delete(res);
                try { res.destroy(); } catch (e) {}
                continue;
            }
            res.write(alignedChunk);
        } catch (e) {
            httpListeners.delete(res);
        }
    }

    for (const ws of wsListeners) {
        try {
            if (ws.readyState !== 1) {
                wsListeners.delete(ws);
                continue;
            }
            if (ws.bufferedAmount > MAX_WS_BACKLOG) {
                console.warn('[Proxy] Cycling severely stalled WS listener (>512KB backlog).');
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

function scheduleUpstreamConnect(delayMs = 1000) {
    if (reconnectTimer) return;
    reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connectToIcecastUpstream();
    }, delayMs);
}

function connectToIcecastUpstream() {
    if (upstreamReq) return;

    const options = {
        hostname: ICECAST_HOST,
        port: ICECAST_PORT,
        path: '/live',
        method: 'GET',
        headers: {
            'Icy-MetaData': '0',
            'User-Agent': 'DCLM-LowLatencyProxy/2.0',
        },
    };

    const req = http.request(options, (res) => {
        if (res.socket) {
            res.socket.setNoDelay(true);
            res.socket.setKeepAlive(true, 10000);
        }

        if (res.statusCode !== 200) {
            res.resume();
            upstreamReq = null;
            upstreamActive = false;
            logStateOnce('standby', `[StreamProxy] Icecast standby (HTTP ${res.statusCode}). Waiting for BUTT broadcast...`);
            scheduleUpstreamConnect(1200);
            return;
        }

        upstreamContentType = res.headers['content-type'] || 'audio/mpeg';
        upstreamActive = true;
        mp3Parser.reset();
        httpBurst.clear();
        wsBurst.clear();
        hlsSegmenter.reset();
        logStateOnce('online', `[StreamProxy] 🔴 Connected to Icecast /live (${upstreamContentType}). Low-latency WS + HLS + HTTP relay active.`);

        const isMp3 = upstreamContentType.toLowerCase().includes('mpeg') || upstreamContentType.toLowerCase().includes('mp3');
        let rawBytesWithoutSync = 0;

        res.on('data', (chunk) => {
            if (!isMp3) {
                broadcastAudioBuffer(chunk);
                return;
            }

            const aligned = mp3Parser.push(chunk);
            if (aligned) {
                rawBytesWithoutSync = 0;
                broadcastAudioBuffer(aligned);
            } else {
                rawBytesWithoutSync += chunk.length;
                // Safety fallback if upstream sends unexpected codec bytes
                if (rawBytesWithoutSync > 16384 && mp3Parser.pending.length > 0) {
                    const passthrough = mp3Parser.pending;
                    mp3Parser.reset();
                    rawBytesWithoutSync = 0;
                    broadcastAudioBuffer(passthrough);
                }
            }
        });

        const handleEnd = (reason) => {
            if (upstreamReq !== req) return;
            upstreamReq = null;
            upstreamActive = false;
            httpBurst.clear();
            wsBurst.clear();
            hlsSegmenter.reset();
            logStateOnce('ended', `[StreamProxy] Upstream /live ${reason}. Closing current listeners & monitoring standby...`);

            for (const clientRes of httpListeners) {
                try { clientRes.end(); } catch (e) {}
            }
            httpListeners.clear();

            for (const ws of wsListeners) {
                try { ws.close(1001, 'Broadcast offline'); } catch (e) {}
            }
            wsListeners.clear();

            scheduleUpstreamConnect(1000);
        };

        res.on('end', () => handleEnd('ended'));
        res.on('close', () => handleEnd('closed'));
        res.on('error', (err) => handleEnd(`error: ${err.message}`));
    });

    req.on('error', (err) => {
        if (upstreamReq === req) upstreamReq = null;
        upstreamActive = false;
        logStateOnce('waiting-icecast', `[StreamProxy] Waiting for Icecast on ${ICECAST_HOST}:${ICECAST_PORT} (${err.code || err.message})...`);
        scheduleUpstreamConnect(1500);
    });

    upstreamReq = req;
    req.end();
}

const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Range, Accept, Icy-MetaData, Content-Type');
    res.setHeader('Access-Control-Expose-Headers', '*');

    if (req.socket) {
        req.socket.setNoDelay(true);
        req.socket.setKeepAlive(true, 10000);
    }

    if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
    }

    const reqPath = (req.url || '/').split('?')[0];

    if (reqPath === '/status' || reqPath === '/stats' || reqPath === '/status-json.xsl') {
        const body = JSON.stringify({
            status: upstreamActive ? 'ONLINE' : 'STANDBY',
            contentType: upstreamContentType,
            listeners: httpListeners.size + wsListeners.size,
            httpListeners: httpListeners.size,
            wsListeners: wsListeners.size,
            lastAudioAgeMs: lastAudioAt ? Date.now() - lastAudioAt : null,
            wsSupported: true,
            hlsSupported: true,
            hlsReady: hlsSegmenter.isReady(),
        });
        res.writeHead(200, {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-cache, no-store, max-age=0',
        });
        res.end(req.method === 'HEAD' ? undefined : body);
        return;
    }

    if (reqPath === '/live.m3u8') {
        const playlist = upstreamActive ? hlsSegmenter.getPlaylist() : null;
        if (!playlist) {
            res.writeHead(503, {
                'Content-Type': 'text/plain',
                'Cache-Control': 'no-cache, no-store, must-revalidate, max-age=0',
                'Retry-After': '1',
            });
            res.end(upstreamActive ? 'Preparing HLS audio segments...' : 'Live audio stream offline.');
            return;
        }
        const m3u8Buf = Buffer.from(playlist, 'utf8');
        res.writeHead(200, {
            'Content-Type': 'application/vnd.apple.mpegurl',
            'Content-Length': String(m3u8Buf.length),
            'Cache-Control': 'no-cache, no-store, must-revalidate, max-age=0',
        });
        res.end(req.method === 'HEAD' ? undefined : m3u8Buf);
        return;
    }

    if (reqPath.startsWith('/hls/')) {
        const segFile = reqPath.slice('/hls/'.length);
        const segBuf = hlsSegmenter.getSegment(segFile);
        if (!segBuf) {
            res.writeHead(404, {
                'Content-Type': 'text/plain',
                'Cache-Control': 'no-cache, no-store, max-age=0',
            });
            res.end('HLS segment expired or not found.');
            return;
        }
        res.writeHead(200, {
            'Content-Type': 'video/mp2t',
            'Content-Length': String(segBuf.length),
            'Cache-Control': 'public, max-age=30',
        });
        res.end(req.method === 'HEAD' ? undefined : segBuf);
        return;
    }

    if (reqPath !== '/live' && reqPath !== '/live/' && reqPath !== '/stream') {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not found. Use /live, /live.m3u8, or wss /ws-live for the audio stream.');
        return;
    }

    if (req.method === 'HEAD') {
        res.writeHead(upstreamActive ? 200 : 503, {
            'Content-Type': upstreamContentType,
            'Accept-Ranges': 'none',
            'Cache-Control': 'no-cache, no-store, must-revalidate, max-age=0, no-transform',
        });
        res.end();
        return;
    }

    if (!upstreamActive) {
        res.writeHead(503, {
            'Content-Type': 'text/plain',
            'Cache-Control': 'no-cache, no-store, must-revalidate, max-age=0, no-transform',
            'Retry-After': '2',
        });
        res.end('Live audio stream not currently active or broadcasting.');
        return;
    }

    // Content-Length + Accept-Ranges:none prevents Cloudflare Quick Tunnels from buffering infinite chunked streams while telling browsers not to seek.
    res.writeHead(200, {
        'Content-Type': upstreamContentType,
        'Content-Length': '2147483647',
        'Accept-Ranges': 'none',
        'Cache-Control': 'no-cache, no-store, must-revalidate, max-age=0, no-transform',
        'Pragma': 'no-cache',
        'Expires': '0',
        'X-Accel-Buffering': 'no',
        'X-Content-Type-Options': 'nosniff',
        'bypass-tunnel-reminder': '1',
    });
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    const initialBurst = httpBurst.snapshot();
    if (initialBurst.length > 0) {
        try { res.write(initialBurst); } catch (e) {}
    }

    httpListeners.add(res);
    req.on('close', () => {
        httpListeners.delete(res);
    });
    res.on('error', () => {
        httpListeners.delete(res);
    });
});

// WebSocket server for sub-second MSE live audio streaming (/ws-live)
const wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false, // Never compress pre-compressed MP3 frames
});

server.on('upgrade', (request, socket, head) => {
    const reqPath = (request.url || '/').split('?')[0];
    if (reqPath !== '/ws-live' && reqPath !== '/live-ws') {
        socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
        socket.destroy();
        return;
    }

    if (!upstreamActive) {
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
            codec: upstreamContentType,
            lowLatency: true,
        }));

        const initialWsBurst = wsBurst.snapshot();
        if (initialWsBurst.length > 0) {
            try { ws.send(initialWsBurst, { binary: true, compress: false }); } catch (e) {}
        }

        wsListeners.add(ws);
        ws.on('close', () => wsListeners.delete(ws));
        ws.on('error', () => wsListeners.delete(ws));
    });
});

// Keep WS connections alive across Cloudflare / carrier NAT timeouts
const wsHeartbeat = setInterval(() => {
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

server.listen(PROXY_PORT, '0.0.0.0', () => {
    console.log(`[StreamProxy] HTTP Stream : http://127.0.0.1:${PROXY_PORT}/live`);
    console.log(`[StreamProxy] WS Low-Lat  : ws://127.0.0.1:${PROXY_PORT}/ws-live`);
    console.log(`[StreamProxy] Icecast Src : http://${ICECAST_HOST}:${ICECAST_PORT}/live`);
    connectToIcecastUpstream();
});

server.on('error', (err) => {
    console.error('[StreamProxy] Server error:', err.message);
    clearInterval(wsHeartbeat);
    process.exit(1);
});
