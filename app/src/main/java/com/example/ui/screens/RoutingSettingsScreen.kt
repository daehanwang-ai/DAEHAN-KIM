package com.example.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AdminPanelSettings
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Translate
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.example.data.AccessPolicy
import com.example.data.AccessProfile
import com.example.data.AppReleaseInfo
import com.example.data.AreaAdmin
import com.example.data.ChannelIconKey
import com.example.data.DefaultChannels
import com.example.data.ServiceChannel
import com.example.data.UserWorkspaceSettings
import com.example.data.ValidationResult
import com.example.data.VocValidator
import com.example.ui.UiState
import com.example.ui.components.AccessCodeCard
import com.example.ui.components.AppVersionManagementCard
import com.example.ui.components.RoleBadge
import com.example.ui.components.channelIconFor
import com.example.ui.components.parseAccentColor
import com.example.ui.theme.SemexRadius

@Composable
fun RoutingSettingsScreen(
    userName: String,
    userEmail: String,
    accessProfile: AccessProfile,
    channelsState: UiState<List<ServiceChannel>>,
    coMasters: List<String>,
    areaAdminsState: UiState<List<AreaAdmin>>,
    settings: UserWorkspaceSettings,
    appRelease: AppReleaseInfo?,
    accessCode: String?,
    isBusy: Boolean,
    verifyEmailCard: @Composable () -> Unit,
    onShowFeedback: (String) -> Unit,
    onSaveAccessCode: (String) -> Unit,
    onDisableAccessCode: () -> Unit,
    onRefreshPermissions: () -> Unit,
    onToggleDefaultAnonymous: (Boolean) -> Unit,
    onOpenUpdateDownload: (String) -> Unit,
    onPublishAppRelease: (Long, String, String, String, Boolean) -> Unit,
    onClearAppRelease: () -> Unit,
    onAddCoMaster: (String, () -> Unit) -> Unit,
    onRemoveCoMaster: (String) -> Unit,
    onSaveAreaAdmin: (String, String, List<String>, Boolean, Boolean, () -> Unit) -> Unit,
    onDeleteAreaAdmin: (String) -> Unit,
    onCreateChannel: (String, String, ChannelIconKey, String, String, String, List<String>, () -> Unit) -> Unit,
    onUpdateChannel: (String, String, String, String, String, List<String>, Boolean, () -> Unit) -> Unit,
    onDeleteChannel: (String) -> Unit,
    onResetBuiltInChannelsToSpanish: () -> Unit,
    onSignOut: () -> Unit
) {
    val context = LocalContext.current
    val allChannels = (channelsState as? UiState.Success)?.data.orEmpty()
    val areaAdmins = (areaAdminsState as? UiState.Success)?.data.orEmpty()
    val managedAreaNames = remember(allChannels, accessProfile) {
        when {
            accessProfile.isMaster -> listOf("Todas las áreas")
            accessProfile.isAreaAdmin -> allChannels.filter { it.id in accessProfile.managedChannelIds }.map { it.name }
            else -> emptyList()
        }
    }

    var newCoMasterEmail by remember { mutableStateOf("") }
    var coMasterError by remember { mutableStateOf<String?>(null) }
    var removeCoMasterTarget by remember { mutableStateOf<String?>(null) }

    var editingAreaAdmin by remember { mutableStateOf<AreaAdmin?>(null) }
    var showCreateAreaAdminDialog by remember { mutableStateOf(false) }
    var deleteAreaAdminTarget by remember { mutableStateOf<AreaAdmin?>(null) }

    var editingChannel by remember { mutableStateOf<ServiceChannel?>(null) }
    var showCreateChannelDialog by remember { mutableStateOf(false) }
    var deleteChannelTarget by remember { mutableStateOf<ServiceChannel?>(null) }

    var showSignOutConfirm by remember { mutableStateOf(false) }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item(key = "settings_title") {
            Text(
                text = "Ajustes",
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.ExtraBold
            )
        }

        // Account Card
        item(key = "account_card") {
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
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Surface(
                                color = MaterialTheme.colorScheme.primaryContainer,
                                shape = CircleShape,
                                modifier = Modifier.size(42.dp)
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(Icons.Filled.Person, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                                }
                            }
                            Column {
                                Text(
                                    text = userName.ifBlank { "Colaborador" },
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(
                                    text = userEmail,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                        IconButton(
                            onClick = {
                                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                cm.setPrimaryClip(ClipData.newPlainText("Correo SEMEX", userEmail))
                                onShowFeedback("Correo copiado. Compártelo con el Master para que te dé acceso.")
                            },
                            modifier = Modifier.testTag("copy_my_email_button")
                        ) {
                            Icon(Icons.Filled.ContentCopy, contentDescription = "Copiar correo")
                        }
                    }

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        RoleBadge(profile = accessProfile)
                        if (managedAreaNames.isNotEmpty()) {
                            Text(
                                text = managedAreaNames.joinToString(", "),
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }

                    OutlinedButton(
                        onClick = onRefreshPermissions,
                        enabled = !isBusy,
                        shape = RoundedCornerShape(SemexRadius.Control),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("verify_permissions_button")
                    ) {
                        Icon(Icons.Filled.Refresh, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(8.dp))
                        Text("Verificar mis permisos")
                    }
                }
            }
        }

        item(key = "verify_email_card") { verifyEmailCard() }

        // Default anonymous preference
        item(key = "preferences_card") {
            Card(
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
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Enviar VOC como anónimo por defecto",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "Activa automáticamente el modo anónimo al abrir el formulario Nuevo VOC.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    Spacer(Modifier.width(12.dp))
                    Switch(
                        checked = settings.defaultAnonymous,
                        onCheckedChange = onToggleDefaultAnonymous,
                        modifier = Modifier.testTag("default_anonymous_switch")
                    )
                }
            }
        }

        // MASTERS ONLY: Section "Accesos"
        if (accessProfile.isMaster) {
            item(key = "accesos_header") {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        imageVector = Icons.Filled.AdminPanelSettings,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary
                    )
                    Text(
                        text = "Accesos",
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.ExtraBold
                    )
                }
            }

            item(key = "accesos_code_card") {
                AccessCodeCard(
                    currentCode = accessCode,
                    isBusy = isBusy,
                    onSave = onSaveAccessCode,
                    onDisable = onDisableAccessCode
                )
            }

            // 1. Masters card
            item(key = "accesos_masters_card") {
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
                        Text(
                            text = "Masters",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold
                        )

                        // Owner fixed row
                        Surface(
                            color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f),
                            shape = RoundedCornerShape(SemexRadius.Control),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier.padding(12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column {
                                    Text(
                                        text = AccessPolicy.OWNER_EMAIL,
                                        style = MaterialTheme.typography.bodyMedium,
                                        fontWeight = FontWeight.Bold
                                    )
                                    Text(
                                        text = "Master (propietario) · Fijo",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.primary
                                    )
                                }
                            }
                        }

                        // Co-masters list
                        if (coMasters.isEmpty()) {
                            Text(
                                text = "Sin Masters adjuntos registrados (máximo 3).",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        } else {
                            coMasters.forEach { email ->
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(vertical = 4.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(email, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                                        Text("Master adjunto", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    if (accessProfile.isOwner) {
                                        IconButton(
                                            onClick = { removeCoMasterTarget = email },
                                            modifier = Modifier.testTag("remove_comaster_$email")
                                        ) {
                                            Icon(Icons.Filled.Delete, contentDescription = "Quitar Master adjunto", tint = MaterialTheme.colorScheme.error)
                                        }
                                    }
                                }
                                HorizontalDivider()
                            }
                        }

                        if (accessProfile.isOwner) {
                            OutlinedTextField(
                                value = newCoMasterEmail,
                                onValueChange = { newCoMasterEmail = it.trim().take(120); coMasterError = null },
                                label = { Text("Correo de Google del Master adjunto") },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("comaster_email_input")
                            )
                            if (coMasterError != null) {
                                Text(coMasterError!!, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                            }
                            Button(
                                onClick = {
                                    val v = VocValidator.validateCoMasterEmail(newCoMasterEmail, coMasters)
                                    if (v is ValidationResult.Invalid) {
                                        coMasterError = v.message
                                    } else {
                                        onAddCoMaster(newCoMasterEmail) {
                                            newCoMasterEmail = ""
                                            coMasterError = null
                                        }
                                    }
                                },
                                enabled = !isBusy && coMasters.size < AccessPolicy.MAX_CO_MASTERS,
                                shape = RoundedCornerShape(SemexRadius.Control),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("add_comaster_button")
                            ) {
                                Text("Agregar Master adjunto")
                            }
                        } else {
                            Text(
                                text = "Solo el propietario puede agregar o quitar Masters.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            }

            // 2. Administradores de área card
            item(key = "accesos_area_admins_card") {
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
                        Text(
                            text = "Administradores de área",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "La persona entra con su cuenta de Google (el mismo correo) y verá sus áreas al instante o con \"Verificar mis permisos\".",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )

                        if (areaAdmins.isEmpty()) {
                            Text(
                                text = "Aún no hay administradores de área registrados.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        } else {
                            areaAdmins.forEach { admin ->
                                val areaNames = admin.channelIds.map { cid ->
                                    allChannels.firstOrNull { it.id == cid }?.name ?: cid
                                }.joinToString(", ")
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(vertical = 4.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                                        ) {
                                            Text(admin.displayName, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                                            if (!admin.active) {
                                                Surface(
                                                    color = MaterialTheme.colorScheme.errorContainer,
                                                    shape = RoundedCornerShape(SemexRadius.Chip)
                                                ) {
                                                    Text(
                                                        text = "Inactivo",
                                                        style = MaterialTheme.typography.labelSmall,
                                                        color = MaterialTheme.colorScheme.onErrorContainer,
                                                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                                                    )
                                                }
                                            }
                                        }
                                        Text(admin.resolvedEmail, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary)
                                        Text(areaNames, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    Row {
                                        IconButton(
                                            onClick = { editingAreaAdmin = admin },
                                            modifier = Modifier.testTag("edit_area_admin_${admin.resolvedEmail}")
                                        ) {
                                            Icon(Icons.Filled.Edit, contentDescription = "Editar administrador")
                                        }
                                        IconButton(
                                            onClick = { deleteAreaAdminTarget = admin },
                                            modifier = Modifier.testTag("delete_area_admin_${admin.resolvedEmail}")
                                        ) {
                                            Icon(Icons.Filled.Delete, contentDescription = "Eliminar administrador", tint = MaterialTheme.colorScheme.error)
                                        }
                                    }
                                }
                                HorizontalDivider()
                            }
                        }

                        Button(
                            onClick = { showCreateAreaAdminDialog = true },
                            enabled = !isBusy,
                            shape = RoundedCornerShape(SemexRadius.Control),
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("add_area_admin_button")
                        ) {
                            Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Agregar administrador de área")
                        }
                    }
                }
            }

            // 3. Áreas card
            item(key = "accesos_areas_card") {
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
                            Text(
                                text = "Áreas",
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold
                            )
                            TextButton(
                                onClick = { showCreateChannelDialog = true },
                                modifier = Modifier.testTag("new_area_button")
                            ) {
                                Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Nueva área")
                            }
                        }

                        allChannels.forEach { ch ->
                            val accent = parseAccentColor(ch.accentHex, ch.iconEnum)
                            val isBuiltIn = ch.builtIn || ch.id in DefaultChannels.BUILT_IN_IDS
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 4.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Surface(
                                        color = accent.copy(alpha = 0.14f),
                                        shape = RoundedCornerShape(SemexRadius.Control),
                                        modifier = Modifier.size(38.dp)
                                    ) {
                                        Box(contentAlignment = Alignment.Center) {
                                            Icon(channelIconFor(ch.iconEnum), contentDescription = null, tint = accent, modifier = Modifier.size(20.dp))
                                        }
                                    }
                                    Column {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                                        ) {
                                            Text(ch.name, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                                            if (!ch.active) {
                                                Surface(
                                                    color = MaterialTheme.colorScheme.errorContainer,
                                                    shape = RoundedCornerShape(SemexRadius.Chip)
                                                ) {
                                                    Text(
                                                        text = "Inactiva",
                                                        style = MaterialTheme.typography.labelSmall,
                                                        color = MaterialTheme.colorScheme.onErrorContainer,
                                                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                                                    )
                                                }
                                            }
                                        }
                                        Text(
                                            text = "${ch.managerEmail} · ${ch.subCategories.size} subcategorías",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                }
                                Row {
                                    IconButton(
                                        onClick = { editingChannel = ch },
                                        modifier = Modifier.testTag("edit_area_${ch.id}")
                                    ) {
                                        Icon(Icons.Filled.Edit, contentDescription = "Editar área")
                                    }
                                    if (!isBuiltIn) {
                                        IconButton(
                                            onClick = { deleteChannelTarget = ch },
                                            modifier = Modifier.testTag("delete_area_${ch.id}")
                                        ) {
                                            Icon(Icons.Filled.Delete, contentDescription = "Eliminar área", tint = MaterialTheme.colorScheme.error)
                                        }
                                    }
                                }
                            }
                            HorizontalDivider()
                        }

                        // Master-only button to normalize built-in channel texts to Mexican Spanish
                        OutlinedButton(
                            onClick = onResetBuiltInChannelsToSpanish,
                            enabled = !isBusy,
                            shape = RoundedCornerShape(SemexRadius.Control),
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("reset_builtin_spanish_button")
                        ) {
                            Icon(Icons.Filled.Translate, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(8.dp))
                            Text("Actualizar textos base a español")
                        }
                    }
                }
            }
        }

        // App Version Card
        item(key = "app_version_card") {
            AppVersionManagementCard(
                appRelease = appRelease,
                isMaster = accessProfile.isMaster,
                onOpenDownload = onOpenUpdateDownload,
                onPublishRelease = onPublishAppRelease,
                onClearRelease = onClearAppRelease
            )
        }

        // Sign out button
        item(key = "sign_out_card") {
            OutlinedButton(
                onClick = { showSignOutConfirm = true },
                colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.error),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.error.copy(alpha = 0.45f)),
                shape = RoundedCornerShape(SemexRadius.Control),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
                    .testTag("sign_out_button")
            ) {
                Icon(Icons.AutoMirrored.Filled.Logout, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text("Cerrar sesión")
            }
        }

        item { Spacer(Modifier.height(20.dp)) }
    }

    // Confirm remove co-master
    if (removeCoMasterTarget != null) {
        val target = removeCoMasterTarget!!
        AlertDialog(
            onDismissRequest = { removeCoMasterTarget = null },
            title = { Text("Quitar Master adjunto") },
            text = { Text("¿Deseas quitar los permisos de Master adjunto a $target?") },
            confirmButton = {
                Button(
                    onClick = {
                        onRemoveCoMaster(target)
                        removeCoMasterTarget = null
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error)
                ) { Text("Quitar") }
            },
            dismissButton = { TextButton(onClick = { removeCoMasterTarget = null }) { Text("Cancelar") } }
        )
    }

    // Area Admin Editor Dialog (Create or Edit)
    if (showCreateAreaAdminDialog || editingAreaAdmin != null) {
        val existing = editingAreaAdmin
        AreaAdminEditorDialog(
            existing = existing,
            channels = allChannels,
            coMasters = coMasters,
            onDismiss = {
                showCreateAreaAdminDialog = false
                editingAreaAdmin = null
            },
            onSave = { email, name, channelIds, active ->
                onSaveAreaAdmin(email, name, channelIds, active, existing != null) {
                    showCreateAreaAdminDialog = false
                    editingAreaAdmin = null
                }
            }
        )
    }

    // Confirm delete area admin
    if (deleteAreaAdminTarget != null) {
        val target = deleteAreaAdminTarget!!
        AlertDialog(
            onDismissRequest = { deleteAreaAdminTarget = null },
            title = { Text("Eliminar administrador") },
            text = { Text("¿Seguro que deseas quitar a ${target.displayName} (${target.resolvedEmail}) como administrador de área?") },
            confirmButton = {
                Button(
                    onClick = {
                        onDeleteAreaAdmin(target.resolvedEmail)
                        deleteAreaAdminTarget = null
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error)
                ) { Text("Eliminar") }
            },
            dismissButton = { TextButton(onClick = { deleteAreaAdminTarget = null }) { Text("Cancelar") } }
        )
    }

    // Channel Editor Dialog (Create or Edit)
    if (showCreateChannelDialog || editingChannel != null) {
        val existing = editingChannel
        ChannelEditorDialog(
            existing = existing,
            onDismiss = {
                showCreateChannelDialog = false
                editingChannel = null
            },
            onSaveNew = { name, subtitle, iconKey, hex, managerName, managerEmail, subCats ->
                onCreateChannel(name, subtitle, iconKey, hex, managerName, managerEmail, subCats) {
                    showCreateChannelDialog = false
                }
            },
            onSaveEdit = { channelId, name, subtitle, managerName, managerEmail, subCats, active ->
                onUpdateChannel(channelId, name, subtitle, managerName, managerEmail, subCats, active) {
                    editingChannel = null
                }
            }
        )
    }

    // Confirm delete custom channel
    if (deleteChannelTarget != null) {
        val target = deleteChannelTarget!!
        AlertDialog(
            onDismissRequest = { deleteChannelTarget = null },
            title = { Text("Eliminar área") },
            text = { Text("¿Deseas eliminar el área \"${target.name}\"?") },
            confirmButton = {
                Button(
                    onClick = {
                        onDeleteChannel(target.id)
                        deleteChannelTarget = null
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error)
                ) { Text("Eliminar") }
            },
            dismissButton = { TextButton(onClick = { deleteChannelTarget = null }) { Text("Cancelar") } }
        )
    }

    // Confirm sign out
    if (showSignOutConfirm) {
        AlertDialog(
            onDismissRequest = { showSignOutConfirm = false },
            title = { Text("Cerrar sesión") },
            text = { Text("¿Deseas cerrar tu sesión en SEMEX?") },
            confirmButton = {
                Button(
                    onClick = {
                        showSignOutConfirm = false
                        onSignOut()
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error),
                    modifier = Modifier.testTag("confirm_sign_out_button")
                ) { Text("Cerrar sesión") }
            },
            dismissButton = { TextButton(onClick = { showSignOutConfirm = false }) { Text("Cancelar") } }
        )
    }
}

@Composable
private fun AreaAdminEditorDialog(
    existing: AreaAdmin?,
    channels: List<ServiceChannel>,
    coMasters: List<String>,
    onDismiss: () -> Unit,
    onSave: (email: String, displayName: String, channelIds: List<String>, active: Boolean) -> Unit
) {
    var email by remember { mutableStateOf(existing?.resolvedEmail ?: "") }
    var displayName by remember { mutableStateOf(existing?.displayName ?: "") }
    val selectedIds = remember {
        mutableStateListOf<String>().apply {
            addAll(existing?.channelIds.orEmpty())
        }
    }
    var active by remember { mutableStateOf(existing?.active ?: true) }
    var errorText by remember { mutableStateOf<String?>(null) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (existing == null) "Agregar administrador de área" else "Editar administrador de área") },
        text = {
            Column(
                modifier = Modifier.heightIn(max = 460.dp).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedTextField(
                    value = email,
                    onValueChange = { if (existing == null) { email = it.trim().take(120); errorText = null } },
                    enabled = existing == null,
                    label = { Text("Correo de Google *") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("area_admin_email_input")
                )
                OutlinedTextField(
                    value = displayName,
                    onValueChange = { displayName = it.take(60); errorText = null },
                    label = { Text("Nombre *") },
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("area_admin_name_input")
                )
                Text(
                    text = "Áreas asignadas (mínimo 1)",
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.Bold
                )
                channels.forEach { ch ->
                    val checked = ch.id in selectedIds
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable {
                                if (checked) selectedIds.remove(ch.id) else selectedIds.add(ch.id)
                                errorText = null
                            }
                            .padding(vertical = 2.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Checkbox(
                            checked = checked,
                            onCheckedChange = { isChecked ->
                                if (isChecked && ch.id !in selectedIds) selectedIds.add(ch.id)
                                else if (!isChecked) selectedIds.remove(ch.id)
                                errorText = null
                            }
                        )
                        Text(ch.name, style = MaterialTheme.typography.bodyMedium)
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("Acceso activo", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                    Switch(checked = active, onCheckedChange = { active = it })
                }
                if (errorText != null) {
                    Text(errorText!!, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val v = VocValidator.validateAreaAdminInput(email, displayName, selectedIds.toList(), coMasters)
                    if (v is ValidationResult.Invalid) {
                        errorText = v.message
                        return@Button
                    }
                    onSave(email.trim().lowercase(), displayName.trim(), selectedIds.toList(), active)
                },
                modifier = Modifier.testTag("save_area_admin_button")
            ) { Text("Guardar") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancelar") } }
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ChannelEditorDialog(
    existing: ServiceChannel?,
    onDismiss: () -> Unit,
    onSaveNew: (String, String, ChannelIconKey, String, String, String, List<String>) -> Unit,
    onSaveEdit: (String, String, String, String, String, List<String>, Boolean) -> Unit
) {
    val palette = listOf("#1428A0", "#F47230", "#0D9488", "#7C3AED", "#B91C1C", "#0284C7")
    var name by remember { mutableStateOf(existing?.name ?: "") }
    var subtitle by remember { mutableStateOf(existing?.subtitle ?: "") }
    var managerName by remember { mutableStateOf(existing?.managerName ?: "") }
    var managerEmail by remember { mutableStateOf(existing?.managerEmail ?: "") }
    var subCatsText by remember { mutableStateOf(existing?.subCategories?.joinToString("\n") ?: "General\nOtros") }
    var active by remember { mutableStateOf(existing?.active ?: true) }
    var iconKey by remember { mutableStateOf(existing?.iconEnum ?: ChannelIconKey.GENERAL) }
    var accentHex by remember { mutableStateOf(existing?.accentHex ?: palette.first()) }
    var errorText by remember { mutableStateOf<String?>(null) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (existing == null) "Nueva área" else "Editar área") },
        text = {
            Column(
                modifier = Modifier.heightIn(max = 480.dp).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it.take(40); errorText = null },
                    label = { Text("Nombre del área *") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = subtitle,
                    onValueChange = { subtitle = it.take(100) },
                    label = { Text("Descripción") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = managerName,
                    onValueChange = { managerName = it.take(60) },
                    label = { Text("Nombre del responsable") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = managerEmail,
                    onValueChange = { managerEmail = it.trim().take(120); errorText = null },
                    label = { Text("Correo de contacto (solo reenvío opcional) *") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = subCatsText,
                    onValueChange = { subCatsText = it; errorText = null },
                    label = { Text("Subcategorías (una por línea) *") },
                    minLines = 3,
                    maxLines = 6,
                    modifier = Modifier.fillMaxWidth()
                )

                if (existing == null) {
                    Text("Ícono", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        ChannelIconKey.entries.forEach { key ->
                            FilterChip(
                                selected = iconKey == key,
                                onClick = { iconKey = key },
                                label = { Text(key.displayLabel) },
                                shape = RoundedCornerShape(SemexRadius.Chip)
                            )
                        }
                    }
                    Text("Color", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        palette.forEach { hex ->
                            val c = Color(android.graphics.Color.parseColor(hex))
                            Box(
                                modifier = Modifier
                                    .size(32.dp)
                                    .clip(CircleShape)
                                    .background(c)
                                    .clickable { accentHex = hex },
                                contentAlignment = Alignment.Center
                            ) {
                                if (accentHex.equals(hex, ignoreCase = true)) {
                                    Box(
                                        modifier = Modifier
                                            .size(12.dp)
                                            .clip(CircleShape)
                                            .background(Color.White)
                                    )
                                }
                            }
                        }
                    }
                } else {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("Área activa", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                        Switch(checked = active, onCheckedChange = { active = it })
                    }
                }

                if (errorText != null) {
                    Text(errorText!!, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val subs = subCatsText.lines().map { it.trim() }.filter { it.isNotEmpty() }.distinct()
                    val v = VocValidator.validateChannelInput(name, subtitle, managerName, managerEmail, subs)
                    if (v is ValidationResult.Invalid) {
                        errorText = v.message
                        return@Button
                    }
                    if (existing == null) {
                        onSaveNew(name, subtitle, iconKey, accentHex, managerName, managerEmail, subs)
                    } else {
                        onSaveEdit(existing.id, name, subtitle, managerName, managerEmail, subs, active)
                    }
                },
                modifier = Modifier.testTag("save_channel_button")
            ) { Text("Guardar") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancelar") } }
    )
}
