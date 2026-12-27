// ============================================================================
// DCLM OSUN II — Universal Media Compressor & Quota-Safe Cloud Storage Engine
// Compresses Audio (MP3), Video (compact MP4/WebM), PDFs (re-compressed images
// & object streams via pdf-lib), and Banners (WebP/JPEG) BEFORE upload so
// Supabase (1 GB storage / 5 GB monthly egress) & Vercel (100 GB) stay free.
// ============================================================================

export const MEDIA_BUCKET_NAME = 'dclm-media';
export const MAX_COMPRESSED_BUCKET_BYTES = 20 * 1024 * 1024; // 20 MB cap after compression

export const STORAGE_SETUP_SQL = `insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('${MEDIA_BUCKET_NAME}', '${MEDIA_BUCKET_NAME}', true, ${MAX_COMPRESSED_BUCKET_BYTES}, array['audio/*', 'video/*', 'application/pdf', 'image/*'])
on conflict (id) do update set public = true, file_size_limit = ${MAX_COMPRESSED_BUCKET_BYTES}, allowed_mime_types = array['audio/*', 'video/*', 'application/pdf', 'image/*'];

drop policy if exists "DCLM Media Public Read" on storage.objects;
create policy "DCLM Media Public Read" on storage.objects for select using (bucket_id = '${MEDIA_BUCKET_NAME}');

drop policy if exists "DCLM Media Allow Insert" on storage.objects;
create policy "DCLM Media Allow Insert" on storage.objects for insert with check (bucket_id = '${MEDIA_BUCKET_NAME}');

drop policy if exists "DCLM Media Allow Update" on storage.objects;
create policy "DCLM Media Allow Update" on storage.objects for update using (bucket_id = '${MEDIA_BUCKET_NAME}') with check (bucket_id = '${MEDIA_BUCKET_NAME}');

drop policy if exists "DCLM Media Allow Delete" on storage.objects;
create policy "DCLM Media Allow Delete" on storage.objects for delete using (bucket_id = '${MEDIA_BUCKET_NAME}');`;

function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (ev) => resolve(ev.target.result);
        reader.onerror = () => reject(new Error('Failed to read selected file.'));
        reader.readAsDataURL(blob);
    });
}

function sanitizeStorageFileName(fileName, defaultExt) {
    const clean = String(fileName || 'media')
        .toLowerCase()
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'media';
    const stamp = Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    return `${clean}_${stamp}.${defaultExt}`;
}

export async function probeMediaBucketStatus(supabase) {
    try {
        const probeBlob = new Blob(['ok'], { type: 'text/plain' });
        const probePath = `_health/probe_${Date.now()}.txt`;
        const { error } = await supabase.storage
            .from(MEDIA_BUCKET_NAME)
            .upload(probePath, probeBlob, { contentType: 'text/plain', upsert: true });

        if (!error) {
            await supabase.storage.from(MEDIA_BUCKET_NAME).remove([probePath]).catch(() => {});
            return { ready: true, reason: 'Connected (Auto-compressed up to 20 MB)' };
        }
        return { ready: false, reason: error.message || 'Storage bucket not initialized' };
    } catch (err) {
        return { ready: false, reason: err?.message || 'Storage unavailable' };
    }
}

export function renderStorageStatusBannerHtml(bucketStatus, escapeHtml) {
    if (bucketStatus?.ready) {
        return `
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; padding:10px 14px; margin-bottom:14px; border-radius:12px; background:#ecfdf5; border:1px solid #a7f3d0; font-size:12px; color:#065f46;">
                <div style="display:flex; align-items:center; gap:8px;">
                    <i class="fa-solid fa-compress" style="color:#059669; font-size:15px;"></i>
                    <span><strong>Auto-Compressed Cloud Storage Active:</strong> All audio, videos, PDFs &amp; images are shrunk client-side BEFORE upload (1-year CDN cache) to protect your Supabase &amp; Vercel free quotas.</span>
                </div>
                <span class="status-chip mint">QUOTA SAVER ON</span>
            </div>
        `;
    }

    return `
        <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; padding:12px 14px; margin-bottom:14px; border-radius:12px; background:#fffbeb; border:1px solid #fde68a; font-size:12px; color:#92400e;">
            <div style="flex:1; min-width:240px;">
                <div style="font-weight:700; color:#78350f; margin-bottom:3px;">
                    <i class="fa-solid fa-triangle-exclamation" style="color:#d97706;"></i> Optional 1-Time Cloud Bucket Setup (Up to 20 MB Compressed After Optimization)
                </div>
                <div>
                    Every file (Audio, Video, PDF, Banner) is <strong>compressed BEFORE upload</strong> (never raw 50 MB). DB-only mode keeps uploads &le; 2.2 MB inside Postgres, which can time out on listeners&rsquo; phones. Run the 1-time SQL (<strong>1. Copy Setup SQL &rarr; 2. Open SQL Editor &rarr; 3. Paste &amp; Run &rarr; 4. Refresh this page</strong>) to unlock fast CDN Storage (1 GB free, 5 GB/mo egress).
                </div>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <button type="button" class="btn-pill-outline copy-storage-sql-btn" style="font-size:11.5px; padding:6px 12px;">
                    <i class="fa-regular fa-copy"></i> Copy Setup SQL
                </button>
                <a href="https://supabase.com/dashboard/project/tllrbrrvhslwcqioguxy/sql/new" target="_blank" rel="noopener noreferrer" class="btn-pill-teal" style="font-size:11.5px; padding:6px 12px; text-decoration:none;">
                    <i class="fa-solid fa-arrow-up-right-from-square"></i> Open SQL Editor
                </a>
            </div>
        </div>
    `;
}

export function bindStorageSqlCopyButtons(rootEl) {
    if (!rootEl) return;
    rootEl.querySelectorAll('.copy-storage-sql-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(STORAGE_SETUP_SQL);
                const prev = btn.innerHTML;
                btn.innerHTML = '<i class="fa-solid fa-check"></i> SQL Copied!';
                setTimeout(() => { btn.innerHTML = prev; }, 2200);
            } catch (_) {
                prompt('Copy this SQL and run it in Supabase SQL Editor:', STORAGE_SETUP_SQL);
            }
        });
    });
}

// ── 1. Image Compressor (WebP preferred, fallback JPEG) ──
export async function prepareImageBlobForUpload(fileOrBlob, options = {}) {
    const { maxDim = 1000, quality = 0.72, preferWebp = true } = options;
    const objUrl = URL.createObjectURL(fileOrBlob);
    try {
        const img = await new Promise((resolve, reject) => {
            const i = new Image();
            i.onload = () => resolve(i);
            i.onerror = () => reject(new Error('Could not decode selected image.'));
            i.src = objUrl;
        });
        const scale = Math.min(1, maxDim / (img.naturalWidth || img.width || 1), maxDim / (img.naturalHeight || img.height || 1));
        const w = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
        const h = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);

        const encodeType = (mime, q) => new Promise((res) => {
            canvas.toBlob((b) => res(b), mime, q);
        });

        let outBlob = preferWebp ? await encodeType('image/webp', quality) : null;
        if (!outBlob || outBlob.type !== 'image/webp') {
            outBlob = await encodeType('image/jpeg', Math.min(0.75, quality));
        }
        if (!outBlob) {
            throw new Error('Image compression failed.');
        }
        if (fileOrBlob instanceof Blob && fileOrBlob.size > 0 && fileOrBlob.size <= outBlob.size && scale === 1) {
            const rawExt = (fileOrBlob.type || '').includes('webp') ? 'webp' : ((fileOrBlob.type || '').includes('png') ? 'png' : 'jpg');
            return { blob: fileOrBlob, ext: rawExt, mimeType: fileOrBlob.type || 'image/jpeg', width: w, height: h };
        }
        return {
            blob: outBlob,
            ext: outBlob.type === 'image/webp' ? 'webp' : 'jpg',
            mimeType: outBlob.type || 'image/jpeg',
            width: w,
            height: h
        };
    } finally {
        try { URL.revokeObjectURL(objUrl); } catch (_) {}
    }
}

// ── 2. Audio Compressor (Compact Mono MP3 via @breezystack/lamejs Worker) ──
async function encodeFloatAudioToMp3Blob(channelData, sampleRate, bitrateKbps, onProgress) {
    return new Promise((resolve, reject) => {
        let worker;
        try {
            worker = new Worker(new URL('./mp3EncoderWorker.js', import.meta.url), { type: 'module' });
        } catch (err) {
            reject(err);
            return;
        }

        const chunks = [];
        const chunkLen = 32768;
        let cursor = 0;

        worker.onmessage = (ev) => {
            const msg = ev.data;
            if (!msg) return;
            if (msg.type === 'ready') {
                pumpNextChunk();
                return;
            }
            if (msg.type === 'mp3' && msg.buffer) {
                chunks.push(new Uint8Array(msg.buffer));
                return;
            }
            if (msg.type === 'flushed') {
                worker.terminate();
                resolve(new Blob(chunks, { type: 'audio/mpeg' }));
            }
        };

        worker.onerror = (err) => {
            try { worker.terminate(); } catch (_) {}
            reject(new Error(err?.message || 'MP3 encoder worker error'));
        };

        function pumpNextChunk() {
            if (cursor < channelData.length) {
                const end = Math.min(channelData.length, cursor + chunkLen);
                const slice = channelData.slice(cursor, end);
                cursor = end;
                if (typeof onProgress === 'function') {
                    onProgress(Math.min(0.95, cursor / channelData.length));
                }
                worker.postMessage({ type: 'encode', pcmBuffer: slice.buffer }, [slice.buffer]);
                if (cursor < channelData.length) {
                    setTimeout(pumpNextChunk, 0);
                } else {
                    worker.postMessage({ type: 'flush' });
                }
            } else {
                worker.postMessage({ type: 'flush' });
            }
        }

        worker.postMessage({ type: 'init', sampleRate, bitrateKbps });
    });
}

export async function prepareAudioBlobForUpload(file, options = {}) {
    const { preferSmallDbFallback = false, onStatus = null } = options;
    let duration = 180;
    const isAlreadyCompactStreamable = /\.(mp3|m4a|aac|ogg)$/i.test(file.name) ||
        /audio\/(mpeg|mp3|mp4|aac|ogg)/i.test(file.type || '');

    try {
        const objUrl = URL.createObjectURL(file);
        duration = await new Promise((resolve) => {
            const a = new Audio();
            a.preload = 'metadata';
            const done = (val) => {
                try { URL.revokeObjectURL(objUrl); } catch (_) {}
                resolve(val);
            };
            a.onloadedmetadata = () => done(Math.max(1, Math.round(a.duration) || 180));
            a.onerror = () => done(180);
            a.src = objUrl;
            setTimeout(() => done(180), 2500);
        });
    } catch (_) {}

    const bytesPerSec = file.size / Math.max(1, duration);
    // Skip re-encoding ONLY if file is genuinely tiny (<= 1 MB) OR already <= 36 kbps compact MP3/M4A
    if (isAlreadyCompactStreamable && (file.size <= 1.0 * 1024 * 1024 || bytesPerSec <= 4600)) {
        const ext = (file.name.split('.').pop() || 'mp3').toLowerCase();
        return { blob: file, ext, mimeType: file.type || 'audio/mpeg', duration };
    }

    if (typeof onStatus === 'function') onStatus('Compressing audio to compact MP3...');
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    try {
        const rawBuf = await file.arrayBuffer();
        const decoded = await audioCtx.decodeAudioData(rawBuf);
        duration = Math.max(1, Math.round(decoded.duration) || duration);

        // Aggressive speech/sermon bitrate tiers (16/24/32 kbps) preserve Supabase 5 GB egress (~4-10x smaller than raw MP3!)
        const targetBitrate = preferSmallDbFallback
            ? (duration > 420 ? 16 : 24)
            : (duration > 2400 ? 24 : 32);
        const targetRate = 22050;
        const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * targetRate), targetRate);
        const src = offline.createBufferSource();
        src.buffer = decoded;
        src.connect(offline.destination);
        src.start(0);
        const rendered = await offline.startRendering();
        const pcm = rendered.getChannelData(0);

        const mp3Blob = await encodeFloatAudioToMp3Blob(pcm, targetRate, targetBitrate, (pct) => {
            if (typeof onStatus === 'function') {
                onStatus(`Compressing MP3 (${Math.round(pct * 100)}%)...`);
            }
        });

        if (isAlreadyCompactStreamable && file.size <= mp3Blob.size) {
            const ext = (file.name.split('.').pop() || 'mp3').toLowerCase();
            return { blob: file, ext, mimeType: file.type || 'audio/mpeg', duration };
        }
        return { blob: mp3Blob, ext: 'mp3', mimeType: 'audio/mpeg', duration };
    } finally {
        try { await audioCtx.close(); } catch (_) {}
    }
}

// ── 3. Video Compressor (Downscale <= 640px & ~380 kbps H.264/VP8 in browser) ──
export async function prepareVideoBlobForUpload(file, options = {}) {
    const { onStatus = null } = options;
    if (file.size <= 600 * 1024 || typeof MediaRecorder === 'undefined') {
        const ext = (file.name.split('.').pop() || 'mp4').toLowerCase();
        return { blob: file, ext, mimeType: file.type || 'video/mp4', duration: 180 };
    }

    const objUrl = URL.createObjectURL(file);
    const videoEl = document.createElement('video');
    videoEl.preload = 'auto';
    videoEl.playsInline = true;
    videoEl.muted = false;

    try {
        videoEl.src = objUrl;
        await new Promise((resolve, reject) => {
            videoEl.onloadedmetadata = resolve;
            videoEl.onerror = () => reject(new Error('Could not read video metadata.'));
            setTimeout(() => reject(new Error('Timed out loading video for compression.')), 8000);
        });

        const rawDur = videoEl.duration;
        const hasFiniteDur = Number.isFinite(rawDur) && rawDur > 0;
        const duration = hasFiniteDur ? Math.max(1, rawDur) : Math.max(2, Math.round(file.size / 120000));
        const srcW = videoEl.videoWidth || 640;
        const srcH = videoEl.videoHeight || 360;
        const srcBps = hasFiniteDur ? (file.size * 8) / duration : Infinity;

        // Already <= 640px and <= 480 kbps -> skip re-encoding cleanly
        if (srcW <= 640 && srcBps <= 480000 && file.size <= MAX_COMPRESSED_BUCKET_BYTES) {
            const ext = (file.name.split('.').pop() || 'mp4').toLowerCase();
            return { blob: file, ext, mimeType: file.type || 'video/mp4', duration: Math.round(duration) };
        }

        // Guard very long videos (> 15 min) from slow real-time browser transcoding
        if (hasFiniteDur && duration > 900) {
            if (file.size <= MAX_COMPRESSED_BUCKET_BYTES) {
                const ext = (file.name.split('.').pop() || 'mp4').toLowerCase();
                return { blob: file, ext, mimeType: file.type || 'video/mp4', duration: Math.round(duration) };
            }
            throw new Error('This video is over 15 minutes and 20 MB. Please upload it as Unlisted on YouTube and paste the YouTube URL (uses 0 MB of Supabase quota!).');
        }

        const scale = Math.min(1, 640 / Math.max(1, srcW));
        const outW = Math.max(2, Math.round((srcW * scale) / 2) * 2);
        const outH = Math.max(2, Math.round((srcH * scale) / 2) * 2);

        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx2d = canvas.getContext('2d');
        const canvasStream = canvas.captureStream(20);

        const tracks = [...canvasStream.getVideoTracks()];
        let audioCtx = null;
        let keepAliveOsc = null;
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (AudioCtx) {
                audioCtx = new AudioCtx();
                const srcNode = audioCtx.createMediaElementSource(videoEl);
                const silentDest = audioCtx.createMediaStreamDestination();
                srcNode.connect(silentDest);
                // Keep-alive -96 dBFS signal so H.264/AAC or Opus muxer never stalls on silent video frames
                keepAliveOsc = audioCtx.createOscillator();
                keepAliveOsc.frequency.value = 30;
                const keepGain = audioCtx.createGain();
                keepGain.gain.value = 0.000015;
                keepAliveOsc.connect(keepGain);
                keepGain.connect(silentDest);
                keepAliveOsc.start();
                const audTracks = silentDest.stream.getAudioTracks();
                if (audTracks.length > 0) tracks.push(audTracks[0]);
            }
        } catch (_) {}

        const combined = new MediaStream(tracks);
        const mime = [
            'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
            'video/mp4',
            'video/webm;codecs=vp8,opus',
            'video/webm'
        ].find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';

        const chunks = [];
        const recorder = new MediaRecorder(combined, {
            mimeType: mime,
            videoBitsPerSecond: 360000,
            audioBitsPerSecond: 40000
        });
        recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };

        let active = true;
        const drawTimer = setInterval(() => {
            if (!active) return;
            try { ctx2d.drawImage(videoEl, 0, 0, outW, outH); } catch (_) {}
            if (typeof onStatus === 'function') {
                const pct = Math.min(98, Math.round(((videoEl.currentTime || 0) / duration) * 100));
                onStatus(`Compressing Video (${pct}%)...`);
            }
            if (videoEl.ended) {
                active = false;
            }
        }, 50);

        const stopped = new Promise((res) => { recorder.onstop = res; });
        try {
            recorder.start(500);
            if (audioCtx && audioCtx.state === 'suspended') {
                await audioCtx.resume().catch(() => {});
            }
            try {
                await videoEl.play();
            } catch (_) {
                videoEl.muted = true;
                await videoEl.play();
            }

            const maxWaitMs = Math.min(240000, Math.max(15000, Math.round(duration * 1800)));
            await new Promise((res) => {
                const to = setTimeout(res, maxWaitMs);
                videoEl.onended = () => { clearTimeout(to); res(); };
                videoEl.onerror = () => { clearTimeout(to); res(); };
            });
        } finally {
            active = false;
            clearInterval(drawTimer);
        }
        try { if (recorder.state !== 'inactive') recorder.stop(); } catch (_) {}
        await Promise.race([stopped, new Promise((res) => setTimeout(res, 5000))]);
        try { keepAliveOsc?.stop(); } catch (_) {}
        tracks.forEach((t) => { try { t.stop(); } catch (_) {} });
        if (audioCtx) { try { await audioCtx.close(); } catch (_) {} }

        const compressedBlob = new Blob(chunks, { type: mime });
        if (compressedBlob.size > 0 && compressedBlob.size < file.size) {
            const outExt = mime.includes('mp4') ? 'mp4' : 'webm';
            return { blob: compressedBlob, ext: outExt, mimeType: mime, duration: Math.round(duration) };
        }
        const rawExt = (file.name.split('.').pop() || 'mp4').toLowerCase();
        return { blob: file, ext: rawExt, mimeType: file.type || 'video/mp4', duration: Math.round(duration) };
    } finally {
        try { videoEl.pause(); videoEl.removeAttribute('src'); } catch (_) {}
        try { URL.revokeObjectURL(objUrl); } catch (_) {}
    }
}

// ── 4. PDF Compressor (Re-compress embedded JPEGs + PDF object streams cleanly) ──
export async function preparePdfBlobForUpload(file, options = {}) {
    const { onStatus = null } = options;
    if (file.size <= 150 * 1024) {
        return { blob: file, ext: 'pdf', mimeType: 'application/pdf', duration: 1 };
    }
    if (typeof onStatus === 'function') onStatus('Compressing PDF document...');
    try {
        const { PDFDocument, PDFName, PDFRawStream, PDFArray } = await import('pdf-lib');
        const rawBytes = new Uint8Array(await file.arrayBuffer());
        const pdfDoc = await PDFDocument.load(rawBytes, { ignoreEncryption: true, updateMetadata: false });
        const objects = pdfDoc.context.enumerateIndirectObjects();

        let recompressedCount = 0;
        for (const [, obj] of objects) {
            if (!(obj instanceof PDFRawStream)) continue;
            const subtype = obj.dict.lookup(PDFName.of('Subtype'));
            const filter = obj.dict.lookup(PDFName.of('Filter'));
            const isJpeg = filter === PDFName.of('DCTDecode') ||
                (filter instanceof PDFArray && filter.size() === 1 && filter.get(0) === PDFName.of('DCTDecode'));
            if (subtype !== PDFName.of('Image') || !isJpeg) continue;
            if (!obj.contents || obj.contents.length < 18 * 1024) continue;

            try {
                const jpegUrl = URL.createObjectURL(new Blob([obj.contents], { type: 'image/jpeg' }));
                const comp = await new Promise((resolve) => {
                    const img = new Image();
                    img.onload = async () => {
                        try {
                            const MAX_PDF_IMG = 1000;
                            const scale = Math.min(1, MAX_PDF_IMG / img.width, MAX_PDF_IMG / img.height);
                            const nw = Math.max(1, Math.round(img.width * scale));
                            const nh = Math.max(1, Math.round(img.height * scale));
                            const c = document.createElement('canvas');
                            c.width = nw;
                            c.height = nh;
                            c.getContext('2d').drawImage(img, 0, 0, nw, nh);
                            c.toBlob(async (b) => {
                                if (!b) { resolve(null); return; }
                                const arr = new Uint8Array(await b.arrayBuffer());
                                resolve({ bytes: arr, w: nw, h: nh });
                            }, 'image/jpeg', 0.58);
                        } catch (_) {
                            resolve(null);
                        }
                    };
                    img.onerror = () => resolve(null);
                    img.src = jpegUrl;
                }).finally(() => URL.revokeObjectURL(jpegUrl));

                if (comp && comp.bytes.length > 0 && comp.bytes.length < obj.contents.length * 0.9) {
                    obj.contents = comp.bytes;
                    obj.dict.set(PDFName.of('Width'), pdfDoc.context.obj(comp.w));
                    obj.dict.set(PDFName.of('Height'), pdfDoc.context.obj(comp.h));
                    obj.dict.set(PDFName.of('Length'), pdfDoc.context.obj(comp.bytes.length));
                    recompressedCount += 1;
                }
            } catch (_) {}
        }

        if (typeof onStatus === 'function') {
            onStatus(recompressedCount > 0 ? `Optimizing PDF streams (${recompressedCount} images shrunk)...` : 'Optimizing PDF streams...');
        }
        const savedBytes = await pdfDoc.save({ useObjectStreams: true, addDefaultPage: false });
        if (savedBytes.length > 0 && savedBytes.length < rawBytes.length) {
            return {
                blob: new Blob([savedBytes], { type: 'application/pdf' }),
                ext: 'pdf',
                mimeType: 'application/pdf',
                duration: 1
            };
        }
    } catch (err) {
        console.warn('[PDF Compress] Using original PDF safely:', err?.message || err);
    }
    return { blob: file, ext: 'pdf', mimeType: 'application/pdf', duration: 1 };
}

export async function uploadMediaFileToBucketOrFallback(supabase, file, options = {}) {
    const {
        folder = 'audio',
        defaultExt = 'bin',
        maxInlineBytes = 2.2 * 1024 * 1024,
        onStatus = null
    } = options;

    let blobToUpload = file;
    let ext = (file.name?.split('.').pop() || defaultExt).toLowerCase().replace(/[^a-z0-9]/g, '') || defaultExt;
    let contentType = file.type || 'application/octet-stream';
    let duration = 180;

    // 1. Check whether Supabase Storage bucket 'dclm-media' is initialized FIRST
    const bucketProbe = await probeMediaBucketStatus(supabase);

    // 2. Always compress EVERY upload type client-side BEFORE network upload!
    if (folder === 'audio') {
        const prepared = await prepareAudioBlobForUpload(file, {
            preferSmallDbFallback: !bucketProbe.ready,
            onStatus
        });
        blobToUpload = prepared.blob;
        ext = prepared.ext;
        contentType = prepared.mimeType;
        duration = prepared.duration;
    } else if (folder === 'videos') {
        const prepared = await prepareVideoBlobForUpload(file, { onStatus });
        blobToUpload = prepared.blob;
        ext = prepared.ext;
        contentType = prepared.mimeType;
        duration = prepared.duration;
    } else if (folder === 'outlines' || ext === 'pdf' || /pdf/i.test(contentType)) {
        const prepared = await preparePdfBlobForUpload(file, { onStatus });
        blobToUpload = prepared.blob;
        ext = prepared.ext;
        contentType = prepared.mimeType;
        duration = prepared.duration;
    } else if (folder === 'banners' || folder === 'images' || /^image\//i.test(contentType)) {
        if (typeof onStatus === 'function') onStatus('Compressing image to WebP...');
        const prepared = await prepareImageBlobForUpload(file, { maxDim: 1000, quality: 0.72 });
        blobToUpload = prepared.blob;
        ext = prepared.ext;
        contentType = prepared.mimeType;
        duration = 1;
    }

    // 3. Upload compressed binary to Supabase Storage with 1-year CDN Cache-Control
    if (bucketProbe.ready) {
        if (blobToUpload.size > MAX_COMPRESSED_BUCKET_BYTES) {
            const mb = (blobToUpload.size / (1024 * 1024)).toFixed(1);
            throw new Error(
                `After compression, this file is still ${mb} MB (above our 20 MB quota-protection limit to keep Supabase Storage & 5 GB/mo egress free). Use a YouTube/Google Drive URL instead.`
            );
        }
        if (typeof onStatus === 'function') {
            const kbOrMb = blobToUpload.size > 1024 * 1024
                ? `${(blobToUpload.size / (1024 * 1024)).toFixed(2)} MB`
                : `${Math.max(1, Math.round(blobToUpload.size / 1024))} KB`;
            onStatus(`Uploading compressed ${kbOrMb}...`);
        }
        const storagePath = `${folder}/${sanitizeStorageFileName(file.name, ext)}`;
        const { error: upErr } = await supabase.storage
            .from(MEDIA_BUCKET_NAME)
            .upload(storagePath, blobToUpload, {
                contentType,
                cacheControl: '31536000',
                upsert: false
            });
        if (upErr) throw upErr;

        const { data: pubData } = supabase.storage.from(MEDIA_BUCKET_NAME).getPublicUrl(storagePath);
        if (!pubData?.publicUrl) throw new Error('Storage upload succeeded but public URL could not be resolved.');
        return {
            url: pubData.publicUrl,
            duration,
            sizeMB: (blobToUpload.size / (1024 * 1024)).toFixed(2),
            viaStorage: true
        };
    }

    // 4. Fallback when Storage bucket is not yet created: only allow tiny payloads (<= 2.2 MB)
    if (blobToUpload.size > maxInlineBytes) {
        const mb = (blobToUpload.size / (1024 * 1024)).toFixed(2);
        const capMb = (maxInlineBytes / (1024 * 1024)).toFixed(1);
        throw new Error(
            `Compressed file is ${mb} MB (DB-only fallback limit is ${capMb} MB). Run the 1-time SQL once to unlock cached Storage (up to 20 MB compressed), or paste an external URL (YouTube / Google Drive).`
        );
    }

    if (typeof onStatus === 'function') onStatus('Saving compressed media...');
    const dataUrl = await blobToDataUrl(blobToUpload);
    return {
        url: dataUrl,
        duration,
        sizeMB: (blobToUpload.size / (1024 * 1024)).toFixed(2),
        viaStorage: false
    };
}

export async function migrateInlineAudioToBucket(supabase, dataUrl, fileNameHint = 'track', onStatus = null) {
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
        return null;
    }
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(0, commaIdx);
    const mimeMatch = header.match(/data:([^;]+);/i);
    const rawMime = (mimeMatch ? mimeMatch[1] : 'audio/mpeg').toLowerCase();
    const rawExt = rawMime.includes('wav') ? 'wav' : (rawMime.includes('mp4') || rawMime.includes('m4a') ? 'm4a' : (rawMime.includes('ogg') ? 'ogg' : 'mp3'));
    const b64 = dataUrl.slice(commaIdx + 1).replace(/[\r\n\s]/g, '');
    const binStr = atob(b64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
    const rawBlob = new Blob([bytes], { type: rawMime });
    const file = new File([rawBlob], `${fileNameHint}.${rawExt}`, { type: rawMime });
    return await uploadMediaFileToBucketOrFallback(supabase, file, {
        folder: 'audio',
        defaultExt: 'mp3',
        maxInlineBytes: MAX_COMPRESSED_BUCKET_BYTES,
        onStatus
    });
}
