package com.example.data

import androidx.annotation.Keep
import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentId
import com.google.firebase.firestore.IgnoreExtraProperties

/** Aviso interno de Administración a los responsables de un área (un documento por área). */
@Keep
@IgnoreExtraProperties
data class AreaNotice(
    @DocumentId val id: String = "",
    val groupId: String = "",
    val channelId: String = "",
    val channelName: String = "",
    val title: String = "",
    val body: String = "",
    val linkUrl: String = "",
    val createdBy: String = "",
    val authorName: String = "",
    val createdAt: Timestamp? = null
)

/** Un mismo envío a varias áreas se muestra como una sola tarjeta. */
data class NoticeGroup(
    val groupId: String,
    val title: String,
    val body: String,
    val linkUrl: String,
    val authorName: String,
    val createdAt: Timestamp?,
    val channelNames: List<String>,
    val noticeIds: List<String>
)

fun groupNotices(notices: List<AreaNotice>): List<NoticeGroup> =
    notices.groupBy { it.groupId }
        .map { (groupId, items) ->
            val first = items.first()
            NoticeGroup(
                groupId = groupId,
                title = first.title,
                body = first.body,
                linkUrl = first.linkUrl,
                authorName = first.authorName,
                createdAt = first.createdAt,
                channelNames = items.map { it.channelName }.sorted(),
                noticeIds = items.map { it.id }
            )
        }
        .sortedByDescending { it.createdAt?.seconds ?: Long.MAX_VALUE }

/** Publicación de un área para los empleados: imagen (menú JPG), enlace (PDF) o texto. */
@Keep
@IgnoreExtraProperties
data class AreaPost(
    @DocumentId val id: String = "",
    val channelId: String = "",
    val channelName: String = "",
    val title: String = "",
    val body: String = "",
    val linkUrl: String = "",
    val hasImage: Boolean = false,
    val createdBy: String = "",
    val authorName: String = "",
    val createdAt: Timestamp? = null
)

object AreaContentValidator {
    const val MAX_TITLE = 100
    const val MAX_POST_BODY = 1000
    const val MAX_NOTICE_BODY = 2000
    private val HTTPS_URL = Regex("^https://\\S{3,490}$")

    fun validatePost(title: String, body: String, linkUrl: String, hasImage: Boolean): ValidationResult {
        validateTitle(title)?.let { return it }
        if (body.trim().length > MAX_POST_BODY) {
            return ValidationResult.Invalid("La descripción no puede exceder 1,000 caracteres.")
        }
        validateLink(linkUrl)?.let { return it }
        if (!hasImage && linkUrl.isBlank() && body.isBlank()) {
            return ValidationResult.Invalid("Agrega una imagen, un enlace o una descripción.")
        }
        return ValidationResult.Valid
    }

    fun validateNotice(title: String, body: String, linkUrl: String, areaCount: Int): ValidationResult {
        if (areaCount < 1) {
            return ValidationResult.Invalid("Selecciona al menos un área.")
        }
        validateTitle(title)?.let { return it }
        if (body.trim().length !in 1..MAX_NOTICE_BODY) {
            return ValidationResult.Invalid("Escribe el mensaje (máximo 2,000 caracteres).")
        }
        return validateLink(linkUrl) ?: ValidationResult.Valid
    }

    private fun validateTitle(title: String): ValidationResult.Invalid? =
        if (title.trim().length !in 2..MAX_TITLE) {
            ValidationResult.Invalid("Escribe un título (2 a 100 caracteres).")
        } else null

    private fun validateLink(linkUrl: String): ValidationResult.Invalid? =
        if (linkUrl.isNotBlank() && !HTTPS_URL.matches(linkUrl.trim())) {
            ValidationResult.Invalid("El enlace debe empezar con https:// y no llevar espacios.")
        } else null
}
