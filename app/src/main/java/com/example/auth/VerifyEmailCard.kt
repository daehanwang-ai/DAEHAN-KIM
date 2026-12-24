package com.example.auth

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.ui.theme.SemexRadius
import kotlinx.coroutines.launch

/**
 * Para responsables que entran con correo y contraseña (sin Google). Sin correo verificado las reglas no dan
 * permisos de responsable, porque alguien podría registrarse con el correo de otra persona.
 *
 * [onSend] devuelve null o el mensaje de error; [onCheck], si el correo ya está verificado.
 */
@Composable
fun VerifyEmailCard(
    email: String,
    onSend: suspend () -> String?,
    onCheck: suspend () -> Boolean,
    onVerified: () -> Unit
) {
    val scope = rememberCoroutineScope()
    var isSent by rememberSaveable { mutableStateOf(false) }
    var isBusy by remember { mutableStateOf(false) }
    var problem by remember { mutableStateOf<String?>(null) }

    fun run(action: suspend () -> Unit) {
        isBusy = true
        problem = null
        scope.launch {
            action()
            isBusy = false
        }
    }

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
                text = "¿Eres responsable de un área?",
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold
            )
            Text(
                text = if (isSent) {
                    "Enviamos un enlace a $email. Ábrelo y después toca \"Ya lo verifiqué\". Revisa también el correo no deseado."
                } else {
                    "Verifica tu correo para administrar tu área. Si solo envías VOC, no hace falta."
                },
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            problem?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
            }
            OutlinedButton(
                onClick = {
                    run {
                        problem = onSend()
                        if (problem == null) isSent = true
                    }
                },
                enabled = !isBusy,
                shape = RoundedCornerShape(SemexRadius.Control),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("send_verification_button")
            ) { Text(if (isSent) "Enviar otra vez" else "Verificar mi correo") }
            if (isSent) {
                Button(
                    onClick = {
                        run {
                            if (onCheck()) onVerified()
                            else problem = "Aún no aparece verificado. Abre el enlace del correo y vuelve a tocar aquí."
                        }
                    },
                    enabled = !isBusy,
                    shape = RoundedCornerShape(SemexRadius.Control),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("check_verification_button")
                ) { Text("Ya lo verifiqué") }
            }
        }
    }
}
