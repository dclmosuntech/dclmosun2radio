package org.dclmosun2.app.update

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.dclmosun2.app.BuildConfig
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream

data class AppReleaseInfo(
    val versionCode: Int = 0,
    val versionName: String = "",
    val apkUrl: String = "",
    val releaseNotes: String = "",
    val mandatory: Boolean = false,
    val publishedAt: String = ""
)

object AppUpdater {
    private const val FALLBACK_MANIFEST_URL = "https://dclmosun2.vercel.app/app-version.json"

    private val _realtimeReleases = MutableSharedFlow<AppReleaseInfo>(extraBufferCapacity = 8)
    val realtimeReleases: SharedFlow<AppReleaseInfo> = _realtimeReleases.asSharedFlow()

    fun parseReleaseJson(obj: JSONObject?, publishedAt: String = ""): AppReleaseInfo? {
        if (obj == null) return null
        val versionCode = obj.optInt("versionCode", 0)
        val versionName = obj.optString("versionName", "").trim()
        val apkUrl = obj.optString("apkUrl", "").trim()
        if (versionCode <= 0 || apkUrl.isBlank()) return null
        return AppReleaseInfo(
            versionCode = versionCode,
            versionName = versionName.ifBlank { versionCode.toString() },
            apkUrl = apkUrl,
            releaseNotes = obj.optString("releaseNotes", "").trim(),
            mandatory = obj.optBoolean("mandatory", false),
            publishedAt = obj.optString("publishedAt", publishedAt).trim()
        )
    }

    fun onRealtimeAppRelease(obj: JSONObject?, updatedAt: String = "") {
        val parsed = parseReleaseJson(obj, updatedAt) ?: return
        if (parsed.versionCode > BuildConfig.VERSION_CODE) {
            _realtimeReleases.tryEmit(parsed)
        }
    }

    suspend fun fetchFallbackManifestRelease(httpClient: OkHttpClient): AppReleaseInfo? =
        withContext(Dispatchers.IO) {
            runCatching {
                val sep = if (FALLBACK_MANIFEST_URL.contains("?")) "&" else "?"
                val req = Request.Builder()
                    .url("${FALLBACK_MANIFEST_URL}${sep}_cb=${System.currentTimeMillis()}")
                    .header("Cache-Control", "no-cache")
                    .build()
                httpClient.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) return@runCatching null
                    val body = res.body?.string() ?: return@runCatching null
                    parseReleaseJson(JSONObject(body))
                }
            }.getOrNull()
        }

    fun selectNewerRelease(vararg candidates: AppReleaseInfo?): AppReleaseInfo? {
        val latest = candidates.filterNotNull().maxByOrNull { it.versionCode } ?: return null
        return if (latest.versionCode > BuildConfig.VERSION_CODE) latest else null
    }

    suspend fun downloadApkUpdate(
        context: Context,
        httpClient: OkHttpClient,
        apkUrl: String,
        onProgress: (Float) -> Unit
    ): Result<File> = withContext(Dispatchers.IO) {
        runCatching {
            val cleanUrl = apkUrl.trim()
            if (!cleanUrl.startsWith("https://")) {
                error("Update download URL must use HTTPS.")
            }
            val dir = File(context.filesDir, "apk_updates").apply { mkdirs() }
            dir.listFiles()?.forEach { old -> runCatching { old.delete() } }

            val targetFile = File(dir, "dclm-osun2-update.apk")
            val sep = if (cleanUrl.contains("?")) "&" else "?"
            val req = Request.Builder()
                .url("${cleanUrl}${sep}_cb=${System.currentTimeMillis()}")
                .header("User-Agent", "DCLM-Osun-II-Updater/${BuildConfig.VERSION_NAME}")
                .build()

            httpClient.newCall(req).execute().use { res ->
                if (!res.isSuccessful) {
                    error("Download failed (HTTP ${res.code}).")
                }
                val body = res.body ?: error("Empty download response.")
                val totalBytes = body.contentLength()
                var downloaded = 0L

                body.byteStream().use { input ->
                    FileOutputStream(targetFile).use { output ->
                        val buffer = ByteArray(16 * 1024)
                        while (true) {
                            val read = input.read(buffer)
                            if (read <= 0) break
                            output.write(buffer, 0, read)
                            downloaded += read
                            if (totalBytes > 0L) {
                                onProgress((downloaded.toFloat() / totalBytes.toFloat()).coerceIn(0f, 1f))
                            }
                        }
                        output.flush()
                    }
                }
            }

            // Validate minimum size (>= 1MB) and ZIP/APK 'PK' magic header before offering install
            if (!targetFile.exists() || targetFile.length() < 1_000_000L) {
                runCatching { targetFile.delete() }
                error("Downloaded update package appears incomplete.")
            }
            val header = ByteArray(2)
            targetFile.inputStream().use { it.read(header) }
            if (header[0] != 0x50.toByte() || header[1] != 0x4B.toByte()) {
                runCatching { targetFile.delete() }
                error("Downloaded file is not a valid Android APK package.")
            }

            onProgress(1f)
            targetFile
        }
    }

    fun canRequestPackageInstalls(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.packageManager.canRequestPackageInstalls()
        } else {
            true
        }
    }

    fun buildInstallPermissionIntent(context: Context): Intent {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}")
            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        } else {
            Intent(Settings.ACTION_SECURITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
    }

    fun launchApkInstall(context: Context, apkFile: File): Result<Unit> = runCatching {
        val uri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            apkFile
        )
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
    }
}
