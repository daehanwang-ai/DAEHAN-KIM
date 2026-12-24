package com.example.auth

/** Traduce los códigos de error de Firebase Auth a mensajes claros para el empleado. */
fun authErrorMessage(code: String?): String = when (code) {
    "ERROR_INVALID_EMAIL" -> "Escribe un correo válido."
    "ERROR_INVALID_CREDENTIAL",
    "ERROR_WRONG_PASSWORD",
    "ERROR_USER_NOT_FOUND",
    "ERROR_INVALID_LOGIN_CREDENTIALS" -> "Correo o contraseña incorrectos."
    "ERROR_EMAIL_ALREADY_IN_USE" ->
        "Ese correo ya tiene una cuenta. Toca \"Ya tengo cuenta\" para entrar, o usa el botón de Google."
    "ERROR_WEAK_PASSWORD" -> "Usa una contraseña más segura, de al menos 8 caracteres."
    "ERROR_OPERATION_NOT_ALLOWED" ->
        "El acceso con correo todavía no está activado. Avisa a Servicios Generales."
    "ERROR_USER_DISABLED" -> "Esta cuenta está desactivada. Avisa a Servicios Generales."
    "ERROR_TOO_MANY_REQUESTS" -> "Demasiados intentos. Espera unos minutos e inténtalo de nuevo."
    "ERROR_NETWORK_REQUEST_FAILED" -> "Sin conexión a internet. Revisa tu señal e inténtalo de nuevo."
    else -> "No se pudo iniciar sesión. Inténtalo de nuevo en unos minutos."
}
