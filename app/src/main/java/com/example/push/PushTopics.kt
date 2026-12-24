package com.example.push

import com.example.data.AccessProfile

/** Temas de notificación. Los mismos nombres se usan en functions/index.js. */
object PushTopics {
    const val EVERYONE = "todos"

    fun replies(userId: String): String = "respuestas_$userId"
    fun newVoc(channelId: String): String = "voc_$channelId"
    fun notices(channelId: String): String = "avisos_$channelId"

    fun forUser(userId: String, profile: AccessProfile, allChannelIds: Set<String>): Set<String> = buildSet {
        add(EVERYONE)
        add(replies(userId))
        if (profile.isMaster) {
            allChannelIds.forEach { add(newVoc(it)) }
        } else {
            profile.managedChannelIds.forEach {
                add(newVoc(it))
                add(notices(it))
            }
        }
    }
}
