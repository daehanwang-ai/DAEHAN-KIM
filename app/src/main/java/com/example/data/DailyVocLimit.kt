package com.example.data

import androidx.annotation.Keep
import com.google.firebase.Timestamp
import com.google.firebase.firestore.IgnoreExtraProperties

/**
 * Límite de 1 VOC por persona y día (documento voc_limits/{uid}).
 * El servidor lo aplica en firestore.rules; aquí solo se usa para avisar antes de escribir.
 */
@Keep
@IgnoreExtraProperties
data class DailyVocLimit(
    val userId: String = "",
    val lastTicketId: String = "",
    val lastVocAt: Timestamp? = null
) {
    val folio: String
        get() = lastTicketId.take(6).uppercase()

    fun isUsedOn(nowMillis: Long): Boolean {
        val last = lastVocAt?.toDate()?.time ?: return false
        return localDay(last) >= localDay(nowMillis)
    }

    companion object {
        const val USED_MESSAGE = "Ya enviaste tu VOC de hoy. Podrás enviar otro mañana."

        // Querétaro usa UTC-6 todo el año; igual que localDay() en firestore.rules.
        private const val LOCAL_OFFSET_MS = 6L * 60L * 60L * 1000L
        private const val DAY_MS = 24L * 60L * 60L * 1000L

        private fun localDay(millis: Long): Long = Math.floorDiv(millis - LOCAL_OFFSET_MS, DAY_MS)
    }
}

/** VOC registrado. [queuedOffline]: guardado en el teléfono, se enviará al recuperar internet. */
data class VocSubmission(
    val ticket: VocTicket,
    val queuedOffline: Boolean
)
