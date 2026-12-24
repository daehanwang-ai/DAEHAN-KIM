package com.example

import com.example.data.AccessCode
import com.example.data.AccessConfig
import com.example.data.AccessPolicy
import com.example.data.AccessProfile
import com.example.data.AppReleaseInfo
import com.example.data.AreaAdmin
import com.example.data.AreaNotice
import com.example.data.AreaPost
import com.example.data.CafeteriaMenu
import com.example.data.CompressedPhoto
import com.example.data.DailyVocLimit
import com.example.data.DefaultChannels
import com.example.data.EnrollmentStatus
import com.example.data.PurgeMode
import com.example.data.ServiceChannel
import com.example.data.UserWorkspaceSettings
import com.example.data.VocComment
import com.example.data.VocPhotoAttachment
import com.example.data.VocRepository
import com.example.data.VocStatus
import com.example.data.VocSubmission
import com.example.data.VocTicket
import com.google.firebase.Timestamp
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import java.util.Date

/** Repositorio en memoria con las mismas reglas de acceso que firestore.rules. */
internal class FakeSemexRepository : VocRepository {
    private val accessConfig = MutableStateFlow(AccessConfig())
    private val admins = MutableStateFlow<Map<String, AreaAdmin>>(emptyMap())
    private val channels = MutableStateFlow<List<ServiceChannel>>(emptyList())
    private val tickets = MutableStateFlow<List<VocTicket>>(emptyList())
    private val photos = mutableMapOf<String, VocPhotoAttachment>()
    private val comments = MutableStateFlow<Map<String, List<VocComment>>>(emptyMap())
    private val menus = MutableStateFlow<List<CafeteriaMenu>>(emptyList())
    private val ratings = mutableMapOf<Pair<String, String>, Int>()
    private val settings = MutableStateFlow<Map<String, UserWorkspaceSettings>>(emptyMap())
    private val appRelease = MutableStateFlow<AppReleaseInfo?>(null)
    private var idSeq = 1

    private val accessCode = MutableStateFlow<Pair<String, Timestamp>?>(null)
    private val members = MutableStateFlow<Map<String, Timestamp>>(emptyMap())
    private val limits = MutableStateFlow<Map<String, DailyVocLimit>>(emptyMap())
    private val notices = MutableStateFlow<List<AreaNotice>>(emptyList())
    private val posts = MutableStateFlow<List<AreaPost>>(emptyList())
    private val postImages = mutableMapOf<String, VocPhotoAttachment>()
    private var clock = 1_000L

    /** Menús consultados por loadMyMenuRatings, para vigilar lecturas repetidas. */
    val ratingLookups = mutableListOf<String>()

    /** Retraso simulado de red al cargar la foto de un VOC. */
    val photoDelays = mutableMapOf<String, Long>()

    private fun tick() = Timestamp(clock++, 0)

    override fun observeAccessConfig(userId: String): Flow<AccessConfig> = accessConfig

    override fun observeMyAreaAdmin(userId: String, normalizedEmail: String): Flow<AreaAdmin?> =
        admins.map { it[normalizedEmail] }

    override fun observeAllAreaAdmins(userId: String, isMaster: Boolean): Flow<List<AreaAdmin>> =
        admins.map { if (isMaster) it.values.toList() else emptyList() }

    override suspend fun fetchAccessProfileOnce(userId: String, normalizedEmail: String): Result<AccessProfile> =
        Result.success(AccessPolicy.resolve(normalizedEmail, accessConfig.value.masterEmails, admins.value[normalizedEmail]))

    override suspend fun updateCoMasters(userId: String, normalizedOwnerEmail: String, masterEmails: List<String>): Result<Unit> {
        if (!AccessPolicy.isOwnerEmail(normalizedOwnerEmail)) return Result.failure(IllegalAccessException("Solo propietario"))
        accessConfig.value = AccessConfig(masterEmails = masterEmails.map { it.lowercase() }, updatedBy = userId, updatedAt = Timestamp.now())
        return Result.success(Unit)
    }

    override suspend fun saveAreaAdmin(
        userId: String,
        isMaster: Boolean,
        email: String,
        displayName: String,
        channelIds: List<String>,
        active: Boolean,
        isUpdate: Boolean
    ): Result<Unit> {
        if (!isMaster) return Result.failure(IllegalAccessException("Solo Master"))
        val norm = AccessPolicy.normalizeEmail(email)
        admins.value = admins.value + (norm to AreaAdmin(id = norm, email = norm, displayName = displayName, channelIds = channelIds, active = active, createdBy = userId))
        return Result.success(Unit)
    }

    override suspend fun deleteAreaAdmin(userId: String, isMaster: Boolean, email: String): Result<Unit> {
        if (!isMaster) return Result.failure(IllegalAccessException("Solo Master"))
        admins.value = admins.value - AccessPolicy.normalizeEmail(email)
        return Result.success(Unit)
    }

    override fun observeChannels(userId: String, isMaster: Boolean): Flow<List<ServiceChannel>> =
        channels.map { list -> if (isMaster) list else list.filter { it.active } }

    override suspend fun ensureDefaultChannelsOnce(userId: String, isMaster: Boolean): Result<Unit> {
        if (isMaster && channels.value.isEmpty()) {
            channels.value = DefaultChannels.createDefaults(userId)
        }
        return Result.success(Unit)
    }

    override suspend fun resetBuiltInChannelsToSpanish(userId: String, isMaster: Boolean): Result<Unit> {
        if (!isMaster) return Result.failure(IllegalAccessException("Solo Master"))
        channels.value = DefaultChannels.createDefaults(userId)
        return Result.success(Unit)
    }

    override suspend fun createChannel(userId: String, isMaster: Boolean, channel: ServiceChannel): Result<String> {
        if (!isMaster) return Result.failure(IllegalAccessException("Solo Master"))
        val saved = channel.copy(id = "ch_${idSeq++}")
        channels.value = channels.value + saved
        return Result.success(saved.id)
    }

    override suspend fun updateChannelRouting(
        userId: String,
        isMaster: Boolean,
        channelId: String,
        name: String,
        subtitle: String,
        managerName: String,
        managerEmail: String,
        subCategories: List<String>,
        active: Boolean
    ): Result<Unit> {
        if (!isMaster) return Result.failure(IllegalAccessException("Solo Master"))
        channels.value = channels.value.map {
            if (it.id == channelId) it.copy(name = name, subtitle = subtitle, managerName = managerName, managerEmail = managerEmail, subCategories = subCategories, active = active)
            else it
        }
        return Result.success(Unit)
    }

    override suspend fun deleteChannel(userId: String, isMaster: Boolean, channelId: String): Result<Unit> {
        if (!isMaster) return Result.failure(IllegalAccessException("Solo Master"))
        channels.value = channels.value.filterNot { it.id == channelId }
        return Result.success(Unit)
    }

    override fun observeTickets(userId: String, profile: AccessProfile, nowMillis: Long): Flow<List<VocTicket>> =
        tickets.map { list ->
            list.filter { profile.canViewTicket(it, userId) }
        }

    override suspend fun submitVocTicket(
        userId: String,
        userName: String,
        userEmail: String,
        ticket: VocTicket,
        compressedPhoto: CompressedPhoto?
    ): Result<VocSubmission> {
        if (limits.value[userId]?.isUsedOn(System.currentTimeMillis()) == true) {
            return Result.failure(IllegalStateException(DailyVocLimit.USED_MESSAGE))
        }
        val id = "voc_${idSeq++}_xyz"
        limits.value = limits.value + (userId to DailyVocLimit(userId, id, Timestamp(Date())))
        val saved = ticket.copy(
            id = id,
            userId = userId,
            authorName = if (ticket.anonymousRequested) "Anónimo" else userName,
            authorEmail = if (ticket.anonymousRequested) "" else userEmail.lowercase(),
            hasPhoto = compressedPhoto != null,
            createdAt = Timestamp(Date()),
            updatedAt = Timestamp(Date())
        )
        tickets.value = listOf(saved) + tickets.value
        if (compressedPhoto != null) {
            photos[id] = VocPhotoAttachment(userId = userId, data = compressedPhoto.base64, width = compressedPhoto.width.toLong(), height = compressedPhoto.height.toLong())
        }
        return Result.success(VocSubmission(saved, queuedOffline = false))
    }

    override fun observeDailyVocLimit(userId: String): Flow<DailyVocLimit> =
        limits.map { it[userId] ?: DailyVocLimit() }

    override suspend fun loadTicketPhoto(userId: String, ticketId: String): Result<VocPhotoAttachment?> {
        delay(photoDelays[ticketId] ?: 0L)
        return Result.success(photos[ticketId])
    }

    override suspend fun updateVocStatus(userId: String, profile: AccessProfile, ticket: VocTicket, newStatus: VocStatus): Result<Unit> {
        if (!profile.canChangeStatus(ticket)) return Result.failure(IllegalAccessException("No permitido"))
        tickets.value = tickets.value.map { if (it.id == ticket.id) it.copy(status = newStatus.code, updatedAt = Timestamp.now()) else it }
        return Result.success(Unit)
    }

    override suspend fun markTicketEmailNotified(userId: String, profile: AccessProfile, ticket: VocTicket): Result<Unit> {
        tickets.value = tickets.value.map { if (it.id == ticket.id) it.copy(emailNotified = true) else it }
        return Result.success(Unit)
    }

    override suspend fun deleteVocTicket(userId: String, isMaster: Boolean, ticket: VocTicket): Result<Unit> {
        if (!isMaster) return Result.failure(IllegalAccessException("Solo Master"))
        tickets.value = tickets.value.filterNot { it.id == ticket.id }
        return Result.success(Unit)
    }

    override suspend fun purgeVocTickets(userId: String, profile: AccessProfile, mode: PurgeMode, nowMillis: Long): Result<Int> {
        if (!profile.isMaster) return Result.failure(IllegalAccessException("Solo Master"))
        if (mode == PurgeMode.ALL_VOC && !profile.isOwner) return Result.failure(IllegalAccessException("Solo propietario"))
        val before = tickets.value.size
        tickets.value = when (mode) {
            PurgeMode.RESOLVED_ONLY -> tickets.value.filterNot { it.isResolved }
            PurgeMode.OLDER_THAN_60_DAYS -> tickets.value.filter { (nowMillis - (it.createdAt?.toDate()?.time ?: nowMillis)) <= 60L * 86400_000L }
            PurgeMode.ALL_VOC -> emptyList()
        }
        return Result.success(before - tickets.value.size)
    }

    override fun observeComments(userId: String, profile: AccessProfile, ticket: VocTicket): Flow<List<VocComment>> =
        comments.map { it[ticket.id].orEmpty() }

    override suspend fun addAdminReply(
        userId: String,
        profile: AccessProfile,
        ticket: VocTicket,
        authorName: String,
        content: String,
        resolveAfter: Boolean
    ): Result<VocComment> {
        if (!profile.canReply(ticket.channelId)) return Result.failure(IllegalAccessException("Sin permiso"))
        val comment = VocComment(
            id = "cmt_${idSeq++}",
            userId = userId,
            ticketId = ticket.id,
            ticketAuthorId = ticket.userId,
            channelId = ticket.channelId,
            authorName = authorName,
            authorRole = if (profile.isMaster) "MASTER" else "MANAGER",
            content = content,
            managerEmail = ticket.managerEmail,
            createdAt = Timestamp.now()
        )
        comments.value = comments.value + (ticket.id to (comments.value[ticket.id].orEmpty() + comment))
        tickets.value = tickets.value.map {
            if (it.id == ticket.id) {
                it.copy(
                    commentCount = it.commentCount + 1,
                    firstReplyAt = it.firstReplyAt ?: Timestamp.now(),
                    status = if (resolveAfter) VocStatus.RESOLVED.code else it.status,
                    updatedAt = Timestamp.now()
                )
            } else it
        }
        return Result.success(comment)
    }

    override suspend fun deleteComment(userId: String, profile: AccessProfile, ticketId: String, commentId: String): Result<Unit> {
        comments.value = comments.value + (ticketId to comments.value[ticketId].orEmpty().filterNot { it.id == commentId })
        tickets.value = tickets.value.map { if (it.id == ticketId) it.copy(commentCount = (it.commentCount - 1).coerceAtLeast(0)) else it }
        return Result.success(Unit)
    }

    override fun observeCafeteriaMenus(userId: String, minDateLabel: String, maxDateLabel: String, live: Boolean): Flow<List<CafeteriaMenu>> =
        menus.map { list -> list.filter { it.dateLabel in minDateLabel..maxDateLabel } }

    override suspend fun addCafeteriaMenu(userId: String, canManageMenus: Boolean, menu: CafeteriaMenu): Result<String> {
        if (!canManageMenus) return Result.failure(IllegalAccessException("Sin permiso"))
        val saved = menu.copy(id = "menu_${idSeq++}")
        menus.value = menus.value + saved
        return Result.success(saved.id)
    }

    override suspend fun updateCafeteriaMenu(userId: String, canManageMenus: Boolean, menu: CafeteriaMenu): Result<Unit> {
        if (!canManageMenus) return Result.failure(IllegalAccessException("Sin permiso"))
        menus.value = menus.value.map { if (it.id == menu.id) menu else it }
        return Result.success(Unit)
    }

    override suspend fun deleteCafeteriaMenu(userId: String, canManageMenus: Boolean, menuId: String): Result<Unit> {
        if (!canManageMenus) return Result.failure(IllegalAccessException("Sin permiso"))
        menus.value = menus.value.filterNot { it.id == menuId }
        return Result.success(Unit)
    }

    override suspend fun rateCafeteriaMenu(userId: String, menuId: String, dateLabel: String, stars: Int, nowMillis: Long): Result<Unit> {
        val key = menuId to userId
        if (ratings.containsKey(key)) return Result.failure(IllegalStateException("Ya habías calificado este menú"))
        ratings[key] = stars
        menus.value = menus.value.map { if (it.id == menuId) it.copy(ratingSum = it.ratingSum + stars, ratingCount = it.ratingCount + 1) else it }
        return Result.success(Unit)
    }

    override suspend fun loadMyMenuRatings(userId: String, menuIds: List<String>): Result<Map<String, Int>> {
        ratingLookups += menuIds
        return Result.success(menuIds.mapNotNull { id -> ratings[id to userId]?.let { id to it } }.toMap())
    }

    override fun observeSettings(userId: String): Flow<UserWorkspaceSettings> =
        settings.map { it[userId] ?: UserWorkspaceSettings(userId = userId) }

    override suspend fun updateSettings(userId: String, autoOpenEmailOnSubmit: Boolean, defaultAnonymous: Boolean): Result<Unit> {
        settings.value = settings.value + (userId to UserWorkspaceSettings(userId, autoOpenEmailOnSubmit, defaultAnonymous))
        return Result.success(Unit)
    }

    override fun observeAppRelease(userId: String): Flow<AppReleaseInfo?> = appRelease

    override suspend fun publishAppRelease(
        userId: String,
        isMaster: Boolean,
        latestVersionCode: Long,
        latestVersionName: String,
        downloadUrl: String,
        releaseNotes: String,
        forceUpdate: Boolean
    ): Result<Unit> {
        appRelease.value = AppReleaseInfo(latestVersionCode, latestVersionName, downloadUrl, releaseNotes, forceUpdate, userId)
        return Result.success(Unit)
    }

    override suspend fun clearAppRelease(userId: String, isMaster: Boolean): Result<Unit> {
        appRelease.value = null
        return Result.success(Unit)
    }

    // ------------------------------------------------------------------ Código de acceso
    override fun observeEnrollment(userId: String): Flow<EnrollmentStatus> =
        combine(accessCode, members) { code, joined ->
            EnrollmentStatus(required = code != null, requiredSince = code?.second, joinedAt = joined[userId])
        }

    override suspend fun joinWithCode(userId: String, code: String): Result<Unit> {
        if (code != accessCode.value?.first) return Result.failure(IllegalArgumentException(AccessCode.WRONG_MESSAGE))
        members.value = members.value + (userId to tick())
        return Result.success(Unit)
    }

    override fun observeAccessCode(userId: String, isMaster: Boolean): Flow<String?> =
        accessCode.map { if (isMaster) it?.first else null }

    override suspend fun saveAccessCode(userId: String, isMaster: Boolean, code: String): Result<Unit> {
        if (!isMaster) return Result.failure(IllegalAccessException("Solo Master"))
        accessCode.value = code to tick()
        return Result.success(Unit)
    }

    override suspend fun disableAccessCode(userId: String, isMaster: Boolean): Result<Unit> {
        if (!isMaster) return Result.failure(IllegalAccessException("Solo Master"))
        accessCode.value = null
        return Result.success(Unit)
    }

    // ------------------------------------------------------------------ Avisos y publicaciones
    override fun observeNotices(userId: String, profile: AccessProfile): Flow<List<AreaNotice>> =
        notices.map { list -> list.filter { profile.administers(it.channelId) } }

    override suspend fun publishNotice(
        userId: String,
        authorName: String,
        isMaster: Boolean,
        channels: List<ServiceChannel>,
        title: String,
        body: String,
        linkUrl: String
    ): Result<Unit> {
        if (!isMaster) return Result.failure(IllegalAccessException("Solo Master"))
        val group = "g${idSeq++}"
        val now = tick()
        notices.value = notices.value + channels.map {
            AreaNotice("n${idSeq++}", group, it.id, it.name, title, body, linkUrl, userId, authorName, now)
        }
        return Result.success(Unit)
    }

    override suspend fun deleteNotices(userId: String, isMaster: Boolean, noticeIds: List<String>): Result<Unit> {
        if (!isMaster) return Result.failure(IllegalAccessException("Solo Master"))
        notices.value = notices.value.filterNot { it.id in noticeIds }
        return Result.success(Unit)
    }

    override fun observePosts(userId: String): Flow<List<AreaPost>> = posts

    override suspend fun publishPost(
        userId: String,
        authorName: String,
        profile: AccessProfile,
        channel: ServiceChannel,
        title: String,
        body: String,
        linkUrl: String,
        image: CompressedPhoto?
    ): Result<Unit> {
        if (!profile.administers(channel.id)) return Result.failure(IllegalAccessException("Sin permiso"))
        val id = "post_${idSeq++}"
        if (image != null) postImages[id] = VocPhotoAttachment(userId = userId, data = image.base64)
        posts.value = listOf(
            AreaPost(id, channel.id, channel.name, title, body, linkUrl, image != null, userId, authorName, tick())
        ) + posts.value
        return Result.success(Unit)
    }

    override suspend fun deletePost(userId: String, profile: AccessProfile, post: AreaPost): Result<Unit> {
        if (!profile.administers(post.channelId)) return Result.failure(IllegalAccessException("Sin permiso"))
        posts.value = posts.value.filterNot { it.id == post.id }
        return Result.success(Unit)
    }

    override suspend fun loadPostImage(userId: String, postId: String): Result<VocPhotoAttachment?> =
        Result.success(postImages[postId])
}
