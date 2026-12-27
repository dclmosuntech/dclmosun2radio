// ============================================================================
// DCLM OSUN II — Admin Resource Library Workspace (Videos + Outlines / PDFs)
// Syncs directly with public.video_tracks and public.library_outlines tables.
// ============================================================================

import {
    MEDIA_BUCKET_NAME,
    probeMediaBucketStatus,
    renderStorageStatusBannerHtml,
    bindStorageSqlCopyButtons,
    uploadMediaFileToBucketOrFallback
} from './adminMediaUploader.js';

export function parseAdminOutlineContent(rawContent) {
    const raw = String(rawContent || '').trim();
    if (!raw) return { speaker: 'DCLM Pulpit', pdfUrl: '', text: '' };
    if (raw.startsWith('{')) {
        try {
            const parsed = JSON.parse(raw);
            return {
                speaker: String(parsed.speaker || parsed.author || 'DCLM Pulpit').trim(),
                pdfUrl: String(parsed.pdfUrl || parsed.pdf_url || parsed.url || '').trim(),
                text: String(parsed.text || parsed.summary || '').trim()
            };
        } catch (_) {}
    }
    if (/^(https?:\/\/|data:|\/)/i.test(raw)) {
        return { speaker: 'DCLM Pulpit', pdfUrl: raw, text: '' };
    }
    return { speaker: 'DCLM Pulpit', pdfUrl: '', text: raw };
}

function extractBucketPathFromPublicUrl(url) {
    const marker = `/storage/v1/object/public/${MEDIA_BUCKET_NAME}/`;
    const idx = String(url || '').indexOf(marker);
    if (idx === -1) return null;
    return decodeURIComponent(String(url).slice(idx + marker.length).split('?')[0]);
}

function classifyVideoSourceLabel(url) {
    const u = String(url || '').toLowerCase();
    if (u.includes('youtube.com') || u.includes('youtu.be')) return { label: 'YouTube', cls: 'amber' };
    if (u.includes('facebook.com') || u.includes('fb.watch')) return { label: 'Facebook', cls: 'sky' };
    if (u.includes(`/storage/v1/object/public/${MEDIA_BUCKET_NAME}/`)) return { label: 'Cloud Storage', cls: 'mint' };
    if (u.startsWith('data:')) return { label: 'Inline Video', cls: 'sky' };
    return { label: 'Video URL', cls: 'mint' };
}

export function renderLibraryWorkspace({ canvas, supabase, consoleState, renderSubHeader, bindBackToDashButtons, escapeHtml }) {
    canvas.innerHTML = `
        ${renderSubHeader(
            'Video & PDF Resource Library',
            'Upload sermon videos, study outlines, and PDF booklets to the member Library across Web & Mobile App.'
        )}
        <div id="admin-library-storage-banner"></div>

        <div class="two-col-cards">
            <!-- Left Card: Sermon Videos (video_tracks) -->
            <div class="hq-card">
                <div class="card-head" style="margin-bottom:12px;">
                    <div>
                        <div class="card-title"><i class="fa-solid fa-video" style="color:#196961;"></i> Sermon Videos Library</div>
                        <div class="card-subtitle">Synced to Library &rarr; Video tab &amp; Search</div>
                    </div>
                </div>

                <form id="admin-video-library-form" class="hq-form">
                    <div class="hq-field-grid">
                        <div>
                            <label class="hq-label" for="lib-video-title">Video Title</label>
                            <input type="text" id="lib-video-title" class="hq-input" placeholder="e.g. Possessing the Land" required>
                        </div>
                        <div>
                            <label class="hq-label" for="lib-video-speaker">Speaker / Minister</label>
                            <input type="text" id="lib-video-speaker" class="hq-input" placeholder="e.g. Pastor W.F. Kumuyi" required>
                        </div>
                    </div>

                    <div>
                        <label class="hq-label" for="lib-video-method">Video Source Method <span style="font-weight:500;color:#0f766e;">(YouTube URL = 0 MB quota; uploads auto-compress)</span></label>
                        <select id="lib-video-method" class="hq-select">
                            <option value="url">Video URL (YouTube / Google Drive / Direct .MP4)</option>
                            <option value="file">Upload Video File from Device (.MP4 / .WEBM / .MOV)</option>
                        </select>
                    </div>

                    <div id="lib-video-url-group">
                        <label class="hq-label" for="lib-video-url">Video URL</label>
                        <input type="url" id="lib-video-url" class="hq-input" placeholder="https://youtube.com/watch?v=... or https://.../sermon.mp4" required>
                    </div>

                    <div id="lib-video-file-group" style="display:none;">
                        <label class="hq-label" for="lib-video-file">Select Video File (.MP4 / .WEBM / .MOV &mdash; Auto-compressed before upload)</label>
                        <input type="file" id="lib-video-file" class="hq-input" accept="video/mp4,video/webm,video/quicktime,video/*">
                    </div>

                    <button type="submit" id="lib-video-submit-btn" class="btn-pill-teal" style="align-self:flex-start;">
                        <i class="fa-solid fa-plus"></i> Add Video to Library
                    </button>
                </form>

                <hr class="hq-divider">
                <div id="admin-video-library-list" class="hq-list">Loading videos...</div>
            </div>

            <!-- Right Card: Outlines & PDFs (library_outlines) -->
            <div class="hq-card">
                <div class="card-head" style="margin-bottom:12px;">
                    <div>
                        <div class="card-title"><i class="fa-solid fa-file-pdf" style="color:#196961;"></i> Study Outlines &amp; PDFs</div>
                        <div class="card-subtitle">Synced to Library &rarr; Outlines tab across Web &amp; App</div>
                    </div>
                </div>

                <form id="admin-outline-library-form" class="hq-form">
                    <div class="hq-field-grid">
                        <div>
                            <label class="hq-label" for="lib-outline-title">Outline / Booklet Title</label>
                            <input type="text" id="lib-outline-title" class="hq-input" placeholder="e.g. Bible Study Series 12" required>
                        </div>
                        <div>
                            <label class="hq-label" for="lib-outline-speaker">Author / Speaker</label>
                            <input type="text" id="lib-outline-speaker" class="hq-input" value="Pastor W.F. Kumuyi" placeholder="e.g. Pastor W.F. Kumuyi" required>
                        </div>
                    </div>

                    <div>
                        <label class="hq-label" for="lib-outline-method">Outline Resource Format</label>
                        <select id="lib-outline-method" class="hq-select">
                            <option value="file">Upload PDF File from Device (.PDF)</option>
                            <option value="url">External PDF / Document URL (Google Drive / Direct PDF)</option>
                            <option value="text">Written Study Outline Text Only</option>
                        </select>
                    </div>

                    <div id="lib-outline-file-group">
                        <label class="hq-label" for="lib-outline-file">Select PDF Booklet (.PDF &mdash; Auto-compressed before upload)</label>
                        <input type="file" id="lib-outline-file" class="hq-input" accept="application/pdf,.pdf" required>
                    </div>

                    <div id="lib-outline-url-group" style="display:none;">
                        <label class="hq-label" for="lib-outline-url">PDF / Document URL</label>
                        <input type="url" id="lib-outline-url" class="hq-input" placeholder="https://domain.com/study-outline.pdf">
                    </div>

                    <div>
                        <label class="hq-label" for="lib-outline-notes">Study Outline Notes / Summary <span id="lib-outline-notes-hint" style="font-weight:500;color:#64748b;">(optional with PDF)</span></label>
                        <textarea id="lib-outline-notes" class="hq-textarea" rows="3" placeholder="Key points, memory verse, or full outline text..."></textarea>
                    </div>

                    <button type="submit" id="lib-outline-submit-btn" class="btn-pill-teal" style="align-self:flex-start;">
                        <i class="fa-solid fa-plus"></i> Publish Outline / PDF
                    </button>
                </form>

                <hr class="hq-divider">
                <div id="admin-outline-library-list" class="hq-list">Loading outlines...</div>
            </div>
        </div>
    `;

    bindBackToDashButtons(canvas);

    // Probe Cloud Bucket status cleanly without blocking initial UI
    probeMediaBucketStatus(supabase).then((status) => {
        const host = document.getElementById('admin-library-storage-banner');
        if (!host) return;
        host.innerHTML = renderStorageStatusBannerHtml(status, escapeHtml);
        bindStorageSqlCopyButtons(host);
    });

    // Video form toggles
    const videoMethodSel = document.getElementById('lib-video-method');
    videoMethodSel?.addEventListener('change', () => {
        const isUrl = videoMethodSel.value === 'url';
        document.getElementById('lib-video-url-group').style.display = isUrl ? 'block' : 'none';
        document.getElementById('lib-video-file-group').style.display = isUrl ? 'none' : 'block';
        document.getElementById('lib-video-url').required = isUrl;
        document.getElementById('lib-video-file').required = !isUrl;
    });

    // Outline form toggles
    const outlineMethodSel = document.getElementById('lib-outline-method');
    outlineMethodSel?.addEventListener('change', () => {
        const mode = outlineMethodSel.value;
        document.getElementById('lib-outline-file-group').style.display = mode === 'file' ? 'block' : 'none';
        document.getElementById('lib-outline-url-group').style.display = mode === 'url' ? 'block' : 'none';
        document.getElementById('lib-outline-file').required = mode === 'file';
        document.getElementById('lib-outline-url').required = mode === 'url';
        document.getElementById('lib-outline-notes').required = mode === 'text';
        const hint = document.getElementById('lib-outline-notes-hint');
        if (hint) hint.textContent = mode === 'text' ? '(required)' : '(optional with PDF)';
    });

    async function loadAdminVideoList() {
        const listEl = document.getElementById('admin-video-library-list');
        if (!listEl) return;
        const { data, error } = await supabase
            .from('video_tracks')
            .select('id, title, speaker, video_url, created_at')
            .order('created_at', { ascending: false });

        if (error) {
            listEl.innerHTML = `<span style="color:#dc2626;font-size:12px;">${escapeHtml(error.message)}</span>`;
            return;
        }
        const videos = data || [];
        consoleState.videosCount = videos.length;
        if (videos.length === 0) {
            listEl.innerHTML = '<span style="color:#94a3b8;font-size:12px;text-align:center;">No sermon videos uploaded yet.</span>';
            return;
        }

        listEl.innerHTML = videos.map((v) => {
            const tag = classifyVideoSourceLabel(v.video_url);
            return `
                <div class="hq-list-item">
                    <div style="flex:1; min-width:0;">
                        <div style="font-size:13px; font-weight:700; color:#0f172a; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(v.title)}</div>
                        <div style="font-size:11px; color:#64748b; display:flex; align-items:center; gap:6px; margin-top:2px;">
                            <span>${escapeHtml(v.speaker || 'DCLM Osun II')}</span>
                            <span class="status-chip ${tag.cls}" style="padding:1px 7px; font-size:9.5px;">${tag.label}</span>
                        </div>
                    </div>
                    <div style="display:flex; gap:6px;">
                        <a href="${escapeHtml(v.video_url)}" target="_blank" rel="noopener noreferrer" class="hq-icon-btn" style="background:#e6f7f4;color:#155d56;text-decoration:none;" title="Open Video">
                            <i class="fa-solid fa-play"></i>
                        </a>
                        <button type="button" class="hq-icon-btn lib-video-del-btn" data-id="${escapeHtml(v.id)}" data-url="${escapeHtml(v.video_url)}" style="background:#fef2f2;color:#dc2626;" title="Delete Video">
                            <i class="fa-solid fa-trash-can"></i>
                        </button>
                    </div>
                </div>
            `;
        }).join('');

        listEl.querySelectorAll('.lib-video-del-btn').forEach((btn) => {
            btn.addEventListener('click', async () => {
                if (!confirm('Delete this video from the member Library?')) return;
                const storagePath = extractBucketPathFromPublicUrl(btn.dataset.url);
                await supabase.from('video_tracks').delete().eq('id', btn.dataset.id);
                if (storagePath) {
                    await supabase.storage.from(MEDIA_BUCKET_NAME).remove([storagePath]).catch(() => {});
                }
                loadAdminVideoList();
            });
        });
    }

    async function loadAdminOutlineList() {
        const listEl = document.getElementById('admin-outline-library-list');
        if (!listEl) return;
        const { data, error } = await supabase
            .from('library_outlines')
            .select('id, title, content, created_at')
            .order('created_at', { ascending: false });

        if (error) {
            listEl.innerHTML = `<span style="color:#dc2626;font-size:12px;">${escapeHtml(error.message)}</span>`;
            return;
        }
        const outlines = data || [];
        consoleState.outlinesCount = outlines.length;
        if (outlines.length === 0) {
            listEl.innerHTML = '<span style="color:#94a3b8;font-size:12px;text-align:center;">No study outlines or PDFs uploaded yet.</span>';
            return;
        }

        listEl.innerHTML = outlines.map((item) => {
            const parsed = parseAdminOutlineContent(item.content);
            const hasPdf = Boolean(parsed.pdfUrl);
            const badge = hasPdf ? { label: 'PDF Doc', cls: 'mint' } : { label: 'Text Outline', cls: 'sky' };
            return `
                <div class="hq-list-item">
                    <div style="flex:1; min-width:0;">
                        <div style="font-size:13px; font-weight:700; color:#0f172a; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(item.title)}</div>
                        <div style="font-size:11px; color:#64748b; display:flex; align-items:center; gap:6px; margin-top:2px;">
                            <span>${escapeHtml(parsed.speaker)}</span>
                            <span class="status-chip ${badge.cls}" style="padding:1px 7px; font-size:9.5px;">${badge.label}</span>
                        </div>
                    </div>
                    <div style="display:flex; gap:6px;">
                        ${hasPdf ? `<a href="${escapeHtml(parsed.pdfUrl)}" target="_blank" rel="noopener noreferrer" class="hq-icon-btn" style="background:#e0f2fe;color:#0284c7;text-decoration:none;" title="Open PDF">
                            <i class="fa-solid fa-file-arrow-down"></i>
                        </a>` : ''}
                        <button type="button" class="hq-icon-btn lib-outline-del-btn" data-id="${escapeHtml(item.id)}" data-pdf="${escapeHtml(parsed.pdfUrl)}" style="background:#fef2f2;color:#dc2626;" title="Delete Outline">
                            <i class="fa-solid fa-trash-can"></i>
                        </button>
                    </div>
                </div>
            `;
        }).join('');

        listEl.querySelectorAll('.lib-outline-del-btn').forEach((btn) => {
            btn.addEventListener('click', async () => {
                if (!confirm('Delete this study outline / PDF from the member Library?')) return;
                const storagePath = extractBucketPathFromPublicUrl(btn.dataset.pdf);
                await supabase.from('library_outlines').delete().eq('id', btn.dataset.id);
                if (storagePath) {
                    await supabase.storage.from(MEDIA_BUCKET_NAME).remove([storagePath]).catch(() => {});
                }
                loadAdminOutlineList();
            });
        });
    }

    document.getElementById('admin-video-library-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const title = document.getElementById('lib-video-title').value.trim();
        const speaker = document.getElementById('lib-video-speaker').value.trim();
        const method = document.getElementById('lib-video-method').value;
        const btn = document.getElementById('lib-video-submit-btn');

        let videoUrl = '';
        let file = null;
        if (method === 'url') {
            videoUrl = document.getElementById('lib-video-url').value.trim();
            if (!videoUrl) return;
        } else {
            file = document.getElementById('lib-video-file')?.files?.[0];
            if (!file) return;
        }

        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving Video...';

        try {
            if (file) {
                const uploaded = await uploadMediaFileToBucketOrFallback(supabase, file, {
                    folder: 'videos',
                    defaultExt: 'mp4',
                    maxInlineBytes: 2.2 * 1024 * 1024,
                    onStatus: (msg) => {
                        btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> ${escapeHtml(msg)}`;
                    }
                });
                videoUrl = uploaded.url;
            }

            const { error } = await supabase.from('video_tracks').insert({
                title,
                speaker,
                video_url: videoUrl
            });
            if (error) throw error;

            e.target.reset();
            document.getElementById('lib-video-url-group').style.display = 'block';
            document.getElementById('lib-video-file-group').style.display = 'none';
            document.getElementById('lib-video-url').required = true;
            document.getElementById('lib-video-file').required = false;
            await loadAdminVideoList();
            alert('Video added to the member Resource Library!');
        } catch (err) {
            alert('Failed to add video: ' + (err?.message || err));
        } finally {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-plus"></i> Add Video to Library';
        }
    });

    document.getElementById('admin-outline-library-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const title = document.getElementById('lib-outline-title').value.trim();
        const speaker = document.getElementById('lib-outline-speaker').value.trim() || 'Pastor W.F. Kumuyi';
        const mode = document.getElementById('lib-outline-method').value;
        const textNotes = document.getElementById('lib-outline-notes').value.trim();
        const btn = document.getElementById('lib-outline-submit-btn');

        let pdfUrl = '';
        let file = null;
        if (mode === 'url') {
            pdfUrl = document.getElementById('lib-outline-url').value.trim();
            if (!pdfUrl) return;
        } else if (mode === 'file') {
            file = document.getElementById('lib-outline-file')?.files?.[0];
            if (!file) return;
        } else if (!textNotes) {
            alert('Please enter your Study Outline notes.');
            return;
        }

        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Publishing Outline...';

        try {
            if (file) {
                const uploaded = await uploadMediaFileToBucketOrFallback(supabase, file, {
                    folder: 'outlines',
                    defaultExt: 'pdf',
                    maxInlineBytes: 2.2 * 1024 * 1024,
                    onStatus: (msg) => {
                        btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> ${escapeHtml(msg)}`;
                    }
                });
                pdfUrl = uploaded.url;
            }

            const packedContent = JSON.stringify({
                speaker,
                pdfUrl,
                text: textNotes
            });

            const { error } = await supabase.from('library_outlines').insert({
                title,
                content: packedContent
            });
            if (error) throw error;

            e.target.reset();
            document.getElementById('lib-outline-file-group').style.display = 'block';
            document.getElementById('lib-outline-url-group').style.display = 'none';
            document.getElementById('lib-outline-file').required = true;
            document.getElementById('lib-outline-url').required = false;
            document.getElementById('lib-outline-notes').required = false;
            await loadAdminOutlineList();
            alert('Study Outline / PDF published cleanly to the Library!');
        } catch (err) {
            alert('Failed to publish outline: ' + (err?.message || err));
        } finally {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-plus"></i> Publish Outline / PDF';
        }
    });

    loadAdminVideoList();
    loadAdminOutlineList();
}
