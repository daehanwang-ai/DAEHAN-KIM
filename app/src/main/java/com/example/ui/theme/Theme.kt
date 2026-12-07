package com.example.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val LightColorScheme = lightColorScheme(
    primary = SemexPrimary,
    onPrimary = Color.White,
    primaryContainer = SemexPrimaryContainer,
    onPrimaryContainer = FactoryNavy,
    secondary = SkyAccent,
    onSecondary = Color.White,
    secondaryContainer = SkySoft,
    onSecondaryContainer = FactoryNavy,
    tertiary = TerracottaWarm,
    onTertiary = Color.White,
    tertiaryContainer = TerracottaSoft,
    onTertiaryContainer = Color(0xFF7C2D12),
    background = PaperBackground,
    onBackground = InkPrimary,
    surface = SurfacePure,
    onSurface = InkPrimary,
    surfaceVariant = SurfaceMuted,
    onSurfaceVariant = InkSecondary,
    outline = BorderHairline,
    outlineVariant = Color(0xFFE2E8F0),
    error = StatusHoldFg,
    onError = Color.White,
    errorContainer = StatusHoldBg,
    onErrorContainer = StatusHoldFg
)

private val DarkColorScheme = darkColorScheme(
    primary = DarkPrimary,
    onPrimary = DarkOnPrimary,
    primaryContainer = SemexPrimaryDark,
    onPrimaryContainer = SemexPrimaryContainer,
    secondary = Color(0xFF38BDF8),
    onSecondary = Color(0xFF04263A),
    secondaryContainer = Color(0xFF0C3A52),
    onSecondaryContainer = Color(0xFFE0F2FE),
    tertiary = Color(0xFFFB923C),
    onTertiary = Color(0xFF3D1704),
    tertiaryContainer = Color(0xFF6B2809),
    onTertiaryContainer = Color(0xFFFFEDE2),
    background = DarkBackground,
    onBackground = Color(0xFFF1F5F9),
    surface = DarkSurface,
    onSurface = Color(0xFFF1F5F9),
    surfaceVariant = DarkSurfaceVariant,
    onSurfaceVariant = Color(0xFFCBD5E1),
    outline = DarkOutline,
    outlineVariant = Color(0xFF1E2D44),
    error = Color(0xFFF87171),
    onError = Color(0xFF450A0A),
    errorContainer = Color(0xFF7F1D1D),
    onErrorContainer = Color(0xFFFEE2E2)
)

val SemexShapes = Shapes(
    extraSmall = RoundedCornerShape(SemexRadius.Chip),
    small = RoundedCornerShape(SemexRadius.Control),
    medium = RoundedCornerShape(SemexRadius.Card),
    large = RoundedCornerShape(SemexRadius.Panel),
    extraLarge = RoundedCornerShape(SemexRadius.Hero)
)

@Composable
fun SemexTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit
) {
    val colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme
    MaterialTheme(
        colorScheme = colorScheme,
        typography = Typography,
        shapes = SemexShapes,
        content = content
    )
}
