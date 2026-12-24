package com.example.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.EditNote
import androidx.compose.material.icons.filled.Inbox
import androidx.compose.material.icons.filled.Restaurant
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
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
import com.example.data.AreaPost
import com.example.data.CafeteriaMenu
import com.example.data.DefaultChannels
import com.example.data.MealType
import com.example.data.ServiceChannel
import com.example.data.ValidationResult
import com.example.data.VocAnalyticsEngine
import com.example.data.VocTicket
import com.example.data.VocUrgency
import com.example.data.VocValidator
import com.example.ui.PostImage
import com.example.ui.UiState
import com.example.ui.components.EmptyStatePanel
import com.example.ui.components.MenuRatingControl
import com.example.ui.components.areaPostsSection
import com.example.ui.components.parseAccentColor
import com.example.ui.theme.SemexRadius
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CafeteriaScreen(
    channel: ServiceChannel,
    accessProfile: AccessProfile,
    ticketsState: UiState<List<VocTicket>>,
    menusState: UiState<List<CafeteriaMenu>>,
    myMenuRatings: Map<String, Int>,
    posts: List<AreaPost>,
    postImages: Map<String, PostImage>,
    isBusy: Boolean,
    onBack: () -> Unit,
    onOpenNewCafeteriaVoc: () -> Unit,
    onOpenAreaInBandeja: () -> Unit,
    onRateMenu: (CafeteriaMenu, Int) -> Unit,
    onAddMenu: (dateLabel: String, mealType: MealType, mainDish: String, subMenu1: String, subMenu2: String, sideDishes: String) -> Unit,
    onUpdateMenu: (menuId: String, dateLabel: String, mealType: MealType, mainDish: String, subMenu1: String, subMenu2: String, sideDishes: String) -> Unit,
    onDeleteMenu: (String) -> Unit,
    postActions: AreaPostActions
) {
    BackHandler { onBack() }

    val canManageCafeteria = accessProfile.canManageMenus()
    val accent = parseAccentColor(channel.accentHex, channel.iconEnum)

    val cafeteriaTickets = remember(ticketsState) {
        (ticketsState as? UiState.Success)?.data.orEmpty()
            .filter { it.channelId == DefaultChannels.CODE_CAFETERIA }
    }

    val todayKey = remember { VocAnalyticsEngine.formatDayKey(System.currentTimeMillis()) }
    val groupedMenus = remember(menusState, todayKey) {
        val list = (menusState as? UiState.Success)?.data.orEmpty()
        val byDay = list.groupBy { it.dateLabel }
        val todayAndFuture = byDay.keys.filter { it >= todayKey }.sorted()
        val pastDays = byDay.keys.filter { it < todayKey }.sortedDescending()
        (todayAndFuture + pastDays).map { day ->
            day to byDay[day].orEmpty().sortedBy { it.mealTypeEnum.ordinal }
        }
    }

    val postDialogs = rememberAreaPostDialogs()
    var editorDialogMenu by remember { mutableStateOf<CafeteriaMenu?>(null) }
    var showCreateDialog by remember { mutableStateOf(false) }
    var deleteConfirmMenu by remember { mutableStateOf<CafeteriaMenu?>(null) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(
                            text = channel.name,
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = channel.subtitle.ifBlank { "Menú diario y comentarios del comedor" },
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                },
                navigationIcon = {
                    IconButton(
                        onClick = onBack,
                        modifier = Modifier.testTag("cafeteria_back_button")
                    ) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Volver")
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
            // Header card of the area
            item(key = "cafeteria_header") {
                Card(
                    shape = RoundedCornerShape(SemexRadius.Panel),
                    colors = CardDefaults.cardColors(containerColor = accent.copy(alpha = 0.12f)),
                    border = BorderStroke(1.dp, accent.copy(alpha = 0.25f))
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(16.dp),
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Surface(
                            color = accent,
                            shape = RoundedCornerShape(SemexRadius.Control),
                            modifier = Modifier.size(46.dp)
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    imageVector = Icons.Filled.Restaurant,
                                    contentDescription = null,
                                    tint = Color.White,
                                    modifier = Modifier.size(24.dp)
                                )
                            }
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = channel.name,
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.ExtraBold,
                                color = accent
                            )
                            Text(
                                text = "Consulta el menú de la semana, califica tus alimentos o envía un VOC al equipo del comedor.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            }

            // "Área a tu cargo" card for Master or Comedor admin
            if (canManageCafeteria) {
                item(key = "cafeteria_managed_card") {
                    ManagedAreaCard(tickets = cafeteriaTickets, onOpenInBandeja = onOpenAreaInBandeja)
                }
            }

            // Submit VOC del comedor button
            item(key = "cafeteria_submit_voc_cta") {
                Button(
                    onClick = onOpenNewCafeteriaVoc,
                    shape = RoundedCornerShape(SemexRadius.Control),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(50.dp)
                        .testTag("cafeteria_new_voc_button")
                ) {
                    Icon(Icons.Filled.EditNote, contentDescription = null, modifier = Modifier.size(20.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Enviar VOC del comedor", style = MaterialTheme.typography.labelLarge)
                }
            }

            // Menú en imagen, avisos y documentos del comedor
            if (posts.isNotEmpty() || canManageCafeteria) {
                areaPostsSection(
                    posts = posts,
                    postImages = postImages,
                    canManage = canManageCafeteria,
                    emptyText = "Publica aquí el menú de la semana en imagen (JPG) o un enlace a PDF.",
                    onPublish = postDialogs::startPublishing,
                    onRequestImage = postActions.onRequestImage,
                    onOpenImage = postDialogs::openImage,
                    onOpenLink = postActions.onOpenLink,
                    onDelete = postDialogs::askDelete
                )
            }

            // Section "Menú" + "Agregar" button for managers
            item(key = "menu_section_header") {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "Menú",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.ExtraBold
                    )
                    if (canManageCafeteria) {
                        Button(
                            onClick = { showCreateDialog = true },
                            shape = RoundedCornerShape(SemexRadius.Control),
                            modifier = Modifier.testTag("add_cafeteria_menu_button")
                        ) {
                            Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Agregar")
                        }
                    }
                }
            }

            when (menusState) {
                is UiState.Loading -> {
                    item(key = "menu_loading") {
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
                    item(key = "menu_error") {
                        EmptyStatePanel(
                            icon = Icons.Filled.Restaurant,
                            title = "No se pudo cargar el menú",
                            subtitle = menusState.message
                        )
                    }
                }
                is UiState.Success -> {
                    if (groupedMenus.isEmpty()) {
                        item(key = "menu_empty") {
                            EmptyStatePanel(
                                icon = Icons.Filled.Restaurant,
                                title = "Sin menús publicados",
                                subtitle = if (canManageCafeteria) {
                                    "Toca \"Agregar\" para publicar el menú de Comida o Turno nocturno."
                                } else {
                                    "El equipo del comedor aún no publica menús para estos días."
                                }
                            )
                        }
                    } else {
                        groupedMenus.forEach { (dayKey, dayMenus) ->
                            item(key = "day_header_$dayKey") {
                                Text(
                                    text = formatDayGroupLabel(dayKey, todayKey),
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = if (dayKey == todayKey) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(top = 4.dp)
                                )
                            }
                            items(dayMenus, key = { it.id }) { menu ->
                                CafeteriaMenuDetailCard(
                                    menu = menu,
                                    myRating = myMenuRatings[menu.id],
                                    canManage = canManageCafeteria,
                                    isBusy = isBusy,
                                    onRate = { stars -> onRateMenu(menu, stars) },
                                    onEdit = { editorDialogMenu = menu },
                                    onDelete = { deleteConfirmMenu = menu }
                                )
                            }
                        }
                    }
                }
            }

            item { Spacer(Modifier.height(20.dp)) }
        }
    }

    AreaPostDialogs(postDialogs, channel, postImages, isBusy, postActions)

    if (showCreateDialog && canManageCafeteria) {
        MenuEditorDialog(
            existing = null,
            onDismiss = { showCreateDialog = false },
            onSave = { dateLabel, mealType, mainDish, sub1, sub2, sides ->
                onAddMenu(dateLabel, mealType, mainDish, sub1, sub2, sides)
                showCreateDialog = false
            }
        )
    }

    if (editorDialogMenu != null && canManageCafeteria) {
        val target = editorDialogMenu!!
        MenuEditorDialog(
            existing = target,
            onDismiss = { editorDialogMenu = null },
            onSave = { dateLabel, mealType, mainDish, sub1, sub2, sides ->
                onUpdateMenu(target.id, dateLabel, mealType, mainDish, sub1, sub2, sides)
                editorDialogMenu = null
            }
        )
    }

    if (deleteConfirmMenu != null && canManageCafeteria) {
        val target = deleteConfirmMenu!!
        AlertDialog(
            onDismissRequest = { deleteConfirmMenu = null },
            title = { Text("Eliminar menú") },
            text = { Text("¿Seguro que deseas eliminar \"${target.mainDish}\" (${target.dateLabel})?") },
            confirmButton = {
                Button(
                    onClick = {
                        onDeleteMenu(target.id)
                        deleteConfirmMenu = null
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error)
                ) {
                    Text("Eliminar")
                }
            },
            dismissButton = {
                TextButton(onClick = { deleteConfirmMenu = null }) {
                    Text("Cancelar")
                }
            }
        )
    }
}

/** Pendientes del área y acceso a su bandeja; solo para quien la administra. */
@Composable
internal fun ManagedAreaCard(tickets: List<VocTicket>, onOpenInBandeja: () -> Unit) {
    Card(
        shape = RoundedCornerShape(SemexRadius.Card),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.35f))
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text(
                text = "Área a tu cargo",
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.primary
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                SmallCountPill("Pendientes", tickets.count { it.isOpen }, Modifier.weight(1f))
                SmallCountPill("Sin responder", tickets.count { it.isUnanswered }, Modifier.weight(1f))
                SmallCountPill("Críticos", tickets.count { it.isOpen && it.urgencyEnum == VocUrgency.CRITICAL }, Modifier.weight(1f))
            }
            OutlinedButton(
                onClick = onOpenInBandeja,
                shape = RoundedCornerShape(SemexRadius.Control),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("open_area_bandeja_button")
            ) {
                Icon(Icons.Filled.Inbox, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text("Ver VOC de esta área en la bandeja")
            }
        }
    }
}

@Composable
private fun SmallCountPill(label: String, count: Int, modifier: Modifier = Modifier) {
    Surface(
        color = MaterialTheme.colorScheme.surfaceVariant,
        shape = RoundedCornerShape(SemexRadius.Control),
        modifier = modifier
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(
                text = count.toString(),
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.ExtraBold
            )
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

@Composable
private fun CafeteriaMenuDetailCard(
    menu: CafeteriaMenu,
    myRating: Int?,
    canManage: Boolean,
    isBusy: Boolean,
    onRate: (Int) -> Unit,
    onEdit: () -> Unit,
    onDelete: () -> Unit
) {
    Card(
        shape = RoundedCornerShape(SemexRadius.Card),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        modifier = Modifier.testTag("cafeteria_menu_card_${menu.id}")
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
                Row(verticalAlignment = Alignment.CenterVertically) {
                    if (menu.ratingCount > 0L) {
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
                    } else {
                        Text(
                            text = "Sin calificaciones",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    if (canManage) {
                        IconButton(
                            onClick = onEdit,
                            modifier = Modifier.size(36.dp).testTag("edit_menu_${menu.id}")
                        ) {
                            Icon(Icons.Filled.Edit, contentDescription = "Editar menú", modifier = Modifier.size(18.dp))
                        }
                        IconButton(
                            onClick = onDelete,
                            modifier = Modifier.size(36.dp).testTag("delete_menu_${menu.id}")
                        ) {
                            Icon(
                                Icons.Filled.Delete,
                                contentDescription = "Eliminar menú",
                                tint = MaterialTheme.colorScheme.error,
                                modifier = Modifier.size(18.dp)
                            )
                        }
                    }
                }
            }

            Text(
                text = menu.mainDish,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold
            )

            if (menu.subMenu1.isNotBlank()) {
                Text(
                    text = "Submenú 1: ${menu.subMenu1}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurface
                )
            }
            if (menu.subMenu2.isNotBlank()) {
                Text(
                    text = "Submenú 2: ${menu.subMenu2}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurface
                )
            }
            if (menu.sideDishes.isNotBlank()) {
                Text(
                    text = "Acompañamientos: ${menu.sideDishes}",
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
private fun MenuEditorDialog(
    existing: CafeteriaMenu?,
    onDismiss: () -> Unit,
    onSave: (
        dateLabel: String,
        mealType: MealType,
        mainDish: String,
        subMenu1: String,
        subMenu2: String,
        sideDishes: String
    ) -> Unit
) {
    val todayMillis = remember { System.currentTimeMillis() }
    val todayKey = remember(todayMillis) { VocAnalyticsEngine.formatDayKey(todayMillis) }
    val dateOptions = remember(todayMillis) {
        (-1..13).map { offset ->
            val key = VocAnalyticsEngine.addDaysToDayKey(todayMillis, offset)
            key to formatDayGroupLabel(key, todayKey)
        }
    }

    var dateLabel by remember { mutableStateOf(existing?.dateLabel ?: todayKey) }
    var mealType by remember {
        mutableStateOf(
            if (existing?.mealTypeEnum == MealType.LATE_NIGHT) MealType.LATE_NIGHT else MealType.LUNCH
        )
    }
    var mainDish by remember { mutableStateOf(existing?.mainDish ?: "") }
    var subMenu1 by remember { mutableStateOf(existing?.subMenu1 ?: "") }
    var subMenu2 by remember { mutableStateOf(existing?.subMenu2 ?: "") }
    var sideDishes by remember { mutableStateOf(existing?.sideDishes ?: "") }
    var errorText by remember { mutableStateOf<String?>(null) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (existing == null) "Agregar menú" else "Editar menú") },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text(
                    text = "Fecha",
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.Bold
                )
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    dateOptions.forEach { (key, label) ->
                        FilterChip(
                            selected = dateLabel == key,
                            onClick = { dateLabel = key; errorText = null },
                            label = { Text(label) },
                            shape = RoundedCornerShape(SemexRadius.Chip)
                        )
                    }
                }

                Text(
                    text = "Turno",
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.Bold
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(MealType.LUNCH, MealType.LATE_NIGHT).forEach { option ->
                        FilterChip(
                            selected = mealType == option,
                            onClick = { mealType = option },
                            label = { Text(option.label) },
                            shape = RoundedCornerShape(SemexRadius.Chip)
                        )
                    }
                }

                OutlinedTextField(
                    value = mainDish,
                    onValueChange = { mainDish = it.take(80); errorText = null },
                    label = { Text("Plato principal *") },
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("menu_main_dish_input")
                )
                OutlinedTextField(
                    value = subMenu1,
                    onValueChange = { subMenu1 = it.take(80) },
                    label = { Text("Submenú 1 (opcional)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = subMenu2,
                    onValueChange = { subMenu2 = it.take(80) },
                    label = { Text("Submenú 2 (opcional)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = sideDishes,
                    onValueChange = { sideDishes = it.take(250) },
                    label = { Text("Acompañamientos") },
                    maxLines = 3,
                    modifier = Modifier.fillMaxWidth()
                )

                if (errorText != null) {
                    Text(
                        text = errorText!!,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.error
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val v = VocValidator.validateCafeteriaMenuInput(dateLabel, mealType, mainDish, subMenu1, subMenu2, sideDishes)
                    if (v is ValidationResult.Invalid) {
                        errorText = v.message
                        return@Button
                    }
                    onSave(dateLabel, mealType, mainDish, subMenu1, subMenu2, sideDishes)
                },
                modifier = Modifier.testTag("save_menu_button")
            ) {
                Text("Guardar")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancelar")
            }
        }
    )
}

internal fun formatDayGroupLabel(dayKey: String, todayKey: String): String {
    val parser = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { isLenient = false }
    val date = runCatching { parser.parse(dayKey) }.getOrNull() ?: return dayKey
    val dm = SimpleDateFormat("dd/MM", Locale("es", "MX")).format(date)

    val tomorrowKey = VocAnalyticsEngine.addDaysToDayKey(
        parser.parse(todayKey)?.time ?: System.currentTimeMillis(),
        1
    )
    val yesterdayKey = VocAnalyticsEngine.addDaysToDayKey(
        parser.parse(todayKey)?.time ?: System.currentTimeMillis(),
        -1
    )
    return when (dayKey) {
        todayKey -> "Hoy $dm"
        tomorrowKey -> "Mañana $dm"
        yesterdayKey -> "Ayer $dm"
        else -> {
            val cal = Calendar.getInstance().apply { time = date }
            val dow = when (cal.get(Calendar.DAY_OF_WEEK)) {
                Calendar.MONDAY -> "Lun"
                Calendar.TUESDAY -> "Mar"
                Calendar.WEDNESDAY -> "Mié"
                Calendar.THURSDAY -> "Jue"
                Calendar.FRIDAY -> "Vie"
                Calendar.SATURDAY -> "Sáb"
                else -> "Dom"
            }
            "$dow $dm"
        }
    }
}
