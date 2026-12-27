package org.dclmosun2.app.ui.screens

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.compose.material3.ExperimentalMaterial3Api
import android.view.ViewGroup
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.displayCutoutPadding
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ListAlt
import androidx.compose.material.icons.automirrored.rounded.MenuBook
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.automirrored.rounded.VolumeOff
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material.icons.rounded.AccountBalanceWallet
import androidx.compose.material.icons.rounded.Album
import androidx.compose.material.icons.rounded.ArrowForward
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.Forward10
import androidx.compose.material.icons.rounded.Fullscreen
import androidx.compose.material.icons.rounded.FullscreenExit
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.Headphones
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.MusicNote
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PictureAsPdf
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Podcasts
import androidx.compose.material.icons.rounded.Radio
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Replay10
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.movableContentOf
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.TransferListener
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import okhttp3.ConnectionPool
import okhttp3.OkHttpClient
import org.dclmosun2.app.data.ChatMessage
import org.dclmosun2.app.data.HymnItem
import org.dclmosun2.app.data.LiveChatConfig
import org.dclmosun2.app.data.LiveVideoSettings
import org.dclmosun2.app.data.OutlineItem
import org.dclmosun2.app.data.PlayerUiState
import org.dclmosun2.app.data.RadioTrack
import org.dclmosun2.app.data.RecentlyPlayedItem
import org.dclmosun2.app.data.VideoTrack
import org.dclmosun2.app.media.LiveWebSocketDataSource
import org.dclmosun2.app.ui.FloatingReaction
import org.dclmosun2.app.ui.theme.DclmColors
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit

private suspend fun probeRelayVideoOnline(videoUrl: String): Boolean = withContext(Dispatchers.IO) {
    try {
        val u = URL(videoUrl.replaceFirst("^wss:".toRegex(RegexOption.IGNORE_CASE), "https:")
            .replaceFirst("^ws:".toRegex(RegexOption.IGNORE_CASE), "http:"))
        val statusUrl = URL(u.protocol, u.host, u.port, "/video-status?t=${System.currentTimeMillis()}")
        val conn = (statusUrl.openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 3500
            readTimeout = 3500
            useCaches = false
        }
        try {
            if (conn.responseCode !in 200..299) return@withContext false
            val body = conn.inputStream.bufferedReader().use { it.readText() }
            JSONObject(body).optString("status").equals("ONLINE", ignoreCase = true)
        } finally {
            conn.disconnect()
        }
    } catch (_: Exception) {
        false
    }
}

@Composable
fun WatchLiveScreen(
    liveVideo: LiveVideoSettings,
    liveChatConfig: LiveChatConfig = LiveChatConfig(),
    viewerCount: Int,
    chatMessages: List<ChatMessage>,
    reactions: List<FloatingReaction>,
    isLoggedIn: Boolean,
    isFullscreen: Boolean = false,
    onFullscreenChanged: (Boolean) -> Unit = {},
    onPresenceChanged: (Boolean) -> Unit,
    onPauseAudioForVideo: () -> Unit,
    onSendMessage: (String) -> Unit,
    onSendReaction: (String) -> Unit,
    onOpenAuth: () -> Unit,
    onNavigateToRadio: () -> Unit,
    onBackHome: () -> Unit
) {
    DisposableEffect(Unit) {
        onPresenceChanged(true)
        onDispose { onPresenceChanged(false) }
    }

    val trimmedLiveUrl = liveVideo.videoUrl.trim()
    val isRelayStream = liveVideo.sourceMode.equals("browser-relay", ignoreCase = true) ||
        trimmedLiveUrl.contains("/video-live", ignoreCase = true)
    var relayOnline by remember(trimmedLiveUrl, liveVideo.isLive, isRelayStream) {
        mutableStateOf(!isRelayStream)
    }

    val isAdminBroadcastActive = trimmedLiveUrl.isNotEmpty() &&
        liveVideo.isLive &&
        !liveVideo.sourceMode.equals("offline", ignoreCase = true)

    LaunchedEffect(trimmedLiveUrl, liveVideo.isLive, isRelayStream) {
        if (isAdminBroadcastActive && isRelayStream) {
            while (isActive) {
                relayOnline = probeRelayVideoOnline(trimmedLiveUrl)
                delay(if (relayOnline) 8_000L else 3_200L)
            }
        } else {
            relayOnline = !isRelayStream
        }
    }

    // NEVER switch back to "No Live Stream Currently Ongoing" on transient phone/relay network drops!
    // Only show Standby when Admin explicitly turns off the live broadcast (isLive == false / offline).
    val isStreamActuallyLive = isAdminBroadcastActive

    LaunchedEffect(isStreamActuallyLive) {
        if (isStreamActuallyLive) {
            onPauseAudioForVideo()
        }
    }

    if (!isStreamActuallyLive) {
        // Strict standby card until an active live broadcast is running from Video Studio
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(
                    Brush.radialGradient(
                        colors = listOf(DclmColors.BackgroundRadialTop, DclmColors.BackgroundDeep)
                    )
                )
                .padding(horizontal = 20.dp, vertical = 14.dp)
        ) {
            IconButton(
                onClick = onBackHome,
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .size(34.dp)
            ) {
                Icon(Icons.Rounded.Home, contentDescription = "Home", tint = DclmColors.TextSecondary)
            }

            Column(
                modifier = Modifier
                    .align(Alignment.Center)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                // .offline-icon-ring
                Box(
                    modifier = Modifier
                        .size(76.dp)
                        .clip(CircleShape)
                        .background(
                            Brush.radialGradient(
                                listOf(
                                    DclmColors.PurpleAccent.copy(alpha = 0.24f),
                                    DclmColors.PurpleAccent.copy(alpha = 0.04f)
                                )
                            )
                        )
                        .padding(1.5.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Surface(
                        color = Color.Transparent,
                        shape = CircleShape,
                        border = BorderStroke(1.5.dp, DclmColors.PurpleAccent.copy(alpha = 0.35f)),
                        modifier = Modifier.fillMaxSize()
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                imageVector = Icons.Rounded.Podcasts,
                                contentDescription = null,
                                tint = DclmColors.PurpleLight,
                                modifier = Modifier.size(34.dp)
                            )
                        }
                    }
                }

                Text(
                    text = "No Live Stream Currently Ongoing",
                    color = Color.White,
                    fontSize = 19.sp,
                    fontWeight = FontWeight.ExtraBold,
                    textAlign = TextAlign.Center
                )
                Text(
                    text = "Check back later or join Radio to listen to soul-inspiring sermons and music.",
                    color = DclmColors.TextSecondary,
                    fontSize = 13.5.sp,
                    lineHeight = 20.sp,
                    textAlign = TextAlign.Center
                )

                // Website .offline-radio-action-btn
                Surface(
                    shape = RoundedCornerShape(26.dp),
                    border = BorderStroke(1.5.dp, Color(0x80D8B4FE)),
                    modifier = Modifier
                        .clip(RoundedCornerShape(26.dp))
                        .clickable(onClick = onNavigateToRadio)
                ) {
                    Row(
                        modifier = Modifier
                            .background(
                                Brush.linearGradient(
                                    listOf(DclmColors.PurpleAccent, Color(0xFF7E22CE))
                                )
                            )
                            .padding(horizontal = 24.dp, vertical = 13.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Icon(Icons.Rounded.Radio, contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp))
                        Text("Visit DCLM OSUN 2 Radio", color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                        Icon(Icons.Rounded.ArrowForward, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
                    }
                }

                // .upcoming-services-banner
                Surface(
                    color = Color(0x14FB923C),
                    border = BorderStroke(1.dp, Color(0x33FB923C)),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Rounded.CalendarMonth, contentDescription = null, tint = Color(0xFFFB923C), modifier = Modifier.size(12.dp))
                            Spacer(modifier = Modifier.width(5.dp))
                            Text("NEXT SERVICE:", color = Color(0xFFFB923C), fontSize = 9.5.sp, fontWeight = FontWeight.ExtraBold)
                        }
                        Text("Monday Bible Study @ 7:00 PM", color = DclmColors.TextLight, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
        return
    }

    // Online Live Stream State (#live-stream-online-content)
    var chatInput by remember { mutableStateOf("") }

    val trimmedUrl = liveVideo.videoUrl.trim()
    val lowerUrl = trimmedUrl.lowercase()
    val isYouTubeOrFbUrl = lowerUrl.contains("youtube") || lowerUrl.contains("youtu.be") || lowerUrl.contains("facebook")
    val isDirectVideo = trimmedUrl.isNotEmpty() && !isYouTubeOrFbUrl && (
        lowerUrl.contains("/video-live") ||
        liveVideo.sourceMode.equals("browser-relay", ignoreCase = true) ||
        liveVideo.wsVideoUrl.isNotBlank() ||
        liveVideo.hlsVideoUrl.isNotBlank() ||
        lowerUrl.contains(".m3u8") ||
        lowerUrl.contains(".mp4") ||
        lowerUrl.contains(".webm") ||
        lowerUrl.contains(".mkv") ||
        lowerUrl.contains("supabase.co/storage")
    )

    val playerSlot = remember(liveVideo) {
        movableContentOf<Boolean> { currentFs ->
            EmbeddedOrNativeVideoPlayer(
                url = liveVideo.videoUrl,
                wsVideoUrl = liveVideo.wsVideoUrl,
                hlsVideoUrl = liveVideo.hlsVideoUrl,
                mimeType = liveVideo.mimeType,
                sourceMode = liveVideo.sourceMode,
                title = liveVideo.title,
                viewerCount = viewerCount,
                isSignalConnecting = isRelayStream && !relayOnline,
                isFullscreen = currentFs,
                isLiveStream = true,
                onToggleFullscreen = { onFullscreenChanged(!currentFs) }
            )
        }
    }

    if (isFullscreen) {
        // Render full-bleed inside the SAME MainActivity window with same live ExoPlayer instance
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black)
        ) {
            playerSlot(true)
        }
        return
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.radialGradient(
                    colors = listOf(DclmColors.BackgroundRadialTop, DclmColors.BackgroundDeep)
                )
            )
            .padding(horizontal = 14.dp, vertical = 10.dp)
    ) {
        Surface(
            shape = RoundedCornerShape(16.dp),
            color = Color.Black,
            border = BorderStroke(1.dp, Color.White.copy(alpha = 0.06f)),
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(16f / 9f)
        ) {
            Box(modifier = Modifier.fillMaxSize()) {
                playerSlot(false)

                // Red LIVE badge & viewer pill only needed here for iframe embeds; direct ExoPlayer uses sleek auto-hiding YouTube top bar
                if (!isDirectVideo) {
                    Surface(
                        color = DclmColors.CoralAccent,
                        shape = RoundedCornerShape(6.dp),
                        modifier = Modifier
                            .align(Alignment.TopStart)
                            .padding(10.dp)
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(6.dp)
                                    .clip(CircleShape)
                                    .background(Color.White)
                            )
                            Spacer(modifier = Modifier.width(5.dp))
                            Text("LIVE", color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.ExtraBold)
                        }
                    }

                    Surface(
                        color = Color.Black.copy(alpha = 0.65f),
                        shape = RoundedCornerShape(6.dp),
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .padding(10.dp)
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(Icons.Rounded.Groups, contentDescription = null, tint = DclmColors.CyanAccent, modifier = Modifier.size(12.dp))
                            Spacer(modifier = Modifier.width(5.dp))
                            Text("$viewerCount watching", color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }

                // Floating reactions bottom-right (elevated slightly above bottom player bar)
                Row(
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(end = 10.dp, bottom = 52.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    reactions.takeLast(5).forEach { r ->
                        AnimatedVisibility(visible = true, enter = fadeIn(), exit = fadeOut()) {
                            Surface(color = Color.Black.copy(alpha = 0.55f), shape = CircleShape) {
                                Text(r.emoji, fontSize = 18.sp, modifier = Modifier.padding(6.dp))
                            }
                        }
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(10.dp))

        if (liveVideo.title.isNotBlank()) {
            Text(
                text = liveVideo.title,
                color = Color.White,
                fontSize = 14.sp,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(bottom = 6.dp)
            )
        }

        // Reaction emojis row
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceEvenly
        ) {
            listOf("🙏", "❤️", "👍", "🙌", "🔥", "😮").forEach { emoji ->
                Surface(
                    color = DclmColors.CardDark,
                    border = BorderStroke(1.dp, Color.White.copy(alpha = 0.06f)),
                    shape = RoundedCornerShape(20.dp),
                    modifier = Modifier
                        .clip(RoundedCornerShape(20.dp))
                        .clickable { onSendReaction(emoji) }
                ) {
                    Text(emoji, fontSize = 17.sp, modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp))
                }
            }
        }

        Spacer(modifier = Modifier.height(8.dp))

        // Website Quick-Tap Fellowship Badges (#chat-quick-badges) — hidden/locked when comments locked
        if (!liveChatConfig.locked) {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                items(
                    listOf("Amen! 🙏", "Hallelujah! 🙌", "Praise the Lord! 🌟", "Thank You Jesus! ✝️", "God bless you! 💖")
                ) { badge ->
                    Surface(
                        color = Color.White.copy(alpha = 0.04f),
                        border = BorderStroke(1.dp, Color.White.copy(alpha = 0.06f)),
                        shape = RoundedCornerShape(20.dp),
                        modifier = Modifier
                            .clip(RoundedCornerShape(20.dp))
                            .clickable { onSendMessage(badge) }
                    ) {
                        Text(
                            text = badge,
                            color = DclmColors.TextLight,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)
                        )
                    }
                }
            }
        } else {
            Surface(
                color = Color(0x26EF4444),
                border = BorderStroke(1.dp, Color(0x4DEF4444)),
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center
                ) {
                    Icon(Icons.Rounded.Lock, contentDescription = null, tint = Color(0xFFFCA5A5), modifier = Modifier.size(15.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = liveChatConfig.lockedMessage,
                        color = Color(0xFFFCA5A5),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(8.dp))

        Surface(
            color = DclmColors.CardDark.copy(alpha = 0.85f),
            border = BorderStroke(1.dp, Color.White.copy(alpha = 0.05f)),
            shape = RoundedCornerShape(14.dp),
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
        ) {
            if (chatMessages.isEmpty()) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Text(
                        text = "Welcome to the DCLM Osun State II live stream channel. Keep conversations edifying and Christ-centered.",
                        color = DclmColors.TextMuted,
                        fontSize = 12.sp,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.padding(16.dp)
                    )
                }
            } else {
                LazyColumn(
                    contentPadding = PaddingValues(10.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                    reverseLayout = true
                ) {
                    items(chatMessages.reversed(), key = { it.id }) { msg ->
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(
                                    if (msg.isAdmin) DclmColors.CyanAccent.copy(alpha = 0.14f)
                                    else DclmColors.SurfaceDark
                                )
                                .padding(horizontal = 10.dp, vertical = 7.dp)
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    text = msg.senderName,
                                    color = if (msg.isAdmin) DclmColors.CyanAccent else DclmColors.EmeraldAccent,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Bold
                                )
                                if (msg.location.isNotBlank()) {
                                    Text(" • ${msg.location}", color = DclmColors.TextMuted, fontSize = 11.sp)
                                }
                            }
                            Text(msg.text, color = Color.White, fontSize = 13.sp)
                        }
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(8.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            OutlinedTextField(
                value = chatInput,
                onValueChange = { if (!liveChatConfig.locked) chatInput = it },
                enabled = !liveChatConfig.locked,
                placeholder = {
                    Text(
                        text = when {
                            liveChatConfig.locked -> "Comments locked by Admin"
                            isLoggedIn -> "Say something edifying..."
                            else -> "Sign in to join fellowship chat..."
                        },
                        color = DclmColors.TextMuted,
                        fontSize = 13.sp
                    )
                },
                singleLine = true,
                colors = OutlinedTextFieldDefaults.colors(
                    focusedContainerColor = DclmColors.SurfaceDark,
                    unfocusedContainerColor = DclmColors.SurfaceDark,
                    disabledContainerColor = DclmColors.SurfaceDark.copy(alpha = 0.55f),
                    focusedBorderColor = DclmColors.CyanAccent,
                    unfocusedBorderColor = Color.White.copy(alpha = 0.06f),
                    disabledBorderColor = Color(0x33EF4444),
                    focusedTextColor = Color.White,
                    unfocusedTextColor = Color.White,
                    disabledTextColor = DclmColors.TextMuted
                ),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.weight(1f)
            )
            Surface(
                color = if (liveChatConfig.locked) Color.White.copy(alpha = 0.14f) else DclmColors.CyanAccent,
                shape = CircleShape,
                modifier = Modifier
                    .size(46.dp)
                    .clip(CircleShape)
                    .clickable(enabled = !liveChatConfig.locked) {
                        if (!isLoggedIn) {
                            onOpenAuth()
                        } else if (chatInput.isNotBlank()) {
                            onSendMessage(chatInput)
                            chatInput = ""
                        }
                    }
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = if (liveChatConfig.locked) Icons.Rounded.Lock else Icons.AutoMirrored.Rounded.Send,
                        contentDescription = if (liveChatConfig.locked) "Locked" else "Send",
                        tint = if (liveChatConfig.locked) DclmColors.TextMuted else Color(0xFF02101F)
                    )
                }
            }
        }
    }
}

@OptIn(UnstableApi::class)
@Composable
fun EmbeddedOrNativeVideoPlayer(
    url: String,
    wsVideoUrl: String = "",
    hlsVideoUrl: String = "",
    mimeType: String = "",
    sourceMode: String = "",
    title: String = "",
    viewerCount: Int = 0,
    isSignalConnecting: Boolean = false,
    isFullscreen: Boolean = false,
    isLiveStream: Boolean = false,
    onToggleFullscreen: (() -> Unit)? = null
) {
    val context = LocalContext.current
    val trimmed = url.trim()
    val lower = trimmed.lowercase()
    var internalFullscreen by remember { mutableStateOf(false) }
    val effectiveFullscreen = if (onToggleFullscreen != null) isFullscreen else internalFullscreen
    val toggleFullscreenAction = onToggleFullscreen ?: { internalFullscreen = !internalFullscreen }

    val isYouTubeOrFb = lower.contains("youtube") || lower.contains("youtu.be") || lower.contains("facebook")
    val isRelayVideo = !isYouTubeOrFb && (
        lower.contains("/video-live") ||
        sourceMode.equals("browser-relay", ignoreCase = true) ||
        wsVideoUrl.isNotBlank() ||
        hlsVideoUrl.isNotBlank()
    )
    val isDirectStream = !isYouTubeOrFb && (
        isRelayVideo ||
        lower.contains(".m3u8") ||
        lower.contains(".mp4") ||
        lower.contains(".webm") ||
        lower.contains(".mkv") ||
        lower.contains("supabase.co/storage")
    )

    if (isDirectStream) {
        val candidates = remember(trimmed, wsVideoUrl, hlsVideoUrl, mimeType, sourceMode) {
            if (isRelayVideo && trimmed.isNotEmpty()) {
                val isWebm = mimeType.contains("webm", ignoreCase = true)
                val resolvedWs = wsVideoUrl.trim().ifBlank {
                    trimmed
                        .replace(Regex("^https?:", RegexOption.IGNORE_CASE)) { m ->
                            if (m.value.lowercase() == "https:") "wss:" else "ws:"
                        }
                        .replace(Regex("/video-live(?:$|\\?.*)", RegexOption.IGNORE_CASE), "/ws-video-live")
                }
                val resolvedHls = hlsVideoUrl.trim().ifBlank {
                    trimmed.replace(Regex("/video-live(?:$|\\?.*)", RegexOption.IGNORE_CASE), "/video-live.m3u8")
                }
                if (isWebm) {
                    listOf(resolvedWs to MimeTypes.VIDEO_WEBM, trimmed to MimeTypes.VIDEO_WEBM)
                } else {
                    listOf(
                        resolvedWs to MimeTypes.VIDEO_MP4,
                        resolvedHls to MimeTypes.APPLICATION_M3U8,
                        trimmed to MimeTypes.VIDEO_MP4
                    )
                }
            } else {
                val mimeHint = if (lower.contains(".m3u8")) MimeTypes.APPLICATION_M3U8 else null
                listOf(trimmed to mimeHint)
            }
        }

        val buildMediaItem: (Pair<String, String?>) -> MediaItem = { (uriStr, hintMime) ->
            MediaItem.Builder().setUri(uriStr).apply {
                if (hintMime != null) setMimeType(hintMime)
            }.build()
        }

        val exoPlayer = remember(candidates) {
            val streamHttpClient = OkHttpClient.Builder()
                .connectTimeout(12, TimeUnit.SECONDS)
                .readTimeout(20, TimeUnit.SECONDS)
                .pingInterval(10, TimeUnit.SECONDS)
                .connectionPool(ConnectionPool(4, 3, TimeUnit.MINUTES))
                .followRedirects(true)
                .followSslRedirects(true)
                .retryOnConnectionFailure(true)
                .build()

            val okHttpFactory = OkHttpDataSource.Factory(streamHttpClient)
                .setUserAgent("DCLM-Osun-II-Android/2.6")
            val httpAndLocalFactory = DefaultDataSource.Factory(context, okHttpFactory)
            val wsDataSourceFactory = LiveWebSocketDataSource.Factory(streamHttpClient)
            val routingFactory = DataSource.Factory {
                val standardDs = httpAndLocalFactory.createDataSource()
                val wsDs = wsDataSourceFactory.createDataSource()
                object : DataSource {
                    private var active: DataSource = standardDs
                    override fun addTransferListener(transferListener: TransferListener) {
                        standardDs.addTransferListener(transferListener)
                        wsDs.addTransferListener(transferListener)
                    }
                    override fun open(dataSpec: DataSpec): Long {
                        val scheme = dataSpec.uri.scheme?.lowercase()
                        active = if (scheme == "ws" || scheme == "wss") wsDs else standardDs
                        return active.open(dataSpec)
                    }
                    override fun read(buffer: ByteArray, offset: Int, length: Int): Int = active.read(buffer, offset, length)
                    override fun getUri(): Uri? = active.uri
                    override fun close() = active.close()
                }
            }

            val loadControl = DefaultLoadControl.Builder()
                .setBufferDurationsMs(
                    /* minBufferMs = */ 1500,
                    /* maxBufferMs = */ 12000,
                    /* bufferForPlaybackMs = */ 250,
                    /* bufferForPlaybackAfterRebufferMs = */ 650
                )
                .setPrioritizeTimeOverSizeThresholds(true)
                .setBackBuffer(/* backBufferDurationMs = */ 180_000, /* retainBackBufferFromKeyframe = */ true)
                .build()

            ExoPlayer.Builder(context)
                .setMediaSourceFactory(DefaultMediaSourceFactory(routingFactory))
                .setLoadControl(loadControl)
                .build()
                .apply {
                    setMediaItem(buildMediaItem(candidates.first()))
                    prepare()
                    playWhenReady = true
                }
        }

        var tierIndex by remember(candidates) { mutableIntStateOf(0) }
        var isRecoveringNetwork by remember(candidates) { mutableStateOf(false) }
        var errorRetryCount by remember(candidates) { mutableIntStateOf(0) }

        LaunchedEffect(isRecoveringNetwork, errorRetryCount, candidates) {
            if (isRecoveringNetwork) {
                val backoffMs = when {
                    errorRetryCount <= 1 -> 1200L
                    errorRetryCount == 2 -> 2500L
                    else -> 4000L
                }
                delay(backoffMs)
                tierIndex = (tierIndex + 1) % candidates.size
                exoPlayer.setMediaItem(buildMediaItem(candidates[tierIndex]))
                exoPlayer.prepare()
                exoPlayer.playWhenReady = true
            }
        }

        LaunchedEffect(isSignalConnecting) {
            if (!isSignalConnecting && isRecoveringNetwork) {
                tierIndex = 0
                exoPlayer.setMediaItem(buildMediaItem(candidates.first()))
                exoPlayer.prepare()
                exoPlayer.playWhenReady = true
            }
        }

        DisposableEffect(context, exoPlayer, candidates) {
            val mainHandler = Handler(Looper.getMainLooper())
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            val netCb = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    mainHandler.post {
                        if (isRecoveringNetwork) {
                            isRecoveringNetwork = false
                            errorRetryCount = 0
                            exoPlayer.setMediaItem(buildMediaItem(candidates[tierIndex]))
                            exoPlayer.prepare()
                            exoPlayer.playWhenReady = true
                        }
                    }
                }
            }
            runCatching {
                val req = NetworkRequest.Builder().addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).build()
                cm?.registerNetworkCallback(req, netCb)
            }
            onDispose {
                runCatching { cm?.unregisterNetworkCallback(netCb) }
            }
        }

        DisposableEffect(exoPlayer, candidates) {
            val listener = object : Player.Listener {
                override fun onPlaybackStateChanged(playbackState: Int) {
                    if (playbackState == Player.STATE_READY) {
                        isRecoveringNetwork = false
                        errorRetryCount = 0
                        if (exoPlayer.isCurrentMediaItemDynamic) {
                            val offset = exoPlayer.currentLiveOffset
                            if (offset != C.TIME_UNSET && offset > 6500L) {
                                exoPlayer.seekToDefaultPosition()
                            }
                        }
                    }
                }

                override fun onPlayerError(error: PlaybackException) {
                    val nextTier = tierIndex + 1
                    if (nextTier < candidates.size) {
                        tierIndex = nextTier
                        isRecoveringNetwork = true
                        exoPlayer.setMediaItem(buildMediaItem(candidates[nextTier]))
                        exoPlayer.prepare()
                        exoPlayer.playWhenReady = true
                    } else if (isLiveStream) {
                        // Never lock out when network drops during a live broadcast: keep cycling with YouTube roller
                        errorRetryCount += 1
                        isRecoveringNetwork = true
                    }
                }
            }
            exoPlayer.addListener(listener)
            onDispose {
                exoPlayer.removeListener(listener)
                exoPlayer.release()
            }
        }

        var fillFullscreen by remember { mutableStateOf(false) }

        val playerStage = remember(exoPlayer, isLiveStream, isRelayVideo) {
            movableContentOf {
                Box(modifier = Modifier.fillMaxSize()) {
                    AndroidView(
                        factory = { ctx ->
                            PlayerView(ctx).apply {
                                player = exoPlayer
                                useController = false
                                keepScreenOn = true
                                resizeMode = if (effectiveFullscreen && fillFullscreen) {
                                    AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                                } else {
                                    AspectRatioFrameLayout.RESIZE_MODE_FIT
                                }
                                layoutParams = ViewGroup.LayoutParams(
                                    ViewGroup.LayoutParams.MATCH_PARENT,
                                    ViewGroup.LayoutParams.MATCH_PARENT
                                )
                            }
                        },
                        update = { pv ->
                            if (pv.player !== exoPlayer) pv.player = exoPlayer
                            pv.useController = false
                            pv.resizeMode = if (effectiveFullscreen && fillFullscreen) {
                                AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                            } else {
                                AspectRatioFrameLayout.RESIZE_MODE_FIT
                            }
                        },
                        modifier = Modifier.fillMaxSize()
                    )

                    YouTubeVideoOverlay(
                        exoPlayer = exoPlayer,
                        isLiveStream = isLiveStream || isRelayVideo,
                        title = title,
                        viewerCount = viewerCount,
                        externalBuffering = isRecoveringNetwork,
                        reconnectStatusText = if (isRecoveringNetwork) "Reconnecting stream…" else null,
                        isFullscreen = effectiveFullscreen,
                        isFillScreen = fillFullscreen,
                        onToggleFillScreen = { fillFullscreen = !fillFullscreen },
                        onToggleFullscreen = toggleFullscreenAction
                    )
                }
            }
        }

        if (onToggleFullscreen == null && internalFullscreen) {
            Dialog(
                onDismissRequest = { internalFullscreen = false },
                properties = DialogProperties(
                    usePlatformDefaultWidth = false,
                    decorFitsSystemWindows = false
                )
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(Color.Black)
                ) {
                    playerStage()
                }
            }
        }

        Box(modifier = Modifier.fillMaxSize()) {
            playerStage()
        }
    } else {
        val embedHtml = remember(trimmed) {
            val ytId = extractYouTubeId(trimmed)
            if (ytId != null) {
                """
                <!DOCTYPE html><html><body style="margin:0;padding:0;background:#000;overflow:hidden;">
                <iframe width="100%" height="100%" style="position:fixed;inset:0;border:0;"
                src="https://www.youtube-nocookie.com/embed/$ytId?autoplay=1&playsinline=1&rel=0"
                allow="autoplay; encrypted-media; fullscreen" allowfullscreen></iframe></body></html>
                """.trimIndent()
            } else {
                null
            }
        }

        AndroidView(
            factory = { ctx ->
                WebView(ctx).apply {
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.mediaPlaybackRequiresUserGesture = false
                    settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                    webViewClient = WebViewClient()
                    webChromeClient = WebChromeClient()
                    setBackgroundColor(android.graphics.Color.BLACK)
                    if (embedHtml != null) {
                        loadDataWithBaseURL("https://www.youtube-nocookie.com", embedHtml, "text/html", "UTF-8", null)
                    } else {
                        loadUrl(trimmed)
                    }
                }
            },
            update = { web ->
                if (embedHtml != null) {
                    web.loadDataWithBaseURL("https://www.youtube-nocookie.com", embedHtml, "text/html", "UTF-8", null)
                } else {
                    web.loadUrl(trimmed)
                }
            },
            onRelease = { web ->
                web.stopLoading()
                web.loadUrl("about:blank")
                web.destroy()
            },
            modifier = Modifier.fillMaxSize()
        )
    }
}

@Composable
private fun YouTubeVideoOverlay(
    exoPlayer: ExoPlayer,
    isLiveStream: Boolean,
    title: String = "",
    viewerCount: Int = 0,
    externalBuffering: Boolean = false,
    reconnectStatusText: String? = null,
    isFullscreen: Boolean,
    isFillScreen: Boolean = false,
    onToggleFillScreen: () -> Unit = {},
    onToggleFullscreen: () -> Unit
) {
    var isPlaying by remember(exoPlayer) { mutableStateOf(exoPlayer.isPlaying) }
    var playbackState by remember(exoPlayer) { mutableIntStateOf(exoPlayer.playbackState) }
    var showBufferingSpinner by remember(exoPlayer) { mutableStateOf(false) }
    var isMuted by remember(exoPlayer) { mutableStateOf(exoPlayer.volume == 0f) }
    var playbackSpeed by remember(exoPlayer) { mutableFloatStateOf(exoPlayer.playbackParameters.speed) }
    var currentPosMs by remember(exoPlayer) { mutableLongStateOf(0L) }
    var bufferedPosMs by remember(exoPlayer) { mutableLongStateOf(0L) }
    var liveEdgeMs by remember(exoPlayer) { mutableLongStateOf(4_000L) }
    var behindMs by remember(exoPlayer) { mutableLongStateOf(0L) }
    var isDynamicLive by remember(exoPlayer) { mutableStateOf(isLiveStream) }
    var controlsVisible by remember(exoPlayer) { mutableStateOf(true) }
    var lastInteractionMs by remember(exoPlayer) { mutableLongStateOf(System.currentTimeMillis()) }
    var isScrubbing by remember(exoPlayer) { mutableStateOf(false) }
    var scrubRatio by remember(exoPlayer) { mutableFloatStateOf(1f) }
    var seekToastText by remember(exoPlayer) { mutableStateOf<String?>(null) }
    var seekToastLeft by remember(exoPlayer) { mutableStateOf(false) }

    LaunchedEffect(seekToastText) {
        if (seekToastText != null) {
            delay(550L)
            seekToastText = null
        }
    }

    LaunchedEffect(exoPlayer) {
        while (isActive) {
            isPlaying = exoPlayer.isPlaying
            playbackState = exoPlayer.playbackState
            isMuted = exoPlayer.volume == 0f
            playbackSpeed = exoPlayer.playbackParameters.speed

            val dur = exoPlayer.duration.takeIf { it != C.TIME_UNSET && it > 0L } ?: 0L
            val buf = exoPlayer.bufferedPosition.coerceAtLeast(0L)
            val cur = exoPlayer.currentPosition.coerceAtLeast(0L)
            val dynamic = isLiveStream || exoPlayer.isCurrentMediaItemDynamic
            isDynamicLive = dynamic
            bufferedPosMs = buf

            if (dynamic) {
                val edge = maxOf(dur, buf, cur, 4_000L)
                liveEdgeMs = edge
                val liveOff = exoPlayer.currentLiveOffset.takeIf { it != C.TIME_UNSET && it >= 0L }
                behindMs = liveOff ?: (edge - cur).coerceAtLeast(0L)
                currentPosMs = cur
            } else {
                liveEdgeMs = maxOf(dur, cur, 1_000L)
                currentPosMs = cur
                behindMs = 0L
            }

            if (controlsVisible && !isScrubbing && isPlaying &&
                System.currentTimeMillis() - lastInteractionMs > 3200L
            ) {
                controlsVisible = false
            }
            delay(250L)
        }
    }

    val isActivelyPlaying = isPlaying || (playbackState == Player.STATE_READY && exoPlayer.playWhenReady)
    val rawWantSpinner = !isActivelyPlaying && (
        externalBuffering ||
        (exoPlayer.playWhenReady && playbackState == Player.STATE_BUFFERING)
    )

    // Never flash roller on smooth playback or brief 300ms frame transitions; show immediately only on real stall/drop
    LaunchedEffect(rawWantSpinner, externalBuffering) {
        if (!rawWantSpinner) {
            showBufferingSpinner = false
        } else if (externalBuffering) {
            showBufferingSpinner = true
        } else {
            delay(400L)
            showBufferingSpinner = true
        }
    }

    val effectiveBuffering = !isActivelyPlaying && showBufferingSpinner
    val effectiveEnd = maxOf(liveEdgeMs, 4_000L)
    val atLive = isDynamicLive && isPlaying && behindMs <= 2_800L && !effectiveBuffering
    val currentRatio = when {
        isScrubbing -> scrubRatio.coerceIn(0f, 1f)
        atLive -> 1f
        else -> (currentPosMs.toFloat() / effectiveEnd.toFloat()).coerceIn(0f, 1f)
    }
    val bufferedRatio = (bufferedPosMs.toFloat() / effectiveEnd.toFloat()).coerceIn(0f, 1f)

    val jumpRelative: (Long) -> Unit = { deltaMs ->
        val edge = maxOf(liveEdgeMs, exoPlayer.bufferedPosition, exoPlayer.currentPosition)
        val target = (exoPlayer.currentPosition + deltaMs).coerceIn(0L, edge)
        if (isDynamicLive && (edge - target) <= 2_000L) {
            exoPlayer.seekToDefaultPosition()
            exoPlayer.setPlaybackSpeed(1f)
        } else {
            exoPlayer.seekTo(target)
        }
        exoPlayer.playWhenReady = true
        seekToastLeft = deltaMs < 0L
        seekToastText = if (deltaMs < 0L) "-10s" else "+10s"
        lastInteractionMs = System.currentTimeMillis()
        controlsVisible = true
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .pointerInput(exoPlayer, isDynamicLive) {
                detectTapGestures(
                    onTap = {
                        controlsVisible = !controlsVisible
                        if (controlsVisible) {
                            lastInteractionMs = System.currentTimeMillis()
                        }
                    },
                    onDoubleTap = { offset ->
                        val width = size.width.toFloat().coerceAtLeast(1f)
                        val relX = offset.x / width
                        when {
                            relX < 0.35f -> jumpRelative(-10_000L)
                            relX > 0.65f -> jumpRelative(10_000L)
                            else -> {
                                if (exoPlayer.isPlaying) {
                                    exoPlayer.pause()
                                    controlsVisible = true
                                } else {
                                    exoPlayer.play()
                                    lastInteractionMs = System.currentTimeMillis()
                                }
                            }
                        }
                    }
                )
            }
    ) {
        // Auto-hiding YouTube Top Gradient Header (LIVE + Title + Viewer Count)
        AnimatedVisibility(
            visible = controlsVisible || !isPlaying || effectiveBuffering,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier.align(Alignment.TopCenter)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(
                                Color.Black.copy(alpha = 0.78f),
                                Color.Black.copy(alpha = 0.30f),
                                Color.Transparent
                            )
                        )
                    )
                    .then(if (isFullscreen) Modifier.statusBarsPadding().displayCutoutPadding() else Modifier)
                    .padding(horizontal = if (isFullscreen) 16.dp else 10.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    if (isLiveStream) {
                        Surface(
                            color = Color.Black.copy(alpha = 0.65f),
                            border = BorderStroke(1.dp, Color.White.copy(alpha = 0.16f)),
                            shape = RoundedCornerShape(6.dp)
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(6.dp)
                                        .clip(CircleShape)
                                        .background(if (effectiveBuffering) Color(0xFFFACC15) else Color(0xFFFF0033))
                                )
                                Spacer(modifier = Modifier.width(5.dp))
                                Text(
                                    text = if (effectiveBuffering) "BUFFERING" else "LIVE",
                                    color = Color.White,
                                    fontSize = 9.5.sp,
                                    fontWeight = FontWeight.ExtraBold
                                )
                            }
                        }
                    }
                    if (title.isNotBlank()) {
                        Text(
                            text = title,
                            color = Color.White.copy(alpha = 0.94f),
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
                if (isLiveStream && viewerCount > 0) {
                    Surface(
                        color = Color.Black.copy(alpha = 0.60f),
                        border = BorderStroke(1.dp, Color.White.copy(alpha = 0.14f)),
                        shape = RoundedCornerShape(999.dp)
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(Icons.Rounded.Groups, contentDescription = null, tint = Color(0xFF38BDF8), modifier = Modifier.size(11.dp))
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("$viewerCount", color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        }

        // Sleek YouTube Circular Roller Spinner (centered over stage on buffering or network drop)
        if (effectiveBuffering) {
            Column(
                modifier = Modifier.align(Alignment.Center),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(48.dp)
                        .clip(CircleShape)
                        .background(Color.Black.copy(alpha = 0.45f)),
                    contentAlignment = Alignment.Center
                ) {
                    CircularProgressIndicator(
                        color = Color.White,
                        trackColor = Color.White.copy(alpha = 0.20f),
                        strokeWidth = 3.dp,
                        modifier = Modifier.size(30.dp)
                    )
                }
                if (!reconnectStatusText.isNullOrBlank()) {
                    Surface(
                        color = Color.Black.copy(alpha = 0.78f),
                        border = BorderStroke(1.dp, Color.White.copy(alpha = 0.14f)),
                        shape = RoundedCornerShape(999.dp)
                    ) {
                        Text(
                            text = reconnectStatusText,
                            color = Color.White,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp)
                        )
                    }
                }
            }
        } else if (!isPlaying) {
            Box(
                modifier = Modifier
                    .align(Alignment.Center)
                    .size(54.dp)
                    .clip(CircleShape)
                    .background(Color.Black.copy(alpha = 0.72f))
                    .border(1.dp, Color.White.copy(alpha = 0.22f), CircleShape)
                    .clickable {
                        exoPlayer.play()
                        lastInteractionMs = System.currentTimeMillis()
                    },
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    Icons.Rounded.PlayArrow,
                    contentDescription = "Play",
                    tint = Color.White,
                    modifier = Modifier.size(32.dp)
                )
            }
        }

        if (seekToastText != null) {
            Surface(
                color = Color.Black.copy(alpha = 0.72f),
                shape = RoundedCornerShape(999.dp),
                modifier = Modifier
                    .align(if (seekToastLeft) Alignment.CenterStart else Alignment.CenterEnd)
                    .padding(horizontal = 24.dp)
            ) {
                Text(
                    seekToastText.orEmpty(),
                    color = Color.White,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.ExtraBold,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 7.dp)
                )
            }
        }

        AnimatedVisibility(
            visible = controlsVisible || !isPlaying,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier.align(Alignment.BottomCenter)
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(
                                Color.Transparent,
                                Color.Black.copy(alpha = 0.72f),
                                Color.Black.copy(alpha = 0.92f)
                            )
                        )
                    )
                    .then(
                        if (isFullscreen) {
                            Modifier.navigationBarsPadding().displayCutoutPadding()
                        } else {
                            Modifier
                        }
                    )
                    .padding(horizontal = if (isFullscreen) 16.dp else 10.dp, vertical = 4.dp)
            ) {
                // Custom Thin YouTube Crimson Scrubber Bar (Replaces bulky Slider)
                BoxWithConstraints(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(22.dp)
                        .pointerInput(exoPlayer, effectiveEnd, isDynamicLive) {
                            detectTapGestures { offset ->
                                val ratio = (offset.x / size.width.toFloat().coerceAtLeast(1f)).coerceIn(0f, 1f)
                                val targetMs = (ratio * effectiveEnd).toLong().coerceIn(0L, effectiveEnd)
                                if (isDynamicLive && ratio >= 0.97f) {
                                    exoPlayer.seekToDefaultPosition()
                                    exoPlayer.setPlaybackSpeed(1f)
                                } else {
                                    exoPlayer.seekTo(targetMs)
                                }
                                exoPlayer.playWhenReady = true
                                lastInteractionMs = System.currentTimeMillis()
                            }
                        }
                        .pointerInput(exoPlayer, effectiveEnd, isDynamicLive) {
                            detectHorizontalDragGestures(
                                onDragStart = { offset ->
                                    isScrubbing = true
                                    scrubRatio = (offset.x / size.width.toFloat().coerceAtLeast(1f)).coerceIn(0f, 1f)
                                    lastInteractionMs = System.currentTimeMillis()
                                },
                                onHorizontalDrag = { change, _ ->
                                    change.consume()
                                    scrubRatio = (change.position.x / size.width.toFloat().coerceAtLeast(1f)).coerceIn(0f, 1f)
                                    lastInteractionMs = System.currentTimeMillis()
                                },
                                onDragEnd = {
                                    val targetMs = (scrubRatio * effectiveEnd).toLong().coerceIn(0L, effectiveEnd)
                                    if (isDynamicLive && scrubRatio >= 0.97f) {
                                        exoPlayer.seekToDefaultPosition()
                                        exoPlayer.setPlaybackSpeed(1f)
                                    } else {
                                        exoPlayer.seekTo(targetMs)
                                    }
                                    exoPlayer.playWhenReady = true
                                    isScrubbing = false
                                    lastInteractionMs = System.currentTimeMillis()
                                },
                                onDragCancel = {
                                    isScrubbing = false
                                }
                            )
                        },
                    contentAlignment = Alignment.CenterStart
                ) {
                    val trackWidth = maxWidth
                    val trackHeight = if (isScrubbing) 4.5.dp else 3.dp
                    val thumbSize = if (isScrubbing) 14.dp else 10.dp
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(trackHeight)
                            .clip(RoundedCornerShape(999.dp))
                            .background(Color.White.copy(alpha = 0.25f))
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxHeight()
                                .fillMaxWidth(bufferedRatio.coerceAtLeast(currentRatio))
                                .background(Color.White.copy(alpha = 0.42f))
                        )
                        Box(
                            modifier = Modifier
                                .fillMaxHeight()
                                .fillMaxWidth(currentRatio)
                                .background(Color(0xFFFF0033))
                        )
                    }
                    Box(
                        modifier = Modifier
                            .offset(x = (trackWidth * currentRatio - thumbSize / 2f).coerceIn(0.dp, (trackWidth - thumbSize).coerceAtLeast(0.dp)))
                            .size(thumbSize)
                            .clip(CircleShape)
                            .background(Color(0xFFFF0033))
                            .border(1.5.dp, Color.White, CircleShape)
                    )
                }

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 2.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(2.dp)
                    ) {
                        IconButton(
                            onClick = {
                                if (exoPlayer.isPlaying) {
                                    exoPlayer.pause()
                                    controlsVisible = true
                                } else {
                                    exoPlayer.play()
                                    lastInteractionMs = System.currentTimeMillis()
                                }
                            },
                            modifier = Modifier.size(32.dp)
                        ) {
                            Icon(
                                if (isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                                contentDescription = if (isPlaying) "Pause" else "Play",
                                tint = Color.White,
                                modifier = Modifier.size(21.dp)
                            )
                        }

                        IconButton(
                            onClick = { jumpRelative(-10_000L) },
                            modifier = Modifier.size(30.dp)
                        ) {
                            Icon(
                                Icons.Rounded.Replay10,
                                contentDescription = "Back 10s",
                                tint = Color.White,
                                modifier = Modifier.size(19.dp)
                            )
                        }

                        IconButton(
                            onClick = { jumpRelative(10_000L) },
                            modifier = Modifier.size(30.dp)
                        ) {
                            Icon(
                                Icons.Rounded.Forward10,
                                contentDescription = "Forward 10s",
                                tint = Color.White,
                                modifier = Modifier.size(19.dp)
                            )
                        }

                        IconButton(
                            onClick = {
                                exoPlayer.volume = if (isMuted) 1f else 0f
                                lastInteractionMs = System.currentTimeMillis()
                            },
                            modifier = Modifier.size(30.dp)
                        ) {
                            Icon(
                                if (isMuted) Icons.AutoMirrored.Rounded.VolumeOff else Icons.AutoMirrored.Rounded.VolumeUp,
                                contentDescription = if (isMuted) "Unmute" else "Mute",
                                tint = Color.White,
                                modifier = Modifier.size(18.dp)
                            )
                        }

                        if (isDynamicLive) {
                            Surface(
                                color = if (atLive) Color.Transparent else Color.White.copy(alpha = 0.14f),
                                shape = RoundedCornerShape(999.dp),
                                modifier = Modifier
                                    .clip(RoundedCornerShape(999.dp))
                                    .clickable {
                                        exoPlayer.seekToDefaultPosition()
                                        exoPlayer.setPlaybackSpeed(1f)
                                        exoPlayer.playWhenReady = true
                                        exoPlayer.play()
                                        lastInteractionMs = System.currentTimeMillis()
                                    }
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp)
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(6.dp)
                                            .clip(CircleShape)
                                            .background(if (atLive) Color(0xFFFF1744) else Color(0xFF94A3B8))
                                    )
                                    Spacer(modifier = Modifier.width(5.dp))
                                    Text(
                                        text = if (atLive) "LIVE" else "GO LIVE (-${formatClockSeconds(behindMs / 1000L)})",
                                        color = Color.White,
                                        fontSize = 10.5.sp,
                                        fontWeight = FontWeight.ExtraBold
                                    )
                                }
                            }
                        } else {
                            Text(
                                text = "${formatClockSeconds(currentPosMs / 1000L)} / ${formatClockSeconds(effectiveEnd / 1000L)}",
                                color = Color.White.copy(alpha = 0.9f),
                                fontSize = 10.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(horizontal = 6.dp)
                            )
                        }
                    }

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        if (isFullscreen) {
                            Surface(
                                color = if (isFillScreen) Color(0xFFFF0033).copy(alpha = 0.85f) else Color.White.copy(alpha = 0.14f),
                                shape = RoundedCornerShape(6.dp),
                                modifier = Modifier
                                    .clip(RoundedCornerShape(6.dp))
                                    .clickable {
                                        onToggleFillScreen()
                                        lastInteractionMs = System.currentTimeMillis()
                                    }
                            ) {
                                Text(
                                    text = if (isFillScreen) "FILL" else "FIT",
                                    color = Color.White,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp)
                                )
                            }
                        }

                        Surface(
                            color = Color.White.copy(alpha = 0.12f),
                            shape = RoundedCornerShape(6.dp),
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .clickable {
                                    val speeds = listOf(1.0f, 1.25f, 1.5f, 2.0f, 0.5f)
                                    val idx = speeds.indexOfFirst { kotlin.math.abs(it - playbackSpeed) < 0.05f }
                                    val next = speeds[(idx + 1).coerceAtLeast(0) % speeds.size]
                                    val targetSpeed = if (isDynamicLive && atLive && next > 1.0f) 1.0f else next
                                    exoPlayer.setPlaybackSpeed(targetSpeed)
                                    lastInteractionMs = System.currentTimeMillis()
                                }
                        ) {
                            Text(
                                text = if (kotlin.math.abs(playbackSpeed - 1.0f) < 0.05f) "1x"
                                else "${playbackSpeed.toString().removeSuffix(".0")}x",
                                color = Color.White,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp)
                            )
                        }

                        IconButton(
                            onClick = {
                                lastInteractionMs = System.currentTimeMillis()
                                onToggleFullscreen()
                            },
                            modifier = Modifier.size(34.dp)
                        ) {
                            Icon(
                                if (isFullscreen) Icons.Rounded.FullscreenExit else Icons.Rounded.Fullscreen,
                                contentDescription = if (isFullscreen) "Exit Full Screen" else "Full Screen",
                                tint = Color.White,
                                modifier = Modifier.size(22.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}

private fun formatClockSeconds(totalSec: Long): String {
    val s = totalSec.coerceAtLeast(0L)
    val hrs = s / 3600L
    val mins = (s % 3600L) / 60L
    val secs = s % 60L
    return if (hrs > 0L) "%d:%02d:%02d".format(hrs, mins, secs)
    else "%d:%02d".format(mins, secs)
}

private fun extractYouTubeId(url: String): String? {
    val patterns = listOf(
        Regex("""youtu\.be/([A-Za-z0-9_-]{6,})"""),
        Regex("""youtube\.com/watch\?v=([A-Za-z0-9_-]{6,})"""),
        Regex("""youtube\.com/live/([A-Za-z0-9_-]{6,})"""),
        Regex("""youtube\.com/embed/([A-Za-z0-9_-]{6,})""")
    )
    for (p in patterns) {
        val m = p.find(url)
        if (m != null) return m.groupValues[1]
    }
    return null
}

@Composable
fun LibraryScreen(
    radioTracks: List<RadioTrack>,
    videoTracks: List<VideoTrack>,
    outlines: List<OutlineItem>,
    isLoading: Boolean,
    player: PlayerUiState,
    onRefresh: () -> Unit,
    onPlayAudio: (RadioTrack) -> Unit,
    onPauseAudioForVideo: () -> Unit
) {
    val context = LocalContext.current
    var tabIndex by remember { mutableIntStateOf(0) }
    var search by remember { mutableStateOf("") }
    var activeVideo by remember { mutableStateOf<VideoTrack?>(null) }
    var activeOutline by remember { mutableStateOf<OutlineItem?>(null) }

    val q = search.trim()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.radialGradient(
                    colors = listOf(DclmColors.BackgroundRadialTop, DclmColors.BackgroundDeep)
                )
            )
            .padding(horizontal = 16.dp, vertical = 10.dp)
    ) {
        // Website #library-view header
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.Top
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.AutoMirrored.Rounded.MenuBook, contentDescription = null, tint = DclmColors.CyanAccent, modifier = Modifier.size(20.dp))
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Resource Library", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold)
                }
                Spacer(modifier = Modifier.height(4.dp))
                Text("Access study outlines, e-books, and sermon recordings", color = DclmColors.TextSecondary, fontSize = 11.sp)
            }
            IconButton(onClick = onRefresh, modifier = Modifier.size(34.dp)) {
                if (isLoading) {
                    CircularProgressIndicator(color = DclmColors.CyanAccent, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                } else {
                    Icon(Icons.Rounded.Refresh, contentDescription = "Refresh Library", tint = DclmColors.CyanAccent)
                }
            }
        }

        Spacer(modifier = Modifier.height(12.dp))

        // Website .role-selector segmented tabs (Audio | Video | Outlines)
        Surface(
            color = Color(0x80091626),
            border = BorderStroke(1.dp, Color.White.copy(alpha = 0.05f)),
            shape = RoundedCornerShape(12.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Row(
                modifier = Modifier.padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                listOf(
                    Triple(0, "Audio", Icons.Rounded.Headphones),
                    Triple(1, "Video", Icons.Rounded.Videocam),
                    Triple(2, "Outlines", Icons.Rounded.PictureAsPdf)
                ).forEach { (idx, label, icon) ->
                    val active = tabIndex == idx
                    Surface(
                        color = if (active) DclmColors.CyanAccent.copy(alpha = 0.15f) else Color.Transparent,
                        border = BorderStroke(1.dp, if (active) DclmColors.CyanAccent.copy(alpha = 0.30f) else Color.Transparent),
                        shape = RoundedCornerShape(8.dp),
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(8.dp))
                            .clickable { tabIndex = idx }
                    ) {
                        Row(
                            modifier = Modifier.padding(vertical = 10.dp),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(icon, contentDescription = null, tint = if (active) DclmColors.CyanAccent else DclmColors.TextMuted, modifier = Modifier.size(14.dp))
                            Spacer(modifier = Modifier.width(5.dp))
                            Text(
                                text = label,
                                color = if (active) DclmColors.CyanAccent else DclmColors.TextMuted,
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(10.dp))

        OutlinedTextField(
            value = search,
            onValueChange = { search = it },
            placeholder = { Text("Search outlines, sermons, or topics...", color = DclmColors.TextMuted) },
            leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null, tint = DclmColors.TextMuted) },
            singleLine = true,
            colors = OutlinedTextFieldDefaults.colors(
                focusedContainerColor = DclmColors.SurfaceDark,
                unfocusedContainerColor = DclmColors.SurfaceDark,
                focusedBorderColor = DclmColors.CyanAccent,
                unfocusedBorderColor = Color.White.copy(alpha = 0.05f),
                focusedTextColor = Color.White,
                unfocusedTextColor = Color.White
            ),
            shape = RoundedCornerShape(12.dp),
            modifier = Modifier.fillMaxWidth()
        )

        Spacer(modifier = Modifier.height(10.dp))

        when (tabIndex) {
            0 -> {
                val filtered = radioTracks.filter {
                    q.isEmpty() || it.title.contains(q, true) || it.speaker.contains(q, true)
                }
                if (filtered.isEmpty()) {
                    EmptyLibraryPlaceholder("No audio sermons uploaded yet.")
                } else {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(bottom = 18.dp)) {
                        items(filtered, key = { it.id }) { track ->
                            val isPlayingThis = player.activeSession && player.trackId == track.id
                            Surface(
                                color = if (isPlayingThis) DclmColors.CyanAccent.copy(alpha = 0.14f) else DclmColors.CardDark,
                                border = BorderStroke(
                                    1.dp,
                                    if (isPlayingThis) DclmColors.CyanAccent.copy(alpha = 0.45f) else Color.White.copy(alpha = 0.05f)
                                ),
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(14.dp))
                                    .clickable { onPlayAudio(track) }
                            ) {
                                Row(modifier = Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Box(
                                        modifier = Modifier
                                            .size(40.dp)
                                            .clip(CircleShape)
                                            .background(DclmColors.CyanAccent.copy(alpha = 0.16f)),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(
                                            if (isPlayingThis && player.isPlaying) Icons.Rounded.Headphones else Icons.Rounded.PlayArrow,
                                            contentDescription = null,
                                            tint = DclmColors.CyanAccent
                                        )
                                    }
                                    Spacer(modifier = Modifier.width(12.dp))
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(track.title, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                        Text(track.speaker, color = DclmColors.TextSecondary, fontSize = 12.sp)
                                    }
                                }
                            }
                        }
                    }
                }
            }
            1 -> {
                val filtered = videoTracks.filter {
                    q.isEmpty() || it.title.contains(q, true) || it.speaker.contains(q, true)
                }
                if (filtered.isEmpty()) {
                    EmptyLibraryPlaceholder("No sermon videos uploaded yet.")
                } else {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(bottom = 18.dp)) {
                        items(filtered, key = { it.id }) { video ->
                            Surface(
                                color = DclmColors.CardDark,
                                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.05f)),
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(14.dp))
                                    .clickable {
                                        onPauseAudioForVideo()
                                        activeVideo = video
                                    }
                            ) {
                                Row(modifier = Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Box(
                                        modifier = Modifier
                                            .size(40.dp)
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(DclmColors.CoralAccent.copy(alpha = 0.16f)),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(Icons.Rounded.Videocam, contentDescription = null, tint = DclmColors.CoralLight)
                                    }
                                    Spacer(modifier = Modifier.width(12.dp))
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(video.title, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                        Text("${video.speaker} • ${video.category}", color = DclmColors.TextSecondary, fontSize = 12.sp)
                                    }
                                }
                            }
                        }
                    }
                }
            }
            else -> {
                val filtered = outlines.filter {
                    q.isEmpty() || it.title.contains(q, true) || it.speaker.contains(q, true)
                }
                if (filtered.isEmpty()) {
                    EmptyLibraryPlaceholder("No Bible Study outlines uploaded yet.")
                } else {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(bottom = 18.dp)) {
                        items(filtered, key = { it.id }) { item ->
                            Surface(
                                color = DclmColors.CardDark,
                                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.05f)),
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(14.dp))
                                    .clickable { activeOutline = item }
                            ) {
                                Row(modifier = Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Box(
                                        modifier = Modifier
                                            .size(40.dp)
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(DclmColors.PurpleAccent.copy(alpha = 0.16f)),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(Icons.Rounded.Description, contentDescription = null, tint = DclmColors.PurpleLight)
                                    }
                                    Spacer(modifier = Modifier.width(12.dp))
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(item.title, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                        Text(item.speaker, color = DclmColors.TextSecondary, fontSize = 12.sp)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    val vid = activeVideo
    if (vid != null) {
        Dialog(
            onDismissRequest = { activeVideo = null },
            properties = DialogProperties(usePlatformDefaultWidth = false)
        ) {
            Surface(
                color = DclmColors.BackgroundDark,
                modifier = Modifier
                    .fillMaxWidth(0.95f)
                    .clip(RoundedCornerShape(18.dp))
            ) {
                Column(modifier = Modifier.padding(12.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(vid.title, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                            Text(vid.speaker, color = DclmColors.CyanAccent, fontSize = 12.sp)
                        }
                        IconButton(onClick = { activeVideo = null }) {
                            Icon(Icons.Rounded.Close, contentDescription = "Close", tint = DclmColors.TextSecondary)
                        }
                    }
                    Spacer(modifier = Modifier.height(8.dp))
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .aspectRatio(16f / 9f)
                            .clip(RoundedCornerShape(12.dp))
                            .background(Color.Black)
                    ) {
                        EmbeddedOrNativeVideoPlayer(url = vid.videoUrl)
                    }
                }
            }
        }
    }

    val outline = activeOutline
    if (outline != null) {
        AlertDialog(
            onDismissRequest = { activeOutline = null },
            containerColor = DclmColors.SurfaceDark,
            titleContentColor = Color.White,
            textContentColor = DclmColors.TextSecondary,
            title = {
                Column {
                    Text(outline.title, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp)
                    Text(outline.speaker, color = DclmColors.CyanAccent, fontSize = 12.sp)
                }
            },
            text = {
                Column(modifier = Modifier.verticalScroll(rememberScrollState())) {
                    Text(
                        text = outline.content.ifBlank { "This study outline is available as a downloadable PDF." },
                        color = Color.White,
                        fontSize = 14.sp,
                        lineHeight = 20.sp
                    )
                }
            },
            confirmButton = {
                if (outline.pdfUrl.isNotBlank()) {
                    Button(
                        onClick = {
                            runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(outline.pdfUrl))) }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = DclmColors.CyanAccent, contentColor = Color(0xFF02101F))
                    ) {
                        Icon(Icons.AutoMirrored.Rounded.OpenInNew, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Open PDF", fontWeight = FontWeight.Bold)
                    }
                }
            },
            dismissButton = {
                TextButton(onClick = { activeOutline = null }) {
                    Text("Close", color = DclmColors.TextSecondary)
                }
            }
        )
    }
}

@Composable
private fun EmptyLibraryPlaceholder(message: String) {
    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Text(message, color = DclmColors.TextMuted, fontSize = 14.sp)
    }
}

@Composable
fun SearchScreen(
    radioTracks: List<RadioTrack>,
    videoTracks: List<VideoTrack>,
    hymns: List<HymnItem>,
    onPlayAudio: (RadioTrack) -> Unit,
    onPlayHymn: (HymnItem) -> Unit,
    onPauseAudioForVideo: () -> Unit
) {
    var query by remember { mutableStateOf("") }
    var activeVideo by remember { mutableStateOf<VideoTrack?>(null) }

    val clean = query.trim()
    val matchedAudio = remember(radioTracks, clean) {
        if (clean.isEmpty()) radioTracks
        else radioTracks.filter { it.title.contains(clean, true) || it.speaker.contains(clean, true) }
    }
    val matchedVideos = remember(videoTracks, clean) {
        if (clean.isEmpty()) videoTracks.take(6)
        else videoTracks.filter { it.title.contains(clean, true) || it.speaker.contains(clean, true) }
    }
    val matchedHymns = remember(hymns, clean) {
        if (clean.isEmpty()) hymns.take(8)
        else hymns.filter {
            it.number.contains(clean, true) || it.title.contains(clean, true) || it.chorus.contains(clean, true)
        }.take(30)
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.radialGradient(
                    colors = listOf(DclmColors.BackgroundRadialTop, DclmColors.BackgroundDeep)
                )
            )
            .padding(horizontal = 16.dp, vertical = 10.dp)
    ) {
        // Website #search-view top bar
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Rounded.Search, contentDescription = null, tint = DclmColors.AmberAccent, modifier = Modifier.size(20.dp))
            Spacer(modifier = Modifier.width(8.dp))
            Text("Search Media", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold)
        }
        Spacer(modifier = Modifier.height(4.dp))
        Text("Explore uploaded sermons, video broadcasts, and tunes", color = DclmColors.TextSecondary, fontSize = 11.sp)

        Spacer(modifier = Modifier.height(12.dp))

        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            placeholder = { Text("Search title, speaker, or category...", color = DclmColors.TextMuted) },
            leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null, tint = DclmColors.TextMuted) },
            singleLine = true,
            colors = OutlinedTextFieldDefaults.colors(
                focusedContainerColor = DclmColors.SurfaceDark,
                unfocusedContainerColor = DclmColors.SurfaceDark,
                focusedBorderColor = DclmColors.AmberAccent,
                unfocusedBorderColor = Color.White.copy(alpha = 0.05f),
                focusedTextColor = Color.White,
                unfocusedTextColor = Color.White
            ),
            shape = RoundedCornerShape(12.dp),
            modifier = Modifier.fillMaxWidth()
        )

        Spacer(modifier = Modifier.height(12.dp))

        LazyColumn(
            verticalArrangement = Arrangement.spacedBy(8.dp),
            contentPadding = PaddingValues(bottom = 18.dp)
        ) {
            item {
                Text(
                    text = if (clean.isEmpty()) "SUGGESTIONS" else "SEARCH RESULTS",
                    color = Color(0xFFCBD5E1),
                    fontSize = 12.sp,
                    fontWeight = FontWeight.ExtraBold,
                    letterSpacing = 0.5.sp
                )
            }

            if (matchedAudio.isNotEmpty()) {
                item { SectionLabel("SERMONS & CHOIR AUDIO") }
                items(matchedAudio, key = { "a_${it.id}" }) { track ->
                    SearchResultRow(track.title, track.speaker, Icons.Rounded.Headphones, DclmColors.CyanAccent) {
                        onPlayAudio(track)
                    }
                }
            }

            if (matchedVideos.isNotEmpty()) {
                item { SectionLabel("SERMON VIDEOS") }
                items(matchedVideos, key = { "v_${it.id}" }) { video ->
                    SearchResultRow(video.title, video.speaker, Icons.Rounded.Videocam, DclmColors.CoralLight) {
                        onPauseAudioForVideo()
                        activeVideo = video
                    }
                }
            }

            if (matchedHymns.isNotEmpty()) {
                item { SectionLabel("GOSPEL HYMNS") }
                items(matchedHymns, key = { "h_${it.number}" }) { hymn ->
                    SearchResultRow("GHS ${hymn.number} — ${hymn.title}", hymn.category.ifBlank { "Organ Audio Available" }, Icons.Rounded.MusicNote, DclmColors.PinkLight) {
                        onPlayHymn(hymn)
                    }
                }
            }
        }
    }

    val vid = activeVideo
    if (vid != null) {
        Dialog(
            onDismissRequest = { activeVideo = null },
            properties = DialogProperties(usePlatformDefaultWidth = false)
        ) {
            Surface(
                color = DclmColors.BackgroundDark,
                modifier = Modifier
                    .fillMaxWidth(0.95f)
                    .clip(RoundedCornerShape(18.dp))
            ) {
                Column(modifier = Modifier.padding(12.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(vid.title, color = Color.White, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                        IconButton(onClick = { activeVideo = null }) {
                            Icon(Icons.Rounded.Close, contentDescription = "Close", tint = DclmColors.TextSecondary)
                        }
                    }
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .aspectRatio(16f / 9f)
                            .clip(RoundedCornerShape(12.dp))
                    ) {
                        EmbeddedOrNativeVideoPlayer(url = vid.videoUrl)
                    }
                }
            }
        }
    }
}

@Composable
private fun SectionLabel(text: String) {
    Text(
        text = text,
        color = DclmColors.TextMuted,
        fontSize = 11.sp,
        fontWeight = FontWeight.ExtraBold,
        letterSpacing = 0.8.sp,
        modifier = Modifier.padding(top = 6.dp, bottom = 2.dp)
    )
}

@Composable
private fun SearchResultRow(
    title: String,
    subtitle: String,
    icon: ImageVector,
    accent: Color,
    onClick: () -> Unit
) {
    Surface(
        color = DclmColors.CardDark,
        border = BorderStroke(1.dp, Color.White.copy(alpha = 0.05f)),
        shape = RoundedCornerShape(14.dp),
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .clickable(onClick = onClick)
    ) {
        Row(modifier = Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, contentDescription = null, tint = accent, modifier = Modifier.size(22.dp))
            Spacer(modifier = Modifier.width(12.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(title, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(subtitle, color = DclmColors.TextSecondary, fontSize = 12.sp, maxLines = 1)
            }
            Icon(Icons.Rounded.PlayArrow, contentDescription = null, tint = accent)
        }
    }
}

@Composable
fun PlaylistScreen(
    radioTracks: List<RadioTrack>,
    recentlyPlayed: List<RecentlyPlayedItem>,
    player: PlayerUiState,
    onPlayTrack: (RadioTrack) -> Unit,
    onOpenHymns: () -> Unit
) {
    LazyColumn(
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.radialGradient(
                    colors = listOf(DclmColors.BackgroundRadialTop, DclmColors.BackgroundDeep)
                )
            )
    ) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Rounded.Album, contentDescription = null, tint = DclmColors.PurpleAccent, modifier = Modifier.size(20.dp))
                Spacer(modifier = Modifier.width(8.dp))
                Text("Radio & Fellowship Playlist", color = Color.White, fontSize = 19.sp, fontWeight = FontWeight.ExtraBold)
            }
            Spacer(modifier = Modifier.height(4.dp))
            Text("Listen to all uploaded fellowship songs, broadcasts, and recent archives", color = DclmColors.TextSecondary, fontSize = 11.sp)
            Spacer(modifier = Modifier.height(14.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.AutoMirrored.Rounded.ListAlt, contentDescription = null, tint = DclmColors.PurpleAccent, modifier = Modifier.size(14.dp))
                Spacer(modifier = Modifier.width(6.dp))
                Text("ACTIVE RADIO PLAYLIST", color = Color(0xFFCBD5E1), fontSize = 11.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 0.8.sp)
            }
        }

        items(radioTracks, key = { "q_${it.id}" }) { track ->
            val active = player.activeSession && player.trackId == track.id
            Surface(
                color = if (active) DclmColors.PurpleAccent.copy(alpha = 0.14f) else DclmColors.CardDark,
                border = BorderStroke(1.dp, if (active) DclmColors.PurpleAccent.copy(alpha = 0.5f) else Color.White.copy(alpha = 0.05f)),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .clickable { onPlayTrack(track) }
            ) {
                Row(modifier = Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.PlayArrow, contentDescription = null, tint = if (active) DclmColors.EmeraldAccent else DclmColors.PurpleLight)
                    Spacer(modifier = Modifier.width(10.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(track.title, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        Text(track.speaker, color = DclmColors.TextSecondary, fontSize = 12.sp)
                    }
                    Text("${(track.durationSec / 60).coerceAtLeast(1)} min", color = DclmColors.TextMuted, fontSize = 11.sp)
                }
            }
        }

        item {
            Spacer(modifier = Modifier.height(8.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Rounded.History, contentDescription = null, tint = DclmColors.CyanAccent, modifier = Modifier.size(14.dp))
                Spacer(modifier = Modifier.width(6.dp))
                Text("RECENTLY PLAYED HISTORY", color = Color(0xFFCBD5E1), fontSize = 11.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 0.8.sp)
            }
        }

        if (recentlyPlayed.isEmpty()) {
            item {
                Surface(
                    color = DclmColors.CardDark,
                    border = BorderStroke(1.dp, Color.White.copy(alpha = 0.05f)),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(modifier = Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Rounded.History, contentDescription = null, tint = DclmColors.TextMuted)
                        Spacer(modifier = Modifier.width(10.dp))
                        Text("Tracks and hymns you listen to will appear here.", color = DclmColors.TextSecondary, fontSize = 13.sp)
                    }
                }
            }
        } else {
            items(recentlyPlayed, key = { "rp_${it.id}" }) { item ->
                Surface(
                    color = DclmColors.CardDark,
                    border = BorderStroke(1.dp, Color.White.copy(alpha = 0.05f)),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .clickable {
                            if (item.type.equals("Hymn", true)) {
                                onOpenHymns()
                            } else {
                                val track = radioTracks.firstOrNull { it.id == item.id }
                                    ?: RadioTrack(item.id, item.title, item.speaker, 300L, item.url)
                                onPlayTrack(track)
                            }
                        }
                ) {
                    Row(modifier = Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Rounded.History, contentDescription = null, tint = DclmColors.EmeraldAccent, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(10.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(item.title, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("${item.speaker} • ${item.type}", color = DclmColors.TextSecondary, fontSize = 11.sp)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun GivingScreen(onBackHome: () -> Unit) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.radialGradient(
                    colors = listOf(DclmColors.BackgroundRadialTop, DclmColors.BackgroundDeep)
                )
            )
            .padding(24.dp),
        contentAlignment = Alignment.Center
    ) {
        Surface(
            color = DclmColors.CardGivingBg,
            border = BorderStroke(1.dp, DclmColors.AmberAccent.copy(alpha = 0.45f)),
            shape = RoundedCornerShape(22.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier.padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(64.dp)
                        .clip(CircleShape)
                        .background(DclmColors.AmberAccent.copy(alpha = 0.2f)),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        Icons.Rounded.AccountBalanceWallet,
                        contentDescription = null,
                        tint = DclmColors.AmberAccent,
                        modifier = Modifier.size(34.dp)
                    )
                }
                Surface(color = DclmColors.AmberAccent.copy(alpha = 0.22f), shape = RoundedCornerShape(20.dp)) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(Icons.Rounded.Schedule, contentDescription = null, tint = DclmColors.AmberAccent, modifier = Modifier.size(14.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("COMING SOON", color = DclmColors.AmberAccent, fontSize = 11.sp, fontWeight = FontWeight.ExtraBold)
                    }
                }
                Text(
                    text = "Tithes, Offerings & Kingdom Giving",
                    color = Color.White,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.ExtraBold,
                    textAlign = TextAlign.Center
                )
                Text(
                    text = "Secure digital giving for DCLM Osun State II is currently being prepared. Thank you for your faithfulness and stewardship.",
                    color = DclmColors.TextSecondary,
                    fontSize = 14.sp,
                    textAlign = TextAlign.Center,
                    lineHeight = 20.sp
                )
                Spacer(modifier = Modifier.height(6.dp))
                OutlinedButton(
                    onClick = onBackHome,
                    border = BorderStroke(1.dp, DclmColors.AmberAccent),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Text("Return to Home", color = DclmColors.AmberAccent, fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}
