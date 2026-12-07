package com.example.data

import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToInt

enum class TrendPeriod(val label: String, val bucketCount: Int) {
    WEEKLY_8("Semanal", 8),
    MONTHLY_6("Mensual", 6)
}

enum class TrendDirection(val label: String, val arrow: String) {
    IMPROVED("Mejora", "↓"),
    WORSENED("Aumento", "↑"),
    STABLE("Estable", "→")
}

enum class PurgeMode(val title: String, val description: String) {
    RESOLVED_ONLY(
        "Depurar VOC resueltos",
        "Elimina únicamente los VOC en estado 'Resuelto'. Los pendientes siguen intactos."
    ),
    OLDER_THAN_60_DAYS(
        "Depurar VOC de más de 60 días",
        "Elimina los VOC con más de 60 días de antigüedad para mantener ligera la base."
    ),
    ALL_VOC(
        "Borrar todos los VOC",
        "Solo propietario: elimina todos los VOC y respuestas. Las áreas y accesos se conservan."
    )
}

data class TimelineBucket(
    val label: String,
    val startMs: Long,
    val endMs: Long,
    val totalCount: Int,
    val resolvedCount: Int
)

data class RatingTimelinePoint(
    val label: String,
    val menuAverageRating: Float?,
    val menuRatingCount: Int,
    val vocAverageRating: Float?,
    val vocRatingCount: Int
)

data class HeatMatrixRow(
    val key: String,
    val label: String,
    val counts: List<Int>,
    val total: Int,
    val sharePercent: Int,
    val averageRating: Float?,
    val trend: TrendDirection
)

data class HeatMatrixData(
    val periodLabels: List<String>,
    val rows: List<HeatMatrixRow>,
    val maxCellValue: Int
)

data class AreaSummaryRow(
    val channelId: String,
    val channelName: String,
    val total: Int,
    val open: Int,
    val unanswered: Int,
    val avgFirstReplyHours: Double?
)

data class DashboardSummary(
    val period: TrendPeriod,
    val selectedChannelId: String?,
    val periodTotalCount: Int,
    val periodResolvedCount: Int,
    val resolutionRatePercent: Int,
    val unansweredCount: Int,
    val unansweredOver48hCount: Int,
    val avgFirstReplyHours: Double?,
    val repliedWithin24hPercent: Int?,
    val openCriticalCount: Int,
    val menuAverageRating: Float?,
    val vocAverageRating: Float?,
    val estimatedSizeKb: Int,
    val timelinePoints: List<TimelineBucket>,
    val ratingTimeline: List<RatingTimelinePoint>,
    val heatMatrix: HeatMatrixData,
    val statusDistribution: Map<VocStatus, Int>,
    val areaSummaries: List<AreaSummaryRow>,
    val topRatedMenus: List<CafeteriaMenu>,
    val lowestRatedMenus: List<CafeteriaMenu>
)

object VocAnalyticsEngine {
    private const val HOUR_MS = 60L * 60L * 1000L
    private const val DAY_MS = 24L * HOUR_MS
    private val ES_MX = Locale.forLanguageTag("es-MX")

    fun ticketMillis(ticket: VocTicket, fallbackNow: Long = System.currentTimeMillis()): Long =
        ticket.createdAt?.toDate()?.time ?: fallbackNow

    fun dayKeyToMillis(dateLabel: String): Long? {
        if (dateLabel.length != 10) return null
        return runCatching {
            val fmt = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { isLenient = false }
            fmt.parse(dateLabel)?.time
        }.getOrNull()
    }

    fun formatDayKey(millis: Long): String =
        SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(millis))

    fun todayKey(nowMillis: Long = System.currentTimeMillis()): String = formatDayKey(nowMillis)

    fun addDaysToDayKey(baseMillis: Long, deltaDays: Int): String {
        val cal = Calendar.getInstance().apply {
            timeInMillis = baseMillis
            add(Calendar.DAY_OF_YEAR, deltaDays)
        }
        return formatDayKey(cal.timeInMillis)
    }

    fun isWithinLast2DaysForRating(dateLabel: String, nowMillis: Long = System.currentTimeMillis()): Boolean {
        val today = todayKey(nowMillis)
        val minDay = addDaysToDayKey(nowMillis, -2)
        return dateLabel in minDay..today
    }

    fun isFutureMenu(dateLabel: String, nowMillis: Long = System.currentTimeMillis()): Boolean {
        return dateLabel > todayKey(nowMillis)
    }

    fun computeDashboard(
        tickets: List<VocTicket>,
        channels: List<ServiceChannel>,
        cafeteriaMenus: List<CafeteriaMenu>,
        selectedChannelId: String?,
        period: TrendPeriod,
        nowMillis: Long = System.currentTimeMillis()
    ): DashboardSummary {
        val scopedTickets = if (selectedChannelId == null) {
            tickets
        } else {
            tickets.filter { it.channelId == selectedChannelId }
        }

        val buckets = buildBuckets(period, nowMillis)
        val windowStart = buckets.first().startMs
        val windowEnd = buckets.last().endMs

        val periodTickets = scopedTickets.filter {
            val ms = ticketMillis(it, nowMillis)
            ms in windowStart until windowEnd
        }

        val periodTotal = periodTickets.size
        val periodResolved = periodTickets.count { it.isResolved }
        val resolutionRate = if (periodTotal == 0) 0 else ((periodResolved * 100.0) / periodTotal).roundToInt()

        // Current open KPIs across all scoped tickets
        val openTickets = scopedTickets.filter { it.isOpen }
        val unanswered = openTickets.filter { it.commentCount == 0L }
        val unansweredOver48h = unanswered.count { (nowMillis - ticketMillis(it, nowMillis)) >= 48L * HOUR_MS }
        val openCritical = openTickets.count { it.urgencyEnum == VocUrgency.CRITICAL }

        // First reply time metrics (for tickets in period that have firstReplyAt)
        val replyDurationsHours = periodTickets.mapNotNull { t ->
            val created = t.createdAt?.toDate()?.time
            val firstReply = t.firstReplyAt?.toDate()?.time
            if (created != null && firstReply != null && firstReply >= created) {
                (firstReply - created).toDouble() / HOUR_MS.toDouble()
            } else null
        }
        val avgFirstReplyHours = if (replyDurationsHours.isEmpty()) null else replyDurationsHours.average()
        val within24hPercent = if (replyDurationsHours.isEmpty()) {
            null
        } else {
            ((replyDurationsHours.count { it <= 24.0 } * 100.0) / replyDurationsHours.size).roundToInt()
        }

        // Cafeteria average ratings for period
        val includeCafeteriaRatings = selectedChannelId == null || selectedChannelId == DefaultChannels.CODE_CAFETERIA
        val ratedVocInPeriod = periodTickets.filter {
            it.rating in 1L..5L && (selectedChannelId != null || it.channelId == DefaultChannels.CODE_CAFETERIA)
        }
        val vocAvgRating = if (ratedVocInPeriod.isEmpty()) {
            null
        } else {
            ratedVocInPeriod.map { it.rating }.average().toFloat()
        }

        val periodMenus = if (includeCafeteriaRatings) {
            cafeteriaMenus.filter { menu ->
                val ms = dayKeyToMillis(menu.dateLabel) ?: menu.createdAt?.toDate()?.time
                ms != null && ms in windowStart until windowEnd && menu.ratingCount > 0L
            }
        } else emptyList()
        val menuTotalVotes = periodMenus.sumOf { it.ratingCount }
        val menuTotalSum = periodMenus.sumOf { it.ratingSum }
        val menuAvgRating = if (menuTotalVotes > 0L) menuTotalSum.toFloat() / menuTotalVotes.toFloat() else null

        // Chart a) Timeline columns (total & resolved)
        val timelinePoints = buckets.map { b ->
            val inBucket = periodTickets.filter {
                val ms = ticketMillis(it, nowMillis)
                ms >= b.startMs && ms < b.endMs
            }
            b.copy(
                totalCount = inBucket.size,
                resolvedCount = inBucket.count { it.isResolved }
            )
        }

        // Chart b) Rating timeline (menu weighted avg + VOC avg, null when no data)
        val ratingTimeline = buckets.map { b ->
            val bMenus = if (includeCafeteriaRatings) {
                cafeteriaMenus.filter { m ->
                    val ms = dayKeyToMillis(m.dateLabel) ?: m.createdAt?.toDate()?.time
                    ms != null && ms >= b.startMs && ms < b.endMs && m.ratingCount > 0L
                }
            } else emptyList()
            val bMenuVotes = bMenus.sumOf { it.ratingCount }.toInt()
            val bMenuAvg = if (bMenuVotes > 0) bMenus.sumOf { it.ratingSum }.toFloat() / bMenuVotes.toFloat() else null

            val bVocs = ratedVocInPeriod.filter { t ->
                val ms = ticketMillis(t, nowMillis)
                ms >= b.startMs && ms < b.endMs
            }
            val bVocAvg = if (bVocs.isNotEmpty()) bVocs.map { it.rating }.average().toFloat() else null

            RatingTimelinePoint(
                label = b.label,
                menuAverageRating = bMenuAvg,
                menuRatingCount = bMenuVotes,
                vocAverageRating = bVocAvg,
                vocRatingCount = bVocs.size
            )
        }

        // Chart c) Heat Matrix (All areas -> rows = areas; 1 area -> rows = sub-categories)
        val heatMatrix = buildHeatMatrix(
            periodTickets = periodTickets,
            channels = channels,
            selectedChannelId = selectedChannelId,
            buckets = buckets,
            nowMillis = nowMillis
        )

        // Chart d) Status distribution across scoped tickets
        val statusDistribution = VocStatus.entries.associateWith { st ->
            scopedTickets.count { it.statusEnum == st }
        }

        // Chart e) Area summary (only meaningful when All areas selected)
        val areaSummaries = if (selectedChannelId == null) {
            val grouped = scopedTickets.groupBy { it.channelId }
            val channelOrder = channels.mapIndexed { idx, ch -> ch.id to idx }.toMap()
            val allIds = (channels.map { it.id } + grouped.keys).distinct()
            allIds.mapNotNull { chId ->
                val list = grouped[chId].orEmpty()
                val chName = channels.firstOrNull { it.id == chId }?.name
                    ?: list.firstOrNull()?.channelName
                    ?: return@mapNotNull null
                val open = list.count { it.isOpen }
                val unans = list.count { it.isUnanswered }
                val replyHrs = list.mapNotNull { t ->
                    val c = t.createdAt?.toDate()?.time
                    val r = t.firstReplyAt?.toDate()?.time
                    if (c != null && r != null && r >= c) (r - c).toDouble() / HOUR_MS.toDouble() else null
                }
                AreaSummaryRow(
                    channelId = chId,
                    channelName = chName,
                    total = list.size,
                    open = open,
                    unanswered = unans,
                    avgFirstReplyHours = if (replyHrs.isEmpty()) null else replyHrs.average()
                )
            }.sortedWith(
                compareByDescending<AreaSummaryRow> { it.open }
                    .thenBy { channelOrder[it.channelId] ?: Int.MAX_VALUE }
            )
        } else emptyList()

        // Chart f) Menu ranking (min 3 ratings, last 200 days)
        val minMenuDateKey = addDaysToDayKey(nowMillis, -200)
        val eligibleMenus = cafeteriaMenus.filter {
            it.ratingCount >= 3L && it.dateLabel >= minMenuDateKey
        }
        val topMenus = eligibleMenus
            .sortedWith(compareByDescending<CafeteriaMenu> { it.averageRating }.thenByDescending { it.ratingCount })
            .take(5)
        val lowMenus = eligibleMenus
            .sortedWith(compareBy<CafeteriaMenu> { it.averageRating }.thenByDescending { it.ratingCount })
            .take(5)

        val estimatedKb = ((scopedTickets.size * 2.2) + scopedTickets.sumOf { it.commentCount } * 0.45).roundToInt()

        return DashboardSummary(
            period = period,
            selectedChannelId = selectedChannelId,
            periodTotalCount = periodTotal,
            periodResolvedCount = periodResolved,
            resolutionRatePercent = resolutionRate,
            unansweredCount = unanswered.size,
            unansweredOver48hCount = unansweredOver48h,
            avgFirstReplyHours = avgFirstReplyHours,
            repliedWithin24hPercent = within24hPercent,
            openCriticalCount = openCritical,
            menuAverageRating = menuAvgRating,
            vocAverageRating = vocAvgRating,
            estimatedSizeKb = estimatedKb,
            timelinePoints = timelinePoints,
            ratingTimeline = ratingTimeline,
            heatMatrix = heatMatrix,
            statusDistribution = statusDistribution,
            areaSummaries = areaSummaries,
            topRatedMenus = topMenus,
            lowestRatedMenus = lowMenus
        )
    }

    private fun buildBuckets(period: TrendPeriod, nowMillis: Long): List<TimelineBucket> {
        val result = mutableListOf<TimelineBucket>()
        when (period) {
            TrendPeriod.WEEKLY_8 -> {
                // Current week Monday 00:00:00.000
                val currentMon = Calendar.getInstance().apply {
                    timeInMillis = nowMillis
                    firstDayOfWeek = Calendar.MONDAY
                    set(Calendar.HOUR_OF_DAY, 0)
                    set(Calendar.MINUTE, 0)
                    set(Calendar.SECOND, 0)
                    set(Calendar.MILLISECOND, 0)
                    val dow = get(Calendar.DAY_OF_WEEK)
                    val diffFromMonday = if (dow == Calendar.SUNDAY) 6 else dow - Calendar.MONDAY
                    add(Calendar.DAY_OF_YEAR, -diffFromMonday)
                }
                val labelFmt = SimpleDateFormat("dd/MM", ES_MX)
                for (i in 7 downTo 0) {
                    val startCal = (currentMon.clone() as Calendar).apply { add(Calendar.WEEK_OF_YEAR, -i) }
                    val endCal = (startCal.clone() as Calendar).apply { add(Calendar.WEEK_OF_YEAR, 1) }
                    val label = if (i == 0) "Esta sem." else labelFmt.format(startCal.time)
                    result.add(
                        TimelineBucket(
                            label = label,
                            startMs = startCal.timeInMillis,
                            endMs = endCal.timeInMillis,
                            totalCount = 0,
                            resolvedCount = 0
                        )
                    )
                }
            }
            TrendPeriod.MONTHLY_6 -> {
                val monthFmt = SimpleDateFormat("MMM", ES_MX)
                val baseMonth = Calendar.getInstance().apply {
                    timeInMillis = nowMillis
                    set(Calendar.DAY_OF_MONTH, 1)
                    set(Calendar.HOUR_OF_DAY, 0)
                    set(Calendar.MINUTE, 0)
                    set(Calendar.SECOND, 0)
                    set(Calendar.MILLISECOND, 0)
                }
                for (i in 5 downTo 0) {
                    val startCal = (baseMonth.clone() as Calendar).apply { add(Calendar.MONTH, -i) }
                    val endCal = (startCal.clone() as Calendar).apply { add(Calendar.MONTH, 1) }
                    val raw = monthFmt.format(startCal.time).replace(".", "")
                    val label = raw.replaceFirstChar { it.uppercase(ES_MX) }
                    result.add(
                        TimelineBucket(
                            label = label,
                            startMs = startCal.timeInMillis,
                            endMs = endCal.timeInMillis,
                            totalCount = 0,
                            resolvedCount = 0
                        )
                    )
                }
            }
        }
        return result
    }

    private fun buildHeatMatrix(
        periodTickets: List<VocTicket>,
        channels: List<ServiceChannel>,
        selectedChannelId: String?,
        buckets: List<TimelineBucket>,
        nowMillis: Long
    ): HeatMatrixData {
        val total = periodTickets.size
        val rowSpecs: List<Pair<String, String>> = if (selectedChannelId == null) {
            val fromChannels = channels.map { it.id to it.name }
            val extra = periodTickets
                .filter { t -> fromChannels.none { it.first == t.channelId } }
                .map { it.channelId to it.channelName }
                .distinctBy { it.first }
            fromChannels + extra
        } else {
            val ch = channels.firstOrNull { it.id == selectedChannelId }
            val configured = ch?.subCategories.orEmpty()
            val extra = periodTickets.map { it.subCategory }.filter { it.isNotBlank() && it !in configured }.distinct()
            (configured + extra).map { it to it }
        }

        val rows = rowSpecs.map { (key, label) ->
            val matching = if (selectedChannelId == null) {
                periodTickets.filter { it.channelId == key }
            } else {
                periodTickets.filter { it.subCategory == key }
            }
            val counts = buckets.map { b ->
                matching.count { t ->
                    val ms = ticketMillis(t, nowMillis)
                    ms >= b.startMs && ms < b.endMs
                }
            }
            val rowTotal = counts.sum()
            val share = if (total == 0) 0 else ((rowTotal * 100.0) / total).roundToInt()
            val rated = matching.filter { it.rating in 1L..5L }
            val avgRating = if (rated.isEmpty()) null else rated.map { it.rating }.average().toFloat()

            // Compare last two COMPLETE periods: index (size - 2) vs index (size - 3)
            val trend = if (counts.size >= 3) {
                val lastComplete = counts[counts.size - 2]
                val prevComplete = counts[counts.size - 3]
                computeTrend(prevComplete, lastComplete)
            } else {
                TrendDirection.STABLE
            }

            HeatMatrixRow(
                key = key,
                label = label,
                counts = counts,
                total = rowTotal,
                sharePercent = share,
                averageRating = avgRating,
                trend = trend
            )
        }.sortedByDescending { it.total }

        val maxCell = rows.flatMap { it.counts }.maxOrNull() ?: 0
        return HeatMatrixData(
            periodLabels = buckets.map { it.label },
            rows = rows,
            maxCellValue = maxCell
        )
    }

    private fun computeTrend(previous: Int, recent: Int): TrendDirection {
        if (previous == 0 && recent == 0) return TrendDirection.STABLE
        if (previous == 0 && recent > 0) return TrendDirection.WORSENED
        if (previous > 0 && recent == 0) return TrendDirection.IMPROVED
        val deltaPct = (((recent - previous).toDouble() / previous.toDouble()) * 100.0).roundToInt()
        return when {
            deltaPct <= -10 -> TrendDirection.IMPROVED
            deltaPct >= 10 -> TrendDirection.WORSENED
            abs(deltaPct) < 10 -> TrendDirection.STABLE
            else -> TrendDirection.STABLE
        }
    }
}

object VocCsvExporter {
    const val UTF8_BOM = "\uFEFF"
    private val ES_MX = Locale.forLanguageTag("es-MX")

    private val VOC_HEADERS = listOf(
        "Folio",
        "ID",
        "Fecha_Registro",
        "Area",
        "Subcategoria",
        "Estado",
        "Urgencia",
        "Titulo",
        "Detalle",
        "Lugar_Referencia",
        "Turno",
        "Calificacion(1-5)",
        "Anonimo",
        "Autor",
        "Correo_Autor",
        "Responsable",
        "Correo_Contacto",
        "Respuestas",
        "Primera_Respuesta",
        "Tiene_Foto"
    )

    private val MENU_HEADERS = listOf(
        "Fecha",
        "Turno",
        "Plato_Principal",
        "Submenu_1",
        "Submenu_2",
        "Acompanamientos",
        "Calificacion_Promedio",
        "Total_Votos"
    )

    fun buildVocCsv(
        tickets: List<VocTicket>,
        fallbackNowMillis: Long = System.currentTimeMillis()
    ): String {
        val dateFmt = SimpleDateFormat("yyyy-MM-dd HH:mm", ES_MX)
        val sb = StringBuilder()
        sb.append(UTF8_BOM)
        sb.append(VOC_HEADERS.joinToString(",") { escapeCsv(it) })
        sb.append("\r\n")

        tickets.sortedByDescending { VocAnalyticsEngine.ticketMillis(it, fallbackNowMillis) }
            .forEach { t ->
                val created = dateFmt.format(Date(VocAnalyticsEngine.ticketMillis(t, fallbackNowMillis)))
                val firstReply = t.firstReplyAt?.toDate()?.let { dateFmt.format(it) }.orEmpty()
                val row = listOf(
                    t.folio,
                    t.id,
                    created,
                    t.channelName,
                    t.subCategory,
                    t.statusEnum.label,
                    t.urgencyEnum.label,
                    t.title,
                    t.content,
                    t.locationOrMeta,
                    if (t.mealTypeEnum == MealType.NONE) "" else t.mealTypeEnum.label,
                    if (t.rating > 0L) t.rating.toString() else "",
                    if (t.anonymousRequested) "Sí" else "No",
                    if (t.anonymousRequested) "Anónimo" else t.authorName,
                    if (t.anonymousRequested) "" else t.authorEmail,
                    t.managerName,
                    t.managerEmail,
                    t.commentCount.toString(),
                    firstReply,
                    if (t.hasPhoto) "Sí" else "No"
                )
                sb.append(row.joinToString(",") { escapeCsv(it) })
                sb.append("\r\n")
            }
        return sb.toString()
    }

    fun buildMenuCsv(menus: List<CafeteriaMenu>): String {
        val sb = StringBuilder()
        sb.append(UTF8_BOM)
        sb.append(MENU_HEADERS.joinToString(",") { escapeCsv(it) })
        sb.append("\r\n")

        menus.sortedByDescending { it.dateLabel }.forEach { m ->
            val avg = if (m.ratingCount > 0L) String.format(Locale.US, "%.2f", m.averageRating) else ""
            val row = listOf(
                m.dateLabel,
                m.mealTypeEnum.label,
                m.mainDish,
                m.subMenu1,
                m.subMenu2,
                m.sideDishes,
                avg,
                m.ratingCount.toString()
            )
            sb.append(row.joinToString(",") { escapeCsv(it) })
            sb.append("\r\n")
        }
        return sb.toString()
    }

    fun suggestedVocFileName(areaScopeLabel: String, nowMillis: Long = System.currentTimeMillis()): String {
        val stamp = SimpleDateFormat("yyyyMMdd_HHmm", Locale.US).format(Date(nowMillis))
        val cleanArea = areaScopeLabel.lowercase()
            .replace(Regex("[^a-z0-9]+"), "_")
            .trim('_')
            .ifBlank { "todas" }
            .take(24)
        return "SEMEX_VOC_${cleanArea}_$stamp.csv"
    }

    fun suggestedMenuFileName(nowMillis: Long = System.currentTimeMillis()): String {
        val stamp = SimpleDateFormat("yyyyMMdd_HHmm", Locale.US).format(Date(nowMillis))
        return "SEMEX_MENUS_$stamp.csv"
    }

    fun escapeCsv(raw: String): String {
        val neutralized = if (raw.isNotEmpty() && raw[0] in charArrayOf('=', '+', '-', '@')) {
            "'$raw"
        } else {
            raw
        }
        val needsQuotes = neutralized.any { it == ',' || it == '"' || it == '\n' || it == '\r' }
        return if (needsQuotes) {
            "\"${neutralized.replace("\"", "\"\"")}\""
        } else {
            neutralized
        }
    }
}
