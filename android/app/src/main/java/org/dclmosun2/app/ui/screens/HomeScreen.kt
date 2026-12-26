package org.dclmosun2.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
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
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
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
import org.dclmosun2.app.ui.components.DclmSmartImage
import org.dclmosun2.app.ui.theme.DclmColors

private enum class CardArtType {
    RADIO,
    WATCH_LIVE,
    LIBRARY,
    DOCTRINE,
    GIVING,
    HYMNS
}

@Composable
fun HomeScreen(
    banners: List<BannerItem>,
    liveAudio: LiveAudioSettings,
    onNavigate: (AppScreen) -> Unit
) {
    val isLiveNow = liveAudio.isLive && (liveAudio.audioUrl.isNotBlank() || liveAudio.wsUrl.isNotBlank())

    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.radialGradient(
                    colors = listOf(DclmColors.BackgroundRadialTop, DclmColors.BackgroundDeep)
                )
            )
            .padding(horizontal = 16.dp, vertical = 14.dp)
    ) {
        val compactHeight = maxHeight < 470.dp

        if (compactHeight) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                HeroBannerCarousel(
                    banners = banners,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(185.dp)
                )
                FixedGridSection(
                    cardModifier = Modifier.height(120.dp),
                    isLiveNow = isLiveNow,
                    onNavigate = onNavigate
                )
            }
        } else {
            val heroHeight = (maxHeight * 0.285f).coerceIn(188.dp, 250.dp)
            Column(
                modifier = Modifier.fillMaxSize(),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                HeroBannerCarousel(
                    banners = banners,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(heroHeight)
                )
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f),
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .weight(1f),
                        horizontalArrangement = Arrangement.spacedBy(14.dp)
                    ) {
                        WebsiteGridCard(
                            title = "RADIO",
                            icon = Icons.Rounded.Radio,
                            bg = DclmColors.CardRadioBg,
                            borderColor = DclmColors.CyanAccent.copy(alpha = 0.22f),
                            iconColor = DclmColors.CyanAccent,
                            artType = CardArtType.RADIO,
                            badgeText = if (isLiveNow) "LIVE" else null,
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxSize(),
                            onClick = { onNavigate(AppScreen.RADIO) }
                        )
                        WebsiteGridCard(
                            title = "WATCH LIVE",
                            icon = Icons.Rounded.Videocam,
                            bg = DclmColors.CardLiveBg,
                            borderColor = DclmColors.CoralAccent.copy(alpha = 0.22f),
                            iconColor = DclmColors.CoralLight,
                            artType = CardArtType.WATCH_LIVE,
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
                        horizontalArrangement = Arrangement.spacedBy(14.dp)
                    ) {
                        WebsiteGridCard(
                            title = "LIBRARY",
                            icon = Icons.Rounded.Headphones,
                            bg = DclmColors.CardLibraryBg,
                            borderColor = DclmColors.TealBorder.copy(alpha = 0.22f),
                            iconColor = DclmColors.TealAccent,
                            artType = CardArtType.LIBRARY,
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxSize(),
                            onClick = { onNavigate(AppScreen.LIBRARY) }
                        )
                        WebsiteGridCard(
                            title = "DOCTRINE",
                            icon = Icons.AutoMirrored.Rounded.MenuBook,
                            bg = DclmColors.CardDoctrineBg,
                            borderColor = DclmColors.PurpleAccent.copy(alpha = 0.22f),
                            iconColor = DclmColors.PurpleLight,
                            artType = CardArtType.DOCTRINE,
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
                        horizontalArrangement = Arrangement.spacedBy(14.dp)
                    ) {
                        WebsiteGridCard(
                            title = "GIVING / TITHE",
                            icon = Icons.Rounded.AccountBalanceWallet,
                            bg = DclmColors.CardGivingBg,
                            borderColor = DclmColors.AmberAccent.copy(alpha = 0.22f),
                            iconColor = DclmColors.AmberLight,
                            artType = CardArtType.GIVING,
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxSize(),
                            onClick = { onNavigate(AppScreen.GIVING) }
                        )
                        WebsiteGridCard(
                            title = "HYMNS / SONGS",
                            icon = Icons.Rounded.MusicNote,
                            bg = DclmColors.CardHymnsBg,
                            borderColor = DclmColors.PinkAccent.copy(alpha = 0.22f),
                            iconColor = DclmColors.PinkLight,
                            artType = CardArtType.HYMNS,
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
private fun FixedGridSection(
    cardModifier: Modifier,
    isLiveNow: Boolean,
    onNavigate: (AppScreen) -> Unit
) {
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp), modifier = Modifier.fillMaxWidth()) {
            WebsiteGridCard(
                title = "RADIO",
                icon = Icons.Rounded.Radio,
                bg = DclmColors.CardRadioBg,
                borderColor = DclmColors.CyanAccent.copy(alpha = 0.22f),
                iconColor = DclmColors.CyanAccent,
                artType = CardArtType.RADIO,
                badgeText = if (isLiveNow) "LIVE" else null,
                modifier = cardModifier.weight(1f),
                onClick = { onNavigate(AppScreen.RADIO) }
            )
            WebsiteGridCard(
                title = "WATCH LIVE",
                icon = Icons.Rounded.Videocam,
                bg = DclmColors.CardLiveBg,
                borderColor = DclmColors.CoralAccent.copy(alpha = 0.22f),
                iconColor = DclmColors.CoralLight,
                artType = CardArtType.WATCH_LIVE,
                modifier = cardModifier.weight(1f),
                onClick = { onNavigate(AppScreen.WATCH_LIVE) }
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp), modifier = Modifier.fillMaxWidth()) {
            WebsiteGridCard(
                title = "LIBRARY",
                icon = Icons.Rounded.Headphones,
                bg = DclmColors.CardLibraryBg,
                borderColor = DclmColors.TealBorder.copy(alpha = 0.22f),
                iconColor = DclmColors.TealAccent,
                artType = CardArtType.LIBRARY,
                modifier = cardModifier.weight(1f),
                onClick = { onNavigate(AppScreen.LIBRARY) }
            )
            WebsiteGridCard(
                title = "DOCTRINE",
                icon = Icons.AutoMirrored.Rounded.MenuBook,
                bg = DclmColors.CardDoctrineBg,
                borderColor = DclmColors.PurpleAccent.copy(alpha = 0.22f),
                iconColor = DclmColors.PurpleLight,
                artType = CardArtType.DOCTRINE,
                modifier = cardModifier.weight(1f),
                onClick = { onNavigate(AppScreen.DOCTRINE) }
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp), modifier = Modifier.fillMaxWidth()) {
            WebsiteGridCard(
                title = "GIVING / TITHE",
                icon = Icons.Rounded.AccountBalanceWallet,
                bg = DclmColors.CardGivingBg,
                borderColor = DclmColors.AmberAccent.copy(alpha = 0.22f),
                iconColor = DclmColors.AmberLight,
                artType = CardArtType.GIVING,
                modifier = cardModifier.weight(1f),
                onClick = { onNavigate(AppScreen.GIVING) }
            )
            WebsiteGridCard(
                title = "HYMNS / SONGS",
                icon = Icons.Rounded.MusicNote,
                bg = DclmColors.CardHymnsBg,
                borderColor = DclmColors.PinkAccent.copy(alpha = 0.22f),
                iconColor = DclmColors.PinkLight,
                artType = CardArtType.HYMNS,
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
        shape = RoundedCornerShape(20.dp),
        border = BorderStroke(1.dp, Color.White.copy(alpha = 0.08f)),
        color = Color(0xFF0A1628),
        modifier = modifier
    ) {
        Box(modifier = Modifier.fillMaxSize()) {
            if (banners.isEmpty()) {
                Box(
                    modifier = Modifier.fillMaxSize(),
                    contentAlignment = Alignment.Center
                ) {
                    AsyncImage(
                        model = "file:///android_asset/dclm_logo.png",
                        contentDescription = "DCLM OSUN 2",
                        contentScale = ContentScale.Fit,
                        modifier = Modifier.size(110.dp)
                    )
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

                HorizontalPager(
                    state = pagerState,
                    modifier = Modifier.fillMaxSize()
                ) { page ->
                    DclmSmartImage(
                        source = banners[page].imageUrl,
                        contentDescription = "Church Banner",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize()
                    )
                }

                if (banners.size > 1) {
                    Row(
                        modifier = Modifier
                            .align(Alignment.BottomStart)
                            .padding(start = 14.dp, bottom = 10.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        repeat(banners.size) { index ->
                            val selected = index == pagerState.currentPage
                            Box(
                                modifier = Modifier
                                    .width(if (selected) 18.dp else 7.dp)
                                    .height(7.dp)
                                    .clip(RoundedCornerShape(4.dp))
                                    .background(
                                        if (selected) DclmColors.CyanAccent
                                        else Color.White.copy(alpha = 0.38f)
                                    )
                            )
                        }
                    }
                }
            }

            // Website banner-footer watermark in bottom right
            Text(
                text = "DCLM OSUN 2 HQ",
                color = Color.White.copy(alpha = 0.30f),
                fontSize = 10.sp,
                letterSpacing = 1.sp,
                fontWeight = FontWeight.Medium,
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .padding(end = 14.dp, bottom = 10.dp)
            )
        }
    }
}

@Composable
private fun WebsiteGridCard(
    title: String,
    icon: ImageVector,
    bg: Color,
    borderColor: Color,
    iconColor: Color,
    artType: CardArtType,
    badgeText: String? = null,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    Surface(
        shape = RoundedCornerShape(18.dp),
        color = bg,
        border = BorderStroke(1.dp, borderColor),
        modifier = modifier
            .clip(RoundedCornerShape(18.dp))
            .clickable(onClick = onClick)
    ) {
        Box(modifier = Modifier.fillMaxSize()) {
            // 1. Top surface highlight matching .grid-card::before
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(Color.White.copy(alpha = 0.04f), Color.Transparent)
                        )
                    )
            )

            // 2. Full-card vector artwork matching website SVG backgrounds (opacity ~0.26)
            Canvas(modifier = Modifier.fillMaxSize()) {
                when (artType) {
                    CardArtType.RADIO -> drawRadioArtwork(DclmColors.CyanAccent)
                    CardArtType.WATCH_LIVE -> drawWatchLiveArtwork(DclmColors.CoralAccent)
                    CardArtType.LIBRARY -> drawLibraryArtwork(DclmColors.TealAccent)
                    CardArtType.DOCTRINE -> drawDoctrineArtwork(DclmColors.PurpleLight)
                    CardArtType.GIVING -> drawGivingArtwork(DclmColors.AmberLight)
                    CardArtType.HYMNS -> drawHymnsArtwork(DclmColors.PinkLight)
                }
            }

            if (badgeText != null) {
                Surface(
                    color = DclmColors.CoralAccent,
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(10.dp)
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

            // 3. Bare glowing Icon + centered tracked label matching .card-icon + span
            Column(
                modifier = Modifier
                    .align(Alignment.Center)
                    .padding(horizontal = 8.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = title,
                    tint = iconColor,
                    modifier = Modifier.size(31.dp)
                )
                Spacer(modifier = Modifier.height(11.dp))
                Text(
                    text = title,
                    color = Color.White,
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.ExtraBold,
                    letterSpacing = 1.4.sp,
                    maxLines = 1
                )
            }
        }
    }
}

private fun DrawScope.drawRadioArtwork(color: Color) {
    val sx = size.width / 200f
    val sy = size.height / 135f
    fun x(v: Float) = v * sx
    fun y(v: Float) = v * sy

    // Left & Right signal towers
    val towerStroke = Stroke(width = 1.3f * sx, cap = StrokeCap.Round)
    val leftTower = Path().apply {
        moveTo(x(20f), y(135f)); lineTo(x(35f), y(45f)); lineTo(x(50f), y(135f))
        moveTo(x(27f), y(90f)); lineTo(x(43f), y(90f))
        moveTo(x(35f), y(45f)); lineTo(x(35f), y(25f))
    }
    val rightTower = Path().apply {
        moveTo(x(180f), y(135f)); lineTo(x(165f), y(45f)); lineTo(x(150f), y(135f))
        moveTo(x(173f), y(90f)); lineTo(x(157f), y(90f))
        moveTo(x(165f), y(45f)); lineTo(x(165f), y(25f))
    }
    drawPath(leftTower, color.copy(alpha = 0.14f), style = towerStroke)
    drawPath(rightTower, color.copy(alpha = 0.14f), style = towerStroke)
    drawCircle(color.copy(alpha = 0.24f), radius = 4f * sx, center = Offset(x(35f), y(25f)))
    drawCircle(color.copy(alpha = 0.24f), radius = 4f * sx, center = Offset(x(165f), y(25f)))

    // Concentric dashed/solid radar waves
    val center = Offset(x(100f), y(67f))
    val dash = PathEffect.dashPathEffect(floatArrayOf(3f * sx, 3f * sx))
    val dash2 = PathEffect.dashPathEffect(floatArrayOf(4f * sx, 4f * sx))
    drawCircle(color.copy(alpha = 0.14f), radius = 28f * sx, center = center, style = Stroke(1.4f * sx, pathEffect = dash))
    drawCircle(color.copy(alpha = 0.12f), radius = 48f * sx, center = center, style = Stroke(1.4f * sx))
    drawCircle(color.copy(alpha = 0.10f), radius = 70f * sx, center = center, style = Stroke(1.4f * sx, pathEffect = dash2))
    drawCircle(color.copy(alpha = 0.08f), radius = 95f * sx, center = center, style = Stroke(1.1f * sx))

    // Broadcast frequency curves
    val wave1 = Path().apply {
        moveTo(x(0f), y(67f))
        quadraticTo(x(25f), y(35f), x(50f), y(67f))
        quadraticTo(x(75f), y(99f), x(100f), y(67f))
        quadraticTo(x(125f), y(35f), x(150f), y(67f))
        quadraticTo(x(175f), y(99f), x(200f), y(67f))
    }
    val wave2 = Path().apply {
        moveTo(x(0f), y(67f))
        quadraticTo(x(25f), y(95f), x(50f), y(67f))
        quadraticTo(x(75f), y(39f), x(100f), y(67f))
        quadraticTo(x(125f), y(95f), x(150f), y(67f))
        quadraticTo(x(175f), y(39f), x(200f), y(67f))
    }
    drawPath(wave1, color.copy(alpha = 0.18f), style = Stroke(1.8f * sx, cap = StrokeCap.Round))
    drawPath(wave2, color.copy(alpha = 0.11f), style = Stroke(1.2f * sx, cap = StrokeCap.Round))

    // Corner crosshairs
    val corners = Path().apply {
        moveTo(x(8f), y(8f)); lineTo(x(18f), y(8f)); moveTo(x(8f), y(8f)); lineTo(x(8f), y(18f))
        moveTo(x(192f), y(8f)); lineTo(x(182f), y(8f)); moveTo(x(192f), y(8f)); lineTo(x(192f), y(18f))
        moveTo(x(8f), y(127f)); lineTo(x(18f), y(127f)); moveTo(x(8f), y(127f)); lineTo(x(8f), y(117f))
        moveTo(x(192f), y(127f)); lineTo(x(182f), y(127f)); moveTo(x(192f), y(127f)); lineTo(x(192f), y(117f))
    }
    drawPath(corners, color.copy(alpha = 0.16f), style = Stroke(1.5f * sx))
}

private fun DrawScope.drawWatchLiveArtwork(color: Color) {
    val sx = size.width / 200f
    val sy = size.height / 135f
    fun x(v: Float) = v * sx
    fun y(v: Float) = v * sy

    // Sweeping spotlight beams
    val leftBeam = Path().apply {
        moveTo(0f, 0f); lineTo(x(100f), y(67f)); lineTo(0f, y(135f)); close()
    }
    val rightBeam = Path().apply {
        moveTo(x(200f), 0f); lineTo(x(100f), y(67f)); lineTo(x(200f), y(135f)); close()
    }
    drawPath(leftBeam, Brush.horizontalGradient(listOf(Color.Transparent, color.copy(alpha = 0.10f)), startX = 0f, endX = x(100f)))
    drawPath(rightBeam, Brush.horizontalGradient(listOf(color.copy(alpha = 0.10f), Color.Transparent), startX = x(100f), endX = x(200f)))

    // Corner viewfinder brackets
    val brackets = Path().apply {
        moveTo(x(12f), y(24f)); lineTo(x(12f), y(12f)); lineTo(x(24f), y(12f))
        moveTo(x(188f), y(24f)); lineTo(x(188f), y(12f)); lineTo(x(176f), y(12f))
        moveTo(x(12f), y(111f)); lineTo(x(12f), y(123f)); lineTo(x(24f), y(123f))
        moveTo(x(188f), y(111f)); lineTo(x(188f), y(123f)); lineTo(x(176f), y(123f))
    }
    drawPath(brackets, color.copy(alpha = 0.22f), style = Stroke(2f * sx, cap = StrokeCap.Round))

    // Lens reticle
    val center = Offset(x(100f), y(67f))
    drawCircle(color.copy(alpha = 0.16f), radius = 32f * sx, center = center, style = Stroke(1.5f * sx, pathEffect = PathEffect.dashPathEffect(floatArrayOf(6f * sx, 4f * sx))))
    drawCircle(color.copy(alpha = 0.18f), radius = 18f * sx, center = center, style = Stroke(1.5f * sx))
    drawCircle(color.copy(alpha = 0.25f), radius = 6f * sx, center = center)

    // Scanlines
    val scanDash = PathEffect.dashPathEffect(floatArrayOf(8f * sx, 6f * sx))
    drawLine(color.copy(alpha = 0.10f), Offset(0f, y(35f)), Offset(x(200f), y(35f)), strokeWidth = 1f * sy, pathEffect = scanDash)
    drawLine(color.copy(alpha = 0.10f), Offset(0f, y(100f)), Offset(x(200f), y(100f)), strokeWidth = 1f * sy, pathEffect = scanDash)
}

private fun DrawScope.drawLibraryArtwork(color: Color) {
    val sx = size.width / 200f
    val sy = size.height / 135f
    fun x(v: Float) = v * sx
    fun y(v: Float) = v * sy

    // Equalizer bars matching index.html (18 bars)
    val bars = listOf(
        12f to (45f to 45f), 22f to (30f to 75f), 32f to (50f to 35f),
        42f to (25f to 85f), 52f to (40f to 55f), 62f to (55f to 25f),
        72f to (35f to 65f), 82f to (20f to 95f), 92f to (45f to 45f),
        104f to (45f to 45f), 114f to (20f to 95f), 124f to (35f to 65f),
        134f to (55f to 25f), 144f to (40f to 55f), 154f to (25f to 85f),
        164f to (50f to 35f), 174f to (30f to 75f), 184f to (45f to 45f)
    )
    bars.forEach { (bx, topHeight) ->
        drawRoundRect(
            color = color.copy(alpha = 0.14f),
            topLeft = Offset(x(bx), y(topHeight.first)),
            size = Size(4f * sx, topHeight.second * sy),
            cornerRadius = CornerRadius(2f * sx, 2f * sx)
        )
    }

    // Harmonic waves
    val wave1 = Path().apply {
        moveTo(0f, y(67f))
        quadraticTo(x(25f), y(15f), x(50f), y(67f))
        quadraticTo(x(75f), y(119f), x(100f), y(67f))
        quadraticTo(x(125f), y(15f), x(150f), y(67f))
        quadraticTo(x(175f), y(119f), x(200f), y(67f))
    }
    val wave2 = Path().apply {
        moveTo(0f, y(67f))
        quadraticTo(x(25f), y(115f), x(50f), y(67f))
        quadraticTo(x(75f), y(19f), x(100f), y(67f))
        quadraticTo(x(125f), y(115f), x(150f), y(67f))
        quadraticTo(x(175f), y(19f), x(200f), y(67f))
    }
    drawPath(wave1, color.copy(alpha = 0.18f), style = Stroke(2f * sx))
    drawPath(wave2, color.copy(alpha = 0.13f), style = Stroke(2f * sx))
}

private fun DrawScope.drawDoctrineArtwork(color: Color) {
    val sx = size.width / 200f
    val sy = size.height / 135f
    fun x(v: Float) = v * sx
    fun y(v: Float) = v * sy

    // Sunburst rays from top center
    val rays = listOf(
        Offset(x(100f), y(40f)),
        Offset(x(40f), y(60f)), Offset(x(160f), y(60f)),
        Offset(0f, y(100f)), Offset(x(200f), y(100f)),
        Offset(x(20f), y(135f)), Offset(x(180f), y(135f))
    )
    rays.forEach { end ->
        drawLine(color.copy(alpha = 0.14f), Offset(x(100f), 0f), end, strokeWidth = 1.6f * sx, cap = StrokeCap.Round)
    }

    // Aura & Cross
    drawCircle(
        color.copy(alpha = 0.15f),
        radius = 28f * sx,
        center = Offset(x(100f), y(55f)),
        style = Stroke(1.5f * sx, pathEffect = PathEffect.dashPathEffect(floatArrayOf(4f * sx, 3f * sx)))
    )
    drawLine(color.copy(alpha = 0.24f), Offset(x(100f), y(20f)), Offset(x(100f), y(100f)), strokeWidth = 3f * sx, cap = StrokeCap.Round)
    drawLine(color.copy(alpha = 0.24f), Offset(x(75f), y(45f)), Offset(x(125f), y(45f)), strokeWidth = 3f * sx, cap = StrokeCap.Round)

    // Open Scripture Book base
    val bookPath = Path().apply {
        moveTo(x(40f), y(95f))
        cubicTo(x(70f), y(82f), x(90f), y(85f), x(100f), y(98f))
        cubicTo(x(110f), y(85f), x(130f), y(82f), x(160f), y(95f))
        lineTo(x(160f), y(120f))
        cubicTo(x(130f), y(107f), x(110f), y(110f), x(100f), y(123f))
        cubicTo(x(90f), y(110f), x(70f), y(107f), x(40f), y(120f))
        close()
    }
    drawPath(bookPath, color.copy(alpha = 0.05f), style = Fill)
    drawPath(bookPath, color.copy(alpha = 0.17f), style = Stroke(1.8f * sx))

    // Corner sparkles
    drawStar4(color.copy(alpha = 0.16f), Offset(x(15f), y(28f)), 13f * sx)
    drawStar4(color.copy(alpha = 0.16f), Offset(x(185f), y(28f)), 13f * sx)
}

private fun DrawScope.drawGivingArtwork(color: Color) {
    val sx = size.width / 200f
    val sy = size.height / 135f
    fun x(v: Float) = v * sx
    fun y(v: Float) = v * sy

    val center = Offset(x(100f), y(67f))
    drawCircle(color.copy(alpha = 0.13f), radius = 58f * sx, center = center, style = Stroke(1.5f * sx, pathEffect = PathEffect.dashPathEffect(floatArrayOf(6f * sx, 4f * sx))))
    drawCircle(color.copy(alpha = 0.16f), radius = 40f * sx, center = center, style = Stroke(1.8f * sx))
    drawCircle(color.copy(alpha = 0.19f), radius = 22f * sx, center = center, style = Stroke(2f * sx, pathEffect = PathEffect.dashPathEffect(floatArrayOf(3f * sx, 3f * sx))))

    val arches = Path().apply {
        moveTo(0f, y(25f)); quadraticTo(x(50f), y(67f), 0f, y(110f))
        moveTo(x(200f), y(25f)); quadraticTo(x(150f), y(67f), x(200f), y(110f))
    }
    drawPath(arches, color.copy(alpha = 0.14f), style = Stroke(2f * sx, cap = StrokeCap.Round))

    drawStar4(color.copy(alpha = 0.20f), Offset(x(30f), y(40f)), 15f * sx)
    drawStar4(color.copy(alpha = 0.20f), Offset(x(170f), y(40f)), 15f * sx)
    drawStar4(color.copy(alpha = 0.16f), Offset(x(35f), y(101f)), 11f * sx)
    drawStar4(color.copy(alpha = 0.16f), Offset(x(165f), y(101f)), 11f * sx)
    drawStar4(color.copy(alpha = 0.22f), Offset(x(100f), y(20f)), 10f * sx)
}

private fun DrawScope.drawHymnsArtwork(color: Color) {
    val sx = size.width / 200f
    val sy = size.height / 135f
    fun x(v: Float) = v * sx
    fun y(v: Float) = v * sy

    // 5-line musical staff
    listOf(32f, 44f, 56f, 68f, 80f).forEach { baseY ->
        val staff = Path().apply {
            moveTo(x(-10f), y(baseY))
            quadraticTo(x(50f), y(baseY - 20f), x(100f), y(baseY + 3f))
            quadraticTo(x(150f), y(baseY + 26f), x(210f), y(baseY))
        }
        drawPath(staff, color.copy(alpha = 0.16f), style = Stroke(1.2f * sx))
    }

    // Music notes
    fun drawBeamedNotes(x1: Float, y1: Float, x2: Float, y2: Float) {
        drawOval(color.copy(alpha = 0.24f), topLeft = Offset(x(x1 - 7f), y(y1 - 4f)), size = Size(11f * sx, 8f * sy))
        drawOval(color.copy(alpha = 0.24f), topLeft = Offset(x(x2 - 7f), y(y2 - 4f)), size = Size(11f * sx, 8f * sy))
        drawLine(color.copy(alpha = 0.24f), Offset(x(x1 + 3f), y(y1)), Offset(x(x1 + 3f), y(y1 - 26f)), strokeWidth = 2.2f * sx)
        drawLine(color.copy(alpha = 0.24f), Offset(x(x2 + 3f), y(y2)), Offset(x(x2 + 3f), y(y2 - 26f)), strokeWidth = 2.2f * sx)
        drawLine(color.copy(alpha = 0.24f), Offset(x(x1 + 3f), y(y1 - 26f)), Offset(x(x2 + 3f), y(y2 - 26f)), strokeWidth = 4f * sx)
    }

    drawBeamedNotes(18f, 58f, 28f, 54f)
    drawBeamedNotes(146f, 44f, 170f, 38f)
    drawBeamedNotes(164f, 102f, 184f, 96f)

    // Sound dots
    drawCircle(color.copy(alpha = 0.24f), radius = 3.5f * sx, center = Offset(x(85f), y(28f)))
    drawCircle(color.copy(alpha = 0.24f), radius = 3.5f * sx, center = Offset(x(120f), y(90f)))
    drawCircle(color.copy(alpha = 0.20f), radius = 2.5f * sx, center = Offset(x(100f), y(50f)))
}

private fun DrawScope.drawStar4(color: Color, center: Offset, radius: Float) {
    val inner = radius * 0.25f
    val path = Path().apply {
        moveTo(center.x, center.y - radius)
        lineTo(center.x + inner, center.y - inner)
        lineTo(center.x + radius, center.y)
        lineTo(center.x + inner, center.y + inner)
        lineTo(center.x, center.y + radius)
        lineTo(center.x - inner, center.y + inner)
        lineTo(center.x - radius, center.y)
        lineTo(center.x - inner, center.y - inner)
        close()
    }
    drawPath(path, color)
}
