package com.example.data

sealed interface ValidationResult {
    data object Valid : ValidationResult
    data class Invalid(val message: String) : ValidationResult
}

object VocValidator {
    private val EMAIL_REGEX = Regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$")
    private val DAY_KEY_REGEX = Regex("^[0-9]{4}-[0-9]{2}-[0-9]{2}$")

    fun isValidEmail(email: String): Boolean {
        val trimmed = email.trim().lowercase()
        return trimmed.length in 5..120 && EMAIL_REGEX.matches(trimmed)
    }

    fun isValidDayKey(value: String): Boolean = DAY_KEY_REGEX.matches(value.trim())

    fun validateCoMasterEmail(
        email: String,
        existingCoMasters: List<String>
    ): ValidationResult {
        val normalized = AccessPolicy.normalizeEmail(email)
        if (!isValidEmail(normalized)) {
            return ValidationResult.Invalid("Ingresa un correo de Google válido.")
        }
        if (AccessPolicy.isOwnerEmail(normalized)) {
            return ValidationResult.Invalid("El propietario ya es Master permanente.")
        }
        val current = existingCoMasters.map { AccessPolicy.normalizeEmail(it) }
        if (normalized in current) {
            return ValidationResult.Invalid("Este correo ya está registrado como Master adjunto.")
        }
        if (current.size >= AccessPolicy.MAX_CO_MASTERS) {
            return ValidationResult.Invalid("Se permite un máximo de ${AccessPolicy.MAX_CO_MASTERS} Masters adjuntos.")
        }
        return ValidationResult.Valid
    }

    fun validateAreaAdminInput(
        email: String,
        displayName: String,
        channelIds: List<String>,
        coMasters: List<String>
    ): ValidationResult {
        val normalized = AccessPolicy.normalizeEmail(email)
        if (!isValidEmail(normalized)) {
            return ValidationResult.Invalid("Ingresa un correo de Google válido.")
        }
        if (AccessPolicy.isOwnerEmail(normalized)) {
            return ValidationResult.Invalid("El propietario ya tiene acceso completo a todas las áreas.")
        }
        if (normalized in coMasters.map { AccessPolicy.normalizeEmail(it) }) {
            return ValidationResult.Invalid("Este correo ya es Master adjunto con acceso total.")
        }
        if (displayName.trim().length !in 1..60) {
            return ValidationResult.Invalid("Ingresa un nombre válido (1 a 60 caracteres).")
        }
        val cleanIds = channelIds.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        if (cleanIds.size !in 1..20) {
            return ValidationResult.Invalid("Selecciona al menos 1 área (máximo 20).")
        }
        return ValidationResult.Valid
    }

    fun validateVocInput(
        title: String,
        content: String,
        subCategory: String,
        locationOrMeta: String,
        rating: Int,
        managerEmail: String
    ): ValidationResult {
        val cleanSub = subCategory.trim()
        val cleanTitle = title.trim()
        val cleanContent = content.trim()
        if (cleanSub.isEmpty() || cleanSub.length > 40) {
            return ValidationResult.Invalid("Selecciona una subcategoría antes de enviar.")
        }
        if (cleanTitle.length < 2) {
            return ValidationResult.Invalid("El título debe tener al menos 2 caracteres.")
        }
        if (cleanTitle.length > 100) {
            return ValidationResult.Invalid("El título no puede exceder 100 caracteres.")
        }
        if (cleanContent.length < 5) {
            return ValidationResult.Invalid("Escribe al menos 5 caracteres en el detalle.")
        }
        if (cleanContent.length > 2000) {
            return ValidationResult.Invalid("El detalle no puede exceder 2,000 caracteres.")
        }
        if (locationOrMeta.trim().length > 80) {
            return ValidationResult.Invalid("El lugar o referencia no puede exceder 80 caracteres.")
        }
        if (rating !in 0..5) {
            return ValidationResult.Invalid("La calificación debe estar entre 0 y 5.")
        }
        if (!isValidEmail(managerEmail)) {
            return ValidationResult.Invalid("El correo de contacto del área no es válido.")
        }
        return ValidationResult.Valid
    }

    fun validateChannelInput(
        name: String,
        subtitle: String,
        managerName: String,
        managerEmail: String,
        subCategories: List<String>
    ): ValidationResult {
        if (name.trim().length !in 1..40) {
            return ValidationResult.Invalid("El nombre del área debe tener entre 1 y 40 caracteres.")
        }
        if (subtitle.trim().length > 100) {
            return ValidationResult.Invalid("La descripción no puede exceder 100 caracteres.")
        }
        if (managerName.trim().length > 60) {
            return ValidationResult.Invalid("El nombre del responsable no puede exceder 60 caracteres.")
        }
        if (!isValidEmail(managerEmail)) {
            return ValidationResult.Invalid("Ingresa un correo de contacto válido.")
        }
        val cleanCats = subCategories.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        if (cleanCats.isEmpty() || cleanCats.size > 15) {
            return ValidationResult.Invalid("Ingresa entre 1 y 15 subcategorías.")
        }
        if (cleanCats.any { it.length > 40 }) {
            return ValidationResult.Invalid("Cada subcategoría puede tener máximo 40 caracteres.")
        }
        return ValidationResult.Valid
    }

    fun validateCafeteriaMenuInput(
        dateLabel: String,
        mealType: MealType,
        mainDish: String,
        subMenu1: String,
        subMenu2: String,
        sideDishes: String
    ): ValidationResult {
        if (!isValidDayKey(dateLabel)) {
            return ValidationResult.Invalid("Selecciona una fecha válida (AAAA-MM-DD).")
        }
        if (mealType != MealType.LUNCH && mealType != MealType.LATE_NIGHT) {
            return ValidationResult.Invalid("El turno debe ser Comida o Turno nocturno.")
        }
        if (mainDish.trim().length !in 1..80) {
            return ValidationResult.Invalid("Ingresa el plato principal (1 a 80 caracteres).")
        }
        if (subMenu1.trim().length > 80) {
            return ValidationResult.Invalid("El Submenú 1 no puede exceder 80 caracteres.")
        }
        if (subMenu2.trim().length > 80) {
            return ValidationResult.Invalid("El Submenú 2 no puede exceder 80 caracteres.")
        }
        if (sideDishes.trim().length > 250) {
            return ValidationResult.Invalid("Los acompañamientos no pueden exceder 250 caracteres.")
        }
        return ValidationResult.Valid
    }

    fun validateCommentInput(content: String): ValidationResult {
        val clean = content.trim()
        if (clean.isEmpty()) {
            return ValidationResult.Invalid("Escribe una respuesta antes de enviar.")
        }
        if (clean.length > 1000) {
            return ValidationResult.Invalid("La respuesta no puede exceder 1,000 caracteres.")
        }
        return ValidationResult.Valid
    }

    fun sanitizeChannelCode(raw: String, fallbackSuffix: String): String {
        val cleaned = raw.lowercase()
            .replace(Regex("[^a-z0-9]+"), "_")
            .trim('_')
            .take(36)
        return if (cleaned.length >= 2) cleaned else "area_$fallbackSuffix".take(40)
    }
}
