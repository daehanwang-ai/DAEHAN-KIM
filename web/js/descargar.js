// Archivos de Excel del panel: la ventana para elegir de qué día a qué día y lo que se lee para cada uno. Las hojas las arma libros.js.
import { html, useState } from "./html.js";
import { countStars } from "./admin.js";
import { isRunning } from "./agenda.js";
import { api } from "./api.js";
import { createLists } from "./backend-listas.js";
import { liveRoutes } from "./camion.js";
import { areaSheets, coverOf, daysOf, dishSheet, extraSheets, lastDayOf, rangeProblem, riderSheets, stretchesOf, toBook, visitSheet } from "./libros.js";
import { addCounts, addDays, dayOf, keepDishes, mondayOf, monthOf, movePeriod, rankDishes } from "./logic.js";
import { areaOf, openerOf, useStore } from "./store.js";
import { Dialog, Field, Icon, ProblemText, saveFile, toast, useAction } from "./ui.js";

const monthRange = (month) => [`${month}-01`, lastDayOf(month)];
const shortcuts = (today) => [["Hoy", today, today], ["Esta semana", mondayOf(today), addDays(mondayOf(today), 6)], ["Este mes", ...monthRange(monthOf(today))], ["El mes pasado", ...monthRange(movePeriod({ kind: "month", start: monthOf(today) }, -1).start)], ["Este año", `${today.slice(0, 4)}-01-01`, `${today.slice(0, 4)}-12-31`]];

/** Botón y ventana. [name]: principio del nombre del archivo. [start]: { from, to } con las que se abre. [most]: días que caben. [hint]: qué trae. [read]: (from, to) => promesa con las hojas. */
export function Download({ name, start, most = 366, hint, read, look = "button outline small" }) {
  const [isOpen, setOpen] = useState(false);
  return html`<button type="button" class=${look} onClick=${() => setOpen(true)}><${Icon} name="download" />Descargar para Excel</button>
    ${isOpen && html`<${RangeDialog} name=${name} start=${start} most=${most} hint=${hint} read=${read} onClose=${() => setOpen(false)} />`}`;
}
function RangeDialog({ name, start, most, hint, read, onClose }) {
  const { today } = useStore();
  const [{ from, to }, setRange] = useState(start);
  const { busy, problem, run, setProblem } = useAction();
  const choose = (range) => { setRange(range); setProblem(null); };
  const download = async (event) => {
    event.preventDefault();
    const wrong = rangeProblem(from, to, most);
    if (wrong) return setProblem(wrong);
    const save = async () => { if (await saveFile(await toBook(await read(from, to)), `semex-${name}-${from}${to === from ? "" : `_${to}`}.xlsx`) !== false) toast("Archivo descargado"); };
    if (!(await run(save, "No se pudo preparar el archivo."))) onClose();
    return undefined;
  };
  return html`<${Dialog} title="Descargar para Excel" onClose=${onClose}><form class="stack" onSubmit=${download} novalidate>
    <fieldset class="choices"><legend>Periodo</legend><div class="chips">${shortcuts(today).filter(([, first, last]) => !rangeProblem(first, last, most)).map(([title, first, last]) => html`<button type="button" key=${title} class="chip" aria-pressed=${from === first && to === last ? "true" : "false"} onClick=${() => choose({ from: first, to: last })}>${title}</button>`)}</div></fieldset>
    <div class="pair"><${Field} label="Fecha inicial" type="date" value=${from} onInput=${(day) => choose({ from: day, to })} /><${Field} label="Fecha final" type="date" value=${to} onInput=${(day) => choose({ from, to: day })} /></div>
    <p class="hint">${hint}</p><${ProblemText}>${problem}<//><button class="button" disabled=${busy}>${busy ? "Preparando" : "Descargar"}</button></form><//>`;
}

// ---------------------------------------------------------------- Lo que se lee
export const lists = () => createLists(api);
/** Suma por grupos: [groups] son listas de etiquetas y cada una queda en un renglón de cinco cuentas, de 1 a 5 estrellas. */
async function starsOf(areaId, groups) {
  const rows = await countStars(areaId, groups.flat());
  return groups.map((tags) => addCounts(rows.splice(0, tags.length)));
}
async function rankOf(area, from, to) {
  const today = dayOf(api.serverNow());
  return rankDishes(await api.countDishes(keepDishes(await api.readDishes(), area.dishes, "").filter(({ day }) => day >= from && day <= to && day <= today)));
}
/** Todo lo de un servicio: calificaciones, comentarios, VOC y ánimos; en el comedor también los platillos y en vigilancia las visitas. */
export async function readArea(area, from, to, depts) {
  const now = api.serverNow();
  const today = dayOf(now);
  const [tags, stretches] = [coverOf(from, to, today), stretchesOf(from, to, today)];
  api.forgetCounts(); // se cuenta otra vez: el propietario pudo eliminar un envío desde otro equipo
  const signs = ["good", "bad"].flatMap((sign) => area.aspects.map(([id]) => tags.map((tag) => `${tag}|${sign}|${id}`)));
  const [stars, chosen, sent, visits, dishes] = await Promise.all([
    starsOf(area.id, [...stretches.map((each) => each.tags), ...area.options.map(([id]) => tags.map((tag) => `${tag}|${id}`)), ...area.menus.map(([id]) => tags.map((tag) => `${tag}|menu-${id}`))]),
    api.countTags(area.id, signs.flat()), lists().listSent(area.id, { from, to, tags }), area.id === "vigilancia" ? lists().listAllVisits(from, to) : null, area.id === "comedor" ? rankOf(area, from, to) : null,
  ]);
  const [days, options] = [stars.splice(0, stretches.length), stars.splice(0, area.options.length)];
  const reasons = signs.map((group) => chosen.splice(0, group.length).reduce((sum, count) => sum + count, 0));
  return areaSheets(area, { from, to, now, stretches: stretches.map((each, i) => ({ ...each, counts: days[i] })), options, menus: stars, good: reasons.slice(0, area.aspects.length), bad: reasons.slice(area.aspects.length), ...sent, visits, dishes, depts });
}
export const readDishes = async (area, from, to) => [dishSheet(await rankOf(area, from, to))];
export const readVisits = async (from, to, depts) => [visitSheet(await lists().listAllVisits(from, to), depts)];

/** Los días de tiempo extra con sus inscritos. [isOwner]: también su camión, su celular y su domicilio. */
export async function readExtras(from, to, isOwner, depts) {
  const { listExtraDays, listSignedOf, readTrips } = lists();
  const events = (await listExtraDays(from, to)).sort((a, b) => (`${a.day}${a.start}` < `${b.day}${b.start}` ? -1 : 1));
  const people = await listSignedOf(events.map(({ id }) => id));
  const wanted = events.map(({ day, worked }, i) => ({ day, numbers: [...new Set([...people[i].filter(({ state }) => state === "yes"), ...worked].map(({ number }) => number))] }));
  const trips = isOwner ? await readTrips(wanted) : events.map(() => new Map());
  return extraSheets(events.map((event, i) => ({ event, opener: openerOf(event), people: people[i], trips: trips[i] })), { depts, routes: areaOf("transporte").posts.filter(({ kind }) => kind === "route"), isOwner });
}
/** Los pasajeros de cada día. [data]: lo que da useStore. */
export async function readRiders(from, to, data) {
  const routes = liveRoutes(data.today);
  const [weekly, singles, boarding] = await Promise.all([Promise.all(routes.map(({ id }) => api.listRiders(id, ["week", "off"]))), lists().listSingles(from, to), lists().listBoarding(from, to)]);
  const isCalled = (day) => { const extras = data.extra.filter((event) => event.day === day); return !extras.length || extras.some(({ cancelled }) => !cancelled); };
  return riderSheets({ days: daysOf(from, to), routes, riders: [...weekly.flat(), ...singles], boarding, runs: (id, day) => isRunning(data, id, day, data.today), isCalled });
}
