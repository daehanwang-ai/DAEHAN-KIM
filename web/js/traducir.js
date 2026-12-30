// Traducción de lo que escribió una persona. Chrome y Edge en computadora la hacen en el propio equipo; los demás abren Google Traductor.
import { html, useState } from "./html.js";
import { language } from "./idioma.js";
import { Icon, useAction } from "./ui.js";

const writtenIn = (text) => (/[가-힣]/.test(text) ? "ko" : "es");
const googleUrl = (text, to) => `https://translate.google.com/?${new URLSearchParams({ sl: writtenIn(text), tl: to, op: "translate", text })}`;

/** La traducción, o null si este navegador no puede hacerla sin mandar el texto a otro lado. */
async function translateHere(text, to) {
  const pair = { sourceLanguage: writtenIn(text), targetLanguage: to };
  if (!globalThis.Translator || await Translator.availability(pair) === "unavailable") return null;
  return (await Translator.create(pair)).translate(text);
}

/** Botón que traduce [text] al idioma [to]; al terminar llama a [onDone]. */
function Button({ text, to, label, onDone }) {
  const [isLocal, setLocal] = useState(Boolean(globalThis.Translator));
  const { busy, run } = useAction();
  if (!isLocal) return html`<a class="link" href=${googleUrl(text, to)} target="_blank" rel="noopener noreferrer"><${Icon} name="translate" />${label} en Google</a>`;
  const translate = async () => {
    let result = null;
    await run(async () => { result = await translateHere(text, to); });
    if (result) onDone(result); else setLocal(false);
  };
  return html`<button type="button" class="link" disabled=${busy} onClick=${translate}><${Icon} name="translate" />${busy ? "Traduciendo. La primera vez tarda más" : label}</button>`;
}

/** Debajo de un texto escrito en el otro idioma. */
export function Translate({ text }) {
  const to = language();
  const [result, setResult] = useState(null);
  if (!text || writtenIn(text) === to || !/\p{L}{2}/u.test(text)) return null;
  return result ? html`<div class="translated"><p class="hint">Traducción automática</p><p class="text">${result}</p></div>` : html`<${Button} text=${text} to=${to} label="Traducir" onDone=${setResult} />`;
}
/** Entre dos campos del mismo texto: propone la traducción del que falta. */
export function TranslateInto({ es, ko, onEs, onKo }) {
  if (ko.trim() && !es.trim()) return html`<${Button} key="es" text=${ko} to="es" label="Traducir al español" onDone=${onEs} />`;
  if (es.trim() && !ko.trim()) return html`<${Button} key="ko" text=${es} to="ko" label="Traducir al coreano" onDone=${onKo} />`;
  return null;
}
/** Para quien escribe en coreano a personas que leen español: cambia el borrador por su traducción. */
export const TranslateDraft = ({ text, onChange }) => (language() === "ko" && writtenIn(text) === "ko" ? html`<${Button} text=${text} to="es" label="Traducir al español" onDone=${onChange} />` : null);
