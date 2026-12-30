// Panel: tiempo extra. El propietario abre los días de cada departamento; RH y él ven quién se inscribió, de dónde es, y lo comparan con quien trabajó.
import { closingOf, hoursOf } from "./agenda.js";
import { TwoTexts } from "./anuncios.js";
import { html, useEffect, useRef, useState } from "./html.js";
import { api } from "./api.js";
import { Month } from "./calendario.js";
import { Download, lists, readExtras } from "./descargar.js";
import { readTextFile } from "./files.js";
import { deptName } from "./gente.js";
import { translate } from "./idioma.js";
import { extraSheets, rangeOf, RESULTS, signedRows, toBook } from "./libros.js";
import { addDays, cleanNumber, clockOf, dayOf, dayTitle, isNumber, momentTitle, movePeriod, periodTitle } from "./logic.js";
import { ADDRESS, cleanAddress, countByDept, deptRows, readWorked, stopRows } from "./padron.js";
import { areaOf, countExtra, loadPortal, openerOf, useStore, useWatch } from "./store.js";
import { Await, Confirm, Dialog, Empty, Field, Icon, ProblemText, saveFile, Segments, Select, toast, useAction, useLoad, useReturn } from "./ui.js";

const whenOf = ({ day, start, end }, today) => `${dayTitle(day, today)}, ${start} a ${end}`;
// Cada parte se traduce aparte: el nombre de un departamento puede no estar en el diccionario
const dayAndOpener = (event, today) => `${translate(dayTitle(event.day, today))}, ${openerOf(event)}`;
const nameOf = (event, today) => [openerOf(event), translate(dayTitle(event.day, today)), translate(`${event.start} a ${event.end}`)].join(", ");

export function ExtraPanel({ item, isOwner, base }) {
  return item ? html`<${ExtraDay} key=${item} id=${item} isOwner=${isOwner} base=${base} />` : html`<${ExtraDays} isOwner=${isOwner} base=${base} />`;
}

/** Cuántos van de cada departamento: { isSupport } marca a los que no son del que abrió el día. Se cuenta otra vez cuando cambia el total ([people]); mientras tanto se sigue viendo la cuenta anterior. */
export function useSigned(event, people) {
  const { depts } = useStore();
  const isCounted = people !== null && people !== undefined;
  const counts = useLoad(async () => (people ? api.countSigned(event.id, depts.map(({ id }) => id)) : isCounted && {}), [event.id, people, depts.length]);
  const last = useRef(null);
  if (counts.data) last.current = counts.data;
  return { ...counts, loading: !last.current && !counts.error, data: last.current && deptRows(last.current, event, depts) };
}
function From({ event, people }) {
  const { data } = useSigned(event, people);
  return data?.length > 0 && html`<ul class="origin">${data.map(({ id, name, count, isSupport }) => html`<li key=${id} class=${`from ${isSupport ? "support" : ""}`}>${name} <strong>${count}</strong>${isSupport && " (apoyo)"}</li>`)}</ul>`;
}

// ---------------------------------------------------------------- Días
/** Qué se pierde al borrar un día. [people]: cuántos se inscribieron, o null si todavía no se sabe. */
function eraseText({ day, start, cancelled }, people) {
  if (closingOf(day, start) <= api.serverNow()) return "Se borran la lista de inscritos y la asistencia registrada. Si las necesitas, descárgalas antes. No se puede deshacer."; // ya empezó o ya pasó
  if (people === 0) return "Desaparece de esta lista y del calendario de los empleados. No se puede deshacer.";
  return [people > 0 && (people === 1 ? "Hay 1 inscrito." : `Hay ${people} inscritos.`), "Se borran la lista y el camión que pidieron para ese día.", !cancelled && "A los inscritos les aparece que se canceló.", "No se puede deshacer."].filter(Boolean).map((text) => translate(text)).join(" ");
}
function ExtraDays({ isOwner, base }) {
  const { today, extra, counts, depts } = useStore();
  const [month, setMonth] = useState(today.slice(0, 7));
  const past = useLoad(() => api.listExtra(month), [month]);
  const [editing, setEditing] = useState(null); // día abierto; {} es uno nuevo
  const [cancelling, setCancelling] = useState(null);
  const [erasing, setErasing] = useState(null);
  const { busy, problem, run } = useAction();
  const coming = extra.filter(({ day }) => day >= today);
  useEffect(() => { loadPortal(); }, []);
  const count = () => { for (const { id } of coming) countExtra(id); };
  useEffect(count, [coming.length]);
  useWatch(count, 65e3);
  const cancel = async () => {
    const { id, at: _, ...event } = cancelling;
    if (!(await run(async () => { await api.saveExtra([{ ...event, id, cancelled: !event.cancelled }]); await loadPortal(); }))) { setCancelling(null); toast(event.cancelled ? "El día vuelve a estar disponible" : "Día cancelado. Los inscritos lo ven en su calendario."); }
  };
  const erase = async () => { if (!(await run(async () => { await api.removeExtra(erasing.id); await loadPortal(); }))) { setErasing(null); past.reload(); toast("Día borrado"); } };
  const row = (event, people) => html`<li key=${event.id} class="record"><div><strong>${openerOf(event)}</strong><p>${whenOf(event, today)}</p>
      <p class="hint">${[people !== null && people !== undefined && `${people} ${people === 1 ? "inscrito" : "inscritos"}`, event.need > 0 && `se necesitan ${event.need}`].filter(Boolean).join(", ")}</p>${people > 0 && html`<${From} event=${event} people=${people} />`}
      ${event.cancelled ? html`<p><span class="badge bad">Cancelado</span></p>` : event.day >= today ? html`<p class="hint">Cierra: ${momentTitle(event.closes, today).toLowerCase()}</p>` : html`<p><span class=${`badge ${event.workedAt ? "done" : "warn"}`}>${event.workedAt ? "Asistencia registrada" : "Falta comparar asistencia"}</span></p>`}</div>
    <div class="buttons"><a class="button small" href=${`${base}/${event.id}`} aria-label=${`Ver lista del ${dayAndOpener(event, today)}`}>Ver lista</a>${isOwner && event.day >= today && html`<button type="button" class="button outline small" aria-label=${`Editar el ${dayAndOpener(event, today)}`} onClick=${() => { countExtra(event.id, true); setEditing(event); }}>Editar</button><button type="button" class="link" aria-label=${`${event.cancelled ? "Reactivar" : "Cancelar"} el ${dayAndOpener(event, today)}`} onClick=${() => setCancelling(event)}>${event.cancelled ? "Reactivar" : "Cancelar"}</button>`}
      ${isOwner && html`<button type="button" class="link danger" aria-label=${`Borrar el ${dayAndOpener(event, today)}`} onClick=${() => { countExtra(event.id, true); setErasing(event); }}>Borrar</button>`}</div></li>`;
  return html`<section class="box"><div class="section-head"><h2>Tiempo extra</h2><div class="buttons"><${Download} key=${month} name="tiempo-extra" start=${rangeOf({ kind: "month", start: month })} read=${(from, to) => readExtras(from, to, isOwner, depts)} hint=${isOwner ? "Una hoja con los inscritos de cada día, su camión y su domicilio, y otra con los totales." : "Una hoja con los inscritos de cada día y otra con los totales."} />${isOwner && html`<button type="button" class="button small" onClick=${() => setEditing({})}><${Icon} name="add" />Abrir días</button>`}</div></div>
      ${coming.length ? html`<ul class="rows publications">${coming.map((event) => row(event, counts[event.id]?.people))}</ul>` : html`<${Empty} title="No hay días abiertos">${isOwner ? "Elige las fechas en el calendario y los empleados se inscriben desde el suyo." : "Servicios Generales abre los días."}<//>`}</section>
    <section class="box"><div class="section-head"><h2>Días anteriores</h2><div class="period-nav"><button type="button" class="icon-button" onClick=${() => setMonth(movePeriod({ kind: "month", start: month }, -1).start)}><${Icon} name="previous" label="Mes anterior" /></button><strong>${periodTitle({ kind: "month", start: month })}</strong><button type="button" class="icon-button" disabled=${month >= today.slice(0, 7)} onClick=${() => setMonth(movePeriod({ kind: "month", start: month }, 1).start)}><${Icon} name="next" label="Mes siguiente" /></button></div></div>
      <${Await} of=${past}>${(events) => { const done = events.filter(({ day }) => day < today).sort((a, b) => (a.day < b.day ? 1 : -1)); return done.length ? html`<ul class="rows">${done.map((event) => row(event))}</ul>` : html`<${Empty} title="Sin tiempo extra en este mes" />`; }}<//></section>
    ${editing && html`<${Dialog} title=${editing.id ? `Editar ${nameOf(editing, today)}` : "Abrir días de tiempo extra"} onClose=${() => setEditing(null)}><${ExtraForm} event=${editing.id ? editing : null} isTaken=${Boolean(editing.id) && counts[editing.id]?.people !== 0} onDone=${() => setEditing(null)} /><//>`}
    ${cancelling && html`<${Confirm} title=${`${cancelling.cancelled ? "Reactivar" : "Cancelar"} ${nameOf(cancelling, today)}`} action=${cancelling.cancelled ? "Reactivar" : "Cancelar el día"} keep="Cerrar" busy=${busy} problem=${problem} onConfirm=${cancel} onClose=${() => setCancelling(null)}>${cancelling.cancelled ? "Los empleados podrán inscribirse otra vez." : "Se verá como cancelado en el calendario. La lista de inscritos no se borra."}<//>`}
    ${erasing && html`<${Confirm} title=${`Borrar ${nameOf(erasing, today)}`} action="Borrar" keep="Cerrar" busy=${busy} problem=${problem} onConfirm=${erase} onClose=${() => setErasing(null)}>${eraseText(erasing, counts[erasing.id]?.people)}<//>`}`;
}

const BEFORE = [["0", "El mismo día"], ["1", "1 día antes"], ["2", "2 días antes"], ["3", "3 días antes"], ["5", "5 días antes"], ["7", "7 días antes"]];
/** Abre varios días con el mismo horario, o corrige uno. [isTaken]: ya hay inscritos y su fecha no se mueve, porque dijeron que sí a ese día. */
export function ExtraForm({ event, isTaken, onDone }) {
  const { today, depts } = useStore();
  const [month, setMonth] = useState((event?.day ?? today).slice(0, 7));
  const [days, setDays] = useState(event ? [event.day] : []);
  const [data, setData] = useState(() => ({
    start: "08:00", end: "16:00", need: "", depts: null, text: "", textKo: "", bus: true, before: "1", time: "15:00", ...event, ...(event && { need: event.need ? String(event.need) : "", before: String(Math.round((Date.parse(event.day) - Date.parse(dayOf(event.closes))) / 86_400_000)), time: clockOf(event.closes) }),
  }));
  const { busy, problem, run, setProblem } = useAction();
  const edit = (part) => { setData((old) => ({ ...old, ...part })); setProblem(null); };
  const toggle = (day) => { if (day < today) return; setDays(event ? [day] : days.includes(day) ? days.filter((other) => other !== day) : [...days, day].sort()); setProblem(null); };
  const before = BEFORE.some(([id]) => id === data.before) ? BEFORE : [...BEFORE, [data.before, `${data.before} días antes`]];
  const save = async (submit) => {
    submit.preventDefault();
    const { start, end, depts: chosen, text, textKo, bus, time } = data;
    if (!chosen) return setProblem("Elige qué departamento abre el tiempo extra.");
    if (!days.length) return setProblem("Toca en el calendario los días de tiempo extra.");
    if (!start || !end || start === end) return setProblem("Escribe a qué hora empieza y a qué hora termina.");
    if (data.need && !(Number.isInteger(Number(data.need)) && Number(data.need) > 0)) return setProblem("Las personas que se necesitan deben ser un número.");
    if (!time) return setProblem("Escribe a qué hora cierran las inscripciones.");
    const rows = days.map((day) => ({ ...(event && { id: event.id, cancelled: event.cancelled }), day, start, end, need: Number(data.need) || 0, depts: chosen, text: text.trim(), textKo: textKo.trim(), bus, closes: closingOf(addDays(day, -Number(data.before)), time) }));
    if (!event && rows.some(({ closes }) => closes <= api.serverNow())) return setProblem("Con ese cierre, las inscripciones de un día ya habrían terminado. Cambia la fecha o el cierre.");
    if (!(await run(async () => { await api.saveExtra(rows); await loadPortal(); }))) { toast(event ? "Cambios guardados" : days.length === 1 ? "Día publicado en el calendario" : `${days.length} días publicados en el calendario`); onDone(); }
    return undefined;
  };
  const chip = (name, isOn, next) => html`<button type="button" key=${name} class="chip" aria-pressed=${isOn ? "true" : "false"} onClick=${() => edit({ depts: next })}>${name}</button>`;
  const other = (id) => { const next = data.depts?.includes(id) ? data.depts.filter((each) => each !== id) : [...data.depts ?? [], id]; return next.length ? next : null; };
  return html`<form class="stack" onSubmit=${save} novalidate>
    <fieldset class="choices"><legend>¿Qué departamento abre el tiempo extra?</legend><div class="chips">${depts.map(({ id, name }) => chip(name, data.depts?.includes(id), other(id)))}${chip("Toda la planta", data.depts?.length === 0, [])}</div>
      <p class="hint">${data.depts?.length > 1 ? "Los departamentos elegidos llevan una sola lista. Si quieres listas separadas, publica cada uno aparte." : "Los empleados ven el nombre. A quien es de otro departamento se le pregunta antes de inscribirlo como apoyo."}</p></fieldset>
    <div class="field"><span class="label">${event ? "Fecha" : "Días. Puedes tocar varios"}</span>${isTaken ? html`<p>${dayTitle(event.day, today)}</p><p class="hint">Ya hay inscritos. Para cambiar la fecha, cancela este día y abre otro.</p>`
      : html`<${Month} month=${month} onMonth=${setMonth} items=${() => []} chosen=${days} onChoose=${toggle} />${days.length > 0 && html`<p class="hint">${days.map((day) => dayTitle(day, today)).join(", ")}</p>`}`}</div>
    <div class="pair"><${Field} label="Empieza" type="time" value=${data.start} onInput=${(start) => edit({ start })} /><${Field} label="Termina" type="time" value=${data.end} onInput=${(end) => edit({ end })} /></div>
    <div class="pair"><${Select} label="Cierran las inscripciones" options=${before} value=${data.before} onChange=${(next) => edit({ before: next })} /><${Field} label="A las" type="time" value=${data.time} onInput=${(time) => edit({ time })} /></div>
    <${Field} label="Personas que se necesitan (opcional)" inputmode="numeric" value=${data.need} onInput=${(need) => edit({ need })} />
    <label class="check"><input type="checkbox" checked=${data.bus} onChange=${() => edit({ bus: !data.bus })} />Preguntar si necesitan camión</label>
    <${TwoTexts} value=${data} onChange=${edit} />
    <${ProblemText}>${problem}<//><button class="button" disabled=${busy}>${busy ? "Guardando" : event ? "Guardar" : "Publicar en el calendario"}</button></form>`;
}

// ---------------------------------------------------------------- Lista de un día
const SUPPORT = "apoyo"; // filtro de quienes son de otro departamento
/** [isOwner]: además ve en qué camión va cada quien y su domicilio, para pedir los taxis. */
function ExtraDay({ id, isOwner, base }) {
  const { today, depts } = useStore();
  const day = useLoad(async () => {
    const [event, people] = await Promise.all([api.readExtra(id), api.listSigned(id)]);
    if (!event) return null;
    const numbers = new Set([...people.filter(({ state }) => state === "yes"), ...event.worked].map(({ number }) => number));
    return { event, people, trips: isOwner ? (await lists().readTrips([{ day: event.day, numbers: [...numbers] }]))[0] : new Map() };
  }, []);
  useReturn(day.reload);
  const [show, setShow] = useState("all");
  const [dept, setDept] = useState("");
  const [bus, setBus] = useState(""); // "yes", van en camión; "no", los demás
  const [housing, setHousing] = useState(null); // a quién se le escribe el domicilio
  const [isMarking, setMarking] = useState(false);
  const [adds, setAdds] = useState(false);
  const { busy, problem, run } = useAction();
  return html`<${Await} of=${day}>${(found) => {
    if (!found) return html`<section class="box"><${Empty} title="Este día ya no existe" /><a class="link" href=${base}>Ver todos los días</a></section>`;
    const { event, people, trips } = found;
    const isChecked = event.workedAt > 0;
    const routes = areaOf("transporte").posts.filter(({ kind }) => kind === "route");
    const rows = signedRows({ event, people, trips }, { depts, routes });
    const shown = rows.filter((row) => (show === "all" || row.result === show) && (!bus || Boolean(row.trip.kind) === (bus === "yes")) && (!dept || (dept === SUPPORT ? row.isSupport : deptName(depts, row.dept) === dept)));
    const byDept = deptRows(countByDept(people), event, depts);
    const support = byDept.reduce((sum, row) => sum + (row.isSupport ? row.count : 0), 0);
    const total = people.filter(({ state }) => state === "yes").length;
    const count = (result) => rows.filter((row) => row.result === result).length;
    const stops = stopRows(rows.filter(({ result }) => result !== "extra").map(({ trip }) => trip));
    const riding = stops.reduce((sum, row) => sum + row.count, 0);
    const download = () => run(async () => saveFile(await toBook(extraSheets([{ event, opener: openerOf(event), people, trips }], { depts, routes, isOwner })), `semex-tiempo-extra-${event.day}.xlsx`), "No se pudo preparar el archivo.");
    const remove = (number) => run(async () => { await api.joinExtraFor(number, id, "no"); await day.reload(); toast(`${number} ya no está en la lista`); });
    return html`<a class="link" href=${base}><${Icon} name="back" />Todos los días</a>
      <section class="box"><div class="section-head"><div><h2>${openerOf(event)}</h2><p>${whenOf(event, today)}</p></div>${event.cancelled && html`<span class="badge bad">Cancelado</span>`}</div>
        <div class="stats"><div class="stat"><p class="stat-label">Inscritos</p><p class="stat-value">${total}</p></div>${event.need > 0 && html`<div class=${`stat ${total < event.need ? "late" : ""}`}><p class="stat-label">Se necesitan</p><p class="stat-value">${event.need}</p></div>`}${event.depts.length > 0 && html`<div class="stat"><p class="stat-label">Apoyo de otros departamentos</p><p class="stat-value">${support}</p></div>`}<div class="stat"><p class="stat-label">Horas por persona</p><p class="stat-value">${hoursOf(event)}</p></div>
          ${isChecked && html`<div class="stat"><p class="stat-label">Trabajaron</p><p class="stat-value">${event.worked.length}</p></div><div class=${`stat ${count("absent") ? "late" : ""}`}><p class="stat-label">No llegaron</p><p class="stat-value">${count("absent")}</p></div><div class="stat"><p class="stat-label">Sin inscribirse</p><p class="stat-value">${count("extra")}</p></div>`}</div>
        ${byDept.length > 0 && html`<div class="table-scroll"><table class="by-dept"><thead><tr><th>Departamento</th><th class="num">Inscritos</th></tr></thead><tbody>${byDept.map((row) => html`<tr key=${row.id}><th scope="row"><span>${row.name}</span>${row.isSupport && html` <span class="badge warn">Apoyo</span>`}</th><td class="num">${row.count}</td></tr>`)}<tr><th scope="row"><strong>Total</strong></th><td class="num"><strong>${total}</strong></td></tr></tbody></table></div>`}
        ${isOwner && total > 0 && html`<div class="table-scroll"><table class="by-dept by-stop"><thead><tr><th>Camión</th><th class="num">Personas</th></tr></thead><tbody>${stops.map((row) => html`<tr key=${`${row.route}|${row.stop}`}><th scope="row"><span class="text">${[row.time, row.stop].filter(Boolean).join(" ")}</span><small>${row.route}</small></th><td class="num">${row.count}</td></tr>`)}<tr><th scope="row">No van en camión</th><td class="num">${total - riding}</td></tr></tbody></table></div>`}</section>
      <section class="box"><div class="section-head"><h2>Lista</h2><div class="buttons"><button type="button" class="link" onClick=${day.reload}><${Icon} name="refresh" />Actualizar</button><button type="button" class="button small" onClick=${() => setMarking(true)}>${isChecked ? "Corregir asistencia" : "Comparar con asistencia"}</button><button type="button" class="button outline small" disabled=${busy} onClick=${download}><${Icon} name="download" />Descargar para Excel</button>${isOwner && html`<button type="button" class="button outline small" onClick=${() => setAdds(true)}>Agregar persona</button>`}</div></div>
        ${isChecked && html`<${Segments} label="Resultado" options=${[["all", `Todos (${rows.length})`], ["both", `Trabajaron (${count("both")})`], ["absent", `No llegaron (${count("absent")})`], ["extra", `Sin inscribirse (${count("extra")})`]]} value=${show} onChange=${setShow} />`}
        <div class="pair">${byDept.length > 1 && html`<${Select} label="Departamento" options=${[["", "Todos"], ...(support ? [[SUPPORT, `Apoyo de otros departamentos (${support})`]] : []), ...byDept.map(({ name }) => [name, name])]} value=${dept} onChange=${setDept} />`}
          ${riding > 0 && html`<${Select} label="Camión" options=${[["", "Todos"], ["yes", `Van en camión (${riding})`], ["no", `No van en camión (${total - riding})`]]} value=${bus} onChange=${setBus} />`}</div>
        <${ProblemText}>${problem}<//>
        ${shown.length ? html`<div class="table-scroll"><table class="people folds brief"><thead><tr><th>Nombre</th><th>Número</th><th>Departamento</th>${isChecked ? html`<th>Resultado</th>` : html`<th>Se inscribió</th>`}${isOwner && html`<th>Camión</th><th>Domicilio</th><th></th>`}</tr></thead><tbody>${shown.map((row) => html`<tr key=${row.number}><th scope="row" class="text">${row.name || "Sin nombre"}</th><td data-label="Número">${row.number}</td><td data-label="Departamento"><span>${row.dept ? deptName(depts, row.dept) : "–"}</span>${row.isSupport && html` <span class="badge warn">Apoyo</span>`}</td>
            ${isChecked ? html`<td data-label="Resultado"><span class=${`badge ${RESULTS[row.result][1]}`}>${RESULTS[row.result][0]}</span></td>` : html`<td data-label="Se inscribió">${momentTitle(row.at, today)}</td>`}${isOwner && html`<td class="trip" data-label="Camión"><${Icon} name="bus" />${row.trip.kind ? html`<span><span class="text">${[row.trip.time, row.trip.stop].filter(Boolean).join(" ")}</span><small>${row.trip.route}</small>${row.trip.kind === "week" && html`<small>Todas las semanas</small>`}</span>` : html`<span class="hint">No va en camión</span>`}</td>
              <td class="trip home" data-label="Domicilio">${trips.has(row.number) ? html`<${Icon} name="home" /><button type="button" class="link" aria-label=${`Domicilio de ${row.name}`} onClick=${() => setHousing(row)}>${row.address ? html`<span class="text">${row.address}</span>` : "Agregar domicilio"}</button>` : "–"}</td><td data-label="">${row.state === "yes" && html`<button type="button" class="link danger" disabled=${busy} aria-label=${`Quitar a ${row.name}`} onClick=${() => remove(row.number)}>Quitar</button>`}</td>`}</tr>`)}</tbody></table></div>` : html`<${Empty} title="Nadie en esta lista" />`}</section>
      ${isMarking && html`<${WorkedDialog} event=${event} people=${people} onSaved=${day.reload} onClose=${() => setMarking(false)} />`}
      ${adds && html`<${AddDialog} id=${id} onSaved=${day.reload} onClose=${() => setAdds(false)} />`}
      ${housing && html`<${AddressDialog} person=${housing} onSaved=${day.reload} onClose=${() => setHousing(null)} />`}`;
  }}<//>`;
}
function AddressDialog({ person, onSaved, onClose }) {
  const [address, setAddress] = useState(person.address);
  const { busy, problem, run } = useAction();
  const save = async (event) => {
    event.preventDefault();
    if (!(await run(() => api.saveAddress(person.number, cleanAddress(address))))) { toast("Domicilio guardado"); onSaved(); onClose(); }
  };
  return html`<${Dialog} title=${`Domicilio de ${person.name}`} onClose=${onClose}><form class="stack" onSubmit=${save} novalidate><${Field} label="Domicilio" hint="Solo lo ves tú. Sale en la lista de tiempo extra, para pedir los taxis." multiline rows="3" max=${ADDRESS} autocomplete="off" value=${address} onInput=${setAddress} /><${ProblemText}>${problem}<//><button class="button" disabled=${busy}>${busy ? "Guardando" : "Guardar"}</button></form><//>`;
}

/** Quién trabajó de verdad: marcando la lista o pegando los números del reloj checador. */
function WorkedDialog({ event, people, onSaved, onClose }) {
  const signed = people.filter(({ state }) => state === "yes").sort((a, b) => a.name.localeCompare(b.name));
  const known = new Set(signed.map(({ number }) => number));
  const [way, setWay] = useState(event.workedAt ? "tick" : "paste");
  const [here, setHere] = useState(new Set(event.worked.filter(({ number }) => known.has(number)).map(({ number }) => number)));
  const [text, setText] = useState(event.worked.filter(({ number }) => !known.has(number)).map(({ number, name }) => [number, name].filter(Boolean).join("\t")).join("\n"));
  const { busy, problem, run, setProblem } = useAction();
  const { rows, wrong } = readWorked(text);
  const choose = async (input) => { const [file] = input.target.files; input.target.value = ""; if (file) await run(async () => { setText(await readTextFile(file)); }); };
  const save = async (submit) => {
    submit.preventDefault();
    const worked = new Map([...signed.filter(({ number }) => here.has(number)), ...rows].map(({ number, name }) => [number, { number, name: known.has(number) ? "" : name }]));
    if (!worked.size) return setProblem("Marca a alguien o pega la lista de asistencia.");
    if (!(await run(() => api.saveWorked(event.id, [...worked.values()])))) { toast("Asistencia guardada"); onSaved(); onClose(); }
    return undefined;
  };
  const toggle = (number) => { const next = new Set(here); if (!next.delete(number)) next.add(number); setHere(next); };
  return html`<${Dialog} title="Quién trabajó" onClose=${onClose}><form class="stack" onSubmit=${save} novalidate>
    <${Segments} label="Cómo registrar la asistencia" options=${[["paste", "Pegar del reloj checador"], ["tick", "Marcar en la lista"]]} value=${way} onChange=${setWay} />
    ${way === "paste" ? html`<p class="hint">Basta la columna de números; si trae nombres también sirve.</p><label class="button outline file-button">Elegir archivo CSV<input type="file" accept=".csv,.txt,text/csv" onChange=${choose} /></label>
        <${Field} label="Números de empleado" multiline rows="8" autocomplete="off" spellcheck=${false} value=${text} onInput=${setText} />${rows.length > 0 && html`<p class="hint">${rows.length} ${rows.length === 1 ? "persona" : "personas"}, ${rows.filter(({ number }) => known.has(number)).length} de ellas inscritas</p>`}
        ${wrong.length > 0 && html`<p class="note"><${Icon} name="warning" /><span>No se entendió: ${wrong.slice(0, 5).map(({ line, text: source }) => `renglón ${line} (${source})`).join(", ")}</span></p>`}`
      : html`<div class="buttons"><button type="button" class="button outline small" onClick=${() => setHere(new Set(known))}>Marcar todos</button><button type="button" class="button outline small" onClick=${() => setHere(new Set())}>Quitar todos</button></div><ul class="rows">${signed.map(({ number, name }) => html`<li key=${number}><label class="check"><input type="checkbox" checked=${here.has(number)} onChange=${() => toggle(number)} /><span class="text">${name} (${number})</span></label></li>`)}</ul>`}
    <${ProblemText}>${problem}<//><button class="button" disabled=${busy}>${busy ? "Guardando" : "Guardar asistencia"}</button></form><//>`;
}
function AddDialog({ id, onSaved, onClose }) {
  const [number, setNumber] = useState("");
  const { busy, problem, run, setProblem } = useAction();
  const save = async (event) => {
    event.preventDefault();
    const clean = cleanNumber(number);
    if (!isNumber(clean)) return setProblem("Escribe el número de empleado.");
    if (!(await run(() => api.joinExtraFor(clean, id, "yes")))) { toast(`${clean} quedó en la lista`); onSaved(); onClose(); }
    return undefined;
  };
  return html`<${Dialog} title="Agregar persona" onClose=${onClose}><form class="stack" onSubmit=${save} novalidate><${Field} label="Número de empleado" value=${number} max=${20} autocomplete="off" autocapitalize="characters" onInput=${setNumber} /><${ProblemText}>${problem}<//><button class="button" disabled=${busy}>${busy ? "Guardando" : "Agregar"}</button></form><//>`;
}
