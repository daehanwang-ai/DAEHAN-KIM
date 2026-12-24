package com.example

import com.example.auth.authErrorMessage
import com.example.data.AccessCode
import com.example.data.AccessPolicy
import com.example.data.AccessProfile
import com.example.data.AccessRole
import com.example.data.EnrollmentStatus
import com.example.push.PushTopics
import com.google.firebase.Timestamp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class EmployeeAccessTest {

    @Test
    fun enrollment_isOpenUntilMasterActivatesTheCode() {
        assertTrue(EnrollmentStatus(required = false).isRegistered)
        assertFalse(EnrollmentStatus(required = true, requiredSince = Timestamp(100, 0)).isRegistered)
    }

    @Test
    fun enrollment_expiresWhenTheCodeChanges() {
        val since = Timestamp(100, 0)
        assertTrue(EnrollmentStatus(true, since, joinedAt = Timestamp(100, 0)).isRegistered)
        assertTrue(EnrollmentStatus(true, since, joinedAt = Timestamp(500, 0)).isRegistered)
        assertFalse(EnrollmentStatus(true, since, joinedAt = Timestamp(99, 999)).isRegistered)
    }

    @Test
    fun accessCode_ignoresCaseAndSpaces() {
        assertEquals("SEMEX-2027", AccessCode.normalize("  semex-2027 "))
        assertEquals("PLANTAQRO7", AccessCode.normalize("planta qro 7"))
    }

    @Test
    fun accessCode_validFormat() {
        assertTrue(AccessCode.isValid("SEMEX-2027"))
        assertFalse(AccessCode.isValid("ABC12"))
        assertFalse(AccessCode.isValid("CLAVE_CON_GUION_BAJO"))
        assertFalse(AccessCode.isValid("A".repeat(21)))
    }

    @Test
    fun pushTopics_employeeOnlyGetsPostsAndOwnReplies() {
        val employee = AccessPolicy.resolve("ana@correo.com", emptyList(), null)
        assertEquals(setOf("todos", "respuestas_u1"), PushTopics.forUser("u1", employee, setOf("cafeteria", "commuter_bus")))
    }

    @Test
    fun pushTopics_areaAdminGetsOnlyOwnAreas() {
        val admin = AccessProfile("jefe@correo.com", AccessRole.MANAGER, managedChannelIds = setOf("cafeteria"))
        assertEquals(
            setOf("todos", "respuestas_u2", "voc_cafeteria", "avisos_cafeteria"),
            PushTopics.forUser("u2", admin, setOf("cafeteria", "commuter_bus"))
        )
    }

    @Test
    fun pushTopics_masterGetsAllVocButNotOwnNotices() {
        val owner = AccessPolicy.resolve(AccessPolicy.OWNER_EMAIL, emptyList(), null)
        assertEquals(
            setOf("todos", "respuestas_u3", "voc_cafeteria", "voc_commuter_bus"),
            PushTopics.forUser("u3", owner, setOf("cafeteria", "commuter_bus"))
        )
    }

    @Test
    fun authErrors_areExplainedInSpanish() {
        assertEquals("Correo o contraseña incorrectos.", authErrorMessage("ERROR_INVALID_CREDENTIAL"))
        assertTrue(authErrorMessage("ERROR_EMAIL_ALREADY_IN_USE").contains("ya tiene una cuenta"))
        assertTrue(authErrorMessage("ERROR_OPERATION_NOT_ALLOWED").contains("no está activado"))
        assertTrue(authErrorMessage(null).isNotBlank())
    }
}
