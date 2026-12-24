// Piezas de interfaz compartidas por todas las pantallas.
import { html, useEffect, useRef, useState } from "../vendor/preact-htm.js";
import { ICONS } from "./icons.js";
import { MSG, safeLink, STATUS, URGENCY } from "./logic.js";

export const Icon = ({ name, label }) => html`
  <svg class="icon" viewBox="0 0 24 24" role=${label ? "img" : "presentation"} aria-label=${label} aria-hidden=${label ? undefined : "true"}>
    <path d=${ICONS[name] ?? ICONS.general} />
  </svg>`;

// ---------------------------------------------------------------- Datos en vivo y acciones
/** Suscripción a datos: { data, error, loading }. [subscribe] devuelve cómo cancelarla. */
export function useLive(subscribe, deps) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  useEffect(() => {
    setState({ data: null, error: null, loading: true });
    return subscribe(
      (data) => setState({ data, error: null, loading: false }),
      (error) => { console.error(error); setState({ data: null, error, loading: false }); },
    );
  }, deps);
  return state;
}

export const errorMessage = (error, fallback) => {
  if (!navigator.onLine || error?.code === "unavailable") return MSG.network;
  if (error?.code === "resource-exhausted") return "El servicio llegó a su límite de hoy. Avisa a Servicios Generales.";
  return error?.code ? fallback : error?.message || fallback;
};

/** Ejecuta una acción una sola vez a la vez: { busy, problem, run(action, fallback) }. */
export function useAction() {
  const [state, setState] = useState({ busy: false, problem: null });
  const isRunning = useRef(false);
  const run = async (action, fallback = "No se pudo guardar. Inténtalo de nuevo.") => {
    if (isRunning.current) return false;
    if (!navigator.onLine) { setState({ busy: false, problem: MSG.network }); return false; }
    isRunning.current = true;
    setState({ busy: true, problem: null });
    try {
      await action();
      setState({ busy: false, problem: null });
      return true;
    } catch (error) {
      console.error(error);
      setState({ busy: false, problem: errorMessage(error, fallback) });
      return false;
    } finally {
      isRunning.current = false;
    }
  };
  return { ...state, run, setProblem: (problem) => setState({ busy: false, problem }) };
}

// ---------------------------------------------------------------- Mensajes breves
let showToast = () => {};
export const toast = (message) => showToast(message);

export function Toasts() {
  const [message, setMessage] = useState(null);
  useEffect(() => { showToast = (text) => setMessage({ text }); }, []);
  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(() => setMessage(null), 5000);
    return () => clearTimeout(timer);
  }, [message]);
  return html`<div class="toast-area" role="status" aria-live="polite">${message && html`<p class="toast">${message.text}</p>`}</div>`;
}

// ---------------------------------------------------------------- Controles
export const Problem = ({ children }) => children ? html`<p class="problem" role="alert">${children}</p>` : null;

export function Field({ label, hint, counter, multiline, value, onInput, ...input }) {
  const id = useRef(`f${Math.random().toString(36).slice(2)}`).current;
  const props = { id, value, onInput: (event) => onInput(event.target.value), "aria-describedby": hint || counter ? `${id}-h` : undefined, ...input };
  return html`<div class="field">
    <label for=${id}>${label}</label>
    ${multiline ? html`<textarea rows="4" ...${props}></textarea>` : html`<input type="text" ...${props} />`}
    ${(hint || counter) && html`<p class="hint" id="${id}-h">${hint}${counter && html`<span class="counter">${value.length}/${counter}</span>`}</p>`}
  </div>`;
}

export const Chips = ({ label, options, value, onChange }) => html`
  <div class="chips" role="radiogroup" aria-label=${label}>
    ${options.map(([key, text]) => html`
      <button type="button" role="radio" key=${key} class="chip" aria-checked=${key === value ? "true" : "false"} onClick=${() => onChange(key)}>${text}</button>`)}
  </div>`;

export const CheckChips = ({ label, options, selected, onToggle }) => html`
  <div class="chips" role="group" aria-label=${label}>
    ${options.map(([key, text]) => html`
      <button type="button" key=${key} class="chip" aria-pressed=${selected.includes(key) ? "true" : "false"} onClick=${() => onToggle(key)}>${text}</button>`)}
  </div>`;

export const Stars = ({ label, value, onChange, disabled }) => html`
  <div class="stars" role="radiogroup" aria-label=${label}>
    ${[1, 2, 3, 4, 5].map((star) => html`
      <button type="button" role="radio" key=${star} disabled=${disabled} aria-checked=${star === value ? "true" : "false"}
        aria-label=${`${star} de 5`} onClick=${() => onChange(star === value ? 0 : star)}><${Icon} name=${star <= value ? "star" : "starEmpty"} /></button>`)}
  </div>`;

export const StatusBadge = ({ status }) => html`<span class="badge status-${status.toLowerCase()}">${STATUS[status] ?? status}</span>`;
export const UrgencyBadge = ({ urgency }) =>
  urgency === "NORMAL" ? null : html`<span class="badge urgency-${urgency.toLowerCase()}">Urgencia ${(URGENCY[urgency] ?? urgency).toLowerCase()}</span>`;

export function Dialog({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  return html`<dialog ref=${ref} aria-label=${title} onCancel=${(event) => { event.preventDefault(); onClose(); }}>
    <header><h2>${title}</h2><button type="button" class="icon-button" onClick=${onClose}><${Icon} name="close" label="Cerrar" /></button></header>
    ${children}
  </dialog>`;
}

export function ConfirmDialog({ title, children, confirm, busy, problem, onConfirm, onClose }) {
  return html`<${Dialog} title=${title} onClose=${onClose}>
    <p>${children}</p>
    <${Problem}>${problem}<//>
    <footer>
      <button type="button" class="button quiet" onClick=${onClose}>Cancelar</button>
      <button type="button" class="button danger" disabled=${busy} onClick=${onConfirm}>${confirm}</button>
    </footer>
  <//>`;
}

export const DocumentLink = ({ url }) => safeLink(url) && html`
  <a class="button outline" href=${url} target="_blank" rel="noopener noreferrer"><${Icon} name="open" />Abrir documento</a>`;

/** Fotografía guardada en Base64. */
export const Photo = ({ image, alt }) => html`<img class="photo" alt=${alt} width=${image.width} height=${image.height} src=${`data:image/jpeg;base64,${image.data}`} />`;

// ---------------------------------------------------------------- Estados de carga
export function Loading({ text = "Cargando..." }) {
  const [isSlow, setSlow] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setSlow(true), 8000); return () => clearTimeout(timer); }, []);
  return html`<div class="loading" role="status"><span class="spinner"></span>${isSlow ? "La conexión está lenta. Seguimos intentando..." : text}</div>`;
}

export const LoadError = ({ error }) => html`<div class="empty">
  <p>${errorMessage(error, "No se pudo cargar esta información.")}</p>
  <button type="button" class="button outline" onClick=${() => location.reload()}>Volver a cargar</button>
</div>`;

/** Muestra [children](datos) cuando hay datos; mientras tanto, la carga o el error. */
export const Await = ({ of, children }) =>
  of.loading ? html`<${Loading} />` : of.error ? html`<${LoadError} error=${of.error} />` : children(of.data);

export const Empty = ({ title, children }) => html`<div class="empty"><p class="empty-title">${title}</p>${children && html`<p>${children}</p>`}</div>`;
