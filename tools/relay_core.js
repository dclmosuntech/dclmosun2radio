/**
 * DCLM OSUN II — Shared Ultra-Low-Latency Broadcast Relay Core
 * Powers both local Icecast relay (tools/stream_proxy.js) and the Render cloud relay (tools/cloud_relay.js).
 * Accepts audio from either Icecast HTTP pull or authenticated Admin Browser WebSocket (/ws-ingest),
 * aligns frames on exact MPEG boundaries, and fans out via HTTP /live, HLS /live.m3u8, and WebSocket /ws-live.
 */
import http from 'http';
import { WebSocketServer } from 'ws';
import { Mp3FrameParser, FrameBurstRing, parseMp3FrameHeader } from './mp3_framer.js';
import { HlsAudioSegmenter } from './hls_muxer.js';

const DEFAULT_SUPABASE_URL = 'https://tllrbrrvhslwcqioguxy.supabase.co';
const DEFAULT_SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRsbHJicnJ2aHNsd2NxaW9ndXh5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEzODY0MzgsImV4cCI6MjA5Njk2MjQzOH0.qSPUCzF-sSEpDQhxrlR6oE0aHk9r9gbKI27B9NsCxCE';

const HTTP_BURST_BYTES = 24576;
const WS_BURST_BYTES = 6144;
const MAX_HTTP_BACKLOG = 262144;
const MAX_WS_BACKLOG = 131072;
const INGRESS_WINDOW_MS = 5000;
const DROP_WINDOW_MS = 60000;

export function createBroadcastRelay({
    port = 8001,
    serviceLabel = 'DCLM Broadcast Relay',
    enableIcecastUpstream = false,
    enableBrowserIngest = true,
    icecastHost = '127.0.0.1',
    icecastPort = 8000,
    supabaseUrl = process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL,
    supabaseKey = process.env.SUPABASE_ANON_KEY || DEFAULT_SUPABASE_KEY,
    studioIngestKey = process.env.STUDIO_INGEST_KEY || '',
    skipIngestAuth = process.env.SKIP_INGEST_AUTH === '1',
} = {}) {
    const httpListeners = new Set();
    const wsListeners = new Set();

    const mp3Parser = new Mp3FrameParser();
    const httpBurst = new FrameBurstRing(HTTP_BURST_BYTES);
    const wsBurst = new FrameBurstRing(WS_BURST_BYTES);
    const hlsSegmenter = new HlsAudioSegmenter({ targetSec: 2.0, maxRetained: 24, playlistWindow: 5 });

    let upstreamActive = false;
    let upstreamSource = 'standby'; // 'icecast' | 'browser-studio' | 'standby'
    let upstreamHostLabel = '';
    let upstreamContentType = 'audio/mpeg';
    let upstreamReq = null;
    let reconnectTimer = null;
    let lastStatusLog = null;
    let lastAudioAt = 0;
    let upstreamStartedAt = 0;
    let upstreamDrops = 0;
    let totalBytesIn = 0;
    let streamMeta = { bitrateKbps: 0, sampleRate: 0, channels: 0, codec: 'MP3' };

    let activeIngestWs = null;
    let ingestGraceTimer = null;
    let ingestTelemetryTimer = null;

    const ingressSamples = [];
    const recentDropEvents = [];
    const verifiedAdminCache = new Map();

    function logStateOnce(state, message) {
        if (lastStatusLog !== state) {
            lastStatusLog = state;
            console.log(message);
        }
    }

    function recordIngressSample(bytes) {
        const now = Date.now();
        totalBytesIn += bytes;
        ingressSamples.push({ ts: now, bytes });
        const cutoff = now - INGRESS_WINDOW_MS;
        while (ingressSamples.length > 0 && ingressSamples[0].ts < cutoff) {
            ingressSamples.shift();
        }
    }

    function recordDropEvent() {
        const now = Date.now();
        recentDropEvents.push(now);
        const cutoff = now - DROP_WINDOW_MS;
        while (recentDropEvents.length > 0 && recentDropEvents[0] < cutoff) {
            recentDropEvents.shift();
        }
    }

    function getTelemetrySnapshot() {
        const now = Date.now();
        const ingressCutoff = now - INGRESS_WINDOW_MS;
        while (ingressSamples.length > 0 && ingressSamples[0].ts < ingressCutoff) {
            ingressSamples.shift();
        }
        const dropCutoff = now - DROP_WINDOW_MS;
        while (recentDropEvents.length > 0 && recentDropEvents[0] < dropCutoff) {
            recentDropEvents.shift();
        }

        const windowBytes = ingressSamples.reduce((sum, s) => sum + s.bytes, 0);
        const oldestTs = ingressSamples.length > 0 ? ingressSamples[0].ts : now;
        const elapsedSec = Math.max(0.5, (now - oldestTs) / 1000);
        const bytesPerSec = upstreamActive && ingressSamples.length > 0 ? Math.round(windowBytes / elapsedSec) : 0;
        const measuredKbps = upstreamActive && ingressSamples.length > 0 ? Number(((bytesPerSec * 8) / 1000).toFixed(1)) : 0;
        const lastAudioAgeMs = lastAudioAt ? Math.max(0, now - lastAudioAt) : null;
        const uptimeSec = upstreamActive && upstreamStartedAt ? Math.max(0, Math.floor((now - upstreamStartedAt) / 1000)) : 0;

        let health = 'offline';
        let healthReason = enableIcecastUpstream
            ? 'Standby — waiting for Browser Studio or BUTT encoder connection'
            : 'Standby — ready for Admin Browser Studio to go live';

        if (upstreamActive) {
            if (lastAudioAgeMs === null || lastAudioAgeMs > 4000) {
                health = 'critical';
                healthReason = lastAudioAgeMs === null
                    ? 'Studio connected but no audio frames received yet'
                    : `Not receiving enough audio data (${(lastAudioAgeMs / 1000).toFixed(1)}s silence)`;
            } else if (lastAudioAgeMs > 1800) {
                health = 'weak';
                healthReason = `Weak feed — packet jitter (${lastAudioAgeMs}ms gap)`;
            } else if (streamMeta.bitrateKbps > 0 && uptimeSec >= 6 && measuredKbps < streamMeta.bitrateKbps * 0.65) {
                health = 'weak';
                healthReason = `Low incoming bitrate (${measuredKbps} kbps vs ${streamMeta.bitrateKbps} kbps target)`;
            } else if (recentDropEvents.length >= 3) {
                health = 'good';
                healthReason = `Upstream healthy (${recentDropEvents.length} slow listener sockets cycled in last 60s)`;
            } else {
                health = 'excellent';
                healthReason = 'Stream ingress steady & healthy';
            }
        }

        return {
            service: serviceLabel,
            status: upstreamActive ? 'ONLINE' : 'STANDBY',
            sourceMode: upstreamSource,
            hostName: upstreamHostLabel || undefined,
            contentType: upstreamContentType,
            codec: streamMeta.codec,
            bitrateKbps: streamMeta.bitrateKbps || 0,
            measuredKbps,
            bytesPerSec,
            sampleRate: streamMeta.sampleRate || 0,
            channels: streamMeta.channels || 0,
            upstreamStartedAt: upstreamStartedAt || null,
            uptimeSec,
            lastAudioAgeMs,
            listeners: httpListeners.size + wsListeners.size,
            httpListeners: httpListeners.size,
            wsListeners: wsListeners.size,
            recentDrops: recentDropEvents.length,
            upstreamDrops,
            totalBytesIn,
            wsSupported: true,
            hlsSupported: true,
            browserIngestSupported: enableBrowserIngest,
            hlsReady: hlsSegmenter.isReady(),
            health,
            healthReason,
        };
    }

    function broadcastAudioBuffer(alignedChunk) {
        if (!alignedChunk || alignedChunk.length === 0) return;

        lastAudioAt = Date.now();
        recordIngressSample(alignedChunk.length);

        const frameInfo = parseMp3FrameHeader(alignedChunk, 0);
        if (frameInfo) {
            streamMeta.bitrateKbps = frameInfo.bitrateKbps;
            streamMeta.sampleRate = frameInfo.sampleRate;
            streamMeta.channels = frameInfo.channels;
            streamMeta.codec = 'MP3';
        }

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
                    console.warn('[Relay] Reaping unresponsive HTTP listener (>256KB backlog).');
                    recordDropEvent();
                    httpListeners.delete(res);
                    try { res.destroy(); } catch (_) {}
                    continue;
                }
                res.write(alignedChunk);
            } catch (_) {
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
                    console.warn('[Relay] Cycling severely stalled WS listener (>128KB backlog).');
                    recordDropEvent();
                    wsListeners.delete(ws);
                    try { ws.close(4008, 'Backpressure reconnect'); } catch (_) {}
                    continue;
                }
                ws.send(alignedChunk, { binary: true, compress: false });
            } catch (_) {
                wsListeners.delete(ws);
            }
        }
    }

    function teardownUpstreamListeners(reason) {
        upstreamActive = false;
        upstreamSource = 'standby';
        upstreamHostLabel = '';
        upstreamStartedAt = 0;
        upstreamDrops += 1;
        httpBurst.clear();
        wsBurst.clear();
        hlsSegmenter.reset();
        logStateOnce('ended', `[Relay] Upstream ended (${reason}). Closing listener sockets & standby...`);

        for (const clientRes of httpListeners) {
            try { clientRes.end(); } catch (_) {}
        }
        httpListeners.clear();

        for (const ws of wsListeners) {
            try { ws.close(1001, 'Broadcast offline'); } catch (_) {}
        }
        wsListeners.clear();
    }

    function beginNewUpstreamSession(sourceMode, hostLabel, initialMeta = {}) {
        upstreamContentType = 'audio/mpeg';
        upstreamActive = true;
        upstreamSource = sourceMode;
        upstreamHostLabel = hostLabel || '';
        upstreamStartedAt = Date.now();
        lastAudioAt = 0;
        totalBytesIn = 0;
        ingressSamples.length = 0;
        streamMeta = {
            bitrateKbps: Number(initialMeta.bitrateKbps) || 0,
            sampleRate: Number(initialMeta.sampleRate) || 0,
            channels: Number(initialMeta.channels) || 1,
            codec: 'MP3',
        };
        mp3Parser.reset();
        httpBurst.clear();
        wsBurst.clear();
        hlsSegmenter.reset();
    }

    async function verifyStudioAdminAuth(authPayload = {}) {
        if (skipIngestAuth) return { ok: true, label: authPayload.hostName || 'Verified Studio' };

        const providedKey = String(authPayload.ingestKey || '').trim();
        if (studioIngestKey && providedKey && providedKey === studioIngestKey) {
            return { ok: true, label: authPayload.hostName || 'Studio Key' };
        }

        const uid = String(authPayload.uid || '').trim();
        const code = String(authPayload.code || '').trim();
        if (!uid || !code) {
            return { ok: false, reason: 'Missing admin credentials for broadcast ingest.' };
        }

        const cacheKey = `${uid}:${code}`;
        const cached = verifiedAdminCache.get(cacheKey);
        if (cached && cached.expiresAt > Date.now()) {
            return { ok: true, label: cached.label };
        }

        try {
            const headers = { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` };
            const [uRes, cRes] = await Promise.all([
                fetch(`${supabaseUrl}/rest/v1/users?id=eq.${encodeURIComponent(uid)}&is_admin=eq.true&select=id,first_name,last_name`, { headers }),
                fetch(`${supabaseUrl}/rest/v1/admin_codes?code=eq.${encodeURIComponent(code)}&select=id,used_by,is_valid&limit=2`, { headers })
            ]);
            if (!uRes.ok || !cRes.ok) {
                return { ok: false, reason: 'Relay could not reach auth directory.' };
            }
            const users = await uRes.json();
            const codes = await cRes.json();
            const user = users?.[0];
            if (!user) return { ok: false, reason: 'Admin account not found or unauthorized.' };

            const fullName = `${user.first_name || ''} ${user.last_name || ''}`.trim().toLowerCase().replace(/\s+/g, ' ');
            const matchedCode = (codes || []).find((c) => {
                const usedBy = String(c.used_by || '').trim().toLowerCase().replace(/\s+/g, ' ');
                return usedBy === fullName || (c.is_valid === true && !c.used_by);
            });
            if (!matchedCode) {
                return { ok: false, reason: 'Invalid Admin Security ID.' };
            }

            const label = authPayload.hostName || `${user.first_name || 'Admin'} Web Studio`.trim();
            verifiedAdminCache.set(cacheKey, { expiresAt: Date.now() + 10 * 60 * 1000, label });
            return { ok: true, label };
        } catch (err) {
            return { ok: false, reason: err?.message || 'Auth verification failed.' };
        }
    }

    function scheduleUpstreamConnect(delayMs = 1000) {
        if (!enableIcecastUpstream || reconnectTimer) return;
        reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            connectToIcecastUpstream();
        }, delayMs);
    }

    function connectToIcecastUpstream() {
        if (!enableIcecastUpstream || upstreamReq || upstreamSource === 'browser-studio') return;

        const req = http.request({
            hostname: icecastHost,
            port: icecastPort,
            path: '/live',
            method: 'GET',
            headers: {
                'Icy-MetaData': '0',
                'User-Agent': 'DCLM-LowLatencyProxy/2.1',
            },
        }, (res) => {
            if (res.socket) {
                res.socket.setNoDelay(true);
                res.socket.setKeepAlive(true, 10000);
            }

            if (res.statusCode !== 200) {
                res.resume();
                upstreamReq = null;
                if (upstreamSource === 'icecast') upstreamActive = false;
                logStateOnce('standby', `[Relay] Icecast standby (HTTP ${res.statusCode}). Waiting for BUTT or Browser Studio...`);
                scheduleUpstreamConnect(1200);
                return;
            }

            beginNewUpstreamSession('icecast', 'Local Icecast / BUTT');
            upstreamContentType = res.headers['content-type'] || 'audio/mpeg';
            logStateOnce('online', `[Relay] Connected to Icecast /live (${upstreamContentType}).`);

            const isMp3 = upstreamContentType.toLowerCase().includes('mpeg') || upstreamContentType.toLowerCase().includes('mp3');
            let rawBytesWithoutSync = 0;

            res.on('data', (chunk) => {
                if (upstreamSource !== 'icecast') return;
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
                if (upstreamSource === 'icecast') {
                    teardownUpstreamListeners(`Icecast ${reason}`);
                }
                scheduleUpstreamConnect(1000);
            };

            res.on('end', () => handleEnd('ended'));
            res.on('close', () => handleEnd('closed'));
            res.on('error', (err) => handleEnd(`error: ${err.message}`));
        });

        req.on('error', (err) => {
            if (upstreamReq === req) upstreamReq = null;
            if (upstreamSource === 'icecast') upstreamActive = false;
            logStateOnce('waiting-icecast', `[Relay] Waiting for Icecast on ${icecastHost}:${icecastPort} (${err.code || err.message})...`);
            scheduleUpstreamConnect(1500);
        });

        upstreamReq = req;
        req.end();
    }

    const server = http.createServer((req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Range, Accept, Icy-MetaData, Content-Type');
        res.setHeader('Access-Control-Allow-Private-Network', 'true');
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

        if (reqPath === '/' || reqPath === '/healthz') {
            const snap = getTelemetrySnapshot();
            const body = JSON.stringify({
                ok: true,
                service: snap.service,
                status: snap.status,
                health: snap.health,
                listeners: snap.listeners,
                uptimeSec: snap.uptimeSec,
                browserIngestSupported: enableBrowserIngest,
            });
            res.writeHead(200, {
                'Content-Type': 'application/json',
                'Cache-Control': 'no-cache, no-store, max-age=0',
            });
            res.end(req.method === 'HEAD' ? undefined : body);
            return;
        }

        if (reqPath === '/status' || reqPath === '/stats' || reqPath === '/status-json.xsl') {
            const body = JSON.stringify(getTelemetrySnapshot());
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
            res.end('Not found. Use /live, /live.m3u8, /status, or wss /ws-live.');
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

        res.writeHead(200, {
            'Content-Type': upstreamContentType,
            'Content-Length': '2147483647',
            'Accept-Ranges': 'none',
            'Connection': 'keep-alive',
            'Cache-Control': 'no-cache, no-store, must-revalidate, max-age=0, no-transform',
            'X-Accel-Buffering': 'no',
            'icy-name': 'DCLM Osun II Live Sanctuary Broadcast',
        });

        const initialBurst = httpBurst.snapshot();
        if (initialBurst.length > 0) {
            try { res.write(initialBurst); } catch (_) {}
        }

        httpListeners.add(res);
        req.on('close', () => httpListeners.delete(res));
        res.on('close', () => httpListeners.delete(res));
        res.on('error', () => httpListeners.delete(res));
    });

    server.keepAliveTimeout = 65000;
    server.headersTimeout = 66000;

    const wssListeners = new WebSocketServer({ noServer: true, perMessageDeflate: false });
    const wssIngest = new WebSocketServer({ noServer: true, perMessageDeflate: false });

    server.on('upgrade', (request, socket, head) => {
        const reqPath = (request.url || '/').split('?')[0];
        if (reqPath === '/ws-ingest' && enableBrowserIngest) {
            wssIngest.handleUpgrade(request, socket, head, (ws) => {
                wssIngest.emit('connection', ws, request);
            });
            return;
        }
        if (reqPath !== '/ws-live' && reqPath !== '/live' && reqPath !== '/') {
            socket.destroy();
            return;
        }
        wssListeners.handleUpgrade(request, socket, head, (ws) => {
            wssListeners.emit('connection', ws, request);
        });
    });

    wssListeners.on('connection', (ws, request) => {
        if (request.socket) {
            request.socket.setNoDelay(true);
            request.socket.setKeepAlive(true, 10000);
        }

        if (!upstreamActive) {
            ws.close(1013, 'Stream offline');
            return;
        }

        ws.isAlive = true;
        ws.on('pong', () => { ws.isAlive = true; });

        ws.send(JSON.stringify({
            type: 'meta',
            codec: upstreamContentType,
            lowLatency: true,
        }));

        const initialWsBurst = wsBurst.snapshot();
        if (initialWsBurst.length > 0) {
            try { ws.send(initialWsBurst, { binary: true, compress: false }); } catch (_) {}
        }

        wsListeners.add(ws);
        ws.on('close', () => wsListeners.delete(ws));
        ws.on('error', () => wsListeners.delete(ws));
    });

    wssIngest.on('connection', (ws, request) => {
        if (request.socket) {
            request.socket.setNoDelay(true);
            request.socket.setKeepAlive(true, 10000);
        }

        let authenticated = false;
        let explicitStop = false;
        let rawBytesWithoutSync = 0;

        const authTimeout = setTimeout(() => {
            if (!authenticated) {
                try { ws.send(JSON.stringify({ type: 'error', message: 'Authentication timeout' })); } catch (_) {}
                ws.close(4001, 'Auth timeout');
            }
        }, 8000);

        ws.on('message', async (data, isBinary) => {
            if (!isBinary) {
                let msg = null;
                try { msg = JSON.parse(data.toString()); } catch (_) { return; }

                if (msg.type === 'auth') {
                    clearTimeout(authTimeout);
                    const verdict = await verifyStudioAdminAuth(msg);
                    if (!verdict.ok) {
                        try { ws.send(JSON.stringify({ type: 'error', message: verdict.reason })); } catch (_) {}
                        ws.close(4003, verdict.reason);
                        return;
                    }

                    authenticated = true;

                    // Preempt local Icecast pull cleanly if active, or resume across brief reconnect grace
                    if (upstreamReq) {
                        try { upstreamReq.destroy(); } catch (_) {}
                        upstreamReq = null;
                    }
                    if (activeIngestWs && activeIngestWs !== ws) {
                        try { activeIngestWs.close(4000, 'Replaced by new studio session'); } catch (_) {}
                    }
                    activeIngestWs = ws;

                    const resumingSameSession = Boolean(ingestGraceTimer && upstreamSource === 'browser-studio' && upstreamActive);
                    if (ingestGraceTimer) {
                        clearTimeout(ingestGraceTimer);
                        ingestGraceTimer = null;
                    }
                    if (!resumingSameSession) {
                        beginNewUpstreamSession('browser-studio', verdict.label, {
                            bitrateKbps: msg.bitrateKbps || 48,
                            sampleRate: msg.sampleRate || 44100,
                            channels: msg.channels || 1,
                        });
                    } else {
                        mp3Parser.reset();
                    }

                    if (ingestTelemetryTimer) clearInterval(ingestTelemetryTimer);
                    ingestTelemetryTimer = setInterval(() => {
                        if (activeIngestWs === ws && ws.readyState === 1) {
                            try {
                                ws.send(JSON.stringify({ type: 'telemetry', stats: getTelemetrySnapshot() }));
                            } catch (_) {}
                        }
                    }, 2000);

                    logStateOnce('online-browser', `[Relay] Browser Studio connected (${verdict.label}). Live relay active.`);
                    try {
                        ws.send(JSON.stringify({ type: 'ready', status: 'ONLINE', stats: getTelemetrySnapshot() }));
                    } catch (_) {}
                } else if (msg.type === 'stop') {
                    explicitStop = true;
                    if (activeIngestWs === ws) {
                        activeIngestWs = null;
                        if (ingestGraceTimer) {
                            clearTimeout(ingestGraceTimer);
                            ingestGraceTimer = null;
                        }
                        if (ingestTelemetryTimer) {
                            clearInterval(ingestTelemetryTimer);
                            ingestTelemetryTimer = null;
                        }
                        teardownUpstreamListeners('stopped by Browser Studio admin');
                        scheduleUpstreamConnect(1200);
                    }
                    try { ws.close(1000, 'admin-stop'); } catch (_) {}
                } else if (msg.type === 'ping') {
                    try { ws.send(JSON.stringify({ type: 'pong', ts: Date.now() })); } catch (_) {}
                }
                return;
            }

            if (!authenticated || activeIngestWs !== ws) return;

            const chunk = Buffer.isBuffer(data) ? data : Buffer.from(data);
            const aligned = mp3Parser.push(chunk);
            if (aligned) {
                rawBytesWithoutSync = 0;
                broadcastAudioBuffer(aligned);
            } else {
                rawBytesWithoutSync += chunk.length;
                if (rawBytesWithoutSync > 16384 && mp3Parser.pending.length > 0) {
                    const passthrough = mp3Parser.pending;
                    mp3Parser.reset();
                    rawBytesWithoutSync = 0;
                    broadcastAudioBuffer(passthrough);
                }
            }
        });

        ws.on('close', () => {
            clearTimeout(authTimeout);
            if (activeIngestWs !== ws) return;
            activeIngestWs = null;
            if (ingestTelemetryTimer) {
                clearInterval(ingestTelemetryTimer);
                ingestTelemetryTimer = null;
            }
            if (explicitStop) return;

            // Give 8s grace period so brief studio Wi-Fi/cellular blips don't drop listeners
            ingestGraceTimer = setTimeout(() => {
                ingestGraceTimer = null;
                if (!activeIngestWs && upstreamSource === 'browser-studio') {
                    teardownUpstreamListeners('Browser Studio connection lost');
                    scheduleUpstreamConnect(1200);
                }
            }, 8000);
        });

        ws.on('error', () => {
            clearTimeout(authTimeout);
        });
    });

    const wsHeartbeat = setInterval(() => {
        for (const ws of wsListeners) {
            if (!ws.isAlive) {
                wsListeners.delete(ws);
                try { ws.terminate(); } catch (_) {}
                continue;
            }
            ws.isAlive = false;
            try { ws.ping(); } catch (_) {}
        }
    }, 10000);

    function start() {
        return new Promise((resolve) => {
            server.listen(port, '0.0.0.0', () => {
                console.log(`[${serviceLabel}] Listening on port ${port}`);
                console.log(`[${serviceLabel}] HTTP Stream    : http://127.0.0.1:${port}/live`);
                console.log(`[${serviceLabel}] HLS Playlist   : http://127.0.0.1:${port}/live.m3u8`);
                console.log(`[${serviceLabel}] WS Listeners   : ws://127.0.0.1:${port}/ws-live`);
                if (enableBrowserIngest) {
                    console.log(`[${serviceLabel}] WS Studio Input: ws://127.0.0.1:${port}/ws-ingest`);
                }
                if (enableIcecastUpstream) {
                    console.log(`[${serviceLabel}] Icecast Source : http://${icecastHost}:${icecastPort}/live`);
                    connectToIcecastUpstream();
                }
                resolve(server);
            });
        });
    }

    function stop() {
        clearInterval(wsHeartbeat);
        if (reconnectTimer) clearTimeout(reconnectTimer);
        if (ingestGraceTimer) clearTimeout(ingestGraceTimer);
        if (ingestTelemetryTimer) clearInterval(ingestTelemetryTimer);
        if (upstreamReq) try { upstreamReq.destroy(); } catch (_) {}
        if (activeIngestWs) try { activeIngestWs.close(); } catch (_) {}
        wssListeners.close();
        wssIngest.close();
        server.close();
    }

    return { server, start, stop, getTelemetrySnapshot };
}
