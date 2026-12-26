/**
 * DCLM OSUN II — Cloud Audio Broadcast Relay (for Render / Railway / Fly / VPS)
 * Receives browser-encoded MP3 audio over /ws-ingest directly from https://dclmosun2-admin.vercel.app
 * and serves /live (HTTP), /live.m3u8 + /hls/*.ts (HLS), /ws-live (WebSocket), and /status telemetry.
 */
import { createBroadcastRelay } from './relay_core.js';

const PORT = Number(process.env.PORT) || 10000;

const relay = createBroadcastRelay({
    port: PORT,
    serviceLabel: 'DCLM Cloud Radio Relay',
    enableIcecastUpstream: false,
    enableBrowserIngest: true,
});

relay.start().catch((err) => {
    console.error('[CloudRelay] Startup error:', err);
    process.exit(1);
});

process.on('SIGTERM', () => {
    relay.stop();
    process.exit(0);
});
process.on('SIGINT', () => {
    relay.stop();
    process.exit(0);
});
