package org.dclmosun2.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.MenuBook
import androidx.compose.material.icons.rounded.AccountBalanceWallet
import androidx.compose.material.icons.rounded.Headphones
import androidx.compose.material.icons.rounded.MusicNote
import androidx.compose.material.icons.rounded.Radio
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import kotlinx.coroutines.delay
import org.dclmosun2.app.data.BannerItem
import org.dclmosun2.app.data.LiveAudioSettings
import org.dclmosun2.app.ui.AppScreen
import org.dclmosun2.app.ui.theme.DclmColors

@Composable
fun HomeScreen(
    banners: List<BannerItem>,
    liveAudio: LiveAudioSettings,
    onNavigate: (AppScreen) -> Unit
) {
    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 14.dp, vertical = 10.dp)
    ) {
        val compactHeight = maxHeight < 460.dp

        if (compactHeight) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                HeroBannerCarousel(
                    banners = banners,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(175.dp)
                )
                QuickGridRow(
                    cardModifier = Modifier.height(100.dp),
                    liveAudio = liveAudio,
                    onNavigate = onNavigate
                )
            }
        } else {
            Column(
                modifier = Modifier.fillMaxSize(),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                HeroBannerCarousel(
                    banners = banners,
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(0.32f)
                )
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(0.68f),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .weight(1f),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        HomeGridCard(
                            title = "RADIO",
                            icon = Icons.Rounded.Radio,
                            bg = DclmColors.CardRadioBg,
                            accent = DclmColors.CyanAccent,
                            badgeText = if (liveAudio.isLive && (liveAudio.audioUrl.isNotBlank() || liveAudio.wsUrl.isNotBlank())) "LIVE" else null,
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxSize(),
                            onClick = { onNavigate(AppScreen.RADIO) }
                        )
                        HomeGridCard(
                            title = "WATCH LIVE",
                            icon = Icons.Rounded.Videocam,
                            bg = DclmColors.CardLiveBg,
                            accent = DclmColors.CoralAccent,
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxSize(),
                            onClick = { onNavigate(AppScreen.WATCH_LIVE) }
                        )
                    }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .weight(1f),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        HomeGridCard(
                            title = "LIBRARY",
                            icon = Icons.Rounded.Headphones,
                            bg = DclmColors.CardLibraryBg,
                            accent = DclmColors.TealAccent,
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxSize(),
                            onClick = { onNavigate(AppScreen.LIBRARY) }
                        )
                        HomeGridCard(
                            title = "DOCTRINE",
                            icon = Icons.AutoMirrored.Rounded.MenuBook,
                            bg = DclmColors.CardDoctrineBg,
                            accent = DclmColors.PurpleAccent,
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxSize(),
                            onClick = { onNavigate(AppScreen.DOCTRINE) }
                        )
                    }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .weight(1f),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        HomeGridCard(
                            title = "GIVING / TITHE",
                            icon = Icons.Rounded.AccountBalanceWallet,
                            bg = DclmColors.CardGivingBg,
                            accent = DclmColors.AmberAccent,
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxSize(),
                            onClick = { onNavigate(AppScreen.GIVING) }
                        )
                        HomeGridCard(
                            title = "HYMNS / SONGS",
                            icon = Icons.Rounded.MusicNote,
                            bg = DclmColors.CardHymnsBg,
                            accent = DclmColors.PinkAccent,
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxSize(),
                            onClick = { onNavigate(AppScreen.HYMNS) }
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun QuickGridRow(
    cardModifier: Modifier,
    liveAudio: LiveAudioSettings,
    onNavigate: (AppScreen) -> Unit
) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
            HomeGridCard(
                title = "RADIO",
                icon = Icons.Rounded.Radio,
                bg = DclmColors.CardRadioBg,
                accent = DclmColors.CyanAccent,
                badgeText = if (liveAudio.isLive) "LIVE" else null,
                modifier = cardModifier.weight(1f),
                onClick = { onNavigate(AppScreen.RADIO) }
            )
            HomeGridCard(
                title = "WATCH LIVE",
                icon = Icons.Rounded.Videocam,
                bg = DclmColors.CardLiveBg,
                accent = DclmColors.CoralAccent,
                modifier = cardModifier.weight(1f),
                onClick = { onNavigate(AppScreen.WATCH_LIVE) }
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
            HomeGridCard(
                title = "LIBRARY",
                icon = Icons.Rounded.Headphones,
                bg = DclmColors.CardLibraryBg,
                accent = DclmColors.TealAccent,
                modifier = cardModifier.weight(1f),
                onClick = { onNavigate(AppScreen.LIBRARY) }
            )
            HomeGridCard(
                title = "DOCTRINE",
                icon = Icons.AutoMirrored.Rounded.MenuBook,
                bg = DclmColors.CardDoctrineBg,
                accent = DclmColors.PurpleAccent,
                modifier = cardModifier.weight(1f),
                onClick = { onNavigate(AppScreen.DOCTRINE) }
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
            HomeGridCard(
                title = "GIVING / TITHE",
                icon = Icons.Rounded.AccountBalanceWallet,
                bg = DclmColors.CardGivingBg,
                accent = DclmColors.AmberAccent,
                modifier = cardModifier.weight(1f),
                onClick = { onNavigate(AppScreen.GIVING) }
            )
            HomeGridCard(
                title = "HYMNS / SONGS",
                icon = Icons.Rounded.MusicNote,
                bg = DclmColors.CardHymnsBg,
                accent = DclmColors.PinkAccent,
                modifier = cardModifier.weight(1f),
                onClick = { onNavigate(AppScreen.HYMNS) }
            )
        }
    }
}

@Composable
private fun HeroBannerCarousel(
    banners: List<BannerItem>,
    modifier: Modifier = Modifier
) {
    Surface(
        shape = RoundedCornerShape(18.dp),
        border = BorderStroke(1.dp, Color.White.copy(alpha = 0.14f)),
        color = DclmColors.CardDark,
        modifier = modifier
    ) {
        if (banners.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Brush.linearGradient(
                            listOf(Color(0xFF0A1E3D), Color(0xFF143567))
                        )
                    ),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    AsyncImage(
                        model = "file:///android_asset/dclm_logo.png",
                        contentDescription = "DCLM Osun II",
                        modifier = Modifier
                            .size(64.dp)
                            .clip(CircleShape)
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = "DEEPER LIFE BIBLE CHURCH",
                        color = DclmColors.CyanAccent,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.ExtraBold,
                        letterSpacing = 1.sp
                    )
                    Text(
                        text = "OSUN STATE II DIGITAL SANCTUARY",
                        color = DclmColors.TextPrimary,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Bold
                    )
                }
            }
        } else {
            val pagerState = rememberPagerState(pageCount = { banners.size })
            LaunchedEffect(banners.size) {
                if (banners.size > 1) {
                    while (true) {
                        delay(5000L)
                        val next = (pagerState.currentPage + 1) % banners.size
                        pagerState.animateScrollToPage(next)
                    }
                }
            }

            Box(modifier = Modifier.fillMaxSize()) {
                HorizontalPager(
                    state = pagerState,
                    modifier = Modifier.fillMaxSize()
                ) { page ->
                    AsyncImage(
                        model = banners[page].imageUrl,
                        contentDescription = "Church Banner",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize()
                    )
                }

                if (banners.size > 1) {
                    Row(
                        modifier = Modifier
                            .align(Alignment.BottomStart)
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        repeat(banners.size) { index ->
                            val selected = index == pagerState.currentPage
                            Box(
                                modifier = Modifier
                                    .width(if (selected) 20.dp else 7.dp)
                                    .height(7.dp)
                                    .clip(RoundedCornerShape(4.dp))
                                    .background(
                                        if (selected) DclmColors.CyanAccent
                                        else Color.White.copy(alpha = 0.45f)
                                    )
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun HomeGridCard(
    title: String,
    icon: ImageVector,
    bg: Color,
    accent: Color,
    badgeText: String? = null,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    Surface(
        shape = RoundedCornerShape(18.dp),
        color = bg,
        border = BorderStroke(1.dp, accent.copy(alpha = 0.25f)),
        modifier = modifier
            .clip(RoundedCornerShape(18.dp))
            .clickable(onClick = onClick)
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(
                    Brush.radialGradient(
                        listOf(accent.copy(alpha = 0.14f), Color.Transparent)
                    )
                )
                .padding(12.dp)
        ) {
            if (badgeText != null) {
                Surface(
                    color = DclmColors.CoralAccent,
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.align(Alignment.TopEnd)
                ) {
                    Text(
                        text = badgeText,
                        color = Color.White,
                        fontSize = 9.sp,
                        fontWeight = FontWeight.ExtraBold,
                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                    )
                }
            }

            Column(
                modifier = Modifier.align(Alignment.Center),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center
            ) {
                Box(
                    modifier = Modifier
                        .size(44.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(accent.copy(alpha = 0.16f)),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = icon,
                        contentDescription = title,
                        tint = accent,
                        modifier = Modifier.size(26.dp)
                    )
                }
                Spacer(modifier = Modifier.height(10.dp))
                Text(
                    text = title,
                    color = DclmColors.TextPrimary,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.ExtraBold,
                    letterSpacing = 0.7.sp
                )
            }
        }
    }
}
