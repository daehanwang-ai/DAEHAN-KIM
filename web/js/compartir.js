// Compartir SEMEX entre compañeros: el QR para escanearlo de un teléfono a otro, el enlace para mandarlo y la imagen para guardarla.
import { html, useState } from "./html.js";
import { Dialog, Icon, Later } from "./ui.js";

const loadQr = () => import("./qr.js"); // el generador de códigos se descarga al abrir la ventana

/** Renglón que abre el QR: en la entrada, en el inicio y en "Mi cuenta". */
export function ShareRow() {
  const [isOpen, setOpen] = useState(false);
  return html`<button type="button" class="row-link" onClick=${() => setOpen(true)}><${Icon} name="qr" /><span><strong>Compartir SEMEX</strong><small>Enseña el código QR a tus compañeros</small></span><${Icon} name="next" /></button>
    ${isOpen && html`<${Dialog} title="Compartir SEMEX" onClose=${() => setOpen(false)}><${Later} load=${loadQr} name="ShareCard" /><//>`}`;
}
