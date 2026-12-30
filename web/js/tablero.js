// Tablero por categoría: tiempo extra, camión, visitas, dormitorio, mantenimiento y limpieza. Lo usan el panel principal y el de cada área.
import { html, useEffect, useState } from "./html.js";
import { api } from "./api.js";
import { liveRoutes } from "./camion.js";
import { CountBars } from "./charts.js";
import { peopleTitle } from "./gente.js";
import { useSigned } from "./horas.js";
import { translate } from "./idioma.js";
import { bucketsOf, countTiles, dayTitle, routeName } from "./logic.js";
import { areaOf, countExtra, openerOf, useStore } from "./store.js";
import { Await, useLoad, useReturn } from "./ui.js";

const Card = ({ title, href, link, value, note, isLate, children }) => html`<section class="chart"><div class="section-head"><h2>${title}</h2><a class="link" href=${href}>${link}</a></div>
  <p class=${`headline ${isLate ? "late" : ""}`}><strong>${value}</strong><span>${note}</span></p>${children}</section>`;

const OPEN = 3; // días que se ven desplegados; cada uno pregunta cuántos van de cada departamento
/** Quién va a los días de tiempo extra que vienen: cuántos de cada departamento y cuántos de apoyo. Los nombres están en la lista de cada día. */
function ExtraBoard() {
  const { today, extra, counts } = useStore();
  const coming = extra.filter(({ day, cancelled }) => day >= today && !cancelled);
  const count = () => { for (const { id } of coming) countExtra(id); };
  useEffect(count, [coming.length]);
  useReturn(count);
  const people = coming.map(({ id }) => counts[id]?.people ?? null);
  return html`<${Card} title="Tiempo extra: quién va, por departamento" href="#/admin/owner/extra" link="Ver días" value=${people.includes(null) ? "–" : people.reduce((sum, count) => sum + count, 0)} note="inscritos en los días que vienen">
    ${coming.length ? coming.map((event, i) => html`<${ExtraFold} key=${event.id} event=${event} people=${people[i]} isFirst=${i < OPEN} />`) : html`<p class="hint">No hay días de tiempo extra abiertos.</p>`}<//>`;
}
function ExtraFold({ event, people, isFirst }) {
  const { today } = useStore();
  const [isOpen, setOpen] = useState(isFirst);
  const day = translate(dayTitle(event.day, today));
  return html`<details class="fold" open=${isOpen} onToggle=${({ currentTarget }) => setOpen(currentTarget.open)}><summary><span><b>${openerOf(event)}</b> <small>${`${day}, ${translate(`${event.start} a ${event.end}`)}`}</small></span><strong>${people === null ? "–" : peopleTitle(people)}</strong></summary>
    ${isOpen && html`<${ExtraRows} event=${event} people=${people} />`}<p><a class="link" href=${`#/admin/owner/extra/${event.id}`} aria-label=${`Ver lista del ${day}, ${openerOf(event)}`}>Ver lista</a></p></details>`;
}
function ExtraRows({ event, people }) {
  const signed = useSigned(event, people);
  return html`<${Await} of=${signed}>${(rows) => html`<${CountBars} rows=${rows.map(({ name, count, isSupport }) => ({ label: name, count, note: isSupport ? "apoyo" : "" }))} empty="Nadie se ha inscrito todavía" />`}<//>`;
}

/** Cuántas personas suben en cada ruta y en cada parada. No depende del periodo: es quien está inscrito hoy. */
export function BusBoard() {
  const { today } = useStore();
  const routes = liveRoutes(today);
  const counts = useLoad(() => api.countStops(routes), [routes.map(({ id }) => id)]);
  useReturn(counts.reload);
  const total = counts.data && routes.reduce((sum, { id }) => sum + (counts.data[id]?.total ?? 0), 0);
  return html`<${Card} title="Camión: quién sube y dónde" href="#/admin/transporte/pasajeros" link="Ver nombres" value=${total ?? "–"} note="inscritos en todas las rutas">
    ${!routes.length ? html`<p class="hint">Todavía no hay rutas publicadas.</p><p><a class="link" href="#/admin/transporte/publicar">Publicar la primera ruta</a></p>` : html`<${Await} of=${counts}>${(data) => routes.map((post, _, all) => {
      const { total: people, stops } = data[post.id];
      const top = Math.max(1, ...all.flatMap(({ id }) => Object.values(data[id].stops))); // la misma escala en todas las rutas
      const rows = post.stops.map(({ time, name }) => ({ label: `${time} ${name}`, count: stops[name] }));
      const lost = people - rows.reduce((sum, { count }) => sum + count, 0); // su parada ya no está en la ruta
      return html`<details key=${post.id} class="fold" open=${routes.length < 5}><summary><span>${routeName(post)}</span><strong>${peopleTitle(people)}</strong></summary><${CountBars} isWritten rows=${rows} top=${top} />${lost > 0 && html`<p class="hint">Falta que elijan otra parada: ${lost}</p>`}</details>`;
    })}<//>`}<//>`;
}

/** Visitas del periodo por decisión. [turn]: cambia con cada decisión, para volver a contarlas. */
function VisitBoard({ period, turn }) {
  const list = useLoad(async () => {
    const [first, last] = period.kind === "year" ? ["01-01", "12-31"].map((end) => `${period.start}-${end}`) : [bucketsOf(period)[0], bucketsOf(period).at(-1)].map(({ tag }) => tag.slice(1));
    const [waiting, visits] = await Promise.all([api.countNewVisits(), api.listVisits(first, last)]);
    return { waiting, visits };
  }, [period.start, turn]);
  useReturn(list.reload);
  const { waiting = 0, visits = [] } = list.data ?? {};
  const rows = [["yes", "Autorizadas"], ["no", "No autorizadas"], ["new", "Por autorizar"]].map(([status, label]) => { const own = visits.filter((visit) => visit.status === status); return { label, count: own.length, note: own.length ? peopleTitle(own.reduce((sum, { people }) => sum + people, 0)) : "" }; });
  return html`<${Card} title="Visitas" href="#/admin/vigilancia/visitas" link="Ver visitas" value=${list.data ? waiting : "–"} note="por autorizar" isLate=${waiting > 0}>
    <${Await} of=${list}>${() => html`<${CountBars} rows=${visits.length ? rows : []} empty="Sin visitas en este periodo" />`}<//><//>`;
}

const openNote = ({ open }) => (open ? `${open} sin resolver` : "");
/** Solicitudes de un área por zona o por servicio. [vocs]: las del periodo, o null si solo se tienen las que siguen abiertas ([open]). */
function AskBoard({ id, vocs, open }) {
  const area = areaOf(id);
  return html`<${Card} title=${`${area.name}: ${area.zones ? "por zona" : "por servicio"}`} href=${`#/admin/${id}/voc`} link="Ver solicitudes" value=${open.length} note="sin resolver" isLate=${open.length > 0}>
    <${CountBars} rows=${countTiles(area, vocs ?? open).map((row) => ({ ...row, note: vocs ? openNote(row) : "" }))} empty=${vocs ? "Sin solicitudes en este periodo" : "Nada sin resolver"} /><//>`;
}
export const askRows = (area, vocs) => countTiles(area, vocs).map((row) => ({ ...row, note: openNote(row) }));

/** Todo lo que se pide en la planta, separado por categoría. [rows]: lo que el comparativo ya cargó de cada área. */
export function Categories({ rows, period, turn }) {
  const rowOf = (id) => rows.find(({ area }) => area.id === id);
  return html`<div class="charts"><${ExtraBoard} />${rowOf("transporte") && html`<${BusBoard} />`}${rowOf("vigilancia") && html`<${VisitBoard} period=${period} turn=${turn} />`}
    ${["dormitorio", "mantenimiento", "limpieza"].map(rowOf).filter(Boolean).map(({ area, vocs, all }) => html`<${AskBoard} key=${area.id} id=${area.id} vocs=${all} open=${vocs} />`)}</div>`;
}
