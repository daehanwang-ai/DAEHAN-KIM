package com.example.data

import android.content.Context
import android.content.Intent
import android.net.Uri
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

object EmailDispatchRouter {

    fun buildTicketDispatch(ticket: VocTicket): EmailDispatchPayload {
        val dateText = SimpleDateFormat("dd/MM/yyyy HH:mm", Locale.forLanguageTag("es-MX"))
            .format(ticket.createdAt?.toDate() ?: Date())
        val authorLine = if (ticket.anonymousRequested) {
            "Anónimo"
        } else {
            val emailPart = if (ticket.authorEmail.isNotBlank()) " (${ticket.authorEmail})" else ""
            "${ticket.authorName.ifBlank { "Colaborador" }}$emailPart"
        }
        val ratingLine = if (ticket.rating > 0L) "\n- Calificación: ${ticket.rating} / 5" else ""
        val mealLine = if (ticket.mealTypeEnum != MealType.NONE) "\n- Turno: ${ticket.mealTypeEnum.label}" else ""
        val locationLine = if (ticket.locationOrMeta.isNotBlank()) "\n- Lugar / Referencia: ${ticket.locationOrMeta}" else ""

        val subject = "[SEMEX VOC][${ticket.channelName}][${ticket.subCategory}] ${ticket.title} (Folio ${ticket.folio})"
        val body = buildString {
            appendLine("Reenvío opcional de VOC registrado en SEMEX.")
            appendLine()
            appendLine("■ Folio: ${ticket.folio}")
            appendLine("■ Área: ${ticket.channelName}")
            appendLine("■ Subcategoría: ${ticket.subCategory}")
            appendLine("■ Urgencia: ${ticket.urgencyEnum.label}")
            appendLine("■ Estado actual: ${ticket.statusEnum.label}")
            appendLine("■ Responsable: ${ticket.managerName} (${ticket.managerEmail})")
            appendLine("■ Autor: $authorLine")
            appendLine("■ Fecha: $dateText")
            if (locationLine.isNotEmpty()) appendLine(locationLine.trimStart('\n'))
            if (mealLine.isNotEmpty()) appendLine(mealLine.trimStart('\n'))
            if (ratingLine.isNotEmpty()) appendLine(ratingLine.trimStart('\n'))
            appendLine()
            appendLine("■ Título")
            appendLine(ticket.title)
            appendLine()
            appendLine("■ Detalle")
            appendLine(ticket.content)
        }

        return EmailDispatchPayload(
            ticketId = ticket.id,
            recipientName = ticket.managerName,
            recipientEmail = ticket.managerEmail.trim().lowercase(),
            subject = subject,
            body = body
        )
    }

    fun createEmailIntent(payload: EmailDispatchPayload): Intent {
        val mailtoUri = Uri.parse(
            "mailto:${Uri.encode(payload.recipientEmail)}" +
                "?subject=${Uri.encode(payload.subject)}" +
                "&body=${Uri.encode(payload.body)}"
        )
        return Intent(Intent.ACTION_SENDTO, mailtoUri).apply {
            putExtra(Intent.EXTRA_EMAIL, arrayOf(payload.recipientEmail))
            putExtra(Intent.EXTRA_SUBJECT, payload.subject)
            putExtra(Intent.EXTRA_TEXT, payload.body)
        }
    }

    fun launchEmailClient(context: Context, payload: EmailDispatchPayload): Boolean {
        return try {
            val intent = createEmailIntent(payload)
            val chooser = Intent.createChooser(intent, "Enviar por correo")
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(chooser)
            true
        } catch (_: Exception) {
            false
        }
    }
}
