package org.dclmosun2.app.ui.components

import android.graphics.BitmapFactory
import android.util.Base64
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.MenuBook
import androidx.compose.material.icons.automirrored.rounded.QueueMusic
import androidx.compose.material.icons.rounded.AccountCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import org.dclmosun2.app.data.LiveAudioSettings
import org.dclmosun2.app.data.PlaybackMode
import org.dclmosun2.app.data.PlayerUiState
import org.dclmosun2.app.data.UserProfile
import org.dclmosun2.app.ui.AppScreen
import org.dclmosun2.app.ui.theme.DclmColors

private fun decodeDataUriBitmap(raw: String): ImageBitmap? {
    val idx = raw.indexOf("base64,", ignoreCase = true)
    if (idx == -1) return null
    val payload = raw.substring(idx + 7).replace("\\s".toRegex(), "")
    return try {
        val bytes = Base64.decode(payload, Base64.DEFAULT)
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
    } catch (_: Exception) {
        null
    }
}

@Composable
fun DclmSmartImage(
    source: String?,
    contentDescription: String?,
    contentScale: ContentScale,
    modifier: Modifier = Modifier,
    onBitmapAspectRatio: ((Float) -> Unit)? = null,
    fallback: @Composable () -> Unit = {}
) {
    val clean = source?.trim().orEmpty()
    if (clean.isEmpty() || clean == "null" || clean == "undefined") {
        fallback()
        return
    }

    if (clean.startsWith("data:image", ignoreCase = true)) {
        val decoded = remember(clean) { decodeDataUriBitmap(clean) }
        if (decoded != null) {
            if (onBitmapAspectRatio != null && decoded.height > 0) {
                onBitmapAspectRatio(decoded.width.toFloat() / decoded.height.toFloat())
            }
            Image(
                bitmap = decoded,
                contentDescription = contentDescription,
                contentScale = contentScale,
                modifier = modifier
            )
        } else {
            fallback()
        }
        return
    }

    val modelUri = if (clean.startsWith("/dclm", ignoreCase = true)) {
        "file:///android_asset/dclm_logo.png"
    } else {
        clean
    }

    AsyncImage(
        model = modelUri,
        contentDescription = contentDescription,
        contentScale = contentScale,
        onSuccess = { result ->
            if (onBitmapAspectRatio != null) {
                val d = result.result.drawable
                if (d.intrinsicWidth > 0 && d.intrinsicHeight > 0) {
                    onBitmapAspectRatio(d.intrinsicWidth.toFloat() / d.intrinsicHeight.toFloat())
                }
            }
        },
        modifier = modifier
    )
}

@Composable
fun DclmHeaderBar(
    currentScreen: AppScreen,
    greeting: String,
    profile: UserProfile,
    liveAudio: LiveAudioSettings,
    onBackClick: () -> Unit,
    onAvatarClick: () -> Unit,
    onLogoClick: () -> Unit
) {
    Surface(
        color = DclmColors.HeaderBg,
        modifier = Modifier.fillMaxWidth()
    ) {
        Column {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .statusBarsPadding()
                    .padding(horizontal = 16.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .weight(1f)
                        .clickable(onClick = onAvatarClick)
                ) {
                    Box(
                        modifier = Modifier
                            .size(44.dp)
                            .clip(CircleShape)
                            .background(Color(0xFF0A1628))
                            .border(2.dp, DclmColors.CyanAccent.copy(alpha = 0.30f), CircleShape),
                        contentAlignment = Alignment.Center
                    ) {
                        val avatarSrc = if (profile.isLoggedIn) profile.profileImage else ""
                        DclmSmartImage(
                            source = avatarSrc,
                            contentDescription = "Profile",
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.matchParentSize(),
                            fallback = {
                                Icon(
                                    imageVector = Icons.Rounded.Person,
                                    contentDescription = "Guest",
                                    tint = DclmColors.TextSecondary,
                                    modifier = Modifier.size(24.dp)
                                )
                            }
                        )
                    }
                    Spacer(modifier = Modifier.width(12.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            text = "$greeting, ",
                            color = DclmColors.TextLight,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1
                        )
                        Text(
                            text = if (profile.isLoggedIn && profile.firstName.isNotBlank()) profile.firstName else "Guest",
                            color = DclmColors.EmeraldAccent,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }

                Row(verticalAlignment = Alignment.CenterVertically) {
                    if (liveAudio.isLive && (liveAudio.audioUrl.isNotBlank() || liveAudio.wsUrl.isNotBlank())) {
                        Surface(
                            color = DclmColors.CoralAccent.copy(alpha = 0.2f),
                            border = BorderStroke(1.dp, DclmColors.CoralAccent.copy(alpha = 0.65f)),
                            shape = RoundedCornerShape(20.dp),
                            modifier = Modifier
                                .padding(end = 8.dp)
                                .clickable(onClick = onLogoClick)
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(6.dp)
                                        .clip(CircleShape)
                                        .background(DclmColors.CoralAccent)
                                )
                                Spacer(modifier = Modifier.width(4.dp))
                                Text(
                                    text = "LIVE",
                                    color = Color(0xFFFCA5A5),
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.ExtraBold
                                )
                            }
                        }
                    }

                    AsyncImage(
                        model = "file:///android_asset/dclm_logo.png",
                        contentDescription = "DCLM Logo",
                        contentScale = ContentScale.Fit,
                        modifier = Modifier
                            .size(42.dp)
                            .clip(CircleShape)
                            .clickable(onClick = onLogoClick)
                    )
                }
            }
            HorizontalDivider(color = Color.White.copy(alpha = 0.05f), thickness = 1.dp)
        }
    }
}

@Composable
fun MiniAudioPlayerBar(
    player: PlayerUiState,
    onOpenRadio: () -> Unit,
    onTogglePlayPause: () -> Unit,
    onStop: () -> Unit
) {
    Surface(
        color = DclmColors.PlayerBarBg,
        modifier = Modifier
            .fillMaxWidth()
            .height(60.dp)
            .clickable(onClick = onOpenRadio)
    ) {
        Column {
            HorizontalDivider(color = DclmColors.CyanAccent.copy(alpha = 0.20f), thickness = 1.dp)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .padding(horizontal = 18.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.weight(1f)
                ) {
                    Box(
                        modifier = Modifier
                            .size(36.dp)
                            .clip(CircleShape)
                            .background(Color(0xFF1A3556)),
                        contentAlignment = Alignment.Center
                    ) {
                        DclmSmartImage(
                            source = player.bannerUrl.ifBlank { "file:///android_asset/dclm_logo.png" },
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier
                                .size(30.dp)
                                .clip(CircleShape)
                        )
                    }
                    Spacer(modifier = Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = player.title.ifBlank { "DCLM OSUN II RADIO" },
                            color = DclmColors.TextPrimary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = player.speaker.ifBlank {
                                if (player.mode == PlaybackMode.LIVE) "LIVE BROADCAST" else "DCLM OSUN II"
                            },
                            color = DclmColors.TextSecondary,
                            fontSize = 10.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    IconButton(
                        onClick = onTogglePlayPause,
                        modifier = Modifier.size(34.dp)
                    ) {
                        if (player.isBuffering) {
                            CircularProgressIndicator(
                                color = DclmColors.EmeraldAccent,
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(18.dp)
                            )
                        } else {
                            Icon(
                                imageVector = if (player.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                                contentDescription = if (player.isPlaying) "Pause" else "Play",
                                tint = DclmColors.EmeraldAccent,
                                modifier = Modifier.size(22.dp)
                            )
                        }
                    }
                    IconButton(
                        onClick = onStop,
                        modifier = Modifier.size(28.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Close,
                            contentDescription = "Close player",
                            tint = Color.White.copy(alpha = 0.55f),
                            modifier = Modifier.size(18.dp)
                        )
                    }
                }
            }
        }
    }
}

private data class NavTabItem(
    val screen: AppScreen,
    val label: String,
    val icon: ImageVector
)

@Composable
fun DclmBottomNavBar(
    currentScreen: AppScreen,
    onSelect: (AppScreen) -> Unit
) {
    val tabs = listOf(
        NavTabItem(AppScreen.HOME, "Home", Icons.Rounded.Home),
        NavTabItem(AppScreen.SEARCH, "Search", Icons.Rounded.Search),
        NavTabItem(AppScreen.BIBLE, "Bible", Icons.AutoMirrored.Rounded.MenuBook),
        NavTabItem(AppScreen.PLAYLIST, "Playlist", Icons.AutoMirrored.Rounded.QueueMusic),
        NavTabItem(AppScreen.ACCOUNT, "Account", Icons.Rounded.AccountCircle)
    )

    Surface(
        color = DclmColors.BottomNavBg,
        modifier = Modifier.fillMaxWidth()
    ) {
        Column {
            HorizontalDivider(color = DclmColors.CyanAccent.copy(alpha = 0.15f), thickness = 1.dp)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .height(68.dp)
                    .padding(horizontal = 6.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.SpaceAround,
                verticalAlignment = Alignment.CenterVertically
            ) {
                tabs.forEach { tab ->
                    val active = currentScreen == tab.screen
                    val tint = if (active) DclmColors.CyanAccent else DclmColors.TextMuted
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center,
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .clickable { onSelect(tab.screen) }
                            .padding(vertical = 4.dp)
                    ) {
                        Icon(
                            imageVector = tab.icon,
                            contentDescription = tab.label,
                            tint = tint,
                            modifier = Modifier
                                .size(21.dp)
                                .offset(y = if (active) (-2).dp else 0.dp)
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = tab.label,
                            color = tint,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun GuestGatedDialog(
    featureTitle: String,
    onSignInClick: () -> Unit,
    onDismiss: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = DclmColors.SurfaceDark,
        titleContentColor = DclmColors.TextPrimary,
        textContentColor = DclmColors.TextSecondary,
        icon = {
            Icon(
                imageVector = Icons.Rounded.Lock,
                contentDescription = null,
                tint = DclmColors.CyanAccent,
                modifier = Modifier.size(32.dp)
            )
        },
        title = {
            Text(
                text = "Member Access Required",
                fontWeight = FontWeight.Bold,
                fontSize = 18.sp
            )
        },
        text = {
            Text(
                text = "Sign in or create a free member account to access $featureTitle and sync your listening activity across DCLM Osun II.",
                fontSize = 14.sp,
                lineHeight = 20.sp
            )
        },
        confirmButton = {
            Button(
                onClick = onSignInClick,
                colors = ButtonDefaults.buttonColors(
                    containerColor = DclmColors.CyanAccent,
                    contentColor = Color(0xFF02101F)
                )
            ) {
                Text("Sign In / Join", fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Continue as Guest", color = DclmColors.TextSecondary)
            }
        }
    )
}
