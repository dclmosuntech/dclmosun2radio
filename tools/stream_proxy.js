/**
 * DCLM OSUN II - Ultra-Low Latency Stream Proxy & WebSocket Relay
 * Uses shared relay_core.js for frame-aligned MP3 fan-out (/live, /live.m3u8, /ws-live, /status)
 * while pulling local Icecast (127.0.0.1:8000/live) and supporting /ws-ingest from Browser Studio.
 */
import { createBroadcastRelay } from './relay_core.js';

const relay = createBroadcastRelay({
    port: 8001,
    serviceLabel: 'StreamProxy',
    enableIcecastUpstream: true,
    enableBrowserIngest: true,
    icecastHost: '127.0.0.1',
    icecastPort: 8000,
});

relay.server.on('error', (err) => {
    console.error('[StreamProxy] Server error:', err.message);
    process.exit(1);
});

relay.start();
