package com.example.auth

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import com.example.data.VocValidator
import com.example.ui.theme.SemexRadius

/** Formulario de correo: entrar, crear cuenta o recuperar contraseña. */
@Composable
fun EmailSignInForm(
    isLoading: Boolean,
    messages: @Composable () -> Unit,
    onSignIn: (email: String, password: String) -> Unit,
    onRegister: (name: String, email: String, password: String) -> Unit,
    onForgotPassword: (email: String) -> Unit,
    onInvalidInput: (String) -> Unit
) {
    var isRegistering by rememberSaveable { mutableStateOf(false) }
    var name by rememberSaveable { mutableStateOf("") }
    var email by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }
    var showPassword by rememberSaveable { mutableStateOf(false) }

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
                text = if (isRegistering) "Crear cuenta con correo" else "Entrar con correo",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold
            )
            if (isRegistering) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it.take(80) },
                    label = { Text("Nombre y apellido") },
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("email_name_input")
                )
            }
            OutlinedTextField(
                value = email,
                onValueChange = { email = it.trim().take(120) },
                label = { Text("Correo") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("email_input")
            )
            OutlinedTextField(
                value = password,
                onValueChange = { password = it.take(100) },
                label = { Text(if (isRegistering) "Contraseña (mínimo ${EmailAuthHelper.MIN_PASSWORD_LENGTH} caracteres)" else "Contraseña") },
                singleLine = true,
                visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                trailingIcon = {
                    IconButton(onClick = { showPassword = !showPassword }) {
                        Icon(
                            imageVector = if (showPassword) Icons.Filled.VisibilityOff else Icons.Filled.Visibility,
                            contentDescription = if (showPassword) "Ocultar contraseña" else "Mostrar contraseña"
                        )
                    }
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("password_input")
            )
            // Junto al botón: arriba de la pantalla quedarían fuera de la vista
            messages()
            Button(
                onClick = {
                    when {
                        isRegistering && name.trim().length < 2 -> onInvalidInput("Escribe tu nombre.")
                        !VocValidator.isValidEmail(email) -> onInvalidInput("Escribe un correo válido.")
                        isRegistering && password.length < EmailAuthHelper.MIN_PASSWORD_LENGTH ->
                            onInvalidInput("La contraseña debe tener al menos ${EmailAuthHelper.MIN_PASSWORD_LENGTH} caracteres.")
                        password.isEmpty() -> onInvalidInput("Escribe tu contraseña.")
                        isRegistering -> onRegister(name, email, password)
                        else -> onSignIn(email, password)
                    }
                },
                enabled = !isLoading,
                shape = RoundedCornerShape(SemexRadius.Control),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp)
                    .testTag("email_submit_button")
            ) {
                Text(
                    when {
                        isLoading -> "Un momento..."
                        isRegistering -> "Crear cuenta"
                        else -> "Entrar"
                    }
                )
            }
            TextButton(
                onClick = { isRegistering = !isRegistering },
                enabled = !isLoading,
                modifier = Modifier.testTag("email_toggle_mode_button")
            ) {
                Text(if (isRegistering) "Ya tengo cuenta" else "No tengo cuenta: crear una")
            }
            if (!isRegistering) {
                TextButton(
                    onClick = {
                        if (VocValidator.isValidEmail(email)) onForgotPassword(email)
                        else onInvalidInput("Escribe tu correo arriba y vuelve a tocar \"Olvidé mi contraseña\".")
                    },
                    enabled = !isLoading,
                    modifier = Modifier.testTag("forgot_password_button")
                ) {
                    Text("Olvidé mi contraseña")
                }
            }
        }
    }
}
