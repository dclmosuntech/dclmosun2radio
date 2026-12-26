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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.VolumeOff
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material.icons.rounded.CellTower
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.SignalCellularAlt
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
    onToggleMute: () -> Unit,
    onBackHome: () -> Unit,
    onOpenPlaylist: () -> Unit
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
    val isRadioPlaying = player.isPlaying && (player.mode == PlaybackMode.LIVE || player.mode == PlaybackMode.RADIO)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.radialGradient(
                    colors = listOf(DclmColors.BackgroundRadialTop, DclmColors.BackgroundDeep)
                )
            )
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        // Website top title bar matching #radio-view
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.Top
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        imageVector = Icons.Rounded.CellTower,
                        contentDescription = null,
                        tint = DclmColors.PurpleAccent,
                        modifier = Modifier.size(20.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = "DCLM OSUN 2 HQ RADIO",
                        color = Color.White,
                        fontSize = 18.sp,
                        fontWeight = FontWeight.ExtraBold
                    )
                }
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "Listen to live broadcast audio and media archives",
                    color = DclmColors.TextSecondary,
                    fontSize = 11.sp
                )
            }
            IconButton(
                onClick = onBackHome,
                modifier = Modifier.size(34.dp)
            ) {
                Icon(
                    imageVector = Icons.Rounded.Home,
                    contentDescription = "Home",
                    tint = DclmColors.TextSecondary
                )
            }
        }

        Spacer(modifier = Modifier.height(12.dp))

        // Website .radio-premium-card
        Surface(
            color = DclmColors.RadioCardBg,
            shape = RoundedCornerShape(24.dp),
            border = BorderStroke(
                1.dp,
                if (isRadioPlaying) DclmColors.PurpleAccent.copy(alpha = 0.45f)
                else Color.White.copy(alpha = 0.08f)
            ),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(
                        Brush.radialGradient(
                            listOf(
                                DclmColors.PurpleAccent.copy(alpha = if (isRadioPlaying) 0.14f else 0.07f),
                                Color.Transparent
                            )
                        )
                    )
                    .padding(horizontal = 20.dp, vertical = 18.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                // Flyer / DCLM Logo container (.radio-flyer-wrapper)
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = DclmColors.RadioCardBg,
                    border = BorderStroke(
                        width = if (isRadioPlaying) 2.dp else 1.dp,
                        color = if (isRadioPlaying) DclmColors.PurpleAccent.copy(alpha = 0.45f)
                        else Color.White.copy(alpha = 0.10f)
                    ),
                    modifier = if (isLandscapeBanner) {
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = 165.dp, max = 260.dp)
                    } else {
                        Modifier
                            .widthIn(max = 260.dp)
                            .fillMaxWidth(0.78f)
                            .aspectRatio(1f)
                    }
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(DclmColors.RadioCardBg),
                        contentAlignment = Alignment.Center
                    ) {
                        if (activeBannerUrl.isNotBlank()) {
                            AsyncImage(
                                model = activeBannerUrl,
                                contentDescription = "Broadcast Flyer",
                                contentScale = if (isLandscapeBanner) ContentScale.Crop else ContentScale.Fit,
                                onSuccess = { result ->
                                    val d = result.result.drawable
                                    if (d.intrinsicWidth > 0 && d.intrinsicHeight > 0) {
                                        detectedAspect = d.intrinsicWidth.toFloat() / d.intrinsicHeight.toFloat()
                                    }
                                },
                                modifier = Modifier.fillMaxSize()
                            )
                        } else {
                            AsyncImage(
                                model = "file:///android_asset/dclm_logo.png",
                                contentDescription = "DCLM OSUN 2 Logo",
                                contentScale = ContentScale.Fit,
                                modifier = Modifier
                                    .fillMaxSize()
                                    .padding(20.dp)
                            )
                        }
                    }
                }

                // Cyan Pill Listener Counter matching #radio-listener-number
                Surface(
                    color = DclmColors.CyanAccent.copy(alpha = 0.12f),
                    border = BorderStroke(1.2.dp, DclmColors.CyanAccent.copy(alpha = 0.30f)),
                    shape = RoundedCornerShape(20.dp)
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Groups,
                            contentDescription = null,
                            tint = DclmColors.CyanAccent,
                            modifier = Modifier.size(13.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "$listenerCount LISTENERS",
                            color = DclmColors.CyanAccent,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.ExtraBold
                        )
                    }
                }

                // UPPERCASE Track Title & Speaker
                val displayTitle = when {
                    player.activeSession -> player.title
                    isLiveAvailable && liveAudio.title.isNotBlank() -> liveAudio.title
                    else -> radioTracks.firstOrNull()?.title ?: "FELLOWSHIP BROADCAST"
                }
                val displaySpeaker = when {
                    player.activeSession -> player.speaker
                    isLiveAvailable && liveAudio.speaker.isNotBlank() -> liveAudio.speaker
                    else -> radioTracks.firstOrNull()?.speaker ?: "Deeper Life Bible Church"
                }

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 8.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text(
                        text = displayTitle.uppercase(),
                        color = Color.White,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Black,
                        textAlign = TextAlign.Center,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        lineHeight = 22.sp
                    )
                    Spacer(modifier = Modifier.height(5.dp))
                    Text(
                        text = displaySpeaker.uppercase(),
                        color = DclmColors.TextSecondary,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 0.5.sp,
                        textAlign = TextAlign.Center,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }

                if (player.statusNote.isNotBlank()) {
                    Text(
                        text = player.statusNote,
                        color = DclmColors.AmberAccent,
                        fontSize = 11.sp,
                        textAlign = TextAlign.Center
                    )
                }

                // Website #radio-live-status-banner (Purple synchronized bar or Red LIVE when streaming live)
                val showRedLive = isLiveAvailable && isRadioPlaying
                Surface(
                    color = if (showRedLive) DclmColors.CoralAccent.copy(alpha = 0.14f)
                    else DclmColors.PurpleAccent.copy(alpha = 0.08f),
                    border = BorderStroke(
                        1.2.dp,
                        if (showRedLive) DclmColors.CoralAccent.copy(alpha = 0.35f)
                        else DclmColors.PurpleAccent.copy(alpha = 0.25f)
                    ),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 9.dp),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        if (showRedLive) {
                            Box(
                                modifier = Modifier
                                    .size(8.dp)
                                    .clip(CircleShape)
                                    .background(DclmColors.CoralAccent)
                            )
                        } else {
                            Icon(
                                imageVector = Icons.Rounded.SignalCellularAlt,
                                contentDescription = null,
                                tint = DclmColors.PurpleLight,
                                modifier = Modifier.size(14.dp)
                            )
                        }
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = when {
                                showRedLive -> "LIVE"
                                isLiveAvailable -> "LIVE BROADCAST READY"
                                else -> "24/7 STREAM SYNCHRONIZED"
                            },
                            color = if (showRedLive) DclmColors.CoralLight else DclmColors.PurpleLight,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.ExtraBold,
                            letterSpacing = 0.8.sp
                        )
                    }
                }

                // Controls Deck matching website: Resync | Big Purple Play | Share
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 4.dp),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Surface(
                        color = Color.White.copy(alpha = 0.05f),
                        border = BorderStroke(1.dp, Color.White.copy(alpha = 0.08f)),
                        shape = CircleShape,
                        modifier = Modifier
                            .size(44.dp)
                            .clip(CircleShape)
                            .clickable { onPlayRadioOrLive(true) }
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                imageVector = Icons.Rounded.Refresh,
                                contentDescription = "Resync Broadcast",
                                tint = Color(0xFFCBD5E1),
                                modifier = Modifier.size(18.dp)
                            )
                        }
                    }

                    Spacer(modifier = Modifier.width(24.dp))

                    Box(
                        modifier = Modifier
                            .size(66.dp)
                            .clip(CircleShape)
                            .background(
                                Brush.linearGradient(
                                    listOf(DclmColors.PurpleAccent, DclmColors.PurpleDeep)
                                )
                            )
                            .clickable {
                                val inRadioMode = player.activeSession && (player.mode == PlaybackMode.LIVE || player.mode == PlaybackMode.RADIO)
                                if (inRadioMode) onTogglePlayPause() else onPlayRadioOrLive(false)
                            },
                        contentAlignment = Alignment.Center
                    ) {
                        if (player.isBuffering && (player.mode == PlaybackMode.LIVE || player.mode == PlaybackMode.RADIO)) {
                            CircularProgressIndicator(
                                color = Color.White,
                                strokeWidth = 3.dp,
                                modifier = Modifier.size(28.dp)
                            )
                        } else {
                            Icon(
                                imageVector = if (isRadioPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                                contentDescription = "Play / Pause",
                                tint = Color.White,
                                modifier = Modifier.size(30.dp)
                            )
                        }
                    }

                    Spacer(modifier = Modifier.width(24.dp))

                    Surface(
                        color = Color.White.copy(alpha = 0.05f),
                        border = BorderStroke(1.dp, Color.White.copy(alpha = 0.08f)),
                        shape = CircleShape,
                        modifier = Modifier
                            .size(44.dp)
                            .clip(CircleShape)
                            .clickable {
                                val shareIntent = Intent(Intent.ACTION_SEND).apply {
                                    type = "text/plain"
                                    putExtra(
                                        Intent.EXTRA_TEXT,
                                        "Listen to $displayTitle on DCLM Osun II Digital Radio: https://dclmosun2.vercel.app"
                                    )
                                }
                                context.startActivity(Intent.createChooser(shareIntent, "Share DCLM Radio"))
                            }
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                imageVector = Icons.Rounded.Share,
                                contentDescription = "Share Stream",
                                tint = Color(0xFFCBD5E1),
                                modifier = Modifier.size(18.dp)
                            )
                        }
                    }
                }

                // Compact Volume Controller (.premium-volume-slider)
                Row(
                    modifier = Modifier
                        .widthIn(max = 240.dp)
                        .fillMaxWidth()
                        .padding(top = 4.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(
                        onClick = onToggleMute,
                        modifier = Modifier.size(28.dp)
                    ) {
                        Icon(
                            imageVector = if (player.isMuted) Icons.AutoMirrored.Rounded.VolumeOff else Icons.AutoMirrored.Rounded.VolumeUp,
                            contentDescription = "Mute",
                            tint = if (player.isMuted) DclmColors.CoralLight else DclmColors.TextSecondary,
                            modifier = Modifier.size(18.dp)
                        )
                    }
                    Slider(
                        value = if (player.isMuted) 0f else player.volume,
                        onValueChange = onVolumeChange,
                        colors = SliderDefaults.colors(
                            thumbColor = DclmColors.CyanAccent,
                            activeTrackColor = DclmColors.CyanAccent,
                            inactiveTrackColor = Color.White.copy(alpha = 0.12f)
                        ),
                        modifier = Modifier.weight(1f)
                    )
                }

                // 12-Bar Purple-to-Cyan Music Equalizer matching #radio-music-wave
                WebsiteEqualizerBars12(isPlaying = isRadioPlaying)
            }
        }

        Spacer(modifier = Modifier.height(10.dp))

        TextButton(onClick = onOpenPlaylist) {
            Text(
                text = "View Broadcast Playlist & Recent Tracks →",
                color = DclmColors.CyanAccent,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold
            )
        }
    }
}

@Composable
private fun WebsiteEqualizerBars12(isPlaying: Boolean) {
    val ratios = remember {
        listOf(0.70f, 0.40f, 0.90f, 0.50f, 0.80f, 0.30f, 0.65f, 0.85f, 0.45f, 0.75f, 0.95f, 0.55f)
    }
    val scales = if (isPlaying) {
        val transition = rememberInfiniteTransition(label = "radio_eq12")
        ratios.mapIndexed { idx, _ ->
            transition.animateFloat(
                initialValue = 0.2f,
                targetValue = 1.0f,
                animationSpec = infiniteRepeatable(
                    animation = tween(durationMillis = 360 + (idx % 5) * 70),
                    repeatMode = RepeatMode.Reverse
                ),
                label = "bar_$idx"
            ).value
        }
    } else {
        ratios.map { 0.18f }
    }

    Row(
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalAlignment = Alignment.Bottom,
        modifier = Modifier.height(22.dp)
    ) {
        ratios.forEachIndexed { idx, baseRatio ->
            val barH = (22f * baseRatio * scales[idx]).coerceAtLeast(4f)
            Box(
                modifier = Modifier
                    .width(3.dp)
                    .height(barH.dp)
                    .clip(RoundedCornerShape(2.dp))
                    .background(
                        Brush.verticalGradient(
                            colors = if (isPlaying) listOf(DclmColors.CyanAccent, DclmColors.PurpleAccent)
                            else listOf(DclmColors.TextMuted.copy(alpha = 0.4f), DclmColors.TextMuted.copy(alpha = 0.4f))
                        )
                    )
            )
        }
    }
}
