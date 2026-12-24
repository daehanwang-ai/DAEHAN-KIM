// Arranque: si algo impide cargar la app (sin internet, navegador viejo), se explica en vez de dejar la página en blanco.
import { html, render } from "../vendor/preact-htm.js";

const root = document.getElementById("app");

// El inicio de sesión de Google solo está autorizado en la dirección firebaseapp.com
if (location.hostname.endsWith(".web.app")) {
  location.replace(location.href.replace(".web.app", ".firebaseapp.com"));
} else {
  try {
    const { App } = await import("./app.js");
    root.replaceChildren();
    render(html`<${App} />`, root);
  } catch (error) {
    console.error(error);
    document.getElementById("boot-message").textContent =
      "No se pudo abrir SEMEX. Revisa tu conexión a internet y vuelve a cargar la página.";
  }
}
