package org.dclmosun2.app.data

import android.content.Context
import android.net.Uri
import android.util.Base64
import android.util.Base64InputStream
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.ConnectionPool
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

sealed class RealtimeEvent {
    data class LiveAudioUpdated(val settings: LiveAudioSettings) : RealtimeEvent()
    data class LiveVideoUpdated(val settings: LiveVideoSettings) : RealtimeEvent()
    data class LiveChatConfigUpdated(val config: LiveChatConfig) : RealtimeEvent()
    data object ForceEndLiveStream : RealtimeEvent()
    data object RefreshBanners : RealtimeEvent()
    data class RadioListenerCountChanged(val count: Int) : RealtimeEvent()
    data class VideoViewerCountChanged(val count: Int) : RealtimeEvent()
    data class LiveChatInserted(val msg: ChatMessage) : RealtimeEvent()
    data class LiveChatDeleted(val messageId: String) : RealtimeEvent()
    data class LiveReactionInserted(val emoji: String) : RealtimeEvent()
    data class RadioTracksChanged(val dummy: Long = System.currentTimeMillis()) : RealtimeEvent()
}

class SupabaseRepository(context: Context, private val prefs: LocalPrefsStore) {

    companion object {
        const val SUPABASE_URL = "https://tllrbrrvhslwcqioguxy.supabase.co"
        const val SUPABASE_ANON_KEY =
            "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRsbHJicnJ2aHNsd2NxaW9ndXh5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEzODY0MzgsImV4cCI6MjA5Njk2MjQzOH0.qSPUCzF-sSEpDQhxrlR6oE0aHk9r9gbKI27B9NsCxCE"
        private val JSON_MEDIA = "application/json; charset=utf-8".toMediaType()
    }

    private val appContext = context.applicationContext
    private val cacheDir = File(appContext.cacheDir, "dclm_media").apply { mkdirs() }
    private val audioCacheDir = File(appContext.filesDir, "audio_cache").apply { mkdirs() }

    val httpClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .connectionPool(ConnectionPool(6, 5, TimeUnit.MINUTES))
        .build()

    // Dedicated longer-timeout client for large multi-MB DB-inline fallback audio fetches
    private val mediaHttpClient: OkHttpClient = httpClient.newBuilder()
        .readTimeout(45, TimeUnit.SECONDS)
        .callTimeout(60, TimeUnit.SECONDS)
        .build()

    private val defaultTracks = listOf(
        RadioTrack("2", "THINGS ARE NOT THE SAME ANYMORE", "DLSO CHOIR", 660L, "asset:///audio/radio_track_2.mp3", "2026-06-14T11:51:12.705472+00:00"),
        RadioTrack("3", "THATS ENOUGH", "DLCF CHOIR", 368L, "asset:///audio/radio_track_3.mp3", "2026-08-29T15:19:45.13627+00:00"),
        RadioTrack("4", "GBA MBA DELE", "ADULT CHOIR", 180L, "", "2026-09-28T15:05:47.273708+00:00")
    )

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val _events = MutableSharedFlow<RealtimeEvent>(extraBufferCapacity = 32)
    val events: SharedFlow<RealtimeEvent> = _events

    @Volatile private var lastSeenLiveUpdated: String? = null
    @Volatile private var ws: WebSocket? = null
    @Volatile private var wsConnected = false
    private val refSeq = AtomicInteger(1)
    private var heartbeatJob: Job? = null
    private var reconnectJob: Job? = null

    private val deviceId = prefs.getDeviceListenerKey()
    private val radioListeners = linkedMapOf<String, Long>()
    private val videoViewers = linkedMapOf<String, Long>()
    @Volatile private var isRadioActive = false
    @Volatile private var isVideoActive = false

    fun getDefaultRadioTracks(): List<RadioTrack> = defaultTracks

    private fun restGet(pathAndQuery: String, extraPrefer: String? = null): String? {
        val reqBuilder = Request.Builder()
            .url("$SUPABASE_URL/rest/v1/$pathAndQuery")
            .header("apikey", SUPABASE_ANON_KEY)
            .header("Authorization", "Bearer $SUPABASE_ANON_KEY")
        if (extraPrefer != null) reqBuilder.header("Prefer", extraPrefer)
        httpClient.newCall(reqBuilder.build()).execute().use { res ->
            if (!res.isSuccessful) return null
            return res.body?.string()
        }
    }

    private fun restPost(table: String, bodyJson: String, upsert: Boolean = false): Pair<Boolean, String?> {
        val builder = Request.Builder()
            .url("$SUPABASE_URL/rest/v1/$table")
            .header("apikey", SUPABASE_ANON_KEY)
            .header("Authorization", "Bearer $SUPABASE_ANON_KEY")
            .header("Content-Type", "application/json")
            .post(bodyJson.toRequestBody(JSON_MEDIA))
        if (upsert) {
            builder.header("Prefer", "resolution=merge-duplicates,return=representation")
        }
        httpClient.newCall(builder.build()).execute().use { res ->
            return res.isSuccessful to res.body?.string()
        }
    }

    fun resolveDisplayableImage(raw: String?, stableKey: String): Any? {
        val trimmed = raw?.trim().orEmpty()
        if (trimmed.isEmpty()) return null
        if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) return trimmed
        if (trimmed.startsWith("/dclm")) return File(appContext.filesDir, "logo_placeholder").let { "file:///android_asset/dclm_logo.png" }
        if (!trimmed.startsWith("data:image")) return "file:///android_asset/dclm_logo.png"

        val safeName = stableKey.replace("[^a-zA-Z0-9_-]".toRegex(), "_") + "_" + trimmed.hashCode().toUInt()
        val out = File(cacheDir, "$safeName.img")
        if (out.exists() && out.length() > 0) return out

        val idx = trimmed.indexOf("base64,")
        if (idx == -1) return null
        return try {
            val bytes = Base64.decode(trimmed.substring(idx + 7), Base64.DEFAULT)
            FileOutputStream(out).use { it.write(bytes) }
            out
        } catch (_: Exception) {
            null
        }
    }

    suspend fun fetchLiveAudioSettings(forceFull: Boolean = false): LiveAudioSettings? = withContext(Dispatchers.IO) {
        try {
            if (!forceFull && lastSeenLiveUpdated != null) {
                val metaRaw = restGet("app_settings?key=eq.live_audio&select=last_updated") ?: return@withContext null
                val arr = JSONArray(metaRaw)
                if (arr.length() > 0) {
                    val remoteUpdated = arr.getJSONObject(0).optString("last_updated")
                    if (remoteUpdated == lastSeenLiveUpdated) {
                        return@withContext null
                    }
                }
            }
            val raw = restGet("app_settings?key=eq.live_audio&select=value,last_updated") ?: return@withContext null
            val arr = JSONArray(raw)
            if (arr.length() == 0) return@withContext null
            val row = arr.getJSONObject(0)
            val v = row.optJSONObject("value") ?: return@withContext null
            val updated = row.optString("last_updated", v.optString("lastUpdated"))
            lastSeenLiveUpdated = updated
            parseLiveAudio(v, updated)
        } catch (_: Exception) {
            null
        }
    }

    private fun parseLiveAudio(v: JSONObject, updated: String = ""): LiveAudioSettings {
        val rawBanner = v.optString("bannerUrl").trim()
        val resolvedBanner = if (rawBanner.startsWith("data:image")) {
            val file = resolveDisplayableImage(rawBanner, "live_banner")
            if (file is File) Uri.fromFile(file).toString() else rawBanner
        } else rawBanner

        return LiveAudioSettings(
            audioUrl = v.optString("audioUrl").trim(),
            wsUrl = v.optString("wsUrl").trim(),
            isLive = v.optBoolean("isLive", false),
            title = v.optString("title"),
            speaker = v.optString("speaker"),
            bannerUrl = resolvedBanner,
            lastUpdated = updated.ifBlank { v.optString("lastUpdated") }
        )
    }

    private fun parseLiveChatConfig(v: JSONObject): LiveChatConfig = LiveChatConfig(
        locked = v.optBoolean("locked", false),
        lockedMessage = v.optString("lockedMessage").ifBlank {
            "Live comments are currently locked by Admin."
        }
    )

    suspend fun fetchLiveChatConfig(): LiveChatConfig? = withContext(Dispatchers.IO) {
        try {
            val raw = restGet("app_settings?key=eq.live_chat_config&select=value") ?: return@withContext null
            val arr = JSONArray(raw)
            if (arr.length() == 0) return@withContext null
            val v = arr.getJSONObject(0).optJSONObject("value") ?: return@withContext null
            parseLiveChatConfig(v)
        } catch (_: Exception) {
            null
        }
    }

    private fun parseLiveVideo(v: JSONObject): LiveVideoSettings {
        val rawUrl = v.optString("videoUrl").trim()
        val mode = v.optString("sourceMode").trim()
        val activeFlag = when {
            mode.equals("offline", ignoreCase = true) || rawUrl.isBlank() -> false
            v.has("isLive") -> v.optBoolean("isLive", false)
            else -> true
        }
        return LiveVideoSettings(
            videoUrl = if (activeFlag) rawUrl else "",
            wsVideoUrl = if (activeFlag) v.optString("wsVideoUrl").trim() else "",
            hlsVideoUrl = if (activeFlag) v.optString("hlsVideoUrl").trim() else "",
            title = v.optString("title").trim(),
            mimeType = v.optString("mimeType").trim(),
            sourceMode = mode,
            isLive = activeFlag,
            announcement = v.optString("announcement").ifBlank {
                "Check back later or join Radio to listen to soul-inspiring sermons and music."
            }
        )
    }

    suspend fun fetchLiveVideoSettings(): LiveVideoSettings? = withContext(Dispatchers.IO) {
        try {
            val raw = restGet("app_settings?key=eq.live_video&select=value") ?: return@withContext null
            val arr = JSONArray(raw)
            if (arr.length() == 0) return@withContext null
            val v = arr.getJSONObject(0).optJSONObject("value") ?: return@withContext null
            parseLiveVideo(v)
        } catch (_: Exception) {
            null
        }
    }

    suspend fun fetchLatestAppRelease(): org.dclmosun2.app.update.AppReleaseInfo? = withContext(Dispatchers.IO) {
        val fromSupabase = try {
            val raw = restGet("app_settings?key=eq.app_release&select=value,last_updated")
            val arr = if (!raw.isNullOrBlank()) JSONArray(raw) else null
            if (arr != null && arr.length() > 0) {
                val row = arr.getJSONObject(0)
                org.dclmosun2.app.update.AppUpdater.parseReleaseJson(
                    row.optJSONObject("value"),
                    row.optString("last_updated", "")
                )
            } else null
        } catch (_: Exception) {
            null
        }
        val fromManifest = org.dclmosun2.app.update.AppUpdater.fetchFallbackManifestRelease(httpClient)
        org.dclmosun2.app.update.AppUpdater.selectNewerRelease(fromSupabase, fromManifest)
    }

    suspend fun fetchBanners(): List<BannerItem> = withContext(Dispatchers.IO) {
        try {
            val raw = restGet("carousel_banners?select=*&order=created_at.desc") ?: return@withContext emptyList()
            val arr = JSONArray(raw)
            buildList(arr.length()) {
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    val id = o.optString("id")
                    val imgRaw = o.optString("image_url").trim()
                    val resolved = resolveDisplayableImage(imgRaw, "banner_$id")
                    val uriStr = when (resolved) {
                        is File -> Uri.fromFile(resolved).toString()
                        is String -> resolved
                        else -> imgRaw
                    }
                    if (uriStr.isNotBlank()) {
                        add(BannerItem(id = id, imageUrl = uriStr, createdAt = o.optString("created_at")))
                    }
                }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    suspend fun fetchRadioTracksMetadata(): List<RadioTrack> = withContext(Dispatchers.IO) {
        try {
            val raw = restGet("radio_tracks?select=id,title,speaker,duration,created_at&order=created_at.asc")
                ?: return@withContext emptyList()
            val arr = JSONArray(raw)
            val defaultsById = defaultTracks.associateBy { it.id }
            val result = buildList(arr.length()) {
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    val id = o.optString("id")
                    val fallbackUrl = defaultsById[id]?.audioUrl.orEmpty()
                    add(
                        RadioTrack(
                            id = id,
                            title = o.optString("title"),
                            speaker = o.optString("speaker", "DCLM Choir"),
                            durationSec = o.optLong("duration", 300L).coerceAtLeast(1L),
                            audioUrl = fallbackUrl,
                            createdAt = o.optString("created_at")
                        )
                    )
                }
            }
            if (result.isNotEmpty()) prefs.saveRadioMetadataCache(result)
            result
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun normalizeDirectMediaUrl(url: String): String {
        val trimmed = url.trim()
        if (trimmed.contains("dropbox.com")) {
            return if (trimmed.contains("dl=0")) trimmed.replace("dl=0", "raw=1")
            else trimmed + (if (trimmed.contains("?")) "&raw=1" else "?raw=1")
        }
        if (trimmed.contains("drive.google.com")) {
            val dMatch = Regex("/file/d/([a-zA-Z0-9_-]+)").find(trimmed)
            val idMatch = Regex("id=([a-zA-Z0-9_-]+)").find(trimmed)
            val fileId = dMatch?.groupValues?.getOrNull(1) ?: idMatch?.groupValues?.getOrNull(1)
            if (!fileId.isNullOrBlank()) {
                return "https://docs.google.com/uc?export=download&id=$fileId"
            }
        }
        return trimmed
    }

    suspend fun resolveTrackAudioUri(trackId: String, hintUrl: String = ""): String = withContext(Dispatchers.IO) {
        if (trackId == "2") return@withContext "asset:///audio/radio_track_2.mp3"
        if (trackId == "3") return@withContext "asset:///audio/radio_track_3.mp3"

        if (hintUrl.isNotBlank() && !hintUrl.startsWith("data:")) {
            return@withContext normalizeDirectMediaUrl(hintUrl)
        }

        val typedExts = listOf("mp3", "wav", "m4a", "ogg", "aac")
        for (ext in typedExts) {
            val f = File(audioCacheDir, "track_$trackId.$ext")
            if (f.exists() && f.length() > 1024) {
                return@withContext Uri.fromFile(f).toString()
            }
        }
        val legacyBin = File(audioCacheDir, "track_$trackId.bin")
        if (legacyBin.exists() && legacyBin.length() > 1024) {
            val mp3Target = File(audioCacheDir, "track_$trackId.mp3")
            if (legacyBin.renameTo(mp3Target)) {
                return@withContext Uri.fromFile(mp3Target).toString()
            }
            return@withContext Uri.fromFile(legacyBin).toString()
        }

        try {
            val req = Request.Builder()
                .url("$SUPABASE_URL/rest/v1/radio_tracks?id=eq.${URLEncoder.encode(trackId, "UTF-8")}&select=audio_url")
                .header("apikey", SUPABASE_ANON_KEY)
                .header("Authorization", "Bearer $SUPABASE_ANON_KEY")
                .build()
            mediaHttpClient.newCall(req).execute().use { res ->
                if (!res.isSuccessful) return@withContext ""
                val stream = res.body?.byteStream() ?: return@withContext ""
                val resolved = parseAndStreamAudioUrlField(stream, trackId)
                if (resolved.isNotBlank()) return@withContext resolved
            }
        } catch (_: Exception) {
        }
        ""
    }

    /**
     * Streams {"audio_url":"..."} without loading multi-megabyte base64 WAV strings into Kotlin heap.
     */
    private fun parseAndStreamAudioUrlField(rawStream: InputStream, trackId: String): String {
        val bis = BufferedInputStream(rawStream, 16 * 1024)
        val headerBuf = StringBuilder(256)
        var b: Int
        var foundColonQuote = false
        while (bis.read().also { b = it } != -1 && headerBuf.length < 512) {
            headerBuf.append(b.toChar())
            if (headerBuf.endsWith("\"audio_url\":\"")) {
                foundColonQuote = true
                break
            }
        }
        if (!foundColonQuote) return ""

        val prefixCheck = StringBuilder(64)
        while (prefixCheck.length < 48 && bis.read().also { b = it } != -1) {
            val ch = b.toChar()
            if (ch == '"') {
                return normalizeDirectMediaUrl(prefixCheck.toString())
            }
            prefixCheck.append(ch)
            if (prefixCheck.endsWith("base64,")) break
        }

        if (!prefixCheck.endsWith("base64,")) {
            val rest = StringBuilder(prefixCheck.toString())
            while (bis.read().also { b = it } != -1 && rest.length < 4096) {
                val ch = b.toChar()
                if (ch == '"') break
                rest.append(ch)
            }
            return normalizeDirectMediaUrl(rest.toString())
        }

        val mimeHint = prefixCheck.toString().lowercase()
        val ext = when {
            mimeHint.contains("audio/wav") || mimeHint.contains("audio/x-wav") -> "wav"
            mimeHint.contains("audio/mp4") || mimeHint.contains("audio/m4a") || mimeHint.contains("aac") -> "m4a"
            mimeHint.contains("audio/ogg") -> "ogg"
            else -> "mp3"
        }
        val tmpFile = File(audioCacheDir, "track_${trackId}.tmp")
        val finalFile = File(audioCacheDir, "track_${trackId}.$ext")
        val quoteStoppingStream = object : InputStream() {
            private var done = false
            override fun read(): Int {
                if (done) return -1
                val next = bis.read()
                if (next == -1 || next == '"'.code) {
                    done = true
                    return -1
                }
                return next
            }
            override fun read(out: ByteArray, off: Int, len: Int): Int {
                if (done) return -1
                var count = 0
                while (count < len) {
                    val next = bis.read()
                    if (next == -1 || next == '"'.code) {
                        done = true
                        break
                    }
                    out[off + count] = next.toByte()
                    count++
                }
                return if (count == 0) -1 else count
            }
        }

        return try {
            Base64InputStream(quoteStoppingStream, Base64.DEFAULT).use { decoded ->
                FileOutputStream(tmpFile).use { fos ->
                    val buf = ByteArray(16 * 1024)
                    while (true) {
                        val read = decoded.read(buf)
                        if (read <= 0) break
                        fos.write(buf, 0, read)
                    }
                }
            }
            if (finalFile.exists()) finalFile.delete()
            tmpFile.renameTo(finalFile)
            Uri.fromFile(finalFile).toString()
        } catch (_: Exception) {
            tmpFile.delete()
            ""
        }
    }

    suspend fun fetchVideoTracks(): List<VideoTrack> = withContext(Dispatchers.IO) {
        try {
            val raw = restGet("video_tracks?select=*&order=created_at.desc") ?: return@withContext emptyList()
            val arr = JSONArray(raw)
            buildList(arr.length()) {
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    val vUrl = normalizeDirectMediaUrl(o.optString("video_url").ifBlank { o.optString("videoUrl") })
                    if (vUrl.isNotBlank()) {
                        add(
                            VideoTrack(
                                id = o.optString("id"),
                                title = o.optString("title", "Sermon Video"),
                                speaker = o.optString("speaker", "DCLM Osun II"),
                                videoUrl = vUrl,
                                category = o.optString("category", "Video Archive"),
                                createdAt = o.optString("created_at")
                            )
                        )
                    }
                }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    suspend fun fetchOutlines(): List<OutlineItem> = withContext(Dispatchers.IO) {
        try {
            val raw = restGet("library_outlines?select=*&order=created_at.desc") ?: return@withContext emptyList()
            val arr = JSONArray(raw)
            buildList(arr.length()) {
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    val rawContent = o.optCleanString("content").trim()
                    var parsedSpeaker = o.optCleanString("speaker").ifBlank { o.optCleanString("author") }
                    var parsedText = ""
                    var parsedPdf = normalizeDirectMediaUrl(o.optCleanString("pdf_url").ifBlank { o.optCleanString("file_url") })

                    if (rawContent.startsWith("{")) {
                        runCatching {
                            val cj = JSONObject(rawContent)
                            if (parsedSpeaker.isBlank()) {
                                parsedSpeaker = cj.optCleanString("speaker").ifBlank { cj.optCleanString("author") }
                            }
                            parsedText = cj.optCleanString("text").ifBlank { cj.optCleanString("summary") }
                            if (parsedPdf.isBlank()) {
                                parsedPdf = normalizeDirectMediaUrl(cj.optCleanString("pdfUrl").ifBlank { cj.optCleanString("pdf_url") })
                            }
                        }
                    } else if (rawContent.startsWith("http://", ignoreCase = true) ||
                        rawContent.startsWith("https://", ignoreCase = true) ||
                        rawContent.startsWith("data:", ignoreCase = true) ||
                        rawContent.startsWith("/")
                    ) {
                        if (parsedPdf.isBlank()) parsedPdf = normalizeDirectMediaUrl(rawContent)
                    } else {
                        parsedText = rawContent
                    }

                    add(
                        OutlineItem(
                            id = o.optString("id"),
                            title = o.optString("title", "Study Outline"),
                            speaker = parsedSpeaker.ifBlank { "DCLM Osun II" },
                            content = parsedText,
                            pdfUrl = parsedPdf,
                            createdAt = o.optString("created_at")
                        )
                    )
                }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    private fun JSONObject.optCleanString(key: String, fallback: String = ""): String {
        if (!has(key) || isNull(key)) return fallback
        val value = optString(key, fallback)
        return if (value == "null") fallback else value
    }

    private fun getPhoneFormats(rawPhone: String): List<String> {
        val cleaned = rawPhone.replace("[^+\\d]".toRegex(), "")
        val list = linkedSetOf(rawPhone.trim(), cleaned)
        if (cleaned.startsWith("+234")) {
            val local = cleaned.substring(4)
            list.add("0$local")
            list.add(local)
            list.add("234$local")
        } else if (cleaned.startsWith("0") && cleaned.length >= 10) {
            val bare = cleaned.substring(1)
            list.add("+234$bare")
            list.add("234$bare")
            list.add(bare)
        } else if (cleaned.length == 10 && !cleaned.startsWith("+")) {
            list.add("+234$cleaned")
            list.add("0$cleaned")
            list.add("234$cleaned")
        }
        return list.filter { it.isNotBlank() }
    }

    suspend fun signInByPhone(rawPhone: String): Result<UserProfile> = withContext(Dispatchers.IO) {
        try {
            val formats = getPhoneFormats(rawPhone)
            val inClause = formats.joinToString(",") { "\"${it.replace("\"", "")}\"" }
            val encoded = URLEncoder.encode("($inClause)", "UTF-8")
            val raw = restGet("users?select=*&phone=in.$encoded&limit=1")
                ?: return@withContext Result.failure(Exception("Network error verifying account"))
            val arr = JSONArray(raw)
            if (arr.length() == 0) {
                return@withContext Result.failure(Exception("Phone number is not registered yet. Please create an account."))
            }
            val d = arr.getJSONObject(0)
            val profile = UserProfile(
                uid = d.optCleanString("id"),
                firstName = d.optCleanString("first_name"),
                lastName = d.optCleanString("last_name"),
                phone = d.optCleanString("phone"),
                region = d.optCleanString("region"),
                group = d.optCleanString("group_name"),
                profileImage = d.optCleanString("profile_image"),
                isAdmin = d.optBoolean("is_admin", false),
                isLoggedIn = true
            )
            prefs.saveProfile(profile)
            Result.success(profile)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun signUpMember(
        firstName: String,
        lastName: String,
        rawPhone: String,
        region: String,
        group: String,
        profileImageBase64: String = ""
    ): Result<UserProfile> = withContext(Dispatchers.IO) {
        try {
            val digits = rawPhone.replace("\\D".toRegex(), "")
            val normalizedPhone = if (rawPhone.trim().startsWith("+")) {
                "+" + digits
            } else {
                val bare = if (digits.startsWith("0")) digits.substring(1) else digits
                "+234$bare"
            }
            val uid = prefs.getOrCreateAnonUid()
            val avatarPayload = profileImageBase64.trim().ifBlank { "/dclm logo.png" }
            val payload = JSONObject().apply {
                put("id", uid)
                put("first_name", firstName.trim())
                put("last_name", lastName.trim())
                put("phone", normalizedPhone)
                put("region", region.trim())
                put("group_name", group.trim())
                put("profile_image", avatarPayload)
                put("is_admin", false)
                put("role", "member")
            }
            val (ok, body) = restPost("users", payload.toString(), upsert = true)
            if (!ok) {
                return@withContext Result.failure(Exception("Registration failed (${body ?: "server error"})"))
            }
            val profile = UserProfile(
                uid = uid,
                firstName = firstName.trim(),
                lastName = lastName.trim(),
                phone = normalizedPhone,
                region = region.trim(),
                group = group.trim(),
                profileImage = avatarPayload,
                isAdmin = false,
                isLoggedIn = true
            )
            prefs.saveProfile(profile)
            Result.success(profile)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun refreshLoggedInProfile(uid: String): UserProfile? = withContext(Dispatchers.IO) {
        try {
            val raw = restGet("users?select=*&id=eq.${URLEncoder.encode(uid, "UTF-8")}&limit=1") ?: return@withContext null
            val arr = JSONArray(raw)
            if (arr.length() == 0) return@withContext null
            val d = arr.getJSONObject(0)
            val profile = UserProfile(
                uid = d.optCleanString("id", uid),
                firstName = d.optCleanString("first_name"),
                lastName = d.optCleanString("last_name"),
                phone = d.optCleanString("phone"),
                region = d.optCleanString("region"),
                group = d.optCleanString("group_name"),
                profileImage = d.optCleanString("profile_image"),
                isAdmin = d.optBoolean("is_admin", false),
                isLoggedIn = true
            )
            prefs.saveProfile(profile)
            profile
        } catch (_: Exception) {
            null
        }
    }

    suspend fun fetchDepartments(): List<DepartmentItem> = withContext(Dispatchers.IO) {
        try {
            val raw = restGet("workforce_departments?select=*") ?: return@withContext emptyList()
            val arr = JSONArray(raw)
            buildList(arr.length()) {
                for (i in 0 until arr.length()) {
                    val d = arr.getJSONObject(i)
                    val dutiesArr = d.optJSONArray("duties")
                    val duties = if (dutiesArr != null) {
                        List(dutiesArr.length()) { idx -> dutiesArr.optString(idx) }
                    } else emptyList()
                    add(
                        DepartmentItem(
                            id = d.optString("id"),
                            name = d.optString("name"),
                            icon = d.optString("icon"),
                            description = d.optString("description"),
                            meetingSchedule = d.optString("meeting_schedule"),
                            leaderName = d.optString("leader_name"),
                            duties = duties,
                            announcements = d.optString("announcements")
                        )
                    )
                }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    suspend fun fetchMyDeptApplications(uid: String): List<DeptApplicationItem> = withContext(Dispatchers.IO) {
        try {
            val raw = restGet("workforce_applications?select=*&user_id=eq.${URLEncoder.encode(uid, "UTF-8")}")
                ?: return@withContext emptyList()
            val arr = JSONArray(raw)
            buildList(arr.length()) {
                for (i in 0 until arr.length()) {
                    val a = arr.getJSONObject(i)
                    add(
                        DeptApplicationItem(
                            id = a.optString("id"),
                            departmentId = a.optString("department_id"),
                            departmentName = a.optString("department_name"),
                            status = a.optString("status", "pending")
                        )
                    )
                }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    private fun isoNowUtc(): String {
        val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        fmt.timeZone = TimeZone.getTimeZone("UTC")
        return fmt.format(Date())
    }

    suspend fun submitDeptApplication(uid: String, deptId: String): Boolean = withContext(Dispatchers.IO) {
        val payload = JSONObject().apply {
            put("user_id", uid)
            put("department_id", deptId)
            put("status", "pending")
            put("submitted_at", isoNowUtc())
        }
        restPost("workforce_applications", payload.toString()).first
    }

    suspend fun fetchUnitMessages(deptId: String): List<DeptMessage> = withContext(Dispatchers.IO) {
        try {
            val raw = restGet("workforce_unit_messages?select=*&department_id=eq.${URLEncoder.encode(deptId, "UTF-8")}&order=timestamp.asc")
                ?: return@withContext emptyList()
            val arr = JSONArray(raw)
            buildList(arr.length()) {
                for (i in 0 until arr.length()) {
                    val m = arr.getJSONObject(i)
                    add(
                        DeptMessage(
                            id = m.optString("id"),
                            senderName = m.optString("username", "Member"),
                            text = m.optString("text"),
                            isAdmin = m.optBoolean("is_admin", false),
                            createdAt = m.optString("timestamp")
                        )
                    )
                }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    suspend fun sendUnitMessage(deptId: String, uid: String, username: String, text: String): Boolean =
        withContext(Dispatchers.IO) {
            val payload = JSONObject().apply {
                put("department_id", deptId)
                put("user_id", uid)
                put("username", username)
                put("text", text)
                put("timestamp", isoNowUtc())
            }
            restPost("workforce_unit_messages", payload.toString()).first
        }

    suspend fun fetchCellLocations(): List<CellLocation> = withContext(Dispatchers.IO) {
        try {
            val raw = restGet("cell_locations?select=*") ?: return@withContext emptyList()
            val arr = JSONArray(raw)
            buildList(arr.length()) {
                for (i in 0 until arr.length()) {
                    val c = arr.getJSONObject(i)
                    add(
                        CellLocation(
                            id = c.optString("id"),
                            name = c.optString("name"),
                            address = c.optString("address"),
                            leaderName = c.optString("leader_name"),
                            leaderPhone = c.optString("leader_phone"),
                            meetingSchedule = c.optString("meeting_schedule"),
                            region = c.optString("region"),
                            latitude = if (c.has("latitude") && !c.isNull("latitude")) c.optDouble("latitude") else null,
                            longitude = if (c.has("longitude") && !c.isNull("longitude")) c.optDouble("longitude") else null
                        )
                    )
                }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    suspend fun fetchSupportTickets(uid: String): List<SupportTicket> = withContext(Dispatchers.IO) {
        try {
            val raw = restGet("support_tickets?select=*&user_id=eq.${URLEncoder.encode(uid, "UTF-8")}&order=created_at.desc")
                ?: return@withContext emptyList()
            val arr = JSONArray(raw)
            buildList(arr.length()) {
                for (i in 0 until arr.length()) {
                    val t = arr.getJSONObject(i)
                    add(
                        SupportTicket(
                            id = t.optString("id"),
                            issueType = t.optString("issue_type"),
                            details = t.optString("details"),
                            status = t.optString("status", "open"),
                            reply = t.optString("reply"),
                            createdAt = t.optString("created_at")
                        )
                    )
                }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    suspend fun submitSupportTicket(uid: String, issueType: String, details: String): Boolean =
        withContext(Dispatchers.IO) {
            val payload = JSONObject().apply {
                put("user_id", uid)
                put("issue_type", issueType)
                put("details", details)
                put("status", "open")
                put("created_at", isoNowUtc())
            }
            restPost("support_tickets", payload.toString()).first
        }

    suspend fun fetchLiveChatMessages(): List<ChatMessage> = withContext(Dispatchers.IO) {
        try {
            val raw = restGet("live_chat_messages?select=*&order=timestamp.desc&limit=50") ?: return@withContext emptyList()
            val arr = JSONArray(raw)
            buildList(arr.length()) {
                for (i in arr.length() - 1 downTo 0) {
                    val r = arr.getJSONObject(i)
                    add(
                        ChatMessage(
                            id = r.optString("id"),
                            senderName = r.optString("sender_name").ifBlank { r.optString("username", "Guest") },
                            text = r.optString("message_text").ifBlank { r.optString("text") },
                            location = r.optString("location", "Osun II"),
                            isAdmin = r.optBoolean("is_admin", false) || r.optString("role") == "admin"
                        )
                    )
                }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    suspend fun sendLiveChatMessage(senderName: String, location: String, text: String): Boolean =
        withContext(Dispatchers.IO) {
            val payload = JSONObject().apply {
                put("sender_name", senderName)
                put("message_text", text)
                put("location", location.ifBlank { "Osun II" })
                put("is_admin", false)
                put("role", "member")
                put("timestamp", isoNowUtc())
            }
            restPost("live_chat_messages", payload.toString()).first
        }

    suspend fun sendLiveReaction(emoji: String) = withContext(Dispatchers.IO) {
        try {
            restPost("live_reactions", JSONObject().apply { put("emoji", emoji) }.toString())
        } catch (_: Exception) {
        }
    }

    fun startRealtime() {
        if (ws != null) return
        val wsUrl = SUPABASE_URL.replace("https://", "wss://") +
            "/realtime/v1/websocket?apikey=$SUPABASE_ANON_KEY&vsn=1.0.0"
        val req = Request.Builder().url(wsUrl).build()
        ws = httpClient.newWebSocket(req, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                wsConnected = true
                joinTopic(
                    "realtime:dclm_live_radio_listeners_v1",
                    JSONObject().put("config", JSONObject().put("broadcast", JSONObject().put("self", true)))
                )
                joinTopic(
                    "realtime:app_settings_sync",
                    JSONObject().put(
                        "config",
                        JSONObject().put(
                            "postgres_changes",
                            JSONArray().put(
                                JSONObject().put("event", "*").put("schema", "public").put("table", "app_settings")
                            )
                        )
                    )
                )
                joinTopic(
                    "realtime:banners_sync",
                    JSONObject().put(
                        "config",
                        JSONObject().put(
                            "postgres_changes",
                            JSONArray().put(
                                JSONObject().put("event", "*").put("schema", "public").put("table", "carousel_banners")
                            )
                        )
                    )
                )
                joinTopic(
                    "realtime:radio_tracks_sync",
                    JSONObject().put(
                        "config",
                        JSONObject().put(
                            "postgres_changes",
                            JSONArray().put(
                                JSONObject().put("event", "*").put("schema", "public").put("table", "radio_tracks")
                            )
                        )
                    )
                )
                sendBroadcast("realtime:dclm_live_radio_listeners_v1", "radio_who_is_listening", JSONObject().put("from", deviceId))
                broadcastRadioPresence(isRadioActive)
                startHeartbeat()
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                handleWsMessage(text)
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                cleanupAndScheduleReconnect()
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                cleanupAndScheduleReconnect()
            }
        })
    }

    fun enableWatchLiveRealtime() {
        if (!wsConnected) return
        joinTopic(
            "realtime:dclm_live_video_viewers_v1",
            JSONObject().put("config", JSONObject().put("broadcast", JSONObject().put("self", true)))
        )
        joinTopic(
            "realtime:public:live_chat_messages",
            JSONObject().put(
                "config",
                JSONObject().put(
                    "postgres_changes",
                    JSONArray().put(
                        JSONObject().put("event", "*").put("schema", "public").put("table", "live_chat_messages")
                    )
                )
            )
        )
        joinTopic(
            "realtime:public:live_reactions",
            JSONObject().put(
                "config",
                JSONObject().put(
                    "postgres_changes",
                    JSONArray().put(
                        JSONObject().put("event", "INSERT").put("schema", "public").put("table", "live_reactions")
                    )
                )
            )
        )
        sendBroadcast("realtime:dclm_live_video_viewers_v1", "video_who_is_watching", JSONObject().put("from", deviceId))
    }

    fun setRadioListeningPresence(active: Boolean) {
        isRadioActive = active
        if (active) radioListeners[deviceId] = System.currentTimeMillis()
        else radioListeners.remove(deviceId)
        emitRadioCount()
        broadcastRadioPresence(active)
    }

    fun setVideoWatchingPresence(active: Boolean) {
        isVideoActive = active
        if (active) videoViewers[deviceId] = System.currentTimeMillis()
        else videoViewers.remove(deviceId)
        emitVideoCount()
        sendBroadcast(
            "realtime:dclm_live_video_viewers_v1",
            "video_viewer_state",
            JSONObject().put("deviceId", deviceId).put("isWatching", active).put("timestamp", System.currentTimeMillis())
        )
    }

    private fun broadcastRadioPresence(active: Boolean) {
        sendBroadcast(
            "realtime:dclm_live_radio_listeners_v1",
            "radio_listener_state",
            JSONObject().put("deviceId", deviceId).put("isListening", active).put("timestamp", System.currentTimeMillis())
        )
    }

    private fun joinTopic(topic: String, payload: JSONObject) {
        sendWsFrame(
            JSONObject()
                .put("topic", topic)
                .put("event", "phx_join")
                .put("payload", payload)
                .put("ref", refSeq.getAndIncrement().toString())
        )
    }

    private fun sendBroadcast(topic: String, eventName: String, body: JSONObject) {
        if (!wsConnected) return
        sendWsFrame(
            JSONObject()
                .put("topic", topic)
                .put("event", "broadcast")
                .put(
                    "payload",
                    JSONObject().put("type", "broadcast").put("event", eventName).put("payload", body)
                )
                .put("ref", refSeq.getAndIncrement().toString())
        )
    }

    private fun sendWsFrame(obj: JSONObject) {
        ws?.send(obj.toString())
    }

    private fun startHeartbeat() {
        heartbeatJob?.cancel()
        heartbeatJob = scope.launch {
            while (isActive && wsConnected) {
                delay(25_000)
                sendWsFrame(
                    JSONObject()
                        .put("topic", "phoenix")
                        .put("event", "heartbeat")
                        .put("payload", JSONObject())
                        .put("ref", refSeq.getAndIncrement().toString())
                )
                if (isRadioActive) broadcastRadioPresence(true)
                emitRadioCount()
                emitVideoCount()
            }
        }
    }

    private fun cleanupAndScheduleReconnect() {
        wsConnected = false
        heartbeatJob?.cancel()
        ws = null
        reconnectJob?.cancel()
        reconnectJob = scope.launch {
            delay(5000)
            startRealtime()
        }
    }

    private fun handleWsMessage(text: String) {
        try {
            val root = JSONObject(text)
            val topic = root.optString("topic")
            val event = root.optString("event")
            val payload = root.optJSONObject("payload") ?: return

            if (event == "broadcast") {
                val bEvent = payload.optString("event")
                val inner = payload.optJSONObject("payload") ?: JSONObject()
                when (bEvent) {
                    "radio_listener_state" -> {
                        val did = inner.optString("deviceId")
                        if (did.isNotBlank()) {
                            if (inner.optBoolean("isListening", false)) {
                                radioListeners[did] = System.currentTimeMillis()
                            } else {
                                radioListeners.remove(did)
                            }
                            emitRadioCount()
                        }
                    }
                    "radio_who_is_listening" -> if (isRadioActive) broadcastRadioPresence(true)
                    "REFRESH_LIVE_AUDIO" -> scope.launch {
                        fetchLiveAudioSettings(forceFull = true)?.let { _events.tryEmit(RealtimeEvent.LiveAudioUpdated(it)) }
                    }
                    "REFRESH_HOME_BANNERS" -> _events.tryEmit(RealtimeEvent.RefreshBanners)
                    "FORCE_END_LIVE_STREAM" -> _events.tryEmit(RealtimeEvent.ForceEndLiveStream)
                    "video_viewer_state" -> {
                        val did = inner.optString("deviceId")
                        if (did.isNotBlank()) {
                            if (inner.optBoolean("isWatching", false)) videoViewers[did] = System.currentTimeMillis()
                            else videoViewers.remove(did)
                            emitVideoCount()
                        }
                    }
                    "video_who_is_watching" -> if (isVideoActive) setVideoWatchingPresence(true)
                }
                return
            }

            if (event == "postgres_changes") {
                val data = payload.optJSONObject("data") ?: return
                val table = data.optString("table")
                val changeType = data.optString("type").uppercase()
                val record = data.optJSONObject("record") ?: JSONObject()
                val oldRecord = data.optJSONObject("old_record") ?: JSONObject()
                when {
                    table == "app_settings" -> {
                        val key = record.optString("key")
                        val valObj = record.optJSONObject("value")
                        if (key == "live_audio" && valObj != null) {
                            _events.tryEmit(RealtimeEvent.LiveAudioUpdated(parseLiveAudio(valObj, record.optString("last_updated"))))
                        } else if (key == "live_video" && valObj != null) {
                            _events.tryEmit(
                                RealtimeEvent.LiveVideoUpdated(parseLiveVideo(valObj))
                            )
                        } else if (key == "live_chat_config" && valObj != null) {
                            _events.tryEmit(RealtimeEvent.LiveChatConfigUpdated(parseLiveChatConfig(valObj)))
                        } else if (key == "app_release" && valObj != null) {
                            org.dclmosun2.app.update.AppUpdater.onRealtimeAppRelease(valObj, record.optString("last_updated"))
                        }
                    }
                    table == "carousel_banners" -> _events.tryEmit(RealtimeEvent.RefreshBanners)
                    table == "radio_tracks" -> _events.tryEmit(RealtimeEvent.RadioTracksChanged())
                    table == "live_chat_messages" -> {
                        if (changeType == "DELETE") {
                            val delId = oldRecord.optString("id").ifBlank { record.optString("id") }
                            _events.tryEmit(RealtimeEvent.LiveChatDeleted(delId))
                        } else {
                            _events.tryEmit(
                                RealtimeEvent.LiveChatInserted(
                                    ChatMessage(
                                        id = record.optString("id"),
                                        senderName = record.optString("sender_name").ifBlank { record.optString("username", "Guest") },
                                        text = record.optString("message_text").ifBlank { record.optString("text") },
                                        location = record.optString("location", "Osun II"),
                                        isAdmin = record.optBoolean("is_admin", false) || record.optString("role") == "admin"
                                    )
                                )
                            )
                        }
                    }
                    table == "live_reactions" -> {
                        val emoji = record.optString("emoji")
                        if (emoji.isNotBlank()) _events.tryEmit(RealtimeEvent.LiveReactionInserted(emoji))
                    }
                }
            }
        } catch (_: Exception) {
        }
    }

    private fun emitRadioCount() {
        val now = System.currentTimeMillis()
        radioListeners.entries.removeIf { it.key != deviceId && now - it.value > 38_000 }
        if (isRadioActive) radioListeners[deviceId] = now
        _events.tryEmit(RealtimeEvent.RadioListenerCountChanged(radioListeners.size))
    }

    private fun emitVideoCount() {
        val now = System.currentTimeMillis()
        videoViewers.entries.removeIf { it.key != deviceId && now - it.value > 38_000 }
        if (isVideoActive) videoViewers[deviceId] = now
        _events.tryEmit(RealtimeEvent.VideoViewerCountChanged(videoViewers.size))
    }
}
