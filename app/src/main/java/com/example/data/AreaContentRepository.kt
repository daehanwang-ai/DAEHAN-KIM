package com.example.data

import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Query
import com.google.firebase.firestore.Source
import com.google.firebase.firestore.Transaction
import com.google.firebase.firestore.snapshots
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.tasks.await

/** Avisos a responsables de área y publicaciones (JPG, PDF, texto) para los empleados. */
interface AreaContentRepository {
    fun observeNotices(userId: String, profile: AccessProfile): Flow<List<AreaNotice>>
    suspend fun publishNotice(
        userId: String,
        authorName: String,
        isMaster: Boolean,
        channels: List<ServiceChannel>,
        title: String,
        body: String,
        linkUrl: String
    ): Result<Unit>
    suspend fun deleteNotices(userId: String, isMaster: Boolean, noticeIds: List<String>): Result<Unit>

    fun observePosts(userId: String): Flow<List<AreaPost>>
    suspend fun publishPost(
        userId: String,
        authorName: String,
        profile: AccessProfile,
        channel: ServiceChannel,
        title: String,
        body: String,
        linkUrl: String,
        image: CompressedPhoto?
    ): Result<Unit>
    suspend fun deletePost(userId: String, profile: AccessProfile, post: AreaPost): Result<Unit>
    suspend fun loadPostImage(userId: String, postId: String): Result<VocPhotoAttachment?>
}

class FirestoreAreaContentRepository(private val db: FirebaseFirestore) : AreaContentRepository {

    private val noticesCollection get() = db.collection("notices")
    private val postsCollection get() = db.collection("area_posts")
    private fun imageDoc(postId: String) =
        postsCollection.document(postId).collection("attachments").document("image")

    override fun observeNotices(userId: String, profile: AccessProfile): Flow<List<AreaNotice>> {
        if (userId.isBlank() || !profile.isAdmin) return flowOf(emptyList())
        if (profile.isMaster) return noticesCollection.snapshots().map { it.documents.toNotices() }
        // Una consulta por área: así las reglas pueden comprobar que cada área es suya
        val perArea = profile.managedChannelIds.map { channelId ->
            noticesCollection.whereEqualTo("channelId", channelId).snapshots().map { it.documents.toNotices() }
        }
        return combine(perArea) { lists -> lists.flatMap { it } }
    }

    override suspend fun publishNotice(
        userId: String,
        authorName: String,
        isMaster: Boolean,
        channels: List<ServiceChannel>,
        title: String,
        body: String,
        linkUrl: String
    ): Result<Unit> = guarded(OperationType.CREATE, "notices") {
        if (!isMaster) throw SecurityException("Solo una cuenta MASTER puede publicar avisos.")
        val groupId = noticesCollection.document().id
        // Un documento por área y por operación: las reglas limitan las consultas de permisos por lote
        channels.forEach { channel ->
            db.writeOnline { tx ->
                tx.set(
                    noticesCollection.document(),
                    mapOf(
                        "groupId" to groupId,
                        "channelId" to channel.id,
                        "channelName" to channel.name.trim().take(40),
                        "title" to title.trim(),
                        "body" to body.trim(),
                        "linkUrl" to linkUrl.trim(),
                        "createdBy" to userId,
                        "authorName" to authorName.trim().ifBlank { "Administración" }.take(80),
                        "createdAt" to FieldValue.serverTimestamp()
                    )
                )
            }
        }
    }

    override suspend fun deleteNotices(
        userId: String,
        isMaster: Boolean,
        noticeIds: List<String>
    ): Result<Unit> = guarded(OperationType.DELETE, "notices") {
        if (!isMaster) throw SecurityException("Solo una cuenta MASTER puede eliminar avisos.")
        noticeIds.forEach { id -> db.writeOnline { tx -> tx.delete(noticesCollection.document(id)) } }
    }

    override fun observePosts(userId: String): Flow<List<AreaPost>> {
        if (userId.isBlank()) return flowOf(emptyList())
        return postsCollection
            .orderBy("createdAt", Query.Direction.DESCENDING)
            .limit(MAX_VISIBLE_POSTS)
            .snapshots()
            .map { snap ->
                snap.documents.mapNotNull {
                    it.toObject(AreaPost::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                }
            }
    }

    override suspend fun publishPost(
        userId: String,
        authorName: String,
        profile: AccessProfile,
        channel: ServiceChannel,
        title: String,
        body: String,
        linkUrl: String,
        image: CompressedPhoto?
    ): Result<Unit> = guarded(OperationType.CREATE, "area_posts") {
        if (!profile.administers(channel.id)) {
            throw SecurityException("Solo el administrador de esta área puede publicar aquí.")
        }
        val postRef = postsCollection.document()
        db.writeOnline { tx ->
            tx.set(
                postRef,
                mapOf(
                    "channelId" to channel.id,
                    "channelName" to channel.name.trim().take(40),
                    "title" to title.trim(),
                    "body" to body.trim(),
                    "linkUrl" to linkUrl.trim(),
                    "hasImage" to (image != null),
                    "createdBy" to userId,
                    "authorName" to authorName.trim().ifBlank { channel.name }.take(80),
                    "createdAt" to FieldValue.serverTimestamp()
                )
            )
            if (image != null) {
                tx.set(
                    imageDoc(postRef.id),
                    mapOf(
                        "mime" to image.mime,
                        "data" to image.base64,
                        "width" to image.width,
                        "height" to image.height,
                        "createdBy" to userId,
                        "createdAt" to FieldValue.serverTimestamp()
                    )
                )
            }
        }
        try {
            removeOldPosts(channel.id)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            // La publicación ya quedó hecha; la limpieza se repite en la siguiente
            handleFirestoreError(e, OperationType.DELETE, "area_posts")
        }
    }

    /** Conserva las publicaciones más recientes del área y retira las anteriores. */
    private suspend fun removeOldPosts(channelId: String) {
        postsCollection.whereEqualTo("channelId", channelId).get().await().documents
            .sortedByDescending { it.getTimestamp("createdAt")?.seconds ?: Long.MAX_VALUE }
            .drop(POSTS_KEPT_PER_AREA)
            .forEach { doc ->
                db.writeOnline { tx ->
                    if (doc.getBoolean("hasImage") == true) tx.delete(imageDoc(doc.id))
                    tx.delete(doc.reference)
                }
            }
    }

    override suspend fun deletePost(
        userId: String,
        profile: AccessProfile,
        post: AreaPost
    ): Result<Unit> = guarded(OperationType.DELETE, "area_posts/${post.id}") {
        if (!profile.administers(post.channelId)) {
            throw SecurityException("Solo el administrador de esta área puede eliminar la publicación.")
        }
        db.writeOnline { tx ->
            if (post.hasImage) tx.delete(imageDoc(post.id))
            tx.delete(postsCollection.document(post.id))
        }
    }

    override suspend fun loadPostImage(userId: String, postId: String): Result<VocPhotoAttachment?> =
        guarded(OperationType.GET, "area_posts/$postId/attachments/image") {
            // La imagen nunca cambia: si ya está en el teléfono no se vuelve a descargar
            val cached = try {
                imageDoc(postId).get(Source.CACHE).await()
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                null
            }
            val snap = cached?.takeIf { it.exists() } ?: imageDoc(postId).get().await()
            if (snap.exists()) snap.toObject(VocPhotoAttachment::class.java) else null
        }

    private fun List<DocumentSnapshot>.toNotices(): List<AreaNotice> = mapNotNull {
        it.toObject(AreaNotice::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
    }

    companion object {
        const val POSTS_KEPT_PER_AREA = 10
        private const val MAX_VISIBLE_POSTS = 100L
    }
}

/** Escritura que exige conexión: a diferencia de un lote, no queda en cola si no hay internet. */
internal suspend fun FirebaseFirestore.writeOnline(block: (Transaction) -> Unit) {
    runTransaction { tx ->
        block(tx)
        null
    }.await()
}

/** Ejecuta una operación de Firestore y registra el error con el mismo formato que el resto de la app. */
internal suspend fun <T> guarded(
    operation: OperationType,
    path: String,
    block: suspend () -> T
): Result<T> = try {
    Result.success(block())
} catch (e: CancellationException) {
    throw e
} catch (e: Exception) {
    handleFirestoreError(e, operation, path)
    Result.failure(e)
}
