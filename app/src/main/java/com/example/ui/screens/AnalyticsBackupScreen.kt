package com.example.ui.screens

import android.content.Context
import android.content.Intent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.BarChart
import androidx.compose.material.icons.filled.CleaningServices
import androidx.compose.material.icons.filled.DeleteForever
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.PriorityHigh
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.TableChart
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import com.example.data.AccessProfile
import com.example.data.AreaSummaryRow
import com.example.data.CafeteriaMenu
import com.example.data.DefaultChannels
import com.example.data.HeatMatrixData
import com.example.data.NoticeGroup
import com.example.data.PurgeMode
import com.example.data.RatingTimelinePoint
import com.example.data.ServiceChannel
import com.example.data.TimelineBucket
import com.example.data.TrendDirection
import com.example.data.TrendPeriod
import com.example.data.VocAnalyticsEngine
import com.example.data.VocCsvExporter
import com.example.data.VocStatus
import com.example.data.VocTicket
import com.example.ui.UiState
import com.example.ui.components.EmptyStatePanel
import com.example.ui.components.NoticeEditorDialog
import com.example.ui.components.NoticesCard
import com.example.ui.theme.ChartBlue
import com.example.ui.theme.ChartOrange
import com.example.ui.theme.CobaltPrimary
import com.example.ui.theme.SemexRadius
import com.example.ui.theme.StatusHoldFg
import com.example.ui.theme.StatusResolvedFg
import com.example.ui.theme.StatusReviewFg
import com.example.ui.theme.StatusSubmittedFg
import java.io.File
import java.util.Locale

@Composable
fun AnalyticsBackupScreen(
    accessProfile: AccessProfile,
    managedChannels: List<ServiceChannel>,
    ticketsState: UiState<List<VocTicket>>,
    menusState: UiState<List<CafeteriaMenu>>,
    noticesState: UiState<List<NoticeGroup>>,
    unseenNoticeIds: Set<String>,
    isBusy: Boolean,
    onNoticesSeen: () -> Unit,
    onSendNotice: (
        channels: List<ServiceChannel>,
        title: String,
        body: String,
        linkUrl: String,
        onError: (String) -> Unit,
        onSuccess: () -> Unit
    ) -> Unit,
    onDeleteNotice: (NoticeGroup) -> Unit,
    onOpenLink: (String) -> Unit,
    onPurgeTickets: (PurgeMode) -> Unit,
    onShowMessage: (String) -> Unit
) {
    val context = LocalContext.current
    val allTickets = remember(ticketsState, accessProfile) {
        (ticketsState as? UiState.Success)?.data.orEmpty()
            .filter { accessProfile.administers(it.channelId) }
    }
    val allMenus = remember(menusState) {
        (menusState as? UiState.Success)?.data.orEmpty()
    }

    var selectedPeriod by remember { mutableStateOf(TrendPeriod.WEEKLY_8) }
    var selectedChannelId by remember {
        mutableStateOf(
            if (managedChannels.size == 1) managedChannels.first().id else null
        )
    }

    // If user manages only one area, automatically preselect it
    LaunchedEffect(managedChannels) {
        if (managedChannels.size == 1) {
            selectedChannelId = managedChannels.first().id
        } else if (selectedChannelId != null && managedChannels.none { it.id == selectedChannelId }) {
            selectedChannelId = null
        }
    }

    val summary = remember(allTickets, managedChannels, allMenus, selectedChannelId, selectedPeriod) {
        VocAnalyticsEngine.computeDashboard(
            tickets = allTickets,
            channels = managedChannels,
            cafeteriaMenus = allMenus,
            selectedChannelId = selectedChannelId,
            period = selectedPeriod
        )
    }

    val scopeTickets = remember(allTickets, selectedChannelId) {
        if (selectedChannelId == null) allTickets
        else allTickets.filter { it.channelId == selectedChannelId }
    }
    val scopeAreaName = remember(selectedChannelId, managedChannels) {
        selectedChannelId?.let { id -> managedChannels.firstOrNull { it.id == id }?.name ?: id }
            ?: "todas"
    }
    val showCafeteriaBlocks = remember(selectedChannelId, accessProfile) {
        (selectedChannelId == null && accessProfile.administers(DefaultChannels.CODE_CAFETERIA)) ||
            selectedChannelId == DefaultChannels.CODE_CAFETERIA
    }

    // Pending CSV payload for Storage Access Framework "Guardar"
    var pendingCsvContent by remember { mutableStateOf<String?>(null) }
    val saveCsvLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("text/csv")
    ) { uri ->
        val content = pendingCsvContent
        pendingCsvContent = null
        if (uri != null && content != null) {
            runCatching {
                context.contentResolver.openOutputStream(uri)?.use { out ->
                    out.write(content.toByteArray(Charsets.UTF_8))
                }
            }.onSuccess {
                onShowMessage("Archivo CSV guardado correctamente.")
            }.onFailure {
                onShowMessage("No se pudo guardar el archivo CSV.")
            }
        }
    }

    var pendingPurgeMode by remember { mutableStateOf<PurgeMode?>(null) }
    var showNoticeEditor by remember { mutableStateOf(false) }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        // Header & filters
        item(key = "dash_header") {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "Dashboard",
                    style = MaterialTheme.typography.headlineSmall,
                    fontWeight = FontWeight.ExtraBold
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TrendPeriod.entries.forEach { period ->
                        FilterChip(
                            selected = selectedPeriod == period,
                            onClick = { selectedPeriod = period },
                            label = { Text(period.label) },
                            shape = RoundedCornerShape(SemexRadius.Chip),
                            modifier = Modifier.testTag("dashboard_period_${period.name}")
                        )
                    }
                }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    if (managedChannels.size > 1) {
                        FilterChip(
                            selected = selectedChannelId == null,
                            onClick = { selectedChannelId = null },
                            label = { Text("Todas las áreas") },
                            shape = RoundedCornerShape(SemexRadius.Chip),
                            modifier = Modifier.testTag("dashboard_area_all")
                        )
                    }
                    managedChannels.forEach { ch ->
                        FilterChip(
                            selected = selectedChannelId == ch.id,
                            onClick = { selectedChannelId = ch.id },
                            label = { Text(ch.name) },
                            shape = RoundedCornerShape(SemexRadius.Chip),
                            modifier = Modifier.testTag("dashboard_area_${ch.id}")
                        )
                    }
                }
            }
        }

        item(key = "dash_notices") {
            if (noticesState is UiState.Error) {
                Text(
                    text = "No se pudieron cargar los avisos. ${noticesState.message}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.error
                )
            } else {
                NoticesCard(
                    notices = (noticesState as? UiState.Success)?.data.orEmpty(),
                    isMaster = accessProfile.isMaster,
                    unseenIds = unseenNoticeIds,
                    onSeen = onNoticesSeen,
                    onCreate = { showNoticeEditor = true },
                    onOpenLink = onOpenLink,
                    onDelete = onDeleteNotice
                )
            }
        }

        if (ticketsState is UiState.Loading) {
            item(key = "dash_loading") {
                Box(Modifier.fillMaxWidth().padding(40.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator()
                }
            }
            return@LazyColumn
        }
        if (ticketsState is UiState.Error) {
            item(key = "dash_error") {
                EmptyStatePanel(
                    icon = Icons.Filled.PriorityHigh,
                    title = "No se pudo cargar el dashboard",
                    subtitle = ticketsState.message
                )
            }
            return@LazyColumn
        }

        // KPI Grid
        item(key = "dash_kpis") {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    DashboardKpiCard(
                        title = "VOC del periodo",
                        value = summary.periodTotalCount.toString(),
                        subtitle = "${summary.periodResolvedCount} resueltos (${summary.resolutionRatePercent}%)",
                        accent = CobaltPrimary,
                        modifier = Modifier.weight(1f)
                    )
                    DashboardKpiCard(
                        title = "Sin responder",
                        value = summary.unansweredCount.toString(),
                        subtitle = "${summary.unansweredOver48hCount} de más de 48 h",
                        accent = StatusReviewFg,
                        modifier = Modifier.weight(1f)
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    DashboardKpiCard(
                        title = "1ª respuesta",
                        value = summary.avgFirstReplyHours?.let { formatHoursShort(it) } ?: "—",
                        subtitle = summary.repliedWithin24hPercent?.let { "$it% en menos de 24 h" } ?: "Sin respuestas aún",
                        accent = StatusResolvedFg,
                        modifier = Modifier.weight(1f)
                    )
                    DashboardKpiCard(
                        title = "Críticos abiertos",
                        value = summary.openCriticalCount.toString(),
                        subtitle = "Atención inmediata",
                        accent = StatusHoldFg,
                        modifier = Modifier.weight(1f)
                    )
                }
                if (showCafeteriaBlocks) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        DashboardKpiCard(
                            title = "Menús (promedio)",
                            value = summary.menuAverageRating?.let { "${"%.1f".format(Locale.US, it)} / 5" } ?: "—",
                            subtitle = "Calificación de platillos",
                            accent = ChartBlue,
                            modifier = Modifier.weight(1f)
                        )
                        DashboardKpiCard(
                            title = "VOC (promedio)",
                            value = summary.vocAverageRating?.let { "${"%.1f".format(Locale.US, it)} / 5" } ?: "—",
                            subtitle = "Servicio del comedor",
                            accent = ChartOrange,
                            modifier = Modifier.weight(1f)
                        )
                    }
                }
            }
        }

        // Chart a) VOC recibidos por semana/mes
        item(key = "chart_voc_volume") {
            val chartTitle = if (selectedPeriod == TrendPeriod.WEEKLY_8) {
                "VOC recibidos por semana"
            } else {
                "VOC recibidos por mes"
            }
            VocVolumeChartCard(title = chartTitle, buckets = summary.timelinePoints)
        }

        // Chart b) Calificación promedio (1-5) — solo si aplica (Comedor o VOC con calificación)
        val showRatingChart = showCafeteriaBlocks || summary.ratingTimeline.any { it.vocAverageRating != null }
        if (showRatingChart) {
            item(key = "chart_ratings") {
                RatingDualLineChartCard(
                    points = summary.ratingTimeline,
                    showMenuLine = showCafeteriaBlocks
                )
            }
        }

        // Chart c) Heat matrix
        item(key = "chart_heat_matrix") {
            val matrixTitle = if (selectedChannelId == null) {
                "Mapa de calor por área"
            } else {
                "Mapa de calor por subcategoría"
            }
            HeatMatrixCard(title = matrixTitle, data = summary.heatMatrix)
        }

        // Chart d) Estado actual
        item(key = "chart_status_bar") {
            StatusDistributionCard(distribution = summary.statusDistribution)
        }

        // Chart e) Resumen por área (only when All areas)
        if (selectedChannelId == null && summary.areaSummaries.isNotEmpty()) {
            item(key = "chart_area_summary") {
                AreaSummaryCard(rows = summary.areaSummaries)
            }
        }

        // Chart f) Ranking de menús (cafeteria scope)
        if (showCafeteriaBlocks) {
            item(key = "chart_menu_ranking") {
                MenuRankingCard(
                    topMenus = summary.topRatedMenus,
                    lowestMenus = summary.lowestRatedMenus
                )
            }
        }

        // CSV Export card
        item(key = "csv_export_card") {
            Card(
                shape = RoundedCornerShape(SemexRadius.Card),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Text(
                        text = "Exportar a Excel (CSV)",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = "UTF-8 con BOM compatible con Excel. Los VOC anónimos aparecen como \"Anónimo\" sin correo.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )

                    // VOC CSV row
                    Text(
                        text = "VOC del filtro actual (${scopeTickets.size})",
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.SemiBold
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Button(
                            onClick = {
                                val csv = VocCsvExporter.buildVocCsv(scopeTickets)
                                pendingCsvContent = csv
                                saveCsvLauncher.launch(VocCsvExporter.suggestedVocFileName(scopeAreaName))
                            },
                            shape = RoundedCornerShape(SemexRadius.Control),
                            modifier = Modifier
                                .weight(1f)
                                .testTag("export_voc_save_button")
                        ) {
                            Icon(Icons.Filled.Download, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Guardar")
                        }
                        OutlinedButton(
                            onClick = {
                                val csv = VocCsvExporter.buildVocCsv(scopeTickets)
                                val name = VocCsvExporter.suggestedVocFileName(scopeAreaName)
                                shareCsvFile(context, name, csv, onShowMessage)
                            },
                            shape = RoundedCornerShape(SemexRadius.Control),
                            modifier = Modifier
                                .weight(1f)
                                .testTag("export_voc_share_button")
                        ) {
                            Icon(Icons.Filled.Share, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Compartir")
                        }
                    }

                    if (showCafeteriaBlocks) {
                        HorizontalDivider()
                        Text(
                            text = "Menús del comedor (${allMenus.size})",
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.SemiBold
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            OutlinedButton(
                                onClick = {
                                    val csv = VocCsvExporter.buildMenuCsv(allMenus)
                                    pendingCsvContent = csv
                                    saveCsvLauncher.launch(VocCsvExporter.suggestedMenuFileName())
                                },
                                shape = RoundedCornerShape(SemexRadius.Control),
                                modifier = Modifier
                                    .weight(1f)
                                    .testTag("export_menu_save_button")
                            ) {
                                Icon(Icons.Filled.Download, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Guardar")
                            }
                            OutlinedButton(
                                onClick = {
                                    val csv = VocCsvExporter.buildMenuCsv(allMenus)
                                    val name = VocCsvExporter.suggestedMenuFileName()
                                    shareCsvFile(context, name, csv, onShowMessage)
                                },
                                shape = RoundedCornerShape(SemexRadius.Control),
                                modifier = Modifier
                                    .weight(1f)
                                    .testTag("export_menu_share_button")
                            ) {
                                Icon(Icons.Filled.Share, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Compartir")
                            }
                        }
                    }
                }
            }
        }

        // Master only: Depuración de datos
        if (accessProfile.isMaster) {
            item(key = "master_purge_card") {
                Card(
                    shape = RoundedCornerShape(SemexRadius.Card),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.error.copy(alpha = 0.3f))
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Filled.CleaningServices,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.error
                            )
                            Text(
                                text = "Depuración de datos",
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold
                            )
                        }
                        Text(
                            text = "Te recomendamos exportar un respaldo CSV antes de depurar registros antiguos.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        OutlinedButton(
                            onClick = { pendingPurgeMode = PurgeMode.RESOLVED_ONLY },
                            enabled = !isBusy,
                            shape = RoundedCornerShape(SemexRadius.Control),
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("purge_resolved_button")
                        ) {
                            Text("Depurar VOC resueltos")
                        }
                        OutlinedButton(
                            onClick = { pendingPurgeMode = PurgeMode.OLDER_THAN_60_DAYS },
                            enabled = !isBusy,
                            shape = RoundedCornerShape(SemexRadius.Control),
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("purge_60_days_button")
                        ) {
                            Text("Depurar VOC de más de 60 días")
                        }
                        if (accessProfile.isOwner) {
                            Button(
                                onClick = { pendingPurgeMode = PurgeMode.ALL_VOC },
                                enabled = !isBusy,
                                colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error),
                                shape = RoundedCornerShape(SemexRadius.Control),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("purge_all_voc_button")
                            ) {
                                Icon(Icons.Filled.DeleteForever, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Borrar todos los VOC")
                            }
                        }
                    }
                }
            }
        }

        item { Spacer(Modifier.height(20.dp)) }
    }

    if (showNoticeEditor) {
        NoticeEditorDialog(
            channels = managedChannels.filter { it.active },
            isBusy = isBusy,
            onDismiss = { showNoticeEditor = false },
            onSend = { channels, title, body, linkUrl, onError ->
                onSendNotice(channels, title, body, linkUrl, onError) { showNoticeEditor = false }
            }
        )
    }

    if (pendingPurgeMode != null) {
        val mode = pendingPurgeMode!!
        AlertDialog(
            onDismissRequest = { pendingPurgeMode = null },
            title = { Text(mode.title) },
            text = { Text("${mode.description}\n\nEsta acción no se puede deshacer.") },
            confirmButton = {
                Button(
                    onClick = {
                        pendingPurgeMode = null
                        onPurgeTickets(mode)
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error),
                    modifier = Modifier.testTag("confirm_purge_button")
                ) {
                    Text("Confirmar")
                }
            },
            dismissButton = {
                TextButton(onClick = { pendingPurgeMode = null }) {
                    Text("Cancelar")
                }
            }
        )
    }
}

@Composable
private fun DashboardKpiCard(
    title: String,
    value: String,
    subtitle: String,
    accent: Color,
    modifier: Modifier = Modifier
) {
    Card(
        modifier = modifier,
        shape = RoundedCornerShape(SemexRadius.Card),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            Text(
                text = title,
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = value,
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.ExtraBold,
                color = accent
            )
            Text(
                text = subtitle,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
private fun ChartCardShell(
    title: String,
    showTable: Boolean,
    onToggleTable: () -> Unit,
    toggleTestTag: String,
    content: @Composable () -> Unit
) {
    Card(
        shape = RoundedCornerShape(SemexRadius.Card),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f)
                )
                TextButton(
                    onClick = onToggleTable,
                    modifier = Modifier.testTag(toggleTestTag)
                ) {
                    Icon(
                        imageVector = if (showTable) Icons.Filled.BarChart else Icons.Filled.TableChart,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(Modifier.width(4.dp))
                    Text(if (showTable) "Ver gráfico" else "Ver tabla", style = MaterialTheme.typography.labelMedium)
                }
            }
            content()
        }
    }
}

@Composable
private fun VocVolumeChartCard(title: String, buckets: List<TimelineBucket>) {
    var showTable by remember { mutableStateOf(false) }
    val maxVal = remember(buckets) { (buckets.maxOfOrNull { it.totalCount } ?: 0).coerceAtLeast(1) }

    ChartCardShell(
        title = title,
        showTable = showTable,
        onToggleTable = { showTable = !showTable },
        toggleTestTag = "toggle_table_voc_volume"
    ) {
        if (showTable) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(modifier = Modifier.fillMaxWidth()) {
                    Text("Periodo", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1.4f))
                    Text("Total", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, textAlign = TextAlign.End, modifier = Modifier.weight(1f))
                    Text("Resueltos", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, textAlign = TextAlign.End, modifier = Modifier.weight(1f))
                }
                HorizontalDivider()
                buckets.forEach { b ->
                    Row(modifier = Modifier.fillMaxWidth()) {
                        Text(b.label, style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1.4f))
                        Text("${b.totalCount}", style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.End, modifier = Modifier.weight(1f))
                        Text("${b.resolvedCount}", style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.End, modifier = Modifier.weight(1f))
                    }
                }
            }
        } else {
            // Legend
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                LegendDot(ChartBlue, "Total")
                LegendDot(ChartOrange, "Resueltos")
            }
            Canvas(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(150.dp)
            ) {
                val count = buckets.size.coerceAtLeast(1)
                val slotWidth = size.width / count
                val barWidth = (slotWidth * 0.24f).coerceIn(6f, 22f)
                val gap = 4f
                val chartHeight = size.height - 8f

                // Horizontal subtle gridlines
                for (g in 0..3) {
                    val y = chartHeight * (g / 3f)
                    drawLine(
                        color = Color(0xFFE2E8F0),
                        start = Offset(0f, y),
                        end = Offset(size.width, y),
                        strokeWidth = 1f
                    )
                }

                buckets.forEachIndexed { idx, b ->
                    val centerX = slotWidth * idx + slotWidth / 2f
                    val totalH = (b.totalCount.toFloat() / maxVal.toFloat()) * chartHeight
                    val resH = (b.resolvedCount.toFloat() / maxVal.toFloat()) * chartHeight

                    if (totalH > 0f) {
                        drawRoundRect(
                            color = ChartBlue,
                            topLeft = Offset(centerX - barWidth - gap / 2f, chartHeight - totalH),
                            size = Size(barWidth, totalH),
                            cornerRadius = CornerRadius(4f, 4f)
                        )
                    }
                    if (resH > 0f) {
                        drawRoundRect(
                            color = ChartOrange,
                            topLeft = Offset(centerX + gap / 2f, chartHeight - resH),
                            size = Size(barWidth, resH),
                            cornerRadius = CornerRadius(4f, 4f)
                        )
                    }
                }
            }
            Row(modifier = Modifier.fillMaxWidth()) {
                buckets.forEach { b ->
                    Text(
                        text = b.label,
                        style = MaterialTheme.typography.labelSmall,
                        textAlign = TextAlign.Center,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.weight(1f)
                    )
                }
            }
        }
    }
}

@Composable
private fun RatingDualLineChartCard(
    points: List<RatingTimelinePoint>,
    showMenuLine: Boolean
) {
    var showTable by remember { mutableStateOf(false) }

    ChartCardShell(
        title = "Calificación promedio (1–5)",
        showTable = showTable,
        onToggleTable = { showTable = !showTable },
        toggleTestTag = "toggle_table_ratings"
    ) {
        if (showTable) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(modifier = Modifier.fillMaxWidth()) {
                    Text("Periodo", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1.3f))
                    if (showMenuLine) {
                        Text("Menús", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, textAlign = TextAlign.End, modifier = Modifier.weight(1f))
                    }
                    Text("VOC", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, textAlign = TextAlign.End, modifier = Modifier.weight(1f))
                }
                HorizontalDivider()
                points.forEach { p ->
                    Row(modifier = Modifier.fillMaxWidth()) {
                        Text(p.label, style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1.3f))
                        if (showMenuLine) {
                            Text(
                                text = p.menuAverageRating?.let { "${"%.1f".format(Locale.US, it)} (${p.menuRatingCount})" } ?: "—",
                                style = MaterialTheme.typography.bodySmall,
                                textAlign = TextAlign.End,
                                modifier = Modifier.weight(1f)
                            )
                        }
                        Text(
                            text = p.vocAverageRating?.let { "${"%.1f".format(Locale.US, it)} (${p.vocRatingCount})" } ?: "—",
                            style = MaterialTheme.typography.bodySmall,
                            textAlign = TextAlign.End,
                            modifier = Modifier.weight(1f)
                        )
                    }
                }
            }
        } else {
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                if (showMenuLine) LegendDot(ChartBlue, "Menús")
                LegendDot(ChartOrange, "VOC")
            }
            Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Column(
                    modifier = Modifier.height(140.dp).width(22.dp),
                    verticalArrangement = Arrangement.SpaceBetween
                ) {
                    listOf("5", "4", "3", "2", "1").forEach { tick ->
                        Text(tick, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                Canvas(
                    modifier = Modifier
                        .weight(1f)
                        .height(140.dp)
                ) {
                    val padY = 8f
                    val usableH = size.height - padY * 2
                    val count = points.size.coerceAtLeast(1)
                    val slotW = size.width / count

                    fun yFor(rating: Float): Float {
                        val clamped = rating.coerceIn(1f, 5f)
                        return padY + usableH * (1f - (clamped - 1f) / 4f)
                    }

                    // Fixed 1-5 gridlines
                    for (level in 1..5) {
                        val y = yFor(level.toFloat())
                        drawLine(
                            color = Color(0xFFE2E8F0),
                            start = Offset(0f, y),
                            end = Offset(size.width, y),
                            strokeWidth = 1f
                        )
                    }

                    fun drawSeries(values: List<Float?>, color: Color) {
                        var currentPath: Path? = null
                        values.forEachIndexed { idx, value ->
                            val x = slotW * idx + slotW / 2f
                            if (value == null) {
                                currentPath?.let {
                                    drawPath(it, color = color, style = Stroke(width = 5f, cap = StrokeCap.Round))
                                }
                                currentPath = null
                            } else {
                                val y = yFor(value)
                                if (currentPath == null) {
                                    currentPath = Path().apply { moveTo(x, y) }
                                } else {
                                    currentPath!!.lineTo(x, y)
                                }
                                drawCircle(color = color, radius = 7f, center = Offset(x, y))
                            }
                        }
                        currentPath?.let {
                            drawPath(it, color = color, style = Stroke(width = 5f, cap = StrokeCap.Round))
                        }
                    }

                    if (showMenuLine) {
                        drawSeries(points.map { it.menuAverageRating }, ChartBlue)
                    }
                    drawSeries(points.map { it.vocAverageRating }, ChartOrange)
                }
            }
            Row(modifier = Modifier.fillMaxWidth().padding(start = 22.dp)) {
                points.forEach { p ->
                    Text(
                        text = p.label,
                        style = MaterialTheme.typography.labelSmall,
                        textAlign = TextAlign.Center,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.weight(1f)
                    )
                }
            }
        }
    }
}

@Composable
private fun HeatMatrixCard(title: String, data: HeatMatrixData) {
    var showTable by remember { mutableStateOf(false) }

    ChartCardShell(
        title = title,
        showTable = showTable,
        onToggleTable = { showTable = !showTable },
        toggleTestTag = "toggle_table_heat_matrix"
    ) {
        if (data.rows.isEmpty()) {
            Text(
                text = "Sin datos en este periodo.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        } else if (showTable) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(modifier = Modifier.fillMaxWidth()) {
                    Text("Concepto", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1.8f))
                    Text("Total", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, textAlign = TextAlign.End, modifier = Modifier.weight(0.7f))
                    Text("%", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, textAlign = TextAlign.End, modifier = Modifier.weight(0.6f))
                    Text("★", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, textAlign = TextAlign.End, modifier = Modifier.weight(0.7f))
                    Text("Tend.", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, textAlign = TextAlign.End, modifier = Modifier.weight(0.7f))
                }
                HorizontalDivider()
                data.rows.forEach { row ->
                    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text(row.label, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1.8f))
                        Text("${row.total}", style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.End, modifier = Modifier.weight(0.7f))
                        Text("${row.sharePercent}%", style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.End, modifier = Modifier.weight(0.6f))
                        Text(row.averageRating?.let { "%.1f".format(Locale.US, it) } ?: "—", style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.End, modifier = Modifier.weight(0.7f))
                        Text(
                            text = row.trend.arrow,
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.Bold,
                            color = when (row.trend) {
                                TrendDirection.IMPROVED -> StatusResolvedFg
                                TrendDirection.WORSENED -> StatusHoldFg
                                TrendDirection.STABLE -> MaterialTheme.colorScheme.onSurfaceVariant
                            },
                            textAlign = TextAlign.End,
                            modifier = Modifier.weight(0.7f)
                        )
                    }
                }
            }
        } else {
            val maxCell = data.maxCellValue.coerceAtLeast(1)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        text = "",
                        modifier = Modifier.width(108.dp)
                    )
                    data.periodLabels.forEach { label ->
                        Text(
                            text = label,
                            style = MaterialTheme.typography.labelSmall,
                            textAlign = TextAlign.Center,
                            maxLines = 1,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.width(40.dp)
                        )
                    }
                    Text("Tot", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, modifier = Modifier.width(34.dp))
                    Text("%", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, modifier = Modifier.width(34.dp))
                    Text("★", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, modifier = Modifier.width(34.dp))
                    Text("Tend", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, modifier = Modifier.width(34.dp))
                }

                data.rows.forEach { row ->
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(
                            text = row.label,
                            style = MaterialTheme.typography.labelSmall,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.width(108.dp)
                        )
                        row.counts.forEach { c ->
                            val intensity = (c.toFloat() / maxCell.toFloat()).coerceIn(0f, 1f)
                            val cellBg = if (c == 0) {
                                Color(0xFFF1F5F9)
                            } else {
                                CobaltPrimary.copy(alpha = 0.18f + intensity * 0.78f)
                            }
                            val textColor = if (intensity > 0.55f) Color.White else Color(0xFF0F172A)
                            Box(
                                modifier = Modifier
                                    .width(40.dp)
                                    .height(28.dp)
                                    .clip(RoundedCornerShape(6.dp))
                                    .background(cellBg),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    text = if (c == 0) "·" else c.toString(),
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = if (c > 0) FontWeight.Bold else FontWeight.Normal,
                                    color = textColor
                                )
                            }
                        }
                        Text("${row.total}", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, modifier = Modifier.width(34.dp))
                        Text("${row.sharePercent}%", style = MaterialTheme.typography.labelSmall, textAlign = TextAlign.Center, modifier = Modifier.width(34.dp))
                        Text(row.averageRating?.let { "%.1f".format(Locale.US, it) } ?: "—", style = MaterialTheme.typography.labelSmall, textAlign = TextAlign.Center, modifier = Modifier.width(34.dp))
                        Text(
                            text = row.trend.arrow,
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.Bold,
                            color = when (row.trend) {
                                TrendDirection.IMPROVED -> StatusResolvedFg
                                TrendDirection.WORSENED -> StatusHoldFg
                                TrendDirection.STABLE -> MaterialTheme.colorScheme.onSurfaceVariant
                            },
                            textAlign = TextAlign.Center,
                            modifier = Modifier.width(34.dp)
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun StatusDistributionCard(distribution: Map<VocStatus, Int>) {
    var showTable by remember { mutableStateOf(false) }
    val total = distribution.values.sum().coerceAtLeast(1)

    ChartCardShell(
        title = "Estado actual",
        showTable = showTable,
        onToggleTable = { showTable = !showTable },
        toggleTestTag = "toggle_table_status"
    ) {
        if (showTable) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                VocStatus.entries.forEach { st ->
                    val c = distribution[st] ?: 0
                    val pct = if (distribution.values.sum() == 0) 0 else (c * 100) / total
                    Row(modifier = Modifier.fillMaxWidth()) {
                        Text(st.label, style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1.5f))
                        Text("$c", style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.End, modifier = Modifier.weight(0.8f))
                        Text("$pct%", style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.End, modifier = Modifier.weight(0.8f))
                    }
                }
            }
        } else {
            val statusColors = mapOf(
                VocStatus.SUBMITTED to StatusSubmittedFg,
                VocStatus.IN_REVIEW to StatusReviewFg,
                VocStatus.HOLD to StatusHoldFg,
                VocStatus.RESOLVED to StatusResolvedFg
            )
            if (distribution.values.sum() == 0) {
                Text("Sin VOC registrados.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            } else {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(22.dp)
                        .clip(RoundedCornerShape(SemexRadius.Chip))
                ) {
                    VocStatus.entries.forEach { st ->
                        val c = distribution[st] ?: 0
                        if (c > 0) {
                            Box(
                                modifier = Modifier
                                    .weight(c.toFloat())
                                    .fillMaxHeight()
                                    .background(statusColors[st] ?: CobaltPrimary)
                            )
                        }
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    VocStatus.entries.forEach { st ->
                        val c = distribution[st] ?: 0
                        LegendDot(statusColors[st] ?: CobaltPrimary, "${st.label}: $c")
                    }
                }
            }
        }
    }
}

@Composable
private fun AreaSummaryCard(rows: List<AreaSummaryRow>) {
    var showTable by remember { mutableStateOf(false) }

    ChartCardShell(
        title = "Resumen por área",
        showTable = showTable,
        onToggleTable = { showTable = !showTable },
        toggleTestTag = "toggle_table_area_summary"
    ) {
        if (showTable) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(modifier = Modifier.fillMaxWidth()) {
                    Text("Área", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1.6f))
                    Text("Tot", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, textAlign = TextAlign.End, modifier = Modifier.weight(0.6f))
                    Text("Ab.", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, textAlign = TextAlign.End, modifier = Modifier.weight(0.6f))
                    Text("S/R", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, textAlign = TextAlign.End, modifier = Modifier.weight(0.6f))
                    Text("1ª resp", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, textAlign = TextAlign.End, modifier = Modifier.weight(0.8f))
                }
                HorizontalDivider()
                rows.forEach { r ->
                    Row(modifier = Modifier.fillMaxWidth()) {
                        Text(r.channelName, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1.6f))
                        Text("${r.total}", style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.End, modifier = Modifier.weight(0.6f))
                        Text("${r.open}", style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.End, modifier = Modifier.weight(0.6f))
                        Text("${r.unanswered}", style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.End, modifier = Modifier.weight(0.6f))
                        Text(r.avgFirstReplyHours?.let { formatHoursShort(it) } ?: "—", style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.End, modifier = Modifier.weight(0.8f))
                    }
                }
            }
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                val maxTotal = (rows.maxOfOrNull { it.total } ?: 0).coerceAtLeast(1)
                rows.forEach { r ->
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(r.channelName, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
                            Text(
                                text = "Total ${r.total} · Abiertos ${r.open} · Sin resp. ${r.unanswered} · ${r.avgFirstReplyHours?.let { formatHoursShort(it) } ?: "—"}",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(8.dp)
                                .clip(RoundedCornerShape(4.dp))
                                .background(MaterialTheme.colorScheme.surfaceVariant)
                        ) {
                            val ratio = (r.total.toFloat() / maxTotal.toFloat()).coerceIn(0f, 1f)
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth(ratio)
                                    .fillMaxHeight()
                                    .background(ChartBlue)
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun MenuRankingCard(
    topMenus: List<CafeteriaMenu>,
    lowestMenus: List<CafeteriaMenu>
) {
    var showTable by remember { mutableStateOf(false) }

    ChartCardShell(
        title = "Ranking de menús",
        showTable = showTable,
        onToggleTable = { showTable = !showTable },
        toggleTestTag = "toggle_table_menu_ranking"
    ) {
        if (topMenus.isEmpty() && lowestMenus.isEmpty()) {
            Text(
                text = "Se requieren al menos 3 calificaciones por menú (últimos 200 días) para mostrar el ranking.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        } else if (showTable) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Mejor calificados", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = StatusResolvedFg)
                topMenus.forEach { m ->
                    Row(modifier = Modifier.fillMaxWidth()) {
                        Text("${m.mainDish} (${m.dateLabel})", style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1.8f))
                        Text("${"%.1f".format(Locale.US, m.averageRating)} / 5 (${m.ratingCount})", style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.End, modifier = Modifier.weight(1f))
                    }
                }
                HorizontalDivider()
                Text("Por mejorar", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = StatusHoldFg)
                lowestMenus.forEach { m ->
                    Row(modifier = Modifier.fillMaxWidth()) {
                        Text("${m.mainDish} (${m.dateLabel})", style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1.8f))
                        Text("${"%.1f".format(Locale.US, m.averageRating)} / 5 (${m.ratingCount})", style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.End, modifier = Modifier.weight(1f))
                    }
                }
            }
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Mejor calificados", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = StatusResolvedFg)
                topMenus.forEach { m -> MenuRankBarRow(menu = m, barColor = StatusResolvedFg) }
                HorizontalDivider()
                Text("Por mejorar", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = StatusHoldFg)
                lowestMenus.forEach { m -> MenuRankBarRow(menu = m, barColor = StatusHoldFg) }
            }
        }
    }
}

@Composable
private fun MenuRankBarRow(menu: CafeteriaMenu, barColor: Color) {
    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = "${menu.mainDish} · ${menu.dateLabel}",
                style = MaterialTheme.typography.bodySmall,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f)
            )
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Filled.Star, contentDescription = null, tint = Color(0xFFF59E0B), modifier = Modifier.size(14.dp))
                Spacer(Modifier.width(2.dp))
                Text(
                    text = "${"%.1f".format(Locale.US, menu.averageRating)} (${menu.ratingCount})",
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.Bold
                )
            }
        }
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(6.dp)
                .clip(RoundedCornerShape(3.dp))
                .background(MaterialTheme.colorScheme.surfaceVariant)
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth((menu.averageRating / 5f).coerceIn(0f, 1f))
                    .fillMaxHeight()
                    .background(barColor)
            )
        }
    }
}

@Composable
private fun LegendDot(color: Color, label: String) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        Box(
            modifier = Modifier
                .size(10.dp)
                .clip(CircleShape)
                .background(color)
        )
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
    }
}

private fun formatHoursShort(hours: Double): String {
    return if (hours < 24.0) "${"%.1f".format(Locale.US, hours)} h"
    else "${"%.1f".format(Locale.US, hours / 24.0)} d"
}

private fun shareCsvFile(
    context: Context,
    fileName: String,
    csvContent: String,
    onFeedback: (String) -> Unit
) {
    runCatching {
        val dir = File(context.cacheDir, "exports").apply { mkdirs() }
        val file = File(dir, fileName)
        file.writeText(csvContent, Charsets.UTF_8)
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/csv"
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_SUBJECT, fileName)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(intent, "Compartir CSV"))
    }.onFailure {
        onFeedback("No se pudo compartir el archivo CSV.")
    }
}
