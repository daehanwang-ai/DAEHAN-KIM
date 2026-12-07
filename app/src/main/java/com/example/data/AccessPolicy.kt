package com.example.data

/**
 * Pure Kotlin role and permission evaluator aligned 1:1 with SEMEX v2.0 Firestore security rules.
 * channel.managerEmail is strictly a contact address for optional forwarding — never a permission.
 */
object AccessPolicy {
    const val OWNER_EMAIL: String = "daehanwang@gmail.com"
    const val MAX_CO_MASTERS: Int = 3

    fun normalizeEmail(email: String?): String = email?.trim()?.lowercase().orEmpty()

    fun isOwnerEmail(email: String?): Boolean = normalizeEmail(email) == OWNER_EMAIL

    fun resolve(
        email: String?,
        coMasters: List<String>,
        adminAccount: AreaAdmin?
    ): AccessProfile {
        val normalized = normalizeEmail(email)
        if (normalized.isEmpty()) {
            return AccessProfile(
                email = "",
                role = AccessRole.EMPLOYEE,
                isOwner = false,
                managedChannelIds = emptySet()
            )
        }
        if (normalized == OWNER_EMAIL) {
            return AccessProfile(
                email = normalized,
                role = AccessRole.MASTER,
                isOwner = true,
                managedChannelIds = emptySet()
            )
        }
        val normalizedCoMasters = coMasters.map { normalizeEmail(it) }.filter { it.isNotEmpty() && it != OWNER_EMAIL }
        if (normalized in normalizedCoMasters) {
            return AccessProfile(
                email = normalized,
                role = AccessRole.MASTER,
                isOwner = false,
                managedChannelIds = emptySet()
            )
        }
        if (adminAccount != null &&
            adminAccount.active &&
            normalizeEmail(adminAccount.email) == normalized &&
            adminAccount.channelIds.isNotEmpty()
        ) {
            return AccessProfile(
                email = normalized,
                role = AccessRole.MANAGER,
                isOwner = false,
                managedChannelIds = adminAccount.channelIds.map { it.trim() }.filter { it.isNotEmpty() }.toSet()
            )
        }
        return AccessProfile(
            email = normalized,
            role = AccessRole.EMPLOYEE,
            isOwner = false,
            managedChannelIds = emptySet()
        )
    }
}

data class AccessProfile(
    val email: String = "",
    val role: AccessRole = AccessRole.EMPLOYEE,
    val isOwner: Boolean = false,
    val managedChannelIds: Set<String> = emptySet()
) {
    val isMaster: Boolean
        get() = role == AccessRole.MASTER

    val isCoMaster: Boolean
        get() = role == AccessRole.MASTER && !isOwner

    val isAreaAdmin: Boolean
        get() = role == AccessRole.MANAGER

    val isAdmin: Boolean
        get() = isMaster || isAreaAdmin

    val roleTitle: String
        get() = when {
            isOwner -> "Master (propietario)"
            isCoMaster -> "Master adjunto"
            isAreaAdmin -> "Administrador de área"
            else -> "Colaborador"
        }

    fun administers(channelId: String): Boolean =
        isMaster || (isAreaAdmin && channelId in managedChannelIds)

    fun canViewTicket(ticket: VocTicket, currentUserId: String): Boolean =
        ticket.userId == currentUserId || administers(ticket.channelId)

    fun canReply(channelId: String): Boolean = administers(channelId)

    fun canChangeStatus(ticket: VocTicket): Boolean =
        isMaster || (administers(ticket.channelId) && !ticket.isResolved)

    fun canDeleteTicket(): Boolean = isMaster

    fun canManageMenus(): Boolean = administers(DefaultChannels.CODE_CAFETERIA)

    fun canManageAreaAdmins(): Boolean = isMaster

    fun canManageCoMasters(): Boolean = isOwner

    fun canPurgeAllVoc(): Boolean = isOwner
}
