package com.example

import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import com.example.ui.theme.SemexTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.util.concurrent.TimeUnit

/** TEMPORAL: compara qué diálogos quedan en reposo en Robolectric. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w411dp-h891dp-xhdpi")
class SondaDialogosTest {
    @get:Rule
    val rule = createAndroidComposeRule<ComponentActivity>()

    // Espresso solo está en la ruta de ejecución de las pruebas
    private fun idleTimeout(seconds: Long) {
        Class.forName("androidx.test.espresso.IdlingPolicies")
            .getMethod("setMasterPolicyTimeout", Long::class.javaPrimitiveType, TimeUnit::class.java)
            .invoke(null, seconds, TimeUnit.SECONDS)
    }

    private fun probe(name: String, content: @Composable () -> Unit) {
        idleTimeout(6)
        val result = try {
            rule.setContent { SemexTheme(darkTheme = false) { content() } }
            rule.waitForIdle()
            "en reposo"
        } catch (e: Throwable) {
            "NO queda en reposo (${e.javaClass.simpleName})"
        } finally {
            idleTimeout(60)
        }
        println("SONDA $name: $result")
    }

    @Composable
    private fun Alert(content: @Composable () -> Unit) =
        AlertDialog(onDismissRequest = {}, text = content, confirmButton = { Button(onClick = {}) { Text("Ok") } })

    @Test fun a_solo_texto() = probe("alert+texto") { Alert { Text("Hola") } }
    @Test fun b_campo() = probe("alert+campo") { Alert { OutlinedTextField(value = "", onValueChange = {}) } }
    @Test fun c_scroll_texto() = probe("alert+scroll+texto") {
        Alert { Column(Modifier.heightIn(max = 460.dp).verticalScroll(rememberScrollState())) { Text("Hola") } }
    }
    @Test fun d_dialogo_simple_campo() = probe("dialog+campo") { Dialog(onDismissRequest = {}) { OutlinedTextField(value = "", onValueChange = {}) } }
    @Test fun e_alert_basico() = probe("alert+basicfield") { Alert { BasicTextField(value = "a", onValueChange = {}) } }
    @Test fun f_campo_ancho() = probe("alert+campo ancho completo") {
        Alert { OutlinedTextField(value = "", onValueChange = {}, modifier = Modifier.fillMaxWidth()) }
    }
    @Test fun g_campo_sin_etiqueta_en_pantalla() = probe("pantalla+campo") { OutlinedTextField(value = "", onValueChange = {}) }
}
