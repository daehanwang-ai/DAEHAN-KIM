// Lo que comparten las pantallas: portal, calendario, lo enviado hoy y las respuestas que van llegando.
import { useEffect, useRef, useState } from "./html.js";
import { cleanAgenda, closingOf } from "./agenda.js";
import { api } from "./api.js";
import { deptName, deptsOf, joinOf } from "./gente.js";
import { changeLanguage, translate } from "./idioma.js";
import { addDays, AREA_IDS, AREAS, cleanPortal, dayOf, DESIGNS, designOf, isLive, medicalOf, slotOf } from "./logic.js";

const state = {
  areas: null, master: [], extra: [], depts: [], join: "open", medical: "", design: DESIGNS[0], error: null, today: null, sent: [],
  vocs: new Map(), news: [], visits: [], counts: {}, rides: null, ended: false, hasIcon: false, invitation: null, // vocs: última versión conocida de cada VOC abierto; news: respuestas sin ver; ended: la cuenta dejó de valer en este teléfono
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
    change({ areas: cleanPortal(portal), ...cleanAgenda(portal), depts: deptsOf(portal), join: joinOf(portal), medical: medicalOf(portal), design, error: null, today: dayOf(api.serverNow()) });
    loadSigned();
    noteRides();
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
    loadVisits(true);
  }, WATCH);
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState !== "visible") return;
    if (Date.now() - openedAt > 3600e3 && Date.now() - loadedAt > FRESH && !isWriting() && (await isOnline())) {
      location.reload();
      return;
    }
    if (Date.now() - loadedAt > 30e3) { loadPortal(); loadMine(); } else { loadVocs(); loadVisits(true); }
  });
}

/**
 * Repite [look] mientras la página está a la vista: al abrir, cada [every] milisegundos (tres veces más espaciado si nadie la toca)
 * y al regresar a ella. [look] recibe una función que dice si ya se salió de esa pantalla. [isLoaded]: lo de abrir ya se pidió aparte.
 * Devuelve cómo repetirlo en ese momento.
 */
export function useWatch(look, every, isLoaded = false) {
  const latest = useRef(look);
  const isGone = useRef(false);
  latest.current = look;
  const turn = () => latest.current(() => isGone.current);
  useEffect(() => {
    let at = Date.now();
    const repeat = () => { at = Date.now(); turn(); };
    const isSeen = () => document.visibilityState === "visible";
    const back = () => { if (isSeen()) repeat(); };
    if (!isLoaded) turn();
    const timer = setInterval(() => { if (isSeen() && (Date.now() - touchedAt < IDLE || Date.now() - at > 2.5 * every)) repeat(); }, every);
    document.addEventListener("visibilitychange", back);
    return () => { isGone.current = true; clearInterval(timer); document.removeEventListener("visibilitychange", back); };
  }, []);
  return turn;
}

/** Datos de un área: los fijos más el nombre y las publicaciones que vienen del portal. */
export const areaOf = (id) => ({ menus: [], ...AREAS[id], ...state.areas[id], id });
export const activeAreas = () => AREA_IDS.filter((id) => state.areas[id].on).map(areaOf);
/** Quién abrió un día de tiempo extra, ya en el idioma de la página: "Manufactura", "Calidad, Compras" o "Toda la planta". */
export const openerOf = ({ depts }) => (depts.length ? depts.map((id) => translate(deptName(state.depts, id))).join(", ") : translate("Toda la planta"));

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
    const news = rows.filter(({ updatedAt = 0, seenAt = 0, verdict, item }) => verdict !== "yes" && (updatedAt > item.at || (!updatedAt && seenAt > (item.seenAt ?? 0))));
    const vocs = new Map(rows.map(({ item: _, ...voc }) => [voc.id, voc]));
    if (JSON.stringify([...vocs]) !== JSON.stringify([...state.vocs]) || news.length !== state.news.length) change({ vocs, news });
  } catch { /* sin red: se intentará otra vez en unos segundos */ }
}

const VISITS = "semex-visitas"; // { identificador: { day: cuándo llega, at: última decisión vista } }
/** La persona registró una visita o ya vio qué decidió el propietario. */
export function watchVisit({ id, day, decidedAt = 0 }) {
  writeMemory(VISITS, { ...readMemory(VISITS), [id]: { day, at: decidedAt } });
  change({});
}
/** Visitas de hoy en adelante. [isWaiting]: solo las que faltan de autorizar, para enterarse pronto; las demás se leen al abrir la página. */
export async function loadVisits(isWaiting = false) {
  const known = readMemory(VISITS);
  const ids = Object.keys(known).filter((id) => (!known[id].day || known[id].day >= state.today) && !(isWaiting && state.visits.some((visit) => visit.id === id && visit.status !== "new"))).slice(-30);
  if (!api.me() || !ids.length) return;
  try {
    const found = await api.readVisits(ids);
    const kept = Object.entries(readMemory(VISITS)).filter(([id, { day }]) => (found.has(id) ? found.get(id)?.day >= state.today : day >= state.today));
    writeMemory(VISITS, Object.fromEntries(kept.map(([id, item]) => [id, { ...item, day: found.get(id)?.day ?? item.day }])));
    const visits = [...state.visits.filter(({ id }) => !found.has(id)), ...found.values()].filter((visit) => visit && visit.day >= state.today).sort((a, b) => (`${a.day}${a.time}` < `${b.day}${b.time}` ? -1 : 1));
    if (JSON.stringify(visits) !== JSON.stringify(state.visits)) change({ visits });
  } catch { /* sin red: se intentará otra vez */ }
}
/** La primera visita con una decisión que la persona no ha visto. */
export const decidedVisit = () => { const seen = readMemory(VISITS); return state.visits.find(({ id, decidedAt = 0 }) => decidedAt > (seen[id]?.at ?? 0)); };
/** Lo que la persona pidió y sigue en espera: VOC, solicitudes y visitas. */
export const pendingCount = () => [...state.vocs.values()].filter(({ status }) => status !== "done").length + state.visits.filter(({ status }) => status === "new").length;

/** [isNew]: la persona acaba de entrar en este teléfono; también se busca lo que mandó desde otro en el último mes y su camión. */
export async function loadMine(isNew = false) {
  if (!api.me()) return change({ sent: [], news: [], visits: [], vocs: new Map() });
  try {
    if (!(await api.checkMe())) return leave(true);
    const today = dayOf(api.serverNow());
    const recent = await api.mySentFrom(isNew ? addDays(today, -30) : today);
    change({ sent: recent.filter(({ slot }) => slot.startsWith(today)) });
    loadSigned();
    const known = readMemory(VOCS);
    for (const { kind, item, area } of recent) if (kind === "voc" && !known[item]) writeMemory(VOCS, { ...readMemory(VOCS), [item]: { area, at: 0, seenAt: 0, open: true } }); // lo mandó desde otro teléfono
    const visits = readMemory(VISITS);
    for (const { kind, item } of recent) if (kind === "visit" && !visits[item]) writeMemory(VISITS, { ...readMemory(VISITS), [item]: { day: "", at: 0 } });
    if (isNew) loadRides().catch(() => {});
    await Promise.all([loadVocs(), loadVisits()]);
  } catch { /* sin red: se intentará al volver */ }
  return undefined;
}
export function entered() {
  change({ ended: false });
  return loadMine(true);
}
/** Cierra la sesión de este teléfono. [ended]: no la cerró la persona, su cuenta cambió o se eliminó. */
export function leave(ended = false) {
  api.signOut();
  writeMemory(VOCS, {});
  writeMemory(VISITS, {});
  writeMemory(TERMS, {});
  writeMemory(RIDES, {});
  change({ sent: [], news: [], visits: [], vocs: new Map(), rides: null, ended });
}
export const sentToday = (kind, areaId, tile) => state.sent.find(({ slot }) => slot === slotOf(state.today, kind, areaId, tile));
export const visitsToday = () => state.sent.filter(({ kind }) => kind === "visit").length;

const coming = () => state.extra.filter(({ day }) => day >= state.today);
/** Rutas y días en que la persona se inscribió al camión. [isForced]: pregunta en ese momento, por si ya eligió su parada en otro teléfono. */
export async function loadRides(isForced = false) {
  const rides = await api.readRides(coming().filter(({ bus }) => bus).map(({ day }) => day), isForced);
  noteRides();
  change({ rides });
  return true;
}
/** Cuántas personas se inscribieron a un día de tiempo extra. Se vuelve a contar después de un minuto o si la persona cambió su respuesta. */
export async function countExtra(id, isForced = false) {
  const known = state.counts[id];
  if (!isForced && known && Date.now() - known.at < 60e3) return;
  state.counts[id] = { at: Date.now(), people: known?.people ?? null };
  try {
    const { yes: people } = await api.countVotes("general", `extra-${id}`, ["yes"]);
    change({ counts: { ...state.counts, [id]: { at: Date.now(), people } } }); // después de esperar: mientras tanto llegó la cuenta de otros días
  } catch { /* el renglón se ve sin el total */ }
}

// ---------------------------------------------------------------- Tiempo extra de la persona: lo que cambió desde la última vez que lo vio
const TERMS = "semex-horario"; // { día: el horario que la persona vio }
const termsOf = ({ day, start, end, cancelled }) => (cancelled ? "cancelled" : `${day} ${start} ${end}`);
/** Pregunta a qué días está inscrita: pudo hacerlo en otro teléfono, o el propietario pudo corregir la lista. */
async function loadSigned() {
  if (!api.me() || !coming().length) return;
  try { await api.loadExtra(coming()); } catch { return; } // sin red queda lo que ya se sabía
  const seen = readMemory(TERMS);
  const unseen = coming().filter(({ id, cancelled }) => api.myExtra(id) === "yes" && !seen[id] && !cancelled);
  if (unseen.length) writeMemory(TERMS, { ...seen, ...Object.fromEntries(unseen.map((event) => [event.id, termsOf(event)])) });
  change({});
}
const isListed = (id) => state.extra.some((each) => each.id === id);
/** Días en que la persona iba a venir y que el propietario borró antes de que empezaran: ya no están en el calendario. */
const erasedExtra = () => (!state.areas ? [] : Object.entries(readMemory(TERMS)).filter(([id, last]) => !isListed(id) && last !== "cancelled").map(([id, last]) => { const [day, start, end] = last.split(" "); return { id, day, start, end }; }).filter(({ day, start }) => closingOf(day, start) > api.serverNow()));
/** La persona ya sabe cómo quedó ese día: se inscribió, canceló o cerró el aviso. */
export function sawExtra(event) {
  const waiting = erasedExtra().map(({ id }) => id); // los que se borraron y todavía no ve
  const kept = Object.entries(readMemory(TERMS)).filter(([id]) => id !== event.id && (isListed(id) || waiting.includes(id)));
  writeMemory(TERMS, Object.fromEntries(isListed(event.id) && api.myExtra(event.id) === "yes" ? [...kept, [event.id, termsOf(event)]] : kept));
  change({});
}
/** El primer día que cambió sin que la persona lo hiciera: { event, what }. what: "cancelled", "back" (se reactivó), "hours" o "out" (la quitaron de la lista). */
export function changedExtra() {
  const seen = readMemory(TERMS);
  for (const event of coming()) {
    const [last, now] = [seen[event.id], termsOf(event)];
    if (api.myExtra(event.id) !== "yes") { if (last && !event.cancelled) return { event, what: "out" }; } else if (last ? last !== now : event.cancelled) return { event, what: event.cancelled ? "cancelled" : last === "cancelled" ? "back" : "hours" };
  }
  const [event] = erasedExtra();
  return event ? { event, what: "cancelled" } : null;
}

// ---------------------------------------------------------------- Camión de la persona: lo que transporte cambió desde la última vez que lo vio
const RIDES = "semex-mi-camion"; // { "week" o una fecha: { route, stop, time } }
const timeOf = ({ route, stop }) => areaOf("transporte").posts.find((post) => post.id === route && isLive(post, state.today))?.stops.find(({ name }) => name === stop)?.time ?? "";
const myRides = () => (areaOf("transporte").on ? Object.entries(api.knownRides()).filter(([when, { days }]) => (when === "week" ? days.length > 0 : when >= state.today)) : []);
const isSameStop = (one, other) => one?.route === other.route && one.stop === other.stop;
/** Anota a qué hora pasa por la parada que la persona acaba de elegir; las que ya estaban anotadas no se tocan. */
function noteRides() {
  const seen = readMemory(RIDES);
  const fresh = myRides().filter(([when, ride]) => !isSameStop(seen[when], ride) && timeOf(ride));
  if (fresh.length) writeMemory(RIDES, { ...seen, ...Object.fromEntries(fresh.map(([when, { route, stop }]) => [when, { route, stop, time: timeOf({ route, stop }) }])) });
}
/** La persona cerró el aviso: ya sabe cómo quedó. */
export function sawRides() {
  writeMemory(RIDES, Object.fromEntries(myRides().map(([when, { route, stop }]) => [when, { route, stop, time: timeOf({ route, stop }) }])));
  change({});
}
/** Lo primero que cambió transporte en su parada: { stop, before, time }. Sin [time], la ruta o la parada ya no está publicada. */
export function changedRide() {
  const seen = readMemory(RIDES);
  for (const [when, ride] of myRides()) {
    const [time, last] = [timeOf(ride), isSameStop(seen[when], ride) ? seen[when].time : ""];
    if (seen[when] && isSameStop(seen[when], ride) ? last !== time : !time) return { stop: ride.stop, before: last, time };
  }
  return null;
}

// ---------------------------------------------------------------- Avisos que se abren solos
const POPS = "semex-avisos";
/** Aviso del propietario que pidió mostrarse al abrir la página y que este teléfono no ha cerrado. */
export const wasClosed = ({ id, at }) => readMemory(POPS)[id] === at;
export function closePop({ id, at }) {
  writeMemory(POPS, Object.fromEntries([...Object.entries(readMemory(POPS)).slice(-60), [id, at]]));
  change({});
}

// ---------------------------------------------------------------- Icono en la pantalla del teléfono (instalar.js)
const ICON = "semex-instalado";
state.hasIcon = Boolean(readMemory(ICON).at) || navigator.standalone === true || Boolean(globalThis.matchMedia?.("(display-mode: standalone)").matches); // o ya se abrió desde el icono
/** El teléfono ya tiene el icono: se deja de ofrecer. */
export function gotIcon() {
  writeMemory(ICON, { at: Date.now() });
  change({ hasIcon: true, invitation: null });
}
/** Chrome, Edge y Samsung Internet mandan una invitación cuando se puede instalar con un toque. También si la persona quitó el icono: entonces se vuelve a ofrecer. */
export function offerInstall(invitation) {
  if (invitation) writeMemory(ICON, {});
  change({ invitation, hasIcon: false });
}
globalThis.addEventListener?.("beforeinstallprompt", (event) => { event.preventDefault(); offerInstall(event); });
globalThis.addEventListener?.("appinstalled", gotIcon);
