package com.example.ui.components

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.rememberTransformableState
import androidx.compose.foundation.gestures.transformable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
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
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AddPhotoAlternate
import androidx.compose.material.icons.filled.Campaign
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.example.data.AreaContentValidator
import com.example.data.AreaPost
import com.example.data.CompressedPhoto
import com.example.data.FirestoreAreaContentRepository
import com.example.data.NoticeGroup
import com.example.data.PhotoCompressor
import com.example.data.ServiceChannel
import com.example.data.VocPhotoAttachment
import com.example.ui.PostImage
import com.example.ui.theme.SemexRadius
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Date

// ---------------------------------------------------------------------- Publicaciones de un área

/** Sección "Publicaciones", compartida por el comedor y las demás áreas. */
fun LazyListScope.areaPostsSection(
    posts: List<AreaPost>,
    postImages: Map<String, PostImage>,
    canManage: Boolean,
    emptyText: String,
    onPublish: () -> Unit,
    onRequestImage: (String) -> Unit,
    onOpenImage: (AreaPost) -> Unit,
    onOpenLink: (String) -> Unit,
    onDelete: (AreaPost) -> Unit
) {
    item(key = "posts_header") {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Publicaciones",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.ExtraBold
                )
                if (canManage) {
                    Button(
                        onClick = onPublish,
                        shape = RoundedCornerShape(SemexRadius.Control),
                        modifier = Modifier.testTag("publish_post_button")
                    ) {
                        Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Publicar")
                    }
                }
            }
            if (canManage) {
                Text(
                    text = "Las ven todos los colaboradores. Se conservan las ${FirestoreAreaContentRepository.POSTS_KEPT_PER_AREA} más recientes.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
    }
    if (posts.isEmpty()) {
        item(key = "posts_empty") {
            Text(
                text = emptyText,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
    items(posts, key = { "post_${it.id}" }) { post ->
        AreaPostCard(
            post = post,
            image = postImages[post.id],
            canManage = canManage,
            onRequestImage = onRequestImage,
            onOpenImage = onOpenImage,
            onOpenLink = onOpenLink,
            onDelete = onDelete
        )
    }
}

@Composable
private fun AreaPostCard(
    post: AreaPost,
    image: PostImage?,
    canManage: Boolean,
    onRequestImage: (String) -> Unit,
    onOpenImage: (AreaPost) -> Unit,
    onOpenLink: (String) -> Unit,
    onDelete: (AreaPost) -> Unit
) {
    if (post.hasImage) {
        LaunchedEffect(post.id) { onRequestImage(post.id) }
    }
    Card(
        shape = RoundedCornerShape(SemexRadius.Card),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        modifier = Modifier
            .fillMaxWidth()
            .testTag("area_post_${post.id}")
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(verticalAlignment = Alignment.Top) {
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        text = post.title,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = formatShortDate(post.createdAt?.toDate() ?: Date()),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                if (canManage) {
                    IconButton(onClick = { onDelete(post) }) {
                        Icon(
                            Icons.Filled.Delete,
                            contentDescription = "Eliminar publicación",
                            tint = MaterialTheme.colorScheme.error
                        )
                    }
                }
            }
            if (post.body.isNotBlank()) {
                Text(text = post.body, style = MaterialTheme.typography.bodyMedium)
            }
            if (post.hasImage) {
                PostImagePreview(
                    title = post.title,
                    image = image,
                    onOpen = { onOpenImage(post) },
                    onRetry = { onRequestImage(post.id) }
                )
            }
            if (post.linkUrl.isNotBlank()) {
                OpenDocumentButton(onClick = { onOpenLink(post.linkUrl) })
            }
        }
    }
}

@Composable
private fun PostImagePreview(
    title: String,
    image: PostImage?,
    onOpen: () -> Unit,
    onRetry: () -> Unit
) {
    when (image) {
        is PostImage.Ready -> {
            val bitmap = remember(image.attachment) { PhotoCompressor.decodeBase64(image.attachment.data) }
            if (bitmap == null) {
                Text("No se pudo mostrar la imagen.", style = MaterialTheme.typography.bodySmall)
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Image(
                        bitmap = bitmap.asImageBitmap(),
                        contentDescription = title,
                        contentScale = ContentScale.FillWidth,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(SemexRadius.Control))
                            .clickable(onClick = onOpen)
                    )
                    Text(
                        text = "Toca la imagen para ampliarla.",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }
        PostImage.Failed -> {
            OutlinedButton(onClick = onRetry, shape = RoundedCornerShape(SemexRadius.Control)) {
                Text("No se cargó la imagen. Reintentar")
            }
        }
        PostImage.Loading, null -> {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(160.dp)
                    .clip(RoundedCornerShape(SemexRadius.Control))
                    .background(MaterialTheme.colorScheme.surfaceVariant),
                contentAlignment = Alignment.Center
            ) {
                CircularProgressIndicator(modifier = Modifier.size(28.dp))
            }
        }
    }
}

@Composable
private fun OpenDocumentButton(onClick: () -> Unit) {
    OutlinedButton(
        onClick = onClick,
        shape = RoundedCornerShape(SemexRadius.Control),
        modifier = Modifier
            .fillMaxWidth()
            .testTag("open_document_button")
    ) {
        Icon(Icons.AutoMirrored.Filled.OpenInNew, contentDescription = null, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(8.dp))
        Text("Abrir documento")
    }
}

/** Imagen a pantalla completa con zoom (pellizcar o doble toque). */
@Composable
fun PostImageViewer(title: String, attachment: VocPhotoAttachment, onDismiss: () -> Unit) {
    val bitmap = remember(attachment) { PhotoCompressor.decodeBase64(attachment.data) }
    var scale by remember { mutableFloatStateOf(1f) }
    var offset by remember { mutableStateOf(Offset.Zero) }
    val gestures = rememberTransformableState { zoom, pan, _ ->
        scale = (scale * zoom).coerceIn(1f, 6f)
        offset = if (scale == 1f) Offset.Zero else offset + pan
    }
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black)
                .transformable(gestures)
                .pointerInput(Unit) {
                    detectTapGestures(onDoubleTap = {
                        scale = if (scale > 1f) 1f else 2.5f
                        offset = Offset.Zero
                    })
                }
        ) {
            if (bitmap != null) {
                Image(
                    bitmap = bitmap.asImageBitmap(),
                    contentDescription = title,
                    contentScale = ContentScale.Fit,
                    modifier = Modifier
                        .fillMaxSize()
                        .graphicsLayer(
                            scaleX = scale,
                            scaleY = scale,
                            translationX = offset.x,
                            translationY = offset.y
                        )
                )
            }
            IconButton(
                onClick = onDismiss,
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(12.dp)
                    .background(Color.Black.copy(alpha = 0.6f), CircleShape)
                    .testTag("close_image_viewer")
            ) {
                Icon(Icons.Filled.Close, contentDescription = "Cerrar imagen", tint = Color.White)
            }
        }
    }
}

@Composable
fun DeletePostDialog(post: AreaPost, onConfirm: () -> Unit, onDismiss: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Eliminar publicación") },
        text = { Text("¿Eliminar \"${post.title}\"? Los colaboradores dejarán de verla.") },
        confirmButton = {
            Button(
                onClick = onConfirm,
                colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error),
                modifier = Modifier.testTag("confirm_delete_post_button")
            ) { Text("Eliminar") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancelar") } }
    )
}

@Composable
fun PostEditorDialog(
    channelName: String,
    isBusy: Boolean,
    onDismiss: () -> Unit,
    onPublish: (title: String, body: String, linkUrl: String, image: CompressedPhoto?, onError: (String) -> Unit) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var title by remember { mutableStateOf("") }
    var body by remember { mutableStateOf("") }
    var linkUrl by remember { mutableStateOf("") }
    var image by remember { mutableStateOf<CompressedPhoto?>(null) }
    var isPreparingImage by remember { mutableStateOf(false) }
    var errorText by remember { mutableStateOf<String?>(null) }

    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            scope.launch {
                isPreparingImage = true
                errorText = null
                withContext(Dispatchers.IO) {
                    PhotoCompressor.compressFromUri(context, uri, PhotoCompressor.MAX_POST_DIMENSION_PX)
                }.onSuccess { image = it }
                    .onFailure { errorText = it.message ?: "No se pudo preparar la imagen." }
                isPreparingImage = false
            }
        }
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Publicar en $channelName") },
        text = {
            ScrollableFields(errorText) {
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it.take(AreaContentValidator.MAX_TITLE); errorText = null },
                    label = { Text("Título *") },
                    placeholder = { Text("Ej. Menú de la semana") },
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("post_title_input")
                )
                val selected = image
                if (selected == null) {
                    OutlinedButton(
                        onClick = {
                            imagePicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                        },
                        enabled = !isPreparingImage,
                        shape = RoundedCornerShape(SemexRadius.Control),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("post_image_button")
                    ) {
                        if (isPreparingImage) {
                            CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                            Spacer(Modifier.width(8.dp))
                            Text("Preparando imagen...")
                        } else {
                            Icon(Icons.Filled.AddPhotoAlternate, contentDescription = null, modifier = Modifier.size(20.dp))
                            Spacer(Modifier.width(8.dp))
                            Text("Agregar imagen (JPG o PNG)")
                        }
                    }
                } else {
                    val preview = remember(selected) { PhotoCompressor.decodeBase64(selected.base64) }
                    Box(modifier = Modifier.fillMaxWidth()) {
                        if (preview != null) {
                            Image(
                                bitmap = preview.asImageBitmap(),
                                contentDescription = "Vista previa",
                                contentScale = ContentScale.Fit,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(180.dp)
                                    .clip(RoundedCornerShape(SemexRadius.Control))
                                    .background(MaterialTheme.colorScheme.surfaceVariant)
                            )
                        }
                        IconButton(
                            onClick = { image = null },
                            modifier = Modifier
                                .align(Alignment.TopEnd)
                                .padding(6.dp)
                                .background(Color.Black.copy(alpha = 0.6f), CircleShape)
                        ) {
                            Icon(Icons.Filled.Close, contentDescription = "Quitar imagen", tint = Color.White)
                        }
                    }
                }
                LinkField(linkUrl) { linkUrl = it; errorText = null }
                OutlinedTextField(
                    value = body,
                    onValueChange = { body = it.take(AreaContentValidator.MAX_POST_BODY); errorText = null },
                    label = { Text("Descripción (opcional)") },
                    minLines = 2,
                    maxLines = 5,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("post_body_input")
                )
            }
        },
        confirmButton = {
            Button(
                onClick = { onPublish(title, body, linkUrl, image) { errorText = it } },
                enabled = !isBusy && !isPreparingImage,
                modifier = Modifier.testTag("confirm_publish_post_button")
            ) { Text(if (isBusy) "Publicando..." else "Publicar") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancelar") } }
    )
}

// ---------------------------------------------------------------------- Avisos de Administración

/**
 * Tarjeta del Dashboard. El Master envía avisos a las áreas; cada administrador consulta los suyos.
 */
@Composable
fun NoticesCard(
    notices: List<NoticeGroup>,
    isMaster: Boolean,
    unseenIds: Set<String>,
    onSeen: () -> Unit,
    onCreate: () -> Unit,
    onOpenLink: (String) -> Unit,
    onDelete: (NoticeGroup) -> Unit
) {
    // "Nuevo" se mantiene durante esta visita aunque el contador ya se haya puesto en cero
    var newIds by remember { mutableStateOf(emptySet<String>()) }
    LaunchedEffect(unseenIds) {
        if (unseenIds.isNotEmpty()) {
            newIds = newIds + unseenIds
            onSeen()
        }
    }
    var showAll by remember { mutableStateOf(false) }
    var deleteTarget by remember { mutableStateOf<NoticeGroup?>(null) }
    val visible = if (showAll) notices else notices.take(3)

    Card(
        shape = RoundedCornerShape(SemexRadius.Card),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.35f)),
        modifier = Modifier
            .fillMaxWidth()
            .testTag("dashboard_notices_card")
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Icon(Icons.Filled.Campaign, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                Text(
                    text = if (isMaster) "Avisos a las áreas" else "Avisos de Administración",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f)
                )
                if (isMaster) {
                    Button(
                        onClick = onCreate,
                        shape = RoundedCornerShape(SemexRadius.Control),
                        modifier = Modifier.testTag("new_notice_button")
                    ) { Text("Nuevo aviso") }
                }
            }
            if (visible.isEmpty()) {
                Text(
                    text = if (isMaster) {
                        "Envía un aviso a los responsables de una o varias áreas. Lo verán aquí, en su Dashboard."
                    } else {
                        "No tienes avisos por ahora."
                    },
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            visible.forEachIndexed { index, notice ->
                if (index > 0) HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                NoticeRow(
                    notice = notice,
                    isNew = notice.groupId in newIds,
                    showAreas = isMaster || notice.channelNames.size > 1,
                    onOpenLink = onOpenLink,
                    onDelete = if (isMaster) ({ deleteTarget = notice }) else null
                )
            }
            if (notices.size > 3) {
                TextButton(onClick = { showAll = !showAll }) {
                    Text(if (showAll) "Ver menos" else "Ver todos (${notices.size})")
                }
            }
        }
    }

    deleteTarget?.let { target ->
        AlertDialog(
            onDismissRequest = { deleteTarget = null },
            title = { Text("Eliminar aviso") },
            text = { Text("¿Eliminar \"${target.title}\"? Dejará de verse en: ${target.channelNames.joinToString(", ")}.") },
            confirmButton = {
                Button(
                    onClick = {
                        onDelete(target)
                        deleteTarget = null
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error)
                ) { Text("Eliminar") }
            },
            dismissButton = { TextButton(onClick = { deleteTarget = null }) { Text("Cancelar") } }
        )
    }
}

@Composable
private fun NoticeRow(
    notice: NoticeGroup,
    isNew: Boolean,
    showAreas: Boolean,
    onOpenLink: (String) -> Unit,
    onDelete: (() -> Unit)?
) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Text(
                text = notice.title,
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.weight(1f)
            )
            if (isNew) {
                Surface(color = MaterialTheme.colorScheme.primary, shape = RoundedCornerShape(SemexRadius.Chip)) {
                    Text(
                        text = "Nuevo",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onPrimary,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                    )
                }
            }
            if (onDelete != null) {
                IconButton(onClick = onDelete, modifier = Modifier.size(36.dp)) {
                    Icon(
                        Icons.Filled.Delete,
                        contentDescription = "Eliminar aviso",
                        tint = MaterialTheme.colorScheme.error,
                        modifier = Modifier.size(18.dp)
                    )
                }
            }
        }
        Text(text = notice.body, style = MaterialTheme.typography.bodyMedium)
        Text(
            text = buildString {
                append(formatShortDate(notice.createdAt?.toDate() ?: Date()))
                append(" · ").append(notice.authorName)
                if (showAreas) append(" · Para: ").append(notice.channelNames.joinToString(", "))
            },
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        if (notice.linkUrl.isNotBlank()) {
            OpenDocumentButton(onClick = { onOpenLink(notice.linkUrl) })
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun NoticeEditorDialog(
    channels: List<ServiceChannel>,
    isBusy: Boolean,
    onDismiss: () -> Unit,
    onSend: (channels: List<ServiceChannel>, title: String, body: String, linkUrl: String, onError: (String) -> Unit) -> Unit
) {
    val selectedIds = remember { mutableStateListOf<String>() }
    var title by remember { mutableStateOf("") }
    var body by remember { mutableStateOf("") }
    var linkUrl by remember { mutableStateOf("") }
    var errorText by remember { mutableStateOf<String?>(null) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Nuevo aviso") },
        text = {
            ScrollableFields(errorText) {
                Text("¿Para qué áreas? *", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    FilterChip(
                        selected = channels.isNotEmpty() && selectedIds.size == channels.size,
                        onClick = {
                            val selectAll = selectedIds.size != channels.size
                            selectedIds.clear()
                            if (selectAll) selectedIds.addAll(channels.map { it.id })
                            errorText = null
                        },
                        label = { Text("Todas") },
                        shape = RoundedCornerShape(SemexRadius.Chip),
                        modifier = Modifier.testTag("notice_area_all")
                    )
                    channels.forEach { channel ->
                        FilterChip(
                            selected = channel.id in selectedIds,
                            onClick = {
                                if (channel.id in selectedIds) selectedIds.remove(channel.id) else selectedIds.add(channel.id)
                                errorText = null
                            },
                            label = { Text(channel.name) },
                            shape = RoundedCornerShape(SemexRadius.Chip),
                            modifier = Modifier.testTag("notice_area_${channel.id}")
                        )
                    }
                }
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it.take(AreaContentValidator.MAX_TITLE); errorText = null },
                    label = { Text("Título *") },
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("notice_title_input")
                )
                OutlinedTextField(
                    value = body,
                    onValueChange = { body = it.take(AreaContentValidator.MAX_NOTICE_BODY); errorText = null },
                    label = { Text("Mensaje *") },
                    minLines = 3,
                    maxLines = 7,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("notice_body_input")
                )
                LinkField(linkUrl) { linkUrl = it; errorText = null }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    onSend(channels.filter { it.id in selectedIds }, title, body, linkUrl) { errorText = it }
                },
                enabled = !isBusy,
                modifier = Modifier.testTag("confirm_send_notice_button")
            ) { Text(if (isBusy) "Enviando..." else "Enviar aviso") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancelar") } }
    )
}

@Composable
private fun LinkField(value: String, onChange: (String) -> Unit) {
    OutlinedTextField(
        value = value,
        onValueChange = { onChange(it.trim().take(500)) },
        label = { Text("Enlace a PDF o carpeta (opcional)") },
        placeholder = { Text("https://drive.google.com/...") },
        supportingText = { Text("En Drive, comparte como \"Cualquier persona con el enlace\".") },
        singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
        modifier = Modifier
            .fillMaxWidth()
            .testTag("link_url_input")
    )
}

/** Campos de un diálogo. El error queda fijo junto a los botones: al final del desplazamiento no se vería. */
@Composable
private fun ScrollableFields(errorText: String?, fields: @Composable ColumnScope.() -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Column(
            modifier = Modifier
                .weight(1f, fill = false)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(10.dp),
            content = fields
        )
        if (errorText != null) {
            Text(
                text = errorText,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier.testTag("dialog_error")
            )
        }
    }
}
