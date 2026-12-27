// ============================================================================
// DCLM OSUN II — Smart Media Compression & Supabase Storage Uploader
// Prevents Postgres statement timeouts by storing binaries in Supabase Storage
// ('dclm-media' bucket) and encoding fallback audio to compact mono MP3.
// ============================================================================

export const MEDIA_BUCKET_NAME = 'dclm-media';

export const STORAGE_SETUP_SQL = `insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('${MEDIA_BUCKET_NAME}', '${MEDIA_BUCKET_NAME}', true, 52428800, array['audio/*', 'video/*', 'application/pdf', 'image/*'])
on conflict (id) do update set public = true, file_size_limit = 52428800, allowed_mime_types = array['audio/*', 'video/*', 'application/pdf', 'image/*'];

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
            return { ready: true, reason: 'Connected (50 MB max per file)' };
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
                    <i class="fa-solid fa-cloud-arrow-up" style="color:#059669; font-size:15px;"></i>
                    <span><strong>Cloud Media Storage Active:</strong> Audio, Video &amp; PDFs upload directly to Supabase Storage (up to 50 MB/file, zero DB timeouts).</span>
                </div>
                <span class="status-chip mint">dclm-media READY</span>
            </div>
        `;
    }

    return `
        <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; padding:12px 14px; margin-bottom:14px; border-radius:12px; background:#fffbeb; border:1px solid #fde68a; font-size:12px; color:#92400e;">
            <div style="flex:1; min-width:240px;">
                <div style="font-weight:700; color:#78350f; margin-bottom:2px;">
                    <i class="fa-solid fa-triangle-exclamation" style="color:#d97706;"></i> Optional 1-Time Cloud Bucket Setup (For 10–50 MB Videos, Long Sermons &amp; Large PDFs)
                </div>
                <div>
                    Right now uploads compress to compact MP3/data (&le; 2.2 MB). To unlock <strong>50 MB direct uploads</strong>, paste the 1-time SQL into your Supabase SQL Editor.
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

    // Read duration quickly via HTMLAudio metadata before touching WebAudio decode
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

    // If file is already compact MP3/M4A under 2.2 MB, skip lossy re-encoding cleanly
    if (isAlreadyCompactStreamable && file.size <= 2.2 * 1024 * 1024) {
        const ext = (file.name.split('.').pop() || 'mp3').toLowerCase();
        return {
            blob: file,
            ext,
            mimeType: file.type || 'audio/mpeg',
            duration
        };
    }

    // If cloud storage will handle large MP3/M4A directly (<= 48MB), upload original cleanly without re-encoding
    if (!preferSmallDbFallback && isAlreadyCompactStreamable && file.size <= 48 * 1024 * 1024) {
        const ext = (file.name.split('.').pop() || 'mp3').toLowerCase();
        return {
            blob: file,
            ext,
            mimeType: file.type || 'audio/mpeg',
            duration
        };
    }

    // Transcode WAV / oversized audio into compact mono MP3 via lamejs (eliminates 10x WAV bloat!)
    if (typeof onStatus === 'function') onStatus('Compressing audio to MP3...');
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    try {
        const rawBuf = await file.arrayBuffer();
        const decoded = await audioCtx.decodeAudioData(rawBuf);
        duration = Math.max(1, Math.round(decoded.duration) || duration);

        // Choose bitrate conservatively when falling back to DB row vs full 48kbps when Storage bucket exists
        const targetBitrate = preferSmallDbFallback ? (duration > 420 ? 24 : 32) : 48;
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
                onStatus(`Encoding MP3 (${Math.round(pct * 100)}%)...`);
            }
        });

        // Keep whichever compressed file is smaller when formats match
        if (isAlreadyCompactStreamable && file.size <= mp3Blob.size) {
            const ext = (file.name.split('.').pop() || 'mp3').toLowerCase();
            return { blob: file, ext, mimeType: file.type || 'audio/mpeg', duration };
        }
        return { blob: mp3Blob, ext: 'mp3', mimeType: 'audio/mpeg', duration };
    } finally {
        try { await audioCtx.close(); } catch (_) {}
    }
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

    // 1. Check whether Supabase Storage bucket 'dclm-media' is ready FIRST
    const bucketProbe = await probeMediaBucketStatus(supabase);

    if (folder === 'audio') {
        const prepared = await prepareAudioBlobForUpload(file, {
            preferSmallDbFallback: !bucketProbe.ready,
            onStatus
        });
        blobToUpload = prepared.blob;
        ext = prepared.ext;
        contentType = prepared.mimeType;
        duration = prepared.duration;
    }

    // 2. Upload binary directly to Supabase Storage (instant DB insert, zero statement timeout)
    if (bucketProbe.ready) {
        if (blobToUpload.size > 50 * 1024 * 1024) {
            throw new Error(`File is ${(blobToUpload.size / (1024 * 1024)).toFixed(1)} MB, which exceeds Supabase Free Storage's 50 MB per-file limit.`);
        }
        if (typeof onStatus === 'function') onStatus('Uploading to cloud storage...');
        const storagePath = `${folder}/${sanitizeStorageFileName(file.name, ext)}`;
        const { error: upErr } = await supabase.storage
            .from(MEDIA_BUCKET_NAME)
            .upload(storagePath, blobToUpload, { contentType, upsert: false });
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

    // 3. Fallback when Storage bucket is not yet created: only allow compact payloads (< ~2.2 MB)
    //    so PostgreSQL WAL + Realtime INSERT NEVER hits statement_timeout!
    if (blobToUpload.size > maxInlineBytes) {
        const mb = (blobToUpload.size / (1024 * 1024)).toFixed(2);
        const capMb = (maxInlineBytes / (1024 * 1024)).toFixed(1);
        throw new Error(
            `Compressed file is ${mb} MB (database-only fallback limit is ${capMb} MB to avoid server statement timeouts). Click "Copy Setup SQL" above and run it once in Supabase SQL Editor to enable 50 MB direct cloud uploads, or paste an external URL.`
        );
    }

    if (typeof onStatus === 'function') onStatus('Saving compact media...');
    const dataUrl = await blobToDataUrl(blobToUpload);
    return {
        url: dataUrl,
        duration,
        sizeMB: (blobToUpload.size / (1024 * 1024)).toFixed(2),
        viaStorage: false
    };
}
