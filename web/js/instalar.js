// Icono de SEMEX en la pantalla del teléfono. Ninguna página se puede instalar sola: en Android basta un toque y en iPhone solo se puede explicar cómo.
import { html, useEffect, useState } from "./html.js";
import { gotIcon, offerInstall, useStore } from "./store.js";
import { Dialog, Icon, Loading } from "./ui.js";

const PREPARING = 35_000; // Chrome permite instalar cuando la persona ya tocó la página y la vio unos 30 segundos
const isApple = () => "standalone" in navigator; // solo existe en iPhone y iPad

async function install(invitation) {
  invitation.prompt();
  const { outcome } = await invitation.userChoice;
  if (outcome === "accepted") gotIcon(); else offerInstall(null); // cada invitación sirve una vez; el navegador manda otra
}
/** Con permiso del navegador se instala al tocar el botón; sin él se abre la explicación. */
function useInstall() {
  const { hasIcon, invitation } = useStore();
  const [isOpen, setOpen] = useState(false);
  return { hasIcon, start: () => (invitation ? install(invitation) : setOpen(true)), steps: isOpen && html`<${Steps} onClose=${() => setOpen(false)} />` };
}

/** En el encabezado, hasta que el teléfono tenga el icono. */
export function InstallButton() {
  const { hasIcon, start, steps } = useInstall();
  return !hasIcon && html`<div class="install"><button type="button" class="top-link" aria-label="Instalar SEMEX en tu pantalla" onClick=${start}><${Icon} name="install" /><span>Instalar</span></button>${steps}</div>`;
}
/** Junto a la entrada: es lo primero que ve quien escaneó el QR. */
export function InstallStrip() {
  const { hasIcon, start, steps } = useInstall();
  return !hasIcon && html`<section class="block install"><div class="row-link"><${Icon} name="install" /><span><strong>Instala SEMEX en tu pantalla</strong><small>Queda un icono y se abre como una aplicación</small></span><button type="button" class="button small outline" aria-label="Instalar SEMEX en tu pantalla" onClick=${start}>Instalar</button></div>${steps}</section>`;
}

function Steps({ onClose }) {
  const { invitation } = useStore();
  const [isPreparing, setPreparing] = useState("onbeforeinstallprompt" in globalThis);
  useEffect(() => { const timer = setTimeout(() => setPreparing(false), PREPARING); return () => clearTimeout(timer); }, []);
  return html`<${Dialog} title="Instalar SEMEX en tu pantalla" onClose=${onClose}>
    ${invitation ? html`<button type="button" class="button" onClick=${() => install(invitation)}><${Icon} name="install" />Instalar ahora</button>` : html`
      ${isPreparing && html`<${Loading}>Tu teléfono está preparando la instalación. En unos segundos aparecerá aquí el botón.<//><h3>También lo puedes hacer tú</h3>`}
      ${isApple() ? html`<ol class="steps"><li><${Icon} name="shareApple" /> <span>Toca Compartir, en la barra de abajo. Si no lo ves, toca primero el botón de los tres puntos.</span></li><li>Elige "Agregar a inicio".</li><li>Toca "Agregar".</li><li>Abre SEMEX desde el icono nuevo. La primera vez te pide tu número y tu contraseña.</li></ol><p class="hint">Si no ves esa opción, abre esta página en Safari.</p>`
        : html`<ol class="steps"><li>Toca el menú del navegador: los tres puntos o las tres rayas.</li><li>Elige "Agregar a la pantalla principal" o "Instalar app".</li><li>Toca "Instalar" o "Agregar".</li></ol><p class="hint">En Samsung Internet: "Agregar página a" y después "Pantalla de inicio". Si no ves esa opción, abre esta página en Chrome.</p>`}`}
    <button type="button" class="button quiet" onClick=${gotIcon}>Ya tengo el icono</button><//>`;
}
