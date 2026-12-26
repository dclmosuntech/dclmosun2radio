package org.dclmosun2.app.data

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

class LocalPrefsStore(context: Context) {

    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences("dclm_native_prefs_v2", Context.MODE_PRIVATE)

    fun getOrCreateAnonUid(): String {
        val existing = prefs.getString("anon_uid", null)
        if (!existing.isNullOrBlank()) return existing
        val created = UUID.randomUUID().toString()
        prefs.edit().putString("anon_uid", created).apply()
        return created
    }

    fun getDeviceListenerKey(): String {
        val existing = prefs.getString("device_listener_id", null)
        if (!existing.isNullOrBlank()) return existing
        val created = "and_" + UUID.randomUUID().toString().take(8)
        prefs.edit().putString("device_listener_id", created).apply()
        return created
    }

    fun getLoggedInUid(): String? = prefs.getString("logged_in_uid", null)?.takeIf { it.isNotBlank() }

    fun saveProfile(profile: UserProfile) {
        val obj = JSONObject().apply {
            put("uid", profile.uid)
            put("firstName", profile.firstName)
            put("lastName", profile.lastName)
            put("phone", profile.phone)
            put("region", profile.region)
            put("group", profile.group)
            put("profileImage", profile.profileImage)
            put("isAdmin", profile.isAdmin)
        }
        prefs.edit()
            .putString("logged_in_uid", profile.uid)
            .putString("cached_profile", obj.toString())
            .apply()
    }

    fun getCachedProfile(): UserProfile? {
        val uid = getLoggedInUid() ?: return null
        val raw = prefs.getString("cached_profile", null) ?: return null
        return try {
            val obj = JSONObject(raw)
            val fn = obj.optString("firstName")
            if (fn.isBlank()) return null
            UserProfile(
                uid = obj.optString("uid", uid),
                firstName = fn,
                lastName = obj.optString("lastName"),
                phone = obj.optString("phone"),
                region = obj.optString("region"),
                group = obj.optString("group"),
                profileImage = obj.optString("profileImage"),
                isAdmin = obj.optBoolean("isAdmin", false),
                isLoggedIn = true
            )
        } catch (_: Exception) {
            null
        }
    }

    fun clearSession() {
        prefs.edit()
            .remove("logged_in_uid")
            .remove("cached_profile")
            .apply()
    }

    fun isKeepAliveMinimized(): Boolean = prefs.getBoolean("keep_alive_minimized", true)

    fun setKeepAliveMinimized(enabled: Boolean) {
        prefs.edit().putBoolean("keep_alive_minimized", enabled).apply()
    }

    fun isLockscreenDockEnabled(): Boolean = prefs.getBoolean("lockscreen_dock_enabled", true)

    fun setLockscreenDockEnabled(enabled: Boolean) {
        prefs.edit().putBoolean("lockscreen_dock_enabled", enabled).apply()
    }

    fun hasPromptedNotificationOnBoot(): Boolean = prefs.getBoolean("notif_auto_asked", false)
    fun markPromptedNotificationOnBoot() {
        prefs.edit().putBoolean("notif_auto_asked", true).apply()
    }

    fun saveRadioMetadataCache(tracks: List<RadioTrack>) {
        val arr = JSONArray()
        tracks.forEach { t ->
            arr.put(JSONObject().apply {
                put("id", t.id)
                put("title", t.title)
                put("speaker", t.speaker)
                put("durationSec", t.durationSec)
                put("audioUrl", if (t.audioUrl.startsWith("data:")) "" else t.audioUrl)
                put("createdAt", t.createdAt)
            })
        }
        prefs.edit().putString("radio_tracks_meta", arr.toString()).apply()
    }

    fun getCachedRadioTracks(): List<RadioTrack> {
        val raw = prefs.getString("radio_tracks_meta", null) ?: return emptyList()
        return try {
            val arr = JSONArray(raw)
            buildList(arr.length()) {
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    add(
                        RadioTrack(
                            id = o.optString("id"),
                            title = o.optString("title"),
                            speaker = o.optString("speaker"),
                            durationSec = o.optLong("durationSec", 300L).coerceAtLeast(1L),
                            audioUrl = o.optString("audioUrl"),
                            createdAt = o.optString("createdAt")
                        )
                    )
                }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun getRecentlyPlayed(): List<RecentlyPlayedItem> {
        val raw = prefs.getString("recently_played", null) ?: return emptyList()
        return try {
            val arr = JSONArray(raw)
            buildList(arr.length()) {
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    add(
                        RecentlyPlayedItem(
                            id = o.optString("id"),
                            title = o.optString("title"),
                            speaker = o.optString("speaker"),
                            type = o.optString("type", "audio"),
                            url = o.optString("url")
                        )
                    )
                }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun addRecentlyPlayed(item: RecentlyPlayedItem): List<RecentlyPlayedItem> {
        val current = getRecentlyPlayed().filterNot { it.id == item.id }.toMutableList()
        current.add(0, item)
        val trimmed = current.take(25)
        val arr = JSONArray()
        trimmed.forEach { r ->
            arr.put(JSONObject().apply {
                put("id", r.id)
                put("title", r.title)
                put("speaker", r.speaker)
                put("type", r.type)
                put("url", if (r.url.startsWith("data:")) "" else r.url)
            })
        }
        prefs.edit().putString("recently_played", arr.toString()).apply()
        return trimmed
    }
}
