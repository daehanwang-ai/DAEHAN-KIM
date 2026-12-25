// Dibujo de la página: Preact y htm, con cada texto en el idioma elegido.
import { h, htm } from "../vendor/preact-htm.js";
import { language, translate } from "./idioma.js";

export { Fragment, render, useCallback, useEffect, useMemo, useRef, useState } from "../vendor/preact-htm.js";
const ATTRIBUTES = ["aria-label", "placeholder", "alt", "title", "data-label"];
const isText = (child) => typeof child === "string" || typeof child === "number";
/** Lo que escribió una persona puede venir en el otro idioma: se marca para que el lector de pantalla lo pronuncie bien. */
function marked(props, children) {
  const written = /[가-힣]/.test(children.flat().join("")) ? "ko" : "es";
  return written === language() ? props : { ...props, lang: written };
}

function translated(type, props, ...children) {
  this[0] = 3; // htm guarda los trozos fijos: así no se quedan en el idioma anterior
  if (/\b(text|excerpt)\b/.test(props?.class ?? "")) props = marked(props, children);
  // Lo que escribió una persona o se copia tal cual (class "text", "secret", "link-text") no se traduce
  if (language() === "es" || /\b(text|excerpt|secret|link-text)\b/.test(props?.class ?? "") || props?.translate === "no") return h(type, props, ...children);
  if (typeof type === "string" && props) for (const name of ATTRIBUTES) if (props[name]) props = { ...props, [name]: translate(props[name]) };
  // "Hoy calificaste ", 4, " de 5" llega en pedazos: se junta para traducir la frase completa
  const joined = [...children];
  for (let i = 0; i < joined.length; i++) {
    if (!isText(joined[i])) continue;
    let end = i;
    while (isText(joined[end + 1])) end++;
    joined[i] = translate(joined.slice(i, end + 1).join(""));
    joined.fill(null, i + 1, end + 1);
    i = end;
  }
  return h(type, props, ...joined);
}
export const html = htm.bind(translated);
/** Siempre en español: el cartel que se imprime para la planta. */
export const spanish = htm.bind(h);
