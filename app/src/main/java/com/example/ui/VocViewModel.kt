package com.example.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.AccessCode
import com.example.data.AccessConfig
import com.example.data.AccessPolicy
import com.example.data.AccessProfile
import com.example.data.AccessRole
import com.example.data.AppReleaseInfo
import com.example.data.AreaAdmin
import com.example.data.AreaContentValidator
import com.example.data.AreaPost
import com.example.data.CafeteriaMenu
import com.example.data.ChannelIconKey
import com.example.data.CompressedPhoto
import com.example.data.DailyVocLimit
import com.example.data.DefaultChannels
import com.example.data.EmailDispatchPayload
import com.example.data.EmailDispatchRouter
import com.example.data.InMemoryReplySeenStore
import com.example.data.MealType
import com.example.data.NoticeGroup
import com.example.data.PurgeMode
import com.example.data.ReplySeenStore
import com.example.data.ServiceChannel
import com.example.data.UserWorkspaceSettings
import com.example.data.ValidationResult
import com.example.data.VocAnalyticsEngine
import com.example.data.VocComment
import com.example.data.VocPhotoAttachment
import com.example.data.VocRepository
import com.example.data.VocStatus
import com.example.data.VocSubmission
import com.example.data.VocTicket
import com.example.data.VocUrgency
import com.example.data.VocValidator
import com.example.data.groupNotices
import com.example.push.PushTopics
import com.google.firebase.firestore.FirebaseFirestoreException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.mapLatest
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

sealed interface UiState<out T> {
    data object Loading : UiState<Nothing>
    data class Success<T>(val data: T) : UiState<T>
    data class Error(val message: String) : UiState<Nothing>
}

/** Puerta de entrada tras iniciar sesión: el código de acceso confirma que es personal de la empresa. */
enum class AccessGate { CHECKING, NEEDS_CODE, GRANTED }

sealed interface PostImage {
    data object Loading : PostImage
    data object Failed : PostImage
    data class Ready(val attachment: VocPhotoAttachment) : PostImage
}

enum class BandejaStatusFilter(val label: String) {
    ALL("Todos"),
    UNANSWERED("Sin responder"),
    PENDING("Pendientes"),
    RESOLVED("Resueltos")
}

enum class BandejaSortOrder(val label: String) {
    NEWEST("Más recientes"),
    OLDEST_PENDING("Pendientes más antiguos")
}

@OptIn(ExperimentalCoroutinesApi::class)
class VocViewModel(
    private val repository: VocRepository,
    val currentUserId: String,
    val currentUserName: String,
    val currentUserEmail: String,
    private val replySeenStore: ReplySeenStore = InMemoryReplySeenStore()
) : ViewModel() {

    val normalizedUserEmail: String = AccessPolicy.normalizeEmail(currentUserEmail)

    private val _profileRefreshTrigger = MutableStateFlow(0)
    private val _manualProfileOverride = MutableStateFlow<AccessProfile?>(null)

    /** Distingue "todavía no llega del servidor" (null) de "no tiene registro de administrador" (value = null). */
    private class Loaded<T>(val value: T)

    private val accessConfigFlow: StateFlow<AccessConfig?> = _profileRefreshTrigger
        .flatMapLatest { repository.observeAccessConfig(currentUserId) }
        .catch { err ->
            if (err is CancellationException) throw err
            emit(AccessConfig())
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    val coMastersState: StateFlow<List<String>> = accessConfigFlow
        .map { it?.masterEmails.orEmpty() }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    private val myAreaAdminFlow: StateFlow<Loaded<AreaAdmin?>?> = _profileRefreshTrigger
        .flatMapLatest { repository.observeMyAreaAdmin(currentUserId, normalizedUserEmail) }
        .catch { err ->
            if (err is CancellationException) throw err
            emit(null)
        }
        .map { Loaded(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    private class ResolvedAccess(val profile: AccessProfile, val isFinal: Boolean)

    private val resolvedAccess: StateFlow<ResolvedAccess> = combine(
        accessConfigFlow,
        myAreaAdminFlow,
        _manualProfileOverride
    ) { config, myAdmin, overrideProfile ->
        val live = AccessPolicy.resolve(normalizedUserEmail, config?.masterEmails.orEmpty(), myAdmin?.value)
        val useOverride = overrideProfile != null && live == AccessPolicy.resolve(normalizedUserEmail, emptyList(), null)
        ResolvedAccess(
            profile = if (useOverride) overrideProfile!! else live,
            isFinal = config != null && myAdmin != null
        )
    }.stateIn(
        viewModelScope,
        SharingStarted.WhileSubscribed(5_000),
        ResolvedAccess(AccessPolicy.resolve(normalizedUserEmail, emptyList(), null), isFinal = false)
    )

    val accessProfile: StateFlow<AccessProfile> = resolvedAccess
        .map { it.profile }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), resolvedAccess.value.profile)

    val isMaster: Boolean get() = accessProfile.value.isMaster
    val isOwner: Boolean get() = accessProfile.value.isOwner

    val accessGate: StateFlow<AccessGate> = repository.observeEnrollment(currentUserId)
        .mapLatest { status ->
            when {
                status.isRegistered || AccessPolicy.isOwnerEmail(normalizedUserEmail) -> AccessGate.GRANTED
                // Masters adjuntos y administradores de área entran sin código
                repository.fetchAccessProfileOnce(currentUserId, normalizedUserEmail).getOrNull()?.isAdmin == true ->
                    AccessGate.GRANTED
                else -> AccessGate.NEEDS_CODE
            }
        }
        .catch { err ->
            if (err is CancellationException) throw err
            // Si no se puede leer la configuración, deciden las reglas del servidor
            emit(AccessGate.GRANTED)
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), AccessGate.CHECKING)

    private val accessGranted: Flow<Boolean> = accessGate.map { it == AccessGate.GRANTED }.distinctUntilChanged()

    val accessCode: StateFlow<String?> = accessProfile
        .map { it.isMaster }
        .distinctUntilChanged()
        .flatMapLatest { master -> repository.observeAccessCode(currentUserId, master) }
        .catch { err ->
            if (err is CancellationException) throw err
            emit(null)
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    val areaAdminsState: StateFlow<UiState<List<AreaAdmin>>> = accessProfile
        .map { it.isMaster }
        .flatMapLatest { master ->
            if (!master) flowOf<UiState<List<AreaAdmin>>>(UiState.Success(emptyList()))
            else repository.observeAllAreaAdmins(currentUserId, true).asUiState()
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), UiState.Success(emptyList()))

    val channelsState: StateFlow<UiState<List<ServiceChannel>>> =
        combine(accessGranted, accessProfile) { granted, profile -> granted to profile.isMaster }
        .distinctUntilChanged()
        .flatMapLatest { (granted, master) ->
            if (!granted) flowOf<UiState<List<ServiceChannel>>>(UiState.Loading)
            else repository.observeChannels(currentUserId, master).asUiState()
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), UiState.Loading)

    val managedChannels: StateFlow<List<ServiceChannel>> = combine(
        channelsState,
        accessProfile
    ) { chState, profile ->
        val all = (chState as? UiState.Success)?.data.orEmpty()
        when {
            profile.isMaster -> all
            profile.isAreaAdmin -> all.filter { it.id in profile.managedChannelIds }
            else -> emptyList()
        }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val ticketsState: StateFlow<UiState<List<VocTicket>>> = accessProfile
        .flatMapLatest { profile ->
            repository.observeTickets(currentUserId, profile).asUiState()
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), UiState.Loading)

    // Menu observation range adapts to role:
    // - Admins/Dashboard: today-200 .. today+30
    // - Employees: today-2 .. today+6
    val cafeteriaMenusState: StateFlow<UiState<List<CafeteriaMenu>>> =
        combine(accessGranted, accessProfile) { granted, profile -> granted to profile.isAdmin }
        .distinctUntilChanged()
        .flatMapLatest { (granted, admin) ->
            val now = System.currentTimeMillis()
            val (minDay, maxDay) = when {
                admin -> VocAnalyticsEngine.addDaysToDayKey(now, -200) to VocAnalyticsEngine.addDaysToDayKey(now, 30)
                else -> VocAnalyticsEngine.addDaysToDayKey(now, -2) to VocAnalyticsEngine.addDaysToDayKey(now, 6)
            }
            if (!granted) flowOf<UiState<List<CafeteriaMenu>>>(UiState.Loading)
            else repository.observeCafeteriaMenus(currentUserId, minDay, maxDay, live = admin).asUiState()
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), UiState.Loading)

    private val _myMenuRatings = MutableStateFlow<Map<String, Int>>(emptyMap())
    val myMenuRatings: StateFlow<Map<String, Int>> = _myMenuRatings.asStateFlow()
    private val ratingLookupsDone = mutableSetOf<String>()

    val dailyLimit: StateFlow<DailyVocLimit> = repository.observeDailyVocLimit(currentUserId)
        .catch { err ->
            if (err is CancellationException) throw err
            emit(DailyVocLimit())
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), DailyVocLimit())

    // Publicaciones de las áreas (menú JPG, rutas PDF...)
    val postsState: StateFlow<UiState<List<AreaPost>>> = accessGranted
        .flatMapLatest { granted ->
            if (!granted) flowOf<UiState<List<AreaPost>>>(UiState.Loading)
            else repository.observePosts(currentUserId).asUiState()
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), UiState.Loading)

    private val _postImages = MutableStateFlow<Map<String, PostImage>>(emptyMap())
    val postImages: StateFlow<Map<String, PostImage>> = _postImages.asStateFlow()

    // Avisos de Administración: el Master ve los enviados; cada administrador, los de sus áreas
    val noticesState: StateFlow<UiState<List<NoticeGroup>>> = accessProfile
        .flatMapLatest { profile ->
            if (!profile.isAdmin) flowOf<UiState<List<NoticeGroup>>>(UiState.Success(emptyList()))
            else repository.observeNotices(currentUserId, profile).map { groupNotices(it) }.asUiState()
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), UiState.Loading)

    val settingsState: StateFlow<UserWorkspaceSettings> =
        repository.observeSettings(currentUserId)
            .catch { err ->
                if (err is CancellationException) throw err
                emit(UserWorkspaceSettings(userId = currentUserId))
            }
            .stateIn(
                viewModelScope,
                SharingStarted.WhileSubscribed(5_000),
                UserWorkspaceSettings(userId = currentUserId)
            )

    val appReleaseState: StateFlow<AppReleaseInfo?> =
        repository.observeAppRelease(currentUserId)
            .catch { err ->
                if (err is CancellationException) throw err
                emit(null)
            }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    /** null mientras no se conoce el rol: así un administrador nunca se da de baja de sus áreas por error. */
    val pushTopics: StateFlow<Set<String>?> =
        combine(resolvedAccess, channelsState) { access, channels ->
            if (!access.isFinal || channels !is UiState.Success) null
            else PushTopics.forUser(currentUserId, access.profile, channels.data.map { it.id }.toSet())
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    // Reply seen tracking for employee unread badge
    private val _seenReplyCounts = MutableStateFlow(replySeenStore.loadSeenCounts())
    val seenReplyCounts: StateFlow<Map<String, Long>> = _seenReplyCounts.asStateFlow()

    val myRepliedTickets: StateFlow<List<VocTicket>> = ticketsState
        .map { state ->
            (state as? UiState.Success)?.data.orEmpty()
                .filter { it.userId == currentUserId && it.commentCount > 0L }
                .sortedByDescending { it.updatedAt?.seconds ?: it.createdAt?.seconds ?: 0L }
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val unreadReplyCount: StateFlow<Int> = combine(myRepliedTickets, _seenReplyCounts) { replied, seen ->
        replied.count { t -> t.commentCount > (seen[t.id] ?: 0L) }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), 0)

    val unseenNoticeIds: StateFlow<Set<String>> =
        combine(noticesState, _seenReplyCounts, accessProfile) { state, seen, profile ->
            if (!profile.isAreaAdmin) emptySet()
            else (state as? UiState.Success)?.data.orEmpty()
                .map { it.groupId }
                .filter { noticeSeenKey(it) !in seen }
                .toSet()
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptySet())

    private fun noticeSeenKey(groupId: String) = "aviso_$groupId"

    fun markNoticesSeen() {
        unseenNoticeIds.value.forEach { replySeenStore.markSeen(noticeSeenKey(it), 1L) }
        _seenReplyCounts.value = replySeenStore.loadSeenCounts()
    }

    val openUnansweredInMyAreasCount: StateFlow<Int> = combine(ticketsState, accessProfile) { state, profile ->
        if (!profile.isAdmin) 0
        else (state as? UiState.Success)?.data.orEmpty()
            .count { profile.administers(it.channelId) && it.isUnanswered }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), 0)

    // Bandeja (Admin Inbox) filter state
    private val _searchQuery = MutableStateFlow("")
    val searchQuery: StateFlow<String> = _searchQuery.asStateFlow()

    private val _selectedChannelFilterId = MutableStateFlow<String?>(null)
    val selectedChannelFilterId: StateFlow<String?> = _selectedChannelFilterId.asStateFlow()

    private val _bandejaStatusFilter = MutableStateFlow(BandejaStatusFilter.PENDING)
    val bandejaStatusFilter: StateFlow<BandejaStatusFilter> = _bandejaStatusFilter.asStateFlow()

    private val _onlyCriticalFilter = MutableStateFlow(false)
    val onlyCriticalFilter: StateFlow<Boolean> = _onlyCriticalFilter.asStateFlow()

    private val _bandejaSortOrder = MutableStateFlow(BandejaSortOrder.NEWEST)
    val bandejaSortOrder: StateFlow<BandejaSortOrder> = _bandejaSortOrder.asStateFlow()

    // Active ticket detail + comments + on-demand photo
    private val _selectedTicketId = MutableStateFlow<String?>(null)
    val selectedTicketId: StateFlow<String?> = _selectedTicketId.asStateFlow()

    val activeTicketCommentsState: StateFlow<UiState<List<VocComment>>> =
        combine(_selectedTicketId, ticketsState, accessProfile) { tid, tState, profile ->
            val ticket = (tState as? UiState.Success)?.data?.firstOrNull { it.id == tid }
            Triple(tid, ticket, profile)
        }.flatMapLatest { (tid, ticket, profile) ->
            if (tid.isNullOrBlank() || ticket == null) {
                flowOf<UiState<List<VocComment>>>(UiState.Success(emptyList()))
            } else {
                repository.observeComments(currentUserId, profile, ticket).asUiState()
            }
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), UiState.Success(emptyList()))

    private val _activeTicketPhoto = MutableStateFlow<VocPhotoAttachment?>(null)
    val activeTicketPhoto: StateFlow<VocPhotoAttachment?> = _activeTicketPhoto.asStateFlow()

    private val _isLoadingPhoto = MutableStateFlow(false)
    val isLoadingPhoto: StateFlow<Boolean> = _isLoadingPhoto.asStateFlow()

    private val _pendingEmailDispatch = MutableStateFlow<EmailDispatchPayload?>(null)
    val pendingEmailDispatch: StateFlow<EmailDispatchPayload?> = _pendingEmailDispatch.asStateFlow()

    private val _feedbackMessage = MutableStateFlow<String?>(null)
    val feedbackMessage: StateFlow<String?> = _feedbackMessage.asStateFlow()

    private val _isBusy = MutableStateFlow(false)
    val isBusy: StateFlow<Boolean> = _isBusy.asStateFlow()

    init {
        viewModelScope.launch {
            accessProfile.collect { profile ->
                if (profile.isMaster) {
                    repository.ensureDefaultChannelsOnce(currentUserId, true)
                }
            }
        }
        viewModelScope.launch {
            cafeteriaMenusState.collect { state ->
                // Solo los menús que aún se pueden calificar, y una sola vez cada uno
                val missing = (state as? UiState.Success)?.data.orEmpty()
                    .filter { VocAnalyticsEngine.isWithinLast2DaysForRating(it.dateLabel) }
                    .map { it.id }
                    .filter { it !in ratingLookupsDone }
                if (missing.isNotEmpty()) {
                    repository.loadMyMenuRatings(currentUserId, missing).onSuccess { loaded ->
                        ratingLookupsDone += missing
                        _myMenuRatings.update { it + loaded }
                    }
                }
            }
        }
    }

    fun refreshPermissions() {
        viewModelScope.launch {
            _isBusy.value = true
            repository.fetchAccessProfileOnce(currentUserId, normalizedUserEmail)
                .onSuccess { profile ->
                    _manualProfileOverride.value = profile
                    _profileRefreshTrigger.value += 1
                    _feedbackMessage.value = "Permisos actualizados: ${profile.roleTitle}."
                }
                .onFailure { err ->
                    _feedbackMessage.value = err.message ?: "No se pudieron verificar los permisos."
                }
            _isBusy.value = false
        }
    }

    private var photoJob: Job? = null

    fun selectTicket(ticketId: String?) {
        photoJob?.cancel()
        _selectedTicketId.value = ticketId
        _activeTicketPhoto.value = null
        _isLoadingPhoto.value = false
        if (ticketId != null) {
            val ticket = (ticketsState.value as? UiState.Success)?.data?.firstOrNull { it.id == ticketId }
            if (ticket != null && ticket.userId == currentUserId && ticket.commentCount > 0L) {
                markTicketRepliesSeen(ticket.id, ticket.commentCount)
            }
            if (ticket != null && ticket.hasPhoto) {
                photoJob = viewModelScope.launch {
                    _isLoadingPhoto.value = true
                    repository.loadTicketPhoto(currentUserId, ticket.id)
                        .onSuccess { _activeTicketPhoto.value = it }
                    _isLoadingPhoto.value = false
                }
            }
        }
    }

    fun markTicketRepliesSeen(ticketId: String, commentCount: Long) {
        replySeenStore.markSeen(ticketId, commentCount)
        _seenReplyCounts.value = replySeenStore.loadSeenCounts()
    }

    fun updateSearchQuery(query: String) { _searchQuery.value = query }
    fun updateChannelFilter(channelId: String?) { _selectedChannelFilterId.value = channelId }
    fun updateBandejaStatusFilter(filter: BandejaStatusFilter) { _bandejaStatusFilter.value = filter }
    fun updateOnlyCriticalFilter(onlyCritical: Boolean) { _onlyCriticalFilter.value = onlyCritical }
    fun updateBandejaSortOrder(order: BandejaSortOrder) { _bandejaSortOrder.value = order }

    fun clearBandejaFilters() {
        _searchQuery.value = ""
        _selectedChannelFilterId.value = null
        _bandejaStatusFilter.value = BandejaStatusFilter.PENDING
        _onlyCriticalFilter.value = false
        _bandejaSortOrder.value = BandejaSortOrder.NEWEST
    }

    fun clearFeedback() { _feedbackMessage.value = null }
    fun showFeedback(message: String) { _feedbackMessage.value = message }
    fun dismissEmailDialog() { _pendingEmailDispatch.value = null }

    // ------------------------------------------------------------------ Co-Masters (Owner only)
    fun addCoMaster(email: String, onSuccess: () -> Unit = {}) {
        val current = coMastersState.value
        val validation = VocValidator.validateCoMasterEmail(email, current)
        if (validation is ValidationResult.Invalid) {
            _feedbackMessage.value = validation.message
            return
        }
        viewModelScope.launch {
            _isBusy.value = true
            val updated = (current + AccessPolicy.normalizeEmail(email)).distinct()
            repository.updateCoMasters(currentUserId, normalizedUserEmail, updated)
                .onSuccess {
                    _feedbackMessage.value = "Master adjunto agregado."
                    onSuccess()
                }
                .onFailure { _feedbackMessage.value = it.message ?: "No se pudo agregar el Master adjunto." }
            _isBusy.value = false
        }
    }

    fun removeCoMaster(email: String) {
        val normalized = AccessPolicy.normalizeEmail(email)
        viewModelScope.launch {
            _isBusy.value = true
            val updated = coMastersState.value.filterNot { AccessPolicy.normalizeEmail(it) == normalized }
            repository.updateCoMasters(currentUserId, normalizedUserEmail, updated)
                .onSuccess { _feedbackMessage.value = "Master adjunto eliminado." }
                .onFailure { _feedbackMessage.value = it.message ?: "No se pudo eliminar el Master adjunto." }
            _isBusy.value = false
        }
    }

    // ------------------------------------------------------------------ Area Admins (Master only)
    fun saveAreaAdmin(
        email: String,
        displayName: String,
        channelIds: List<String>,
        active: Boolean,
        isUpdate: Boolean,
        onSuccess: () -> Unit = {}
    ) {
        val validation = VocValidator.validateAreaAdminInput(email, displayName, channelIds, coMastersState.value)
        if (validation is ValidationResult.Invalid) {
            _feedbackMessage.value = validation.message
            return
        }
        viewModelScope.launch {
            _isBusy.value = true
            repository.saveAreaAdmin(
                userId = currentUserId,
                isMaster = accessProfile.value.isMaster,
                email = email,
                displayName = displayName,
                channelIds = channelIds,
                active = active,
                isUpdate = isUpdate
            ).onSuccess {
                _feedbackMessage.value = if (isUpdate) "Administrador de área actualizado." else "Administrador de área agregado."
                onSuccess()
            }.onFailure {
                _feedbackMessage.value = it.message ?: "No se pudo guardar el administrador."
            }
            _isBusy.value = false
        }
    }

    fun deleteAreaAdmin(email: String) {
        viewModelScope.launch {
            _isBusy.value = true
            repository.deleteAreaAdmin(currentUserId, accessProfile.value.isMaster, email)
                .onSuccess { _feedbackMessage.value = "Administrador eliminado." }
                .onFailure { _feedbackMessage.value = it.message ?: "No se pudo eliminar el administrador." }
            _isBusy.value = false
        }
    }

    // ------------------------------------------------------------------ Areas / Channels (Master only)
    fun resetBuiltInChannelsToSpanish() {
        viewModelScope.launch {
            _isBusy.value = true
            repository.resetBuiltInChannelsToSpanish(currentUserId, accessProfile.value.isMaster)
                .onSuccess { _feedbackMessage.value = "Textos base actualizados a español." }
                .onFailure { _feedbackMessage.value = it.message ?: "No se pudieron actualizar los textos base." }
            _isBusy.value = false
        }
    }

    fun createChannel(
        name: String,
        subtitle: String,
        iconKey: ChannelIconKey,
        accentHex: String,
        managerName: String,
        managerEmail: String,
        subCategories: List<String>,
        onSuccess: () -> Unit = {}
    ) {
        viewModelScope.launch {
            _isBusy.value = true
            val existingCount = (channelsState.value as? UiState.Success)?.data?.size ?: 4
            val channel = ServiceChannel(
                code = VocValidator.sanitizeChannelCode(name, existingCount.toString()),
                name = name.trim(),
                subtitle = subtitle.trim(),
                iconKey = iconKey.code,
                accentHex = accentHex.ifBlank { "#1428A0" },
                managerName = managerName.trim(),
                managerEmail = managerEmail.trim().lowercase(),
                subCategories = subCategories.map { it.trim() }.filter { it.isNotEmpty() }.distinct(),
                sortOrder = existingCount.toLong(),
                builtIn = false,
                active = true
            )
            repository.createChannel(currentUserId, accessProfile.value.isMaster, channel)
                .onSuccess {
                    _feedbackMessage.value = "Área '${channel.name}' creada."
                    onSuccess()
                }
                .onFailure { _feedbackMessage.value = it.message ?: "No se pudo crear el área." }
            _isBusy.value = false
        }
    }

    fun updateChannelRouting(
        channelId: String,
        name: String,
        subtitle: String,
        managerName: String,
        managerEmail: String,
        subCategories: List<String>,
        active: Boolean,
        onSuccess: () -> Unit = {}
    ) {
        viewModelScope.launch {
            _isBusy.value = true
            repository.updateChannelRouting(
                userId = currentUserId,
                isMaster = accessProfile.value.isMaster,
                channelId = channelId,
                name = name,
                subtitle = subtitle,
                managerName = managerName,
                managerEmail = managerEmail,
                subCategories = subCategories,
                active = active
            ).onSuccess {
                _feedbackMessage.value = "Área actualizada."
                onSuccess()
            }.onFailure {
                _feedbackMessage.value = it.message ?: "No se pudo actualizar el área."
            }
            _isBusy.value = false
        }
    }

    fun deleteChannel(channelId: String) {
        viewModelScope.launch {
            _isBusy.value = true
            repository.deleteChannel(currentUserId, accessProfile.value.isMaster, channelId)
                .onSuccess { _feedbackMessage.value = "Área eliminada." }
                .onFailure { _feedbackMessage.value = it.message ?: "No se pudo eliminar el área." }
            _isBusy.value = false
        }
    }

    // ------------------------------------------------------------------ VOC Submissions & Replies
    fun submitVoc(
        channel: ServiceChannel,
        subCategory: String,
        title: String,
        content: String,
        locationOrMeta: String,
        mealType: MealType,
        rating: Int,
        urgency: VocUrgency,
        anonymousRequested: Boolean,
        compressedPhoto: CompressedPhoto?,
        onError: (String) -> Unit = {},
        onSuccess: (VocSubmission) -> Unit = {}
    ) {
        if (dailyLimit.value.isUsedOn(System.currentTimeMillis())) {
            onError(DailyVocLimit.USED_MESSAGE)
            return
        }
        viewModelScope.launch {
            _isBusy.value = true
            val draft = VocTicket(
                userId = currentUserId,
                channelId = channel.id,
                channelName = channel.name,
                subCategory = subCategory,
                title = title.trim(),
                content = content.trim(),
                locationOrMeta = locationOrMeta.trim(),
                mealType = mealType.code,
                rating = rating.toLong(),
                urgency = urgency.code,
                status = VocStatus.SUBMITTED.code,
                anonymousRequested = anonymousRequested,
                managerName = channel.managerName,
                managerEmail = channel.managerEmail.trim().lowercase(),
                hasPhoto = compressedPhoto != null
            )
            repository.submitVocTicket(
                userId = currentUserId,
                userName = currentUserName,
                userEmail = normalizedUserEmail,
                ticket = draft,
                compressedPhoto = compressedPhoto
            ).onSuccess { saved ->
                // Never auto-open email app on submit in v2.0
                onSuccess(saved)
            }.onFailure { err ->
                onError(errorText(err, "No se pudo enviar tu VOC. Inténtalo de nuevo."))
            }
            _isBusy.value = false
        }
    }

    fun updateVocStatus(ticket: VocTicket, newStatus: VocStatus) {
        viewModelScope.launch {
            _isBusy.value = true
            repository.updateVocStatus(currentUserId, accessProfile.value, ticket, newStatus)
                .onSuccess { _feedbackMessage.value = "Estado cambiado a '${newStatus.label}'." }
                .onFailure { _feedbackMessage.value = it.message ?: "No se pudo cambiar el estado." }
            _isBusy.value = false
        }
    }

    fun prepareOptionalEmailForward(ticket: VocTicket) {
        _pendingEmailDispatch.value = EmailDispatchRouter.buildTicketDispatch(ticket)
    }

    fun markEmailForwarded(ticket: VocTicket) {
        viewModelScope.launch {
            repository.markTicketEmailNotified(currentUserId, accessProfile.value, ticket)
            _pendingEmailDispatch.value = null
            _feedbackMessage.value = "Reenvío por correo registrado."
        }
    }

    fun addAdminReply(ticket: VocTicket, content: String, resolveAfter: Boolean, onSuccess: () -> Unit = {}) {
        viewModelScope.launch {
            _isBusy.value = true
            repository.addAdminReply(
                userId = currentUserId,
                profile = accessProfile.value,
                ticket = ticket,
                authorName = currentUserName.ifBlank { accessProfile.value.roleTitle },
                content = content,
                resolveAfter = resolveAfter
            ).onSuccess {
                _feedbackMessage.value = if (resolveAfter) {
                    "Respuesta enviada y VOC marcado como Resuelto."
                } else {
                    "Respuesta enviada al colaborador."
                }
                onSuccess()
            }.onFailure { err ->
                _feedbackMessage.value = err.message ?: "No se pudo enviar la respuesta."
            }
            _isBusy.value = false
        }
    }

    fun deleteComment(ticketId: String, commentId: String) {
        viewModelScope.launch {
            _isBusy.value = true
            repository.deleteComment(currentUserId, accessProfile.value, ticketId, commentId)
                .onSuccess { _feedbackMessage.value = "Respuesta eliminada." }
                .onFailure { _feedbackMessage.value = it.message ?: "No se pudo eliminar la respuesta." }
            _isBusy.value = false
        }
    }

    fun deleteVoc(ticket: VocTicket, onDeleted: () -> Unit = {}) {
        viewModelScope.launch {
            _isBusy.value = true
            repository.deleteVocTicket(currentUserId, accessProfile.value.isMaster, ticket)
                .onSuccess {
                    if (_selectedTicketId.value == ticket.id) _selectedTicketId.value = null
                    _feedbackMessage.value = "VOC eliminado permanentemente."
                    onDeleted()
                }
                .onFailure { _feedbackMessage.value = it.message ?: "No se pudo eliminar el VOC." }
            _isBusy.value = false
        }
    }

    fun purgeVocTickets(mode: PurgeMode, nowMillis: Long = System.currentTimeMillis(), onCompleted: (Int) -> Unit = {}) {
        viewModelScope.launch {
            _isBusy.value = true
            repository.purgeVocTickets(currentUserId, accessProfile.value, mode, nowMillis)
                .onSuccess { count ->
                    _feedbackMessage.value = if (count == 0) {
                        "No hubo VOC que cumplieran el criterio de depuración."
                    } else {
                        "Se eliminaron $count VOC correctamente."
                    }
                    onCompleted(count)
                }
                .onFailure { _feedbackMessage.value = it.message ?: "Error al depurar VOC." }
            _isBusy.value = false
        }
    }

    // ------------------------------------------------------------------ Cafeteria Menus & Ratings
    fun addCafeteriaMenu(
        dateLabel: String,
        mealType: MealType,
        mainDish: String,
        subMenu1: String,
        subMenu2: String,
        sideDishes: String,
        onSuccess: () -> Unit = {}
    ) {
        viewModelScope.launch {
            _isBusy.value = true
            val menu = CafeteriaMenu(
                userId = currentUserId,
                dateLabel = dateLabel.trim(),
                mealType = mealType.code,
                mainDish = mainDish.trim(),
                subMenu1 = subMenu1.trim(),
                subMenu2 = subMenu2.trim(),
                sideDishes = sideDishes.trim()
            )
            repository.addCafeteriaMenu(currentUserId, accessProfile.value.canManageMenus(), menu)
                .onSuccess {
                    _feedbackMessage.value = "Menú publicado."
                    onSuccess()
                }
                .onFailure { _feedbackMessage.value = it.message ?: "No se pudo publicar el menú." }
            _isBusy.value = false
        }
    }

    fun updateCafeteriaMenu(
        menuId: String,
        dateLabel: String,
        mealType: MealType,
        mainDish: String,
        subMenu1: String,
        subMenu2: String,
        sideDishes: String,
        onSuccess: () -> Unit = {}
    ) {
        viewModelScope.launch {
            _isBusy.value = true
            val menu = CafeteriaMenu(
                id = menuId,
                dateLabel = dateLabel.trim(),
                mealType = mealType.code,
                mainDish = mainDish.trim(),
                subMenu1 = subMenu1.trim(),
                subMenu2 = subMenu2.trim(),
                sideDishes = sideDishes.trim()
            )
            repository.updateCafeteriaMenu(currentUserId, accessProfile.value.canManageMenus(), menu)
                .onSuccess {
                    _feedbackMessage.value = "Menú actualizado."
                    onSuccess()
                }
                .onFailure { _feedbackMessage.value = it.message ?: "No se pudo actualizar el menú." }
            _isBusy.value = false
        }
    }

    fun deleteCafeteriaMenu(menuId: String) {
        viewModelScope.launch {
            _isBusy.value = true
            repository.deleteCafeteriaMenu(currentUserId, accessProfile.value.canManageMenus(), menuId)
                .onSuccess { _feedbackMessage.value = "Menú eliminado." }
                .onFailure { _feedbackMessage.value = it.message ?: "No se pudo eliminar el menú." }
            _isBusy.value = false
        }
    }

    fun rateCafeteriaMenu(menu: CafeteriaMenu, stars: Int) {
        if (_myMenuRatings.value.containsKey(menu.id)) {
            _feedbackMessage.value = "Ya habías calificado este menú"
            return
        }
        viewModelScope.launch {
            _isBusy.value = true
            repository.rateCafeteriaMenu(currentUserId, menu.id, menu.dateLabel, stars)
                .onSuccess {
                    _myMenuRatings.value = _myMenuRatings.value + (menu.id to stars)
                    _feedbackMessage.value = "Calificaste con $stars ★. ¡Gracias!"
                }
                .onFailure { err ->
                    _feedbackMessage.value = err.message ?: "No se pudo registrar tu calificación."
                }
            _isBusy.value = false
        }
    }

    // ------------------------------------------------------------------ Código de acceso
    fun joinWithCode(rawCode: String, onError: (String) -> Unit) {
        val code = AccessCode.normalize(rawCode)
        if (!AccessCode.isValid(code)) {
            onError(AccessCode.WRONG_MESSAGE)
            return
        }
        launchBusy(onError, "No se pudo validar el código. Inténtalo de nuevo.") {
            repository.joinWithCode(currentUserId, code)
        }
    }

    fun saveAccessCode(rawCode: String, onError: (String) -> Unit = { showFeedback(it) }) {
        val code = AccessCode.normalize(rawCode)
        if (!AccessCode.isValid(code)) {
            onError(AccessCode.FORMAT_MESSAGE)
            return
        }
        launchBusy(onError, "No se pudo guardar el código.", { showFeedback("Código de acceso actualizado.") }) {
            repository.saveAccessCode(currentUserId, accessProfile.value.isMaster, code)
        }
    }

    fun disableAccessCode() {
        launchBusy(::showFeedback, "No se pudo quitar el código.", { showFeedback("Acceso abierto: ya no se pide código.") }) {
            repository.disableAccessCode(currentUserId, accessProfile.value.isMaster)
        }
    }

    // ------------------------------------------------------------------ Avisos a áreas (Master)
    fun publishNotice(
        channels: List<ServiceChannel>,
        title: String,
        body: String,
        linkUrl: String,
        onError: (String) -> Unit = {},
        onSuccess: () -> Unit
    ) {
        val validation = AreaContentValidator.validateNotice(title, body, linkUrl, channels.size)
        if (validation is ValidationResult.Invalid) {
            onError(validation.message)
            return
        }
        launchBusy(onError, "No se pudo enviar el aviso.", {
            showFeedback("Aviso enviado.")
            onSuccess()
        }) {
            repository.publishNotice(
                currentUserId, currentUserName, accessProfile.value.isMaster, channels, title, body, linkUrl
            )
        }
    }

    fun deleteNotice(notice: NoticeGroup) {
        launchBusy(::showFeedback, "No se pudo eliminar el aviso.", { showFeedback("Aviso eliminado.") }) {
            repository.deleteNotices(currentUserId, accessProfile.value.isMaster, notice.noticeIds)
        }
    }

    // ------------------------------------------------------------------ Publicaciones de las áreas
    fun publishPost(
        channel: ServiceChannel,
        title: String,
        body: String,
        linkUrl: String,
        image: CompressedPhoto?,
        onError: (String) -> Unit = {},
        onSuccess: () -> Unit
    ) {
        val validation = AreaContentValidator.validatePost(title, body, linkUrl, image != null)
        if (validation is ValidationResult.Invalid) {
            onError(validation.message)
            return
        }
        launchBusy(onError, "No se pudo publicar.", {
            showFeedback("Publicado para todos los colaboradores.")
            onSuccess()
        }) {
            repository.publishPost(
                currentUserId, currentUserName, accessProfile.value, channel, title, body, linkUrl, image
            )
        }
    }

    fun deletePost(post: AreaPost) {
        launchBusy(::showFeedback, "No se pudo eliminar la publicación.", { showFeedback("Publicación eliminada.") }) {
            repository.deletePost(currentUserId, accessProfile.value, post)
        }
    }

    fun requestPostImage(postId: String) {
        val current = _postImages.value[postId]
        if (current is PostImage.Ready || current is PostImage.Loading) return
        _postImages.update { it + (postId to PostImage.Loading) }
        viewModelScope.launch {
            val image = repository.loadPostImage(currentUserId, postId).getOrNull()
            _postImages.update { it + (postId to (image?.let { ready -> PostImage.Ready(ready) } ?: PostImage.Failed)) }
        }
    }

    private fun launchBusy(
        onError: (String) -> Unit,
        fallback: String,
        onSuccess: () -> Unit = {},
        action: suspend () -> Result<Unit>
    ) {
        viewModelScope.launch {
            _isBusy.value = true
            action()
                .onSuccess { onSuccess() }
                .onFailure { onError(errorText(it, fallback)) }
            _isBusy.value = false
        }
    }

    // ------------------------------------------------------------------ Settings & Releases
    fun updateDefaultAnonymous(defaultAnonymous: Boolean) {
        viewModelScope.launch {
            repository.updateSettings(currentUserId, false, defaultAnonymous)
                .onSuccess { _feedbackMessage.value = "Preferencia guardada." }
                .onFailure { _feedbackMessage.value = it.message ?: "No se pudo guardar la preferencia." }
        }
    }

    fun publishAppRelease(
        latestVersionCode: Long,
        latestVersionName: String,
        downloadUrl: String,
        releaseNotes: String,
        forceUpdate: Boolean
    ) {
        viewModelScope.launch {
            _isBusy.value = true
            repository.publishAppRelease(
                userId = currentUserId,
                isMaster = accessProfile.value.isMaster,
                latestVersionCode = latestVersionCode,
                latestVersionName = latestVersionName,
                downloadUrl = downloadUrl,
                releaseNotes = releaseNotes,
                forceUpdate = forceUpdate
            ).onSuccess {
                _feedbackMessage.value = "Actualización v$latestVersionName publicada."
            }.onFailure {
                _feedbackMessage.value = it.message ?: "No se pudo publicar la actualización."
            }
            _isBusy.value = false
        }
    }

    fun clearAppRelease() {
        viewModelScope.launch {
            _isBusy.value = true
            repository.clearAppRelease(currentUserId, accessProfile.value.isMaster)
                .onSuccess { _feedbackMessage.value = "Aviso de actualización eliminado." }
                .onFailure { _feedbackMessage.value = it.message ?: "No se pudo eliminar el aviso." }
            _isBusy.value = false
        }
    }

    private fun <T> Flow<T>.asUiState(): Flow<UiState<T>> =
        map<T, UiState<T>> { UiState.Success(it) }
            .catch { err ->
                if (err is CancellationException) {
                    var cause: Throwable? = err.cause
                    while (cause != null) {
                        if (cause is FirebaseFirestoreException) {
                            emit(UiState.Error(friendlyFirestoreMessage(cause)))
                            return@catch
                        }
                        cause = cause.cause
                    }
                    throw err
                }
                val fs = err as? FirebaseFirestoreException
                emit(UiState.Error(if (fs != null) friendlyFirestoreMessage(fs) else (err.localizedMessage ?: "Error al cargar datos.")))
            }

    /** Mensajes propios tal cual; los de Firestore (en inglés) se traducen. */
    private fun errorText(err: Throwable, fallback: String): String {
        if (err is IllegalArgumentException || err is IllegalStateException || err is SecurityException) {
            return err.message ?: fallback
        }
        val firestoreError = generateSequence(err) { it.cause }.filterIsInstance<FirebaseFirestoreException>().firstOrNull()
        return if (firestoreError != null) friendlyFirestoreMessage(firestoreError) else fallback
    }

    private fun friendlyFirestoreMessage(e: FirebaseFirestoreException): String = when (e.code) {
        FirebaseFirestoreException.Code.PERMISSION_DENIED -> "Permiso denegado. Verifica tus permisos en Ajustes."
        FirebaseFirestoreException.Code.UNAVAILABLE -> "Sin conexión con el servidor. Intenta nuevamente."
        else -> e.localizedMessage ?: "Error de conexión con la base de datos."
    }
}
