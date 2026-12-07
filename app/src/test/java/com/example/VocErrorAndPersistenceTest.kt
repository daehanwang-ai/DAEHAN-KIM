package com.example

import com.example.data.AccessPolicy
import com.example.data.AccessRole
import com.example.data.AreaAdmin
import com.example.data.CafeteriaMenu
import com.example.data.DefaultChannels
import com.example.data.EmailDispatchRouter
import com.example.data.MealType
import com.example.data.PurgeMode
import com.example.data.ServiceChannel
import com.example.data.TrendPeriod
import com.example.data.ValidationResult
import com.example.data.VocAnalyticsEngine
import com.example.data.VocCsvExporter
import com.example.data.VocStatus
import com.example.data.VocTicket
import com.example.data.VocUrgency
import com.example.data.VocValidator
import com.google.firebase.Timestamp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Date

class VocErrorAndPersistenceTest {

    @Test
    fun accessPolicy_resolvesOwnerCoMasterAreaAdminAndEmployeeCorrectly() {
        val owner = AccessPolicy.resolve("DAEHAnwang@gmail.com", emptyList(), null)
        assertEquals(AccessRole.MASTER, owner.role)
        assertTrue(owner.isOwner)
        assertTrue(owner.isMaster)
        assertTrue(owner.canManageCoMasters())
        assertTrue(owner.canManageAreaAdmins())
        assertTrue(owner.isOwner)
        assertEquals("Master (propietario)", owner.roleTitle)

        val coMaster = AccessPolicy.resolve("co@semex.com", listOf("co@semex.com"), null)
        assertEquals(AccessRole.MASTER, coMaster.role)
        assertFalse(coMaster.isOwner)
        assertTrue(coMaster.isMaster)
        assertFalse(coMaster.canManageCoMasters())
        assertTrue(coMaster.canManageAreaAdmins())
        assertEquals("Master adjunto", coMaster.roleTitle)

        val cafeteriaAdmin = AccessPolicy.resolve(
            email = "comedor@semex.com",
            coMasters = emptyList(),
            adminAccount = AreaAdmin(
                email = "comedor@semex.com",
                displayName = "Admin Comedor",
                channelIds = listOf(DefaultChannels.CODE_CAFETERIA),
                active = true
            )
        )
        assertEquals(AccessRole.MANAGER, cafeteriaAdmin.role)
        assertTrue(cafeteriaAdmin.administers(DefaultChannels.CODE_CAFETERIA))
        assertFalse(cafeteriaAdmin.administers(DefaultChannels.CODE_LABOR_PAYROLL))
        assertTrue(cafeteriaAdmin.canManageMenus())
        assertFalse(cafeteriaAdmin.canDeleteTicket())
        assertEquals("Administrador de área", cafeteriaAdmin.roleTitle)

        val payrollAdmin = AccessPolicy.resolve(
            email = "rh@semex.com",
            coMasters = emptyList(),
            adminAccount = AreaAdmin(
                email = "rh@semex.com",
                displayName = "Admin RH",
                channelIds = listOf(DefaultChannels.CODE_LABOR_PAYROLL),
                active = true
            )
        )
        assertFalse(payrollAdmin.canManageMenus())
        assertTrue(payrollAdmin.administers(DefaultChannels.CODE_LABOR_PAYROLL))

        val inactiveAdmin = AccessPolicy.resolve(
            email = "inactive@semex.com",
            coMasters = emptyList(),
            adminAccount = AreaAdmin(
                email = "inactive@semex.com",
                displayName = "Inactivo",
                channelIds = listOf(DefaultChannels.CODE_CAFETERIA),
                active = false
            )
        )
        assertEquals(AccessRole.EMPLOYEE, inactiveAdmin.role)
        assertFalse(inactiveAdmin.isAdmin)
        assertEquals("Colaborador", inactiveAdmin.roleTitle)
    }

    @Test
    fun accessPolicy_locksResolvedTicketsForAreaAdminOnly() {
        val cafAdmin = AccessPolicy.resolve(
            email = "comedor@semex.com",
            coMasters = emptyList(),
            adminAccount = AreaAdmin(
                email = "comedor@semex.com",
                displayName = "Admin",
                channelIds = listOf(DefaultChannels.CODE_CAFETERIA),
                active = true
            )
        )
        val owner = AccessPolicy.resolve(AccessPolicy.OWNER_EMAIL, emptyList(), null)

        val openTicket = VocTicket(id = "t1", channelId = DefaultChannels.CODE_CAFETERIA, status = VocStatus.IN_REVIEW.code)
        val resolvedTicket = openTicket.copy(status = VocStatus.RESOLVED.code)

        assertTrue(cafAdmin.canChangeStatus(openTicket))
        assertFalse(cafAdmin.canChangeStatus(resolvedTicket))
        assertTrue(owner.canChangeStatus(resolvedTicket))
    }

    @Test
    fun validator_enforcesSubCategoryRequiredAndCoMasterLimits() {
        assertTrue(
            VocValidator.validateVocInput(
                title = "Comida fría",
                content = "La sopa llegó fría hoy en comedor.",
                subCategory = "",
                locationOrMeta = "",
                rating = 0,
                managerEmail = "comedor-voc@semex.com"
            ) is ValidationResult.Invalid
        )
        assertTrue(
            VocValidator.validateVocInput(
                title = "Comida fría",
                content = "La sopa llegó fría hoy en comedor.",
                subCategory = "Sabor/Cocción",
                locationOrMeta = "Línea 1",
                rating = 0,
                managerEmail = "comedor-voc@semex.com"
            ) is ValidationResult.Valid
        )

        // Co-master cannot be owner, cannot exceed 3
        assertTrue(VocValidator.validateCoMasterEmail(AccessPolicy.OWNER_EMAIL, emptyList()) is ValidationResult.Invalid)
        assertTrue(
            VocValidator.validateCoMasterEmail("d@semex.com", listOf("a@semex.com", "b@semex.com", "c@semex.com"))
                is ValidationResult.Invalid
        )
        assertTrue(VocValidator.validateCoMasterEmail("new@semex.com", listOf("a@semex.com")) is ValidationResult.Valid)

        // Area admin cannot be owner or co-master
        assertTrue(
            VocValidator.validateAreaAdminInput(
                email = "co@semex.com",
                displayName = "Co",
                channelIds = listOf("cafeteria"),
                coMasters = listOf("co@semex.com")
            ) is ValidationResult.Invalid
        )
    }

    @Test
    fun csvExporter_includesBomAnonymousMaskingAndFormulaNeutralization() {
        val now = System.currentTimeMillis()
        val tickets = listOf(
            VocTicket(
                id = "abc123999",
                channelId = DefaultChannels.CODE_CAFETERIA,
                channelName = "Comedor",
                subCategory = "Sabor/Cocción",
                title = "=SUM(A1:A5)",
                content = "+malicious, \"quoted\"",
                anonymousRequested = true,
                authorName = "Anónimo",
                authorEmail = "",
                managerName = "Comedor",
                managerEmail = "comedor@semex.com",
                createdAt = Timestamp(Date(now))
            )
        )
        val csv = VocCsvExporter.buildVocCsv(tickets, now)
        assertTrue(csv.startsWith(VocCsvExporter.UTF8_BOM))
        assertTrue(csv.contains("'=SUM(A1:A5)"))
        assertTrue(csv.contains("'+malicious"))
        assertTrue(csv.contains("Anónimo"))
        assertTrue(csv.contains("ABC123"))

        val fileName = VocCsvExporter.suggestedVocFileName("Comedor", now)
        assertTrue(fileName.startsWith("SEMEX_VOC_comedor_"))
        assertTrue(fileName.endsWith(".csv"))
    }

    @Test
    fun analyticsEngine_computesWeeklyMonthlyKpisHeatMatrixAndMenuRanking() {
        val now = System.currentTimeMillis()
        val hourMs = 3_600_000L
        val channels = DefaultChannels.createDefaults("owner")
        val tickets = listOf(
            VocTicket(
                id = "t1",
                channelId = DefaultChannels.CODE_CAFETERIA,
                channelName = "Comedor",
                subCategory = "Sabor/Cocción",
                status = VocStatus.RESOLVED.code,
                urgency = VocUrgency.NORMAL.code,
                rating = 4L,
                commentCount = 1L,
                createdAt = Timestamp(Date(now - 10 * hourMs)),
                firstReplyAt = Timestamp(Date(now - 6 * hourMs))
            ),
            VocTicket(
                id = "t2",
                channelId = DefaultChannels.CODE_CAFETERIA,
                channelName = "Comedor",
                subCategory = "Higiene/Limpieza",
                status = VocStatus.SUBMITTED.code,
                urgency = VocUrgency.CRITICAL.code,
                rating = 2L,
                commentCount = 0L,
                createdAt = Timestamp(Date(now - 60 * hourMs))
            )
        )
        val today = VocAnalyticsEngine.formatDayKey(now)
        val menus = listOf(
            CafeteriaMenu(id = "m1", dateLabel = today, mealType = MealType.LUNCH.code, mainDish = "Pollo", ratingSum = 19, ratingCount = 4),
            CafeteriaMenu(id = "m2", dateLabel = today, mealType = MealType.LATE_NIGHT.code, mainDish = "Sopa", ratingSum = 6, ratingCount = 3),
            CafeteriaMenu(id = "m3", dateLabel = today, mealType = MealType.LUNCH.code, mainDish = "Pocos votos", ratingSum = 10, ratingCount = 2)
        )

        val summary = VocAnalyticsEngine.computeDashboard(
            tickets = tickets,
            channels = channels,
            cafeteriaMenus = menus,
            selectedChannelId = DefaultChannels.CODE_CAFETERIA,
            period = TrendPeriod.WEEKLY_8,
            nowMillis = now
        )
        assertEquals(8, summary.timelinePoints.size)
        assertEquals("Esta sem.", summary.timelinePoints.last().label)
        assertEquals(2, summary.periodTotalCount)
        assertEquals(1, summary.periodResolvedCount)
        assertEquals(1, summary.unansweredCount)
        assertEquals(1, summary.unansweredOver48hCount)
        assertEquals(1, summary.openCriticalCount)
        assertNotNull(summary.avgFirstReplyHours)
        assertEquals(100, summary.repliedWithin24hPercent)
        assertEquals(2, summary.topRatedMenus.size) // m3 excluded because ratingCount < 3
        assertEquals("m1", summary.topRatedMenus.first().id)
        assertEquals("m2", summary.lowestRatedMenus.first().id)

        val monthly = VocAnalyticsEngine.computeDashboard(
            tickets = tickets,
            channels = channels,
            cafeteriaMenus = menus,
            selectedChannelId = null,
            period = TrendPeriod.MONTHLY_6,
            nowMillis = now
        )
        assertEquals(6, monthly.timelinePoints.size)
        assertTrue(monthly.areaSummaries.isNotEmpty())
    }

    @Test
    fun emailDispatchRouter_masksAnonymousAuthorAndIncludesFolio() {
        val ticket = VocTicket(
            id = "f9e8d71234",
            channelId = DefaultChannels.CODE_DORMITORY,
            channelName = "Dormitorio",
            subCategory = "Limpieza",
            title = "Fuga de agua",
            content = "Hay una fuga en el lavabo del piso 2.",
            anonymousRequested = true,
            authorName = "Anónimo",
            authorEmail = "",
            managerName = "Administración de Dormitorio",
            managerEmail = "dormitorio-voc@semex.com"
        )
        val payload = EmailDispatchRouter.buildTicketDispatch(ticket)
        assertTrue(payload.subject.contains("F9E8D7"))
        assertTrue(payload.body.contains("Anónimo"))
        assertEquals("dormitorio-voc@semex.com", payload.recipientEmail)
    }
}
