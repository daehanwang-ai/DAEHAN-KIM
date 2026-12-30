// Códigos QR: el que se comparte entre compañeros, el que descarga el panel y el cartel para imprimir.
import { html, spanish, useEffect, useRef } from "./html.js";
import { api } from "./api.js";
import qrcode from "../vendor/qr.js";
import { translate } from "./idioma.js";
import { useStore } from "./store.js";
import { Icon, saveFile, share } from "./ui.js";

const MARGIN = 4; // zona blanca que pide la norma para que cualquier cámara lo lea
function modulesOf(text) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  const dark = [];
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) if (qr.isDark(row, column)) dark.push([column + MARGIN, row + MARGIN]);
  return { dark, side: size + MARGIN * 2 };
}

export function QrPicture({ text }) {
  const { dark, side } = modulesOf(text);
  return html`<svg class="qr" viewBox=${`0 0 ${side} ${side}`} role="img" aria-label="Código QR" shape-rendering="crispEdges"><rect width=${side} height=${side} fill="#fff" /><path d=${dark.map(([x, y]) => `M${x} ${y}h1v1h-1z`).join("")} fill="#000" /></svg>`;
}
/** [above] y [below]: renglones [texto, tamaño, grosor] arriba y abajo del código. */
export function qrPng(text, above = [], below = []) {
  const { dark, side } = modulesOf(text);
  const scale = Math.ceil(1000 / side);
  const width = side * scale;
  const heightOf = (lines) => lines.reduce((sum, [, size]) => sum + size * 1.5, lines.length ? 40 : 0);
  const canvas = Object.assign(document.createElement("canvas"), { width, height: heightOf(above) + width + heightOf(below) });
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, canvas.height);
  context.fillStyle = "#000";
  context.textAlign = "center";
  context.textBaseline = "middle";
  const write = (lines, start) => lines.reduce((top, [line, size, weight]) => {
    context.font = `${weight} ${size}px system-ui, sans-serif`;
    context.fillText(line, width / 2, top + size * 0.75, width - 80);
    return top + size * 1.5;
  }, start);
  write(above, 40);
  for (const [x, y] of dark) context.fillRect(x * scale, heightOf(above) + y * scale, scale, scale);
  write(below, heightOf(above) + width);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

/** Lo que un empleado enseña a sus compañeros. La imagen lleva los dos idiomas porque pasa de mano en mano. */
export function ShareCard() {
  const { join } = useStore();
  const url = `${location.origin}${location.pathname}`;
  const save = async () => saveFile(await qrPng(url, [["SEMEX", 110, 700], ["Escanéalo con la cámara de tu teléfono", 44, 400], ["휴대폰 카메라로 스캔하십시오", 44, 400]], [[url.replace(/^https?:\/\/|\/$/g, ""), 36, 400]]), "semex-qr.png");
  return html`<div class="share-code"><${QrPicture} text=${url} /><p class="link-text">${url}</p></div>
    <div class="buttons wide"><button type="button" class="button" onClick=${() => share(translate("SEMEX, servicios de la planta"))}><${Icon} name="share" />Enviar enlace</button><button type="button" class="button outline" onClick=${save}><${Icon} name="download" />Guardar imagen</button></div>
    <ol class="steps"><li>Tu compañero apunta la cámara de su teléfono a este código y toca la dirección que aparece.</li><li>Toca "Instalar" para que le quede el icono en su pantalla.</li><li><span>Entra con su propio número de empleado y su contraseña.</span>${api.me() && join === "closed" && html` <span>La primera es su mismo número.</span>`}</li></ol>
    <p class="hint">El código solo lleva a la página: no comparte tu cuenta ni tus datos.</p>`;
}

/** Hoja completa lista para imprimir. */
export function Poster({ url, area, place, onClose }) {
  const printer = useRef(null);
  useEffect(() => { scrollTo(0, 0); printer.current.focus(); }, []);
  return html`<main><div class="poster-tools"><button type="button" class="button outline" onClick=${onClose}>Volver</button><button type="button" class="button" ref=${printer} onClick=${() => print()}><${Icon} name="print" />Imprimir</button></div>
    ${spanish`<article class="poster" lang="es">
      <header><div><p>${area?.name ?? "Servicios de la planta"}</p>${place && spanish`<small>${place}</small>`}</div></header>
      <h1>${area ? "Escanea y opina" : "Escanea y entra"}</h1><${QrPicture} text=${url} />
      <p class="poster-steps">${area ? "Abre la cámara de tu teléfono, apunta al código y toca las estrellas. No necesitas instalar nada." : "Calendario, tiempo extra, camión, menú y reportes. Abre la cámara de tu teléfono y apunta al código. No necesitas instalar nada."}</p>
      <footer><img src="img/logo.webp" alt="SEMEX" width="87" height="64" /><p>Entra con tu número de empleado</p></footer>
    </article>`}</main>`;
}
