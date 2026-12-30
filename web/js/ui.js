// Piezas de interfaz que comparten todas las pantallas.
import { html, useCallback, useEffect, useRef, useState } from "./html.js";
import { api } from "./api.js";
import { ICONS } from "./icons.js";
import { language, translate } from "./idioma.js";
import { messageOf, STAR_WORDS, STATUS } from "./logic.js";
import { switchLanguage } from "./store.js";

export const Icon = ({ name, label }) => html`
  <svg class="icon" viewBox="0 0 24 24" role=${label ? "img" : "presentation"} aria-label=${label} aria-hidden=${label ? undefined : "true"}><path d=${ICONS[name] ?? ICONS.help} /></svg>`;

/** El icono de un servicio sobre su color: el mismo en el inicio, en el buscador y en su página. */
export const Sign = ({ area, size = "" }) => html`<span class=${`sign ${size}`} style=${{ background: area.color }}><${Icon} name=${area.icon} /></span>`;

// ---------------------------------------------------------------- Datos y acciones
/** Carga datos al montar y cuando cambian [deps]: { data, error, loading, reload }. Ignora respuestas atrasadas. */
export function useLoad(load, deps) {
  const key = JSON.stringify(deps);
  const [state, setState] = useState({ key });
  const turn = useRef(0);
  const run = async (isQuiet) => {
    const mine = ++turn.current;
    if (!isQuiet) setState({ key });
    try {
      const data = await load();
      if (mine === turn.current) setState({ key, data, isReady: true });
    } catch (error) {
      if (error.detail || !error.code) console.warn(error.detail ?? error);
      if (mine === turn.current) setState((old) => (isQuiet && old.isReady ? old : { key, error }));
    }
  };
  useEffect(() => { run(false); return () => { turn.current++; }; }, [key]);
  // Al cambiar de periodo o de filtro, lo anterior deja de mostrarse en ese mismo instante: nunca se mezclan datos de dos periodos
  const { data = null, error = null, isReady } = state.key === key ? state : {};
  return { data, error, loading: !isReady && !error, reload: () => run(true), setData: (next) => { turn.current++; setState({ key, data: next, isReady: true }); } };
}

/** Al regresar a la página después de un minuto o más, repite [reload]: mientras tanto otras personas pudieron cambiar lo que se ve. */
export function useReturn(reload) {
  const latest = useRef(reload);
  latest.current = reload;
  useEffect(() => {
    let seenAt = Date.now();
    const look = () => { const isAway = document.visibilityState !== "visible"; if (!isAway && Date.now() - seenAt > 60e3) latest.current(); seenAt = Date.now(); };
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, []);
}

/** Ejecuta una acción sin permitir dobles toques: { busy, problem, run }. run devuelve null si salió bien, o el error. */
export function useAction() {
  const [state, setState] = useState({ busy: false, problem: null });
  const isRunning = useRef(false);
  const run = async (action, fallback) => {
    if (isRunning.current) return { code: "running" };
    isRunning.current = true;
    setState({ busy: true, problem: null });
    try {
      await action();
      setState({ busy: false, problem: null });
      return null;
    } catch (error) {
      if (error.detail || !error.code) console.warn(error.detail ?? error);
      setState({ busy: false, problem: messageOf(error, fallback) });
      return error;
    } finally {
      isRunning.current = false;
    }
  };
  return { ...state, run, setProblem: (problem) => setState({ busy: false, problem }) };
}

/** Dirección temporal de una imagen guardada en la base de datos. */
export function useBlobUrl(load, deps) {
  const [state, setState] = useState({ url: null, error: null });
  useEffect(() => {
    let url = null;
    let isGone = false;
    setState({ url: null, error: null });
    load().then((blob) => { if (!isGone) { url = URL.createObjectURL(blob); setState({ url, error: null }); } }, (error) => { if (!isGone) setState({ url: null, error }); });
    return () => { isGone = true; if (url) URL.revokeObjectURL(url); };
  }, deps);
  return state;
}

export function saveFile(blob, name) {
  if (api.saveFile) return api.saveFile(blob, name); // la demostración vive en un marco que no permite descargas directas
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  return undefined;
}

// ---------------------------------------------------------------- Avisos breves
let showToast = () => {};
export const toast = (message) => showToast(message);
export function LanguageButton() {
  const isKorean = language() === "ko";
  return html`<button type="button" class="top-link" translate="no" lang=${isKorean ? "es" : "ko"} onClick=${switchLanguage}>${isKorean ? "Español" : "한국어"}</button>`;
}

let isFirstPage = true;
/** Título de la página. Al cambiar de página recibe el cursor, para que el teclado y el lector de pantalla empiecen ahí. [name]: el de la pestaña. [isHidden]: solo para el lector. */
export function Title({ name, isHidden, children }) {
  // Al dibujarse y no después: así no le quita el cursor a quien ya empezó a escribir
  const start = useCallback((heading) => { if (heading && !isFirstPage) heading.focus({ preventScroll: true }); if (heading) isFirstPage = false; }, []);
  useEffect(() => { document.title = [...[name ?? children].flat().filter(Boolean).map((part) => translate(part)), "SEMEX"].join(" - "); });
  return html`<h1 ref=${start} class=${isHidden ? "hidden" : undefined} tabindex="-1">${children}</h1>`;
}
/** Barra de una página interior: regresar y título. [area]: el servicio de esa página. */
export const TitleBar = ({ back = "#/", name, area, children }) => html`<div class="title-bar"><a class="icon-button" href=${back}><${Icon} name="back" label="Volver" /></a>${area && html`<${Sign} area=${area} size="small" />`}<${Title} name=${name}>${children}<//></div>`;

export function Toasts() {
  const [message, setMessage] = useState(null);
  useEffect(() => { showToast = (text) => setMessage({ text }); }, []);
  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(() => setMessage(null), Math.max(4500, message.text.length * 90)); // los largos duran más
    return () => clearTimeout(timer);
  }, [message]);
  return html`<div class="toasts" role="status" aria-live="polite">${message && html`<p class="toast">${message.text}</p>`}</div>`;
}

/** Manda el enlace por WhatsApp o lo que tenga el teléfono; en una computadora lo copia. */
export async function share(title, hash = "") {
  const url = `${location.origin}${location.pathname}${hash}`;
  if (navigator.share) return navigator.share({ title, text: title, url }).catch(() => {}); // cancelar no es un error
  try { await navigator.clipboard.writeText(`${title}\n${url}`); toast("Enlace copiado"); } catch { toast("No se pudo copiar el enlace."); }
  return undefined;
}
export const ShareLink = ({ title, hash }) => html`<button type="button" class="link share" aria-label=${`Compartir ${title}`} onClick=${() => share(title, hash)}><${Icon} name="share" />Compartir</button>`;

// ---------------------------------------------------------------- Formularios
export const ProblemText = ({ children }) => (children ? html`<p class="problem" role="alert"><${Icon} name="warning" /><span>${children}</span></p>` : null);

let fieldCount = 0;
export function Field({ label, hint, max, multiline, value, onInput, isWrong, ...input }) {
  const id = useRef(null);
  id.current ??= `campo-${++fieldCount}`;
  const props = { id: id.current, value, maxLength: max, onInput: (event) => onInput(event.target.value), "aria-describedby": hint || max ? `${id.current}-ayuda` : undefined, "aria-invalid": isWrong ? "true" : undefined, ...input };
  const showsCount = max && (multiline || value.length > max * 0.8);
  return html`<div class="field">
    <label for=${id.current}>${label}</label>
    ${multiline ? html`<textarea rows="4" ...${props}></textarea>` : html`<input type="text" ...${props} />`}
    ${(hint || showsCount) && html`<p class="hint" id=${`${id.current}-ayuda`}><span>${hint}</span>${showsCount && html`<span class="count">${value.length} / ${max}</span>`}</p>`}
  </div>`;
}

/** [options]: [valor, texto]. Sin valor elegido muestra [empty]. */
export function Select({ label, options, value, onChange, empty = "Elige", isWrong, ...input }) {
  const id = useRef(null);
  id.current ??= `campo-${++fieldCount}`;
  return html`<div class="field"><label for=${id.current}>${label}</label>
    <select id=${id.current} value=${value} aria-invalid=${isWrong ? "true" : undefined} onChange=${(event) => onChange(event.target.value)} ...${input}>${!options.some(([each]) => each === value) && html`<option value="">${empty}</option>`}
      ${options.map(([each, text]) => html`<option key=${each} value=${each} selected=${each === value}>${text}</option>`)}</select></div>`;
}

/** Botones para elegir una opción. Con [optional], tocar la elegida la quita. */
export const Choices = ({ label, options, value, onChange, optional }) => html`
  <fieldset class="choices"><legend>${label}</legend>
    <div class="chips">${options.map(([id, text]) => html`
      <button type="button" key=${id} class="chip" aria-pressed=${id === value ? "true" : "false"} onClick=${() => onChange(optional && id === value ? "" : id)}>${text}</button>`)}</div>
  </fieldset>`;

export const Segments = ({ label, options, value, onChange }) => html`
  <div class="segments" role="group" aria-label=${label}>${options.map(([id, text]) => html`
    <button type="button" key=${id} aria-pressed=${id === value ? "true" : "false"} onClick=${() => onChange(id)}>${text}</button>`)}</div>`;

export const Stars = ({ value, onChange }) => html`
  <div class="stars" role="group" aria-label="Estrellas">${[1, 2, 3, 4, 5].map((star) => html`
    <button type="button" key=${star} class=${star <= value ? "on" : ""} aria-pressed=${star === value ? "true" : "false"} aria-label=${`${star} de 5: ${STAR_WORDS[star]}`} onClick=${() => onChange(star)}>
      <${Icon} name=${star <= value ? "star" : "starEmpty"} /></button>`)}</div>`;
export const StarRow = ({ value }) => html`<span class="star-row" role="img" aria-label=${`${value} de 5 estrellas`}>${[1, 2, 3, 4, 5].map((star) => html`<${Icon} key=${star} name=${star <= value ? "star" : "starEmpty"} />`)}</span>`;

export const StatusBadge = ({ status }) => html`<span class=${`badge ${status}`}>${STATUS[status]}</span>`;

// ---------------------------------------------------------------- Ventanas
export function Dialog({ title, onClose, wide, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const before = document.activeElement;
    ref.current.showModal();
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  return html`<dialog ref=${ref} class=${wide ? "wide" : ""} aria-label=${title} onCancel=${(event) => { event.preventDefault(); onClose(); }}>
    <header><h2>${title}</h2><button type="button" class="icon-button" onClick=${onClose}><${Icon} name="close" label="Cerrar" /></button></header>
    <div class="dialog-body">${children}</div>
  </dialog>`;
}

/** [keep]: el botón para no hacerlo. Si la acción ya es cancelar algo, otro nombre. */
export function Confirm({ title, children, action, keep = "Cancelar", busy, problem, onConfirm, onClose }) {
  return html`<${Dialog} title=${title} onClose=${onClose}>
    <p>${children}</p>
    <${ProblemText}>${problem}<//>
    <div class="buttons"><button type="button" class="button quiet" onClick=${onClose}>${keep}</button>
      <button type="button" class="button danger" disabled=${busy} onClick=${onConfirm}>${action}</button></div>
  <//>`;
}

/** Imagen a pantalla completa. Tocar la imagen también la amplía; se recorre con el dedo o con las flechas. */
export function Viewer({ urls, title, onClose }) {
  const [isLarge, setLarge] = useState(false);
  return html`<${Dialog} title=${title} wide onClose=${onClose}>
    <button type="button" class="link" onClick=${() => setLarge(!isLarge)}><${Icon} name="search" />${isLarge ? "Ver completa" : "Ampliar"}</button>
    <div class=${`viewer ${isLarge ? "large" : ""}`} tabindex=${isLarge ? "0" : undefined} role="group" aria-label=${title}>${urls.map((url, i) => html`<img key=${url} src=${url} alt=${`${title}, página ${i + 1}`} onClick=${() => setLarge(!isLarge)} />`)}</div>
  <//>`;
}

// ---------------------------------------------------------------- Estados
export function Loading({ children = "Cargando" }) {
  const [isSlow, setSlow] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setSlow(true), 7000); return () => clearTimeout(timer); }, []);
  return html`<p class="loading" role="status"><span class="spinner"></span>${isSlow ? "La conexión está lenta. Seguimos intentando." : children}</p>`;
}
export const Empty = ({ title, children }) => html`<div class="empty"><p class="empty-title">${title}</p>${children && html`<p>${children}</p>`}</div>`;
export const LoadProblem = ({ error, onRetry }) => html`<div class="empty"><p class="empty-title">${messageOf(error, "No se pudo cargar esta información.")}</p>
  <button type="button" class="button outline" onClick=${onRetry}><${Icon} name="refresh" />Volver a intentar</button></div>`;
export const Await = ({ of, children }) => (of.loading ? html`<${Loading} />` : of.error ? html`<${LoadProblem} error=${of.error} onRetry=${of.reload} />` : children(of.data));
/** Pantalla que se descarga solo cuando alguien la abre: los empleados no cargan el panel. */
export function Later({ load, name, ...props }) {
  const module = useLoad(load, [name]);
  if (module.loading) return html`<${Loading} />`;
  if (module.error) return html`<${LoadProblem} error=${{ code: "offline" }} onRetry=${() => location.reload()} />`;
  return html`<${module.data[name]} ...${props} />`;
}
