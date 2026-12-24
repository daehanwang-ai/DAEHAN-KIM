package com.example.push

import android.content.Context
import android.util.Log
import com.google.android.gms.tasks.Task
import com.google.firebase.messaging.FirebaseMessaging

/**
 * Mantiene este teléfono suscrito a los temas de la cuenta que tiene la sesión abierta.
 * La lista se guarda junto con el token: si el token cambia (reinstalación, teléfono nuevo) se vuelve a suscribir.
 */
class PushSubscriptions(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("semex_push", Context.MODE_PRIVATE)

    fun sync(desired: Set<String>) {
        val messaging = runCatching { FirebaseMessaging.getInstance() }.getOrNull() ?: return
        messaging.token.addOnSuccessListener { token ->
            if (prefs.getString(KEY_TOKEN, null) != token) {
                prefs.edit().clear().putString(KEY_TOKEN, token).apply()
            }
            val current = subscribed()
            (current - desired).forEach { topic -> track(messaging.unsubscribeFromTopic(topic), topic, isSubscribed = false) }
            (desired - current).forEach { topic -> track(messaging.subscribeToTopic(topic), topic, isSubscribed = true) }
        }.addOnFailureListener { Log.w(TAG, "Sin token de notificaciones: ${it.message}") }
    }

    /** Al cerrar sesión: el siguiente usuario del teléfono no debe recibir los avisos del anterior. */
    fun clear() = sync(emptySet())

    private fun track(task: Task<Void>, topic: String, isSubscribed: Boolean) {
        task.addOnSuccessListener {
            val updated = if (isSubscribed) subscribed() + topic else subscribed() - topic
            prefs.edit().putStringSet(KEY_TOPICS, updated).apply()
        }.addOnFailureListener { Log.w(TAG, "No se actualizó el tema $topic: ${it.message}") }
    }

    private fun subscribed(): Set<String> = prefs.getStringSet(KEY_TOPICS, null)?.toSet().orEmpty()

    private companion object {
        const val TAG = "PushSubscriptions"
        const val KEY_TOKEN = "token"
        const val KEY_TOPICS = "topics"
    }
}
