package org.dclmosun2.app.ui.screens

import android.content.Intent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Book
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.MusicNote
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.dclmosun2.app.data.DoctrineItem
import org.dclmosun2.app.data.DoctrineRef
import org.dclmosun2.app.data.HymnItem
import org.dclmosun2.app.data.PlaybackMode
import org.dclmosun2.app.data.PlayerUiState
import org.dclmosun2.app.ui.theme.DclmColors

@Composable
fun HymnsScreen(
    hymns: List<HymnItem>,
    player: PlayerUiState,
    onPlayHymn: (HymnItem) -> Unit,
    onTogglePlayPause: () -> Unit,
    onBackHome: () -> Unit
) {
    val context = LocalContext.current
    var search by remember { mutableStateOf("") }
    var selectedCategory by remember { mutableStateOf("All") }
    var activeHymn by remember { mutableStateOf<HymnItem?>(null) }
    var fontSizeSp by remember { mutableIntStateOf(15) }

    val categories = remember(hymns) {
        listOf("All") + hymns.mapNotNull { it.category.takeIf { c -> c.isNotBlank() } }.distinct().sorted()
    }

    val filtered = remember(hymns, search, selectedCategory) {
        val q = search.trim()
        hymns.filter { h ->
            val catOk = selectedCategory == "All" || h.category.equals(selectedCategory, ignoreCase = true)
            val qOk = q.isEmpty() ||
                h.number.contains(q, ignoreCase = true) ||
                h.title.contains(q, ignoreCase = true) ||
                h.chorus.contains(q, ignoreCase = true) ||
                h.verses.any { it.contains(q, ignoreCase = true) }
            catOk && qOk
        }
    }

    val opened = activeHymn
    if (opened != null) {
        val isThisHymnLoaded = player.activeSession && player.mode == PlaybackMode.HYMN && player.trackId == "hymn_${opened.number}"
        val isThisHymnPlaying = isThisHymnLoaded && player.isPlaying

        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(
                    Brush.radialGradient(
                        colors = listOf(DclmColors.BackgroundRadialTop, DclmColors.BackgroundDeep)
                    )
                )
                .verticalScroll(rememberScrollState())
                .padding(16.dp)
        ) {
            // Website .hymns-reading-header
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .clickable { activeHymn = null }
                        .padding(horizontal = 4.dp, vertical = 4.dp)
                ) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = DclmColors.TextSecondary)
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Back", color = DclmColors.TextSecondary, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                }

                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Surface(
                        color = DclmColors.CardDark,
                        shape = RoundedCornerShape(8.dp),
                        modifier = Modifier.clickable { fontSizeSp = (fontSizeSp - 1).coerceAtLeast(13) }
                    ) {
                        Text("A-", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp))
                    }
                    Surface(
                        color = DclmColors.CardDark,
                        shape = RoundedCornerShape(8.dp),
                        modifier = Modifier.clickable { fontSizeSp = (fontSizeSp + 1).coerceAtMost(24) }
                    ) {
                        Text("A+", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp))
                    }
                    IconButton(onClick = {
                        val shareBody = buildString {
                            append("GHS ${opened.number} — ${opened.title}\n\n")
                            if (opened.chorus.isNotBlank()) append("Chorus:\n${opened.chorus}\n\n")
                            opened.verses.forEachIndexed { i, v -> append("${i + 1}. $v\n\n") }
                        }
                        val intent = Intent(Intent.ACTION_SEND).apply {
                            type = "text/plain"
                            putExtra(Intent.EXTRA_TEXT, shareBody)
                        }
                        context.startActivity(Intent.createChooser(intent, "Share Hymn"))
                    }, modifier = Modifier.size(32.dp)) {
                        Icon(Icons.Rounded.Share, contentDescription = "Share Hymn", tint = DclmColors.TextSecondary, modifier = Modifier.size(18.dp))
                    }
                }
            }

            Spacer(modifier = Modifier.height(10.dp))

            Text(
                text = "Hymn ${opened.number}",
                color = DclmColors.AmberAccent,
                fontSize = 13.sp,
                fontWeight = FontWeight.ExtraBold
            )
            Text(
                text = opened.title,
                color = Color.White,
                fontSize = 21.sp,
                fontWeight = FontWeight.ExtraBold
            )
            Text(
                text = opened.category.ifBlank { "Gospel Hymns & Songs" },
                color = DclmColors.TextSecondary,
                fontSize = 12.sp
            )

            Spacer(modifier = Modifier.height(14.dp))

            // Website .hymn-player-card (Amber gold music player card)
            Surface(
                color = Color(0xFF102033),
                border = BorderStroke(1.dp, DclmColors.AmberAccent.copy(alpha = 0.25f)),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                        Icon(
                            Icons.Rounded.MusicNote,
                            contentDescription = null,
                            tint = DclmColors.AmberAccent,
                            modifier = Modifier.size(22.dp)
                        )
                        Spacer(modifier = Modifier.width(12.dp))
                        Column {
                            Text(
                                text = "Audio Tune Available (Official MP3)",
                                color = Color.White,
                                fontSize = 12.5.sp,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = if (isThisHymnPlaying) "Playing instrumental tune..." else "Tap play to listen to instrumentals",
                                color = DclmColors.TextSecondary,
                                fontSize = 11.sp
                            )
                        }
                    }

                    Surface(
                        color = DclmColors.AmberAccent,
                        shape = CircleShape,
                        modifier = Modifier
                            .size(42.dp)
                            .clip(CircleShape)
                            .clickable {
                                if (isThisHymnLoaded) onTogglePlayPause() else onPlayHymn(opened)
                            }
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                imageVector = if (isThisHymnPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                                contentDescription = "Play Hymn Audio",
                                tint = Color(0xFF06131F),
                                modifier = Modifier.size(22.dp)
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            if (opened.chorus.isNotBlank()) {
                Surface(
                    color = Color(0x880D1E31),
                    border = BorderStroke(1.dp, DclmColors.AmberAccent.copy(alpha = 0.25f)),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 12.dp)
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Text("CHORUS", color = DclmColors.AmberAccent, fontSize = 11.sp, fontWeight = FontWeight.ExtraBold)
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            text = opened.chorus,
                            color = Color.White,
                            fontSize = fontSizeSp.sp,
                            fontStyle = FontStyle.Italic,
                            lineHeight = (fontSizeSp + 7).sp
                        )
                    }
                }
            }

            opened.verses.forEachIndexed { idx, verseText ->
                Surface(
                    color = Color(0x730D1E31),
                    border = BorderStroke(1.dp, Color.White.copy(alpha = 0.04f)),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 10.dp)
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Text("VERSE ${idx + 1}", color = DclmColors.CyanAccent, fontSize = 11.sp, fontWeight = FontWeight.ExtraBold)
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            text = verseText,
                            color = Color.White,
                            fontSize = fontSizeSp.sp,
                            lineHeight = (fontSizeSp + 7).sp
                        )
                    }
                }
            }
        }
    } else {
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
            // Website .hymns-top-bar
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 12.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Gospel Hymns & Songs",
                    color = Color.White,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.ExtraBold
                )
                IconButton(onClick = onBackHome, modifier = Modifier.size(34.dp)) {
                    Icon(Icons.Rounded.Home, contentDescription = "Home", tint = DclmColors.TextSecondary)
                }
            }

            OutlinedTextField(
                value = search,
                onValueChange = { search = it },
                placeholder = { Text("Search by number, title or lyrics...", color = DclmColors.TextMuted) },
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

            Spacer(modifier = Modifier.height(10.dp))

            // Website .hymn-cat-btn pills (Golden Amber active!)
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                items(categories) { cat ->
                    val selected = selectedCategory == cat
                    Surface(
                        color = if (selected) DclmColors.AmberAccent else Color(0x660D1E31),
                        border = BorderStroke(
                            1.dp,
                            if (selected) Color.Transparent else Color.White.copy(alpha = 0.04f)
                        ),
                        shape = RoundedCornerShape(20.dp),
                        modifier = Modifier
                            .clip(RoundedCornerShape(20.dp))
                            .clickable { selectedCategory = cat }
                    ) {
                        Text(
                            text = cat,
                            color = if (selected) Color.White else DclmColors.TextMuted,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp)
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(10.dp))

            LazyColumn(
                verticalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = PaddingValues(bottom = 18.dp)
            ) {
                items(filtered, key = { it.number }) { hymn ->
                    Surface(
                        color = Color(0x730D1E31),
                        border = BorderStroke(1.dp, Color.White.copy(alpha = 0.04f)),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .clickable { activeHymn = hymn }
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = hymn.number,
                                color = DclmColors.AmberAccent,
                                fontWeight = FontWeight.ExtraBold,
                                fontSize = 15.sp,
                                modifier = Modifier.width(38.dp)
                            )
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = hymn.title,
                                    color = Color(0xFFF1F5F9),
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 14.5.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Text(
                                    text = hymn.category.ifBlank { "Gospel Hymn" },
                                    color = DclmColors.TextMuted,
                                    fontSize = 12.sp
                                )
                            }
                            IconButton(onClick = { onPlayHymn(hymn) }, modifier = Modifier.size(34.dp)) {
                                Icon(
                                    Icons.Rounded.MusicNote,
                                    contentDescription = "Play Hymn",
                                    tint = DclmColors.AmberAccent,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun DoctrineScreen(
    doctrines: List<DoctrineItem>,
    onOpenBibleRef: (DoctrineRef) -> Unit,
    onBackHome: () -> Unit
) {
    var search by remember { mutableStateOf("") }
    var activeDoctrine by remember { mutableStateOf<DoctrineItem?>(null) }

    val opened = activeDoctrine
    if (opened != null) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(
                    Brush.radialGradient(
                        colors = listOf(DclmColors.BackgroundRadialTop, DclmColors.BackgroundDeep)
                    )
                )
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .clip(RoundedCornerShape(10.dp))
                    .clickable { activeDoctrine = null }
                    .padding(horizontal = 4.dp, vertical = 4.dp)
            ) {
                Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = DclmColors.AmberAccent)
                Spacer(modifier = Modifier.width(6.dp))
                Text("Back to 22 Bible Doctrines", color = DclmColors.AmberAccent, fontWeight = FontWeight.Bold)
            }

            Text(
                text = "DOCTRINE ${opened.id}",
                color = DclmColors.AmberAccent,
                fontSize = 12.sp,
                fontWeight = FontWeight.ExtraBold
            )
            Text(
                text = opened.title,
                color = Color.White,
                fontSize = 21.sp,
                fontWeight = FontWeight.ExtraBold
            )
            Text(
                text = opened.summary,
                color = DclmColors.TextSecondary,
                fontSize = 14.sp,
                lineHeight = 20.sp
            )

            if (opened.focalScripture.isNotBlank() || opened.focalText.isNotBlank()) {
                Surface(
                    color = Color(0xFF102033),
                    border = BorderStroke(1.dp, DclmColors.AmberAccent.copy(alpha = 0.35f)),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Text(
                            text = "FOCAL SCRIPTURE: ${opened.focalScripture}",
                            color = DclmColors.AmberAccent,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.ExtraBold
                        )
                        if (opened.focalText.isNotBlank()) {
                            Spacer(modifier = Modifier.height(6.dp))
                            Text(
                                text = opened.focalText,
                                color = Color.White,
                                fontSize = 14.sp,
                                fontStyle = FontStyle.Italic,
                                lineHeight = 21.sp
                            )
                        }
                    }
                }
            }

            if (opened.introduction.isNotBlank()) {
                DoctrineSectionCard("Introduction", listOf(opened.introduction))
            }
            if (opened.point1Title.isNotBlank() && opened.point1Paragraphs.isNotEmpty()) {
                DoctrineSectionCard(opened.point1Title, opened.point1Paragraphs)
            }
            if (opened.point2Title.isNotBlank() && opened.point2Paragraphs.isNotEmpty()) {
                DoctrineSectionCard(opened.point2Title, opened.point2Paragraphs)
            }
            if (opened.point3Title.isNotBlank() && opened.point3Paragraphs.isNotEmpty()) {
                DoctrineSectionCard(opened.point3Title, opened.point3Paragraphs)
            }
            if (opened.applicationParagraphs.isNotEmpty()) {
                DoctrineSectionCard("Personal Application", opened.applicationParagraphs)
            }

            if (opened.refs.isNotEmpty()) {
                Text(
                    text = "SCRIPTURE REFERENCES (TAP TO OPEN BIBLE)",
                    color = DclmColors.CyanAccent,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.ExtraBold
                )
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    opened.refs.forEach { ref ->
                        Surface(
                            color = DclmColors.CyanAccent.copy(alpha = 0.14f),
                            border = BorderStroke(1.dp, DclmColors.CyanAccent.copy(alpha = 0.45f)),
                            shape = RoundedCornerShape(20.dp),
                            modifier = Modifier
                                .clip(RoundedCornerShape(20.dp))
                                .clickable { onOpenBibleRef(ref) }
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(Icons.Rounded.Book, contentDescription = null, tint = DclmColors.CyanAccent, modifier = Modifier.size(14.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text(ref.label, color = DclmColors.CyanAccent, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }
        }
    } else {
        val filtered = remember(doctrines, search) {
            val q = search.trim()
            if (q.isEmpty()) doctrines
            else doctrines.filter {
                it.title.contains(q, ignoreCase = true) ||
                    it.summary.contains(q, ignoreCase = true) ||
                    it.id.toString() == q
            }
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
            // Website .doctrine-top-bar
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 12.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Bible Doctrine",
                    color = Color.White,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.ExtraBold
                )
                IconButton(onClick = onBackHome, modifier = Modifier.size(34.dp)) {
                    Icon(Icons.Rounded.Home, contentDescription = "Home", tint = DclmColors.TextSecondary)
                }
            }

            OutlinedTextField(
                value = search,
                onValueChange = { search = it },
                placeholder = { Text("Search doctrines by title or keywords...", color = DclmColors.TextMuted) },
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
            Spacer(modifier = Modifier.height(10.dp))

            LazyColumn(
                verticalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = PaddingValues(bottom = 18.dp)
            ) {
                items(filtered, key = { it.id }) { doc ->
                    Surface(
                        color = Color(0x730D1E31),
                        border = BorderStroke(1.dp, Color.White.copy(alpha = 0.03f)),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .clickable { activeDoctrine = doc }
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = "${doc.id}.",
                                color = DclmColors.AmberAccent,
                                fontWeight = FontWeight.ExtraBold,
                                fontSize = 15.sp,
                                modifier = Modifier.width(32.dp)
                            )
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = doc.title,
                                    color = Color(0xFFF1F5F9),
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 15.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Text(
                                    text = doc.summary,
                                    color = DclmColors.TextMuted,
                                    fontSize = 12.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                            Icon(
                                Icons.AutoMirrored.Rounded.KeyboardArrowRight,
                                contentDescription = null,
                                tint = Color(0xFF475569)
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DoctrineSectionCard(title: String, paragraphs: List<String>) {
    Surface(
        color = Color(0x730D1E31),
        border = BorderStroke(1.dp, Color.White.copy(alpha = 0.05f)),
        shape = RoundedCornerShape(12.dp),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(title, color = DclmColors.CyanAccent, fontSize = 15.sp, fontWeight = FontWeight.ExtraBold)
            paragraphs.forEach { p ->
                Text(p, color = Color.White, fontSize = 14.sp, lineHeight = 21.sp)
            }
        }
    }
}
