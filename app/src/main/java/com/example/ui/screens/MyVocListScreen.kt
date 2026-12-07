package com.example.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.FilterAltOff
import androidx.compose.material.icons.filled.Forum
import androidx.compose.material.icons.filled.Inbox
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.SwapVert
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.data.AccessProfile
import com.example.data.ServiceChannel
import com.example.data.VocStatus
import com.example.data.VocTicket
import com.example.data.VocUrgency
import com.example.ui.BandejaSortOrder
import com.example.ui.BandejaStatusFilter
import com.example.ui.UiState
import com.example.ui.components.EmptyStatePanel
import com.example.ui.components.VocTicketCard
import com.example.ui.theme.SemexRadius

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EmployeeRepliesScreen(
    repliedTickets: List<VocTicket>,
    seenReplyCounts: Map<String, Long>,
    onOpenTicket: (VocTicket) -> Unit,
    onBack: (() -> Unit)? = null
) {
    if (onBack != null) {
        BackHandler { onBack() }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(
                            text = "Mis respuestas",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "Respuestas oficiales a tus VOC",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                },
                navigationIcon = {
                    if (onBack != null) {
                        IconButton(onClick = onBack) {
                            Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Volver")
                        }
                    }
                }
            )
        }
    ) { innerPadding ->
        if (repliedTickets.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(MaterialTheme.colorScheme.background)
                    .padding(innerPadding)
                    .padding(20.dp),
                contentAlignment = Alignment.Center
            ) {
                EmptyStatePanel(
                    icon = Icons.Filled.Forum,
                    title = "Aún no tienes respuestas",
                    subtitle = "Cuando el área responsable responda a uno de tus VOC, aparecerá aquí."
                )
            }
        } else {
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .background(MaterialTheme.colorScheme.background)
                    .padding(innerPadding),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                item(key = "replies_privacy_banner") {
                    Surface(
                        color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f),
                        shape = RoundedCornerShape(SemexRadius.Control)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(12.dp),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(Icons.Filled.Lock, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
                            Text(
                                text = "Solo tú puedes ver las respuestas oficiales a tus VOC.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onPrimaryContainer
                            )
                        }
                    }
                }
                items(repliedTickets, key = { it.id }) { ticket ->
                    val isUnread = ticket.commentCount > (seenReplyCounts[ticket.id] ?: 0L)
                    VocTicketCard(
                        ticket = ticket,
                        hasUnreadBadge = isUnread,
                        onClick = { onOpenTicket(ticket) }
                    )
                }
                item { Spacer(Modifier.height(16.dp)) }
            }
        }
    }
}

@Composable
fun AdminBandejaScreen(
    accessProfile: AccessProfile,
    managedChannels: List<ServiceChannel>,
    ticketsState: UiState<List<VocTicket>>,
    searchQuery: String,
    selectedChannelId: String?,
    statusFilter: BandejaStatusFilter,
    onlyCritical: Boolean,
    sortOrder: BandejaSortOrder,
    onSearchChange: (String) -> Unit,
    onChannelFilterChange: (String?) -> Unit,
    onStatusFilterChange: (BandejaStatusFilter) -> Unit,
    onOnlyCriticalChange: (Boolean) -> Unit,
    onSortOrderToggle: () -> Unit,
    onClearFilters: () -> Unit,
    onOpenTicket: (VocTicket) -> Unit
) {
    val allScopedTickets = remember(ticketsState, accessProfile) {
        (ticketsState as? UiState.Success)?.data.orEmpty()
            .filter { accessProfile.administers(it.channelId) }
    }

    val channelScoped = remember(allScopedTickets, selectedChannelId) {
        if (selectedChannelId == null) allScopedTickets
        else allScopedTickets.filter { it.channelId == selectedChannelId }
    }

    val countAll = channelScoped.size
    val countUnanswered = remember(channelScoped) { channelScoped.count { it.isUnanswered } }
    val countPending = remember(channelScoped) { channelScoped.count { it.isOpen } }
    val countResolved = remember(channelScoped) { channelScoped.count { it.statusEnum == VocStatus.RESOLVED } }

    val filteredTickets = remember(
        channelScoped,
        searchQuery,
        statusFilter,
        onlyCritical,
        sortOrder
    ) {
        val q = searchQuery.trim().lowercase()
        val matching = channelScoped.filter { t ->
            val statusOk = when (statusFilter) {
                BandejaStatusFilter.ALL -> true
                BandejaStatusFilter.UNANSWERED -> t.isUnanswered
                BandejaStatusFilter.PENDING -> t.isOpen
                BandejaStatusFilter.RESOLVED -> t.statusEnum == VocStatus.RESOLVED
            }
            val criticalOk = !onlyCritical || t.urgencyEnum == VocUrgency.CRITICAL
            val queryOk = if (q.isEmpty()) true else {
                val baseMatch = t.title.lowercase().contains(q) ||
                    t.content.lowercase().contains(q) ||
                    t.folio.lowercase().contains(q) ||
                    t.subCategory.lowercase().contains(q) ||
                    t.locationOrMeta.lowercase().contains(q)
                // Never match the name of anonymous VOCs
                val authorMatch = !t.anonymousRequested && t.authorName.lowercase().contains(q)
                baseMatch || authorMatch
            }
            statusOk && criticalOk && queryOk
        }
        when (sortOrder) {
            BandejaSortOrder.NEWEST ->
                matching.sortedByDescending { it.createdAt?.seconds ?: 0L }
            BandejaSortOrder.OLDEST_PENDING ->
                matching.sortedWith(
                    compareBy<VocTicket> { if (it.isOpen) 0 else 1 }
                        .thenBy { if (it.isUnanswered) 0 else 1 }
                        .thenBy { it.createdAt?.seconds ?: Long.MAX_VALUE }
                )
        }
    }

    val hasActiveFilters = searchQuery.isNotBlank() ||
        selectedChannelId != null ||
        statusFilter != BandejaStatusFilter.PENDING ||
        onlyCritical ||
        sortOrder != BandejaSortOrder.NEWEST

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Bandeja",
                    style = MaterialTheme.typography.headlineSmall,
                    fontWeight = FontWeight.ExtraBold
                )
                TextButton(
                    onClick = onSortOrderToggle,
                    modifier = Modifier.testTag("bandeja_sort_toggle")
                ) {
                    Icon(Icons.Filled.SwapVert, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(4.dp))
                    Text(sortOrder.label, style = MaterialTheme.typography.labelMedium)
                }
            }

            OutlinedTextField(
                value = searchQuery,
                onValueChange = onSearchChange,
                placeholder = { Text("Buscar por título, detalle, folio o nombre") },
                leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null) },
                trailingIcon = {
                    if (searchQuery.isNotEmpty()) {
                        IconButton(onClick = { onSearchChange("") }) {
                            Icon(Icons.Filled.Close, contentDescription = "Borrar búsqueda")
                        }
                    }
                },
                singleLine = true,
                shape = RoundedCornerShape(SemexRadius.Control),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("bandeja_search_input")
            )

            // Area chips (only my areas)
            if (managedChannels.size > 1) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    FilterChip(
                        selected = selectedChannelId == null,
                        onClick = { onChannelFilterChange(null) },
                        label = { Text("Todas las áreas") },
                        shape = RoundedCornerShape(SemexRadius.Chip)
                    )
                    managedChannels.forEach { ch ->
                        FilterChip(
                            selected = selectedChannelId == ch.id,
                            onClick = { onChannelFilterChange(ch.id) },
                            label = { Text(ch.name) },
                            shape = RoundedCornerShape(SemexRadius.Chip),
                            modifier = Modifier.testTag("bandeja_area_chip_${ch.id}")
                        )
                    }
                }
            }

            // Status chips with counts + "Solo críticos"
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                FilterChip(
                    selected = statusFilter == BandejaStatusFilter.ALL,
                    onClick = { onStatusFilterChange(BandejaStatusFilter.ALL) },
                    label = { Text("Todos ($countAll)") },
                    shape = RoundedCornerShape(SemexRadius.Chip),
                    modifier = Modifier.testTag("bandeja_status_all")
                )
                FilterChip(
                    selected = statusFilter == BandejaStatusFilter.UNANSWERED,
                    onClick = { onStatusFilterChange(BandejaStatusFilter.UNANSWERED) },
                    label = { Text("Sin responder ($countUnanswered)") },
                    shape = RoundedCornerShape(SemexRadius.Chip),
                    modifier = Modifier.testTag("bandeja_status_unanswered")
                )
                FilterChip(
                    selected = statusFilter == BandejaStatusFilter.PENDING,
                    onClick = { onStatusFilterChange(BandejaStatusFilter.PENDING) },
                    label = { Text("Pendientes ($countPending)") },
                    shape = RoundedCornerShape(SemexRadius.Chip),
                    modifier = Modifier.testTag("bandeja_status_pending")
                )
                FilterChip(
                    selected = statusFilter == BandejaStatusFilter.RESOLVED,
                    onClick = { onStatusFilterChange(BandejaStatusFilter.RESOLVED) },
                    label = { Text("Resueltos ($countResolved)") },
                    shape = RoundedCornerShape(SemexRadius.Chip),
                    modifier = Modifier.testTag("bandeja_status_resolved")
                )
                FilterChip(
                    selected = onlyCritical,
                    onClick = { onOnlyCriticalChange(!onlyCritical) },
                    label = { Text("Solo críticos") },
                    shape = RoundedCornerShape(SemexRadius.Chip),
                    modifier = Modifier.testTag("bandeja_only_critical")
                )
            }

            if (hasActiveFilters) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.End
                ) {
                    TextButton(
                        onClick = onClearFilters,
                        modifier = Modifier.testTag("bandeja_clear_filters")
                    ) {
                        Icon(Icons.Filled.FilterAltOff, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Limpiar filtros")
                    }
                }
            }
        }

        when (ticketsState) {
            is UiState.Loading -> {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator()
                }
            }
            is UiState.Error -> {
                Box(modifier = Modifier.fillMaxSize().padding(20.dp), contentAlignment = Alignment.Center) {
                    EmptyStatePanel(
                        icon = Icons.Filled.Inbox,
                        title = "Error al cargar la bandeja",
                        subtitle = ticketsState.message
                    )
                }
            }
            is UiState.Success -> {
                if (filteredTickets.isEmpty()) {
                    Box(modifier = Modifier.fillMaxSize().padding(20.dp), contentAlignment = Alignment.Center) {
                        EmptyStatePanel(
                            icon = Icons.Filled.Inbox,
                            title = "Sin resultados",
                            subtitle = "No hay VOC que coincidan con los filtros seleccionados.",
                            actionLabel = if (hasActiveFilters) "Limpiar filtros" else null,
                            onAction = if (hasActiveFilters) onClearFilters else null
                        )
                    }
                } else {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        items(filteredTickets, key = { it.id }) { ticket ->
                            VocTicketCard(
                                ticket = ticket,
                                onClick = { onOpenTicket(ticket) }
                            )
                        }
                        item { Spacer(Modifier.height(16.dp)) }
                    }
                }
            }
        }
    }
}
