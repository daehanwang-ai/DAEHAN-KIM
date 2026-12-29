// Panel de transporte: quién va en cada ruta, quién subió y a quién hay que llamar.
import { isRunning } from "./agenda.js";
import { html, useEffect, useState } from "./html.js";
import { api } from "./api.js";
import { liveRoutes } from "./camion.js";
import { peopleTitle, phoneTitle, telOf, whatsappOf } from "./gente.js";
import { translate } from "./idioma.js";
import { addDays, dayTitle, routeName, routeTimes, toCsv } from "./logic.js";
import { ridersOn } from "./padron.js";
import { loadPortal, useStore } from "./store.js";
import { Await, Empty, Icon, ProblemText, saveFile, toast, useAction, useLoad, useReturn } from "./ui.js";

const REASONS = ["No contesta", "Enfermedad", "Llegó por su cuenta", "Permiso o vacaciones", "Se le hizo tarde", "Ya no trabaja aquí"];
const missingText = ({ name }, route) => `Hola, ${name}. Te escribimos de transporte: hoy no subiste al camión (${route}). ¿Todo bien?`;

export function Passengers() {
  const data = useStore();
  const { today } = data;
  const [day, setDay] = useState(today);
  const [open, setOpen] = useState(null); // ruta abierta
  useEffect(() => { loadPortal(); }, []);
  const routes = liveRoutes(today);
  const extras = data.extra.filter((each) => each.day === day);
  const whens = extras.length && extras.every(({ cancelled }) => cancelled) ? ["week"] : ["week", day]; // si el tiempo extra se canceló, nadie espera ese camión
  const counts = useLoad(async () => Object.fromEntries(await Promise.all(routes.map(async ({ id }) => [id, (await Promise.all(whens.map((when) => api.countRiders(id, when)))).reduce((a, b) => a + b, 0)]))), [day, routes.length, whens.length]);
  useReturn(counts.reload);
  const exporting = useAction();
  const month = day.slice(0, 7);
  const download = () => exporting.run(async () => {
    const lists = (await api.listBoarding(month)).sort((a, b) => (`${a.day}${a.name}` < `${b.day}${b.name}` ? -1 : 1));
    const rows = lists.flatMap(({ day: date, name, missing }) => missing.map((person) => [date, name, person.number, person.name, person.stop, person.note]));
    saveFile(new Blob([toCsv([["Fecha", "Ruta", "Número de empleado", "Nombre", "Parada", "Motivo"].map((title) => translate(title)), ...rows])], { type: "text/csv;charset=utf-8" }), `semex-no-subieron-${month}.csv`);
  }, "No se pudo preparar el archivo.");
  const downloadDay = () => exporting.run(async () => {
    const riders = (await Promise.all(routes.map(({ id }) => api.listRiders(id, whens)))).flat();
    const single = new Set(riders.filter(({ when }) => when === day).map(({ number }) => number)); // si ese día pidió otra ruta, va en esa
    const rows = routes.flatMap((post) => ridersOn(riders.filter(({ route, when, number }) => route === post.id && (when === day || !single.has(number))), day, post.stops)
      .map(({ stop, number, name, phone, when }) => [day, routeName(post), post.stops.find((each) => each.name === stop)?.time ?? "", stop, number, name, phoneTitle(phone), translate(when === day ? "Lo pidió para ese día" : "Todas las semanas")]));
    saveFile(new Blob([toCsv([["Fecha", "Ruta", "Hora", "Parada", "Número de empleado", "Nombre", "Celular", "Camión"].map((title) => translate(title)), ...rows])], { type: "text/csv;charset=utf-8" }), `semex-pasajeros-${day}.csv`);
  }, "No se pudo preparar el archivo.");
  return html`<section class="box"><div class="section-head"><h2>Pasajeros</h2><div class="period-nav"><button type="button" class="icon-button" onClick=${() => setDay(addDays(day, -1))}><${Icon} name="previous" label="Día anterior" /></button><strong>${dayTitle(day, today)}</strong><button type="button" class="icon-button" disabled=${day >= addDays(today, 14)} onClick=${() => setDay(addDays(day, 1))}><${Icon} name="next" label="Día siguiente" /></button></div></div>
    ${extras.map((event) => html`<p key=${event.id} class="meta"><span>${`Tiempo extra, ${event.start} a ${event.end}`}</span>${event.cancelled && html`<span class="badge bad">Cancelado</span>`}</p>`)}
    ${!routes.length && html`<${Empty} title="Primero publica las rutas" />`}
    <ul class="rows publications">${routes.map((post) => {
      const runs = isRunning(data, post.id, day, today);
      return html`<li key=${post.id} class="record"><div><strong>${routeName(post)}</strong><p class="hint">${routeTimes({ ...post, shift: "" })}${counts.data && `, ${counts.data[post.id]} ${counts.data[post.id] === 1 ? "inscrito" : "inscritos"}`}</p>${!runs && html`<p><span class="badge bad">Ese día no pasa</span></p>`}</div>
        <div class="buttons"><button type="button" class="button outline small" aria-label=${`${open === post.id ? "Cerrar" : "Ver"} lista de ${routeName(post)}`} aria-expanded=${open === post.id ? "true" : "false"} onClick=${() => setOpen(open === post.id ? null : post.id)}>${open === post.id ? "Cerrar lista" : "Ver lista"}</button></div>
        ${open === post.id && html`<div class="roster"><${Boarding} key=${`${post.id}${whens}`} post=${post} day=${day} whens=${whens} /></div>`}</li>`;
    })}</ul>
    ${routes.length > 0 && html`<div class="buttons"><button type="button" class="button outline small" disabled=${exporting.busy} onClick=${downloadDay}><${Icon} name="download" />Descargar pasajeros de este día</button><button type="button" class="link" disabled=${exporting.busy} onClick=${download}><${Icon} name="download" />${exporting.busy ? "Preparando" : "Descargar los que no subieron este mes"}</button></div>`}<${ProblemText}>${exporting.problem}<//></section>`;
}

/** Lista de una ruta en un día: se marca quién subió y se guarda una vez. */
function Boarding({ post, day, whens }) {
  const { today } = useStore();
  const [aboard, setAboard] = useState(null); // números de quienes subieron
  const [notes, setNotes] = useState({});
  const list = useLoad(async () => {
    const [riders, saved] = await Promise.all([api.listRiders(post.id, [...whens, "off"]), api.readBoarding(day, post.id)]); // off: quien dejó su lugar
    setAboard((marked) => marked ?? new Set(saved?.aboard ?? [])); // al actualizar no se pierde lo que ya se marcó
    setNotes((old) => ({ ...Object.fromEntries((saved?.missing ?? []).map(({ number, note }) => [number, note])), ...old }));
    return { riders, saved };
  }, []);
  useReturn(list.reload);
  const { busy, problem, run } = useAction();
  const timeOf = (stop) => post.stops.find(({ name }) => name === stop)?.time;
  return html`<${Await} of=${list}>${({ riders, saved }) => {
    const expected = ridersOn(riders, day, post.stops);
    const away = riders.filter(({ number, skip }) => skip.includes(day) && !expected.some((rider) => rider.number === number));
    const missing = expected.filter(({ number }) => !aboard.has(number));
    const toggle = (number) => { const next = new Set(aboard); if (!next.delete(number)) next.add(number); setAboard(next); };
    const save = async (marks = notes) => {
      if (await run(() => api.saveBoarding({ day, route: post.id, name: routeName(post), aboard: expected.filter(({ number }) => aboard.has(number)).map(({ number }) => number), missing: missing.map(({ number, name, stop }) => ({ number, name, stop, note: marks[number] ?? "" })) }))) return;
      toast("Lista guardada"); list.setData({ riders, saved: { at: api.serverNow() } });
    };
    const told = away.length > 0 && html`<p class="hint"><span>Avisaron que no suben: <span class="text">${away.map(({ name }) => name).join(", ")}</span></span></p>`;
    const release = html`<${Release} riders=${riders.filter(({ when }) => when === "week")} onDone=${list.reload} />`;
    const refresh = html`<button type="button" class="link" onClick=${list.reload}><${Icon} name="refresh" />Actualizar</button>`;
    if (!expected.length) return html`<${Empty} title="Nadie inscrito para ese día" /><div class="buttons">${refresh}</div>${told}${release}`;
    return html`<div class="buttons"><button type="button" class="button outline small" onClick=${() => setAboard(new Set(expected.map(({ number }) => number)))}>Subieron todos</button><span class="hint">${aboard.size} de ${expected.length}</span>${refresh}</div>
      ${[...new Set(expected.map(({ stop }) => stop))].map((stop) => html`<div key=${stop}><h3><span class="text">${[timeOf(stop), stop].filter(Boolean).join(" ")}</span> <small>${peopleTitle(expected.filter((rider) => rider.stop === stop).length)}</small></h3><ul>${expected.filter((rider) => rider.stop === stop).map((rider) => html`<li key=${rider.number}><label class="check"><input type="checkbox" checked=${aboard.has(rider.number)} onChange=${() => toggle(rider.number)} /><span class="text">${rider.name}</span></label></li>`)}</ul></div>`)}
      ${told}
      <${ProblemText}>${problem}<//><div class="buttons"><button type="button" class="button" disabled=${busy} onClick=${() => save()}>${busy ? "Guardando" : "Guardar quién subió"}</button></div>
      ${saved && missing.length > 0 && html`<h3>No subieron: ${missing.length}</h3><ul class="rows missing">${missing.map((rider) => html`<li key=${rider.number} class="record"><div><strong class="text">${rider.name}</strong><p class="hint"><span class="text">${rider.stop}</span><span>${phoneTitle(rider.phone)}</span></p></div>
          <div class="buttons"><a class="button small" href=${telOf(rider.phone)} aria-label=${`Llamar a ${rider.name}`}><${Icon} name="phone" />Llamar</a><a class="button outline small" href=${whatsappOf(rider.phone, missingText(rider, routeName(post)))} target="_blank" rel="noopener noreferrer" aria-label=${`WhatsApp a ${rider.name}`}>WhatsApp</a>
            <select aria-label=${`Motivo de ${rider.name}`} value=${notes[rider.number] ?? ""} onChange=${(event) => { const next = { ...notes, [rider.number]: event.target.value }; setNotes(next); save(next); }}><option value="">Motivo</option>${[...REASONS, ...(notes[rider.number] && !REASONS.includes(notes[rider.number]) ? [notes[rider.number]] : [])].map((reason) => html`<option key=${reason} value=${reason}>${reason}</option>`)}</select></div></li>`)}</ul>`}
      ${saved && !missing.length && html`<p class="hint">Subieron todos. Guardado ${dayTitle(day, today).toLowerCase()}.</p>`}${release}`;
  }}<//>`;
}

/** Cada persona elige su parada una sola vez. Aquí se le permite elegir otra. */
function Release({ riders, onDone }) {
  const { busy, problem, run } = useAction();
  const free = async (rider) => { if (!(await run(() => api.freeRider(rider)))) { toast("Listo. Ya puede elegir otra parada."); onDone(); } };
  return riders.length > 0 && html`<details class="avoid"><summary>Permitir que alguien elija otra parada</summary><ul class="rows">${[...riders].sort((a, b) => a.name.localeCompare(b.name)).map((rider) => html`<li key=${rider.number} class="record"><div><strong class="text">${rider.name}</strong><p class="hint"><span class="text">${rider.stop}</span>${!rider.days.length && html`<span>Dejó su lugar</span>`}</p></div>
      ${rider.free ? html`<span class="badge good">Ya puede elegir otra</span>` : html`<button type="button" class="button outline small" disabled=${busy} aria-label=${`Permitir otra parada a ${rider.name}`} onClick=${() => free(rider)}>Permitir</button>`}</li>`)}</ul><${ProblemText}>${problem}<//></details>`;
}
