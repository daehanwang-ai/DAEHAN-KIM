package com.example.auth

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.content.pm.PackageManager
import android.os.Build
import android.os.SystemClock
import android.util.Log
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.NoCredentialException
import com.example.R
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential.Companion.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
import com.google.firebase.Firebase
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.auth.auth
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import java.security.MessageDigest

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}

/** Reads the running APK's SHA-1 fingerprint so configuration/SHA-1 errors are immediately diagnosable. */
private fun readAppSigningSha1(context: Context): String? = runCatching {
    val pm = context.packageManager
    val sigBytes = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        val info = pm.getPackageInfo(context.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
        val signingInfo = info.signingInfo ?: return null
        val certs = if (signingInfo.hasMultipleSigners()) signingInfo.apkContentsSigners else signingInfo.signingCertificateHistory
        certs.firstOrNull()?.toByteArray()
    } else {
        @Suppress("DEPRECATION")
        val info = pm.getPackageInfo(context.packageName, PackageManager.GET_SIGNATURES)
        @Suppress("DEPRECATION")
        info.signatures?.firstOrNull()?.toByteArray()
    } ?: return null
    MessageDigest.getInstance("SHA-1")
        .digest(sigBytes)
        .joinToString(":") { "%02X".format(it) }
}.getOrNull()

fun attemptAutoSignIn(
    context: Context,
    credentialManager: CredentialManager,
    onAuthSuccess: () -> Unit,
    onUnauthenticated: () -> Unit,
    scope: CoroutineScope
) {
    if (Firebase.auth.currentUser != null) {
        onAuthSuccess()
        return
    }
    val clientId = try {
        context.getString(R.string.default_web_client_id)
    } catch (_: Exception) {
        onUnauthenticated()
        return
    }
    val googleIdOption = GetGoogleIdOption.Builder()
        .setFilterByAuthorizedAccounts(true)
        .setServerClientId(clientId)
        .setAutoSelectEnabled(true)
        .build()
    val request = GetCredentialRequest.Builder()
        .addCredentialOption(googleIdOption)
        .build()

    scope.launch {
        try {
            val activity = context.findActivity() ?: context
            val cred = credentialManager.getCredential(activity, request).credential
            if (cred is CustomCredential && cred.type == TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
                val token = GoogleIdTokenCredential.createFrom(cred.data).idToken
                Firebase.auth.signInWithCredential(
                    GoogleAuthProvider.getCredential(token, null)
                ).await()
                onAuthSuccess()
            } else {
                onUnauthenticated()
            }
        } catch (_: Exception) {
            onUnauthenticated()
        }
    }
}

fun onGoogleSignInClicked(
    context: Context,
    credentialManager: CredentialManager,
    onAuthSuccess: () -> Unit,
    onAuthError: (String) -> Unit,
    scope: CoroutineScope,
    onAuthCancelled: () -> Unit = {}
) {
    val clientId = try {
        context.getString(R.string.default_web_client_id)
    } catch (_: Exception) {
        onAuthError("No se encontró la configuración de inicio de sesión de Google (default_web_client_id).")
        return
    }
    val signInOption = GetSignInWithGoogleOption.Builder(serverClientId = clientId).build()
    val request = GetCredentialRequest.Builder()
        .addCredentialOption(signInOption)
        .build()

    scope.launch {
        val startedAt = SystemClock.elapsedRealtime()
        try {
            val activity = context.findActivity()
                ?: throw IllegalStateException("Activity context unavailable for Google Sign-In")
            val cred = credentialManager.getCredential(activity, request).credential
            if (cred is CustomCredential && cred.type == TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
                val token = GoogleIdTokenCredential.createFrom(cred.data).idToken
                Firebase.auth.signInWithCredential(
                    GoogleAuthProvider.getCredential(token, null)
                ).await()
                onAuthSuccess()
            } else {
                onAuthError("Tipo de credencial de autenticación no compatible.")
            }
        } catch (e: GetCredentialCancellationException) {
            val elapsedMs = SystemClock.elapsedRealtime() - startedAt
            val rawMsg = e.message.orEmpty()
            Log.w("Auth", "Google Sign-In flow cancelled or dismissed (${elapsedMs}ms): $rawMsg", e)
            val looksLikeConfigAbort = elapsedMs < 700L ||
                rawMsg.contains("16", ignoreCase = true) ||
                rawMsg.contains("28436", ignoreCase = true) ||
                rawMsg.contains("reauth", ignoreCase = true) ||
                rawMsg.contains("blocked", ignoreCase = true) ||
                rawMsg.contains("developer", ignoreCase = true)
            if (looksLikeConfigAbort) {
                val sha1 = readAppSigningSha1(context)
                val shaHint = if (sha1 != null) "\nSHA-1 de esta app: $sha1" else ""
                onAuthError(
                    "Google bloqueó o canceló automáticamente el acceso. Verifica que tu teléfono tenga cuenta de Google, Google Play Services actualizado y que el SHA-1 esté registrado en Firebase.$shaHint"
                )
            } else {
                onAuthCancelled()
            }
        } catch (e: NoCredentialException) {
            Log.e("Auth", "No Google credentials available: ${e.message}", e)
            onAuthError(
                "No se encontró una cuenta de Google disponible en este teléfono. Agrega tu cuenta en Ajustes del teléfono e inténtalo de nuevo."
            )
        } catch (e: Exception) {
            Log.e("Auth", "Google Sign-In failed", e)
            val sha1 = readAppSigningSha1(context)
            val detail = e.localizedMessage ?: "Error al iniciar sesión con Google."
            val shaHint = if (sha1 != null) "\nSHA-1: $sha1" else ""
            onAuthError("$detail$shaHint")
        }
    }
}

fun signOut(
    credentialManager: CredentialManager,
    scope: CoroutineScope,
    onSignOutComplete: () -> Unit = {}
) {
    scope.launch {
        withContext(NonCancellable) {
            try {
                credentialManager.clearCredentialState(ClearCredentialStateRequest())
            } catch (e: Exception) {
                Log.w("Auth", "Failed to clear credential state: ${e.message}")
            } finally {
                Firebase.auth.signOut()
                onSignOutComplete()
            }
        }
    }
}
