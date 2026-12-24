package com.example.auth

import com.google.firebase.Firebase
import com.google.firebase.FirebaseNetworkException
import com.google.firebase.FirebaseTooManyRequestsException
import com.google.firebase.auth.FirebaseAuthException
import com.google.firebase.auth.UserProfileChangeRequest
import com.google.firebase.auth.auth
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.tasks.await

/** Acceso con correo y contraseña para quien no tiene cuenta de Google o Google Play. */
object EmailAuthHelper {
    const val MIN_PASSWORD_LENGTH = 8

    /** Devuelve null si todo salió bien, o el mensaje de error para mostrar. */
    suspend fun signIn(email: String, password: String): String? = messageOnFailure {
        Firebase.auth.signInWithEmailAndPassword(email.trim(), password).await()
    }

    suspend fun register(name: String, email: String, password: String): String? = messageOnFailure {
        val user = Firebase.auth.createUserWithEmailAndPassword(email.trim(), password).await().user
        val profile = UserProfileChangeRequest.Builder().setDisplayName(name.trim().take(80)).build()
        try {
            user?.updateProfile(profile)?.await()
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            // La cuenta ya quedó creada; sin nombre, la app muestra el correo
        }
    }

    suspend fun sendPasswordReset(email: String): String? = messageOnFailure {
        Firebase.auth.setLanguageCode("es")
        Firebase.auth.sendPasswordResetEmail(email.trim()).await()
    }

    suspend fun sendVerification(): String? = messageOnFailure {
        Firebase.auth.setLanguageCode("es")
        Firebase.auth.currentUser?.sendEmailVerification()?.await()
    }

    /** Vuelve a leer la cuenta y renueva el permiso que revisan las reglas de Firestore. */
    suspend fun refreshVerification(): Boolean {
        val user = Firebase.auth.currentUser ?: return false
        messageOnFailure {
            user.reload().await()
            user.getIdToken(true).await()
        }
        return user.isEmailVerified
    }

    private suspend fun messageOnFailure(action: suspend () -> Unit): String? = try {
        action()
        null
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        authErrorMessage(
            when (e) {
                is FirebaseAuthException -> e.errorCode
                is FirebaseNetworkException -> "ERROR_NETWORK_REQUEST_FAILED"
                is FirebaseTooManyRequestsException -> "ERROR_TOO_MANY_REQUESTS"
                else -> null
            }
        )
    }
}
