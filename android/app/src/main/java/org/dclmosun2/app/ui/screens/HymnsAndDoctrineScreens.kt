package org.dclmosun2.app.ui.screens

import android.content.Intent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Book
import androidx.compose.material.icons.rounded.MusicNote
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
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
    onTogglePlayPause: () -> Unit
) {
    val context = LocalContext.current
    var search by remember { mutableStateOf("") }
    var selectedCategory by remember { mutableStateOf("All") }
    var activeHymn by remember { mutableStateOf<HymnItem?>(null) }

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
                .verticalScroll(rememberScrollState())
                .padding(16.dp)
        ) {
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
                        .padding(horizontal = 6.dp, vertical = 4.dp)
                ) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = DclmColors.PinkAccent)
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("All Hymns", color = DclmColors.PinkAccent, fontWeight = FontWeight.Bold)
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
                }) {
                    Icon(Icons.Rounded.Share, contentDescription = "Share Hymn", tint = DclmColors.TextSecondary)
                }
            }

            Spacer(modifier = Modifier.height(8.dp))

            Surface(
                color = DclmColors.CardHymnsBg,
                border = BorderStroke(1.dp, DclmColors.PinkAccent.copy(alpha = 0.35f)),
                shape = RoundedCornerShape(18.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text(
                        text = "GHS ${opened.number} • ${opened.category.ifBlank { "Gospel Hymn" }}",
                        color = DclmColors.PinkAccent,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.ExtraBold
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = opened.title,
                        color = DclmColors.TextPrimary,
                        fontSize = 20.sp,
                        fontWeight = FontWeight.ExtraBold
                    )
                    Spacer(modifier = Modifier.height(14.dp))
                    Button(
                        onClick = {
                            if (isThisHymnLoaded) onTogglePlayPause() else onPlayHymn(opened)
                        },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = DclmColors.PinkAccent,
                            contentColor = Color.White
                        ),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Icon(
                            imageVector = if (isThisHymnPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                            contentDescription = null
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = if (isThisHymnPlaying) "Pause Organ Audio" else "Play Official Organ MP3",
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            if (opened.chorus.isNotBlank()) {
                Surface(
                    color = DclmColors.CardDark,
                    border = BorderStroke(1.dp, DclmColors.PinkAccent.copy(alpha = 0.25f)),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 12.dp)
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Text(
                            text = "CHORUS",
                            color = DclmColors.PinkAccent,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.ExtraBold
                        )
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            text = opened.chorus,
                            color = DclmColors.TextPrimary,
                            fontSize = 15.sp,
                            fontStyle = FontStyle.Italic,
                            lineHeight = 22.sp
                        )
                    }
                }
            }

            opened.verses.forEachIndexed { idx, verseText ->
                Surface(
                    color = DclmColors.CardDark.copy(alpha = 0.7f),
                    border = BorderStroke(1.dp, DclmColors.CardBorder),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 10.dp)
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Text(
                            text = "VERSE ${idx + 1}",
                            color = DclmColors.CyanAccent,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.ExtraBold
                        )
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            text = verseText,
                            color = DclmColors.TextPrimary,
                            fontSize = 15.sp,
                            lineHeight = 22.sp
                        )
                    }
                }
            }
        }
    } else {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 14.dp, vertical = 10.dp)
        ) {
            OutlinedTextField(
                value = search,
                onValueChange = { search = it },
                placeholder = { Text("Search 260 Gospel Hymns by number, title or lyrics...", color = DclmColors.TextMuted) },
                leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null, tint = DclmColors.PinkAccent) },
                singleLine = true,
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = DclmColors.PinkAccent,
                    unfocusedBorderColor = DclmColors.CardBorder,
                    focusedTextColor = DclmColors.TextPrimary,
                    unfocusedTextColor = DclmColors.TextPrimary
                ),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth()
            )

            Spacer(modifier = Modifier.height(8.dp))

            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                items(categories) { cat ->
                    val selected = selectedCategory == cat
                    FilterChip(
                        selected = selected,
                        onClick = { selectedCategory = cat },
                        label = { Text(cat, fontSize = 12.sp) },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = DclmColors.PinkAccent.copy(alpha = 0.22f),
                            selectedLabelColor = DclmColors.PinkAccent,
                            containerColor = DclmColors.CardDark,
                            labelColor = DclmColors.TextSecondary
                        )
                    )
                }
            }

            Spacer(modifier = Modifier.height(8.dp))

            LazyColumn(
                verticalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = PaddingValues(bottom = 16.dp)
            ) {
                items(filtered, key = { it.number }) { hymn ->
                    Surface(
                        color = DclmColors.CardDark,
                        border = BorderStroke(1.dp, DclmColors.CardBorder),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .clickable { activeHymn = hymn }
                    ) {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Surface(
                                color = DclmColors.PinkAccent.copy(alpha = 0.16f),
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier.size(44.dp)
                            ) {
                                Column(
                                    modifier = Modifier.fillMaxSize(),
                                    verticalArrangement = Arrangement.Center,
                                    horizontalAlignment = Alignment.CenterHorizontally
                                ) {
                                    Text(
                                        text = hymn.number,
                                        color = DclmColors.PinkAccent,
                                        fontWeight = FontWeight.ExtraBold,
                                        fontSize = 14.sp
                                    )
                                }
                            }
                            Spacer(modifier = Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = hymn.title,
                                    color = DclmColors.TextPrimary,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 14.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Text(
                                    text = "${hymn.verses.size} verses • ${hymn.category.ifBlank { "Gospel Hymn" }}",
                                    color = DclmColors.TextSecondary,
                                    fontSize = 12.sp
                                )
                            }
                            IconButton(onClick = { onPlayHymn(hymn) }) {
                                Icon(
                                    Icons.Rounded.MusicNote,
                                    contentDescription = "Play Hymn",
                                    tint = DclmColors.PinkAccent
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
    onOpenBibleRef: (DoctrineRef) -> Unit
) {
    var search by remember { mutableStateOf("") }
    var activeDoctrine by remember { mutableStateOf<DoctrineItem?>(null) }

    val opened = activeDoctrine
    if (opened != null) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .clip(RoundedCornerShape(10.dp))
                    .clickable { activeDoctrine = null }
                    .padding(horizontal = 6.dp, vertical = 4.dp)
            ) {
                Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = DclmColors.PurpleAccent)
                Spacer(modifier = Modifier.width(6.dp))
                Text("All 22 Bible Doctrines", color = DclmColors.PurpleAccent, fontWeight = FontWeight.Bold)
            }

            Text(
                text = "DOCTRINE ${opened.id}",
                color = DclmColors.PurpleAccent,
                fontSize = 12.sp,
                fontWeight = FontWeight.ExtraBold
            )
            Text(
                text = opened.title,
                color = DclmColors.TextPrimary,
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
                    color = DclmColors.CardDoctrineBg,
                    border = BorderStroke(1.dp, DclmColors.PurpleAccent.copy(alpha = 0.4f)),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Text(
                            text = "FOCAL SCRIPTURE: ${opened.focalScripture}",
                            color = DclmColors.PurpleAccent,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.ExtraBold
                        )
                        if (opened.focalText.isNotBlank()) {
                            Spacer(modifier = Modifier.height(6.dp))
                            Text(
                                text = opened.focalText,
                                color = DclmColors.TextPrimary,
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
                                Icon(
                                    Icons.Rounded.Book,
                                    contentDescription = null,
                                    tint = DclmColors.CyanAccent,
                                    modifier = Modifier.size(14.dp)
                                )
                                Spacer(modifier = Modifier.width(6.dp))
                                Text(
                                    text = ref.label,
                                    color = DclmColors.CyanAccent,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Bold
                                )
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
                .padding(horizontal = 14.dp, vertical = 10.dp)
        ) {
            OutlinedTextField(
                value = search,
                onValueChange = { search = it },
                placeholder = { Text("Search 22 Bible Doctrines...", color = DclmColors.TextMuted) },
                leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null, tint = DclmColors.PurpleAccent) },
                singleLine = true,
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = DclmColors.PurpleAccent,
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
                contentPadding = PaddingValues(bottom = 16.dp)
            ) {
                items(filtered, key = { it.id }) { doc ->
                    Surface(
                        color = DclmColors.CardDark,
                        border = BorderStroke(1.dp, DclmColors.CardBorder),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .clickable { activeDoctrine = doc }
                    ) {
                        Row(
                            modifier = Modifier.padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Surface(
                                color = DclmColors.PurpleAccent.copy(alpha = 0.18f),
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier.size(40.dp)
                            ) {
                                Column(
                                    modifier = Modifier.fillMaxSize(),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.Center
                                ) {
                                    Text(
                                        text = "${doc.id}",
                                        color = DclmColors.PurpleAccent,
                                        fontWeight = FontWeight.ExtraBold,
                                        fontSize = 15.sp
                                    )
                                }
                            }
                            Spacer(modifier = Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = doc.title,
                                    color = DclmColors.TextPrimary,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 15.sp
                                )
                                Text(
                                    text = doc.summary,
                                    color = DclmColors.TextSecondary,
                                    fontSize = 12.sp,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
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
        color = DclmColors.CardDark,
        border = BorderStroke(1.dp, DclmColors.CardBorder),
        shape = RoundedCornerShape(14.dp),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                text = title,
                color = DclmColors.CyanAccent,
                fontSize = 15.sp,
                fontWeight = FontWeight.ExtraBold
            )
            paragraphs.forEach { p ->
                Text(
                    text = p,
                    color = DclmColors.TextPrimary,
                    fontSize = 14.sp,
                    lineHeight = 21.sp
                )
            }
        }
    }
}
