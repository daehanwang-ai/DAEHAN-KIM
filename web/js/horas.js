// Panel: tiempo extra. El propietario abre los días; RH y él ven quién se inscribió y lo comparan con quien trabajó.
import { closingOf, hoursOf } from "./agenda.js";
import { TwoTexts } from "./anuncios.js";
import { html, useEffect, useState } from "./html.js";
import { api } from "./api.js";
import { Month } from "./calendario.js";
import { readTextFile } from "./files.js";
import { deptName } from "./gente.js";
import { translate } from "./idioma.js";
import { addDays, cleanNumber, clockOf, dayOf, dayTitle, isNumber, momentTitle, movePeriod, periodTitle, toCsv } from "./logic.js";
import { compareWork, countByDept, readWorked } from "./padron.js";
import { countExtra, loadPortal, useStore, useWatch } from "./store.js";
import { Await, Confirm, Dialog, Empty, Field, Icon, ProblemText, saveFile, Segments, Select, toast, useAction, useLoad, useReturn } from "./ui.js";

const nameOf = ({ day, start, end }, today) => `${dayTitle(day, today)}, ${start} a ${end}`;

export function ExtraPanel({ item, isOwner, base }) {
  return item ? html`<${ExtraDay} key=${item} id=${item} isOwner=${isOwner} base=${base} />` : html`<${ExtraDays} isOwner=${isOwner} base=${base} />`;
}

// ---------------------------------------------------------------- Días
function ExtraDays({ isOwner, base }) {
  const { today, extra, counts, depts } = useStore();
  const [month, setMonth] = useState(today.slice(0, 7));
  const past = useLoad(() => api.listExtra(month), [month]);
  const [editing, setEditing] = useState(null); // día abierto; {} es uno nuevo
  const [cancelling, setCancelling] = useState(null);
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
  const row = (event, people) => html`<li key=${event.id} class="record"><div><strong>${nameOf(event, today)}</strong>
      <p class="hint">${[people !== null && people !== undefined && `${people} ${people === 1 ? "inscrito" : "inscritos"}`, event.need > 0 && `se necesitan ${event.need}`].filter(Boolean).join(", ")}</p>${event.depts.length > 0 && html`<p class="hint">${translate("Solo para:")} ${event.depts.map((id) => translate(deptName(depts, id))).join(", ")}</p>`}
      ${event.cancelled ? html`<p><span class="badge bad">Cancelado</span></p>` : event.day >= today ? html`<p class="hint">Cierra: ${momentTitle(event.closes, today).toLowerCase()}</p>` : html`<p><span class=${`badge ${event.workedAt ? "done" : "warn"}`}>${event.workedAt ? "Asistencia registrada" : "Falta comparar asistencia"}</span></p>`}</div>
    <div class="buttons"><a class="button small" href=${`${base}/${event.id}`} aria-label=${`Ver lista del ${dayTitle(event.day, today)}`}>Ver lista</a>${isOwner && event.day >= today && html`<button type="button" class="button outline small" aria-label=${`Editar el ${dayTitle(event.day, today)}`} onClick=${() => { countExtra(event.id, true); setEditing(event); }}>Editar</button><button type="button" class="link danger" aria-label=${event.cancelled ? `Reactivar el ${dayTitle(event.day, today)}` : `Cancelar el ${dayTitle(event.day, today)}`} onClick=${() => setCancelling(event)}>${event.cancelled ? "Reactivar" : "Cancelar"}</button>`}</div></li>`;
  return html`<section class="box"><div class="section-head"><h2>Tiempo extra</h2>${isOwner && html`<button type="button" class="button" onClick=${() => setEditing({})}><${Icon} name="add" />Abrir días</button>`}</div>
      ${coming.length ? html`<ul class="rows publications">${coming.map((event) => row(event, counts[event.id]?.people))}</ul>` : html`<${Empty} title="No hay días abiertos">${isOwner ? "Elige las fechas en el calendario y los empleados se inscriben desde el suyo." : "Servicios Generales abre los días."}<//>`}</section>
    <section class="box"><div class="section-head"><h2>Días anteriores</h2><div class="period-nav"><button type="button" class="icon-button" onClick=${() => setMonth(movePeriod({ kind: "month", start: month }, -1).start)}><${Icon} name="previous" label="Mes anterior" /></button><strong>${periodTitle({ kind: "month", start: month })}</strong><button type="button" class="icon-button" disabled=${month >= today.slice(0, 7)} onClick=${() => setMonth(movePeriod({ kind: "month", start: month }, 1).start)}><${Icon} name="next" label="Mes siguiente" /></button></div></div>
      <${Await} of=${past}>${(events) => { const done = events.filter(({ day }) => day < today).sort((a, b) => (a.day < b.day ? 1 : -1)); return done.length ? html`<ul class="rows">${done.map((event) => row(event))}</ul>` : html`<${Empty} title="Sin tiempo extra en este mes" />`; }}<//></section>
    ${editing && html`<${Dialog} title=${editing.id ? `Editar ${nameOf(editing, today)}` : "Abrir días de tiempo extra"} onClose=${() => setEditing(null)}><${ExtraForm} event=${editing.id ? editing : null} isTaken=${Boolean(editing.id) && counts[editing.id]?.people !== 0} onDone=${() => setEditing(null)} /><//>`}
    ${cancelling && html`<${Confirm} title=${`${cancelling.cancelled ? "Reactivar" : "Cancelar"} ${nameOf(cancelling, today)}`} action=${cancelling.cancelled ? "Reactivar" : "Cancelar el día"} keep="Cerrar" busy=${busy} problem=${problem} onConfirm=${cancel} onClose=${() => setCancelling(null)}>${cancelling.cancelled ? "Los empleados podrán inscribirse otra vez." : "Se verá como cancelado en el calendario. La lista de inscritos no se borra."}<//>`}`;
}

const BEFORE = [["0", "El mismo día"], ["1", "1 día antes"], ["2", "2 días antes"], ["3", "3 días antes"], ["5", "5 días antes"], ["7", "7 días antes"]];
/** Abre varios días con el mismo horario, o corrige uno. [isTaken]: ya hay inscritos y su fecha no se mueve, porque dijeron que sí a ese día. */
export function ExtraForm({ event, isTaken, onDone }) {
  const { today, depts } = useStore();
  const [month, setMonth] = useState((event?.day ?? today).slice(0, 7));
  const [days, setDays] = useState(event ? [event.day] : []);
  const [data, setData] = useState(() => ({
    start: "08:00", end: "16:00", need: "", depts: [], text: "", textKo: "", bus: true, before: "1", time: "15:00", ...event, ...(event && { need: event.need ? String(event.need) : "", before: String(Math.round((Date.parse(event.day) - Date.parse(dayOf(event.closes))) / 86_400_000)), time: clockOf(event.closes) }),
  }));
  const { busy, problem, run, setProblem } = useAction();
  const edit = (part) => { setData((old) => ({ ...old, ...part })); setProblem(null); };
  const toggle = (day) => { if (day < today) return; setDays(event ? [day] : days.includes(day) ? days.filter((other) => other !== day) : [...days, day].sort()); setProblem(null); };
  const before = BEFORE.some(([id]) => id === data.before) ? BEFORE : [...BEFORE, [data.before, `${data.before} días antes`]];
  const save = async (submit) => {
    submit.preventDefault();
    const { start, end, depts: chosen, text, textKo, bus, time } = data;
    if (!days.length) return setProblem("Toca en el calendario los días de tiempo extra.");
    if (!start || !end || start === end) return setProblem("Escribe a qué hora empieza y a qué hora termina.");
    if (data.need && !(Number.isInteger(Number(data.need)) && Number(data.need) > 0)) return setProblem("Las personas que se necesitan deben ser un número.");
    if (!time) return setProblem("Escribe a qué hora cierran las inscripciones.");
    const rows = days.map((day) => ({ ...(event && { id: event.id, cancelled: event.cancelled }), day, start, end, need: Number(data.need) || 0, depts: chosen, text: text.trim(), textKo: textKo.trim(), bus, closes: closingOf(addDays(day, -Number(data.before)), time) }));
    if (!event && rows.some(({ closes }) => closes <= api.serverNow())) return setProblem("Con ese cierre, las inscripciones de un día ya habrían terminado. Cambia la fecha o el cierre.");
    if (!(await run(async () => { await api.saveExtra(rows); await loadPortal(); }))) { toast(event ? "Cambios guardados" : days.length === 1 ? "Día publicado en el calendario" : `${days.length} días publicados en el calendario`); onDone(); }
    return undefined;
  };
  return html`<form class="stack" onSubmit=${save} novalidate>
    <div class="field"><span class="label">${event ? "Fecha" : "Días. Puedes tocar varios"}</span>${isTaken ? html`<p>${dayTitle(event.day, today)}</p><p class="hint">Ya hay inscritos. Para cambiar la fecha, cancela este día y abre otro.</p>`
      : html`<${Month} month=${month} onMonth=${setMonth} items=${() => []} chosen=${days} onChoose=${toggle} />${days.length > 0 && html`<p class="hint">${days.map((day) => dayTitle(day, today)).join(", ")}</p>`}`}</div>
    <div class="pair"><${Field} label="Empieza" type="time" value=${data.start} onInput=${(start) => edit({ start })} /><${Field} label="Termina" type="time" value=${data.end} onInput=${(end) => edit({ end })} /></div>
    <div class="pair"><${Select} label="Cierran las inscripciones" options=${before} value=${data.before} onChange=${(next) => edit({ before: next })} /><${Field} label="A las" type="time" value=${data.time} onInput=${(time) => edit({ time })} /></div>
    <${Field} label="Personas que se necesitan (opcional)" inputmode="numeric" value=${data.need} onInput=${(need) => edit({ need })} />
    <fieldset class="choices"><legend>¿Para quién?</legend><div class="chips"><button type="button" class="chip" aria-pressed=${data.depts.length ? "false" : "true"} onClick=${() => edit({ depts: [] })}>Todos</button>${depts.map(({ id, name }) => html`<button type="button" key=${id} class="chip" aria-pressed=${data.depts.includes(id) ? "true" : "false"} onClick=${() => edit({ depts: data.depts.includes(id) ? data.depts.filter((other) => other !== id) : [...data.depts, id] })}>${name}</button>`)}</div></fieldset>
    <label class="check"><input type="checkbox" checked=${data.bus} onChange=${() => edit({ bus: !data.bus })} />Preguntar si necesitan camión</label>
    <${TwoTexts} value=${data} onChange=${edit} />
    <${ProblemText}>${problem}<//><button class="button" disabled=${busy}>${busy ? "Guardando" : event ? "Guardar" : "Publicar en el calendario"}</button></form>`;
}

// ---------------------------------------------------------------- Lista de un día
const RESULTS = { both: ["Se inscribió y trabajó", "good"], absent: ["Se inscribió y no llegó", "bad"], extra: ["Trabajó sin inscribirse", "warn"] };
function ExtraDay({ id, isOwner, base }) {
  const { today, depts } = useStore();
  const day = useLoad(async () => { const [event, people] = await Promise.all([api.readExtra(id), api.listSigned(id)]); return event && { event, people }; }, []);
  useReturn(day.reload);
  const [show, setShow] = useState("all");
  const [dept, setDept] = useState("");
  const [isMarking, setMarking] = useState(false);
  const [adds, setAdds] = useState(false);
  const { busy, problem, run } = useAction();
  return html`<${Await} of=${day}>${(found) => {
    if (!found) return html`<section class="box"><${Empty} title="Este día ya no existe" /><a class="link" href=${base}>Ver todos los días</a></section>`;
    const { event, people } = found;
    const isChecked = event.workedAt > 0;
    const rows = (isChecked ? compareWork(people, event.worked) : people.filter(({ state }) => state === "yes")).sort((a, b) => deptName(depts, a.dept).localeCompare(deptName(depts, b.dept)) || a.name.localeCompare(b.name));
    const shown = rows.filter((row) => (show === "all" || row.result === show) && (!dept || deptName(depts, row.dept) === dept));
    const byDept = countByDept(people, depts);
    const total = people.filter(({ state }) => state === "yes").length;
    const count = (result) => rows.filter((row) => row.result === result).length;
    const download = () => saveFile(new Blob([toCsv([["Número de empleado", "Nombre", "Departamento", "Se inscribió", ...(isChecked ? ["Resultado"] : [])], ...rows.map((row) => [row.number, row.name, deptName(depts, row.dept), row.at ? momentTitle(row.at, today) : "", ...(isChecked ? [RESULTS[row.result][0]] : [])])].map((line, i) => line.map((cell, n) => (i && n < 2 ? cell : translate(cell)))))], { type: "text/csv;charset=utf-8" }), `semex-tiempo-extra-${event.day}.csv`);
    const remove = (number) => run(async () => { await api.joinExtraFor(number, id, "no"); await day.reload(); toast(`${number} ya no está en la lista`); });
    return html`<a class="link" href=${base}><${Icon} name="back" />Todos los días</a>
      <section class="box"><div class="section-head"><h2>${nameOf(event, today)}</h2>${event.cancelled && html`<span class="badge bad">Cancelado</span>`}</div>
        <div class="stats"><div class="stat"><p class="stat-label">Inscritos</p><p class="stat-value">${total}</p></div>${event.need > 0 && html`<div class=${`stat ${total < event.need ? "late" : ""}`}><p class="stat-label">Se necesitan</p><p class="stat-value">${event.need}</p></div>`}<div class="stat"><p class="stat-label">Horas por persona</p><p class="stat-value">${hoursOf(event)}</p></div>
          ${isChecked && html`<div class="stat"><p class="stat-label">Trabajaron</p><p class="stat-value">${event.worked.length}</p></div><div class=${`stat ${count("absent") ? "late" : ""}`}><p class="stat-label">No llegaron</p><p class="stat-value">${count("absent")}</p></div><div class="stat"><p class="stat-label">Sin inscribirse</p><p class="stat-value">${count("extra")}</p></div>`}</div>
        ${byDept.length > 0 && html`<div class="table-scroll"><table class="by-dept"><thead><tr><th>Departamento</th><th class="num">Inscritos</th></tr></thead><tbody>${byDept.map(([name, people]) => html`<tr key=${name}><th scope="row">${name}</th><td class="num">${people}</td></tr>`)}<tr><th scope="row"><strong>Total</strong></th><td class="num"><strong>${total}</strong></td></tr></tbody></table></div>`}</section>
      <section class="box"><div class="section-head"><h2>Lista</h2><div class="buttons"><button type="button" class="link" onClick=${day.reload}><${Icon} name="refresh" />Actualizar</button><button type="button" class="button small" onClick=${() => setMarking(true)}>${isChecked ? "Corregir asistencia" : "Comparar con asistencia"}</button><button type="button" class="button outline small" onClick=${download}><${Icon} name="download" />Descargar</button>${isOwner && html`<button type="button" class="button outline small" onClick=${() => setAdds(true)}>Agregar persona</button>`}</div></div>
        ${isChecked && html`<${Segments} label="Resultado" options=${[["all", `Todos (${rows.length})`], ["both", `Trabajaron (${count("both")})`], ["absent", `No llegaron (${count("absent")})`], ["extra", `Sin inscribirse (${count("extra")})`]]} value=${show} onChange=${setShow} />`}
        ${byDept.length > 1 && html`<${Select} label="Departamento" options=${[["", "Todos"], ...byDept.map(([name]) => [name, name])]} value=${dept} onChange=${setDept} />`}
        <${ProblemText}>${problem}<//>
        ${shown.length ? html`<div class="table-scroll"><table class="people folds brief"><thead><tr><th>Nombre</th><th>Número</th><th>Departamento</th>${isChecked ? html`<th>Resultado</th>` : html`<th>Se inscribió</th>`}${isOwner && html`<th></th>`}</tr></thead><tbody>${shown.map((row) => html`<tr key=${row.number}><th scope="row" class="text">${row.name || "Sin nombre"}</th><td data-label="Número">${row.number}</td><td data-label="Departamento">${row.dept ? deptName(depts, row.dept) : "–"}</td>
            ${isChecked ? html`<td data-label="Resultado"><span class=${`badge ${RESULTS[row.result][1]}`}>${RESULTS[row.result][0]}</span></td>` : html`<td data-label="Se inscribió">${momentTitle(row.at, today)}</td>`}${isOwner && html`<td data-label="">${row.state === "yes" && html`<button type="button" class="link danger" disabled=${busy} aria-label=${`Quitar a ${row.name}`} onClick=${() => remove(row.number)}>Quitar</button>`}</td>`}</tr>`)}</tbody></table></div>` : html`<${Empty} title="Nadie en esta lista" />`}</section>
      ${isMarking && html`<${WorkedDialog} event=${event} people=${people} onSaved=${day.reload} onClose=${() => setMarking(false)} />`}
      ${adds && html`<${AddDialog} id=${id} onSaved=${day.reload} onClose=${() => setAdds(false)} />`}`;
  }}<//>`;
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
