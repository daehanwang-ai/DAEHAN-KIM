package com.example.data

import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.Query
import com.google.firebase.firestore.snapshots
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeoutOrNull
import java.util.Date

interface VocRepository : AreaContentRepository, EmployeeAccessRepository {
    fun observeAccessConfig(userId: String): Flow<AccessConfig>
    fun observeMyAreaAdmin(userId: String, userEmail: String): Flow<AreaAdmin?>
    fun observeAllAreaAdmins(userId: String, isMaster: Boolean): Flow<List<AreaAdmin>>
    suspend fun fetchAccessProfileOnce(userId: String, userEmail: String): Result<AccessProfile>
    suspend fun updateCoMasters(userId: String, userEmail: String, coMasters: List<String>): Result<Unit>
    suspend fun saveAreaAdmin(
        userId: String,
        isMaster: Boolean,
        email: String,
        displayName: String,
        channelIds: List<String>,
        active: Boolean,
        isUpdate: Boolean
    ): Result<Unit>
    suspend fun deleteAreaAdmin(userId: String, isMaster: Boolean, email: String): Result<Unit>

    fun observeChannels(userId: String, isMaster: Boolean): Flow<List<ServiceChannel>>
    suspend fun ensureDefaultChannelsOnce(userId: String, isMaster: Boolean): Result<Unit>
    suspend fun resetBuiltInChannelsToSpanish(userId: String, isMaster: Boolean): Result<Unit>
    suspend fun createChannel(userId: String, isMaster: Boolean, channel: ServiceChannel): Result<String>
    suspend fun updateChannelRouting(
        userId: String,
        isMaster: Boolean,
        channelId: String,
        name: String,
        subtitle: String,
        managerName: String,
        managerEmail: String,
        subCategories: List<String>,
        active: Boolean
    ): Result<Unit>
    suspend fun deleteChannel(userId: String, isMaster: Boolean, channelId: String): Result<Unit>

    fun observeTickets(userId: String, profile: AccessProfile, nowMillis: Long = System.currentTimeMillis()): Flow<List<VocTicket>>
    fun observeComments(userId: String, profile: AccessProfile, ticket: VocTicket): Flow<List<VocComment>>
    suspend fun loadTicketPhoto(userId: String, ticketId: String): Result<VocPhotoAttachment?>

    fun observeDailyVocLimit(userId: String): Flow<DailyVocLimit>
    suspend fun submitVocTicket(
        userId: String,
        userName: String,
        userEmail: String,
        ticket: VocTicket,
        compressedPhoto: CompressedPhoto?
    ): Result<VocSubmission>

    suspend fun updateVocStatus(
        userId: String,
        profile: AccessProfile,
        ticket: VocTicket,
        status: VocStatus
    ): Result<Unit>

    suspend fun markTicketEmailNotified(userId: String, profile: AccessProfile, ticket: VocTicket): Result<Unit>
    suspend fun deleteVocTicket(userId: String, isMaster: Boolean, ticket: VocTicket): Result<Unit>
    suspend fun purgeVocTickets(
        userId: String,
        profile: AccessProfile,
        mode: PurgeMode,
        nowMillis: Long = System.currentTimeMillis()
    ): Result<Int>

    suspend fun addAdminReply(
        userId: String,
        profile: AccessProfile,
        ticket: VocTicket,
        authorName: String,
        content: String,
        resolveAfter: Boolean
    ): Result<VocComment>

    suspend fun deleteComment(
        userId: String,
        profile: AccessProfile,
        ticketId: String,
        commentId: String
    ): Result<Unit>

    fun observeCafeteriaMenus(userId: String, minDateLabel: String, maxDateLabel: String, live: Boolean): Flow<List<CafeteriaMenu>>
    suspend fun addCafeteriaMenu(userId: String, canManageMenus: Boolean, menu: CafeteriaMenu): Result<String>
    suspend fun updateCafeteriaMenu(userId: String, canManageMenus: Boolean, menu: CafeteriaMenu): Result<Unit>
    suspend fun deleteCafeteriaMenu(userId: String, canManageMenus: Boolean, menuId: String): Result<Unit>
    suspend fun rateCafeteriaMenu(userId: String, menuId: String, dateLabel: String, stars: Int, nowMillis: Long = System.currentTimeMillis()): Result<Unit>
    suspend fun loadMyMenuRatings(userId: String, menuIds: List<String>): Result<Map<String, Int>>

    fun observeSettings(userId: String): Flow<UserWorkspaceSettings>
    suspend fun updateSettings(userId: String, autoOpenEmailOnSubmit: Boolean, defaultAnonymous: Boolean): Result<Unit>

    fun observeAppRelease(userId: String): Flow<AppReleaseInfo?>
    suspend fun publishAppRelease(
        userId: String,
        isMaster: Boolean,
        latestVersionCode: Long,
        latestVersionName: String,
        downloadUrl: String,
        releaseNotes: String,
        forceUpdate: Boolean
    ): Result<Unit>
    suspend fun clearAppRelease(userId: String, isMaster: Boolean): Result<Unit>
}

class FirestoreVocRepository(
    private val db: FirebaseFirestore
) : VocRepository,
    AreaContentRepository by FirestoreAreaContentRepository(db),
    EmployeeAccessRepository by FirestoreEmployeeAccessRepository(db) {

    private val accessConfigRef get() = db.collection("config").document("access")
    private val adminsCollection get() = db.collection("admins")
    private val channelsCollection get() = db.collection("channels")
    private val ticketsCollection get() = db.collection("voc_tickets")
    private val menusCollection get() = db.collection("cafeteria_menus")
    private val systemMetaCollection get() = db.collection("system_meta")
    private val appReleasesCollection get() = db.collection("app_releases")

    private fun vocLimitDoc(userId: String) = db.collection("voc_limits").document(userId)

    private fun settingsDoc(userId: String) =
        db.collection("users").document(userId).collection("settings").document("workspace")

    private fun requireUserId(userId: String) {
        require(userId.isNotBlank()) { "Debes iniciar sesión con tu cuenta de Google." }
    }

    private fun requireMaster(isMaster: Boolean) {
        if (!isMaster) {
            throw SecurityException("Solo una cuenta MASTER puede realizar esta acción.")
        }
    }

    override fun observeAccessConfig(userId: String): Flow<AccessConfig> {
        if (userId.isBlank()) return flowOf(AccessConfig())
        return accessConfigRef.snapshots()
            .map { snap ->
                if (!snap.exists()) AccessConfig()
                else snap.toObject(AccessConfig::class.java) ?: AccessConfig()
            }
            .catch { err ->
                // Non-masters receive PERMISSION_DENIED on config/access — treat gracefully as not master
                val fsErr = unwrapFirestoreException(err)
                if (fsErr?.code == FirebaseFirestoreException.Code.PERMISSION_DENIED) {
                    emit(AccessConfig())
                } else if (err is CancellationException) {
                    throw err
                } else {
                    emit(AccessConfig())
                }
            }
    }

    override fun observeMyAreaAdmin(userId: String, userEmail: String): Flow<AreaAdmin?> {
        val normalized = AccessPolicy.normalizeEmail(userEmail)
        if (userId.isBlank() || normalized.isBlank()) return flowOf(null)
        return adminsCollection.document(normalized).snapshots()
            .map { snap ->
                if (!snap.exists()) null
                else snap.toObject(AreaAdmin::class.java)
            }
            .catch { err ->
                val fsErr = unwrapFirestoreException(err)
                if (fsErr?.code == FirebaseFirestoreException.Code.PERMISSION_DENIED) {
                    emit(null)
                } else if (err is CancellationException) {
                    throw err
                } else {
                    emit(null)
                }
            }
    }

    override fun observeAllAreaAdmins(userId: String, isMaster: Boolean): Flow<List<AreaAdmin>> {
        if (userId.isBlank() || !isMaster) return flowOf(emptyList())
        return adminsCollection.snapshots()
            .map { snap ->
                snap.documents.mapNotNull { it.toObject(AreaAdmin::class.java) }
                    .sortedBy { it.resolvedEmail }
            }
    }

    override suspend fun fetchAccessProfileOnce(userId: String, userEmail: String): Result<AccessProfile> {
        return try {
            requireUserId(userId)
            val normalized = AccessPolicy.normalizeEmail(userEmail)
            val coMasters = try {
                val snap = accessConfigRef.get().await()
                if (snap.exists()) snap.toObject(AccessConfig::class.java)?.masterEmails.orEmpty()
                else emptyList()
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                emptyList()
            }
            val adminDoc = try {
                if (normalized.isNotBlank()) {
                    val snap = adminsCollection.document(normalized).get().await()
                    if (snap.exists()) snap.toObject(AreaAdmin::class.java) else null
                } else null
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                null
            }
            Result.success(AccessPolicy.resolve(normalized, coMasters, adminDoc))
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.GET, "config/access")
            Result.failure(e)
        }
    }

    override suspend fun updateCoMasters(
        userId: String,
        userEmail: String,
        coMasters: List<String>
    ): Result<Unit> {
        return try {
            requireUserId(userId)
            if (!AccessPolicy.isOwnerEmail(userEmail)) {
                throw SecurityException("Solo el propietario puede agregar o quitar Masters.")
            }
            val cleaned = coMasters
                .map { AccessPolicy.normalizeEmail(it) }
                .filter { it.isNotEmpty() && !AccessPolicy.isOwnerEmail(it) }
                .distinct()
            if (cleaned.size > AccessPolicy.MAX_CO_MASTERS) {
                throw IllegalArgumentException("Máximo ${AccessPolicy.MAX_CO_MASTERS} Masters adjuntos.")
            }
            cleaned.forEach { email ->
                if (!VocValidator.isValidEmail(email)) {
                    throw IllegalArgumentException("Correo no válido: $email")
                }
            }
            val payload = mapOf(
                "masterEmails" to cleaned,
                "updatedBy" to userId,
                "updatedAt" to FieldValue.serverTimestamp()
            )
            accessConfigRef.set(payload).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, "config/access")
            Result.failure(e)
        }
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
        val normalized = AccessPolicy.normalizeEmail(email)
        return try {
            requireUserId(userId)
            requireMaster(isMaster)
            val cleanIds = channelIds.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
            val docRef = adminsCollection.document(normalized)
            if (isUpdate) {
                val updates = mapOf(
                    "displayName" to displayName.trim(),
                    "channelIds" to cleanIds,
                    "active" to active,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
                docRef.update(updates).await()
            } else {
                val payload = mapOf(
                    "email" to normalized,
                    "displayName" to displayName.trim(),
                    "channelIds" to cleanIds,
                    "active" to active,
                    "createdBy" to userId,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
                docRef.set(payload).await()
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, "admins/$normalized")
            Result.failure(e)
        }
    }

    override suspend fun deleteAreaAdmin(userId: String, isMaster: Boolean, email: String): Result<Unit> {
        val normalized = AccessPolicy.normalizeEmail(email)
        return try {
            requireUserId(userId)
            requireMaster(isMaster)
            adminsCollection.document(normalized).delete().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, "admins/$normalized")
            Result.failure(e)
        }
    }

    override fun observeChannels(userId: String, isMaster: Boolean): Flow<List<ServiceChannel>> {
        if (userId.isBlank()) return flowOf(emptyList())
        val query: Query = if (isMaster) {
            channelsCollection
        } else {
            channelsCollection.whereEqualTo("active", true)
        }
        return query.snapshots().map { snap ->
            snap.documents.mapNotNull { it.toObject(ServiceChannel::class.java) }
                .sortedWith(compareBy<ServiceChannel> { it.sortOrder }.thenBy { it.name })
        }
    }

    override suspend fun ensureDefaultChannelsOnce(userId: String, isMaster: Boolean): Result<Unit> {
        return try {
            requireUserId(userId)
            if (!isMaster) return Result.success(Unit)
            val metaRef = systemMetaCollection.document("bootstrap")
            val metaSnap = metaRef.get().await()
            if (metaSnap.exists() && metaSnap.getBoolean("channelsSeeded") == true) {
                return Result.success(Unit)
            }
            val existing = channelsCollection.limit(1).get().await()
            val batch = db.batch()
            if (existing.isEmpty) {
                DefaultChannels.createDefaults(userId).forEach { ch ->
                    val payload = mapOf(
                        "createdBy" to userId,
                        "code" to ch.code,
                        "name" to ch.name,
                        "subtitle" to ch.subtitle,
                        "iconKey" to ch.iconKey,
                        "accentHex" to ch.accentHex,
                        "managerName" to ch.managerName,
                        "managerEmail" to ch.managerEmail.trim().lowercase(),
                        "subCategories" to ch.subCategories,
                        "sortOrder" to ch.sortOrder,
                        "builtIn" to ch.builtIn,
                        "active" to ch.active,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                    batch.set(channelsCollection.document(ch.id), payload)
                }
            }
            batch.set(
                metaRef,
                mapOf(
                    "channelsSeeded" to true,
                    "updatedBy" to userId,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
            batch.commit().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, "channels/bootstrap")
            Result.failure(e)
        }
    }

    override suspend fun resetBuiltInChannelsToSpanish(userId: String, isMaster: Boolean): Result<Unit> {
        return try {
            requireUserId(userId)
            requireMaster(isMaster)
            val defaults = DefaultChannels.createDefaults(userId)
            for (ch in defaults) {
                val docRef = channelsCollection.document(ch.id)
                val snap = docRef.get().await()
                if (snap.exists()) {
                    val existingEmail = snap.getString("managerEmail")?.trim()?.lowercase()
                        ?.takeIf { VocValidator.isValidEmail(it) }
                        ?: ch.managerEmail.lowercase()
                    val existingActive = snap.getBoolean("active") ?: true
                    docRef.update(
                        mapOf(
                            "name" to ch.name,
                            "subtitle" to ch.subtitle,
                            "managerName" to ch.managerName,
                            "managerEmail" to existingEmail,
                            "subCategories" to ch.subCategories,
                            "active" to existingActive,
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    ).await()
                } else {
                    docRef.set(
                        mapOf(
                            "createdBy" to userId,
                            "code" to ch.code,
                            "name" to ch.name,
                            "subtitle" to ch.subtitle,
                            "iconKey" to ch.iconKey,
                            "accentHex" to ch.accentHex,
                            "managerName" to ch.managerName,
                            "managerEmail" to ch.managerEmail.lowercase(),
                            "subCategories" to ch.subCategories,
                            "sortOrder" to ch.sortOrder,
                            "builtIn" to true,
                            "active" to true,
                            "createdAt" to FieldValue.serverTimestamp(),
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    ).await()
                }
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, "channels/spanish_reset")
            Result.failure(e)
        }
    }

    override suspend fun createChannel(
        userId: String,
        isMaster: Boolean,
        channel: ServiceChannel
    ): Result<String> {
        return try {
            requireUserId(userId)
            requireMaster(isMaster)
            val validation = VocValidator.validateChannelInput(
                name = channel.name,
                subtitle = channel.subtitle,
                managerName = channel.managerName,
                managerEmail = channel.managerEmail,
                subCategories = channel.subCategories
            )
            if (validation is ValidationResult.Invalid) {
                return Result.failure(IllegalArgumentException(validation.message))
            }
            val docRef = channelsCollection.document()
            val cleanCode = VocValidator.sanitizeChannelCode(
                channel.code.ifBlank { channel.name },
                docRef.id.take(6).lowercase()
            )
            val cleanCats = channel.subCategories.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
            val payload = mapOf(
                "createdBy" to userId,
                "code" to cleanCode,
                "name" to channel.name.trim(),
                "subtitle" to channel.subtitle.trim(),
                "iconKey" to channel.iconEnum.code,
                "accentHex" to channel.accentHex.trim().ifBlank { "#1428A0" },
                "managerName" to channel.managerName.trim(),
                "managerEmail" to channel.managerEmail.trim().lowercase(),
                "subCategories" to cleanCats,
                "sortOrder" to channel.sortOrder.coerceIn(0L, 1000L),
                "builtIn" to false,
                "active" to channel.active,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            docRef.set(payload).await()
            Result.success(docRef.id)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, "channels")
            Result.failure(e)
        }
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
        return try {
            requireUserId(userId)
            requireMaster(isMaster)
            val cleanCats = subCategories.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
            val validation = VocValidator.validateChannelInput(name, subtitle, managerName, managerEmail, cleanCats)
            if (validation is ValidationResult.Invalid) {
                return Result.failure(IllegalArgumentException(validation.message))
            }
            channelsCollection.document(channelId).update(
                mapOf(
                    "name" to name.trim(),
                    "subtitle" to subtitle.trim(),
                    "managerName" to managerName.trim(),
                    "managerEmail" to managerEmail.trim().lowercase(),
                    "subCategories" to cleanCats,
                    "active" to active,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, "channels/$channelId")
            Result.failure(e)
        }
    }

    override suspend fun deleteChannel(userId: String, isMaster: Boolean, channelId: String): Result<Unit> {
        return try {
            requireUserId(userId)
            requireMaster(isMaster)
            if (channelId in DefaultChannels.BUILT_IN_IDS) {
                return Result.failure(IllegalArgumentException("Las áreas base no se pueden eliminar, solo desactivar."))
            }
            channelsCollection.document(channelId).delete().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, "channels/$channelId")
            Result.failure(e)
        }
    }

    override fun observeTickets(
        userId: String,
        profile: AccessProfile,
        nowMillis: Long
    ): Flow<List<VocTicket>> {
        if (userId.isBlank()) return flowOf(emptyList())
        return when {
            profile.isMaster -> {
                val cutoff = Timestamp(Date(nowMillis - 400L * 24L * 60L * 60L * 1000L))
                ticketsCollection
                    .whereGreaterThanOrEqualTo("createdAt", cutoff)
                    .snapshots()
                    .map { snap ->
                        snap.documents.mapNotNull { it.toTicketEstimate() }
                            .sortedByDescending { it.createdAt?.seconds ?: Long.MAX_VALUE }
                    }
            }
            profile.isAreaAdmin -> {
                val ownFlow = ticketsCollection.whereEqualTo("userId", userId).snapshots()
                    .map { snap -> snap.documents.mapNotNull { it.toTicketEstimate() } }
                val areaFlows = profile.managedChannelIds.map { chId ->
                    ticketsCollection.whereEqualTo("channelId", chId).snapshots()
                        .map { snap -> snap.documents.mapNotNull { it.toTicketEstimate() } }
                }
                combine(listOf(ownFlow) + areaFlows) { lists ->
                    lists.flatMap { it }
                        .associateBy { it.id }
                        .values
                        .sortedByDescending { it.createdAt?.seconds ?: Long.MAX_VALUE }
                }
            }
            else -> {
                ticketsCollection.whereEqualTo("userId", userId).snapshots()
                    .map { snap ->
                        snap.documents.mapNotNull { it.toTicketEstimate() }
                            .sortedByDescending { it.createdAt?.seconds ?: Long.MAX_VALUE }
                    }
            }
        }
    }

    override fun observeComments(
        userId: String,
        profile: AccessProfile,
        ticket: VocTicket
    ): Flow<List<VocComment>> {
        if (userId.isBlank() || ticket.id.isBlank()) return flowOf(emptyList())
        if (!profile.canViewTicket(ticket, userId)) return flowOf(emptyList())
        return ticketsCollection.document(ticket.id)
            .collection("comments")
            .snapshots()
            .map { snap ->
                snap.documents.mapNotNull { doc ->
                    doc.toObject(VocComment::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                }.sortedBy { it.createdAt?.seconds ?: Long.MAX_VALUE }
            }
    }

    override suspend fun loadTicketPhoto(userId: String, ticketId: String): Result<VocPhotoAttachment?> {
        return try {
            requireUserId(userId)
            val snap = ticketsCollection.document(ticketId)
                .collection("attachments")
                .document("photo")
                .get()
                .await()
            val attachment = if (snap.exists()) snap.toObject(VocPhotoAttachment::class.java) else null
            Result.success(attachment)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.GET, "voc_tickets/$ticketId/attachments/photo")
            Result.failure(e)
        }
    }

    override fun observeDailyVocLimit(userId: String): Flow<DailyVocLimit> {
        if (userId.isBlank()) return flowOf(DailyVocLimit())
        return vocLimitDoc(userId).snapshots().map { snap ->
            // ESTIMATE: un VOC guardado sin conexión también cuenta desde ese momento
            snap.toObject(DailyVocLimit::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                ?: DailyVocLimit()
        }
    }

    override suspend fun submitVocTicket(
        userId: String,
        userName: String,
        userEmail: String,
        ticket: VocTicket,
        compressedPhoto: CompressedPhoto?
    ): Result<VocSubmission> {
        return try {
            requireUserId(userId)
            val normalizedManagerEmail = ticket.managerEmail.trim().lowercase()
            val validation = VocValidator.validateVocInput(
                title = ticket.title,
                content = ticket.content,
                subCategory = ticket.subCategory,
                locationOrMeta = ticket.locationOrMeta,
                rating = ticket.rating.toInt(),
                managerEmail = normalizedManagerEmail
            )
            if (validation is ValidationResult.Invalid) {
                return Result.failure(IllegalArgumentException(validation.message))
            }

            val isAnon = ticket.anonymousRequested
            val finalAuthorName = if (isAnon) "Anónimo" else userName.trim().ifBlank { "Colaborador" }.take(80)
            val finalAuthorEmail = if (isAnon) "" else AccessPolicy.normalizeEmail(userEmail)
            val finalMeal = when (ticket.mealTypeEnum) {
                MealType.LUNCH, MealType.LATE_NIGHT -> ticket.mealTypeEnum.code
                else -> MealType.NONE.code
            }
            val hasPhoto = compressedPhoto != null

            val docRef = ticketsCollection.document()
            val ticketPayload = mapOf(
                "userId" to userId,
                "channelId" to ticket.channelId,
                "channelName" to ticket.channelName.trim().take(40),
                "subCategory" to ticket.subCategory.trim().take(40),
                "title" to ticket.title.trim(),
                "content" to ticket.content.trim(),
                "locationOrMeta" to ticket.locationOrMeta.trim().take(80),
                "mealType" to finalMeal,
                "rating" to ticket.rating.coerceIn(0L, 5L),
                "urgency" to ticket.urgencyEnum.code,
                "status" to VocStatus.SUBMITTED.code,
                "anonymousRequested" to isAnon,
                "authorName" to finalAuthorName,
                "authorEmail" to finalAuthorEmail,
                "managerName" to ticket.managerName.trim().take(60),
                "managerEmail" to normalizedManagerEmail,
                "emailNotified" to false,
                "commentCount" to 0L,
                "hasPhoto" to hasPhoto,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )

            // El VOC y su registro de límite diario van en el mismo lote (lo exige firestore.rules)
            val batch = db.batch()
            batch.set(docRef, ticketPayload)
            batch.set(
                vocLimitDoc(userId),
                mapOf(
                    "userId" to userId,
                    "lastTicketId" to docRef.id,
                    "lastVocAt" to FieldValue.serverTimestamp()
                )
            )
            if (compressedPhoto != null) {
                val photoRef = docRef.collection("attachments").document("photo")
                batch.set(
                    photoRef,
                    mapOf(
                        "userId" to userId,
                        "mime" to compressedPhoto.mime,
                        "data" to compressedPhoto.base64,
                        "width" to compressedPhoto.width,
                        "height" to compressedPhoto.height,
                        "createdAt" to FieldValue.serverTimestamp()
                    )
                )
            }
            // Sin internet, Firestore guarda el lote en el teléfono y lo envía solo al reconectar
            val confirmed = withTimeoutOrNull(SUBMIT_CONFIRM_TIMEOUT_MS) {
                batch.commit().await()
                true
            } ?: false

            Result.success(
                VocSubmission(
                    ticket = ticket.copy(
                        id = docRef.id,
                        userId = userId,
                        mealType = finalMeal,
                        authorName = finalAuthorName,
                        authorEmail = finalAuthorEmail,
                        managerEmail = normalizedManagerEmail,
                        status = VocStatus.SUBMITTED.code,
                        emailNotified = false,
                        commentCount = 0L,
                        hasPhoto = hasPhoto,
                        createdAt = Timestamp.now(),
                        updatedAt = Timestamp.now()
                    ),
                    queuedOffline = !confirmed
                )
            )
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, "voc_tickets")
            Result.failure(e)
        }
    }

    override suspend fun updateVocStatus(
        userId: String,
        profile: AccessProfile,
        ticket: VocTicket,
        status: VocStatus
    ): Result<Unit> {
        return try {
            requireUserId(userId)
            if (!profile.canChangeStatus(ticket)) {
                return Result.failure(SecurityException("No tienes permisos para cambiar el estado de este VOC."))
            }
            ticketsCollection.document(ticket.id).update(
                mapOf(
                    "status" to status.code,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, "voc_tickets/${ticket.id}")
            Result.failure(e)
        }
    }

    override suspend fun markTicketEmailNotified(
        userId: String,
        profile: AccessProfile,
        ticket: VocTicket
    ): Result<Unit> {
        return try {
            requireUserId(userId)
            if (!profile.administers(ticket.channelId)) {
                return Result.failure(SecurityException("Solo el área responsable puede marcar el reenvío."))
            }
            ticketsCollection.document(ticket.id).update(
                mapOf(
                    "emailNotified" to true,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, "voc_tickets/${ticket.id}")
            Result.failure(e)
        }
    }

    override suspend fun deleteVocTicket(userId: String, isMaster: Boolean, ticket: VocTicket): Result<Unit> {
        return try {
            requireUserId(userId)
            requireMaster(isMaster)
            val ticketRef = ticketsCollection.document(ticket.id)
            val commentsSnap = ticketRef.collection("comments").get().await()
            val batch = db.batch()
            commentsSnap.documents.forEach { batch.delete(it.reference) }
            if (ticket.hasPhoto) {
                batch.delete(ticketRef.collection("attachments").document("photo"))
            }
            batch.delete(ticketRef)
            batch.commit().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, "voc_tickets/${ticket.id}")
            Result.failure(e)
        }
    }

    override suspend fun purgeVocTickets(
        userId: String,
        profile: AccessProfile,
        mode: PurgeMode,
        nowMillis: Long
    ): Result<Int> {
        return try {
            requireUserId(userId)
            requireMaster(profile.isMaster)
            if (mode == PurgeMode.ALL_VOC && !profile.canPurgeAllVoc()) {
                throw SecurityException("Solo el propietario puede borrar todos los VOC.")
            }
            val cutoffMs = nowMillis - 60L * 24L * 60L * 60L * 1000L
            val allDocs = ticketsCollection.get().await().documents
            val targets = allDocs.filter { doc ->
                val ticket = doc.toTicketEstimate() ?: return@filter false
                when (mode) {
                    PurgeMode.RESOLVED_ONLY -> ticket.isResolved
                    PurgeMode.OLDER_THAN_60_DAYS -> VocAnalyticsEngine.ticketMillis(ticket, nowMillis) < cutoffMs
                    PurgeMode.ALL_VOC -> true
                }
            }
            var deletedTickets = 0
            for (doc in targets) {
                val comments = doc.reference.collection("comments").get().await().documents
                val hasPhoto = doc.getBoolean("hasPhoto") == true
                comments.chunked(350).forEach { chunk ->
                    val b = db.batch()
                    chunk.forEach { b.delete(it.reference) }
                    b.commit().await()
                }
                val finalBatch = db.batch()
                if (hasPhoto) {
                    finalBatch.delete(doc.reference.collection("attachments").document("photo"))
                }
                finalBatch.delete(doc.reference)
                finalBatch.commit().await()
                deletedTickets++
            }
            Result.success(deletedTickets)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, "voc_tickets/purge")
            Result.failure(e)
        }
    }

    override suspend fun addAdminReply(
        userId: String,
        profile: AccessProfile,
        ticket: VocTicket,
        authorName: String,
        content: String,
        resolveAfter: Boolean
    ): Result<VocComment> {
        return try {
            requireUserId(userId)
            if (!profile.canReply(ticket.channelId)) {
                return Result.failure(SecurityException("Solo el administrador del área o MASTER puede responder."))
            }
            val validation = VocValidator.validateCommentInput(content)
            if (validation is ValidationResult.Invalid) {
                return Result.failure(IllegalArgumentException(validation.message))
            }
            val roleCode = if (profile.isMaster) AccessRole.MASTER.code else AccessRole.MANAGER.code
            val cleanName = authorName.trim().ifBlank { profile.roleTitle }.take(80)
            val cleanContent = content.trim()
            val cleanMgrEmail = ticket.managerEmail.trim().lowercase()
                .takeIf { VocValidator.isValidEmail(it) } ?: "voc@semex.com"

            val ticketRef = ticketsCollection.document(ticket.id)
            val commentRef = ticketRef.collection("comments").document()

            db.runTransaction { tx ->
                val ticketSnap = tx.get(ticketRef)
                val currentCount = (ticketSnap.getLong("commentCount") ?: 0L).coerceAtLeast(0L)
                val existingFirstReply = ticketSnap.getTimestamp("firstReplyAt")
                val ticketAuthorId = ticketSnap.getString("userId") ?: ticket.userId
                val ticketChannelId = ticketSnap.getString("channelId") ?: ticket.channelId

                val commentPayload = mapOf(
                    "userId" to userId,
                    "ticketId" to ticket.id,
                    "ticketAuthorId" to ticketAuthorId,
                    "channelId" to ticketChannelId,
                    "authorName" to cleanName,
                    "authorRole" to roleCode,
                    "content" to cleanContent,
                    "managerEmail" to cleanMgrEmail,
                    "emailNotified" to false,
                    "createdAt" to FieldValue.serverTimestamp()
                )
                tx.set(commentRef, commentPayload)

                val ticketUpdates = mutableMapOf<String, Any>(
                    "commentCount" to (currentCount + 1L),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
                if (existingFirstReply == null) {
                    ticketUpdates["firstReplyAt"] = FieldValue.serverTimestamp()
                }
                tx.update(ticketRef, ticketUpdates)
                null
            }.await()

            // Separate update for status=RESOLVED to honor firestore.rules branch separation
            if (resolveAfter && !ticket.isResolved && profile.canChangeStatus(ticket)) {
                ticketRef.update(
                    mapOf(
                        "status" to VocStatus.RESOLVED.code,
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            }

            Result.success(
                VocComment(
                    id = commentRef.id,
                    userId = userId,
                    ticketId = ticket.id,
                    ticketAuthorId = ticket.userId,
                    channelId = ticket.channelId,
                    authorName = cleanName,
                    authorRole = roleCode,
                    content = cleanContent,
                    managerEmail = cleanMgrEmail,
                    emailNotified = false,
                    createdAt = Timestamp.now()
                )
            )
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, "voc_tickets/${ticket.id}/comments")
            Result.failure(e)
        }
    }

    override suspend fun deleteComment(
        userId: String,
        profile: AccessProfile,
        ticketId: String,
        commentId: String
    ): Result<Unit> {
        return try {
            requireUserId(userId)
            val ticketRef = ticketsCollection.document(ticketId)
            val commentRef = ticketRef.collection("comments").document(commentId)
            db.runTransaction { tx ->
                val ticketSnap = tx.get(ticketRef)
                val currentCount = ticketSnap.getLong("commentCount") ?: 0L
                tx.delete(commentRef)
                if (currentCount > 0L) {
                    tx.update(
                        ticketRef,
                        mapOf(
                            "commentCount" to (currentCount - 1L),
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    )
                }
                null
            }.await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, "voc_tickets/$ticketId/comments/$commentId")
            Result.failure(e)
        }
    }

    /**
     * [live] = false (empleados): una lectura al abrir la app. Con escucha en vivo, cada calificación
     * de un compañero volvería a descargar el menú en todos los teléfonos conectados.
     */
    override fun observeCafeteriaMenus(
        userId: String,
        minDateLabel: String,
        maxDateLabel: String,
        live: Boolean
    ): Flow<List<CafeteriaMenu>> {
        if (userId.isBlank()) return flowOf(emptyList())
        val query = menusCollection
            .whereGreaterThanOrEqualTo("dateLabel", minDateLabel)
            .whereLessThanOrEqualTo("dateLabel", maxDateLabel)
        val results = if (live) query.snapshots() else flow { emit(query.get().await()) }
        return results.map { snap ->
            snap.documents.mapNotNull { doc ->
                doc.toObject(CafeteriaMenu::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
            }.sortedWith(compareBy<CafeteriaMenu> { it.dateLabel }.thenBy { it.mealType })
        }
    }

    override suspend fun addCafeteriaMenu(
        userId: String,
        canManageMenus: Boolean,
        menu: CafeteriaMenu
    ): Result<String> {
        return try {
            requireUserId(userId)
            if (!canManageMenus) {
                return Result.failure(SecurityException("Solo el administrador de Comedor o MASTER puede registrar menús."))
            }
            val validation = VocValidator.validateCafeteriaMenuInput(
                dateLabel = menu.dateLabel,
                mealType = menu.mealTypeEnum,
                mainDish = menu.mainDish,
                subMenu1 = menu.subMenu1,
                subMenu2 = menu.subMenu2,
                sideDishes = menu.sideDishes
            )
            if (validation is ValidationResult.Invalid) {
                return Result.failure(IllegalArgumentException(validation.message))
            }
            val docRef = menusCollection.document()
            val payload = mapOf(
                "userId" to userId,
                "visibility" to "company",
                "dateLabel" to menu.dateLabel.trim(),
                "mealType" to menu.mealTypeEnum.code,
                "mainDish" to menu.mainDish.trim(),
                "subMenu1" to menu.subMenu1.trim(),
                "subMenu2" to menu.subMenu2.trim(),
                "sideDishes" to menu.sideDishes.trim(),
                "ratingSum" to 0L,
                "ratingCount" to 0L,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            docRef.set(payload).await()
            Result.success(docRef.id)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, "cafeteria_menus")
            Result.failure(e)
        }
    }

    override suspend fun updateCafeteriaMenu(
        userId: String,
        canManageMenus: Boolean,
        menu: CafeteriaMenu
    ): Result<Unit> {
        return try {
            requireUserId(userId)
            if (!canManageMenus) {
                return Result.failure(SecurityException("Solo el administrador de Comedor o MASTER puede editar menús."))
            }
            val validation = VocValidator.validateCafeteriaMenuInput(
                dateLabel = menu.dateLabel,
                mealType = menu.mealTypeEnum,
                mainDish = menu.mainDish,
                subMenu1 = menu.subMenu1,
                subMenu2 = menu.subMenu2,
                sideDishes = menu.sideDishes
            )
            if (validation is ValidationResult.Invalid) {
                return Result.failure(IllegalArgumentException(validation.message))
            }
            menusCollection.document(menu.id).update(
                mapOf(
                    "dateLabel" to menu.dateLabel.trim(),
                    "mealType" to menu.mealTypeEnum.code,
                    "mainDish" to menu.mainDish.trim(),
                    "subMenu1" to menu.subMenu1.trim(),
                    "subMenu2" to menu.subMenu2.trim(),
                    "sideDishes" to menu.sideDishes.trim(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, "cafeteria_menus/${menu.id}")
            Result.failure(e)
        }
    }

    override suspend fun deleteCafeteriaMenu(
        userId: String,
        canManageMenus: Boolean,
        menuId: String
    ): Result<Unit> {
        return try {
            requireUserId(userId)
            if (!canManageMenus) {
                return Result.failure(SecurityException("Solo el administrador de Comedor o MASTER puede eliminar menús."))
            }
            menusCollection.document(menuId).delete().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, "cafeteria_menus/$menuId")
            Result.failure(e)
        }
    }

    override suspend fun rateCafeteriaMenu(
        userId: String,
        menuId: String,
        dateLabel: String,
        stars: Int,
        nowMillis: Long
    ): Result<Unit> {
        return try {
            requireUserId(userId)
            if (stars !in 1..5) {
                return Result.failure(IllegalArgumentException("La calificación debe ser de 1 a 5 estrellas."))
            }
            if (!VocAnalyticsEngine.isWithinLast2DaysForRating(dateLabel, nowMillis)) {
                return Result.failure(IllegalArgumentException("Solo puedes calificar menús de hoy y de los últimos 2 días."))
            }
            val menuRef = menusCollection.document(menuId)
            val ratingRef = menuRef.collection("ratings").document(userId)

            val existing = ratingRef.get().await()
            if (existing.exists()) {
                return Result.failure(IllegalStateException("Ya habías calificado este menú"))
            }

            val batch = db.batch()
            batch.set(
                ratingRef,
                mapOf(
                    "userId" to userId,
                    "stars" to stars,
                    "createdAt" to FieldValue.serverTimestamp()
                )
            )
            batch.update(
                menuRef,
                mapOf(
                    "ratingSum" to FieldValue.increment(stars.toLong()),
                    "ratingCount" to FieldValue.increment(1L),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
            batch.commit().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            val fsErr = unwrapFirestoreException(e)
            if (fsErr?.code == FirebaseFirestoreException.Code.PERMISSION_DENIED) {
                return Result.failure(IllegalStateException("Ya habías calificado este menú"))
            }
            handleFirestoreError(e, OperationType.UPDATE, "cafeteria_menus/$menuId")
            Result.failure(e)
        }
    }

    override suspend fun loadMyMenuRatings(userId: String, menuIds: List<String>): Result<Map<String, Int>> {
        return try {
            requireUserId(userId)
            val result = mutableMapOf<String, Int>()
            for (menuId in menuIds.distinct()) {
                val snap = menusCollection.document(menuId)
                    .collection("ratings")
                    .document(userId)
                    .get()
                    .await()
                val stars = snap.getLong("stars")?.toInt()
                if (snap.exists() && stars != null) {
                    result[menuId] = stars
                }
            }
            Result.success(result)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.GET, "cafeteria_menus/ratings")
            Result.failure(e)
        }
    }

    override fun observeSettings(userId: String): Flow<UserWorkspaceSettings> {
        if (userId.isBlank()) return flowOf(UserWorkspaceSettings())
        return settingsDoc(userId).snapshots().map { snap ->
            if (!snap.exists()) UserWorkspaceSettings(userId = userId)
            else snap.toObject(UserWorkspaceSettings::class.java) ?: UserWorkspaceSettings(userId = userId)
        }
    }

    override suspend fun updateSettings(
        userId: String,
        autoOpenEmailOnSubmit: Boolean,
        defaultAnonymous: Boolean
    ): Result<Unit> {
        return try {
            requireUserId(userId)
            settingsDoc(userId).set(
                mapOf(
                    "userId" to userId,
                    "autoOpenEmailOnSubmit" to autoOpenEmailOnSubmit,
                    "defaultAnonymous" to defaultAnonymous,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, "users/$userId/settings/workspace")
            Result.failure(e)
        }
    }

    override fun observeAppRelease(userId: String): Flow<AppReleaseInfo?> {
        if (userId.isBlank()) return flowOf(null)
        return appReleasesCollection.document("latest").snapshots().map { snap ->
            if (!snap.exists()) null else snap.toObject(AppReleaseInfo::class.java)
        }.catch { err ->
            if (err is CancellationException) throw err
            emit(null)
        }
    }

    override suspend fun publishAppRelease(
        userId: String,
        isMaster: Boolean,
        latestVersionCode: Long,
        latestVersionName: String,
        downloadUrl: String,
        releaseNotes: String,
        forceUpdate: Boolean
    ): Result<Unit> {
        return try {
            requireUserId(userId)
            requireMaster(isMaster)
            val cleanUrl = downloadUrl.trim()
            if (!cleanUrl.startsWith("https://", ignoreCase = true) || cleanUrl.length < 11) {
                return Result.failure(IllegalArgumentException("Ingresa un enlace seguro (https://...)."))
            }
            appReleasesCollection.document("latest").set(
                mapOf(
                    "latestVersionCode" to latestVersionCode,
                    "latestVersionName" to latestVersionName.trim().take(30),
                    "downloadUrl" to cleanUrl.take(500),
                    "releaseNotes" to releaseNotes.trim().take(500),
                    "forceUpdate" to forceUpdate,
                    "updatedBy" to userId,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, "app_releases/latest")
            Result.failure(e)
        }
    }

    override suspend fun clearAppRelease(userId: String, isMaster: Boolean): Result<Unit> {
        return try {
            requireUserId(userId)
            requireMaster(isMaster)
            appReleasesCollection.document("latest").delete().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, "app_releases/latest")
            Result.failure(e)
        }
    }

    private companion object {
        const val SUBMIT_CONFIRM_TIMEOUT_MS = 15_000L
    }

    private fun DocumentSnapshot.toTicketEstimate(): VocTicket? =
        toObject(VocTicket::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)

    private fun unwrapFirestoreException(err: Throwable?): FirebaseFirestoreException? {
        var curr = err
        while (curr != null) {
            if (curr is FirebaseFirestoreException) return curr
            curr = curr.cause
        }
        return null
    }
}
