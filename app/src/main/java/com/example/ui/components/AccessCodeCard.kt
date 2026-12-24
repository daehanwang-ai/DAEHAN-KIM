package com.example.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import com.example.data.AccessCode
import com.example.ui.theme.SemexRadius

/** Ajustes (Master): código que confirma que quien entra trabaja en la empresa. */
@Composable
fun AccessCodeCard(
    currentCode: String?,
    isBusy: Boolean,
    onSave: (String) -> Unit,
    onDisable: () -> Unit
) {
    var draft by remember(currentCode) { mutableStateOf("") }
    var confirmChange by remember { mutableStateOf(false) }
    var confirmDisable by remember { mutableStateOf(false) }
    val normalized = AccessCode.normalize(draft)
    val canSave = AccessCode.isValid(normalized) && normalized != currentCode && !isBusy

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
                text = "Código de acceso de empleados",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold
            )
            Text(
                text = if (currentCode == null) {
                    "Sin código: cualquier persona con una cuenta puede entrar. Define uno antes de repartir la app."
                } else {
                    "Código actual: $currentCode"
                },
                style = MaterialTheme.typography.bodyMedium,
                color = if (currentCode == null) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
                fontWeight = if (currentCode == null) FontWeight.Normal else FontWeight.Bold,
                modifier = Modifier.testTag("access_code_status")
            )
            OutlinedTextField(
                value = draft,
                onValueChange = { draft = it.uppercase().take(20) },
                label = { Text(if (currentCode == null) "Código nuevo" else "Cambiar código") },
                supportingText = { Text(AccessCode.FORMAT_MESSAGE) },
                singleLine = true,
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("new_access_code_input")
            )
            Button(
                onClick = { if (currentCode == null) onSave(normalized) else confirmChange = true },
                enabled = canSave,
                shape = RoundedCornerShape(SemexRadius.Control),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("save_access_code_button")
            ) { Text(if (currentCode == null) "Activar código" else "Cambiar código") }
            if (currentCode != null) {
                TextButton(onClick = { confirmDisable = true }, enabled = !isBusy) {
                    Text("Quitar código (acceso abierto)", color = MaterialTheme.colorScheme.error)
                }
            }
        }
    }

    if (confirmChange) {
        AlertDialog(
            onDismissRequest = { confirmChange = false },
            title = { Text("Cambiar código") },
            text = { Text("Todos los empleados tendrán que escribir $normalized una vez para seguir usando la app. Quien ya no trabaja aquí perderá el acceso.") },
            confirmButton = {
                Button(onClick = {
                    confirmChange = false
                    onSave(normalized)
                }) { Text("Cambiar") }
            },
            dismissButton = { TextButton(onClick = { confirmChange = false }) { Text("Cancelar") } }
        )
    }
    if (confirmDisable) {
        AlertDialog(
            onDismissRequest = { confirmDisable = false },
            title = { Text("Quitar código") },
            text = { Text("Cualquier persona con una cuenta podrá entrar y enviar VOC, aunque no trabaje en la empresa.") },
            confirmButton = {
                Button(onClick = {
                    confirmDisable = false
                    onDisable()
                }) { Text("Quitar") }
            },
            dismissButton = { TextButton(onClick = { confirmDisable = false }) { Text("Cancelar") } }
        )
    }
}
