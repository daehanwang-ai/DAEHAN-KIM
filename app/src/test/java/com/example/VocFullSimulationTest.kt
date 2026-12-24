package com.example

import com.example.data.AccessPolicy
import com.example.data.CompressedPhoto
import com.example.data.DefaultChannels
import com.example.data.InMemoryReplySeenStore
import com.example.data.MealType
import com.example.data.VocAnalyticsEngine
import com.example.data.VocStatus
import com.example.data.VocTicket
import com.example.data.VocUrgency
import com.example.ui.UiState
import com.example.ui.VocViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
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
        ) { saved -> createdTicket = saved.ticket }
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
