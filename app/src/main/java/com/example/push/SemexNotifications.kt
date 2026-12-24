package com.example.push

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.example.MainActivity
import com.example.R

/** Categorías de notificación. Los mismos identificadores se usan en functions/index.js. */
object SemexNotifications {
    const val CHANNEL_VOC = "voc"
    const val CHANNEL_NOTICES = "avisos"
    const val CHANNEL_POSTS = "publicaciones"

    fun createChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        manager.createNotificationChannels(
            listOf(
                NotificationChannel(CHANNEL_VOC, "VOC y respuestas", NotificationManager.IMPORTANCE_HIGH),
                NotificationChannel(CHANNEL_NOTICES, "Avisos de Administración", NotificationManager.IMPORTANCE_HIGH),
                NotificationChannel(CHANNEL_POSTS, "Publicaciones de las áreas", NotificationManager.IMPORTANCE_DEFAULT)
            )
        )
    }

    fun canNotify(context: Context): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED

    fun show(context: Context, title: String, body: String, channelId: String) {
        if (!canNotify(context)) return
        val openApp = PendingIntent.getActivity(
            context,
            0,
            Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val notification = NotificationCompat.Builder(context, channelId)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(ContextCompat.getColor(context, R.color.notification_accent))
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setContentIntent(openApp)
            .build()
        try {
            NotificationManagerCompat.from(context).notify((title + body).hashCode(), notification)
        } catch (_: SecurityException) {
            // El permiso se retiró justo ahora: no hay nada que mostrar
        }
    }
}
