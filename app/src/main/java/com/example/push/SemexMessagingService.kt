package com.example.push

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class SemexMessagingService : FirebaseMessagingService() {

    /** Solo se llama con la app abierta; en segundo plano Android muestra la notificación por su cuenta. */
    override fun onMessageReceived(message: RemoteMessage) {
        val notification = message.notification ?: return
        SemexNotifications.show(
            context = this,
            title = notification.title.orEmpty(),
            body = notification.body.orEmpty(),
            channelId = notification.channelId ?: SemexNotifications.CHANNEL_POSTS
        )
    }
}
