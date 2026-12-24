package com.example.ui.screens

import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.AddPhotoAlternate
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Button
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
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.example.data.CompressedPhoto
import com.example.data.DailyVocLimit
import com.example.data.DefaultChannels
import com.example.data.MealType
import com.example.data.PhotoCompressor
import com.example.data.ServiceChannel
import com.example.data.ValidationResult
import com.example.data.VocSubmission
import com.example.data.VocTicket
import com.example.data.VocUrgency
import com.example.data.VocValidator
import com.example.ui.components.EmptyStatePanel
import com.example.ui.components.StarRatingSelector
import com.example.ui.components.channelIconFor
import com.example.ui.components.parseAccentColor
import com.example.ui.theme.SemexRadius
import com.example.ui.theme.StatusHoldBg
import com.example.ui.theme.StatusHoldFg
import com.example.ui.theme.StatusResolvedBg
import com.example.ui.theme.StatusResolvedFg
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Calendar

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun VocComposerScreen(
    channel: ServiceChannel,
    dailyLimit: DailyVocLimit,
    defaultAnonymous: Boolean,
    isBusy: Boolean,
    onBack: () -> Unit,
    onGoHome: () -> Unit,
    onGoToReplies: () -> Unit,
    onSubmit: (
        subCategory: String,
        title: String,
        content: String,
        locationOrMeta: String,
        mealType: MealType,
        rating: Int,
        urgency: VocUrgency,
        anonymousRequested: Boolean,
        compressedPhoto: CompressedPhoto?,
        onError: (String) -> Unit,
        onSaved: (VocSubmission) -> Unit
    ) -> Unit
) {
    BackHandler { onBack() }

    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val isCafeteria = channel.id == DefaultChannels.CODE_CAFETERIA
    val accent = parseAccentColor(channel.accentHex, channel.iconEnum)

    // Preselect turno for Comedor by current hour (night shift 20:00..05:59 → LATE_NIGHT, else LUNCH)
    val defaultMealType = remember(isCafeteria) {
        if (!isCafeteria) MealType.NONE
        else {
            val hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
            if (hour >= 20 || hour < 6) MealType.LATE_NIGHT else MealType.LUNCH
        }
    }

    // NO default sub-category selection (required to prevent statistical bias)
    var selectedSubCategory by remember(channel.id) { mutableStateOf("") }
    var selectedMealType by remember(channel.id) { mutableStateOf(defaultMealType) }
    var title by remember { mutableStateOf("") }
    var content by remember { mutableStateOf("") }
    var locationOrMeta by remember { mutableStateOf("") }
    var urgency by remember { mutableStateOf(VocUrgency.NORMAL) }
    // Optional service rating starts at 0 ("Sin calificar")
    var rating by remember { mutableIntStateOf(0) }
    var anonymousRequested by remember(defaultAnonymous) { mutableStateOf(defaultAnonymous) }
    var compressedPhoto by remember { mutableStateOf<CompressedPhoto?>(null) }
    var isCompressingPhoto by remember { mutableStateOf(false) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var submission by remember { mutableStateOf<VocSubmission?>(null) }

    val photoPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri != null) {
            scope.launch {
                isCompressingPhoto = true
                errorMessage = null
                val result = withContext(Dispatchers.IO) {
                    PhotoCompressor.compressFromUri(context, uri)
                }
                result.onSuccess { compressedPhoto = it }
                    .onFailure { errorMessage = it.message ?: "No se pudo procesar la foto." }
                isCompressingPhoto = false
            }
        }
    }

    submission?.let { sent ->
        VocSentConfirmationScreen(
            ticket = sent.ticket,
            queuedOffline = sent.queuedOffline,
            onGoHome = onGoHome,
            onGoToReplies = onGoToReplies
        )
        return
    }

    // Mientras se envía, el límite ya cuenta en el teléfono: no hay que cambiar de pantalla todavía
    if (!isBusy && dailyLimit.isUsedOn(System.currentTimeMillis())) {
        DailyLimitReachedScreen(channelName = channel.name, folio = dailyLimit.folio, onBack = onBack)
        return
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(
                            text = "Nuevo VOC",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = channel.name,
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                },
                navigationIcon = {
                    IconButton(
                        onClick = onBack,
                        modifier = Modifier.testTag("voc_composer_back")
                    ) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Volver")
                    }
                }
            )
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            // Area summary chip
            Surface(
                color = accent.copy(alpha = 0.12f),
                shape = RoundedCornerShape(SemexRadius.Card),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Icon(
                        imageVector = channelIconFor(channel.iconEnum),
                        contentDescription = null,
                        tint = accent,
                        modifier = Modifier.size(26.dp)
                    )
                    Column {
                        Text(
                            text = channel.name,
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold,
                            color = accent
                        )
                        Text(
                            text = channel.subtitle.ifBlank { "Tu comentario llega directo al área responsable." },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Text(
                            text = "Puedes enviar 1 VOC por día.",
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }

            // 1. Sub-category (required, NO default)
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "1. ¿Sobre qué es? *",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold
                )
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    channel.subCategories.forEach { sub ->
                        FilterChip(
                            selected = selectedSubCategory == sub,
                            onClick = {
                                selectedSubCategory = sub
                                errorMessage = null
                            },
                            label = { Text(sub) },
                            shape = RoundedCornerShape(SemexRadius.Chip),
                            modifier = Modifier.testTag("subcategory_chip_$sub")
                        )
                    }
                }
            }

            // Turno chips (Comedor only)
            if (isCafeteria) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "Turno del comedor",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(MealType.LUNCH, MealType.LATE_NIGHT, MealType.NONE).forEach { meal ->
                            FilterChip(
                                selected = selectedMealType == meal,
                                onClick = { selectedMealType = meal },
                                label = { Text(meal.label) },
                                shape = RoundedCornerShape(SemexRadius.Chip)
                            )
                        }
                    }
                }
            }

            // 2. Title, detail, optional place
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "2. Cuéntanos el detalle",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold
                )
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it.take(100); errorMessage = null },
                    label = { Text("Título breve *") },
                    placeholder = { Text("Ej. Aire acondicionado sin enfriar en habitación 304") },
                    singleLine = true,
                    supportingText = { Text("${title.length}/100") },
                    shape = RoundedCornerShape(SemexRadius.Control),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("voc_title_input")
                )
                OutlinedTextField(
                    value = content,
                    onValueChange = { content = it.take(2000); errorMessage = null },
                    label = { Text("Detalle *") },
                    placeholder = { Text("Describe qué ocurrió, cuándo y cómo podemos mejorar...") },
                    minLines = 4,
                    maxLines = 8,
                    supportingText = { Text("${content.length}/2000") },
                    shape = RoundedCornerShape(SemexRadius.Control),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("voc_content_input")
                )
                OutlinedTextField(
                    value = locationOrMeta,
                    onValueChange = { locationOrMeta = it.take(80) },
                    label = { Text("Lugar o referencia (opcional)") },
                    placeholder = {
                        Text(
                            when (channel.id) {
                                DefaultChannels.CODE_DORMITORY -> "Ej. Edificio B, piso 2, cuarto 210"
                                DefaultChannels.CODE_CAFETERIA -> "Ej. Línea 2, comedor principal"
                                DefaultChannels.CODE_COMMUTER_BUS -> "Ej. Ruta 4, parada Centro 06:30"
                                else -> "Ej. Turno matutino, área de producción"
                            }
                        )
                    },
                    singleLine = true,
                    shape = RoundedCornerShape(SemexRadius.Control),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("voc_location_input")
                )
            }

            // 3. Urgency
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "3. Urgencia",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    VocUrgency.entries.forEach { level ->
                        FilterChip(
                            selected = urgency == level,
                            onClick = { urgency = level },
                            label = { Text(level.label) },
                            shape = RoundedCornerShape(SemexRadius.Chip),
                            modifier = Modifier.testTag("urgency_chip_${level.code}")
                        )
                    }
                }
                if (urgency == VocUrgency.CRITICAL) {
                    Surface(
                        color = StatusHoldBg,
                        shape = RoundedCornerShape(SemexRadius.Control),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            verticalAlignment = Alignment.Top
                        ) {
                            Icon(
                                imageVector = Icons.Filled.Warning,
                                contentDescription = "Aviso de seguridad",
                                tint = StatusHoldFg,
                                modifier = Modifier.size(20.dp)
                            )
                            Text(
                                text = "Si hay un riesgo inmediato de seguridad, incendio o emergencia médica, comunícate primero con Seguridad / Servicio Médico de planta y luego envía este VOC.",
                                style = MaterialTheme.typography.bodySmall,
                                color = StatusHoldFg
                            )
                        }
                    }
                }
            }

            // 4. Optional service rating (starts at 0 = "Sin calificar")
            Card(
                shape = RoundedCornerShape(SemexRadius.Card),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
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
                        Text(
                            text = "4. Calificación del servicio (opcional)",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = if (rating == 0) "Sin calificar" else "$rating / 5",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.primary,
                            fontWeight = FontWeight.Bold
                        )
                    }
                    StarRatingSelector(
                        rating = rating,
                        onRatingSelected = { rating = it },
                        allowClearToZero = true
                    )
                }
            }

            // 5. Optional photo
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "5. Fotografía (opcional)",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold
                )
                if (compressedPhoto == null) {
                    OutlinedButton(
                        onClick = {
                            photoPicker.launch(
                                PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                            )
                        },
                        enabled = !isCompressingPhoto,
                        shape = RoundedCornerShape(SemexRadius.Control),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                            .testTag("attach_photo_button")
                    ) {
                        if (isCompressingPhoto) {
                            CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                            Spacer(Modifier.width(8.dp))
                            Text("Comprimiendo foto...")
                        } else {
                            Icon(Icons.Filled.AddPhotoAlternate, contentDescription = null, modifier = Modifier.size(20.dp))
                            Spacer(Modifier.width(8.dp))
                            Text("Adjuntar foto")
                        }
                    }
                } else {
                    val previewBitmap = remember(compressedPhoto?.base64) {
                        compressedPhoto?.base64?.let { PhotoCompressor.decodeBase64(it) }
                    }
                    Box(modifier = Modifier.fillMaxWidth()) {
                        if (previewBitmap != null) {
                            Image(
                                bitmap = previewBitmap.asImageBitmap(),
                                contentDescription = "Vista previa de foto adjunta",
                                contentScale = ContentScale.Crop,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(180.dp)
                                    .clip(RoundedCornerShape(SemexRadius.Card))
                            )
                        }
                        IconButton(
                            onClick = { compressedPhoto = null },
                            modifier = Modifier
                                .align(Alignment.TopEnd)
                                .padding(8.dp)
                                .background(Color.Black.copy(alpha = 0.6f), CircleShape)
                        ) {
                            Icon(Icons.Filled.Close, contentDescription = "Quitar foto", tint = Color.White)
                        }
                    }
                }
            }

            // Anonymous switch
            Card(
                shape = RoundedCornerShape(SemexRadius.Card),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Enviar como anónimo",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "No guardaremos ni mostraremos tu nombre ni tu correo; aun así podrás ver la respuesta en Mis respuestas.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    Spacer(Modifier.width(12.dp))
                    Switch(
                        checked = anonymousRequested,
                        onCheckedChange = { anonymousRequested = it },
                        modifier = Modifier.testTag("voc_anonymous_switch")
                    )
                }
            }

            if (errorMessage != null) {
                Surface(
                    color = MaterialTheme.colorScheme.errorContainer,
                    shape = RoundedCornerShape(SemexRadius.Control),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = errorMessage!!,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onErrorContainer,
                        modifier = Modifier.padding(12.dp)
                    )
                }
            }

            Button(
                onClick = {
                    val validation = VocValidator.validateVocInput(
                        title = title,
                        content = content,
                        subCategory = selectedSubCategory,
                        locationOrMeta = locationOrMeta,
                        rating = rating,
                        managerEmail = channel.managerEmail
                    )
                    if (validation is ValidationResult.Invalid) {
                        errorMessage = validation.message
                        return@Button
                    }
                    errorMessage = null
                    onSubmit(
                        selectedSubCategory,
                        title,
                        content,
                        locationOrMeta,
                        if (isCafeteria) selectedMealType else MealType.NONE,
                        rating,
                        urgency,
                        anonymousRequested,
                        compressedPhoto,
                        { errorMessage = it }
                    ) { sent ->
                        submission = sent
                    }
                },
                enabled = !isBusy && !isCompressingPhoto,
                shape = RoundedCornerShape(SemexRadius.Control),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(54.dp)
                    .testTag("submit_voc_button")
            ) {
                if (isBusy) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(20.dp),
                        color = MaterialTheme.colorScheme.onPrimary,
                        strokeWidth = 2.dp
                    )
                    Spacer(Modifier.width(10.dp))
                    Text("Enviando...")
                } else {
                    Icon(Icons.AutoMirrored.Filled.Send, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Enviar VOC", style = MaterialTheme.typography.labelLarge)
                }
            }

            Spacer(Modifier.height(16.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DailyLimitReachedScreen(channelName: String, folio: String, onBack: () -> Unit) {
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(channelName, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold) },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Volver")
                    }
                }
            )
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            EmptyStatePanel(
                icon = Icons.Filled.CheckCircle,
                title = "Ya enviaste tu VOC de hoy",
                subtitle = "Folio $folio. Puedes enviar 1 VOC por día; mañana podrás enviar otro.",
                actionLabel = "Volver",
                onAction = onBack,
                modifier = Modifier.testTag("daily_limit_panel")
            )
            Text(
                text = "¿Es una emergencia? No esperes: avisa de inmediato a Seguridad, al Servicio Médico de planta o a tu supervisor.",
                style = MaterialTheme.typography.bodyMedium,
                color = StatusHoldFg
            )
        }
    }
}

@Composable
private fun VocSentConfirmationScreen(
    ticket: VocTicket,
    queuedOffline: Boolean,
    onGoHome: () -> Unit,
    onGoToReplies: () -> Unit
) {
    Scaffold { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(24.dp),
            contentAlignment = Alignment.Center
        ) {
            Card(
                shape = RoundedCornerShape(SemexRadius.Hero),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(28.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    Surface(
                        color = StatusResolvedBg,
                        shape = CircleShape,
                        modifier = Modifier.size(68.dp)
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                imageVector = Icons.Filled.CheckCircle,
                                contentDescription = null,
                                tint = StatusResolvedFg,
                                modifier = Modifier.size(38.dp)
                            )
                        }
                    }

                    Text(
                        text = if (queuedOffline) "VOC guardado" else "¡VOC enviado!",
                        style = MaterialTheme.typography.headlineSmall,
                        fontWeight = FontWeight.ExtraBold,
                        textAlign = TextAlign.Center
                    )

                    Surface(
                        color = MaterialTheme.colorScheme.primaryContainer,
                        shape = RoundedCornerShape(SemexRadius.Control)
                    ) {
                        Text(
                            text = "Folio ${ticket.folio}",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.ExtraBold,
                            color = MaterialTheme.colorScheme.onPrimaryContainer,
                            modifier = Modifier.padding(horizontal = 18.dp, vertical = 8.dp)
                        )
                    }

                    Text(
                        text = if (queuedOffline) {
                            "No hay internet en este momento. Tu VOC quedó guardado en el teléfono y se enviará solo al recuperar la conexión. No lo envíes de nuevo."
                        } else {
                            "Tu comentario fue recibido por ${ticket.channelName}. Cuando el área responda, lo verás en Mis respuestas."
                        },
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        textAlign = TextAlign.Center
                    )

                    Spacer(Modifier.height(4.dp))

                    Button(
                        onClick = onGoHome,
                        shape = RoundedCornerShape(SemexRadius.Control),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                            .testTag("voc_sent_go_home_button")
                    ) {
                        Text("Volver al inicio")
                    }

                    OutlinedButton(
                        onClick = onGoToReplies,
                        shape = RoundedCornerShape(SemexRadius.Control),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                            .testTag("voc_sent_go_replies_button")
                    ) {
                        Text("Ir a Mis respuestas")
                    }
                }
            }
        }
    }
}
