package org.dclmosun2.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

object DclmColors {
    val BackgroundDark = Color(0xFF050D1D)
    val BackgroundRadialTop = Color(0xFF0D1E36)
    val BackgroundDeep = Color(0xFF030816)
    val HeaderBg = Color(0xF5081324)
    val BottomNavBg = Color(0xFA040A18)
    val PlayerBarBg = Color(0xFA091527)
    val SurfaceDark = Color(0xFF0B1827)
    val CardDark = Color(0xFF0D1E31)
    val RadioCardBg = Color(0xFF0A1628)
    val CardBorder = Color(0x14FFFFFF)

    val CyanAccent = Color(0xFF38BDF8)
    val CyanDeep = Color(0xFF0E5FA3)
    val EmeraldAccent = Color(0xFF38EF7D)
    val PurpleAccent = Color(0xFFA855F7)
    val PurpleLight = Color(0xFFC084FC)
    val PurpleDeep = Color(0xFF6B21A8)
    val CoralAccent = Color(0xFFEF4444)
    val CoralLight = Color(0xFFF87171)
    val TealAccent = Color(0xFF2DD4BF)
    val TealBorder = Color(0xFF14B8A6)
    val AmberAccent = Color(0xFFF59E0B)
    val AmberLight = Color(0xFFFBBF24)
    val PinkAccent = Color(0xFFEC4899)
    val PinkLight = Color(0xFFF472B6)
    val BibleAccent = Color(0xFFE05C2A)

    // Exact website card tints (matching style.css @media mobile rules)
    val CardRadioBg = Color(0xEB0E2946)
    val CardLiveBg = Color(0xEB30151D)
    val CardLibraryBg = Color(0xEB0F2F2D)
    val CardDoctrineBg = Color(0xEB25173E)
    val CardGivingBg = Color(0xEB31250D)
    val CardHymnsBg = Color(0xEB321529)

    val TextPrimary = Color(0xFFFFFFFF)
    val TextLight = Color(0xFFE2E8F0)
    val TextSecondary = Color(0xFF94A3B8)
    val TextMuted = Color(0xFF64748B)
}

private val DclmDarkColorScheme = darkColorScheme(
    primary = DclmColors.CyanAccent,
    secondary = DclmColors.PurpleAccent,
    tertiary = DclmColors.EmeraldAccent,
    background = DclmColors.BackgroundDark,
    surface = DclmColors.SurfaceDark,
    surfaceVariant = DclmColors.CardDark,
    onPrimary = Color(0xFF02101F),
    onSecondary = Color.White,
    onBackground = DclmColors.TextPrimary,
    onSurface = DclmColors.TextPrimary,
    onSurfaceVariant = DclmColors.TextSecondary,
    error = DclmColors.CoralAccent
)

private val DclmTypography = Typography(
    headlineSmall = TextStyle(
        fontSize = 20.sp,
        fontWeight = FontWeight.ExtraBold,
        letterSpacing = (-0.2).sp
    ),
    titleMedium = TextStyle(
        fontSize = 16.sp,
        fontWeight = FontWeight.Bold
    ),
    bodyMedium = TextStyle(
        fontSize = 14.sp,
        lineHeight = 20.sp
    ),
    labelSmall = TextStyle(
        fontSize = 11.sp,
        fontWeight = FontWeight.SemiBold
    )
)

@Composable
fun DclmTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = DclmDarkColorScheme,
        typography = DclmTypography,
        content = content
    )
}
