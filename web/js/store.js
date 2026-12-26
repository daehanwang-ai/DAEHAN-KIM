// Lo que comparten las pantallas: portal, calendario, lo enviado hoy y las respuestas que van llegando.
import { useEffect, useState } from "./html.js";
import { cleanAgenda } from "./agenda.js";
import { api } from "./api.js";
import { deptsOf, joinOf } from "./gente.js";
import { changeLanguage } from "./idioma.js";
import { AREA_IDS, AREAS, cleanPortal, dayOf, DESIGNS, designOf, medicalOf } from "./logic.js";

const state = {
  areas: null, master: [], extra: [], depts: [], join: "open", rulesAt: 0, medical: "", design: DESIGNS[0], error: null, today: null, sent: [],
  vocs: new Map(), news: [], counts: {}, rides: null, ended: false, // vocs: última versión conocida de cada VOC abierto; news: respuestas sin ver; ended: la cuenta dejó de valer en este teléfono
};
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
/** Aplica el color que eligió el propietario. Se recuerda en el teléfono para que la página no cambie de aspecto mientras carga. */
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
    change({ areas: cleanPortal(portal), ...cleanAgenda(portal), depts: deptsOf(portal), join: joinOf(portal), rulesAt: Number(portal.nomina?.rulesAt) || 0, medical: medicalOf(portal), design, error: null, today: dayOf(api.serverNow()) });
  } catch (error) {
    if (!state.areas) change({ error });
  }
}

// ---------------------------------------------------------------- Mantener la página al día
const openedAt = Date.now();
const [WATCH, FRESH, IDLE] = [20e3, 3 * 60e3, 10 * 60e3]; // cada cuánto se busca una respuesta y lo publicado; después de un rato sin tocar la página, más despacio
let touchedAt = Date.now();
let watchedAt = 0;
const isWriting = () => document.querySelector("dialog[open]") || [...document.querySelectorAll("input, textarea")].some(({ type, value }) => !["checkbox", "radio"].includes(type) && value);
const isOnline = () => fetch(location.pathname, { cache: "no-store" }).then(({ ok }) => ok, () => false); // con "no-cache", Firefox sin red contesta con lo guardado
/** Con la página a la vista trae solo lo nuevo; al volver a ella, en ese momento. Si lleva más de una hora abierta la recarga entera: así también llega la versión nueva del sitio. */
export function keepFresh() {
  for (const event of ["pointerdown", "keydown"]) addEventListener(event, () => { touchedAt = Date.now(); }, { passive: true });
  setInterval(() => {
    if (document.visibilityState !== "visible" || (Date.now() - touchedAt > IDLE && Date.now() - watchedAt < FRESH)) return;
    if (Date.now() - loadedAt > FRESH) loadPortal();
    loadVocs();
  }, WATCH);
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState !== "visible") return;
    if (Date.now() - openedAt > 3600e3 && Date.now() - loadedAt > FRESH && !isWriting() && (await isOnline())) {
      location.reload();
      return;
    }
    if (Date.now() - loadedAt > 30e3) { loadPortal(); loadMine(); } else loadVocs();
  });
}

/** Datos de un área: los fijos más el nombre y las publicaciones que vienen del portal. */
export const areaOf = (id) => ({ menus: [], ...AREAS[id], ...state.areas[id], id });
export const activeAreas = () => AREA_IDS.filter((id) => state.areas[id].on).map(areaOf);

// ---------------------------------------------------------------- Lo enviado por esta persona
const readMemory = (name) => { try { return JSON.parse(localStorage.getItem(name)) ?? {}; } catch { return {}; } };
const writeMemory = (name, value) => { try { localStorage.setItem(name, JSON.stringify(value)); } catch { /* sin memoria no hay aviso de novedades, nada más */ } };
const VOCS = "semex-vistos"; // { identificador: { area, at: última respuesta vista, seenAt, open } }

/** La persona ya vio cómo va su VOC, o acaba de mandarlo. */
export function watchVoc(id, area, voc) {
  writeMemory(VOCS, { ...readMemory(VOCS), [id]: { area, at: voc?.updatedAt ?? 0, seenAt: voc?.seenAt ?? 0, open: voc?.status !== "done" } });
  if (voc) state.vocs.set(id, { id, area, ...voc });
  change({ news: state.news.filter((other) => other.id !== id) });
}
/** ¿Ya contestaron? Pregunta por los VOC abiertos, todos en una petición. */
export async function loadVocs() {
  const waiting = Object.entries(readMemory(VOCS)).filter(([, item]) => item.open).slice(-5);
  if (!api.me() || !waiting.length) return;
  watchedAt = Date.now();
  try {
    const found = await api.readVocs(waiting.map(([id, { area }]) => ({ id, area })));
    const rows = waiting.filter(([id]) => found.get(id)).map(([id, item]) => ({ id, ...found.get(id), area: item.area, item }));
    const news = rows.filter(({ updatedAt = 0, seenAt = 0, item }) => updatedAt > item.at || (!updatedAt && seenAt > (item.seenAt ?? 0)));
    const vocs = new Map(rows.map(({ item: _, ...voc }) => [voc.id, voc]));
    if (JSON.stringify([...vocs]) !== JSON.stringify([...state.vocs]) || news.length !== state.news.length) change({ vocs, news });
  } catch { /* sin red: se intentará otra vez en unos segundos */ }
}
export async function loadMine() {
  if (!api.me()) return change({ sent: [], news: [], vocs: new Map() });
  try {
    if (!(await api.checkMe())) return leave(true);
    const sent = await api.mySentToday();
    change({ sent });
    const known = readMemory(VOCS);
    for (const { kind, item, area } of sent) if (kind === "voc" && !known[item]) writeMemory(VOCS, { ...readMemory(VOCS), [item]: { area, at: 0, seenAt: 0, open: true } }); // lo mandó desde otro teléfono
    await loadVocs();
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
  writeMemory(VOCS, {});
  change({ sent: [], news: [], vocs: new Map(), rides: null, ended });
}
export const sentToday = (kind, areaId) => state.sent.find((item) => item.kind === kind && (kind === "voc" || item.area === areaId));

/** Rutas y días en que la persona se inscribió al camión. */
export async function loadRides() { change({ rides: await api.readRides() }); return true; }
/** Cuántas personas se inscribieron a un día de tiempo extra. Se vuelve a contar después de un minuto o si la persona cambió su respuesta. */
export async function countExtra(id, isForced = false) {
  const known = state.counts[id];
  if (!isForced && known && Date.now() - known.at < 60e3) return;
  state.counts[id] = { at: Date.now(), people: known?.people ?? null };
  try { change({ counts: { ...state.counts, [id]: { at: Date.now(), people: (await api.countVotes("general", `extra-${id}`, ["yes"])).yes } } }); } catch { /* el renglón se ve sin el total */ }
}

// ---------------------------------------------------------------- Avisos que se abren solos
const POPS = "semex-avisos";
/** Aviso del propietario que pidió mostrarse al abrir la página y que este teléfono no ha cerrado. */
export const wasClosed = ({ id, at }) => readMemory(POPS)[id] === at;
export function closePop({ id, at }) {
  writeMemory(POPS, Object.fromEntries([...Object.entries(readMemory(POPS)).slice(-60), [id, at]]));
  change({});
}
