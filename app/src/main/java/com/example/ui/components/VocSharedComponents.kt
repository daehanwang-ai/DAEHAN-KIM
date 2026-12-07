package com.example.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Apartment
import androidx.compose.material.icons.filled.Build
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.DirectionsBus
import androidx.compose.material.icons.filled.Email
import androidx.compose.material.icons.filled.Forum
import androidx.compose.material.icons.filled.HealthAndSafety
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Restaurant
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.SupportAgent
import androidx.compose.material.icons.outlined.StarBorder
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.data.AccessProfile
import com.example.data.AccessRole
import com.example.data.ChannelIconKey
import com.example.data.EmailDispatchPayload
import com.example.data.PhotoCompressor
import com.example.data.VocAnalyticsEngine
import com.example.data.VocPhotoAttachment
import com.example.data.VocStatus
import com.example.data.VocTicket
import com.example.data.VocUrgency
import com.example.ui.theme.CobaltPrimary
import com.example.ui.theme.EmeraldTeal
import com.example.ui.theme.PlumViolet
import com.example.ui.theme.SemexRadius
import com.example.ui.theme.SkyAccent
import com.example.ui.theme.StatusHoldBg
import com.example.ui.theme.StatusHoldFg
import com.example.ui.theme.StatusResolvedBg
import com.example.ui.theme.StatusResolvedFg
import com.example.ui.theme.StatusReviewBg
import com.example.ui.theme.StatusReviewFg
import com.example.ui.theme.StatusSubmittedBg
import com.example.ui.theme.StatusSubmittedFg
import com.example.ui.theme.TerracottaWarm
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

fun channelIconFor(key: ChannelIconKey): ImageVector = when (key) {
    ChannelIconKey.DORMITORY -> Icons.Filled.Apartment
    ChannelIconKey.CAFETERIA -> Icons.Filled.Restaurant
    ChannelIconKey.BUS -> Icons.Filled.DirectionsBus
    ChannelIconKey.PAYROLL -> Icons.Filled.AccountBalanceWallet
    ChannelIconKey.SAFETY -> Icons.Filled.HealthAndSafety
    ChannelIconKey.FACILITY -> Icons.Filled.Build
    ChannelIconKey.GENERAL -> Icons.Filled.SupportAgent
}

fun parseAccentColor(hex: String, iconKey: ChannelIconKey): Color {
    return try {
        val clean = hex.removePrefix("#")
        when (clean.length) {
            6, 8 -> Color(android.graphics.Color.parseColor("#$clean"))
            else -> fallbackChannelColor(iconKey)
        }
    } catch (_: Exception) {
        fallbackChannelColor(iconKey)
    }
}

fun fallbackChannelColor(iconKey: ChannelIconKey): Color = when (iconKey) {
    ChannelIconKey.DORMITORY -> CobaltPrimary
    ChannelIconKey.CAFETERIA -> TerracottaWarm
    ChannelIconKey.BUS -> EmeraldTeal
    ChannelIconKey.PAYROLL -> PlumViolet
    ChannelIconKey.SAFETY -> StatusHoldFg
    ChannelIconKey.FACILITY -> SkyAccent
    ChannelIconKey.GENERAL -> CobaltPrimary
}

@Composable
fun SemexBrandMark(modifier: Modifier = Modifier) {
    Surface(
        color = Color.White,
        shape = RoundedCornerShape(SemexRadius.Control),
        modifier = modifier
    ) {
        Image(
            painter = painterResource(id = R.drawable.ic_semex_logo_1796604062694),
            contentDescription = "Logotipo SEMEX",
            contentScale = ContentScale.Fit,
            modifier = Modifier
                .height(34.dp)
                .width(86.dp)
                .padding(horizontal = 6.dp, vertical = 3.dp)
        )
    }
}

@Composable
fun RoleBadge(profile: AccessProfile, modifier: Modifier = Modifier) {
    val (bg, fg) = when {
        profile.isOwner -> MaterialTheme.colorScheme.primary to Color.White
        profile.role == AccessRole.MASTER -> MaterialTheme.colorScheme.primaryContainer to MaterialTheme.colorScheme.onPrimaryContainer
        profile.role == AccessRole.MANAGER -> StatusReviewBg to StatusReviewFg
        else -> MaterialTheme.colorScheme.surfaceVariant to MaterialTheme.colorScheme.onSurfaceVariant
    }
    Surface(
        color = bg,
        shape = RoundedCornerShape(SemexRadius.Chip),
        modifier = modifier
    ) {
        Text(
            text = profile.roleTitle,
            color = fg,
            style = MaterialTheme.typography.labelSmall,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
        )
    }
}

@Composable
fun StatusBadge(status: VocStatus, modifier: Modifier = Modifier) {
    val (bg, fg) = when (status) {
        VocStatus.SUBMITTED -> StatusSubmittedBg to StatusSubmittedFg
        VocStatus.IN_REVIEW -> StatusReviewBg to StatusReviewFg
        VocStatus.RESOLVED -> StatusResolvedBg to StatusResolvedFg
        VocStatus.HOLD -> StatusHoldBg to StatusHoldFg
    }
    Surface(
        color = bg,
        shape = RoundedCornerShape(SemexRadius.Chip),
        modifier = modifier
    ) {
        Text(
            text = status.label,
            color = fg,
            style = MaterialTheme.typography.labelSmall,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
        )
    }
}

@Composable
fun UrgencyBadge(urgency: VocUrgency, modifier: Modifier = Modifier) {
    val (bg, fg) = when (urgency) {
        VocUrgency.NORMAL -> MaterialTheme.colorScheme.surfaceVariant to MaterialTheme.colorScheme.onSurfaceVariant
        VocUrgency.HIGH -> StatusReviewBg to StatusReviewFg
        VocUrgency.CRITICAL -> StatusHoldBg to StatusHoldFg
    }
    Surface(
        color = bg,
        shape = RoundedCornerShape(SemexRadius.Chip),
        modifier = modifier
    ) {
        Text(
            text = urgency.label,
            color = fg,
            style = MaterialTheme.typography.labelSmall,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
        )
    }
}

@Composable
fun StarRatingSelector(
    rating: Int,
    onRatingSelected: (Int) -> Unit,
    modifier: Modifier = Modifier,
    allowClearToZero: Boolean = false
) {
    Row(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        (1..5).forEach { star ->
            IconButton(
                onClick = {
                    if (allowClearToZero && star == rating) onRatingSelected(0)
                    else onRatingSelected(star)
                },
                modifier = Modifier
                    .size(48.dp)
                    .testTag("star_rating_$star")
            ) {
                Icon(
                    imageVector = if (star <= rating) Icons.Filled.Star else Icons.Outlined.StarBorder,
                    contentDescription = "$star estrellas",
                    tint = if (star <= rating) Color(0xFFF59E0B) else MaterialTheme.colorScheme.outline,
                    modifier = Modifier.size(28.dp)
                )
            }
        }
    }
}

@Composable
fun MenuRatingControl(
    menuId: String,
    dateLabel: String,
    myRating: Int?,
    isBusy: Boolean,
    onRate: (Int) -> Unit,
    modifier: Modifier = Modifier
) {
    val todayKey = remember { VocAnalyticsEngine.formatDayKey(System.currentTimeMillis()) }
    val minRatableKey = remember { VocAnalyticsEngine.addDaysToDayKey(System.currentTimeMillis(), -2) }
    var selectedStars by remember(menuId) { mutableIntStateOf(0) }

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        when {
            myRating != null -> {
                Surface(
                    color = StatusResolvedBg,
                    shape = RoundedCornerShape(SemexRadius.Chip)
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Filled.Star,
                            contentDescription = null,
                            tint = Color(0xFFF59E0B),
                            modifier = Modifier.size(16.dp)
                        )
                        Text(
                            text = "Calificaste con $myRating",
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                            color = StatusResolvedFg
                        )
                    }
                }
            }
            dateLabel > todayKey -> {
                Text(
                    text = "Aún no disponible para calificar (menú futuro).",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            dateLabel < minRatableKey -> {
                Text(
                    text = "Calificación cerrada (más de 2 días).",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            else -> {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    StarRatingSelector(
                        rating = selectedStars,
                        onRatingSelected = { selectedStars = it }
                    )
                    Button(
                        onClick = { if (selectedStars in 1..5) onRate(selectedStars) },
                        enabled = selectedStars in 1..5 && !isBusy,
                        shape = RoundedCornerShape(SemexRadius.Control),
                        modifier = Modifier.testTag("rate_menu_submit_$menuId")
                    ) {
                        Text("Calificar")
                    }
                }
            }
        }
    }
}

@Composable
fun TicketPhotoCard(
    photo: VocPhotoAttachment?,
    isLoading: Boolean,
    modifier: Modifier = Modifier
) {
    val bitmap = remember(photo?.data) {
        photo?.data?.let { PhotoCompressor.decodeBase64(it) }
    }
    Card(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(SemexRadius.Card),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Icon(
                    imageVector = Icons.Filled.Image,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(18.dp)
                )
                Text(
                    text = "Foto adjunta",
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.Bold
                )
            }
            when {
                isLoading -> {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(160.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        CircularProgressIndicator(modifier = Modifier.size(28.dp))
                    }
                }
                bitmap != null -> {
                    Image(
                        bitmap = bitmap.asImageBitmap(),
                        contentDescription = "Fotografía adjunta al VOC",
                        contentScale = ContentScale.Fit,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(240.dp)
                            .clip(RoundedCornerShape(SemexRadius.Control))
                            .background(MaterialTheme.colorScheme.surfaceVariant)
                    )
                }
                else -> {
                    Text(
                        text = "No se pudo cargar la imagen.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }
    }
}

@Composable
fun VocTicketCard(
    ticket: VocTicket,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    hasUnreadBadge: Boolean = false
) {
    val formattedDate = formatShortDate(ticket.createdAt?.toDate() ?: Date())
    Card(
        modifier = modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .testTag("voc_ticket_card_${ticket.id}"),
        shape = RoundedCornerShape(SemexRadius.Card),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        elevation = CardDefaults.cardElevation(defaultElevation = 0.5.dp)
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.weight(1f)
                ) {
                    if (hasUnreadBadge) {
                        Box(
                            modifier = Modifier
                                .size(10.dp)
                                .clip(CircleShape)
                                .background(MaterialTheme.colorScheme.primary)
                        )
                    }
                    StatusBadge(ticket.statusEnum)
                    UrgencyBadge(ticket.urgencyEnum)
                }
                Text(
                    text = "Folio ${ticket.folio}",
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.primary
                )
            }

            Surface(
                color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.7f),
                shape = RoundedCornerShape(SemexRadius.Chip)
            ) {
                Text(
                    text = "${ticket.channelName} · ${ticket.subCategory}",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onPrimaryContainer,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                )
            }

            Text(
                text = ticket.title,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )

            Text(
                text = ticket.content,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    if (ticket.rating > 0L) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                imageVector = Icons.Filled.Star,
                                contentDescription = "Calificación",
                                tint = Color(0xFFF59E0B),
                                modifier = Modifier.size(15.dp)
                            )
                            Spacer(Modifier.width(2.dp))
                            Text(
                                text = "${ticket.rating}.0",
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = Icons.Filled.Forum,
                            contentDescription = "Respuestas",
                            tint = if (ticket.commentCount > 0L) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(14.dp)
                        )
                        Spacer(Modifier.width(3.dp))
                        Text(
                            text = if (ticket.commentCount > 0L) "${ticket.commentCount} resp." else "Sin responder",
                            style = MaterialTheme.typography.labelSmall,
                            color = if (ticket.commentCount > 0L) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    if (ticket.hasPhoto) {
                        Icon(
                            imageVector = Icons.Filled.Image,
                            contentDescription = "Tiene foto",
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(14.dp)
                        )
                    }
                }
                Text(
                    text = formattedDate,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
    }
}

@Composable
fun EmptyStatePanel(
    icon: ImageVector,
    title: String,
    subtitle: String,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
    modifier: Modifier = Modifier
) {
    Card(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(SemexRadius.Panel),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 24.dp, vertical = 28.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Surface(
                color = MaterialTheme.colorScheme.primaryContainer,
                shape = CircleShape,
                modifier = Modifier.size(56.dp)
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = icon,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(28.dp)
                    )
                }
            }
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold
            )
            Text(
                text = subtitle,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            if (actionLabel != null && onAction != null) {
                Spacer(Modifier.height(4.dp))
                Button(
                    onClick = onAction,
                    shape = RoundedCornerShape(SemexRadius.Control)
                ) {
                    Text(actionLabel)
                }
            }
        }
    }
}

@Composable
fun EmailDispatchDialog(
    payload: EmailDispatchPayload,
    onLaunchEmailApp: () -> Unit,
    onCopyContent: () -> Unit,
    onDismiss: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        icon = {
            Icon(
                imageVector = Icons.Filled.Email,
                contentDescription = "Reenviar por correo",
                tint = MaterialTheme.colorScheme.primary
            )
        },
        title = {
            Text(
                text = "Reenviar por correo (opcional)",
                style = MaterialTheme.typography.titleLarge
            )
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "Se abrirá tu app de correo con los datos de este VOC dirigidos al correo de contacto del área.",
                    style = MaterialTheme.typography.bodyMedium
                )
                Surface(
                    color = MaterialTheme.colorScheme.surfaceVariant,
                    shape = RoundedCornerShape(SemexRadius.Control),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        Text(
                            text = "Contacto: ${payload.recipientName}",
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = payload.recipientEmail,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.primary
                        )
                        Spacer(Modifier.height(4.dp))
                        Text(
                            text = payload.subject,
                            style = MaterialTheme.typography.bodySmall,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
                OutlinedButton(
                    onClick = onCopyContent,
                    shape = RoundedCornerShape(SemexRadius.Control),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("copy_email_payload_button")
                ) {
                    Icon(Icons.Filled.ContentCopy, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Copiar texto del correo")
                }
            }
        },
        confirmButton = {
            Button(
                onClick = onLaunchEmailApp,
                modifier = Modifier.testTag("launch_email_app_button")
            ) {
                Icon(Icons.Filled.Email, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text("Abrir correo")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancelar")
            }
        }
    )
}

fun formatShortDate(date: Date): String {
    val formatter = SimpleDateFormat("dd/MM HH:mm", Locale("es", "MX"))
    return formatter.format(date)
}
