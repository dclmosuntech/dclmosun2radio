package org.dclmosun2.app.media

import android.content.ComponentName
import android.content.Context
import android.net.Uri
import android.os.Bundle
import androidx.core.content.ContextCompat
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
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
    @Volatile private var liveUnreachableUntilMs: Long = 0L
    @Volatile private var hymnFallbackAttempted: Boolean = false
    @Volatile private var currentHymnFallbackUrl: String = ""
    @Volatile var userManuallyPaused: Boolean = false
        private set
    private var pendingPlaybackAction: (() -> Unit)? = null

    private var progressJob: Job? = null
    private var liveWatchdogJob: Job? = null
    private var lockstepJob: Job? = null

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
        startProgressLoop()
        startLockstepLoop()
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

        if (autoSwitchIfListening && !userManuallyPaused && currentState.activeSession && currentState.isPlaying && inBroadcastMode) {
            if (nowLive && (!wasLive || prevUrl != settings.audioUrl)) {
                liveUnreachableUntilMs = 0L
                playRadioOrLive()
                return
            } else if (!nowLive && wasLive && currentState.mode == PlaybackMode.LIVE) {
                playRadioOrLive()
                return
            }
        }
        syncBroadcastMetadata()
    }

    fun handleForceEndLive() {
        liveSettings = LiveAudioSettings(isLive = false)
        liveUnreachableUntilMs = 0L
        val currentState = _playerState.value
        if (currentState.activeSession && currentState.isPlaying && currentState.mode == PlaybackMode.LIVE) {
            playRadioOrLive()
        } else {
            syncBroadcastMetadata()
        }
    }

    private fun isLiveEffectivelyOnline(): Boolean {
        val url = liveSettings.audioUrl.trim()
        return liveSettings.isLive && url.isNotEmpty() && System.currentTimeMillis() >= liveUnreachableUntilMs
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
        userManuallyPaused = false
        if (forceLiveReconnect) {
            liveUnreachableUntilMs = 0L
        }
        val online = isLiveEffectivelyOnline()
        if (online) {
            val url = repo.normalizeDirectMediaUrl(liveSettings.audioUrl)
            val title = liveSettings.title.ifBlank { "DCLM OSUN II LIVE BROADCAST" }.uppercase()
            val speaker = liveSettings.speaker.ifBlank { "Osun State HQ Pulpit" }
            playUriInternal(
                uriString = url,
                title = title,
                speaker = speaker,
                trackId = "live",
                mode = PlaybackMode.LIVE,
                seekMs = 0L,
                isLiveStream = true,
                bannerUrl = liveSettings.bannerUrl
            )
            startLiveWatchdog()
        } else {
            liveWatchdogJob?.cancel()
            val sched = calculateVirtualSchedule() ?: return
            playTrackSynced(sched.track, sched.offsetSec * 1000L, PlaybackMode.RADIO)
        }
    }

    fun playOnDemandTrack(track: RadioTrack, mode: PlaybackMode) {
        liveWatchdogJob?.cancel()
        val updatedRecent = prefs.addRecentlyPlayed(
            RecentlyPlayedItem(track.id, track.title, track.speaker, "audio", track.audioUrl)
        )
        onRecentlyPlayedUpdated(updatedRecent)
        playTrackSynced(track, 0L, mode)
    }

    fun playHymn(hymn: HymnItem) {
        liveWatchdogJob?.cancel()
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
            bannerUrl = ""
        )
    }

    private fun playTrackSynced(track: RadioTrack, seekMs: Long, mode: PlaybackMode) {
        scope.launch {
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
            if (uri.isBlank()) {
                val fallback = repo.getDefaultRadioTracks().first()
                uri = fallback.audioUrl
            }
            playUriInternal(
                uriString = uri,
                title = track.title.uppercase(),
                speaker = track.speaker,
                trackId = track.id,
                mode = mode,
                seekMs = seekMs,
                isLiveStream = false,
                bannerUrl = ""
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
        bannerUrl: String
    ) {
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
                statusNote = ""
            )
        }

        val ctrl = mediaController
        if (ctrl == null) {
            pendingPlaybackAction = {
                playUriInternal(uriString, title, speaker, trackId, mode, seekMs, isLiveStream, bannerUrl)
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

        if (isLiveStream) {
            itemBuilder.setLiveConfiguration(
                MediaItem.LiveConfiguration.Builder()
                    .setTargetOffsetMs(2200L)
                    .setMinPlaybackSpeed(0.97f)
                    .setMaxPlaybackSpeed(1.06f)
                    .build()
            )
        }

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
                statusNote = ""
            )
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
            ctrl.pause()
            repo.setRadioListeningPresence(false)
        } else {
            userManuallyPaused = false
            if (cur.mode == PlaybackMode.LIVE) {
                playRadioOrLive(forceLiveReconnect = true)
            } else {
                ctrl.play()
                repo.setRadioListeningPresence(true)
            }
        }
    }

    fun pauseForExternalMedia() {
        userManuallyPaused = false
        val ctrl = mediaController ?: return
        if (ctrl.isPlaying) ctrl.pause()
        repo.setRadioListeningPresence(false)
    }

    fun stopSession() {
        userManuallyPaused = false
        pendingPlaybackAction = null
        liveWatchdogJob?.cancel()
        val ctrl = mediaController
        if (ctrl != null) {
            ctrl.pause()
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
            override fun onPlaybackStateChanged(playbackState: Int) {
                val isPlayingNow = ctrl.isPlaying
                val isBuf = playbackState == Player.STATE_BUFFERING
                _playerState.update {
                    it.copy(
                        isPlaying = isPlayingNow || (ctrl.playWhenReady && playbackState == Player.STATE_BUFFERING),
                        isBuffering = isBuf,
                        durationMs = if (ctrl.duration > 0) ctrl.duration else it.durationMs
                    )
                }
                if (playbackState == Player.STATE_READY && _playerState.value.mode == PlaybackMode.LIVE) {
                    liveWatchdogJob?.cancel()
                }
                if (playbackState == Player.STATE_ENDED) {
                    val cur = _playerState.value
                    when (cur.mode) {
                        PlaybackMode.RADIO -> playRadioOrLive()
                        PlaybackMode.LIVE -> playRadioOrLive(forceLiveReconnect = false)
                        else -> _playerState.update { it.copy(isPlaying = false, isBuffering = false) }
                    }
                }
            }

            override fun onIsPlayingChanged(isPlaying: Boolean) {
                if (isPlaying) {
                    userManuallyPaused = false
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
                if (cur.mode == PlaybackMode.LIVE) {
                    failoverLiveToRadio("Live stream offline — switched to 24/7 Radio")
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
            delay(12_000)
            val ctrl = mediaController ?: return@launch
            if (_playerState.value.mode == PlaybackMode.LIVE && _playerState.value.activeSession && !ctrl.isPlaying) {
                failoverLiveToRadio("Live stream timed out — playing 24/7 Radio")
            }
        }
    }

    private fun failoverLiveToRadio(note: String) {
        liveWatchdogJob?.cancel()
        liveUnreachableUntilMs = System.currentTimeMillis() + 45_000L
        _playerState.update { it.copy(statusNote = note) }
        playRadioOrLive(forceLiveReconnect = false)
    }

    private fun startProgressLoop() {
        progressJob?.cancel()
        progressJob = scope.launch {
            while (isActive) {
                delay(1000)
                val ctrl = mediaController
                val cur = _playerState.value
                if (ctrl != null && cur.activeSession && cur.mode != PlaybackMode.LIVE) {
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

    private fun startLockstepLoop() {
        lockstepJob?.cancel()
        lockstepJob = scope.launch {
            while (isActive) {
                delay(5000)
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
        lockstepJob?.cancel()
        controllerFuture?.let { MediaController.releaseFuture(it) }
        controllerFuture = null
        mediaController = null
    }
}
