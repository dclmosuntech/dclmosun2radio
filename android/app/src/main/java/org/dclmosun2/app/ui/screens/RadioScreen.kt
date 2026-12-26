package org.dclmosun2.app.ui.screens

import android.content.Intent
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.VolumeOff
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material.icons.rounded.Headphones
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Radio
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import org.dclmosun2.app.data.LiveAudioSettings
import org.dclmosun2.app.data.PlaybackMode
import org.dclmosun2.app.data.PlayerUiState
import org.dclmosun2.app.data.RadioTrack
import org.dclmosun2.app.ui.theme.DclmColors

@Composable
fun RadioScreen(
    player: PlayerUiState,
    liveAudio: LiveAudioSettings,
    radioTracks: List<RadioTrack>,
    listenerCount: Int,
    onPlayRadioOrLive: (forceReconnect: Boolean) -> Unit,
    onTogglePlayPause: () -> Unit,
    onPlaySpecificTrack: (RadioTrack) -> Unit,
    onVolumeChange: (Float) -> Unit,
    onToggleMute: () -> Unit
) {
    val context = LocalContext.current
    val isLiveAvailable = liveAudio.isLive && (liveAudio.audioUrl.isNotBlank() || liveAudio.wsUrl.isNotBlank())
    val activeBannerUrl = when {
        isLiveAvailable && liveAudio.bannerUrl.isNotBlank() -> liveAudio.bannerUrl
        player.bannerUrl.isNotBlank() -> player.bannerUrl
        else -> ""
    }

    var detectedAspect by remember(activeBannerUrl) { mutableFloatStateOf(1f) }
    val isLandscapeBanner = activeBannerUrl.isNotBlank() && detectedAspect > 1.2f

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 18.dp, vertical = 14.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        // Top status pills row
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Surface(
                color = if (isLiveAvailable) DclmColors.CoralAccent.copy(alpha = 0.2f)
                else DclmColors.CyanAccent.copy(alpha = 0.16f),
                border = BorderStroke(
                    1.dp,
                    if (isLiveAvailable) DclmColors.CoralAccent.copy(alpha = 0.6f)
                    else DclmColors.CyanAccent.copy(alpha = 0.4f)
                ),
                shape = RoundedCornerShape(20.dp)
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Box(
                        modifier = Modifier
                            .size(8.dp)
                            .clip(CircleShape)
                            .background(if (isLiveAvailable) DclmColors.CoralAccent else DclmColors.CyanAccent)
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = if (isLiveAvailable) "LIVE BROADCAST" else "24/7 DIGITAL RADIO",
                        color = if (isLiveAvailable) Color(0xFFFCA5A5) else DclmColors.CyanAccent,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.ExtraBold
                    )
                }
            }

            Surface(
                color = DclmColors.CardDark,
                border = BorderStroke(1.dp, DclmColors.CardBorder),
                shape = RoundedCornerShape(20.dp)
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Headphones,
                        contentDescription = null,
                        tint = DclmColors.EmeraldAccent,
                        modifier = Modifier.size(14.dp)
                    )
                    Spacer(modifier = Modifier.width(5.dp))
                    Text(
                        text = "$listenerCount Listening",
                        color = DclmColors.TextSecondary,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(16.dp))

        // Adaptive Banner / Radio Art
        Surface(
            shape = RoundedCornerShape(22.dp),
            color = DclmColors.CardDark,
            border = BorderStroke(
                1.5.dp,
                if (isLiveAvailable) DclmColors.CoralAccent.copy(alpha = 0.45f)
                else DclmColors.CyanAccent.copy(alpha = 0.25f)
            ),
            modifier = if (isLandscapeBanner) {
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = 175.dp, max = 250.dp)
            } else {
                Modifier
                    .width(235.dp)
                    .aspectRatio(1f)
            }
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Brush.radialGradient(
                            listOf(
                                DclmColors.CyanAccent.copy(alpha = 0.18f),
                                DclmColors.SurfaceDark
                            )
                        )
                    ),
                contentAlignment = Alignment.Center
            ) {
                if (activeBannerUrl.isNotBlank()) {
                    AsyncImage(
                        model = activeBannerUrl,
                        contentDescription = "Broadcast Banner",
                        contentScale = if (isLandscapeBanner) ContentScale.Crop else ContentScale.Fit,
                        onSuccess = { result ->
                            val drawable = result.result.drawable
                            val w = drawable.intrinsicWidth.toFloat()
                            val h = drawable.intrinsicHeight.toFloat()
                            if (w > 0f && h > 0f) {
                                detectedAspect = w / h
                            }
                        },
                        modifier = Modifier.fillMaxSize()
                    )
                } else {
                    AsyncImage(
                        model = "file:///android_asset/dclm_logo.png",
                        contentDescription = "DCLM Logo",
                        contentScale = ContentScale.Fit,
                        modifier = Modifier
                            .size(160.dp)
                            .clip(CircleShape)
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(18.dp))

        val displayTitle = when {
            player.activeSession -> player.title
            isLiveAvailable && liveAudio.title.isNotBlank() -> liveAudio.title
            else -> radioTracks.firstOrNull()?.title ?: "DCLM OSUN II RADIO"
        }
        val displaySpeaker = when {
            player.activeSession -> player.speaker
            isLiveAvailable && liveAudio.speaker.isNotBlank() -> liveAudio.speaker
            else -> radioTracks.firstOrNull()?.speaker ?: "Deeper Life Bible Church"
        }

        Text(
            text = displayTitle,
            color = DclmColors.TextPrimary,
            fontSize = 20.sp,
            fontWeight = FontWeight.ExtraBold,
            textAlign = TextAlign.Center,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis
        )
        Spacer(modifier = Modifier.height(4.dp))
        Text(
            text = displaySpeaker,
            color = DclmColors.CyanAccent,
            fontSize = 14.sp,
            fontWeight = FontWeight.SemiBold,
            textAlign = TextAlign.Center
        )

        if (player.statusNote.isNotBlank()) {
            Spacer(modifier = Modifier.height(8.dp))
            Surface(
                color = DclmColors.AmberAccent.copy(alpha = 0.14f),
                shape = RoundedCornerShape(10.dp)
            ) {
                Text(
                    text = player.statusNote,
                    color = DclmColors.AmberAccent,
                    fontSize = 12.sp,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)
                )
            }
        }

        Spacer(modifier = Modifier.height(14.dp))

        EqualizerBars(isPlaying = player.isPlaying && (player.mode == PlaybackMode.LIVE || player.mode == PlaybackMode.RADIO))

        Spacer(modifier = Modifier.height(18.dp))

        // Main transport controls
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(22.dp)
        ) {
            IconButton(
                onClick = { onPlayRadioOrLive(true) },
                modifier = Modifier
                    .size(48.dp)
                    .clip(CircleShape)
                    .background(DclmColors.CardDark)
            ) {
                Icon(
                    imageVector = Icons.Rounded.Refresh,
                    contentDescription = "Resync Stream",
                    tint = DclmColors.CyanAccent
                )
            }

            Surface(
                color = DclmColors.CyanAccent,
                shape = CircleShape,
                modifier = Modifier
                    .size(72.dp)
                    .clip(CircleShape)
                    .clickable {
                        val inRadioMode = player.activeSession && (player.mode == PlaybackMode.LIVE || player.mode == PlaybackMode.RADIO)
                        if (inRadioMode) onTogglePlayPause() else onPlayRadioOrLive(false)
                    }
            ) {
                Box(contentAlignment = Alignment.Center) {
                    if (player.isBuffering && (player.mode == PlaybackMode.LIVE || player.mode == PlaybackMode.RADIO)) {
                        CircularProgressIndicator(
                            color = Color(0xFF02101F),
                            strokeWidth = 3.dp,
                            modifier = Modifier.size(30.dp)
                        )
                    } else {
                        val isRadioPlaying = player.isPlaying && (player.mode == PlaybackMode.LIVE || player.mode == PlaybackMode.RADIO)
                        Icon(
                            imageVector = if (isRadioPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                            contentDescription = "Play / Pause",
                            tint = Color(0xFF02101F),
                            modifier = Modifier.size(36.dp)
                        )
                    }
                }
            }

            IconButton(
                onClick = {
                    val shareIntent = Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"
                        putExtra(
                            Intent.EXTRA_TEXT,
                            "Listen to $displayTitle on DCLM Osun II Digital Radio: https://dclmosun2.vercel.app"
                        )
                    }
                    context.startActivity(Intent.createChooser(shareIntent, "Share DCLM Radio"))
                },
                modifier = Modifier
                    .size(48.dp)
                    .clip(CircleShape)
                    .background(DclmColors.CardDark)
            ) {
                Icon(
                    imageVector = Icons.Rounded.Share,
                    contentDescription = "Share Radio",
                    tint = DclmColors.TextSecondary
                )
            }
        }

        Spacer(modifier = Modifier.height(16.dp))

        // Volume row
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onToggleMute) {
                Icon(
                    imageVector = if (player.isMuted) Icons.AutoMirrored.Rounded.VolumeOff else Icons.AutoMirrored.Rounded.VolumeUp,
                    contentDescription = "Mute",
                    tint = if (player.isMuted) DclmColors.CoralAccent else DclmColors.TextSecondary
                )
            }
            Slider(
                value = if (player.isMuted) 0f else player.volume,
                onValueChange = onVolumeChange,
                colors = SliderDefaults.colors(
                    thumbColor = DclmColors.CyanAccent,
                    activeTrackColor = DclmColors.CyanAccent,
                    inactiveTrackColor = DclmColors.CardDark
                ),
                modifier = Modifier.weight(1f)
            )
        }

        Spacer(modifier = Modifier.height(16.dp))

        // 24/7 Broadcast Schedule List
        Column(modifier = Modifier.fillMaxWidth()) {
            Text(
                text = "24/7 BROADCAST SCHEDULE",
                color = DclmColors.TextMuted,
                fontSize = 11.sp,
                fontWeight = FontWeight.ExtraBold,
                letterSpacing = 1.sp
            )
            Spacer(modifier = Modifier.height(8.dp))
            radioTracks.forEach { track ->
                val isCurrent = player.trackId == track.id && player.activeSession
                Surface(
                    color = if (isCurrent) DclmColors.CyanAccent.copy(alpha = 0.14f) else DclmColors.CardDark,
                    border = BorderStroke(
                        1.dp,
                        if (isCurrent) DclmColors.CyanAccent.copy(alpha = 0.5f) else DclmColors.CardBorder
                    ),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 4.dp)
                        .clickable { onPlaySpecificTrack(track) }
                ) {
                    Row(
                        modifier = Modifier.padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Radio,
                            contentDescription = null,
                            tint = if (isCurrent) DclmColors.CyanAccent else DclmColors.TextSecondary,
                            modifier = Modifier.size(20.dp)
                        )
                        Spacer(modifier = Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = track.title,
                                color = DclmColors.TextPrimary,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = track.speaker,
                                color = DclmColors.TextSecondary,
                                fontSize = 12.sp,
                                maxLines = 1
                            )
                        }
                        if (isCurrent && player.isPlaying) {
                            Text(
                                text = "PLAYING",
                                color = DclmColors.EmeraldAccent,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.ExtraBold
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun EqualizerBars(isPlaying: Boolean) {
    val barHeights = if (isPlaying) {
        val transition = rememberInfiniteTransition(label = "eq")
        listOf(
            transition.animateFloat(
                initialValue = 8f,
                targetValue = 26f,
                animationSpec = infiniteRepeatable(tween(420), RepeatMode.Reverse),
                label = "b1"
            ).value,
            transition.animateFloat(
                initialValue = 22f,
                targetValue = 10f,
                animationSpec = infiniteRepeatable(tween(340), RepeatMode.Reverse),
                label = "b2"
            ).value,
            transition.animateFloat(
                initialValue = 10f,
                targetValue = 28f,
                animationSpec = infiniteRepeatable(tween(500), RepeatMode.Reverse),
                label = "b3"
            ).value,
            transition.animateFloat(
                initialValue = 24f,
                targetValue = 12f,
                animationSpec = infiniteRepeatable(tween(380), RepeatMode.Reverse),
                label = "b4"
            ).value,
            transition.animateFloat(
                initialValue = 12f,
                targetValue = 22f,
                animationSpec = infiniteRepeatable(tween(460), RepeatMode.Reverse),
                label = "b5"
            ).value
        )
    } else {
        listOf(8f, 8f, 8f, 8f, 8f)
    }

    Row(
        horizontalArrangement = Arrangement.spacedBy(5.dp),
        verticalAlignment = Alignment.Bottom,
        modifier = Modifier.height(30.dp)
    ) {
        barHeights.forEach { h ->
            Box(
                modifier = Modifier
                    .width(5.dp)
                    .height(h.dp)
                    .clip(RoundedCornerShape(3.dp))
                    .background(if (isPlaying) DclmColors.CyanAccent else DclmColors.TextMuted.copy(alpha = 0.4f))
            )
        }
    }
}
