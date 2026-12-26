// Lo que comparten las pantallas: portal, lo enviado hoy y si hay respuestas nuevas.
import { useEffect, useState } from "./html.js";
import { api } from "./api.js";
import { changeLanguage } from "./idioma.js";
import { AREA_IDS, AREAS, cleanPortal, dayOf, DESIGNS, designOf, medicalOf } from "./logic.js";

const state = { areas: null, medical: "", design: DESIGNS[0], error: null, today: null, sent: [], news: 0, ended: false }; // ended: la cuenta dejó de valer en este teléfono
const listeners = new Set();
let version = 0; // sube con cada cambio
let loadedAt = 0;

function change(part) {
  Object.assign(state, part);
  version++;
  for (const listener of listeners) listener();
}
export function useStore() {
  const [, setSeen] = useState(version);
  useEffect(() => {
    const listener = () => setSeen(version);
    listeners.add(listener);
    listener(); // los datos pudieron llegar entre dibujar la pantalla y suscribirse: sin esto se quedaba en "Cargando"
    return () => listeners.delete(listener);
  }, []);
  return state;
}

export async function switchLanguage() {
  await changeLanguage();
  change({});
}
/** Aplica el diseño que eligió el propietario. Se recuerda en el teléfono para que la página no cambie de aspecto mientras carga. */
const DESIGN = "semex-diseno";
function dress(design) {
  document.documentElement.dataset.design = design;
  try { localStorage.setItem(DESIGN, design); } catch { /* sin memoria se ve un instante el primero */ }
}
export function dressAsBefore() {
  let last = null;
  try { last = localStorage.getItem(DESIGN); } catch { /* sin memoria */ }
  document.documentElement.dataset.design = designOf({ settings: { design: last } });
}
export async function loadPortal() {
  try {
    const portal = await api.openPortal();
    loadedAt = Date.now();
    const design = designOf(portal);
    dress(design);
    change({ areas: cleanPortal(portal), medical: medicalOf(portal), design, error: null, today: dayOf(api.serverNow()) });
  } catch (error) {
    if (!state.areas) change({ error });
  }
}
const openedAt = Date.now();
const isWriting = () => document.querySelector("dialog[open]") || [...document.querySelectorAll("input, textarea")].some(({ type, value }) => !["checkbox", "radio"].includes(type) && value);
const isOnline = () => fetch(location.pathname, { cache: "no-store" }).then(({ ok }) => ok, () => false); // con "no-cache", Firefox sin red contesta con lo guardado
/** Al volver a la página después de un rato, trae lo nuevo. Si lleva más de una hora abierta la recarga entera: así también llega la versión nueva del sitio. */
export function refreshOnReturn() {
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState !== "visible" || Date.now() - loadedAt < 3 * 60e3) return;
    if (Date.now() - openedAt > 3600e3 && !isWriting() && (await isOnline())) {
      location.reload();
      return;
    }
    loadPortal();
    loadMine();
  });
}

/** Datos de un área: los fijos más el nombre y las publicaciones que vienen del portal. */
export const areaOf = (id) => ({ menus: [], ...AREAS[id], ...state.areas[id], id });
export const activeAreas = () => AREA_IDS.filter((id) => state.areas[id].on).map(areaOf);

// ---------------------------------------------------------------- Lo enviado por esta persona
const MEMORY = "semex-vistos";
const readSeen = () => { try { return JSON.parse(localStorage.getItem(MEMORY)) ?? {}; } catch { return {}; } };
const writeSeen = (seen) => { try { localStorage.setItem(MEMORY, JSON.stringify(seen)); } catch { /* sin memoria no hay aviso de novedades, nada más */ } };

/** Vigila la respuesta de un VOC. { area, at: última respuesta vista, open } */
export function watchVoc(id, area, voc) {
  const seen = readSeen();
  seen[id] = { area, at: voc?.updatedAt ?? 0, open: voc?.status !== "done" };
  writeSeen(seen);
  change({ news: 0 });
}
export async function loadMine() {
  if (!api.me()) return change({ sent: [], news: 0 });
  try {
    if (!(await api.checkMe())) return leave(true);
    change({ sent: await api.mySentToday() });
    const open = Object.entries(readSeen()).filter(([, item]) => item.open).slice(-3);
    const vocs = await Promise.all(open.map(async ([id, item]) => ({ item, voc: await api.readVoc(item.area, id) })));
    change({ news: vocs.filter(({ item, voc }) => (voc?.updatedAt ?? 0) > item.at).length });
  } catch { /* sin red: se intentará al volver */ }
  return undefined;
}
export function entered() {
  change({ ended: false });
  return loadMine();
}
/** Cierra la sesión de este teléfono. [ended]: no la cerró la persona, su cuenta cambió o se eliminó. */
export function leave(ended = false) {
  api.signOut();
  writeSeen({});
  change({ sent: [], news: 0, ended });
}
export const sentToday = (kind, areaId) => state.sent.find((item) => item.kind === kind && (kind === "voc" || item.area === areaId));
