package org.dclmosun2.app.ui.screens

import android.content.Intent
import android.net.Uri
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
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.AccountBalanceWallet
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.Headphones
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.MusicNote
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.TvOff
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.SecondaryTabRow
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.media3.common.MediaItem
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import org.dclmosun2.app.data.ChatMessage
import org.dclmosun2.app.data.HymnItem
import org.dclmosun2.app.data.LiveVideoSettings
import org.dclmosun2.app.data.OutlineItem
import org.dclmosun2.app.data.PlaybackMode
import org.dclmosun2.app.data.PlayerUiState
import org.dclmosun2.app.data.RadioTrack
import org.dclmosun2.app.data.RecentlyPlayedItem
import org.dclmosun2.app.data.VideoTrack
import org.dclmosun2.app.ui.FloatingReaction
import org.dclmosun2.app.ui.theme.DclmColors

@Composable
fun WatchLiveScreen(
    liveVideo: LiveVideoSettings,
    viewerCount: Int,
    chatMessages: List<ChatMessage>,
    reactions: List<FloatingReaction>,
    isLoggedIn: Boolean,
    onPresenceChanged: (Boolean) -> Unit,
    onPauseAudioForVideo: () -> Unit,
    onSendMessage: (String) -> Unit,
    onSendReaction: (String) -> Unit,
    onOpenAuth: () -> Unit
) {
    DisposableEffect(Unit) {
        onPresenceChanged(true)
        onDispose {
            onPresenceChanged(false)
        }
    }

    LaunchedEffect(liveVideo.videoUrl) {
        if (liveVideo.videoUrl.isNotBlank()) {
            onPauseAudioForVideo()
        }
    }

    var chatInput by remember { mutableStateOf("") }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 12.dp, vertical = 10.dp)
    ) {
        // Header strip
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Surface(
                color = if (liveVideo.videoUrl.isNotBlank()) DclmColors.CoralAccent.copy(alpha = 0.2f)
                else DclmColors.CardDark,
                shape = RoundedCornerShape(20.dp),
                border = BorderStroke(
                    1.dp,
                    if (liveVideo.videoUrl.isNotBlank()) DclmColors.CoralAccent.copy(alpha = 0.5f) else DclmColors.CardBorder
                )
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        imageVector = if (liveVideo.videoUrl.isNotBlank()) Icons.Rounded.Videocam else Icons.Rounded.TvOff,
                        contentDescription = null,
                        tint = if (liveVideo.videoUrl.isNotBlank()) DclmColors.CoralAccent else DclmColors.TextMuted,
                        modifier = Modifier.size(15.dp)
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = if (liveVideo.videoUrl.isNotBlank()) "SANCTUARY VIDEO LIVE" else "FEED OFFLINE",
                        color = if (liveVideo.videoUrl.isNotBlank()) Color(0xFFFCA5A5) else DclmColors.TextSecondary,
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
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        Icons.Rounded.Visibility,
                        contentDescription = null,
                        tint = DclmColors.CyanAccent,
                        modifier = Modifier.size(14.dp)
                    )
                    Spacer(modifier = Modifier.width(5.dp))
                    Text(
                        text = "$viewerCount Watching",
                        color = DclmColors.TextSecondary,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(10.dp))

        // Video player card with floating emoji overlay
        Surface(
            shape = RoundedCornerShape(16.dp),
            color = Color.Black,
            border = BorderStroke(1.dp, DclmColors.CardBorder),
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(16f / 9f)
        ) {
            Box(modifier = Modifier.fillMaxSize()) {
                if (liveVideo.videoUrl.isBlank()) {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(DclmColors.CardDark)
                            .padding(20.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center
                    ) {
                        Icon(
                            Icons.Rounded.TvOff,
                            contentDescription = null,
                            tint = DclmColors.TextMuted,
                            modifier = Modifier.size(40.dp)
                        )
                        Spacer(modifier = Modifier.height(10.dp))
                        Text(
                            text = liveVideo.announcement.ifBlank {
                                "DCLM OSUN II HQ Feed Offline. Please check back later or listen via Radio."
                            },
                            color = DclmColors.TextSecondary,
                            fontSize = 13.sp,
                            textAlign = TextAlign.Center,
                            lineHeight = 19.sp
                        )
                    }
                } else {
                    EmbeddedOrNativeVideoPlayer(url = liveVideo.videoUrl)
                }

                // Floating reactions strip in bottom right corner
                Row(
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(8.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    reactions.takeLast(6).forEach { r ->
                        AnimatedVisibility(visible = true, enter = fadeIn(), exit = fadeOut()) {
                            Surface(
                                color = Color.Black.copy(alpha = 0.55f),
                                shape = CircleShape
                            ) {
                                Text(
                                    text = r.emoji,
                                    fontSize = 18.sp,
                                    modifier = Modifier.padding(6.dp)
                                )
                            }
                        }
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(8.dp))

        // Reaction buttons bar
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceEvenly
        ) {
            listOf("🙏", "❤️", "🔥", "👏", "🙌").forEach { emoji ->
                Surface(
                    color = DclmColors.CardDark,
                    border = BorderStroke(1.dp, DclmColors.CardBorder),
                    shape = RoundedCornerShape(20.dp),
                    modifier = Modifier
                        .clip(RoundedCornerShape(20.dp))
                        .clickable { onSendReaction(emoji) }
                ) {
                    Text(
                        text = emoji,
                        fontSize = 18.sp,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(10.dp))

        Text(
            text = "SANCTUARY FELLOWSHIP CHAT",
            color = DclmColors.TextMuted,
            fontSize = 11.sp,
            fontWeight = FontWeight.ExtraBold,
            letterSpacing = 0.8.sp
        )

        Spacer(modifier = Modifier.height(6.dp))

        // Chat messages list
        Surface(
            color = DclmColors.SurfaceDark,
            border = BorderStroke(1.dp, DclmColors.CardBorder),
            shape = RoundedCornerShape(14.dp),
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
        ) {
            if (chatMessages.isEmpty()) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Text(
                        text = "Welcome to the Sanctuary fellowship chat. Say Amen!",
                        color = DclmColors.TextMuted,
                        fontSize = 13.sp,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.padding(16.dp)
                    )
                }
            } else {
                LazyColumn(
                    contentPadding = PaddingValues(10.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    reverseLayout = true
                ) {
                    items(chatMessages.reversed(), key = { it.id }) { msg ->
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(
                                    if (msg.isAdmin) DclmColors.CyanAccent.copy(alpha = 0.14f)
                                    else DclmColors.CardDark
                                )
                                .padding(horizontal = 10.dp, vertical = 8.dp)
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    text = msg.senderName,
                                    color = if (msg.isAdmin) DclmColors.CyanAccent else DclmColors.EmeraldAccent,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Bold
                                )
                                if (msg.location.isNotBlank()) {
                                    Text(
                                        text = " • ${msg.location}",
                                        color = DclmColors.TextMuted,
                                        fontSize = 11.sp
                                    )
                                }
                            }
                            Spacer(modifier = Modifier.height(2.dp))
                            Text(
                                text = msg.text,
                                color = DclmColors.TextPrimary,
                                fontSize = 13.sp
                            )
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
                onValueChange = { chatInput = it },
                placeholder = {
                    Text(
                        text = if (isLoggedIn) "Write an encouraging word..." else "Sign in to chat with church family...",
                        color = DclmColors.TextMuted,
                        fontSize = 13.sp
                    )
                },
                singleLine = true,
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = DclmColors.CyanAccent,
                    unfocusedBorderColor = DclmColors.CardBorder,
                    focusedTextColor = DclmColors.TextPrimary,
                    unfocusedTextColor = DclmColors.TextPrimary
                ),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.weight(1f)
            )
            Surface(
                color = DclmColors.CyanAccent,
                shape = CircleShape,
                modifier = Modifier
                    .size(48.dp)
                    .clip(CircleShape)
                    .clickable {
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
                        Icons.AutoMirrored.Rounded.Send,
                        contentDescription = "Send",
                        tint = Color(0xFF02101F)
                    )
                }
            }
        }
    }
}

@Composable
fun EmbeddedOrNativeVideoPlayer(url: String) {
    val context = LocalContext.current
    val trimmed = url.trim()
    val lower = trimmed.lowercase()

    val isDirectStream = lower.contains(".m3u8") ||
        lower.contains(".mp4") ||
        lower.contains(".webm") ||
        lower.contains(".mkv") ||
        lower.contains("supabase.co/storage")

    if (isDirectStream && !lower.contains("youtube") && !lower.contains("youtu.be") && !lower.contains("facebook")) {
        val exoPlayer = remember(trimmed) {
            ExoPlayer.Builder(context).build().apply {
                setMediaItem(MediaItem.fromUri(trimmed))
                prepare()
                playWhenReady = true
            }
        }
        DisposableEffect(trimmed) {
            onDispose {
                exoPlayer.release()
            }
        }
        AndroidView(
            factory = { ctx ->
                PlayerView(ctx).apply {
                    player = exoPlayer
                    useController = true
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                }
            },
            modifier = Modifier.fillMaxSize()
        )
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
    var activeVideo by remember { mutableStateOf<VideoTrack?>(null) }
    var activeOutline by remember { mutableStateOf<OutlineItem?>(null) }

    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(DclmColors.SurfaceDark)
                .padding(horizontal = 12.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            SecondaryTabRow(
                selectedTabIndex = tabIndex,
                containerColor = Color.Transparent,
                contentColor = DclmColors.TealAccent,
                modifier = Modifier.weight(1f)
            ) {
                listOf("Audio (${radioTracks.size})", "Videos (${videoTracks.size})", "Outlines (${outlines.size})").forEachIndexed { idx, label ->
                    Tab(
                        selected = tabIndex == idx,
                        onClick = { tabIndex = idx },
                        text = {
                            Text(
                                text = label,
                                fontSize = 12.sp,
                                fontWeight = if (tabIndex == idx) FontWeight.Bold else FontWeight.Medium,
                                color = if (tabIndex == idx) DclmColors.TealAccent else DclmColors.TextSecondary,
                                maxLines = 1
                            )
                        }
                    )
                }
            }
            IconButton(onClick = onRefresh) {
                if (isLoading) {
                    CircularProgressIndicator(
                        color = DclmColors.TealAccent,
                        strokeWidth = 2.dp,
                        modifier = Modifier.size(18.dp)
                    )
                } else {
                    Icon(Icons.Rounded.Refresh, contentDescription = "Refresh Library", tint = DclmColors.TealAccent)
                }
            }
        }

        when (tabIndex) {
            0 -> {
                if (radioTracks.isEmpty()) {
                    EmptyLibraryPlaceholder("No audio sermons uploaded yet.")
                } else {
                    LazyColumn(
                        contentPadding = PaddingValues(14.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        items(radioTracks, key = { it.id }) { track ->
                            val isPlayingThis = player.activeSession && player.trackId == track.id
                            Surface(
                                color = if (isPlayingThis) DclmColors.TealAccent.copy(alpha = 0.16f) else DclmColors.CardDark,
                                border = BorderStroke(
                                    1.dp,
                                    if (isPlayingThis) DclmColors.TealAccent.copy(alpha = 0.55f) else DclmColors.CardBorder
                                ),
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(14.dp))
                                    .clickable { onPlayAudio(track) }
                            ) {
                                Row(
                                    modifier = Modifier.padding(14.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(42.dp)
                                            .clip(CircleShape)
                                            .background(DclmColors.TealAccent.copy(alpha = 0.16f)),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(
                                            if (isPlayingThis && player.isPlaying) Icons.Rounded.Headphones else Icons.Rounded.PlayArrow,
                                            contentDescription = null,
                                            tint = DclmColors.TealAccent
                                        )
                                    }
                                    Spacer(modifier = Modifier.width(12.dp))
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = track.title,
                                            color = DclmColors.TextPrimary,
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 14.sp,
                                            maxLines = 2,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                        Text(
                                            text = track.speaker,
                                            color = DclmColors.TextSecondary,
                                            fontSize = 12.sp
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
            1 -> {
                if (videoTracks.isEmpty()) {
                    EmptyLibraryPlaceholder("No sermon videos uploaded yet.")
                } else {
                    LazyColumn(
                        contentPadding = PaddingValues(14.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        items(videoTracks, key = { it.id }) { video ->
                            Surface(
                                color = DclmColors.CardDark,
                                border = BorderStroke(1.dp, DclmColors.CardBorder),
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(14.dp))
                                    .clickable {
                                        onPauseAudioForVideo()
                                        activeVideo = video
                                    }
                            ) {
                                Row(
                                    modifier = Modifier.padding(14.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(42.dp)
                                            .clip(RoundedCornerShape(12.dp))
                                            .background(DclmColors.CoralAccent.copy(alpha = 0.16f)),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(Icons.Rounded.Videocam, contentDescription = null, tint = DclmColors.CoralAccent)
                                    }
                                    Spacer(modifier = Modifier.width(12.dp))
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = video.title,
                                            color = DclmColors.TextPrimary,
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 14.sp
                                        )
                                        Text(
                                            text = "${video.speaker} • ${video.category}",
                                            color = DclmColors.TextSecondary,
                                            fontSize = 12.sp
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
            else -> {
                if (outlines.isEmpty()) {
                    EmptyLibraryPlaceholder("No Bible Study outlines uploaded yet.")
                } else {
                    LazyColumn(
                        contentPadding = PaddingValues(14.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        items(outlines, key = { it.id }) { item ->
                            Surface(
                                color = DclmColors.CardDark,
                                border = BorderStroke(1.dp, DclmColors.CardBorder),
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(14.dp))
                                    .clickable { activeOutline = item }
                            ) {
                                Row(
                                    modifier = Modifier.padding(14.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(42.dp)
                                            .clip(RoundedCornerShape(12.dp))
                                            .background(DclmColors.PurpleAccent.copy(alpha = 0.16f)),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(Icons.Rounded.Description, contentDescription = null, tint = DclmColors.PurpleAccent)
                                    }
                                    Spacer(modifier = Modifier.width(12.dp))
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = item.title,
                                            color = DclmColors.TextPrimary,
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 14.sp
                                        )
                                        Text(
                                            text = item.speaker,
                                            color = DclmColors.TextSecondary,
                                            fontSize = 12.sp
                                        )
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
                            Text(vid.title, color = DclmColors.TextPrimary, fontWeight = FontWeight.Bold, fontSize = 15.sp)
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
            titleContentColor = DclmColors.TextPrimary,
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
                        color = DclmColors.TextPrimary,
                        fontSize = 14.sp,
                        lineHeight = 20.sp
                    )
                }
            },
            confirmButton = {
                if (outline.pdfUrl.isNotBlank()) {
                    Button(
                        onClick = {
                            runCatching {
                                context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(outline.pdfUrl)))
                            }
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
            .padding(horizontal = 14.dp, vertical = 10.dp)
    ) {
        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            placeholder = { Text("Search sermons, choir audios, videos, hymns...", color = DclmColors.TextMuted) },
            leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null, tint = DclmColors.CyanAccent) },
            singleLine = true,
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = DclmColors.CyanAccent,
                unfocusedBorderColor = DclmColors.CardBorder,
                focusedTextColor = DclmColors.TextPrimary,
                unfocusedTextColor = DclmColors.TextPrimary
            ),
            shape = RoundedCornerShape(14.dp),
            modifier = Modifier.fillMaxWidth()
        )

        Spacer(modifier = Modifier.height(10.dp))

        LazyColumn(
            verticalArrangement = Arrangement.spacedBy(8.dp),
            contentPadding = PaddingValues(bottom = 18.dp)
        ) {
            if (matchedAudio.isNotEmpty()) {
                item {
                    SectionLabel("SERMONS & CHOIR AUDIO")
                }
                items(matchedAudio, key = { "a_${it.id}" }) { track ->
                    SearchResultRow(
                        title = track.title,
                        subtitle = track.speaker,
                        icon = Icons.Rounded.Headphones,
                        accent = DclmColors.CyanAccent,
                        onClick = { onPlayAudio(track) }
                    )
                }
            }

            if (matchedVideos.isNotEmpty()) {
                item {
                    SectionLabel("SERMON VIDEOS")
                }
                items(matchedVideos, key = { "v_${it.id}" }) { video ->
                    SearchResultRow(
                        title = video.title,
                        subtitle = video.speaker,
                        icon = Icons.Rounded.Videocam,
                        accent = DclmColors.CoralAccent,
                        onClick = {
                            onPauseAudioForVideo()
                            activeVideo = video
                        }
                    )
                }
            }

            if (matchedHymns.isNotEmpty()) {
                item {
                    SectionLabel("GOSPEL HYMNS")
                }
                items(matchedHymns, key = { "h_${it.number}" }) { hymn ->
                    SearchResultRow(
                        title = "GHS ${hymn.number} — ${hymn.title}",
                        subtitle = hymn.category.ifBlank { "Organ Audio Available" },
                        icon = Icons.Rounded.MusicNote,
                        accent = DclmColors.PinkAccent,
                        onClick = { onPlayHymn(hymn) }
                    )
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
                        Text(vid.title, color = DclmColors.TextPrimary, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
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
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    accent: Color,
    onClick: () -> Unit
) {
    Surface(
        color = DclmColors.CardDark,
        border = BorderStroke(1.dp, DclmColors.CardBorder),
        shape = RoundedCornerShape(14.dp),
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .clickable(onClick = onClick)
    ) {
        Row(
            modifier = Modifier.padding(12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(icon, contentDescription = null, tint = accent, modifier = Modifier.size(22.dp))
            Spacer(modifier = Modifier.width(12.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(title, color = DclmColors.TextPrimary, fontWeight = FontWeight.Bold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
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
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
        modifier = Modifier.fillMaxSize()
    ) {
        item {
            SectionLabel("UP NEXT IN BROADCAST PLAYLIST")
        }
        items(radioTracks, key = { "q_${it.id}" }) { track ->
            val active = player.activeSession && player.trackId == track.id
            Surface(
                color = if (active) DclmColors.CyanAccent.copy(alpha = 0.14f) else DclmColors.CardDark,
                border = BorderStroke(1.dp, if (active) DclmColors.CyanAccent.copy(alpha = 0.5f) else DclmColors.CardBorder),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .clickable { onPlayTrack(track) }
            ) {
                Row(
                    modifier = Modifier.padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        Icons.Rounded.PlayArrow,
                        contentDescription = null,
                        tint = if (active) DclmColors.EmeraldAccent else DclmColors.CyanAccent
                    )
                    Spacer(modifier = Modifier.width(10.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(track.title, color = DclmColors.TextPrimary, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        Text(track.speaker, color = DclmColors.TextSecondary, fontSize = 12.sp)
                    }
                    Text(
                        text = "${(track.durationSec / 60).coerceAtLeast(1)} min",
                        color = DclmColors.TextMuted,
                        fontSize = 11.sp
                    )
                }
            }
        }

        item {
            Spacer(modifier = Modifier.height(6.dp))
            SectionLabel("RECENTLY PLAYED")
        }

        if (recentlyPlayed.isEmpty()) {
            item {
                Surface(
                    color = DclmColors.CardDark,
                    border = BorderStroke(1.dp, DclmColors.CardBorder),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(Icons.Rounded.History, contentDescription = null, tint = DclmColors.TextMuted)
                        Spacer(modifier = Modifier.width(10.dp))
                        Text(
                            text = "Tracks and hymns you listen to will appear here.",
                            color = DclmColors.TextSecondary,
                            fontSize = 13.sp
                        )
                    }
                }
            }
        } else {
            items(recentlyPlayed, key = { "rp_${it.id}" }) { item ->
                Surface(
                    color = DclmColors.CardDark,
                    border = BorderStroke(1.dp, DclmColors.CardBorder),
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
                    Row(
                        modifier = Modifier.padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(Icons.Rounded.History, contentDescription = null, tint = DclmColors.EmeraldAccent, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(10.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(item.title, color = DclmColors.TextPrimary, fontWeight = FontWeight.Bold, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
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
                Surface(
                    color = DclmColors.AmberAccent.copy(alpha = 0.22f),
                    shape = RoundedCornerShape(20.dp)
                ) {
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
                    color = DclmColors.TextPrimary,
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
