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
    val BackgroundDark = Color(0xFF030816)
    val SurfaceDark = Color(0xFF081427)
    val CardDark = Color(0xFF0D1D36)
    val CardBorder = Color(0x14FFFFFF)

    val CyanAccent = Color(0xFF38BDF8)
    val EmeraldAccent = Color(0xFF38EF7D)
    val PurpleAccent = Color(0xFFA855F7)
    val PurpleDeep = Color(0xFF6B21A8)
    val CoralAccent = Color(0xFFEF4444)
    val TealAccent = Color(0xFF14B8A6)
    val AmberAccent = Color(0xFFF59E0B)
    val PinkAccent = Color(0xFFEC4899)

    val CardRadioBg = Color(0xFF0C233C)
    val CardLiveBg = Color(0xFF2A1219)
    val CardLibraryBg = Color(0xFF0D2826)
    val CardDoctrineBg = Color(0xFF201335)
    val CardGivingBg = Color(0xFF2B200B)
    val CardHymnsBg = Color(0xFF2C1224)

    val TextPrimary = Color(0xFFFFFFFF)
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
        letterSpacing = (-0.3).sp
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
