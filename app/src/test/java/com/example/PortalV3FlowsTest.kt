package com.example

import com.example.data.AccessCode
import com.example.data.AccessPolicy
import com.example.data.CompressedPhoto
import com.example.data.DailyVocLimit
import com.example.data.DefaultChannels
import com.example.data.MealType
import com.example.data.ServiceChannel
import com.example.data.VocAnalyticsEngine
import com.example.data.VocTicket
import com.example.data.VocUrgency
import com.example.push.PushTopics
import com.example.ui.AccessGate
import com.example.ui.PostImage
import com.example.ui.UiState
import com.example.ui.VocViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** Flujos nuevos de la v3.0 sobre el ViewModel real y un repositorio en memoria. */
@OptIn(ExperimentalCoroutinesApi::class)
class PortalV3FlowsTest {

    private val dispatcher = StandardTestDispatcher()
    private val repo = FakeSemexRepository()
    private val cafAdminEmail = "comedor-admin@correo.com"
    private val photo = CompressedPhoto(base64 = "/9j/MENU==", width = 1200, height = 1600)

    @Before
    fun setup() = Dispatchers.setMain(dispatcher)

    @After
    fun tearDown() = Dispatchers.resetMain()

    private fun TestScope.open(uid: String, email: String): VocViewModel {
        val vm = VocViewModel(repo, uid, uid.replaceFirstChar { it.uppercase() }, email)
        val flows: List<Flow<Any?>> = listOf(
            vm.accessGate, vm.accessProfile, vm.channelsState, vm.ticketsState, vm.cafeteriaMenusState,
            vm.dailyLimit, vm.noticesState, vm.unseenNoticeIds, vm.postsState, vm.accessCode
        )
        flows.forEach { flow -> backgroundScope.launch { flow.collect {} } }
        advanceUntilIdle()
        return vm
    }

    private fun TestScope.openOwnerWithCafeteriaAdmin(): VocViewModel {
        val owner = open("owner", AccessPolicy.OWNER_EMAIL)
        owner.saveAreaAdmin(cafAdminEmail, "Jefe Comedor", listOf(DefaultChannels.CODE_CAFETERIA), active = true, isUpdate = false)
        advanceUntilIdle()
        return owner
    }

    private fun VocViewModel.channel(id: String): ServiceChannel =
        (channelsState.value as UiState.Success).data.first { it.id == id }

    private fun VocViewModel.send(channel: ServiceChannel, title: String, withPhoto: Boolean = false, onError: (String) -> Unit = {}, onSent: (VocTicket) -> Unit = {}) =
        submitVoc(
            channel = channel,
            subCategory = channel.subCategories.first(),
            title = title,
            content = "Detalle suficiente del reporte.",
            locationOrMeta = "",
            mealType = MealType.NONE,
            rating = 0,
            urgency = VocUrgency.NORMAL,
            anonymousRequested = false,
            compressedPhoto = if (withPhoto) photo else null,
            onError = onError
        ) { onSent(it.ticket) }

    @Test
    fun employeeNeedsTheAccessCodeOnce_thenEnters() = runTest {
        val owner = openOwnerWithCafeteriaAdmin()
        owner.saveAccessCode("semex-2027")
        advanceUntilIdle()
        assertEquals("SEMEX-2027", owner.accessCode.value)

        val ana = open("ana", "ana@correo.com")
        assertEquals(AccessGate.NEEDS_CODE, ana.accessGate.value)
        assertEquals(UiState.Loading, ana.channelsState.value)

        var error: String? = null
        ana.joinWithCode("otro-codigo") { error = it }
        advanceUntilIdle()
        assertEquals(AccessCode.WRONG_MESSAGE, error)
        assertEquals(AccessGate.NEEDS_CODE, ana.accessGate.value)

        ana.joinWithCode(" Semex-2027 ") { error = it }
        advanceUntilIdle()
        assertEquals(AccessGate.GRANTED, ana.accessGate.value)
        assertEquals(4, (ana.channelsState.value as UiState.Success).data.size)

        // Propietario y administradores de área nunca se quedan fuera
        assertEquals(AccessGate.GRANTED, owner.accessGate.value)
        assertEquals(AccessGate.GRANTED, open("jefe", cafAdminEmail).accessGate.value)
    }

    @Test
    fun changingTheCode_asksEveryoneAgain() = runTest {
        val owner = openOwnerWithCafeteriaAdmin()
        owner.saveAccessCode("SEMEX-2027")
        advanceUntilIdle()
        val ana = open("ana", "ana@correo.com")
        ana.joinWithCode("SEMEX-2027") {}
        advanceUntilIdle()
        assertEquals(AccessGate.GRANTED, ana.accessGate.value)

        owner.saveAccessCode("PLANTA-QRO-7")
        advanceUntilIdle()
        assertEquals(AccessGate.NEEDS_CODE, ana.accessGate.value)

        owner.disableAccessCode()
        advanceUntilIdle()
        assertEquals(AccessGate.GRANTED, ana.accessGate.value)
    }

    @Test
    fun secondVocOfTheDay_isRejectedWithAClearMessage() = runTest {
        openOwnerWithCafeteriaAdmin()
        val ana = open("ana", "ana@correo.com")
        assertFalse(ana.dailyLimit.value.isUsedOn(System.currentTimeMillis()))

        var sent: VocTicket? = null
        ana.send(ana.channel(DefaultChannels.CODE_CAFETERIA), "Sopa fría") { sent = it }
        advanceUntilIdle()
        assertTrue(ana.dailyLimit.value.isUsedOn(System.currentTimeMillis()))
        assertEquals(sent?.folio, ana.dailyLimit.value.folio)

        var error: String? = null
        ana.send(ana.channel(DefaultChannels.CODE_COMMUTER_BUS), "Camión tarde", onError = { error = it })
        advanceUntilIdle()
        assertEquals(DailyVocLimit.USED_MESSAGE, error)
        assertEquals(1, (ana.ticketsState.value as UiState.Success).data.size)
    }

    @Test
    fun noticeReachesOnlyTheManagersOfTheChosenArea() = runTest {
        val owner = openOwnerWithCafeteriaAdmin()
        val jefe = open("jefe", cafAdminEmail)
        val ana = open("ana", "ana@correo.com")

        owner.publishNotice(listOf(owner.channel(DefaultChannels.CODE_COMMUTER_BUS)), "Cambio de ruta", "Aplica el lunes.", "") {}
        advanceUntilIdle()
        assertEquals(0, (jefe.noticesState.value as UiState.Success).data.size)

        val both = listOf(owner.channel(DefaultChannels.CODE_CAFETERIA), owner.channel(DefaultChannels.CODE_COMMUTER_BUS))
        owner.publishNotice(both, "Auditoría de higiene", "Tener lista la bitácora.", "https://drive.google.com/a") {}
        advanceUntilIdle()

        val received = (jefe.noticesState.value as UiState.Success).data
        assertEquals(listOf("Auditoría de higiene"), received.map { it.title })
        assertEquals(setOf(received.first().groupId), jefe.unseenNoticeIds.value)
        jefe.markNoticesSeen()
        advanceUntilIdle()
        assertEquals(emptySet<String>(), jefe.unseenNoticeIds.value)

        // El Master ve una tarjeta por envío, sin contador propio; el empleado no ve nada
        assertEquals(2, (owner.noticesState.value as UiState.Success).data.size)
        assertEquals(emptySet<String>(), owner.unseenNoticeIds.value)
        assertEquals(0, (ana.noticesState.value as UiState.Success).data.size)

        owner.deleteNotice((owner.noticesState.value as UiState.Success).data.first())
        advanceUntilIdle()
        assertEquals(0, (jefe.noticesState.value as UiState.Success).data.size)
    }

    @Test
    fun cafeteriaPublishesMenuImage_everyEmployeeSeesIt() = runTest {
        openOwnerWithCafeteriaAdmin()
        val jefe = open("jefe", cafAdminEmail)
        val ana = open("ana", "ana@correo.com")

        var error: String? = null
        jefe.publishPost(jefe.channel(DefaultChannels.CODE_CAFETERIA), "Menú semana 53", "", "", photo, onError = { error = it }) {}
        advanceUntilIdle()
        assertNull(error)

        val post = (ana.postsState.value as UiState.Success).data.single()
        assertTrue(post.hasImage)
        ana.requestPostImage(post.id)
        advanceUntilIdle()
        assertEquals("/9j/MENU==", (ana.postImages.value[post.id] as PostImage.Ready).attachment.data)

        // Fuera de su área, o siendo empleado, no puede publicar
        jefe.publishPost(jefe.channel(DefaultChannels.CODE_COMMUTER_BUS), "Rutas", "", "https://x.mx/r.pdf", null, onError = { error = it }) {}
        advanceUntilIdle()
        assertTrue(error!!.isNotBlank())
        assertEquals(1, (ana.postsState.value as UiState.Success).data.size)
    }

    @Test
    fun areaAdmin_isNeverUnsubscribedFromHisAreaWhileTheRoleLoads() = runTest {
        openOwnerWithCafeteriaAdmin()
        val jefe = VocViewModel(repo, "jefe", "Jefe", cafAdminEmail)
        val seen = mutableListOf<Set<String>?>()
        backgroundScope.launch { jefe.pushTopics.collect { seen += it } }
        advanceUntilIdle()

        val published = seen.filterNotNull()
        assertTrue(published.isNotEmpty())
        assertTrue("$published", published.all { PushTopics.newVoc(DefaultChannels.CODE_CAFETERIA) in it })
    }

    @Test
    fun ownMenuRatings_areLookedUpOncePerMenu() = runTest {
        val owner = openOwnerWithCafeteriaAdmin()
        val now = System.currentTimeMillis()
        owner.addCafeteriaMenu(VocAnalyticsEngine.todayKey(now), MealType.LUNCH, "Enchiladas", "", "", "")
        owner.addCafeteriaMenu(VocAnalyticsEngine.addDaysToDayKey(now, -30), MealType.LUNCH, "Mole", "", "", "")
        advanceUntilIdle()
        repo.ratingLookups.clear()

        val ana = open("ana", "ana@correo.com")
        val today = (ana.cafeteriaMenusState.value as UiState.Success).data.single()
        val luis = open("luis", "luis@correo.com")
        luis.rateCafeteriaMenu(today, 4) // cambia el promedio del menú para todos
        advanceUntilIdle()
        ana.rateCafeteriaMenu(today, 5)
        advanceUntilIdle()

        assertEquals("una consulta por persona, solo del menú calificable", listOf(today.id, today.id), repo.ratingLookups)
    }

    @Test
    fun slowPhotoOfPreviousVoc_neverAppearsOnTheNextOne() = runTest {
        val owner = openOwnerWithCafeteriaAdmin()
        val ana = open("ana", "ana@correo.com")
        val luis = open("luis", "luis@correo.com")
        var first: VocTicket? = null
        var second: VocTicket? = null
        ana.send(ana.channel(DefaultChannels.CODE_CAFETERIA), "Con foto lenta", withPhoto = true) { first = it }
        luis.send(luis.channel(DefaultChannels.CODE_CAFETERIA), "Sin foto") { second = it }
        advanceUntilIdle()

        repo.photoDelays[first!!.id] = 5_000L
        owner.selectTicket(first!!.id)
        runCurrent()
        owner.selectTicket(second!!.id)
        advanceUntilIdle()

        assertNull(owner.activeTicketPhoto.value)
        assertFalse(owner.isLoadingPhoto.value)
    }
}
