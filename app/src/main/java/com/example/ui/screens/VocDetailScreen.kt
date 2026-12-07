package com.example.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Email
import androidx.compose.material.icons.filled.Forum
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Restaurant
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.data.AccessProfile
import com.example.data.MealType
import com.example.data.ReplyTemplates
import com.example.data.VocComment
import com.example.data.VocPhotoAttachment
import com.example.data.VocStatus
import com.example.data.VocTicket
import com.example.ui.UiState
import com.example.ui.components.StatusBadge
import com.example.ui.components.TicketPhotoCard
import com.example.ui.components.UrgencyBadge
import com.example.ui.components.formatShortDate
import com.example.ui.theme.SemexRadius
import com.example.ui.theme.StatusResolvedFg
import java.util.Date

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun VocDetailScreen(
    ticket: VocTicket,
    currentUserId: String,
    accessProfile: AccessProfile,
    employeeReadOnlyMode: Boolean,
    commentsState: UiState<List<VocComment>>,
    photoAttachment: VocPhotoAttachment?,
    isLoadingPhoto: Boolean,
    isBusy: Boolean,
    onBack: () -> Unit,
    onChangeStatus: (VocStatus) -> Unit,
    onAddAdminReply: (content: String, resolveAfter: Boolean, onSent: () -> Unit) -> Unit,
    onDeleteComment: (String) -> Unit,
    onForwardEmail: () -> Unit,
    onDeleteTicket: () -> Unit
) {
    BackHandler { onBack() }

    val canActAsAdmin = !employeeReadOnlyMode && accessProfile.canReply(ticket.channelId)
    val canChangeStatus = canActAsAdmin && accessProfile.canChangeStatus(ticket)
    val canDeleteTicket = canActAsAdmin && accessProfile.canDeleteTicket()
    val comments = (commentsState as? UiState.Success)?.data.orEmpty()

    var replyDraft by remember(ticket.id) { mutableStateOf("") }
    var showDeleteConfirm by remember { mutableStateOf(false) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(
                            text = "Folio ${ticket.folio}",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "${ticket.channelName} · ${ticket.subCategory}",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                },
                navigationIcon = {
                    IconButton(
                        onClick = onBack,
                        modifier = Modifier.testTag("voc_detail_back")
                    ) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Volver")
                    }
                },
                actions = {
                    if (canDeleteTicket) {
                        IconButton(
                            onClick = { showDeleteConfirm = true },
                            modifier = Modifier.testTag("delete_voc_icon_button")
                        ) {
                            Icon(
                                imageVector = Icons.Filled.Delete,
                                contentDescription = "Eliminar VOC",
                                tint = MaterialTheme.colorScheme.error
                            )
                        }
                    }
                }
            )
        }
    ) { innerPadding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.background)
                .padding(innerPadding),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            if (!canActAsAdmin) {
                // EMPLOYEE READ-ONLY MODE (STEP 4): Official replies FIRST, then my VOC, then follow-up note
                item(key = "emp_replies_header") {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Filled.Forum,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary
                        )
                        Text(
                            text = "Respuestas del área (${comments.size})",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
                if (comments.isEmpty()) {
                    item(key = "emp_no_replies") {
                        Text(
                            text = "Aún no hay respuestas registradas.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                } else {
                    items(comments, key = { "emp_reply_${it.id}" }) { comment ->
                        OfficialReplyCard(
                            comment = comment,
                            canDelete = false,
                            onDelete = {}
                        )
                    }
                }

                item(key = "emp_ticket_summary_label") {
                    Text(
                        text = "Tu VOC enviado",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }

                item(key = "emp_ticket_summary") {
                    TicketSummaryCard(ticket = ticket)
                }

                if (ticket.hasPhoto) {
                    item(key = "emp_ticket_photo") {
                        TicketPhotoCard(photo = photoAttachment, isLoading = isLoadingPhoto)
                    }
                }

                item(key = "emp_followup_note") {
                    Surface(
                        color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.65f),
                        shape = RoundedCornerShape(SemexRadius.Card),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier.padding(14.dp),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            verticalAlignment = Alignment.Top
                        ) {
                            Icon(
                                imageVector = Icons.Filled.Info,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(18.dp)
                            )
                            Text(
                                text = "¿Necesitas agregar algo? Envía un nuevo VOC y menciona el folio ${ticket.folio}.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onPrimaryContainer
                            )
                        }
                    }
                }
            } else {
                // ADMIN MODE (STEP 5)
                item(key = "admin_ticket_summary") {
                    TicketSummaryCard(ticket = ticket)
                }

                if (ticket.hasPhoto) {
                    item(key = "admin_ticket_photo") {
                        TicketPhotoCard(photo = photoAttachment, isLoading = isLoadingPhoto)
                    }
                }

                // Status management card
                item(key = "admin_status_card") {
                    Card(
                        shape = RoundedCornerShape(SemexRadius.Card),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Text(
                                text = "Estado del VOC",
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold
                            )
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                VocStatus.entries.forEach { st ->
                                    FilterChip(
                                        selected = ticket.statusEnum == st,
                                        enabled = canChangeStatus && !isBusy,
                                        onClick = {
                                            if (ticket.statusEnum != st) onChangeStatus(st)
                                        },
                                        label = { Text(st.label) },
                                        shape = RoundedCornerShape(SemexRadius.Chip),
                                        modifier = Modifier.testTag("status_chip_${st.code}")
                                    )
                                }
                            }
                            if (ticket.statusEnum == VocStatus.RESOLVED && !accessProfile.isMaster) {
                                Text(
                                    text = "Resuelto. Solo un Master puede reabrirlo.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = StatusResolvedFg,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }
                        }
                    }
                }

                // Official replies list
                item(key = "admin_replies_header") {
                    Text(
                        text = "Respuestas al colaborador (${comments.size})",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                }

                if (comments.isEmpty()) {
                    item(key = "admin_replies_empty") {
                        Text(
                            text = "Todavía no se ha enviado una respuesta a este VOC.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                } else {
                    items(comments, key = { "admin_reply_${it.id}" }) { comment ->
                        val canDeleteComment = accessProfile.isMaster || comment.userId == currentUserId
                        OfficialReplyCard(
                            comment = comment,
                            canDelete = canDeleteComment,
                            onDelete = { onDeleteComment(comment.id) }
                        )
                    }
                }

                // Admin reply composer with 4 quick templates
                item(key = "admin_reply_composer") {
                    Card(
                        shape = RoundedCornerShape(SemexRadius.Card),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Text(
                                text = "Plantillas rápidas",
                                style = MaterialTheme.typography.labelLarge,
                                fontWeight = FontWeight.Bold
                            )
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                ReplyTemplates.all.forEach { tpl ->
                                    AssistChip(
                                        onClick = { replyDraft = tpl.text },
                                        label = { Text(tpl.label) },
                                        shape = RoundedCornerShape(SemexRadius.Chip),
                                        modifier = Modifier.testTag("reply_template_${tpl.label}")
                                    )
                                }
                            }

                            OutlinedTextField(
                                value = replyDraft,
                                onValueChange = { replyDraft = it.take(1000) },
                                label = { Text("Escribe la respuesta") },
                                supportingText = {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Text("Solo la ve el autor del VOC")
                                        Text("${replyDraft.length}/1000")
                                    }
                                },
                                minLines = 3,
                                maxLines = 6,
                                shape = RoundedCornerShape(SemexRadius.Control),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("admin_reply_input")
                            )

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                OutlinedButton(
                                    onClick = {
                                        onAddAdminReply(replyDraft, false) { replyDraft = "" }
                                    },
                                    enabled = replyDraft.trim().isNotEmpty() && !isBusy,
                                    shape = RoundedCornerShape(SemexRadius.Control),
                                    modifier = Modifier
                                        .weight(1f)
                                        .testTag("reply_only_button")
                                ) {
                                    Icon(Icons.AutoMirrored.Filled.Send, contentDescription = null, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(6.dp))
                                    Text("Responder")
                                }
                                Button(
                                    onClick = {
                                        onAddAdminReply(replyDraft, true) { replyDraft = "" }
                                    },
                                    enabled = replyDraft.trim().isNotEmpty() && !isBusy && (ticket.statusEnum != VocStatus.RESOLVED || accessProfile.isMaster),
                                    shape = RoundedCornerShape(SemexRadius.Control),
                                    modifier = Modifier
                                        .weight(1f)
                                        .testTag("reply_and_resolve_button")
                                ) {
                                    Icon(Icons.Filled.CheckCircle, contentDescription = null, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(6.dp))
                                    Text("Responder y resolver", maxLines = 1)
                                }
                            }
                        }
                    }
                }

                // Optional email forward + Master delete actions
                item(key = "admin_secondary_actions") {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        OutlinedButton(
                            onClick = onForwardEmail,
                            shape = RoundedCornerShape(SemexRadius.Control),
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("forward_email_optional_button")
                        ) {
                            Icon(Icons.Filled.Email, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(8.dp))
                            Text(
                                if (ticket.emailNotified) "Reenviar por correo (opcional · ya enviado)"
                                else "Reenviar por correo (opcional)"
                            )
                        }

                        if (canDeleteTicket) {
                            OutlinedButton(
                                onClick = { showDeleteConfirm = true },
                                colors = ButtonDefaults.outlinedButtonColors(
                                    contentColor = MaterialTheme.colorScheme.error
                                ),
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.error.copy(alpha = 0.5f)),
                                shape = RoundedCornerShape(SemexRadius.Control),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("delete_voc_button")
                            ) {
                                Icon(Icons.Filled.Delete, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(8.dp))
                                Text("Eliminar VOC")
                            }
                        }
                    }
                }
            }

            item { Spacer(Modifier.height(20.dp)) }
        }
    }

    if (showDeleteConfirm) {
        AlertDialog(
            onDismissRequest = { showDeleteConfirm = false },
            title = { Text("Eliminar VOC") },
            text = {
                Text("¿Seguro que deseas eliminar permanentemente el folio ${ticket.folio} junto con sus respuestas y foto adjunta? Esta acción no se puede deshacer.")
            },
            confirmButton = {
                Button(
                    onClick = {
                        showDeleteConfirm = false
                        onDeleteTicket()
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error),
                    modifier = Modifier.testTag("confirm_delete_voc_button")
                ) {
                    Text("Eliminar")
                }
            },
            dismissButton = {
                TextButton(onClick = { showDeleteConfirm = false }) {
                    Text("Cancelar")
                }
            }
        )
    }
}

@Composable
private fun TicketSummaryCard(ticket: VocTicket) {
    Card(
        shape = RoundedCornerShape(SemexRadius.Card),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    StatusBadge(ticket.statusEnum)
                    UrgencyBadge(ticket.urgencyEnum)
                }
                Text(
                    text = formatShortDate(ticket.createdAt?.toDate() ?: Date()),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            Text(
                text = "${ticket.channelName} · ${ticket.subCategory}",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.primary,
                fontWeight = FontWeight.Bold
            )

            Text(
                text = ticket.title,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.ExtraBold
            )

            Text(
                text = ticket.content,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurface
            )

            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Icon(
                        imageVector = Icons.Filled.Person,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(16.dp)
                    )
                    Text(
                        text = if (ticket.anonymousRequested) "Anónimo" else ticket.authorName.ifBlank { "Anónimo" },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                if (ticket.locationOrMeta.isNotBlank()) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Filled.LocationOn,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(16.dp)
                        )
                        Text(
                            text = ticket.locationOrMeta,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
                if (ticket.mealTypeEnum != MealType.NONE) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Filled.Restaurant,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(16.dp)
                        )
                        Text(
                            text = "Turno: ${ticket.mealTypeEnum.label}",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
                if (ticket.rating > 0L) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Filled.Star,
                            contentDescription = null,
                            tint = Color(0xFFF59E0B),
                            modifier = Modifier.size(16.dp)
                        )
                        Text(
                            text = "Calificación del servicio: ${ticket.rating} / 5",
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun OfficialReplyCard(
    comment: VocComment,
    canDelete: Boolean,
    onDelete: () -> Unit
) {
    Card(
        shape = RoundedCornerShape(SemexRadius.Card),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f)),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.25f))
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(
                        text = comment.authorName,
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.onPrimaryContainer
                    )
                    Surface(
                        color = MaterialTheme.colorScheme.primary,
                        shape = RoundedCornerShape(SemexRadius.Chip)
                    ) {
                        Text(
                            text = if (comment.authorRole == "MASTER") "Master" else "Área responsable",
                            style = MaterialTheme.typography.labelSmall,
                            color = Color.White,
                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                        )
                    }
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = formatShortDate(comment.createdAt?.toDate() ?: Date()),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    if (canDelete) {
                        IconButton(
                            onClick = onDelete,
                            modifier = Modifier.size(32.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Filled.Delete,
                                contentDescription = "Eliminar respuesta",
                                tint = MaterialTheme.colorScheme.error,
                                modifier = Modifier.size(16.dp)
                            )
                        }
                    }
                }
            }
            Text(
                text = comment.content,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurface
            )
        }
    }
}
