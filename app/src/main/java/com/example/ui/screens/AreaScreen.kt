package com.example.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.EditNote
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.data.AccessProfile
import com.example.data.AreaPost
import com.example.data.CompressedPhoto
import com.example.data.ServiceChannel
import com.example.data.VocTicket
import com.example.ui.PostImage
import com.example.ui.components.DeletePostDialog
import com.example.ui.components.PostEditorDialog
import com.example.ui.components.PostImageViewer
import com.example.ui.components.areaPostsSection
import com.example.ui.theme.SemexRadius

/** Acciones de publicaciones que necesitan tanto el comedor como las demás áreas. */
class AreaPostActions(
    val onRequestImage: (String) -> Unit,
    val onOpenLink: (String) -> Unit,
    val onDelete: (AreaPost) -> Unit,
    val onPublish: (
        channel: ServiceChannel,
        title: String,
        body: String,
        linkUrl: String,
        image: CompressedPhoto?,
        onError: (String) -> Unit,
        onSuccess: () -> Unit
    ) -> Unit
)

/** Qué diálogo de publicaciones está abierto en la pantalla del área. */
class AreaPostDialogState {
    var isPublishing by mutableStateOf(false)
        private set
    var openedImage by mutableStateOf<AreaPost?>(null)
        private set
    var deleteTarget by mutableStateOf<AreaPost?>(null)
        private set

    fun startPublishing() { isPublishing = true }
    fun openImage(post: AreaPost) { openedImage = post }
    fun askDelete(post: AreaPost) { deleteTarget = post }
    fun closeAll() {
        isPublishing = false
        openedImage = null
        deleteTarget = null
    }
}

@Composable
fun rememberAreaPostDialogs(): AreaPostDialogState = remember { AreaPostDialogState() }

@Composable
fun AreaPostDialogs(
    state: AreaPostDialogState,
    channel: ServiceChannel,
    postImages: Map<String, PostImage>,
    isBusy: Boolean,
    actions: AreaPostActions
) {
    if (state.isPublishing) {
        PostEditorDialog(
            channelName = channel.name,
            isBusy = isBusy,
            onDismiss = state::closeAll,
            onPublish = { title, body, linkUrl, image, onError ->
                actions.onPublish(channel, title, body, linkUrl, image, onError, state::closeAll)
            }
        )
    }
    state.openedImage?.let { post ->
        val image = postImages[post.id]
        if (image is PostImage.Ready) PostImageViewer(post.title, image.attachment, onDismiss = state::closeAll)
    }
    state.deleteTarget?.let { post ->
        DeletePostDialog(
            post = post,
            onConfirm = {
                actions.onDelete(post)
                state.closeAll()
            },
            onDismiss = state::closeAll
        )
    }
}

/** Pantalla de un área (transporte, dormitorio, nómina...): publicaciones y acceso al VOC. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AreaScreen(
    channel: ServiceChannel,
    accessProfile: AccessProfile,
    tickets: List<VocTicket>,
    posts: List<AreaPost>,
    postImages: Map<String, PostImage>,
    isBusy: Boolean,
    onBack: () -> Unit,
    onNewVoc: () -> Unit,
    onOpenInBandeja: () -> Unit,
    postActions: AreaPostActions
) {
    BackHandler { onBack() }
    val canManage = accessProfile.administers(channel.id)
    val dialogs = rememberAreaPostDialogs()

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(
                            text = channel.name,
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = channel.subtitle,
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                },
                navigationIcon = {
                    IconButton(onClick = onBack, modifier = Modifier.testTag("area_back")) {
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
            if (canManage) {
                item(key = "area_managed_card") {
                    ManagedAreaCard(
                        tickets = tickets.filter { it.channelId == channel.id },
                        onOpenInBandeja = onOpenInBandeja
                    )
                }
            }
            item(key = "area_new_voc") {
                Button(
                    onClick = onNewVoc,
                    shape = RoundedCornerShape(SemexRadius.Control),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(50.dp)
                        .testTag("area_new_voc_button")
                ) {
                    Icon(Icons.Filled.EditNote, contentDescription = null, modifier = Modifier.size(20.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Enviar VOC de esta área", style = MaterialTheme.typography.labelLarge)
                }
            }
            areaPostsSection(
                posts = posts,
                postImages = postImages,
                canManage = canManage,
                emptyText = if (canManage) {
                    "Publica aquí rutas, horarios o comunicados: imagen (JPG) o enlace a PDF."
                } else {
                    "Esta área todavía no tiene publicaciones."
                },
                onPublish = dialogs::startPublishing,
                onRequestImage = postActions.onRequestImage,
                onOpenImage = dialogs::openImage,
                onOpenLink = postActions.onOpenLink,
                onDelete = dialogs::askDelete
            )
            item { Spacer(Modifier.height(20.dp)) }
        }
    }

    AreaPostDialogs(dialogs, channel, postImages, isBusy, postActions)
}
