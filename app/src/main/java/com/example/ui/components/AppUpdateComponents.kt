package com.example.ui.components

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CloudDownload
import androidx.compose.material.icons.filled.NewReleases
import androidx.compose.material.icons.filled.SystemUpdate
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import com.example.BuildConfig
import com.example.data.AppReleaseInfo
import com.example.ui.theme.StatusResolvedFg

fun openExternalUpdateUrl(context: Context, url: String): Boolean {
    val cleanUrl = url.trim()
    if (!cleanUrl.startsWith("https://", ignoreCase = true)) return false
    return runCatching {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(cleanUrl)).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
        true
    }.getOrDefault(false)
}

@Composable
fun AppUpdateAvailableBanner(
    release: AppReleaseInfo,
    onOpenDownload: () -> Unit,
    modifier: Modifier = Modifier
) {
    Card(
        modifier = modifier
            .fillMaxWidth()
            .testTag("app_update_banner"),
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.primaryContainer
        ),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.35f))
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                imageVector = Icons.Filled.SystemUpdate,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(28.dp)
            )
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(2.dp)
            ) {
                Text(
                    text = "Nueva versión v${release.latestVersionName} disponible",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.onPrimaryContainer
                )
                Text(
                    text = release.releaseNotes.ifBlank { "Descarga el APK más reciente para actualizar la app." },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.85f)
                )
            }
            Button(
                onClick = onOpenDownload,
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier.testTag("banner_update_button")
            ) {
                Text("Actualizar", style = MaterialTheme.typography.labelMedium)
            }
        }
    }
}

@Composable
fun AppUpdateDialog(
    release: AppReleaseInfo,
    currentVersionName: String = BuildConfig.VERSION_NAME,
    onOpenDownload: () -> Unit,
    onDismiss: () -> Unit
) {
    AlertDialog(
        onDismissRequest = { if (!release.forceUpdate) onDismiss() },
        icon = {
            Icon(
                imageVector = Icons.Filled.NewReleases,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(32.dp)
            )
        },
        title = {
            Text(
                text = "Actualización SEMEX VOC v${release.latestVersionName}",
                fontWeight = FontWeight.Bold
            )
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Surface(
                    color = MaterialTheme.colorScheme.surfaceVariant,
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = "Instalada: v$currentVersionName (build ${BuildConfig.VERSION_CODE}) → Nueva: v${release.latestVersionName} (build ${release.latestVersionCode})",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(10.dp)
                    )
                }
                if (release.releaseNotes.isNotBlank()) {
                    Text(
                        text = release.releaseNotes,
                        style = MaterialTheme.typography.bodyMedium
                    )
                }
                Text(
                    text = "Al tocar el botón se abrirá el enlace seguro (Google Drive, etc.) para descargar e instalar la nueva versión sin perder tus VOC.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        },
        confirmButton = {
            Button(
                onClick = onOpenDownload,
                modifier = Modifier.testTag("dialog_download_update_button")
            ) {
                Icon(Icons.Filled.CloudDownload, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text("Descargar actualización")
            }
        },
        dismissButton = if (!release.forceUpdate) {
            {
                TextButton(onClick = onDismiss) {
                    Text("Más tarde")
                }
            }
        } else null
    )
}

@Composable
fun AppVersionManagementCard(
    appRelease: AppReleaseInfo?,
    isMaster: Boolean,
    onOpenDownload: (String) -> Unit,
    onPublishRelease: (
        versionCode: Long,
        versionName: String,
        downloadUrl: String,
        releaseNotes: String,
        forceUpdate: Boolean
    ) -> Unit,
    onClearRelease: () -> Unit
) {
    var showPublishDialog by remember { mutableStateOf(false) }
    val hasUpdate = appRelease?.hasUpdateFor(BuildConfig.VERSION_CODE) == true

    Card(
        shape = RoundedCornerShape(18.dp),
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
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        imageVector = Icons.Filled.SystemUpdate,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary
                    )
                    Text(
                        text = "Versión y actualizaciones",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                }
                Surface(
                    color = if (hasUpdate) MaterialTheme.colorScheme.primary else StatusResolvedFg.copy(alpha = 0.14f),
                    shape = RoundedCornerShape(8.dp)
                ) {
                    Text(
                        text = if (hasUpdate) "Actualización" else "Al día",
                        style = MaterialTheme.typography.labelSmall,
                        color = if (hasUpdate) Color.White else StatusResolvedFg,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                    )
                }
            }

            Text(
                text = "Versión instalada: v${BuildConfig.VERSION_NAME} (build ${BuildConfig.VERSION_CODE})",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            if (appRelease != null) {
                Text(
                    text = "Versión publicada: v${appRelease.latestVersionName} (build ${appRelease.latestVersionCode})${if (appRelease.forceUpdate) " · Obligatoria" else ""}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.primary,
                    fontWeight = FontWeight.SemiBold
                )
                if (appRelease.releaseNotes.isNotBlank()) {
                    Text(
                        text = appRelease.releaseNotes,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            if (hasUpdate && appRelease != null) {
                Button(
                    onClick = { onOpenDownload(appRelease.downloadUrl) },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("settings_download_update_button")
                ) {
                    Icon(Icons.Filled.CloudDownload, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Descargar v${appRelease.latestVersionName}")
                }
            }

            if (isMaster) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedButton(
                        onClick = { showPublishDialog = true },
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .weight(1f)
                            .testTag("master_publish_update_button")
                    ) {
                        Text(if (appRelease == null) "Publicar nueva versión" else "Editar aviso de versión")
                    }
                    if (appRelease != null) {
                        TextButton(
                            onClick = onClearRelease,
                            modifier = Modifier.testTag("master_clear_update_button")
                        ) {
                            Text("Quitar aviso", color = MaterialTheme.colorScheme.error)
                        }
                    }
                }
            }
        }
    }

    if (isMaster && showPublishDialog) {
        PublishAppReleaseDialog(
            existing = appRelease,
            onDismiss = { showPublishDialog = false },
            onSave = { code, name, url, notes, force ->
                onPublishRelease(code, name, url, notes, force)
                showPublishDialog = false
            }
        )
    }
}

@Composable
private fun PublishAppReleaseDialog(
    existing: AppReleaseInfo?,
    onDismiss: () -> Unit,
    onSave: (Long, String, String, String, Boolean) -> Unit
) {
    var versionCodeText by remember {
        mutableStateOf(
            (existing?.latestVersionCode ?: (BuildConfig.VERSION_CODE + 1L)).toString()
        )
    }
    var versionName by remember { mutableStateOf(existing?.latestVersionName ?: "1.1") }
    var downloadUrl by remember { mutableStateOf(existing?.downloadUrl ?: "") }
    var releaseNotes by remember { mutableStateOf(existing?.releaseNotes ?: "") }
    var forceUpdate by remember { mutableStateOf(existing?.forceUpdate ?: false) }
    var errorText by remember { mutableStateOf<String?>(null) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("MASTER · Publicar actualización") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "Sube el nuevo APK a Google Drive y pega aquí el enlace compartido para notificar a todos los colaboradores.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = versionCodeText,
                        onValueChange = { versionCodeText = it.filter { ch -> ch.isDigit() }.take(5); errorText = null },
                        label = { Text("Build #") },
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                    OutlinedTextField(
                        value = versionName,
                        onValueChange = { versionName = it.take(30); errorText = null },
                        label = { Text("Versión (ej. 1.1)") },
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                }
                OutlinedTextField(
                    value = downloadUrl,
                    onValueChange = { downloadUrl = it.take(500); errorText = null },
                    label = { Text("Enlace de descarga APK (https://...)") },
                    placeholder = { Text("https://drive.google.com/...") },
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("release_url_input")
                )
                OutlinedTextField(
                    value = releaseNotes,
                    onValueChange = { releaseNotes = it.take(500) },
                    label = { Text("Notas de cambios") },
                    maxLines = 3,
                    modifier = Modifier.fillMaxWidth()
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("Marcar como actualización obligatoria", style = MaterialTheme.typography.bodySmall)
                    Switch(checked = forceUpdate, onCheckedChange = { forceUpdate = it })
                }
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
                    val code = versionCodeText.toLongOrNull()
                    if (code == null || code < 1L) {
                        errorText = "Ingresa un número de build válido."
                        return@Button
                    }
                    if (versionName.trim().isEmpty()) {
                        errorText = "Ingresa el nombre de versión."
                        return@Button
                    }
                    if (!downloadUrl.trim().startsWith("https://", ignoreCase = true) || downloadUrl.trim().length < 10) {
                        errorText = "Ingresa un enlace seguro que comience con https://."
                        return@Button
                    }
                    onSave(code, versionName.trim(), downloadUrl.trim(), releaseNotes.trim(), forceUpdate)
                },
                modifier = Modifier.testTag("release_save_button")
            ) {
                Text("Notificar a todos")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancelar")
            }
        }
    )
}
