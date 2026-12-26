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
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.rounded.MenuBook
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.ui.graphics.Brush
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
    var activeTab by remember(inChapterView) { mutableStateOf(if (inChapterView) "reading" else "books") }
    var searchOpen by remember { mutableStateOf(false) }
    var search by remember { mutableStateOf("") }
    var testamentFilter by remember { mutableStateOf("all") }

    LaunchedEffect(inChapterView) {
        if (inChapterView) activeTab = "reading"
        else if (activeTab == "reading") activeTab = "chapters"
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
        if (activeTab != "reading") {
            // Website .bible-top-bar
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 8.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "The Holy Bible",
                    color = Color.White,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.ExtraBold
                )
                IconButton(
                    onClick = { searchOpen = !searchOpen },
                    modifier = Modifier.size(34.dp)
                ) {
                    Icon(
                        Icons.Rounded.Search,
                        contentDescription = "Search Books",
                        tint = if (searchOpen) DclmColors.BibleAccent else DclmColors.TextSecondary
                    )
                }
            }

            // Website 3-step .bible-tab-row (Terracotta #e05c2a underline)
            Row(
                modifier = Modifier.fillMaxWidth()
            ) {
                listOf("books" to "Books", "chapters" to "Chapters", "verses" to "Verses").forEach { (key, label) ->
                    val isSelected = activeTab == key
                    val enabled = key == "books" || selectedBook.isNotBlank()
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .clickable(enabled = enabled) {
                                activeTab = key
                            },
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Text(
                            text = label,
                            color = if (isSelected) DclmColors.BibleAccent else DclmColors.TextMuted,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(vertical = 11.dp)
                        )
                        Box(
                            modifier = Modifier
                                .fillMaxWidth(0.6f)
                                .height(3.dp)
                                .background(
                                    if (isSelected) DclmColors.BibleAccent else Color.Transparent,
                                    RoundedCornerShape(topStart = 2.dp, topEnd = 2.dp)
                                )
                        )
                    }
                }
            }
            HorizontalDivider(color = Color.White.copy(alpha = 0.06f), thickness = 1.dp)

            if (searchOpen && activeTab == "books") {
                Spacer(modifier = Modifier.height(8.dp))
                OutlinedTextField(
                    value = search,
                    onValueChange = { search = it },
                    placeholder = { Text("Search books...", color = DclmColors.TextMuted) },
                    leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null, tint = DclmColors.TextMuted) },
                    singleLine = true,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = DclmColors.BibleAccent,
                        unfocusedBorderColor = Color.White.copy(alpha = 0.12f),
                        focusedTextColor = Color.White,
                        unfocusedTextColor = Color.White
                    ),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth()
                )
            }

            Spacer(modifier = Modifier.height(10.dp))
        }

        when (activeTab) {
            "reading" -> {
                val verses = chaptersMap[selectedChapter].orEmpty()
                val bookInfo = books.firstOrNull { it.name.equals(selectedBook, ignoreCase = true) }
                val totalChapters = bookInfo?.totalChapters ?: chaptersMap.keys.maxOrNull() ?: 1
                val listState = rememberLazyListState()

                LaunchedEffect(selectedBook, selectedChapter, highlightVerse, verses.size) {
                    if (highlightVerse != null && verses.isNotEmpty()) {
                        val idx = verses.indexOfFirst { it.verse == highlightVerse }
                        if (idx >= 0) listState.animateScrollToItem(idx)
                    } else {
                        listState.scrollToItem(0)
                    }
                }

                // Website .bible-reading-header
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(8.dp))
                            .clickable {
                                activeTab = "verses"
                                onExitChapterView()
                            }
                            .padding(vertical = 4.dp)
                    ) {
                        Icon(
                            Icons.AutoMirrored.Rounded.ArrowBack,
                            contentDescription = "Back",
                            tint = Color.White,
                            modifier = Modifier.size(20.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = "$selectedBook $selectedChapter (KJV)",
                            color = Color.White,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        IconButton(
                            onClick = { if (selectedChapter > 1) onSelectChapter(selectedChapter - 1) },
                            enabled = selectedChapter > 1,
                            modifier = Modifier.size(30.dp)
                        ) {
                            Icon(
                                Icons.AutoMirrored.Rounded.KeyboardArrowLeft,
                                contentDescription = "Previous",
                                tint = if (selectedChapter > 1) DclmColors.BibleAccent else DclmColors.TextMuted
                            )
                        }
                        IconButton(
                            onClick = { if (selectedChapter < totalChapters) onSelectChapter(selectedChapter + 1) },
                            enabled = selectedChapter < totalChapters,
                            modifier = Modifier.size(30.dp)
                        ) {
                            Icon(
                                Icons.AutoMirrored.Rounded.KeyboardArrowRight,
                                contentDescription = "Next",
                                tint = if (selectedChapter < totalChapters) DclmColors.BibleAccent else DclmColors.TextMuted
                            )
                        }
                        Surface(
                            color = DclmColors.CardDark,
                            shape = RoundedCornerShape(6.dp),
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .clickable { onAdjustFontSize(-1) }
                        ) {
                            Text(
                                text = "A-",
                                color = Color.White,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp)
                            )
                        }
                        Surface(
                            color = DclmColors.CardDark,
                            shape = RoundedCornerShape(6.dp),
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .clickable { onAdjustFontSize(+1) }
                        ) {
                            Text(
                                text = "A+",
                                color = Color.White,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp)
                            )
                        }
                    }
                }

                HorizontalDivider(color = Color.White.copy(alpha = 0.06f))
                Spacer(modifier = Modifier.height(8.dp))

                LazyColumn(
                    state = listState,
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    contentPadding = PaddingValues(bottom = 18.dp),
                    modifier = Modifier.fillMaxSize()
                ) {
                    items(verses, key = { it.verse }) { v ->
                        val isHighlighted = highlightVerse == v.verse
                        Surface(
                            color = if (isHighlighted) DclmColors.BibleAccent.copy(alpha = 0.16f) else DclmColors.CardDark.copy(alpha = 0.45f),
                            border = BorderStroke(
                                1.dp,
                                if (isHighlighted) DclmColors.BibleAccent.copy(alpha = 0.6f) else Color.White.copy(alpha = 0.04f)
                            ),
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(modifier = Modifier.padding(12.dp)) {
                                Text(
                                    text = buildAnnotatedString {
                                        withStyle(
                                            SpanStyle(
                                                color = DclmColors.BibleAccent,
                                                fontWeight = FontWeight.ExtraBold,
                                                fontSize = (fontSizeSp - 2).sp
                                            )
                                        ) {
                                            append("${v.verse}  ")
                                        }
                                        withStyle(
                                            SpanStyle(
                                                color = Color(0xFFF1F5F9),
                                                fontSize = fontSizeSp.sp
                                            )
                                        ) {
                                            append(v.text)
                                        }
                                    },
                                    lineHeight = (fontSizeSp + 8).sp
                                )
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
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
                                        Icon(Icons.Rounded.ContentCopy, contentDescription = "Copy", tint = DclmColors.TextMuted, modifier = Modifier.size(14.dp))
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
                                        Icon(Icons.Rounded.Share, contentDescription = "Share", tint = DclmColors.TextMuted, modifier = Modifier.size(14.dp))
                                    }
                                }
                            }
                        }
                    }
                }
            }

            "chapters" -> {
                val bookInfo = books.firstOrNull { it.name.equals(selectedBook, ignoreCase = true) }
                val totalChapters = bookInfo?.totalChapters ?: chaptersMap.keys.maxOrNull() ?: 1
                val nums = (1..totalChapters).toList()

                Text(
                    text = "$selectedBook • Select Chapter",
                    color = DclmColors.TextSecondary,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.padding(bottom = 10.dp)
                )

                LazyVerticalGrid(
                    columns = GridCells.Adaptive(minSize = 58.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    contentPadding = PaddingValues(bottom = 18.dp)
                ) {
                    items(nums) { ch ->
                        val active = ch == selectedChapter
                        Surface(
                            color = if (active) DclmColors.BibleAccent.copy(alpha = 0.22f) else DclmColors.CardDark,
                            border = BorderStroke(
                                1.dp,
                                if (active) DclmColors.BibleAccent else Color.White.copy(alpha = 0.06f)
                            ),
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier
                                .aspectRatio(1f)
                                .clip(RoundedCornerShape(10.dp))
                                .clickable {
                                    onSelectChapter(ch)
                                }
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Text(
                                    text = "$ch",
                                    color = if (active) DclmColors.BibleAccent else Color.White,
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    }
                }
            }

            "verses" -> {
                val versesCount = chaptersMap[selectedChapter]?.size ?: 1
                val nums = (1..versesCount).toList()
                Text(
                    text = "$selectedBook $selectedChapter • Tap verse to read",
                    color = DclmColors.TextSecondary,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.padding(bottom = 10.dp)
                )
                LazyVerticalGrid(
                    columns = GridCells.Adaptive(minSize = 58.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    contentPadding = PaddingValues(bottom = 18.dp)
                ) {
                    items(nums) { vNum ->
                        Surface(
                            color = DclmColors.CardDark,
                            border = BorderStroke(1.dp, Color.White.copy(alpha = 0.06f)),
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier
                                .aspectRatio(1f)
                                .clip(RoundedCornerShape(10.dp))
                                .clickable {
                                    onSelectChapter(selectedChapter)
                                }
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Text(
                                    text = "$vNum",
                                    color = Color.White,
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    }
                }
            }

            else -> {
                // Website .bible-testament-selector
                val filtered = remember(books, search, testamentFilter) {
                    books.filter { b ->
                        val matchesFilter = when (testamentFilter) {
                            "ot" -> b.testament.equals("OT", true) || b.testament.contains("Old", true)
                            "nt" -> b.testament.equals("NT", true) || b.testament.contains("New", true)
                            else -> true
                        }
                        val matchesQ = search.isBlank() || b.name.contains(search.trim(), true)
                        matchesFilter && matchesQ
                    }
                }

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 10.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    listOf("all" to "All", "ot" to "Old Testament", "nt" to "New Testament").forEach { (key, label) ->
                        val active = testamentFilter == key
                        Surface(
                            color = if (active) DclmColors.BibleAccent else DclmColors.CardDark,
                            shape = RoundedCornerShape(20.dp),
                            border = BorderStroke(1.dp, if (active) DclmColors.BibleAccent else Color.White.copy(alpha = 0.06f)),
                            modifier = Modifier
                                .clip(RoundedCornerShape(20.dp))
                                .clickable { testamentFilter = key }
                        ) {
                            Text(
                                text = label,
                                color = if (active) Color.White else DclmColors.TextSecondary,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 7.dp)
                            )
                        }
                    }
                }

                LazyColumn(
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    contentPadding = PaddingValues(bottom = 16.dp)
                ) {
                    items(filtered, key = { it.name }) { book ->
                        Surface(
                            color = DclmColors.CardDark.copy(alpha = 0.65f),
                            border = BorderStroke(1.dp, Color.White.copy(alpha = 0.05f)),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .clickable {
                                    onSelectBook(book.name)
                                    activeTab = "chapters"
                                }
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(
                                        Icons.AutoMirrored.Rounded.MenuBook,
                                        contentDescription = null,
                                        tint = DclmColors.BibleAccent,
                                        modifier = Modifier.size(18.dp)
                                    )
                                    Spacer(modifier = Modifier.width(12.dp))
                                    Column {
                                        Text(
                                            text = book.name,
                                            color = Color.White,
                                            fontSize = 15.sp,
                                            fontWeight = FontWeight.Bold
                                        )
                                        Text(
                                            text = book.category,
                                            color = DclmColors.TextMuted,
                                            fontSize = 12.sp
                                        )
                                    }
                                }
                                Text(
                                    text = "${book.totalChapters} ch",
                                    color = DclmColors.BibleAccent,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
