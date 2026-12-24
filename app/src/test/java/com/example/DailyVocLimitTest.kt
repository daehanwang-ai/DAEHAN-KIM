package com.example

import com.example.data.DailyVocLimit
import com.google.firebase.Timestamp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.util.Date

class DailyVocLimitTest {

    private fun millis(iso: String) = Instant.parse(iso).toEpochMilli()
    private fun limitAt(iso: String) = DailyVocLimit("uid", "abcdef123456", Timestamp(Date(millis(iso))))

    @Test
    fun firstVoc_isAllowed() {
        assertFalse(DailyVocLimit().isUsedOn(millis("2026-12-24T18:00:00Z")))
    }

    @Test
    fun secondVoc_sameQueretaroDay_isBlockedEvenAfterUtcMidnight() {
        // 24/12 10:00 y 24/12 23:59 en Querétaro (el segundo ya es 25/12 en UTC)
        val limit = limitAt("2026-12-24T16:00:00Z")
        assertTrue(limit.isUsedOn(millis("2026-12-25T05:59:59Z")))
    }

    @Test
    fun nextQueretaroDay_isAllowedAgain() {
        val limit = limitAt("2026-12-25T05:59:59Z") // 24/12 23:59:59 en Querétaro
        assertFalse(limit.isUsedOn(millis("2026-12-25T06:00:00Z"))) // 25/12 00:00
    }

    @Test
    fun phoneClockBehindServer_staysBlocked() {
        val limit = limitAt("2026-12-25T06:30:00Z")
        assertTrue(limit.isUsedOn(millis("2026-12-25T05:50:00Z")))
    }

    @Test
    fun folio_matchesTicketFolio() {
        assertEquals("ABCDEF", limitAt("2026-12-24T16:00:00Z").folio)
    }
}
