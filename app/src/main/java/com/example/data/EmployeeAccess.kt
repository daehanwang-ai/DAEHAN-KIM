package com.example.data

import com.google.firebase.Timestamp

/**
 * Estado del código de acceso para esta cuenta.
 * El registro vale solo si es posterior al último cambio de código (igual que isEmployee() en firestore.rules).
 */
data class EnrollmentStatus(
    val required: Boolean = false,
    val requiredSince: Timestamp? = null,
    val joinedAt: Timestamp? = null
) {
    val isRegistered: Boolean
        get() = !required || (joinedAt != null && requiredSince != null && joinedAt >= requiredSince)
}

object AccessCode {
    const val WRONG_MESSAGE = "Código incorrecto. Revisa el que publicó Servicios Generales."
    const val FORMAT_MESSAGE = "Usa de 6 a 20 letras, números o guiones."
    private val FORMAT = Regex("^[A-Z0-9-]{6,20}$")

    fun normalize(raw: String): String = raw.filterNot { it.isWhitespace() }.uppercase()

    fun isValid(code: String): Boolean = FORMAT.matches(code)
}
