package com.example.data

import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.snapshots
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map

/** Código de acceso: comprueba que quien inicia sesión trabaja en la empresa. */
interface EmployeeAccessRepository {
    fun observeEnrollment(userId: String): Flow<EnrollmentStatus>
    suspend fun joinWithCode(userId: String, code: String): Result<Unit>
    fun observeAccessCode(userId: String, isMaster: Boolean): Flow<String?>
    suspend fun saveAccessCode(userId: String, isMaster: Boolean, code: String): Result<Unit>
    suspend fun disableAccessCode(userId: String, isMaster: Boolean): Result<Unit>
}

class FirestoreEmployeeAccessRepository(private val db: FirebaseFirestore) : EmployeeAccessRepository {

    private val codeRef get() = db.collection("config").document("enrollment")
    private val publicRef get() = db.collection("config").document("public")
    private fun memberRef(userId: String) = db.collection("members").document(userId)

    override fun observeEnrollment(userId: String): Flow<EnrollmentStatus> {
        if (userId.isBlank()) return flowOf(EnrollmentStatus())
        return combine(publicRef.snapshots(), memberRef(userId).snapshots()) { config, member ->
            EnrollmentStatus(
                required = config.getBoolean("enrollmentRequired") == true,
                requiredSince = config.getTimestamp("enrollmentSince"),
                // Queda en null hasta que el servidor confirma el código
                joinedAt = member.getTimestamp("joinedAt")
            )
        }
    }

    override suspend fun joinWithCode(userId: String, code: String): Result<Unit> =
        guarded(OperationType.WRITE, "members/$userId") {
            try {
                db.writeOnline { tx ->
                    tx.set(
                        memberRef(userId),
                        mapOf("userId" to userId, "code" to code, "joinedAt" to FieldValue.serverTimestamp())
                    )
                }
            } catch (e: FirebaseFirestoreException) {
                if (e.code != FirebaseFirestoreException.Code.PERMISSION_DENIED) throw e
                throw IllegalArgumentException(AccessCode.WRONG_MESSAGE, e)
            }
        }

    override fun observeAccessCode(userId: String, isMaster: Boolean): Flow<String?> {
        if (userId.isBlank() || !isMaster) return flowOf(null)
        return codeRef.snapshots().map { it.getString("code") }
    }

    override suspend fun saveAccessCode(userId: String, isMaster: Boolean, code: String): Result<Unit> =
        guarded(OperationType.WRITE, "config/enrollment") {
            if (!isMaster) throw SecurityException("Solo una cuenta MASTER puede cambiar el código de acceso.")
            db.writeOnline { tx ->
                tx.set(
                    codeRef,
                    mapOf("code" to code, "updatedBy" to userId, "updatedAt" to FieldValue.serverTimestamp())
                )
                tx.set(publicRef, publicConfig(userId, required = true))
            }
        }

    override suspend fun disableAccessCode(userId: String, isMaster: Boolean): Result<Unit> =
        guarded(OperationType.DELETE, "config/enrollment") {
            if (!isMaster) throw SecurityException("Solo una cuenta MASTER puede quitar el código de acceso.")
            db.writeOnline { tx ->
                tx.delete(codeRef)
                tx.set(publicRef, publicConfig(userId, required = false))
            }
        }

    private fun publicConfig(userId: String, required: Boolean) = mapOf(
        "enrollmentRequired" to required,
        "enrollmentSince" to FieldValue.serverTimestamp(),
        "updatedBy" to userId
    )
}
