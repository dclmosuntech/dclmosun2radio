package org.dclmosun2.app.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.SystemUpdate
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.dclmosun2.app.BuildConfig
import org.dclmosun2.app.ui.theme.DclmColors
import org.dclmosun2.app.update.AppReleaseInfo

@Composable
fun HomeAppUpdateBanner(
    release: AppReleaseInfo,
    downloading: Boolean,
    progress: Float,
    onUpdateClick: () -> Unit,
    onDismiss: () -> Unit
) {
    Surface(
        shape = RoundedCornerShape(14.dp),
        border = BorderStroke(1.dp, DclmColors.CyanAccent.copy(alpha = 0.45f)),
        color = Color(0xFF0A1D32),
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp, vertical = 6.dp)
            .clip(RoundedCornerShape(14.dp))
            .clickable { onUpdateClick() }
    ) {
        Row(
            modifier = Modifier
                .background(
                    Brush.horizontalGradient(
                        listOf(
                            Color(0xFF0B253E),
                            Color(0xFF093644)
                        )
                    )
                )
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .size(34.dp)
                    .clip(CircleShape)
                    .background(DclmColors.CyanAccent.copy(alpha = 0.16f)),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    Icons.Rounded.SystemUpdate,
                    contentDescription = "App Update Available",
                    tint = DclmColors.CyanAccent,
                    modifier = Modifier.size(19.dp)
                )
            }
            Spacer(modifier = Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "Update v${release.versionName} Available",
                    color = Color.White,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.ExtraBold
                )
                Text(
                    text = if (downloading) {
                        "Downloading update (${(progress * 100).toInt()}%)..."
                    } else {
                        release.releaseNotes.ifBlank { "Tap to install the latest DCLM OSUN II update." }
                    },
                    color = DclmColors.CyanAccent,
                    fontSize = 11.sp,
                    maxLines = 1
                )
            }
            Spacer(modifier = Modifier.width(8.dp))
            Surface(
                color = DclmColors.CyanAccent,
                shape = RoundedCornerShape(999.dp)
            ) {
                Text(
                    text = if (downloading) "${(progress * 100).toInt()}%" else "Update",
                    color = Color(0xFF041422),
                    fontSize = 11.sp,
                    fontWeight = FontWeight.ExtraBold,
                    modifier = Modifier.padding(horizontal = 11.dp, vertical = 5.dp)
                )
            }
            if (!release.mandatory && !downloading) {
                IconButton(
                    onClick = onDismiss,
                    modifier = Modifier.size(28.dp)
                ) {
                    Icon(
                        Icons.Rounded.Close,
                        contentDescription = "Dismiss",
                        tint = DclmColors.TextMuted,
                        modifier = Modifier.size(16.dp)
                    )
                }
            }
        }
    }
}

@Composable
fun AppUpdateDialog(
    release: AppReleaseInfo,
    downloading: Boolean,
    progress: Float,
    downloadedReady: Boolean,
    errorMessage: String?,
    onStartUpdate: () -> Unit,
    onDismiss: () -> Unit
) {
    AlertDialog(
        onDismissRequest = { if (!release.mandatory && !downloading) onDismiss() },
        containerColor = DclmColors.SurfaceDark,
        titleContentColor = Color.White,
        textContentColor = DclmColors.TextSecondary,
        icon = {
            Icon(
                Icons.Rounded.SystemUpdate,
                contentDescription = null,
                tint = DclmColors.CyanAccent,
                modifier = Modifier.size(30.dp)
            )
        },
        title = {
            Text(
                text = "App Update v${release.versionName} Available",
                fontWeight = FontWeight.ExtraBold,
                fontSize = 18.sp
            )
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "Installed version: v${BuildConfig.VERSION_NAME}  →  New version: v${release.versionName}",
                    color = DclmColors.CyanAccent,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold
                )
                if (release.releaseNotes.isNotBlank()) {
                    Text(
                        text = release.releaseNotes,
                        color = DclmColors.TextSecondary,
                        fontSize = 13.sp,
                        lineHeight = 18.sp
                    )
                } else {
                    Text(
                        text = "Includes the upgraded YouTube-style Watch Live video player, smoother background audio, and automatic app updates.",
                        color = DclmColors.TextSecondary,
                        fontSize = 13.sp,
                        lineHeight = 18.sp
                    )
                }

                if (downloading) {
                    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                        LinearProgressIndicator(
                            progress = { progress.coerceIn(0f, 1f) },
                            color = DclmColors.CyanAccent,
                            trackColor = Color.White.copy(alpha = 0.14f),
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(6.dp)
                                .clip(RoundedCornerShape(999.dp))
                        )
                        Text(
                            text = "Downloading package... ${(progress * 100).toInt()}%",
                            color = Color.White,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }

                if (!errorMessage.isNullOrBlank()) {
                    Surface(
                        color = DclmColors.CoralAccent.copy(alpha = 0.15f),
                        shape = RoundedCornerShape(8.dp),
                        border = BorderStroke(1.dp, DclmColors.CoralAccent.copy(alpha = 0.4f))
                    ) {
                        Text(
                            text = errorMessage,
                            color = Color(0xFFFCA5A5),
                            fontSize = 11.5.sp,
                            modifier = Modifier.padding(9.dp)
                        )
                    }
                }
            }
        },
        confirmButton = {
            Button(
                onClick = onStartUpdate,
                enabled = !downloading,
                colors = ButtonDefaults.buttonColors(
                    containerColor = DclmColors.CyanAccent,
                    contentColor = Color(0xFF041422)
                )
            ) {
                Icon(
                    Icons.Rounded.Download,
                    contentDescription = null,
                    modifier = Modifier.size(16.dp)
                )
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    text = when {
                        downloading -> "Downloading..."
                        downloadedReady -> "Install Update"
                        else -> "Update Now"
                    },
                    fontWeight = FontWeight.ExtraBold
                )
            }
        },
        dismissButton = {
            if (!release.mandatory && !downloading) {
                TextButton(onClick = onDismiss) {
                    Text("Later", color = DclmColors.TextMuted)
                }
            }
        }
    )
}
