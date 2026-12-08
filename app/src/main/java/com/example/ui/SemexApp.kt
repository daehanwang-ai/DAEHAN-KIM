package com.example.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.BarChart
import androidx.compose.material.icons.filled.Forum
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Inbox
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.outlined.BarChart
import androidx.compose.material.icons.outlined.Forum
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.example.BuildConfig
import com.example.R
import com.example.auth.AuthScreen
import com.example.data.DefaultChannels
import com.example.data.EmailDispatchRouter
import com.example.data.FirestoreVocRepository
import com.example.data.ServiceChannel
import com.example.data.SharedPrefsReplySeenStore
import com.example.ui.components.AppUpdateDialog
import com.example.ui.components.EmailDispatchDialog
import com.example.ui.components.openExternalUpdateUrl
import com.example.ui.screens.AdminBandejaScreen
import com.example.ui.screens.AnalyticsBackupScreen
import com.example.ui.screens.CafeteriaScreen
import com.example.ui.screens.EmployeeRepliesScreen
import com.example.ui.screens.PortalHomeScreen
import com.example.ui.screens.RoutingSettingsScreen
import com.example.ui.screens.VocComposerScreen
import com.example.ui.screens.VocDetailScreen
import com.google.firebase.Firebase
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.auth
import com.google.firebase.firestore.FirebaseFirestore
import kotlinx.coroutines.launch

private enum class SemexTab(
    val label: String,
    val selectedIcon: ImageVector,
    val unselectedIcon: ImageVector
) {
    INICIO("Inicio", Icons.Filled.Home, Icons.Outlined.Home),
    BANDEJA("Bandeja", Icons.Filled.Inbox, Icons.Outlined.Inbox),
    RESPUESTAS("Respuestas", Icons.Filled.Forum, Icons.Outlined.Forum),
    DASHBOARD("Dashboard", Icons.Filled.BarChart, Icons.Outlined.BarChart),
    AJUSTES("Ajustes", Icons.Filled.Settings, Icons.Outlined.Settings)
}

private sealed interface SemexOverlay {
    data object None : SemexOverlay
    data object Cafeteria : SemexOverlay
    data class NewVoc(val channel: ServiceChannel) : SemexOverlay
    data class TicketDetail(val ticketId: String, val employeeReadOnly: Boolean) : SemexOverlay
    data object AdminMyReplies : SemexOverlay
}

@Composable
fun SemexApp() {
    val auth = remember { Firebase.auth }
    var currentUser by remember { mutableStateOf(auth.currentUser) }

    DisposableEffect(auth) {
        val listener = FirebaseAuth.AuthStateListener { firebaseAuth ->
            currentUser = firebaseAuth.currentUser
        }
        auth.addAuthStateListener(listener)
        onDispose { auth.removeAuthStateListener(listener) }
    }

    if (currentUser == null) {
        AuthScreen(onAuthSuccess = { currentUser = auth.currentUser })
    } else {
        val user = currentUser!!
        key(user.uid) {
            val context = LocalContext.current
            val scope = rememberCoroutineScope()
            val credentialManager = remember(context) { CredentialManager.create(context) }

            val vm: VocViewModel = viewModel(
                key = "semex_vm_${user.uid}",
                factory = object : androidx.lifecycle.ViewModelProvider.Factory {
                    @Suppress("UNCHECKED_CAST")
                    override fun <T : androidx.lifecycle.ViewModel> create(modelClass: Class<T>): T {
                        val firestoreDb = FirebaseFirestore.getInstance(
                            FirebaseApp.getInstance(),
                            context.getString(R.string.firestore_database_id)
                        )
                        return VocViewModel(
                            repository = FirestoreVocRepository(db = firestoreDb),
                            currentUserId = user.uid,
                            currentUserName = user.displayName.orEmpty().ifBlank {
                                user.email?.substringBefore("@") ?: "Colaborador"
                            },
                            currentUserEmail = user.email.orEmpty(),
                            replySeenStore = SharedPrefsReplySeenStore(context, user.uid)
                        ) as T
                    }
                }
            )

            SemexAuthenticatedShell(
                viewModel = vm,
                onSignOut = {
                    scope.launch {
                        runCatching { credentialManager.clearCredentialState(ClearCredentialStateRequest()) }
                        auth.signOut()
                        currentUser = null
                    }
                }
            )
        }
    }
}

@Composable
fun SemexAuthenticatedShell(
    viewModel: VocViewModel,
    onSignOut: () -> Unit
) {
    val context = LocalContext.current
    val snackbarHostState = remember { SnackbarHostState() }

    val accessProfile by viewModel.accessProfile.collectAsStateWithLifecycle()
    val channelsState by viewModel.channelsState.collectAsStateWithLifecycle()
    val managedChannels by viewModel.managedChannels.collectAsStateWithLifecycle()
    val ticketsState by viewModel.ticketsState.collectAsStateWithLifecycle()
    val menusState by viewModel.cafeteriaMenusState.collectAsStateWithLifecycle()
    val myMenuRatings by viewModel.myMenuRatings.collectAsStateWithLifecycle()
    val settings by viewModel.settingsState.collectAsStateWithLifecycle()
    val appRelease by viewModel.appReleaseState.collectAsStateWithLifecycle()
    val coMasters by viewModel.coMastersState.collectAsStateWithLifecycle()
    val areaAdminsState by viewModel.areaAdminsState.collectAsStateWithLifecycle()

    val myRepliedTickets by viewModel.myRepliedTickets.collectAsStateWithLifecycle()
    val seenReplyCounts by viewModel.seenReplyCounts.collectAsStateWithLifecycle()
    val unreadReplyCount by viewModel.unreadReplyCount.collectAsStateWithLifecycle()
    val openUnansweredCount by viewModel.openUnansweredInMyAreasCount.collectAsStateWithLifecycle()

    val searchQuery by viewModel.searchQuery.collectAsStateWithLifecycle()
    val selectedChannelFilterId by viewModel.selectedChannelFilterId.collectAsStateWithLifecycle()
    val bandejaStatusFilter by viewModel.bandejaStatusFilter.collectAsStateWithLifecycle()
    val onlyCriticalFilter by viewModel.onlyCriticalFilter.collectAsStateWithLifecycle()
    val bandejaSortOrder by viewModel.bandejaSortOrder.collectAsStateWithLifecycle()

    val activeTicketCommentsState by viewModel.activeTicketCommentsState.collectAsStateWithLifecycle()
    val activeTicketPhoto by viewModel.activeTicketPhoto.collectAsStateWithLifecycle()
    val isLoadingPhoto by viewModel.isLoadingPhoto.collectAsStateWithLifecycle()
    val pendingEmailDispatch by viewModel.pendingEmailDispatch.collectAsStateWithLifecycle()
    val feedbackMessage by viewModel.feedbackMessage.collectAsStateWithLifecycle()
    val isBusy by viewModel.isBusy.collectAsStateWithLifecycle()

    // Bottom tabs depend strictly on role
    val tabs = remember(accessProfile.isAdmin) {
        if (accessProfile.isAdmin) {
            listOf(SemexTab.INICIO, SemexTab.BANDEJA, SemexTab.DASHBOARD, SemexTab.AJUSTES)
        } else {
            listOf(SemexTab.INICIO, SemexTab.RESPUESTAS, SemexTab.AJUSTES)
        }
    }

    var currentTab by remember { mutableStateOf(SemexTab.INICIO) }
    var overlay by remember { mutableStateOf<SemexOverlay>(SemexOverlay.None) }
    var dismissedUpdateCode by remember { mutableStateOf<Long?>(null) }

    LaunchedEffect(tabs) {
        if (currentTab !in tabs) currentTab = SemexTab.INICIO
    }

    LaunchedEffect(feedbackMessage) {
        val msg = feedbackMessage ?: return@LaunchedEffect
        snackbarHostState.showSnackbar(msg)
        viewModel.clearFeedback()
    }

    val allChannels = (channelsState as? UiState.Success)?.data.orEmpty()
    val cafeteriaChannel = remember(allChannels) {
        allChannels.firstOrNull { it.id == DefaultChannels.CODE_CAFETERIA }
            ?: DefaultChannels.createDefaults(viewModel.currentUserId)
                .first { it.id == DefaultChannels.CODE_CAFETERIA }
    }
    val allTickets = (ticketsState as? UiState.Success)?.data.orEmpty()

    // Overlay screens take full screen with their own TopAppBar + BackHandler
    when (val currentOverlay = overlay) {
        is SemexOverlay.Cafeteria -> {
            CafeteriaScreen(
                channel = cafeteriaChannel,
                accessProfile = accessProfile,
                ticketsState = ticketsState,
                menusState = menusState,
                myMenuRatings = myMenuRatings,
                isBusy = isBusy,
                onBack = { overlay = SemexOverlay.None },
                onOpenNewCafeteriaVoc = { overlay = SemexOverlay.NewVoc(cafeteriaChannel) },
                onOpenAreaInBandeja = {
                    viewModel.updateChannelFilter(DefaultChannels.CODE_CAFETERIA)
                    overlay = SemexOverlay.None
                    currentTab = SemexTab.BANDEJA
                },
                onRateMenu = { menu, stars -> viewModel.rateCafeteriaMenu(menu, stars) },
                onAddMenu = { d, m, main, s1, s2, sides ->
                    viewModel.addCafeteriaMenu(d, m, main, s1, s2, sides)
                },
                onUpdateMenu = { id, d, m, main, s1, s2, sides ->
                    viewModel.updateCafeteriaMenu(id, d, m, main, s1, s2, sides)
                },
                onDeleteMenu = { id -> viewModel.deleteCafeteriaMenu(id) }
            )
            return
        }

        is SemexOverlay.NewVoc -> {
            VocComposerScreen(
                channel = currentOverlay.channel,
                defaultAnonymous = settings.defaultAnonymous,
                isBusy = isBusy,
                onBack = { overlay = SemexOverlay.None },
                onGoHome = {
                    overlay = SemexOverlay.None
                    currentTab = SemexTab.INICIO
                },
                onGoToReplies = {
                    overlay = if (accessProfile.isAdmin) SemexOverlay.AdminMyReplies else SemexOverlay.None
                    if (!accessProfile.isAdmin) currentTab = SemexTab.RESPUESTAS
                },
                onSubmit = { subCat, title, content, loc, meal, rating, urgency, anon, photo, onSaved ->
                    viewModel.submitVoc(
                        channel = currentOverlay.channel,
                        subCategory = subCat,
                        title = title,
                        content = content,
                        locationOrMeta = loc,
                        mealType = meal,
                        rating = rating,
                        urgency = urgency,
                        anonymousRequested = anon,
                        compressedPhoto = photo,
                        onSuccess = onSaved
                    )
                }
            )
            return
        }

        is SemexOverlay.AdminMyReplies -> {
            EmployeeRepliesScreen(
                repliedTickets = myRepliedTickets,
                seenReplyCounts = seenReplyCounts,
                onOpenTicket = { ticket ->
                    viewModel.selectTicket(ticket.id)
                    overlay = SemexOverlay.TicketDetail(ticket.id, employeeReadOnly = true)
                },
                onBack = { overlay = SemexOverlay.None }
            )
            return
        }

        is SemexOverlay.TicketDetail -> {
            val ticket = allTickets.firstOrNull { it.id == currentOverlay.ticketId }
            if (ticket != null) {
                VocDetailScreen(
                    ticket = ticket,
                    currentUserId = viewModel.currentUserId,
                    accessProfile = accessProfile,
                    employeeReadOnlyMode = currentOverlay.employeeReadOnly,
                    commentsState = activeTicketCommentsState,
                    photoAttachment = activeTicketPhoto,
                    isLoadingPhoto = isLoadingPhoto,
                    isBusy = isBusy,
                    onBack = {
                        viewModel.selectTicket(null)
                        overlay = SemexOverlay.None
                    },
                    onChangeStatus = { newStatus -> viewModel.updateVocStatus(ticket, newStatus) },
                    onAddAdminReply = { text, resolveAfter, onSent ->
                        viewModel.addAdminReply(ticket, text, resolveAfter, onSent)
                    },
                    onDeleteComment = { commentId -> viewModel.deleteComment(ticket.id, commentId) },
                    onForwardEmail = { viewModel.prepareOptionalEmailForward(ticket) },
                    onDeleteTicket = {
                        viewModel.deleteVoc(ticket) {
                            overlay = SemexOverlay.None
                        }
                    }
                )
            } else {
                LaunchedEffect(Unit) { overlay = SemexOverlay.None }
            }
            // Still allow email dialog over TicketDetail
            EmailForwardDialogHost(
                viewModel = viewModel,
                context = context,
                allTickets = allTickets,
                pendingEmailDispatch = pendingEmailDispatch
            )
            return
        }

        SemexOverlay.None -> Unit
    }

    BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
        val useRail = maxWidth >= 840.dp

        Scaffold(
            snackbarHost = { SnackbarHost(snackbarHostState) },
            bottomBar = {
                if (!useRail) {
                    NavigationBar {
                        tabs.forEach { tab ->
                            val badgeCount = when (tab) {
                                SemexTab.RESPUESTAS -> unreadReplyCount
                                SemexTab.BANDEJA -> openUnansweredCount
                                else -> 0
                            }
                            NavigationBarItem(
                                selected = currentTab == tab,
                                onClick = { currentTab = tab },
                                icon = {
                                    TabIconWithBadge(
                                        icon = if (currentTab == tab) tab.selectedIcon else tab.unselectedIcon,
                                        label = tab.label,
                                        badgeCount = badgeCount
                                    )
                                },
                                label = { Text(tab.label) },
                                modifier = Modifier.testTag("nav_tab_${tab.name.lowercase()}")
                            )
                        }
                    }
                }
            }
        ) { innerPadding ->
            Row(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
            ) {
                if (useRail) {
                    NavigationRail {
                        tabs.forEach { tab ->
                            val badgeCount = when (tab) {
                                SemexTab.RESPUESTAS -> unreadReplyCount
                                SemexTab.BANDEJA -> openUnansweredCount
                                else -> 0
                            }
                            NavigationRailItem(
                                selected = currentTab == tab,
                                onClick = { currentTab = tab },
                                icon = {
                                    TabIconWithBadge(
                                        icon = if (currentTab == tab) tab.selectedIcon else tab.unselectedIcon,
                                        label = tab.label,
                                        badgeCount = badgeCount
                                    )
                                },
                                label = { Text(tab.label) },
                                modifier = Modifier.testTag("nav_rail_${tab.name.lowercase()}")
                            )
                        }
                    }
                }

                Box(modifier = Modifier.weight(1f).fillMaxSize()) {
                    when (currentTab) {
                        SemexTab.INICIO -> {
                            PortalHomeScreen(
                                userName = viewModel.currentUserName,
                                accessProfile = accessProfile,
                                channelsState = channelsState,
                                ticketsState = ticketsState,
                                menusState = menusState,
                                myMenuRatings = myMenuRatings,
                                myRepliedTickets = myRepliedTickets,
                                unreadReplyCount = unreadReplyCount,
                                appRelease = appRelease,
                                isBusy = isBusy,
                                onOpenUpdateDownload = { url ->
                                    if (!openExternalUpdateUrl(context, url)) {
                                        viewModel.showFeedback("No se pudo abrir el enlace de descarga.")
                                    }
                                },
                                onOpenReplies = {
                                    if (accessProfile.isAdmin) overlay = SemexOverlay.AdminMyReplies
                                    else currentTab = SemexTab.RESPUESTAS
                                },
                                onOpenCafeteria = { overlay = SemexOverlay.Cafeteria },
                                onOpenChannelAction = { ch -> overlay = SemexOverlay.NewVoc(ch) },
                                onOpenTicketDetail = { ticket ->
                                    viewModel.selectTicket(ticket.id)
                                    overlay = SemexOverlay.TicketDetail(ticket.id, employeeReadOnly = false)
                                },
                                onRateMenu = { menu, stars -> viewModel.rateCafeteriaMenu(menu, stars) }
                            )
                        }

                        SemexTab.RESPUESTAS -> {
                            EmployeeRepliesScreen(
                                repliedTickets = myRepliedTickets,
                                seenReplyCounts = seenReplyCounts,
                                onOpenTicket = { ticket ->
                                    viewModel.selectTicket(ticket.id)
                                    overlay = SemexOverlay.TicketDetail(ticket.id, employeeReadOnly = true)
                                }
                            )
                        }

                        SemexTab.BANDEJA -> {
                            AdminBandejaScreen(
                                accessProfile = accessProfile,
                                managedChannels = managedChannels,
                                ticketsState = ticketsState,
                                searchQuery = searchQuery,
                                selectedChannelId = selectedChannelFilterId,
                                statusFilter = bandejaStatusFilter,
                                onlyCritical = onlyCriticalFilter,
                                sortOrder = bandejaSortOrder,
                                onSearchChange = viewModel::updateSearchQuery,
                                onChannelFilterChange = viewModel::updateChannelFilter,
                                onStatusFilterChange = viewModel::updateBandejaStatusFilter,
                                onOnlyCriticalChange = viewModel::updateOnlyCriticalFilter,
                                onSortOrderToggle = {
                                    val next = if (bandejaSortOrder == BandejaSortOrder.NEWEST) {
                                        BandejaSortOrder.OLDEST_PENDING
                                    } else {
                                        BandejaSortOrder.NEWEST
                                    }
                                    viewModel.updateBandejaSortOrder(next)
                                },
                                onClearFilters = viewModel::clearBandejaFilters,
                                onOpenTicket = { ticket ->
                                    viewModel.selectTicket(ticket.id)
                                    overlay = SemexOverlay.TicketDetail(ticket.id, employeeReadOnly = false)
                                }
                            )
                        }

                        SemexTab.DASHBOARD -> {
                            AnalyticsBackupScreen(
                                accessProfile = accessProfile,
                                managedChannels = managedChannels,
                                ticketsState = ticketsState,
                                menusState = menusState,
                                isBusy = isBusy,
                                onPurgeTickets = { mode -> viewModel.purgeVocTickets(mode) },
                                onShowMessage = viewModel::showFeedback
                            )
                        }

                        SemexTab.AJUSTES -> {
                            RoutingSettingsScreen(
                                userName = viewModel.currentUserName,
                                userEmail = viewModel.normalizedUserEmail,
                                accessProfile = accessProfile,
                                channelsState = channelsState,
                                coMasters = coMasters,
                                areaAdminsState = areaAdminsState,
                                settings = settings,
                                appRelease = appRelease,
                                isBusy = isBusy,
                                onShowFeedback = viewModel::showFeedback,
                                onRefreshPermissions = viewModel::refreshPermissions,
                                onToggleDefaultAnonymous = viewModel::updateDefaultAnonymous,
                                onOpenUpdateDownload = { url ->
                                    if (!openExternalUpdateUrl(context, url)) {
                                        viewModel.showFeedback("No se pudo abrir el enlace de descarga.")
                                    }
                                },
                                onPublishAppRelease = viewModel::publishAppRelease,
                                onClearAppRelease = viewModel::clearAppRelease,
                                onAddCoMaster = viewModel::addCoMaster,
                                onRemoveCoMaster = viewModel::removeCoMaster,
                                onSaveAreaAdmin = viewModel::saveAreaAdmin,
                                onDeleteAreaAdmin = viewModel::deleteAreaAdmin,
                                onCreateChannel = viewModel::createChannel,
                                onUpdateChannel = viewModel::updateChannelRouting,
                                onDeleteChannel = viewModel::deleteChannel,
                                onResetBuiltInChannelsToSpanish = viewModel::resetBuiltInChannelsToSpanish,
                                onSignOut = onSignOut
                            )
                        }
                    }
                }
            }
        }
    }

    // Update modal if new version published
    val release = appRelease
    if (release != null &&
        release.hasUpdateFor(BuildConfig.VERSION_CODE) &&
        (release.forceUpdate || dismissedUpdateCode != release.latestVersionCode)
    ) {
        AppUpdateDialog(
            release = release,
            onOpenDownload = {
                if (!openExternalUpdateUrl(context, release.downloadUrl)) {
                    viewModel.showFeedback("No se pudo abrir el enlace de descarga.")
                }
            },
            onDismiss = { dismissedUpdateCode = release.latestVersionCode }
        )
    }

    EmailForwardDialogHost(
        viewModel = viewModel,
        context = context,
        allTickets = allTickets,
        pendingEmailDispatch = pendingEmailDispatch
    )
}

@Composable
private fun TabIconWithBadge(
    icon: ImageVector,
    label: String,
    badgeCount: Int
) {
    if (badgeCount > 0) {
        BadgedBox(
            badge = {
                Badge {
                    Text(if (badgeCount > 99) "99+" else badgeCount.toString())
                }
            }
        ) {
            Icon(icon, contentDescription = label)
        }
    } else {
        Icon(icon, contentDescription = label)
    }
}

@Composable
private fun EmailForwardDialogHost(
    viewModel: VocViewModel,
    context: Context,
    allTickets: List<com.example.data.VocTicket>,
    pendingEmailDispatch: com.example.data.EmailDispatchPayload?
) {
    val payload = pendingEmailDispatch ?: return
    EmailDispatchDialog(
        payload = payload,
        onLaunchEmailApp = {
            val intent = EmailDispatchRouter.createEmailIntent(payload)
            runCatching { context.startActivity(intent) }
                .onSuccess {
                    allTickets.firstOrNull { it.id == payload.ticketId }?.let {
                        viewModel.markEmailForwarded(it)
                    } ?: viewModel.dismissEmailDialog()
                }
                .onFailure {
                    viewModel.showFeedback("No se encontró una app de correo instalada.")
                    viewModel.dismissEmailDialog()
                }
        },
        onCopyContent = {
            val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            cm.setPrimaryClip(
                ClipData.newPlainText("Correo SEMEX", "${payload.subject}\n\n${payload.body}")
            )
            viewModel.showFeedback("Texto del correo copiado.")
        },
        onDismiss = viewModel::dismissEmailDialog
    )
}
