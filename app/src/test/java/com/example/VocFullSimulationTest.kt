package com.example

import com.example.data.AccessConfig
import com.example.data.AccessPolicy
import com.example.data.AccessProfile
import com.example.data.AppReleaseInfo
import com.example.data.AreaAdmin
import com.example.data.CafeteriaMenu
import com.example.data.CompressedPhoto
import com.example.data.DefaultChannels
import com.example.data.InMemoryReplySeenStore
import com.example.data.MealType
import com.example.data.PurgeMode
import com.example.data.ServiceChannel
import com.example.data.UserWorkspaceSettings
import com.example.data.VocAnalyticsEngine
import com.example.data.VocComment
import com.example.data.VocPhotoAttachment
import com.example.data.VocRepository
import com.example.data.VocStatus
import com.example.data.VocTicket
import com.example.data.VocUrgency
import com.example.ui.UiState
import com.example.ui.VocViewModel
import com.google.firebase.Timestamp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.util.Date

@OptIn(ExperimentalCoroutinesApi::class)
class VocFullSimulationTest {

    private val testDispatcher = StandardTestDispatcher()

    @Before
    fun setup() {
        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun endToEndSimulation_employeeSubmitsAnonymousVoc_cafeteriaAdminRepliesAndLocks_ownerReopens() = runTest {
        val repo = FakeSemexRepository()

        // 1. Owner signs in -> seeds 4 built-in Spanish channels and registers Comedor admin
        val ownerVm = VocViewModel(repo, "uid_owner", "Owner SEMEX", AccessPolicy.OWNER_EMAIL)
        val ownerCollector = backgroundScope.launch {
            launch { ownerVm.accessProfile.collect {} }
            launch { ownerVm.channelsState.collect {} }
            launch { ownerVm.ticketsState.collect {} }
        }
        advanceUntilIdle()

        assertTrue(ownerVm.accessProfile.value.isOwner)
        assertEquals(4, (ownerVm.channelsState.value as UiState.Success).data.size)

        ownerVm.saveAreaAdmin(
            email = "comedor-admin@semex.com",
            displayName = "Encargado Comedor",
            channelIds = listOf(DefaultChannels.CODE_CAFETERIA),
            active = true,
            isUpdate = false
        )
        advanceUntilIdle()

        // 2. Employee submits anonymous VOC with photo to Comedor
        val seenStore = InMemoryReplySeenStore()
        val empVm = VocViewModel(repo, "uid_emp", "María López", "maria@semex.com", seenStore)
        val empCollector = backgroundScope.launch {
            launch { empVm.accessProfile.collect {} }
            launch { empVm.channelsState.collect {} }
            launch { empVm.ticketsState.collect {} }
            launch { empVm.myRepliedTickets.collect {} }
            launch { empVm.unreadReplyCount.collect {} }
        }
        advanceUntilIdle()

        assertFalse(empVm.accessProfile.value.isAdmin)
        val cafChannel = (empVm.channelsState.value as UiState.Success).data
            .first { it.id == DefaultChannels.CODE_CAFETERIA }

        var createdTicket: VocTicket? = null
        empVm.submitVoc(
            channel = cafChannel,
            subCategory = "Sabor/Cocción",
            title = "Arroz crudo hoy",
            content = "El arroz de la comida del turno 1 estaba poco cocido.",
            locationOrMeta = "Barra 2",
            mealType = MealType.LUNCH,
            rating = 2,
            urgency = VocUrgency.NORMAL,
            anonymousRequested = true,
            compressedPhoto = CompressedPhoto(base64 = "/9j/TEST==", width = 640, height = 480)
        ) { saved -> createdTicket = saved }
        advanceUntilIdle()

        val savedTicket = requireNotNull(createdTicket)
        assertEquals("Anónimo", savedTicket.authorName)
        assertEquals("", savedTicket.authorEmail)
        assertTrue(savedTicket.hasPhoto)
        // Before reply, employee "Mis respuestas" is empty
        assertEquals(0, empVm.myRepliedTickets.value.size)

        // 3. Comedor admin sees ticket, replies & resolves, then cannot reopen
        val cafAdminVm = VocViewModel(repo, "uid_caf", "Encargado Comedor", "comedor-admin@semex.com")
        val cafCollector = backgroundScope.launch {
            launch { cafAdminVm.accessProfile.collect {} }
            launch { cafAdminVm.ticketsState.collect {} }
            launch { cafAdminVm.openUnansweredInMyAreasCount.collect {} }
        }
        advanceUntilIdle()

        assertTrue(cafAdminVm.accessProfile.value.isAreaAdmin)
        assertTrue(cafAdminVm.accessProfile.value.canManageMenus())
        assertEquals(1, cafAdminVm.openUnansweredInMyAreasCount.value)

        cafAdminVm.addAdminReply(savedTicket, "Gracias por tu VOC. Ajustamos la cocción.", resolveAfter = true)
        advanceUntilIdle()

        val updatedTicket = (cafAdminVm.ticketsState.value as UiState.Success).data.first { it.id == savedTicket.id }
        assertEquals(1L, updatedTicket.commentCount)
        assertEquals(VocStatus.RESOLVED, updatedTicket.statusEnum)
        assertEquals(0, cafAdminVm.openUnansweredInMyAreasCount.value)

        // Area admin cannot reopen resolved ticket
        assertFalse(cafAdminVm.accessProfile.value.canChangeStatus(updatedTicket))
        // Owner CAN reopen resolved ticket
        assertTrue(ownerVm.accessProfile.value.canChangeStatus(updatedTicket))

        // 4. Employee now sees reply in "Mis respuestas" with unread count = 1, cleared when opened
        assertEquals(1, empVm.myRepliedTickets.value.size)
        assertEquals(1, empVm.unreadReplyCount.value)
        empVm.selectTicket(savedTicket.id)
        advanceUntilIdle()
        assertEquals(0, empVm.unreadReplyCount.value)

        ownerCollector.cancel()
        empCollector.cancel()
        cafCollector.cancel()
    }

    @Test
    fun cafeteriaMenu_onceOnlyRatingAndRoleRestrictions() = runTest {
        val repo = FakeSemexRepository()
        val ownerVm = VocViewModel(repo, "uid_owner", "Owner", AccessPolicy.OWNER_EMAIL)
        val ownerJob = backgroundScope.launch {
            launch { ownerVm.accessProfile.collect {} }
            launch { ownerVm.cafeteriaMenusState.collect {} }
        }
        advanceUntilIdle()

        val today = VocAnalyticsEngine.formatDayKey(System.currentTimeMillis())
        ownerVm.addCafeteriaMenu(today, MealType.LUNCH, "Enchiladas verdes", "Sopa azteca", "Ensalada", "Agua fresca")
        advanceUntilIdle()

        val menu = (ownerVm.cafeteriaMenusState.value as UiState.Success).data.first()
        val empVm = VocViewModel(repo, "uid_emp", "Juan", "juan@semex.com")
        val empJob = backgroundScope.launch {
            launch { empVm.accessProfile.collect {} }
            launch { empVm.cafeteriaMenusState.collect {} }
        }
        advanceUntilIdle()

        empVm.rateCafeteriaMenu(menu, 5)
        advanceUntilIdle()
        assertEquals(5, empVm.myMenuRatings.value[menu.id])

        // Second rating attempt is rejected with Spanish message
        empVm.rateCafeteriaMenu(menu, 2)
        advanceUntilIdle()
        assertEquals("Ya habías calificado este menú", empVm.feedbackMessage.value)

        ownerJob.cancel()
        empJob.cancel()
    }
}

private class FakeSemexRepository : VocRepository {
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
    ): Result<VocTicket> {
        val id = "voc_${idSeq++}_xyz"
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
        return Result.success(saved)
    }

    override suspend fun loadTicketPhoto(userId: String, ticketId: String): Result<VocPhotoAttachment?> =
        Result.success(photos[ticketId])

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

    override fun observeCafeteriaMenus(userId: String, minDateLabel: String, maxDateLabel: String): Flow<List<CafeteriaMenu>> =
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

    override suspend fun loadMyMenuRatings(userId: String, menuIds: List<String>): Result<Map<String, Int>> =
        Result.success(menuIds.mapNotNull { id -> ratings[id to userId]?.let { id to it } }.toMap())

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
}
