package com.example

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import com.example.push.SemexNotifications
import com.example.ui.SemexApp
import com.example.ui.theme.SemexTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        SemexNotifications.createChannels(this)
        enableEdgeToEdge()
        setContent {
            SemexTheme {
                SemexApp()
            }
        }
    }
}
