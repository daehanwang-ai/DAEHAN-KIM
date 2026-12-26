// Códigos QR y cartel para imprimir.
import { html, spanish, useEffect, useRef } from "./html.js";
import qrcode from "../vendor/qr.js";
import { Icon } from "./ui.js";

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
export function qrPng(text) {
  const { dark, side } = modulesOf(text);
  const scale = Math.ceil(1000 / side);
  const canvas = Object.assign(document.createElement("canvas"), { width: side * scale, height: side * scale });
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#000";
  for (const [x, y] of dark) context.fillRect(x * scale, y * scale, scale, scale);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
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
