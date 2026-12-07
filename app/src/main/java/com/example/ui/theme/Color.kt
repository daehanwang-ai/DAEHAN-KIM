package com.example.ui.theme

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

// SEMEX Brand Palette (v2.0)
val SemexPrimary = Color(0xFF1428A0)
val SemexPrimaryDark = Color(0xFF0B1A6E)
val SemexPrimaryContainer = Color(0xFFE4E9FB)
val FactoryNavy = Color(0xFF0D2545)

// Aliases kept for backwards references
val CobaltPrimary = SemexPrimary
val CobaltLight = SemexPrimaryContainer
val CobaltDark = SemexPrimaryDark

val SkyAccent = Color(0xFF257DE0)
val SkySoft = Color(0xFFE0F2FE)

val TerracottaWarm = Color(0xFFF47230)
val TerracottaSoft = Color(0xFFFFEDE2)

val EmeraldTeal = Color(0xFF0D9488)
val EmeraldSoft = Color(0xFFCCFBF1)

val PlumViolet = Color(0xFF7C3AED)
val PlumSoft = Color(0xFFEDE9FE)

val PaperBackground = Color(0xFFF4F7FB)
val SurfacePure = Color(0xFFFFFFFF)
val SurfaceMuted = Color(0xFFEBF1F8)
val BorderHairline = Color(0xFFD6E0EE)

val InkPrimary = Color(0xFF0F172A)
val InkSecondary = Color(0xFF475569)
val InkMuted = Color(0xFF64748B)

// Semantic Status Tokens (always paired with text label)
val StatusSubmittedBg = Color(0xFFDBEAFE)
val StatusSubmittedFg = Color(0xFF1D4ED8)
val StatusReviewBg = Color(0xFFFEF3C7)
val StatusReviewFg = Color(0xFFB45309)
val StatusResolvedBg = Color(0xFFD1FAE5)
val StatusResolvedFg = Color(0xFF047857)
val StatusHoldBg = Color(0xFFFEE2E2)
val StatusHoldFg = Color(0xFFB91C1C)

// Chart Tokens
val ChartBlue = Color(0xFF257DE0)
val ChartOrange = Color(0xFFF47230)

// Dark Theme Tokens
val DarkBackground = Color(0xFF0B1320)
val DarkSurface = Color(0xFF121D2F)
val DarkSurfaceVariant = Color(0xFF1C2B42)
val DarkPrimary = Color(0xFF8AA8FF)
val DarkOnPrimary = Color(0xFF061B3A)
val DarkOutline = Color(0xFF2D415E)

// Corner Radius Tokens (SEMEX v2.0)
object SemexRadius {
    val Chip = 8.dp
    val Control = 12.dp
    val Card = 16.dp
    val Panel = 20.dp
    val Hero = 24.dp
}
