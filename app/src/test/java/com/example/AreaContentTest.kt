package com.example

import com.example.data.AreaContentValidator
import com.example.data.AreaNotice
import com.example.data.ValidationResult
import com.example.data.groupNotices
import com.google.firebase.Timestamp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Date

class AreaContentTest {

    private fun assertInvalid(result: ValidationResult) = assertTrue("$result", result is ValidationResult.Invalid)
    private fun assertValid(result: ValidationResult) = assertEquals(ValidationResult.Valid, result)

    @Test
    fun post_acceptsImageOrPdfLinkOrText() {
        assertValid(AreaContentValidator.validatePost("Menú semana 53", "", "", hasImage = true))
        assertValid(AreaContentValidator.validatePost("Rutas enero", "", "https://drive.google.com/file/d/a/view", hasImage = false))
        assertValid(AreaContentValidator.validatePost("Aviso", "Mañana no hay servicio nocturno.", "", hasImage = false))
    }

    @Test
    fun post_rejectsEmptyContentAndUnsafeLinks() {
        assertInvalid(AreaContentValidator.validatePost("Menú", "", "", hasImage = false))
        assertInvalid(AreaContentValidator.validatePost("M", "", "", hasImage = true))
        assertInvalid(AreaContentValidator.validatePost("Rutas", "", "http://sitio.com/rutas.pdf", hasImage = false))
        assertInvalid(AreaContentValidator.validatePost("Rutas", "", "javascript:alert(1)", hasImage = false))
        assertInvalid(AreaContentValidator.validatePost("Rutas", "", "https://sitio.com/ruta 1.pdf", hasImage = false))
        assertInvalid(AreaContentValidator.validatePost("Rutas", "", "https://a.mx/" + "x".repeat(500), hasImage = false))
    }

    @Test
    fun notice_requiresAreaTitleAndBody() {
        assertValid(AreaContentValidator.validateNotice("Auditoría lunes", "Tener lista la bitácora.", "", areaCount = 1))
        assertInvalid(AreaContentValidator.validateNotice("Auditoría lunes", "Tener lista la bitácora.", "", areaCount = 0))
        assertInvalid(AreaContentValidator.validateNotice("Auditoría lunes", "  ", "", areaCount = 1))
        assertInvalid(AreaContentValidator.validateNotice("", "Tener lista la bitácora.", "", areaCount = 1))
    }

    @Test
    fun groupNotices_showsOneCardPerSend_newestFirst() {
        fun notice(id: String, group: String, area: String, seconds: Long) =
            AreaNotice(id = id, groupId = group, channelId = area, channelName = area, title = group, createdAt = Timestamp(Date(seconds * 1000)))

        val groups = groupNotices(
            listOf(
                notice("a", "viejo", "Comedor", 100),
                notice("b", "nuevo", "Transporte", 200),
                notice("c", "nuevo", "Comedor", 200)
            )
        )

        assertEquals(listOf("nuevo", "viejo"), groups.map { it.groupId })
        assertEquals(listOf("Comedor", "Transporte"), groups.first().channelNames)
        assertEquals(setOf("b", "c"), groups.first().noticeIds.toSet())
    }
}
