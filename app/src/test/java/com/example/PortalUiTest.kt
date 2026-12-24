package com.example

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.util.Base64
import androidx.activity.ComponentActivity
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.text.AnnotatedString
import com.example.auth.AuthScreen
import com.example.data.AccessPolicy
import com.example.data.AccessRole
import com.example.data.AccessProfile
import com.example.data.CompressedPhoto
import com.example.data.DefaultChannels
import com.example.data.ServiceChannel
import com.example.ui.SemexSession
import com.example.ui.VocViewModel
import com.example.ui.theme.SemexTheme
import com.google.firebase.FirebaseApp
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowDialog
import java.io.ByteArrayOutputStream
import java.io.File

/** Recorridos completos sobre las pantallas reales, con el repositorio en memoria. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "es-rMX-w393dp-h851dp-420dpi")
class PortalUiTest {

    @get:Rule
    val rule = createAndroidComposeRule<ComponentActivity>()

    private val repo = FakeSemexRepository()
    private val cafAdminEmail = "comedor-admin@correo.com"
    private lateinit var channels: Map<String, ServiceChannel>

    @Before
    fun seed() = runBlocking {
        repo.ensureDefaultChannelsOnce("owner", isMaster = true)
        repo.saveAreaAdmin("owner", true, cafAdminEmail, "Jefe Comedor", listOf(DefaultChannels.CODE_CAFETERIA), true, false)
        channels = DefaultChannels.createDefaults("owner").associateBy { it.id }
    }

    private fun openAs(uid: String, name: String, email: String, topics: (Set<String>) -> Unit = {}): VocViewModel {
        val vm = VocViewModel(repo, uid, name, email)
        rule.setContent { SemexTheme(darkTheme = false) { SemexSession(vm, onPushTopics = topics, onSignOut = {}) } }
        rule.waitForIdle()
        return vm
    }

    private fun tag(name: String) = rule.onNodeWithTag(name)

    private fun scrollTo(name: String): SemanticsNodeInteraction {
        rule.onNode(hasScrollToNodeAction()).performScrollToNode(hasTestTag(name))
        return tag(name)
    }

    /**
     * En Robolectric un diálogo con campos de texto nunca queda en reposo (tampoco los que la app ya tenía),
     * por eso dentro de él el reloj avanza a mano.
     */
    private fun insideDialog(steps: () -> Unit) {
        rule.mainClock.autoAdvance = false
        settle()
        steps()
        rule.mainClock.autoAdvance = true
        rule.waitForIdle()
    }

    private fun settle() = rule.mainClock.advanceTimeBy(500)

    private fun SemanticsNodeInteraction.writeInDialog(value: String) {
        performSemanticsAction(SemanticsActions.SetText) { it(AnnotatedString(value)) }
        settle()
    }

    private fun SemanticsNodeInteraction.clickInDialog() {
        performClick()
        settle()
    }

    /** Guarda lo que se ve (o el diálogo abierto encima) en build/pantallas. */
    private fun capture(name: String) {
        rule.waitForIdle()
        val dialog = ShadowDialog.getLatestDialog()?.takeIf { it.isShowing }
        val view = (dialog?.window ?: rule.activity.window).decorView
        val bitmap = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
        rule.runOnUiThread { view.draw(Canvas(bitmap)) }
        File("build/pantallas").apply { mkdirs() }.resolve("$name.png").outputStream().use {
            bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)
        }
    }

    /** Menú de ejemplo en JPG, como lo prepararía el comedor. */
    private fun sampleMenuJpeg(): CompressedPhoto {
        val bitmap = Bitmap.createBitmap(900, 1100, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.drawColor(Color.rgb(255, 248, 235))
        val title = Paint().apply { color = Color.rgb(160, 60, 10); textSize = 64f; isFakeBoldText = true; isAntiAlias = true }
        val line = Paint().apply { color = Color.rgb(60, 40, 30); textSize = 40f; isAntiAlias = true }
        canvas.drawText("Menú semanal", 60f, 110f, title)
        listOf("Lunes: Enchiladas verdes", "Martes: Pollo en mole", "Miércoles: Albóndigas", "Jueves: Pescado empapelado", "Viernes: Pozole rojo")
            .forEachIndexed { i, text -> canvas.drawText(text, 60f, 240f + i * 150f, line) }
        val out = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.JPEG, 80, out)
        return CompressedPhoto(Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP), 900, 1100)
    }

    private fun publish(areaId: String, title: String, link: String = "", image: CompressedPhoto? = null) = runBlocking {
        val owner = AccessProfile(AccessPolicy.OWNER_EMAIL, AccessRole.MASTER, isOwner = true)
        repo.publishPost("owner", "Administración", owner, channels.getValue(areaId), title, "", link, image).getOrThrow()
    }

    @Test
    fun empleado_envia_su_voc_y_despues_ve_el_limite_diario() {
        openAs("ana", "Ana López", "ana@correo.com")
        scrollTo("home_area_card_commuter_bus").performClick()
        rule.onNodeWithText("Esta área todavía no tiene publicaciones.").assertIsDisplayed()
        tag("area_new_voc_button").performClick()

        tag("subcategory_chip_Rutas/Horarios").performClick()
        tag("voc_title_input").performScrollTo().performTextInput("La ruta 4 llegó tarde")
        tag("voc_content_input").performScrollTo().performTextInput("Hoy pasó 25 minutos después de la hora.")
        capture("01_formulario_voc")
        tag("submit_voc_button").performScrollTo().performClick()
        rule.waitForIdle()
        rule.onNodeWithText("¡VOC enviado!").assertIsDisplayed()

        tag("voc_sent_go_home_button").performClick()
        scrollTo("home_area_card_dormitory").performClick()
        tag("area_new_voc_button").performClick()
        tag("daily_limit_panel").assertIsDisplayed()
        capture("02_limite_diario")
    }

    @Test
    fun empleado_consulta_menu_en_imagen_y_rutas_en_pdf() {
        publish(DefaultChannels.CODE_COMMUTER_BUS, "Rutas y horarios enero", link = "https://drive.google.com/file/d/rutas/view")
        publish(DefaultChannels.CODE_CAFETERIA, "Menú de la semana", image = sampleMenuJpeg())
        openAs("ana", "Ana López", "ana@correo.com")
        capture("03_inicio_empleado")

        scrollTo("home_area_card_commuter_bus").performClick()
        tag("open_document_button").performClick()
        val opened = shadowOf(rule.activity).nextStartedActivity ?: shadowOf(rule.activity.application).nextStartedActivity
        assertEquals("https://drive.google.com/file/d/rutas/view", opened.dataString)
        capture("04_transporte_pdf")
        tag("area_back").performClick()

        tag("home_weekly_menu_button").performScrollTo().performClick()
        rule.onNodeWithText("Toca la imagen para ampliarla.").performScrollTo()
        assertEquals("un empleado no puede publicar", 0, rule.onAllNodesWithText("Publicar").fetchSemanticsNodes().size)
        capture("05_comedor_menu_jpg")
        rule.onNode(hasText("Toca la imagen para ampliarla.")).assertIsDisplayed()
    }

    @Test
    fun responsable_publica_un_pdf_en_su_area() {
        val topics = mutableListOf<Set<String>>()
        openAs("jefe", "Jefe Comedor", cafAdminEmail) { topics += it }
        assertTrue("$topics", topics.last().containsAll(setOf("voc_cafeteria", "avisos_cafeteria")))

        scrollTo("home_area_card_cafeteria").performClick()
        scrollTo("publish_post_button").performClick()
        insideDialog {
            tag("post_title_input").writeInDialog("Menú especial de fin de año")
            tag("confirm_publish_post_button").clickInDialog()
            tag("dialog_error").assertIsDisplayed()
            tag("link_url_input").writeInDialog("https://drive.google.com/file/d/menu/view")
            capture("06_publicar")
            tag("confirm_publish_post_button").clickInDialog()
        }
        rule.onNodeWithText("Menú especial de fin de año").assertIsDisplayed()
        rule.onNodeWithText("Publicado para todos los colaboradores.").assertIsDisplayed()
    }

    @Test
    fun administracion_envia_un_aviso_desde_su_dashboard() {
        openAs("owner", "Daehan Kim", AccessPolicy.OWNER_EMAIL)
        tag("nav_tab_dashboard").performClick()
        tag("new_notice_button").performClick()
        insideDialog {
            tag("notice_area_cafeteria").clickInDialog()
            tag("notice_title_input").writeInDialog("Auditoría de higiene el lunes")
            tag("notice_body_input").writeInDialog("Tener lista la bitácora de temperaturas.")
            capture("07_nuevo_aviso")
            tag("confirm_send_notice_button").clickInDialog()
        }
        rule.onNodeWithText("Auditoría de higiene el lunes").assertIsDisplayed()
    }

    @Test
    fun responsable_ve_el_aviso_nuevo_en_su_dashboard() {
        runBlocking {
            repo.publishNotice("owner", "Daehan Kim", true, listOf(channels.getValue(DefaultChannels.CODE_CAFETERIA)),
                "Auditoría de higiene el lunes", "Tener lista la bitácora de temperaturas.", "https://drive.google.com/a")
        }
        openAs("jefe", "Jefe Comedor", cafAdminEmail)
        tag("nav_tab_dashboard").performClick()
        rule.waitForIdle()
        rule.onNodeWithText("Avisos de Administración").assertIsDisplayed()
        rule.onNodeWithText("Nuevo").assertIsDisplayed()
        capture("08_dashboard_responsable")
    }

    @Test
    fun codigo_de_acceso_se_activa_en_ajustes() {
        openAs("owner", "Daehan Kim", AccessPolicy.OWNER_EMAIL)
        tag("nav_tab_ajustes").performClick()
        scrollTo("save_access_code_button").assertIsNotEnabled()
        tag("new_access_code_input").performTextInput("semex-2027")
        scrollTo("save_access_code_button").performClick()
        rule.waitForIdle()
        rule.onNodeWithText("Código actual: SEMEX-2027").assertExists()
        capture("09_ajustes_codigo")
    }

    @Test
    fun empleado_nuevo_escribe_el_codigo_y_entra() {
        runBlocking { repo.saveAccessCode("owner", true, "SEMEX-2027") }
        openAs("luis", "Luis Pérez", "luis@correo.com")
        tag("access_code_input").performTextInput("otro-codigo")
        tag("access_code_submit_button").performClick()
        rule.waitForIdle()
        rule.onNodeWithText("Código incorrecto. Revisa el que publicó Servicios Generales.").assertIsDisplayed()
        capture("10_codigo_incorrecto")
    }

    @Test
    fun acceso_con_correo_valida_antes_de_enviar() {
        FirebaseApp.initializeApp(rule.activity)
        rule.setContent { SemexTheme(darkTheme = false) { AuthScreen(onHoldSession = {}, onAuthSuccess = {}) } }
        rule.waitForIdle()
        capture("11_acceso")
        tag("show_email_form_button").performScrollTo().performClick()
        tag("email_toggle_mode_button").performScrollTo().performClick()
        tag("email_name_input").performScrollTo().performTextInput("María García")
        tag("email_input").performScrollTo().performTextInput("maria@correo.com")
        tag("password_input").performScrollTo().performTextInput("corta")
        tag("email_submit_button").performScrollTo().performClick()
        rule.onNodeWithText("La contraseña debe tener al menos 8 caracteres.").assertExists()
        capture("12_crear_cuenta")
    }
}
