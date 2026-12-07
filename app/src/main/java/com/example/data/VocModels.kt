package com.example.data

import androidx.annotation.Keep
import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentId
import com.google.firebase.firestore.IgnoreExtraProperties

enum class AccessRole(val code: String, val label: String) {
    MASTER("MASTER", "Master"),
    MANAGER("MANAGER", "Administrador de área"),
    EMPLOYEE("EMPLOYEE", "Colaborador");

    companion object {
        fun fromCode(code: String?): AccessRole =
            entries.firstOrNull { it.code.equals(code, ignoreCase = true) } ?: EMPLOYEE
    }
}

enum class VocStatus(val code: String, val label: String) {
    SUBMITTED("SUBMITTED", "Recibido"),
    IN_REVIEW("IN_REVIEW", "En revisión"),
    HOLD("HOLD", "En espera"),
    RESOLVED("RESOLVED", "Resuelto");

    companion object {
        fun fromCode(code: String?): VocStatus =
            entries.firstOrNull { it.code.equals(code, ignoreCase = true) } ?: SUBMITTED
    }
}

enum class VocUrgency(val code: String, val label: String) {
    NORMAL("NORMAL", "Normal"),
    HIGH("HIGH", "Alta"),
    CRITICAL("CRITICAL", "Crítica");

    companion object {
        fun fromCode(code: String?): VocUrgency =
            entries.firstOrNull { it.code.equals(code, ignoreCase = true) } ?: NORMAL
    }
}

enum class MealType(val code: String, val label: String) {
    NONE("NONE", "No aplica"),
    LUNCH("LUNCH", "Comida"),
    LATE_NIGHT("LATE_NIGHT", "Turno nocturno");

    companion object {
        fun fromCode(code: String?): MealType =
            entries.firstOrNull { it.code.equals(code, ignoreCase = true) }
                ?: if (code.equals("BREAKFAST", true) || code.equals("DINNER", true)) LUNCH else NONE
    }
}

enum class ChannelIconKey(val code: String, val displayLabel: String) {
    DORMITORY("dormitory", "Dormitorio"),
    CAFETERIA("cafeteria", "Comedor"),
    BUS("bus", "Transporte"),
    PAYROLL("payroll", "Nómina / RH"),
    SAFETY("safety", "Seguridad e Higiene"),
    FACILITY("facility", "Instalaciones"),
    GENERAL("general", "General");

    companion object {
        fun fromCode(code: String?): ChannelIconKey =
            entries.firstOrNull { it.code.equals(code, ignoreCase = true) } ?: GENERAL
    }
}

data class ReplyTemplate(
    val label: String,
    val text: String
)

object ReplyTemplates {
    val all: List<ReplyTemplate> = listOf(
        ReplyTemplate(
            label = "Recibido",
            text = "Gracias por tu VOC. Ya lo recibimos y lo estamos revisando."
        ),
        ReplyTemplate(
            label = "Atendido",
            text = "Ya atendimos tu reporte. Si el problema continúa, envía un nuevo VOC con el folio de referencia."
        ),
        ReplyTemplate(
            label = "Más datos",
            text = "Para darte una solución necesitamos más datos: ¿podrías indicarnos el lugar exacto y el horario?"
        ),
        ReplyTemplate(
            label = "Programado",
            text = "Tu solicitud quedó programada. Te avisaremos aquí cuando esté resuelta."
        )
    )
}

@Keep
@IgnoreExtraProperties
data class AccessConfig(
    val masterEmails: List<String> = emptyList(),
    val updatedBy: String = "",
    val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class AreaAdmin(
    @DocumentId val id: String = "",
    val email: String = "",
    val displayName: String = "",
    val channelIds: List<String> = emptyList(),
    val active: Boolean = true,
    val createdBy: String = "",
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null
) {
    val resolvedEmail: String
        get() = AccessPolicy.normalizeEmail(email.ifBlank { id })
}

@Keep
@IgnoreExtraProperties
data class ServiceChannel(
    @DocumentId val id: String = "",
    val createdBy: String = "",
    val code: String = "",
    val name: String = "",
    val subtitle: String = "",
    val iconKey: String = ChannelIconKey.GENERAL.code,
    val accentHex: String = "#1428A0",
    val managerName: String = "",
    val managerEmail: String = "",
    val subCategories: List<String> = emptyList(),
    val sortOrder: Long = 0L,
    val builtIn: Boolean = false,
    val active: Boolean = true,
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null
) {
    val iconEnum: ChannelIconKey
        get() = ChannelIconKey.fromCode(iconKey)

    val isCafeteriaChannel: Boolean
        get() = code == DefaultChannels.CODE_CAFETERIA || id == DefaultChannels.CODE_CAFETERIA

    val isDormitoryChannel: Boolean
        get() = code == DefaultChannels.CODE_DORMITORY || id == DefaultChannels.CODE_DORMITORY
}

@Keep
@IgnoreExtraProperties
data class VocTicket(
    @DocumentId val id: String = "",
    val userId: String = "",
    val channelId: String = "",
    val channelName: String = "",
    val subCategory: String = "",
    val title: String = "",
    val content: String = "",
    val locationOrMeta: String = "",
    val mealType: String = MealType.NONE.code,
    val rating: Long = 0L,
    val urgency: String = VocUrgency.NORMAL.code,
    val status: String = VocStatus.SUBMITTED.code,
    val anonymousRequested: Boolean = false,
    val authorName: String = "",
    val authorEmail: String = "",
    val managerName: String = "",
    val managerEmail: String = "",
    val emailNotified: Boolean = false,
    val commentCount: Long = 0L,
    val hasPhoto: Boolean = false,
    val firstReplyAt: Timestamp? = null,
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null
) {
    val statusEnum: VocStatus
        get() = VocStatus.fromCode(status)

    val urgencyEnum: VocUrgency
        get() = VocUrgency.fromCode(urgency)

    val mealTypeEnum: MealType
        get() = MealType.fromCode(mealType)

    val isResolved: Boolean
        get() = statusEnum == VocStatus.RESOLVED

    val isOpen: Boolean
        get() = statusEnum != VocStatus.RESOLVED

    val isUnanswered: Boolean
        get() = isOpen && commentCount == 0L

    val folio: String
        get() = id.take(6).uppercase()

    val displayAuthorName: String
        get() = if (anonymousRequested) "Anónimo" else authorName.ifBlank { "Colaborador" }
}

@Keep
@IgnoreExtraProperties
data class VocPhotoAttachment(
    val userId: String = "",
    val mime: String = "image/jpeg",
    val data: String = "",
    val width: Long = 0L,
    val height: Long = 0L,
    val createdAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class VocComment(
    @DocumentId val id: String = "",
    val userId: String = "",
    val ticketId: String = "",
    val ticketAuthorId: String = "",
    val channelId: String = "",
    val authorName: String = "",
    val authorRole: String = AccessRole.MANAGER.code,
    val content: String = "",
    val managerEmail: String = "",
    val emailNotified: Boolean = false,
    val createdAt: Timestamp? = null
) {
    val authorRoleEnum: AccessRole
        get() = AccessRole.fromCode(authorRole)
}

@Keep
@IgnoreExtraProperties
data class CafeteriaMenu(
    @DocumentId val id: String = "",
    val userId: String = "",
    val visibility: String = "company",
    val dateLabel: String = "",
    val mealType: String = MealType.LUNCH.code,
    val mainDish: String = "",
    val subMenu1: String = "",
    val subMenu2: String = "",
    val sideDishes: String = "",
    val ratingSum: Long = 0L,
    val ratingCount: Long = 0L,
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null
) {
    val mealTypeEnum: MealType
        get() = MealType.fromCode(mealType)

    val averageRating: Float
        get() = if (ratingCount > 0L) ratingSum.toFloat() / ratingCount.toFloat() else 0f
}

@Keep
@IgnoreExtraProperties
data class MenuRating(
    @DocumentId val id: String = "",
    val userId: String = "",
    val stars: Long = 0L,
    val createdAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class UserWorkspaceSettings(
    val userId: String = "",
    val autoOpenEmailOnSubmit: Boolean = false,
    val defaultAnonymous: Boolean = false,
    val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class AppReleaseInfo(
    val latestVersionCode: Long = 1L,
    val latestVersionName: String = "1.0",
    val downloadUrl: String = "",
    val releaseNotes: String = "",
    val forceUpdate: Boolean = false,
    val updatedBy: String = "",
    val updatedAt: Timestamp? = null
) {
    fun hasUpdateFor(currentVersionCode: Int): Boolean =
        latestVersionCode > currentVersionCode.toLong() && downloadUrl.startsWith("https://", ignoreCase = true)
}

data class EmailDispatchPayload(
    val ticketId: String,
    val recipientName: String,
    val recipientEmail: String,
    val subject: String,
    val body: String
)

object DefaultChannels {
    const val CODE_DORMITORY = "dormitory"
    const val CODE_CAFETERIA = "cafeteria"
    const val CODE_COMMUTER_BUS = "commuter_bus"
    const val CODE_LABOR_PAYROLL = "labor_payroll"

    val BUILT_IN_IDS: Set<String> = setOf(
        CODE_DORMITORY,
        CODE_CAFETERIA,
        CODE_COMMUTER_BUS,
        CODE_LABOR_PAYROLL
    )

    fun createDefaults(createdByUid: String): List<ServiceChannel> = listOf(
        ServiceChannel(
            id = CODE_DORMITORY,
            createdBy = createdByUid,
            code = CODE_DORMITORY,
            name = "Dormitorio",
            subtitle = "Mantenimiento, limpieza y convivencia en dormitorios",
            iconKey = ChannelIconKey.DORMITORY.code,
            accentHex = "#1428A0",
            managerName = "Administración de Dormitorio",
            managerEmail = "dormitorio-voc@semex.com",
            subCategories = listOf(
                "Mantenimiento",
                "Limpieza",
                "Clima/Agua",
                "Ruido/Convivencia",
                "Seguridad",
                "Otros"
            ),
            sortOrder = 0L,
            builtIn = true,
            active = true
        ),
        ServiceChannel(
            id = CODE_CAFETERIA,
            createdBy = createdByUid,
            code = CODE_CAFETERIA,
            name = "Comedor",
            subtitle = "Menú diario, calidad de alimentos y servicio del comedor",
            iconKey = ChannelIconKey.CAFETERIA.code,
            accentHex = "#F47230",
            managerName = "Administración de Comedor",
            managerEmail = "comedor-voc@semex.com",
            subCategories = listOf(
                "Sabor/Cocción",
                "Higiene/Limpieza",
                "Servicio/Rapidez",
                "Cantidad/Porción",
                "Sugerencia de menú",
                "Instalaciones",
                "Otros"
            ),
            sortOrder = 1L,
            builtIn = true,
            active = true
        ),
        ServiceChannel(
            id = CODE_COMMUTER_BUS,
            createdBy = createdByUid,
            code = CODE_COMMUTER_BUS,
            name = "Transporte de personal",
            subtitle = "Rutas, horarios, unidades y seguridad en traslados",
            iconKey = ChannelIconKey.BUS.code,
            accentHex = "#0D9488",
            managerName = "Coordinación de Transporte",
            managerEmail = "transporte-voc@semex.com",
            subCategories = listOf(
                "Rutas/Horarios",
                "Retraso/Puntualidad",
                "Seguridad vial",
                "Clima/Asientos",
                "Trato del operador",
                "Otros"
            ),
            sortOrder = 2L,
            builtIn = true,
            active = true
        ),
        ServiceChannel(
            id = CODE_LABOR_PAYROLL,
            createdBy = createdByUid,
            code = CODE_LABOR_PAYROLL,
            name = "Relaciones laborales y nómina",
            subtitle = "Consultas de nómina, prestaciones y relaciones laborales",
            iconKey = ChannelIconKey.PAYROLL.code,
            accentHex = "#7C3AED",
            managerName = "Relaciones Laborales y Nómina",
            managerEmail = "rh-nomina@semex.com",
            subCategories = listOf(
                "Nómina/Pagos",
                "Tiempo extra",
                "Vacaciones/Permisos",
                "Prestaciones",
                "Ambiente laboral",
                "Otros"
            ),
            sortOrder = 3L,
            builtIn = true,
            active = true
        )
    )
}
