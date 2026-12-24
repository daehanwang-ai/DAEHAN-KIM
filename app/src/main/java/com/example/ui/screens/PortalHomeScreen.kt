package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.Forum
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.PriorityHigh
import androidx.compose.material.icons.filled.RestaurantMenu
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.data.AccessProfile
import com.example.data.AppReleaseInfo
import com.example.data.AreaPost
import com.example.data.CafeteriaMenu
import com.example.data.DefaultChannels
import com.example.data.ServiceChannel
import com.example.data.VocAnalyticsEngine
import com.example.data.VocStatus
import com.example.data.VocTicket
import com.example.data.VocUrgency
import com.example.ui.UiState
import com.example.ui.components.AppUpdateAvailableBanner
import com.example.ui.components.MenuRatingControl
import com.example.ui.components.RoleBadge
import com.example.ui.components.SemexBrandMark
import com.example.ui.components.StatusBadge
import com.example.ui.components.UrgencyBadge
import com.example.ui.components.channelIconFor
import com.example.ui.components.formatShortDate
import com.example.ui.components.parseAccentColor
import com.example.ui.theme.FactoryNavy
import com.example.ui.theme.SemexRadius
import com.example.ui.theme.StatusHoldFg
import com.example.ui.theme.StatusResolvedFg
import java.util.Date

@Composable
fun PortalHomeScreen(
    userName: String,
    accessProfile: AccessProfile,
    channelsState: UiState<List<ServiceChannel>>,
    ticketsState: UiState<List<VocTicket>>,
    menusState: UiState<List<CafeteriaMenu>>,
    myMenuRatings: Map<String, Int>,
    posts: List<AreaPost>,
    myRepliedTickets: List<VocTicket>,
    unreadReplyCount: Int,
    appRelease: AppReleaseInfo?,
    isBusy: Boolean,
    onOpenUpdateDownload: (String) -> Unit,
    onOpenReplies: () -> Unit,
    onOpenCafeteria: () -> Unit,
    onOpenArea: (ServiceChannel) -> Unit,
    onOpenTicketDetail: (VocTicket) -> Unit,
    onRateMenu: (CafeteriaMenu, Int) -> Unit
) {
    val firstName = remember(userName) {
        userName.trim().split(" ").firstOrNull().orEmpty().ifBlank { "colaborador" }
    }
    val activeChannels = remember(channelsState) {
        (channelsState as? UiState.Success)?.data.orEmpty().filter { it.active }
    }
    val allTickets = remember(ticketsState) {
        (ticketsState as? UiState.Success)?.data.orEmpty()
    }
    val todayKey = remember { VocAnalyticsEngine.formatDayKey(System.currentTimeMillis()) }
    val todayMenus = remember(menusState, todayKey) {
        (menusState as? UiState.Success)?.data.orEmpty()
            .filter { it.dateLabel == todayKey }
            .sortedBy { it.mealTypeEnum.ordinal }
    }

    // Admin metrics scoped to administered areas
    val adminTickets = remember(allTickets, accessProfile) {
        if (!accessProfile.isAdmin) emptyList()
        else allTickets.filter { accessProfile.administers(it.channelId) }
    }
    val sevenDaysAgoMillis = remember { System.currentTimeMillis() - 7L * 24L * 3600L * 1000L }
    val unansweredCount = remember(adminTickets) { adminTickets.count { it.isUnanswered } }
    val criticalOpenCount = remember(adminTickets) {
        adminTickets.count { it.isOpen && it.urgencyEnum == VocUrgency.CRITICAL }
    }
    val resolvedLast7d = remember(adminTickets, sevenDaysAgoMillis) {
        adminTickets.count {
            it.statusEnum == VocStatus.RESOLVED &&
                ((it.updatedAt?.toDate()?.time ?: it.createdAt?.toDate()?.time ?: 0L) >= sevenDaysAgoMillis)
        }
    }
    val priorityUnanswered = remember(adminTickets) {
        adminTickets
            .filter { it.isUnanswered }
            .sortedBy { it.createdAt?.seconds ?: Long.MAX_VALUE }
            .take(3)
    }
    val pendingByChannel = remember(adminTickets) {
        adminTickets.filter { it.isOpen }.groupingBy { it.channelId }.eachCount()
    }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        // Update banner if available
        if (appRelease != null && appRelease.hasUpdateFor(com.example.BuildConfig.VERSION_CODE)) {
            item(key = "update_banner") {
                AppUpdateAvailableBanner(
                    release = appRelease,
                    onOpenDownload = { onOpenUpdateDownload(appRelease.downloadUrl) }
                )
            }
        }

        // Hero Header with SEMEX brand mark
        item(key = "hero_header") {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(SemexRadius.Hero))
                    .background(
                        Brush.linearGradient(
                            colors = listOf(FactoryNavy, MaterialTheme.colorScheme.primary)
                        )
                    )
                    .padding(20.dp)
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        SemexBrandMark()
                        if (accessProfile.isAdmin) {
                            RoleBadge(profile = accessProfile)
                        }
                    }

                    Text(
                        text = "Hola, $firstName",
                        style = MaterialTheme.typography.headlineSmall,
                        fontWeight = FontWeight.ExtraBold,
                        color = Color.White
                    )
                    Text(
                        text = if (accessProfile.isAdmin) {
                            "Resumen de tus áreas administradas y acceso rápido para responder VOC."
                        } else {
                            "¿Qué quieres reportar hoy? El área responsable te responde aquí."
                        },
                        style = MaterialTheme.typography.bodyMedium,
                        color = Color.White.copy(alpha = 0.88f)
                    )

                    if (accessProfile.isAdmin) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            HomeAdminKpiTile("Sin responder", unansweredCount.toString(), Modifier.weight(1f))
                            HomeAdminKpiTile("Críticos", criticalOpenCount.toString(), Modifier.weight(1f))
                            HomeAdminKpiTile("Resueltos 7 d", resolvedLast7d.toString(), Modifier.weight(1f))
                        }
                    }
                }
            }
        }

        // Unread replies banner for employees (or admins who sent their own VOCs)
        if (!accessProfile.isAdmin && (unreadReplyCount > 0 || myRepliedTickets.isNotEmpty())) {
            item(key = "employee_replies_banner") {
                val badgeText = if (unreadReplyCount > 0) {
                    if (unreadReplyCount == 1) "Tienes 1 respuesta nueva" else "Tienes $unreadReplyCount respuestas nuevas"
                } else {
                    "Ver mis respuestas (${myRepliedTickets.size})"
                }
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onOpenReplies() }
                        .testTag("home_replies_banner_card"),
                    shape = RoundedCornerShape(SemexRadius.Card),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.3f))
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(16.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(
                                imageVector = Icons.Filled.Forum,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary
                            )
                            Column {
                                Text(
                                    text = badgeText,
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = MaterialTheme.colorScheme.onPrimaryContainer
                                )
                                Text(
                                    text = "Toca para leer la respuesta oficial del área.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.85f)
                                )
                            }
                        }
                        Icon(
                            imageVector = Icons.AutoMirrored.Filled.KeyboardArrowRight,
                            contentDescription = "Ir a respuestas",
                            tint = MaterialTheme.colorScheme.primary
                        )
                    }
                }
            }
        }

        // Admin Priority section ("Atención prioritaria" = 3 oldest unanswered VOCs)
        if (accessProfile.isAdmin) {
            item(key = "admin_priority_header") {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Filled.PriorityHigh,
                            contentDescription = null,
                            tint = StatusHoldFg,
                            modifier = Modifier.size(20.dp)
                        )
                        Text(
                            text = "Atención prioritaria",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold
                        )
                    }
                    Text(
                        text = "Más antiguos sin responder",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            if (priorityUnanswered.isEmpty()) {
                item(key = "admin_priority_empty") {
                    Card(
                        shape = RoundedCornerShape(SemexRadius.Card),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
                    ) {
                        Text(
                            text = "¡Excelente! No hay VOC pendientes sin responder en tus áreas.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = StatusResolvedFg,
                            modifier = Modifier.padding(16.dp)
                        )
                    }
                }
            } else {
                items(priorityUnanswered, key = { "priority_${it.id}" }) { ticket ->
                    PriorityTicketRow(ticket = ticket, onClick = { onOpenTicketDetail(ticket) })
                }
            }
        }

        // Si el comedor solo subió su menú en imagen, se ofrece aquí y no se repite más abajo
        val cafeteriaPost = posts.firstOrNull { it.channelId == DefaultChannels.CODE_CAFETERIA }
            ?.takeIf { todayMenus.isEmpty() }

        // "Menú de hoy" section
        item(key = "today_menu_section") {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Filled.RestaurantMenu,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(20.dp)
                        )
                        Text(
                            text = "Menú de hoy",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold
                        )
                    }
                    TextButton(
                        onClick = onOpenCafeteria,
                        modifier = Modifier.testTag("home_weekly_menu_button")
                    ) {
                        Text("Ver menú de la semana")
                    }
                }

                if (todayMenus.isEmpty()) {
                    Card(
                        shape = RoundedCornerShape(SemexRadius.Card),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(14.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = cafeteriaPost?.title ?: "Aún no se publica el menú de hoy.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.weight(1f)
                            )
                            TextButton(onClick = onOpenCafeteria) {
                                Text(if (cafeteriaPost != null) "Ver menú" else "Abrir comedor")
                            }
                        }
                    }
                } else {
                    Text(
                        text = "Califica después de comer: una vez por menú.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    todayMenus.forEach { menu ->
                        HomeTodayMenuCard(
                            menu = menu,
                            myRating = myMenuRatings[menu.id],
                            isBusy = isBusy,
                            onRate = { stars -> onRateMenu(menu, stars) }
                        )
                    }
                }
            }
        }

        // Lo más reciente publicado por las áreas (rutas en PDF, comunicados...)
        val recentPosts = posts
            .filter { post -> post != cafeteriaPost && activeChannels.any { it.id == post.channelId } }
            .take(3)
        if (recentPosts.isNotEmpty()) {
            item(key = "recent_posts") {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        text = "Publicaciones de las áreas",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                    recentPosts.forEach { post ->
                        RecentPostRow(post = post, onClick = {
                            activeChannels.firstOrNull { it.id == post.channelId }?.let(onOpenArea)
                        })
                    }
                }
            }
        }

        // 2-column area grid
        item(key = "areas_header") {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    text = "Elige un área",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = "Envía un VOC (1 por día) o consulta sus publicaciones.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }

        when (channelsState) {
            is UiState.Loading -> {
                item(key = "areas_loading") {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(24.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        CircularProgressIndicator()
                    }
                }
            }
            is UiState.Error -> {
                item(key = "areas_error") {
                    Text(
                        text = channelsState.message,
                        color = MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.bodyMedium
                    )
                }
            }
            is UiState.Success -> {
                val rows = activeChannels.chunked(2)
                items(rows.size, key = { "area_row_$it" }) { idx ->
                    val pair = rows[idx]
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        pair.forEach { ch ->
                            val isMyArea = accessProfile.administers(ch.id)
                            val pendingCount = if (isMyArea) (pendingByChannel[ch.id] ?: 0) else null
                            AreaGridTile(
                                channel = ch,
                                pendingCount = pendingCount,
                                onClick = { onOpenArea(ch) },
                                modifier = Modifier.weight(1f)
                            )
                        }
                        if (pair.size == 1) {
                            Spacer(modifier = Modifier.weight(1f))
                        }
                    }
                }
            }
        }

        // Admin's own "Mis respuestas" card if admin also sent VOCs with replies
        if (accessProfile.isAdmin && myRepliedTickets.isNotEmpty()) {
            item(key = "admin_my_replies_card") {
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onOpenReplies() }
                        .testTag("admin_my_replies_card"),
                    shape = RoundedCornerShape(SemexRadius.Card),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(16.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                imageVector = Icons.Filled.Forum,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary
                            )
                            Column {
                                Text(
                                    text = "Mis respuestas",
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(
                                    text = "${myRepliedTickets.size} VOC propios con respuesta",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                        Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null)
                    }
                }
            }
        }

        // Employee confidentiality note
        if (!accessProfile.isAdmin) {
            item(key = "privacy_note") {
                Surface(
                    color = MaterialTheme.colorScheme.surface,
                    shape = RoundedCornerShape(SemexRadius.Card),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(14.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.Top
                    ) {
                        Icon(
                            imageVector = Icons.Filled.Lock,
                            contentDescription = "Privacidad",
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(18.dp)
                        )
                        Text(
                            text = "Tus VOC solo los ve el área responsable. Si eliges enviar como anónimo, no verán tu nombre.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }
        }

        item { Spacer(Modifier.height(16.dp)) }
    }
}

@Composable
private fun HomeAdminKpiTile(label: String, value: String, modifier: Modifier = Modifier) {
    Surface(
        color = Color.White.copy(alpha = 0.14f),
        shape = RoundedCornerShape(SemexRadius.Control),
        modifier = modifier
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp)
        ) {
            Text(
                text = value,
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.ExtraBold,
                color = Color.White
            )
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = Color.White.copy(alpha = 0.85f),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
private fun PriorityTicketRow(
    ticket: VocTicket,
    onClick: () -> Unit
) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .testTag("priority_ticket_${ticket.id}"),
        shape = RoundedCornerShape(SemexRadius.Card),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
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
                text = ticket.title,
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = "${ticket.channelName} · ${ticket.subCategory} · Folio ${ticket.folio}",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

@Composable
private fun RecentPostRow(post: AreaPost, onClick: () -> Unit) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .testTag("recent_post_${post.id}"),
        shape = RoundedCornerShape(SemexRadius.Card),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Icon(
                imageVector = if (post.hasImage) Icons.Filled.Image else Icons.Filled.Description,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary
            )
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = post.title,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = "${post.channelName} · ${formatShortDate(post.createdAt?.toDate() ?: Date())}",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null)
        }
    }
}

@Composable
private fun HomeTodayMenuCard(
    menu: CafeteriaMenu,
    myRating: Int?,
    isBusy: Boolean,
    onRate: (Int) -> Unit
) {
    Card(
        shape = RoundedCornerShape(SemexRadius.Card),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Surface(
                    color = MaterialTheme.colorScheme.primaryContainer,
                    shape = RoundedCornerShape(SemexRadius.Chip)
                ) {
                    Text(
                        text = menu.mealTypeEnum.label,
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                    )
                }
                if (menu.ratingCount > 0L) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = Icons.Filled.Star,
                            contentDescription = null,
                            tint = Color(0xFFF59E0B),
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(Modifier.width(3.dp))
                        Text(
                            text = "${"%.1f".format(menu.averageRating)} (${menu.ratingCount})",
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }

            Text(
                text = menu.mainDish,
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold
            )
            if (menu.subMenu1.isNotBlank() || menu.subMenu2.isNotBlank()) {
                val subs = listOf(menu.subMenu1, menu.subMenu2).filter { it.isNotBlank() }.joinToString(" · ")
                Text(
                    text = subs,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            if (menu.sideDishes.isNotBlank()) {
                Text(
                    text = menu.sideDishes,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            MenuRatingControl(
                menuId = menu.id,
                dateLabel = menu.dateLabel,
                myRating = myRating,
                isBusy = isBusy,
                onRate = onRate
            )
        }
    }
}

@Composable
private fun AreaGridTile(
    channel: ServiceChannel,
    pendingCount: Int?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val accent = parseAccentColor(channel.accentHex, channel.iconEnum)
    Card(
        modifier = modifier
            .clickable(onClick = onClick)
            .testTag("home_area_card_${channel.id}"),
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
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Surface(
                    color = accent.copy(alpha = 0.14f),
                    shape = RoundedCornerShape(SemexRadius.Control),
                    modifier = Modifier.size(40.dp)
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = channelIconFor(channel.iconEnum),
                            contentDescription = channel.name,
                            tint = accent,
                            modifier = Modifier.size(22.dp)
                        )
                    }
                }
                if (pendingCount != null) {
                    Surface(
                        color = if (pendingCount > 0) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant,
                        shape = RoundedCornerShape(SemexRadius.Chip)
                    ) {
                        Text(
                            text = "$pendingCount pendientes",
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = if (pendingCount > 0) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp)
                        )
                    }
                }
            }
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    text = channel.name,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = channel.subtitle.ifBlank { "Enviar comentario" },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
    }
}
