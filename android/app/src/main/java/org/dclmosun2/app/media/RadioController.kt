package org.dclmosun2.app.media

import android.content.ComponentName
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.Uri
import androidx.core.content.ContextCompat
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import org.dclmosun2.app.data.HymnItem
import org.dclmosun2.app.data.LiveAudioSettings
import org.dclmosun2.app.data.LocalPrefsStore
import org.dclmosun2.app.data.PlaybackMode
import org.dclmosun2.app.data.PlayerUiState
import org.dclmosun2.app.data.RadioTrack
import org.dclmosun2.app.data.RecentlyPlayedItem
import org.dclmosun2.app.data.SupabaseRepository

data class VirtualSchedulePosition(
    val track: RadioTrack,
    val offsetSec: Long,
    val remainingSec: Long
)

class RadioController(
    context: Context,
    private val repo: SupabaseRepository,
    private val prefs: LocalPrefsStore,
    private val onRecentlyPlayedUpdated: (List<RecentlyPlayedItem>) -> Unit
) {
    private val appContext = context.applicationContext
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private var controllerFuture: ListenableFuture<MediaController>? = null
    private var mediaController: MediaController? = null

    private val _playerState = MutableStateFlow(PlayerUiState())
    val playerState: StateFlow<PlayerUiState> = _playerState.asStateFlow()

    @Volatile private var liveSettings: LiveAudioSettings = LiveAudioSettings()
    @Volatile private var radioTracks: List<RadioTrack> = repo.getDefaultRadioTracks()
    @Volatile private var hymnFallbackAttempted: Boolean = false
    @Volatile private var currentHymnFallbackUrl: String = ""
    @Volatile var userManuallyPaused: Boolean = false
        private set
    @Volatile private var playbackGeneration: Long = 0L
    private var pendingPlaybackAction: (() -> Unit)? = null
    @Volatile private var liveRetryCount: Int = 0
    @Volatile private var liveTransportTier: Int = 0 // 0=WS(/ws-live), 1=HTTP(/live), 2=HLS(/live.m3u8)

    private var progressJob: Job? = null
    private var trackResolveJob: Job? = null
    private var liveWatchdogJob: Job? = null
    private var liveRetryJob: Job? = null
    private var lockstepJob: Job? = null
    private var networkCallback: ConnectivityManager.NetworkCallback? = null

    fun connect() {
        if (controllerFuture != null) return
        val token = SessionToken(appContext, ComponentName(appContext, RadioMediaService::class.java))
        val future = MediaController.Builder(appContext, token).buildAsync()
        controllerFuture = future
        future.addListener({
            try {
                val ctrl = future.get()
                mediaController = ctrl
                attachPlayerListener(ctrl)
                val queued = pendingPlaybackAction
                pendingPlaybackAction = null
                if (queued != null) {
                    queued.invoke()
                } else {
                    syncBroadcastMetadata()
                }
            } catch (_: Exception) {
            }
        }, ContextCompat.getMainExecutor(appContext))
        registerNetworkRecoveryCallback()
        startProgressLoop()
        startLockstepLoop()
    }

    private fun registerNetworkRecoveryCallback() {
        if (networkCallback != null) return
        val cm = appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return
        val req = NetworkRequest.Builder()
            .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            .build()
        val cb = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                scope.launch {
                    val cur = _playerState.value
                    val ctrl = mediaController
                    if (isLiveEffectivelyOnline() &&
                        cur.activeSession &&
                        cur.mode == PlaybackMode.LIVE &&
                        !userManuallyPaused &&
                        (ctrl == null || !ctrl.isPlaying)
                    ) {
                        liveRetryCount = 0
                        playRadioOrLive(forceLiveReconnect = true)
                    }
                }
            }
        }
        runCatching {
            cm.registerNetworkCallback(req, cb)
            networkCallback = cb
        }
    }

    fun updateCatalog(tracks: List<RadioTrack>) {
        if (tracks.isNotEmpty()) {
            radioTracks = tracks
            syncBroadcastMetadata()
        }
    }

    fun updateLiveAudioSettings(settings: LiveAudioSettings, autoSwitchIfListening: Boolean = true) {
        val wasLive = isLiveEffectivelyOnline()
        val prevUrl = liveSettings.audioUrl
        liveSettings = settings

        val nowLive = isLiveEffectivelyOnline()
        val currentState = _playerState.value
        val inBroadcastMode = currentState.mode == PlaybackMode.LIVE || currentState.mode == PlaybackMode.RADIO

        if (autoSwitchIfListening && !userManuallyPaused && currentState.activeSession && inBroadcastMode) {
            if (nowLive && (!wasLive || prevUrl != settings.audioUrl || currentState.mode != PlaybackMode.LIVE)) {
                liveRetryCount = 0
                liveTransportTier = 0
                playRadioOrLive(forceLiveReconnect = true)
                return
            } else if (!nowLive && wasLive && currentState.mode == PlaybackMode.LIVE) {
                // Admin officially ended the live stream -> transition cleanly to 24/7 radio
                liveRetryJob?.cancel()
                liveWatchdogJob?.cancel()
                playRadioOrLive(forceLiveReconnect = false)
                return
            }
        }
        syncBroadcastMetadata()
    }

    fun handleForceEndLive() {
        liveSettings = LiveAudioSettings(isLive = false)
        liveRetryCount = 0
        liveTransportTier = 0
        liveRetryJob?.cancel()
        liveWatchdogJob?.cancel()
        val currentState = _playerState.value
        if (currentState.activeSession && !userManuallyPaused && currentState.mode == PlaybackMode.LIVE) {
            playRadioOrLive(forceLiveReconnect = false)
        } else {
            syncBroadcastMetadata()
        }
    }

    // Strict live lock: once Admin starts a live stream (isLive == true), NEVER fall back to
    // 24/7 playlist audio until the Admin explicitly ends the live stream.
    private fun isLiveEffectivelyOnline(): Boolean {
        return liveSettings.isLive && liveSettings.audioUrl.trim().isNotEmpty()
    }

    private fun isStudioRelayUrl(httpUrl: String): Boolean {
        return try {
            val u = Uri.parse(httpUrl)
            val host = u.host.orEmpty()
            val path = u.path.orEmpty()
            host.contains("onrender.com", true) ||
                host.contains("railway.app", true) ||
                host.contains("fly.dev", true) ||
                host.contains("trycloudflare.com", true) ||
                host.contains("serveousercontent.com", true) ||
                host.contains("loca.lt", true) ||
                path.endsWith("/live", true) ||
                path.endsWith("/live/", true)
        } catch (_: Exception) {
            false
        }
    }

    private fun deriveLiveWsUrl(httpUrl: String): String? {
        val explicitWs = liveSettings.wsUrl.trim()
        if (explicitWs.startsWith("ws://", true) || explicitWs.startsWith("wss://", true)) {
            return explicitWs
        }
        return try {
            if (!isStudioRelayUrl(httpUrl)) return null
            val u = Uri.parse(httpUrl)
            val wsScheme = if (u.scheme.equals("https", true)) "wss" else "ws"
            Uri.Builder()
                .scheme(wsScheme)
                .encodedAuthority(u.encodedAuthority)
                .path("/ws-live")
                .build()
                .toString()
        } catch (_: Exception) {
            null
        }
    }

    private fun deriveStudioHlsUrl(httpUrl: String): String? {
        return try {
            val u = Uri.parse(httpUrl)
            val path = u.path.orEmpty()
            if (!isStudioRelayUrl(httpUrl) || path.endsWith(".m3u8", true)) return null
            Uri.Builder()
                .scheme(u.scheme ?: "https")
                .encodedAuthority(u.encodedAuthority)
                .path("/live.m3u8")
                .build()
                .toString()
        } catch (_: Exception) {
            null
        }
    }

    fun calculateVirtualSchedule(): VirtualSchedulePosition? {
        val sorted = radioTracks.sortedBy { it.id.toIntOrNull() ?: Int.MAX_VALUE }
        if (sorted.isEmpty()) return null
        val totalCycle = sorted.sumOf { it.durationSec.coerceAtLeast(1L) }.coerceAtLeast(1L)
        val anchorSec = 1767225600L // Shared cross-device epoch anchor (matches web calculateVirtualRadioPlayback)
        val nowSec = System.currentTimeMillis() / 1000L
        var posInCycle = ((nowSec - anchorSec) % totalCycle)
        if (posInCycle < 0) posInCycle += totalCycle

        var accum = 0L
        for (track in sorted) {
            val dur = track.durationSec.coerceAtLeast(1L)
            if (posInCycle < accum + dur) {
                val offset = (posInCycle - accum).coerceAtLeast(0L)
                return VirtualSchedulePosition(
                    track = track,
                    offsetSec = offset,
                    remainingSec = (dur - offset).coerceAtLeast(1L)
                )
            }
            accum += dur
        }
        val first = sorted.first()
        return VirtualSchedulePosition(first, 0L, first.durationSec)
    }

    private fun syncBroadcastMetadata() {
        val cur = _playerState.value
        val online = isLiveEffectivelyOnline()
        if (cur.mode == PlaybackMode.LIBRARY || cur.mode == PlaybackMode.PLAYLIST || cur.mode == PlaybackMode.HYMN) {
            _playerState.update { it.copy(isLiveActive = online) }
            return
        }
        if (online) {
            _playerState.update {
                it.copy(
                    mode = PlaybackMode.LIVE,
                    trackId = "live",
                    title = liveSettings.title.ifBlank { "DCLM OSUN II LIVE SANCTUARY BROADCAST" }.uppercase(),
                    speaker = liveSettings.speaker.ifBlank { "Osun State HQ Pulpit" },
                    bannerUrl = liveSettings.bannerUrl,
                    isLiveActive = true
                )
            }
        } else {
            val sched = calculateVirtualSchedule()
            if (sched != null) {
                _playerState.update {
                    it.copy(
                        mode = PlaybackMode.RADIO,
                        trackId = sched.track.id,
                        title = sched.track.title.uppercase(),
                        speaker = sched.track.speaker,
                        bannerUrl = "",
                        isLiveActive = false
                    )
                }
            }
        }
    }

    fun playRadioOrLive(forceLiveReconnect: Boolean = false) {
        val gen = ++playbackGeneration
        userManuallyPaused = false
        trackResolveJob?.cancel()
        liveRetryJob?.cancel()
        if (forceLiveReconnect) {
            liveRetryCount = 0
            liveTransportTier = 0
        }
        val online = isLiveEffectivelyOnline()
        if (online) {
            val primaryUrl = repo.normalizeDirectMediaUrl(liveSettings.audioUrl)
            val wsUrl = deriveLiveWsUrl(primaryUrl)
            val hlsUrl = deriveStudioHlsUrl(primaryUrl)
            val chosenUrl = when (liveTransportTier) {
                0 -> wsUrl ?: primaryUrl
                2 -> hlsUrl ?: primaryUrl
                else -> primaryUrl
            }
            val title = liveSettings.title.ifBlank { "DCLM OSUN II LIVE BROADCAST" }.uppercase()
            val speaker = liveSettings.speaker.ifBlank { "Osun State HQ Pulpit" }
            playUriInternal(
                uriString = chosenUrl,
                title = title,
                speaker = speaker,
                trackId = "live",
                mode = PlaybackMode.LIVE,
                seekMs = 0L,
                isLiveStream = true,
                bannerUrl = liveSettings.bannerUrl,
                expectedGen = gen
            )
            startLiveWatchdog()
        } else {
            liveWatchdogJob?.cancel()
            val sched = calculateVirtualSchedule() ?: return
            playTrackSynced(sched.track, sched.offsetSec * 1000L, PlaybackMode.RADIO, gen)
        }
    }

    fun playOnDemandTrack(track: RadioTrack, mode: PlaybackMode) {
        val gen = ++playbackGeneration
        liveWatchdogJob?.cancel()
        liveRetryJob?.cancel()
        trackResolveJob?.cancel()
        userManuallyPaused = false
        val updatedRecent = prefs.addRecentlyPlayed(
            RecentlyPlayedItem(track.id, track.title, track.speaker, "audio", track.audioUrl)
        )
        onRecentlyPlayedUpdated(updatedRecent)
        playTrackSynced(track, 0L, mode, gen)
    }

    fun playHymn(hymn: HymnItem) {
        val gen = ++playbackGeneration
        liveWatchdogJob?.cancel()
        liveRetryJob?.cancel()
        trackResolveJob?.cancel()
        userManuallyPaused = false
        hymnFallbackAttempted = false
        currentHymnFallbackUrl = hymn.audioFallbackUrl
        val primaryUrl = hymn.soundUrl.ifBlank { hymn.audioFallbackUrl }
        playUriInternal(
            uriString = primaryUrl,
            title = "GHS ${hymn.number}: ${hymn.title}",
            speaker = "DCLM Gospel Hymns & Songs",
            trackId = "hymn_${hymn.number}",
            mode = PlaybackMode.HYMN,
            seekMs = 0L,
            isLiveStream = false,
            bannerUrl = "",
            expectedGen = gen
        )
    }

    private fun playTrackSynced(
        track: RadioTrack,
        seekMs: Long,
        mode: PlaybackMode,
        gen: Long = ++playbackGeneration
    ) {
        trackResolveJob?.cancel()
        trackResolveJob = scope.launch {
            if (gen != playbackGeneration || userManuallyPaused) return@launch
            _playerState.update {
                it.copy(
                    activeSession = true,
                    isBuffering = true,
                    mode = mode,
                    trackId = track.id,
                    title = track.title.uppercase(),
                    speaker = track.speaker,
                    bannerUrl = "",
                    isLiveActive = isLiveEffectivelyOnline(),
                    statusNote = ""
                )
            }
            var uri = repo.resolveTrackAudioUri(track.id, track.audioUrl)
            if (gen != playbackGeneration || userManuallyPaused) return@launch
            if (uri.isBlank()) {
                if (mode == PlaybackMode.RADIO) {
                    val fallback = repo.getDefaultRadioTracks().first()
                    uri = fallback.audioUrl
                } else {
                    _playerState.update {
                        it.copy(
                            isPlaying = false,
                            isBuffering = false,
                            statusNote = "Unable to load track — check internet & tap again"
                        )
                    }
                    return@launch
                }
            }
            playUriInternal(
                uriString = uri,
                title = track.title.uppercase(),
                speaker = track.speaker,
                trackId = track.id,
                mode = mode,
                seekMs = seekMs,
                isLiveStream = false,
                bannerUrl = "",
                expectedGen = gen
            )
        }
    }

    private fun playUriInternal(
        uriString: String,
        title: String,
        speaker: String,
        trackId: String,
        mode: PlaybackMode,
        seekMs: Long,
        isLiveStream: Boolean,
        bannerUrl: String,
        note: String = "",
        expectedGen: Long = playbackGeneration
    ) {
        if (expectedGen != playbackGeneration || userManuallyPaused) return
        _playerState.update {
            it.copy(
                activeSession = true,
                isPlaying = true,
                isBuffering = true,
                mode = mode,
                trackId = trackId,
                title = title,
                speaker = speaker,
                audioUrl = uriString,
                bannerUrl = bannerUrl,
                isLiveActive = isLiveEffectivelyOnline(),
                statusNote = note
            )
        }

        val ctrl = mediaController
        if (ctrl == null) {
            pendingPlaybackAction = {
                if (expectedGen == playbackGeneration && !userManuallyPaused) {
                    playUriInternal(uriString, title, speaker, trackId, mode, seekMs, isLiveStream, bannerUrl, note, expectedGen)
                }
            }
            connect()
            return
        }

        val metadata = MediaMetadata.Builder()
            .setTitle(title)
            .setArtist(speaker)
            .setAlbumTitle("DCLM Osun II Radio")
            .build()

        val itemBuilder = MediaItem.Builder()
            .setUri(Uri.parse(uriString))
            .setMediaId(trackId)
            .setMediaMetadata(metadata)

        if (uriString.contains(".m3u8", ignoreCase = true)) {
            itemBuilder.setMimeType(MimeTypes.APPLICATION_M3U8)
        } else if (isLiveStream || uriString.startsWith("ws://", true) || uriString.startsWith("wss://", true)) {
            itemBuilder.setMimeType(MimeTypes.AUDIO_MPEG)
        } else if (uriString.endsWith(".mp3", ignoreCase = true)) {
            itemBuilder.setMimeType(MimeTypes.AUDIO_MPEG)
        } else if (uriString.endsWith(".wav", ignoreCase = true)) {
            itemBuilder.setMimeType(MimeTypes.AUDIO_WAV)
        } else if (uriString.endsWith(".m4a", ignoreCase = true)) {
            itemBuilder.setMimeType(MimeTypes.AUDIO_MP4)
        } else if (uriString.endsWith(".ogg", ignoreCase = true)) {
            itemBuilder.setMimeType(MimeTypes.AUDIO_OGG)
        }

        if (isLiveStream) {
            itemBuilder.setLiveConfiguration(
                MediaItem.LiveConfiguration.Builder()
                    .setTargetOffsetMs(2000L)
                    .setMaxOffsetMs(8000L)
                    .setMinPlaybackSpeed(0.97f)
                    .setMaxPlaybackSpeed(1.04f)
                    .build()
            )
        } else {
            ctrl.playbackParameters = PlaybackParameters.DEFAULT
        }

        ctrl.setMediaItem(itemBuilder.build(), seekMs.coerceAtLeast(0L))
        ctrl.prepare()
        ctrl.play()
        repo.setRadioListeningPresence(true)
    }

    fun togglePlayPause() {
        val ctrl = mediaController
        val cur = _playerState.value
        if (ctrl == null || !cur.activeSession || ctrl.mediaItemCount == 0) {
            userManuallyPaused = false
            playRadioOrLive()
            return
        }
        if (ctrl.isPlaying) {
            userManuallyPaused = true
            liveWatchdogJob?.cancel()
            liveRetryJob?.cancel()
            ctrl.pause()
            repo.setRadioListeningPresence(false)
        } else {
            userManuallyPaused = false
            if (cur.mode == PlaybackMode.LIVE || isLiveEffectivelyOnline()) {
                if (cur.mode == PlaybackMode.LIVE || cur.mode == PlaybackMode.RADIO) {
                    playRadioOrLive(forceLiveReconnect = true)
                } else {
                    ctrl.play()
                    repo.setRadioListeningPresence(true)
                }
            } else {
                ctrl.play()
                repo.setRadioListeningPresence(true)
            }
        }
    }

    fun pauseForExternalMedia() {
        playbackGeneration++
        userManuallyPaused = true
        trackResolveJob?.cancel()
        liveWatchdogJob?.cancel()
        liveRetryJob?.cancel()
        val ctrl = mediaController ?: return
        ctrl.playWhenReady = false
        if (ctrl.isPlaying) ctrl.pause()
        _playerState.update { it.copy(isPlaying = false, isBuffering = false) }
        repo.setRadioListeningPresence(false)
    }

    fun stopSession() {
        playbackGeneration++
        userManuallyPaused = true
        pendingPlaybackAction = null
        trackResolveJob?.cancel()
        liveWatchdogJob?.cancel()
        liveRetryJob?.cancel()
        val ctrl = mediaController
        if (ctrl != null) {
            ctrl.playWhenReady = false
            ctrl.pause()
            ctrl.stop()
            ctrl.clearMediaItems()
        }
        repo.setRadioListeningPresence(false)
        _playerState.update {
            it.copy(
                activeSession = false,
                isPlaying = false,
                isBuffering = false,
                currentPositionMs = 0L,
                durationMs = 0L,
                statusNote = ""
            )
        }
        syncBroadcastMetadata()
    }

    fun seekToMs(positionMs: Long) {
        val cur = _playerState.value
        if (cur.mode == PlaybackMode.LIVE) return
        mediaController?.seekTo(positionMs.coerceAtLeast(0L))
    }

    fun setVolume(volume: Float) {
        val v = volume.coerceIn(0f, 1f)
        mediaController?.volume = v
        _playerState.update { it.copy(volume = v, isMuted = v <= 0.01f) }
    }

    fun toggleMute() {
        val cur = _playerState.value
        if (cur.isMuted) {
            val restore = if (cur.volume > 0.05f) cur.volume else 1f
            mediaController?.volume = restore
            _playerState.update { it.copy(isMuted = false, volume = restore) }
        } else {
            mediaController?.volume = 0f
            _playerState.update { it.copy(isMuted = true) }
        }
    }

    private fun attachPlayerListener(ctrl: MediaController) {
        ctrl.addListener(object : Player.Listener {
            override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
                if (!playWhenReady) {
                    playbackGeneration++
                    userManuallyPaused = true
                    trackResolveJob?.cancel()
                    liveWatchdogJob?.cancel()
                    liveRetryJob?.cancel()
                    _playerState.update { it.copy(isPlaying = false, isBuffering = false) }
                    repo.setRadioListeningPresence(false)
                }
            }

            override fun onPlaybackStateChanged(playbackState: Int) {
                val isPlayingNow = ctrl.isPlaying
                val isBuf = playbackState == Player.STATE_BUFFERING && !userManuallyPaused && _playerState.value.activeSession
                _playerState.update {
                    it.copy(
                        isPlaying = isPlayingNow || (ctrl.playWhenReady && isBuf),
                        isBuffering = isBuf,
                        durationMs = if (ctrl.duration > 0) ctrl.duration else it.durationMs
                    )
                }
                if (playbackState == Player.STATE_READY && _playerState.value.mode == PlaybackMode.LIVE) {
                    liveWatchdogJob?.cancel()
                    liveRetryJob?.cancel()
                    liveRetryCount = 0
                    _playerState.update { it.copy(statusNote = "") }
                }
                if (playbackState == Player.STATE_ENDED && !userManuallyPaused && _playerState.value.activeSession) {
                    val cur = _playerState.value
                    when (cur.mode) {
                        PlaybackMode.RADIO -> playRadioOrLive()
                        PlaybackMode.LIVE -> scheduleLiveReconnect("Live feed interrupted — reconnecting...")
                        else -> _playerState.update { it.copy(isPlaying = false, isBuffering = false) }
                    }
                }
            }

            override fun onIsPlayingChanged(isPlaying: Boolean) {
                if (isPlaying) {
                    userManuallyPaused = false
                    liveRetryCount = 0
                    _playerState.update { it.copy(statusNote = "") }
                } else if (!ctrl.playWhenReady && _playerState.value.activeSession) {
                    userManuallyPaused = true
                }
                _playerState.update { it.copy(isPlaying = isPlaying, isBuffering = if (isPlaying) false else it.isBuffering) }
                repo.setRadioListeningPresence(isPlaying)
            }

            override fun onPlayerError(error: PlaybackException) {
                val cur = _playerState.value
                if (cur.mode == PlaybackMode.HYMN && !hymnFallbackAttempted && currentHymnFallbackUrl.isNotBlank() && cur.audioUrl != currentHymnFallbackUrl) {
                    hymnFallbackAttempted = true
                    playUriInternal(
                        uriString = currentHymnFallbackUrl,
                        title = cur.title,
                        speaker = cur.speaker,
                        trackId = cur.trackId,
                        mode = PlaybackMode.HYMN,
                        seekMs = 0L,
                        isLiveStream = false,
                        bannerUrl = ""
                    )
                    return
                }
                if (cur.mode == PlaybackMode.LIVE && isLiveEffectivelyOnline()) {
                    scheduleLiveReconnect("Waiting for live signal — reconnecting...")
                    return
                }
                _playerState.update {
                    it.copy(
                        isPlaying = false,
                        isBuffering = false,
                        statusNote = "Stream unavailable (${error.errorCodeName})"
                    )
                }
            }
        })
    }

    private fun startLiveWatchdog() {
        liveWatchdogJob?.cancel()
        liveWatchdogJob = scope.launch {
            delay(7_000)
            val ctrl = mediaController ?: return@launch
            if (_playerState.value.mode == PlaybackMode.LIVE &&
                _playerState.value.activeSession &&
                !userManuallyPaused &&
                !ctrl.isPlaying &&
                isLiveEffectivelyOnline()
            ) {
                scheduleLiveReconnect("Slow network detected — switching to resilient live transport...")
            }
        }
    }

    private fun scheduleLiveReconnect(note: String) {
        if (!isLiveEffectivelyOnline() || userManuallyPaused || !_playerState.value.activeSession) return
        liveWatchdogJob?.cancel()
        liveRetryJob?.cancel()

        val primaryUrl = repo.normalizeDirectMediaUrl(liveSettings.audioUrl)
        val hasWs = deriveLiveWsUrl(primaryUrl) != null
        val hasHls = deriveStudioHlsUrl(primaryUrl) != null
        liveTransportTier = when {
            liveTransportTier == 0 -> 1
            liveTransportTier == 1 && hasHls -> 2
            hasWs -> 0
            else -> 1
        }

        val waitMs = when (liveRetryCount) {
            0 -> 700L
            1 -> 1500L
            2 -> 3000L
            else -> 5000L
        }
        liveRetryCount = (liveRetryCount + 1).coerceAtMost(10)

        _playerState.update {
            it.copy(
                mode = PlaybackMode.LIVE,
                isLiveActive = true,
                isPlaying = true,
                isBuffering = true,
                statusNote = note
            )
        }

        liveRetryJob = scope.launch {
            delay(waitMs)
            if (isLiveEffectivelyOnline() && !userManuallyPaused && _playerState.value.activeSession && _playerState.value.mode == PlaybackMode.LIVE) {
                playRadioOrLive(forceLiveReconnect = false)
            }
        }
    }

    private fun startProgressLoop() {
        progressJob?.cancel()
        progressJob = scope.launch {
            while (isActive) {
                delay(1000)
                val ctrl = mediaController
                val cur = _playerState.value
                if (ctrl != null && cur.activeSession) {
                    if (cur.mode == PlaybackMode.LIVE && ctrl.isPlaying) {
                        val aheadMs = (ctrl.bufferedPosition - ctrl.currentPosition).coerceAtLeast(0L)
                        val targetSpeed = when {
                            aheadMs < 550L -> 0.97f
                            aheadMs > 4200L -> 1.05f
                            aheadMs > 2600L -> 1.02f
                            else -> 1.0f
                        }
                        if (kotlin.math.abs(ctrl.playbackParameters.speed - targetSpeed) > 0.005f) {
                            ctrl.playbackParameters = PlaybackParameters(targetSpeed, 1.0f)
                        }
                    } else if (cur.mode != PlaybackMode.LIVE) {
                        _playerState.update {
                            it.copy(
                                currentPositionMs = ctrl.currentPosition.coerceAtLeast(0L),
                                durationMs = if (ctrl.duration > 0) ctrl.duration else it.durationMs
                            )
                        }
                    }
                }
            }
        }
    }

    private fun startLockstepLoop() {
        lockstepJob?.cancel()
        lockstepJob = scope.launch {
            while (isActive) {
                delay(5000)
                if (isLiveEffectivelyOnline()) continue
                val cur = _playerState.value
                if (cur.mode == PlaybackMode.RADIO && (!cur.activeSession || cur.isPlaying)) {
                    val sched = calculateVirtualSchedule()
                    if (sched != null && cur.trackId != sched.track.id) {
                        if (cur.activeSession && cur.isPlaying && !userManuallyPaused) {
                            playTrackSynced(sched.track, sched.offsetSec * 1000L, PlaybackMode.RADIO)
                        } else {
                            syncBroadcastMetadata()
                        }
                    }
                }
            }
        }
    }

    fun release() {
        progressJob?.cancel()
        liveWatchdogJob?.cancel()
        liveRetryJob?.cancel()
        lockstepJob?.cancel()
        networkCallback?.let { cb ->
            val cm = appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            runCatching { cm?.unregisterNetworkCallback(cb) }
            networkCallback = null
        }
        controllerFuture?.let { MediaController.releaseFuture(it) }
        controllerFuture = null
        mediaController = null
    }
}
