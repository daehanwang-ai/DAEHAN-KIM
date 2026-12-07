package com.example.data

import android.content.Context
import android.content.SharedPreferences

interface ReplySeenStore {
    fun loadSeenCounts(): Map<String, Long>
    fun markSeen(ticketId: String, commentCount: Long)
}

class SharedPrefsReplySeenStore(
    context: Context,
    userId: String
) : ReplySeenStore {
    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences("semex_seen_replies_$userId", Context.MODE_PRIVATE)

    override fun loadSeenCounts(): Map<String, Long> {
        return prefs.all.mapNotNull { (key, value) ->
            val count = (value as? Number)?.toLong()
            if (count != null) key to count else null
        }.toMap()
    }

    override fun markSeen(ticketId: String, commentCount: Long) {
        if (ticketId.isBlank()) return
        val existing = prefs.getLong(ticketId, 0L)
        if (commentCount > existing) {
            prefs.edit().putLong(ticketId, commentCount).apply()
        }
    }
}

class InMemoryReplySeenStore : ReplySeenStore {
    private val map = mutableMapOf<String, Long>()
    override fun loadSeenCounts(): Map<String, Long> = map.toMap()
    override fun markSeen(ticketId: String, commentCount: Long) {
        if (ticketId.isBlank()) return
        val existing = map[ticketId] ?: 0L
        if (commentCount > existing) {
            map[ticketId] = commentCount
        }
    }
}
