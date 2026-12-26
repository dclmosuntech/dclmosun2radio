package org.dclmosun2.app.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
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
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.automirrored.rounded.MenuBook
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.dclmosun2.app.data.BibleBookInfo
import org.dclmosun2.app.data.BibleVerse
import org.dclmosun2.app.ui.theme.DclmColors

@Composable
fun BibleScreen(
    books: List<BibleBookInfo>,
    selectedBook: String,
    selectedChapter: Int,
    highlightVerse: Int?,
    chaptersMap: Map<Int, List<BibleVerse>>,
    inChapterView: Boolean,
    fontSizeSp: Int,
    onSelectBook: (String) -> Unit,
    onSelectChapter: (Int) -> Unit,
    onExitChapterView: () -> Unit,
    onAdjustFontSize: (Int) -> Unit,
    onShowToast: (String) -> Unit
) {
    val context = LocalContext.current
    var showChaptersGrid by remember(selectedBook, inChapterView) {
        mutableStateOf(false)
    }

    when {
        inChapterView -> {
            val verses = chaptersMap[selectedChapter].orEmpty()
            val bookInfo = books.firstOrNull { it.name.equals(selectedBook, ignoreCase = true) }
            val totalChapters = bookInfo?.totalChapters ?: chaptersMap.keys.maxOrNull() ?: 1
            val listState = rememberLazyListState()

            LaunchedEffect(selectedBook, selectedChapter, highlightVerse, verses.size) {
                if (highlightVerse != null && verses.isNotEmpty()) {
                    val idx = verses.indexOfFirst { it.verse == highlightVerse }
                    if (idx >= 0) {
                        listState.animateScrollToItem(idx)
                    }
                } else {
                    listState.scrollToItem(0)
                }
            }

            Column(modifier = Modifier.fillMaxSize()) {
                // Reading toolbar
                Surface(color = DclmColors.SurfaceDark) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier
                                .clip(RoundedCornerShape(10.dp))
                                .clickable {
                                    showChaptersGrid = true
                                    onExitChapterView()
                                }
                                .padding(horizontal = 8.dp, vertical = 4.dp)
                        ) {
                            Icon(
                                Icons.AutoMirrored.Rounded.ArrowBack,
                                contentDescription = "Chapters",
                                tint = DclmColors.CyanAccent,
                                modifier = Modifier.size(18.dp)
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(
                                text = "$selectedBook $selectedChapter",
                                color = DclmColors.TextPrimary,
                                fontWeight = FontWeight.ExtraBold,
                                fontSize = 15.sp
                            )
                        }

                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Surface(
                                color = DclmColors.CardDark,
                                shape = RoundedCornerShape(8.dp),
                                modifier = Modifier
                                    .clip(RoundedCornerShape(8.dp))
                                    .clickable { onAdjustFontSize(-1) }
                            ) {
                                Text(
                                    text = "A-",
                                    color = DclmColors.TextPrimary,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp)
                                )
                            }
                            Spacer(modifier = Modifier.width(6.dp))
                            Surface(
                                color = DclmColors.CardDark,
                                shape = RoundedCornerShape(8.dp),
                                modifier = Modifier
                                    .clip(RoundedCornerShape(8.dp))
                                    .clickable { onAdjustFontSize(+1) }
                            ) {
                                Text(
                                    text = "A+",
                                    color = DclmColors.TextPrimary,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp)
                                )
                            }
                            Spacer(modifier = Modifier.width(6.dp))
                            IconButton(
                                onClick = { if (selectedChapter > 1) onSelectChapter(selectedChapter - 1) },
                                enabled = selectedChapter > 1,
                                modifier = Modifier.size(32.dp)
                            ) {
                                Icon(
                                    Icons.AutoMirrored.Rounded.ArrowBack,
                                    contentDescription = "Prev Chapter",
                                    tint = if (selectedChapter > 1) DclmColors.CyanAccent else DclmColors.TextMuted,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                            IconButton(
                                onClick = { if (selectedChapter < totalChapters) onSelectChapter(selectedChapter + 1) },
                                enabled = selectedChapter < totalChapters,
                                modifier = Modifier.size(32.dp)
                            ) {
                                Icon(
                                    Icons.AutoMirrored.Rounded.ArrowForward,
                                    contentDescription = "Next Chapter",
                                    tint = if (selectedChapter < totalChapters) DclmColors.CyanAccent else DclmColors.TextMuted,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                        }
                    }
                }

                LazyColumn(
                    state = listState,
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxSize()
                ) {
                    items(verses, key = { it.verse }) { v ->
                        val isHighlighted = highlightVerse == v.verse
                        Surface(
                            color = if (isHighlighted) DclmColors.CyanAccent.copy(alpha = 0.16f) else DclmColors.CardDark.copy(alpha = 0.65f),
                            border = BorderStroke(
                                1.dp,
                                if (isHighlighted) DclmColors.CyanAccent.copy(alpha = 0.55f) else DclmColors.CardBorder
                            ),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(modifier = Modifier.padding(12.dp)) {
                                Text(
                                    text = buildAnnotatedString {
                                        withStyle(
                                            SpanStyle(
                                                color = DclmColors.CyanAccent,
                                                fontWeight = FontWeight.ExtraBold,
                                                fontSize = (fontSizeSp - 2).sp
                                            )
                                        ) {
                                            append("${v.verse}  ")
                                        }
                                        withStyle(
                                            SpanStyle(
                                                color = DclmColors.TextPrimary,
                                                fontSize = fontSizeSp.sp
                                            )
                                        ) {
                                            append(v.text)
                                        }
                                    },
                                    lineHeight = (fontSizeSp + 7).sp
                                )
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(top = 6.dp),
                                    horizontalArrangement = Arrangement.End
                                ) {
                                    IconButton(
                                        onClick = {
                                            val clip = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                            val quote = "\"${v.text}\" — $selectedBook $selectedChapter:${v.verse} (KJV)"
                                            clip.setPrimaryClip(ClipData.newPlainText("Bible Verse", quote))
                                            onShowToast("Verse copied")
                                        },
                                        modifier = Modifier.size(28.dp)
                                    ) {
                                        Icon(
                                            Icons.Rounded.ContentCopy,
                                            contentDescription = "Copy",
                                            tint = DclmColors.TextMuted,
                                            modifier = Modifier.size(15.dp)
                                        )
                                    }
                                    IconButton(
                                        onClick = {
                                            val quote = "\"${v.text}\" — $selectedBook $selectedChapter:${v.verse} (KJV)"
                                            val intent = Intent(Intent.ACTION_SEND).apply {
                                                type = "text/plain"
                                                putExtra(Intent.EXTRA_TEXT, quote)
                                            }
                                            context.startActivity(Intent.createChooser(intent, "Share Scripture"))
                                        },
                                        modifier = Modifier.size(28.dp)
                                    ) {
                                        Icon(
                                            Icons.Rounded.Share,
                                            contentDescription = "Share",
                                            tint = DclmColors.TextMuted,
                                            modifier = Modifier.size(15.dp)
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        showChaptersGrid -> {
            val bookInfo = books.firstOrNull { it.name.equals(selectedBook, ignoreCase = true) }
            val totalChapters = bookInfo?.totalChapters ?: chaptersMap.keys.maxOrNull() ?: 1
            val chapterNums = (1..totalChapters).toList()

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(14.dp)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .clickable { showChaptersGrid = false }
                        .padding(vertical = 6.dp, horizontal = 4.dp)
                ) {
                    Icon(
                        Icons.AutoMirrored.Rounded.ArrowBack,
                        contentDescription = "Books",
                        tint = DclmColors.CyanAccent
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = "$selectedBook — Select Chapter",
                        color = DclmColors.TextPrimary,
                        fontSize = 17.sp,
                        fontWeight = FontWeight.ExtraBold
                    )
                }

                Spacer(modifier = Modifier.height(12.dp))

                LazyVerticalGrid(
                    columns = GridCells.Adaptive(minSize = 62.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    items(chapterNums) { ch ->
                        Surface(
                            color = DclmColors.CardDark,
                            border = BorderStroke(1.dp, DclmColors.CyanAccent.copy(alpha = 0.25f)),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier
                                .aspectRatio(1f)
                                .clip(RoundedCornerShape(12.dp))
                                .clickable { onSelectChapter(ch) }
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Text(
                                    text = "$ch",
                                    color = DclmColors.TextPrimary,
                                    fontSize = 16.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    }
                }
            }
        }

        else -> {
            var search by remember { mutableStateOf("") }
            var testamentFilter by remember { mutableStateOf("All") }

            val filtered = remember(books, search, testamentFilter) {
                books.filter { b ->
                    val matchesFilter = when (testamentFilter) {
                        "OT" -> b.testament.equals("OT", ignoreCase = true) || b.testament.contains("Old", ignoreCase = true)
                        "NT" -> b.testament.equals("NT", ignoreCase = true) || b.testament.contains("New", ignoreCase = true)
                        else -> true
                    }
                    val matchesQuery = search.isBlank() || b.name.contains(search.trim(), ignoreCase = true)
                    matchesFilter && matchesQuery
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
                    placeholder = { Text("Search 66 KJV Bible books...", color = DclmColors.TextMuted) },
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

                Spacer(modifier = Modifier.height(8.dp))

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("All" to "All (${books.size})", "OT" to "Old Testament", "NT" to "New Testament").forEach { (key, label) ->
                        val selected = testamentFilter == key
                        FilterChip(
                            selected = selected,
                            onClick = { testamentFilter = key },
                            label = { Text(label, fontSize = 12.sp) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = DclmColors.CyanAccent.copy(alpha = 0.22f),
                                selectedLabelColor = DclmColors.CyanAccent,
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
                    items(filtered, key = { it.name }) { book ->
                        Surface(
                            color = DclmColors.CardDark,
                            border = BorderStroke(1.dp, DclmColors.CardBorder),
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .clickable {
                                    onSelectBook(book.name)
                                    showChaptersGrid = true
                                }
                        ) {
                            Row(
                                modifier = Modifier.padding(14.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(
                                        Icons.AutoMirrored.Rounded.MenuBook,
                                        contentDescription = null,
                                        tint = DclmColors.CyanAccent,
                                        modifier = Modifier.size(20.dp)
                                    )
                                    Spacer(modifier = Modifier.width(12.dp))
                                    Column {
                                        Text(
                                            text = book.name,
                                            color = DclmColors.TextPrimary,
                                            fontSize = 15.sp,
                                            fontWeight = FontWeight.Bold
                                        )
                                        Text(
                                            text = book.category,
                                            color = DclmColors.TextSecondary,
                                            fontSize = 12.sp
                                        )
                                    }
                                }
                                Surface(
                                    color = DclmColors.SurfaceDark,
                                    shape = RoundedCornerShape(10.dp)
                                ) {
                                    Text(
                                        text = "${book.totalChapters} ch",
                                        color = DclmColors.CyanAccent,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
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
