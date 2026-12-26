// Panel: estado en vivo de cada área, platillos del comedor y lista de materiales de MRO.
import { html, useEffect, useState } from "./html.js";
import { api } from "./api.js";
import { translate } from "./idioma.js";
import { StateBadge, useNow } from "./live.js";
import { PeriodBar } from "./admin.js";
import { addDays, AREAS, CONTAINS, dayOf, dayTitle, isLive, keepDishes, labelOf, LIMITS, mealOptions, menuTitle, periodOf, rankDishes, readCatalog, routeName, rowState, sinceTitle, toCsv } from "./logic.js";
import { loadPortal, useStore, useWatch } from "./store.js";
import { Await, Choices, Confirm, Dialog, Empty, Field, Icon, ProblemText, saveFile, toast, useAction, useLoad } from "./ui.js";
import { mealBallot, RIDE, rideBallot, Tally } from "./votes.js";

const DELAYS = [5, 10, 15, 20, 30, 45, 60];

// ---------------------------------------------------------------- Estado en vivo
export function LivePanel({ area }) {
  const { today } = useStore();
  const now = useNow();
  const { title, daily, states } = AREAS[area.id].board;
  const isBus = area.id === "transporte";
  const [editing, setEditing] = useState(null); // renglón abierto; {} es uno nuevo
  const [late, setLate] = useState(null); // ruta a la que se le indica el retraso
  const [removing, setRemoving] = useState(null);
  const { busy, problem, run } = useAction();
  useEffect(() => { loadPortal(); }, [area.id]);
  const rows = (isBus ? area.posts.filter((post) => post.kind === "route" && isLive(post, today)).map((post) => ({ state: "", note: "", at: 0, minutes: 0, ...area.board.find((row) => row.id === post.id), id: post.id, name: routeName(post) })) : [...area.board])
    .sort((a, b) => a.name.localeCompare(b.name, "es", { numeric: true }));
  const save = (row) => run(async () => { await api.saveRow(area.id, { id: row.id, name: row.name, state: row.state, note: row.note ?? "", minutes: row.minutes ?? 0 }); await loadPortal(); }, "No se pudo guardar. Inténtalo de nuevo.");
  // Al cambiar de estado se borra la nota anterior: "Llega el viernes" ya no aplica cuando funciona
  const choose = async (row, state) => {
    if (state === "retraso") return setLate(row);
    if (!(await save({ ...row, state, minutes: 0, note: state === row.state ? row.note : "" }))) toast(`${translate(row.name)}: ${translate(labelOf(states, state))}`);
    return undefined;
  };
  const remove = async () => { if (!(await run(async () => { await api.removeRow(area.id, removing.id); await loadPortal(); }))) { setRemoving(null); toast("Renglón quitado"); } };
  return html`<section class="box"><div class="section-head"><h2>${title}</h2>${!isBus && html`<button type="button" class="button small" disabled=${rows.length >= LIMITS.board} onClick=${() => setEditing({})}><${Icon} name="add" />Agregar</button>`}</div>
    <p class="hint">${daily ? "Toca el estado y los empleados lo ven en su página. A medianoche se borra solo." : "Toca el estado y los empleados lo ven en su página."}</p>
    <${ProblemText}>${problem}<//>
    ${!rows.length && html`<${Empty} title=${isBus ? "Primero publica las rutas" : "Todavía no agregas nada"}>${isBus ? "Aquí aparecerá cada ruta vigente para indicar si va a tiempo." : `Por ejemplo: ${AREAS[area.id].board.example}.`}<//>`}
    <ul class="rows publications">${rows.map((row) => {
      const state = rowState(area.id, row, now);
      return html`<li key=${row.id} class="record live-row"><div><div class="section-head"><h3>${row.name}</h3>${state ? html`<${StateBadge} state=${state} />` : html`<span class="badge">Sin reporte hoy</span>`}</div>
        <div class="chips" role="group" aria-label=${`Estado de ${row.name}`}>${states.map(([id, name]) => html`<button type="button" key=${id} class="chip" disabled=${busy} aria-pressed=${state && row.state === id ? "true" : "false"} onClick=${() => choose(row, id)}>${name}</button>`)}</div>
        ${row.note && html`<p class="text">${row.note}</p>`}
        <div class="buttons">${state && html`<small>Reportado ${sinceTitle(row.at, now)}</small>`}
          ${!isBus && html`<button type="button" class="link" aria-label=${`Editar ${row.name}`} onClick=${() => setEditing(row)}>Editar</button><button type="button" class="link danger" aria-label=${`Quitar ${row.name}`} onClick=${() => setRemoving(row)}>Quitar</button>`}</div></div></li>`;
    })}</ul></section>
    ${isBus && rows.length > 0 && html`<${RideReports} routes=${rows} />`}
    ${editing && html`<${RowDialog} area=${area} row=${editing} onSave=${save} busy=${busy} onClose=${() => setEditing(null)} />`}
    ${late && html`<${Dialog} title=${`Retraso de ${late.name}`} onClose=${() => setLate(null)}><p>¿Cuántos minutos tarde pasa por cada parada?</p>
      <div class="chips">${DELAYS.map((minutes) => html`<button type="button" key=${minutes} class="chip" disabled=${busy} onClick=${async () => { if (!(await save({ ...late, state: "retraso", minutes, note: "" }))) { setLate(null); toast(`${translate(late.name)}: ${translate(`${minutes} min de retraso`)}`); } }}>${minutes} min</button>`)}</div><${ProblemText}>${problem}<//><//>`}
    ${removing && html`<${Confirm} title=${`Quitar "${removing.name}"`} action="Quitar" busy=${busy} problem=${problem} onConfirm=${remove} onClose=${() => setRemoving(null)}>Los empleados dejarán de verlo.<//>`}`;
}
/** Lo que avisan los pasajeros sirve para pedir más unidades o reclamar una ruta que no pasó. */
function RideReports({ routes }) {
  const { today } = useStore();
  const reports = useLoad(() => Promise.all(routes.map(async (route) => ({ route, counts: await api.countVotes("transporte", rideBallot(route, today), RIDE.map(([id]) => id)) }))), [today, routes.length]);
  useWatch(reports.reload, 5 * 60e3, true);
  return html`<section class="box"><div class="section-head"><h2>Lo que reportan los pasajeros hoy</h2><button type="button" class="link" onClick=${reports.reload}>Actualizar</button></div>
    <${Await} of=${reports}>${(rows) => { const told = rows.filter(({ counts }) => Object.values(counts).some(Boolean)); return told.length ? html`<ul class="rows publications">${told.map(({ route, counts }) => html`<li key=${route.id} class="record live-row"><div><h3>${route.name}</h3><${Tally} options=${RIDE} counts=${counts} /></div></li>`)}</ul>`
      : html`<${Empty} title="Sin reportes hoy">Los empleados avisan en la página de cada ruta si va con lugar, lleno o no pasó.<//>`; }}<//></section>`;
}
function RowDialog({ area, row, busy, onSave, onClose }) {
  const { states, example } = AREAS[area.id].board;
  const [name, setName] = useState(row.name ?? "");
  const [state, setState] = useState(row.state ?? states[0][0]);
  const [note, setNote] = useState(row.note ?? "");
  const [wrong, setWrong] = useState(null);
  const save = async (event) => {
    event.preventDefault();
    if (name.trim().length < 2) return setWrong("Escribe el nombre.");
    if (area.board.some((other) => other.id !== row.id && other.name === name.trim())) return setWrong("Ya hay uno con ese nombre.");
    const error = await onSave({ ...row, name: name.trim(), state, note: note.trim() });
    if (error) return setWrong("No se pudo guardar. Inténtalo de nuevo.");
    toast("Guardado"); onClose();
    return undefined;
  };
  return html`<${Dialog} title=${row.id ? `Editar ${row.name}` : "Agregar"} onClose=${onClose}><form class="stack" onSubmit=${save} novalidate>
    <${Field} label="Nombre" hint=${`Por ejemplo: ${example}`} value=${name} max=${LIMITS.row} onInput=${setName} />
    <${Choices} label="Estado" options=${states} value=${state} onChange=${setState} />
    <${Field} label="Nota (opcional)" value=${note} max=${LIMITS.note} onInput=${setNote} />
    <${ProblemText}>${wrong}<//><button class="button" disabled=${busy}>${busy ? "Guardando" : "Guardar"}</button></form><//>`;
}

// ---------------------------------------------------------------- Platillos del comedor
export function DishesPanel({ area }) {
  const { today } = useStore();
  const [day, setDay] = useState(today);
  const [editing, setEditing] = useState(null);
  const { busy, problem, run } = useAction();
  useEffect(() => { loadPortal(); }, []);
  const dishes = area.dishes.filter((dish) => dish.day === day);
  const remove = (dish) => run(async () => { await api.removeDish(dish.id); await loadPortal(); toast("Platillo quitado"); });
  return html`<section class="box"><div class="section-head"><h2>Platillos por día</h2><button type="button" class="button small" onClick=${() => setEditing({ day })}><${Icon} name="add" />Agregar platillo</button></div>
    <p class="hint">El empleado ve qué contiene cada platillo y puede pedir que se le avise de lo que evita. La imagen del menú se publica aparte, en Publicar.</p>
    <${Choices} label="Día" options=${Array.from({ length: 7 }, (_, n) => addDays(today, n)).map((each) => { const count = area.dishes.filter((dish) => dish.day === each).length; return [each, `${dayTitle(each, today)}${count ? ` (${count})` : ""}`]; })} value=${day} onChange=${setDay} />
    <${ProblemText}>${problem}<//>
    ${!dishes.length && html`<${Empty} title="Sin platillos ese día">Agrega lo que se va a servir.<//>`}
    <ul class="rows publications">${area.options.flatMap(([meal, name]) => dishes.filter((dish) => dish.meal === meal).map((dish) => html`<li key=${dish.id} class="record"><div><p class="meta"><span class="badge">${name}</span><span>${[menuTitle(area, dish.menu), dish.kcal > 0 && `${dish.kcal} kcal`].filter(Boolean).join(", ")}</span></p>
      <h3>${dish.name}</h3><p class="hint">${dish.tags.length ? `Contiene: ${dish.tags.map((tag) => labelOf(CONTAINS, tag).toLowerCase()).join(", ")}` : "Sin ingredientes marcados"}</p></div>
      <div class="buttons"><button type="button" class="button outline small" aria-label=${`Editar ${dish.name}`} onClick=${() => setEditing(dish)}>Editar</button><button type="button" class="link danger" disabled=${busy} aria-label=${`Quitar ${dish.name}`} onClick=${() => remove(dish)}>Quitar</button></div></li>`))}</ul></section>
    ${dishes.length > 0 && html`<${Headcount} key=${day} area=${area} day=${day} dishes=${dishes} />`}
    ${editing && html`<${DishDialog} area=${area} dish=${editing} onClose=${() => setEditing(null)} />`}
    <${Favorites} area=${area} />`;
}
/** Cuántas personas avisaron que van a comer, para preparar lo necesario. */
function Headcount({ area, day, dishes }) {
  const meals = area.options.filter(([meal]) => dishes.some((dish) => dish.meal === meal));
  const every = [...area.menus, ["si", "Sí"], ["no", "No voy a comer aquí"]];
  const votes = useLoad(() => Promise.all(meals.map(([meal]) => api.countVotes("comedor", mealBallot(day, meal), every.map(([id]) => id)))), [day, meals.length]);
  useWatch(votes.reload, 5 * 60e3, true);
  return html`<section class="box"><div class="section-head"><h2>¿Cuántos van a comer?</h2><button type="button" class="link" onClick=${votes.reload}>Actualizar</button></div>
    <${Await} of=${votes}>${(rows) => meals.map(([meal, name], i) => {
      const asked = mealOptions(dishes.filter((dish) => dish.meal === meal)).map(([id]) => id);
      const coming = Object.entries(rows[i]).reduce((sum, [id, count]) => sum + (id === "no" ? 0 : count), 0);
      return html`<div key=${meal} class="headcount"><p><strong>${name}: ${coming} ${coming === 1 ? "persona" : "personas"}</strong></p><${Tally} options=${every.filter(([id]) => asked.includes(id) || rows[i][id] > 0)} counts=${rows[i]} /></div>`;
    })}<//>
    <p class="hint">Solo cuenta a quienes avisaron en la página. Compáralo unos días con lo que se sirve antes de ajustar porciones.</p></section>`;
}
/** Platillos servidos en el periodo, del que más gustó al que menos. */
function Favorites({ area }) {
  const [period, setPeriod] = useState(() => periodOf("month", dayOf(api.serverNow())));
  const ranking = useLoad(async () => {
    const today = dayOf(api.serverNow());
    const served = keepDishes(await api.readDishes(), area.dishes, "").filter(({ day }) => day <= today && periodOf(period.kind, day).start === period.start);
    return rankDishes(await api.countDishes(served));
  }, [period.kind, period.start]);
  const percent = ({ share }) => `${Math.round(share * 100)} %`;
  const download = (rows) => saveFile(new Blob([toCsv([["Platillo", "Me gustó", "No me gustó", "Gustó a", "Veces servido"].map((name) => translate(name)), ...rows.map((dish) => [dish.name, dish.up, dish.down, percent(dish), dish.times])])], { type: "text/csv;charset=utf-8" }), `semex-platillos-${period.start}.csv`);
  return html`<section class="box"><h2>Platillos favoritos</h2><${PeriodBar} period=${period} kinds=${["week", "month"]} onChange=${setPeriod} />
    <${Await} of=${ranking}>${(rows) => (rows.length ? html`<div><dl class="bars">${rows.slice(0, 40).map((dish) => html`<div key=${dish.name}><dt class="long">${dish.name}</dt><dd><span class="track"><span class="bar" style=${{ width: percent(dish).replace(" ", "") }}></span></span><span class="value">${percent(dish)} (${dish.total})</span></dd></div>`)}</dl>
        <p class="hint">Porcentaje de personas a las que les gustó y, entre paréntesis, cuántas votaron.</p></div>
        <button type="button" class="button outline small" onClick=${() => download(rows)}><${Icon} name="download" />Descargar para Excel</button>`
      : html`<${Empty} title="Sin votos en este periodo">El empleado vota con el pulgar en los platillos del día.<//>`)}<//></section>`;
}
function DishDialog({ area, dish, onClose }) {
  const [name, setName] = useState(dish.name ?? "");
  const [meal, setMeal] = useState(dish.meal ?? "comida");
  const [menu, setMenu] = useState(dish.menu ?? "");
  const [kcal, setKcal] = useState(dish.kcal ? String(dish.kcal) : "");
  const [tags, setTags] = useState(dish.tags ?? []);
  const { busy, problem, run, setProblem } = useAction();
  const save = async (event) => {
    event.preventDefault();
    if (name.trim().length < 2) return setProblem("Escribe el nombre del platillo.");
    if (kcal && !(Number.isInteger(Number(kcal)) && Number(kcal) > 0 && Number(kcal) < 5000)) return setProblem("Las calorías deben ser un número, por ejemplo 640.");
    if (!(await run(async () => { await api.saveDish({ id: dish.id, day: dish.day, name: name.trim(), meal, menu, kcal: Number(kcal) || 0, tags }); await loadPortal(); }))) { toast("Platillo guardado"); onClose(); }
    return undefined;
  };
  return html`<${Dialog} title=${dish.id ? "Editar platillo" : "Agregar platillo"} onClose=${onClose}><form class="stack" onSubmit=${save} novalidate>
    <${Field} label="Platillo" value=${name} max=${LIMITS.dish} onInput=${setName} />
    <${Choices} label="Servicio" options=${area.options} value=${meal} onChange=${setMeal} />
    <${Choices} label="Menú (opcional)" options=${area.menus} value=${menu} optional onChange=${setMenu} />
    <${Field} label="Calorías por porción (opcional)" inputmode="numeric" value=${kcal} onInput=${setKcal} />
    <fieldset class="choices"><legend>Contiene</legend><div class="chips">${CONTAINS.map(([tag, label]) => html`<button type="button" key=${tag} class="chip" aria-pressed=${tags.includes(tag) ? "true" : "false"} onClick=${() => setTags(tags.includes(tag) ? tags.filter((other) => other !== tag) : [...tags, tag])}>${label}</button>`)}</div></fieldset>
    <${ProblemText}>${problem}<//><button class="button" disabled=${busy}>${busy ? "Guardando" : "Guardar platillo"}</button></form><//>`;
}

// ---------------------------------------------------------------- Materiales de MRO
export function MaterialsPanel() {
  const saved = useLoad(() => api.readCatalog(), []);
  const [text, setText] = useState("");
  const { busy, problem, run, setProblem } = useAction();
  const { rows, wrong } = readCatalog(text);
  const save = async (event) => {
    event.preventDefault();
    if (!rows.length) return setProblem("Pega al menos un renglón con código, material y existencia.");
    if (rows.length > LIMITS.catalog) return setProblem(`Caben hasta ${LIMITS.catalog} materiales. Tu lista tiene ${rows.length}.`);
    if (!(await run(() => api.saveCatalog(rows)))) { toast(`Lista guardada: ${rows.length} materiales`); setText(""); saved.reload(); }
    return undefined;
  };
  return html`<section class="box"><h2>Lista de materiales</h2>
    <${Await} of=${saved}>${(list) => html`<p>${list.rows.length ? `Hay ${list.rows.length} materiales, actualizados ${sinceTitle(list.at, api.serverNow())}.` : "Todavía no hay lista."}</p>`}<//>
    <form class="stack" onSubmit=${save} novalidate><p>Copia en Excel tres columnas (código, material y existencia) y pégalas aquí. Reemplaza la lista anterior completa. El empleado solo ve si hay o no; las cantidades no se guardan.</p>
      <${Field} label="Código, material y existencia" multiline rows="7" autocomplete="off" autocapitalize="none" spellcheck=${false} value=${text} disabled=${busy} onInput=${setText} />
      ${wrong.length > 0 && html`<div class="problem" role="status"><${Icon} name="warning" /><div><p>${wrong.length === 1 ? "1 renglón no se guardará" : `${wrong.length} renglones no se guardarán`}, falta un dato o la existencia no es un número:</p><ul>${wrong.slice(0, 5).map((item) => html`<li key=${item.line}>Renglón ${item.line} (${item.text})</li>`)}${wrong.length > 5 && html`<li>y ${wrong.length - 5} más</li>`}</ul></div></div>`}
      <${ProblemText}>${problem}<//><button class="button" disabled=${busy}>${busy ? "Guardando" : rows.length ? `Guardar ${rows.length} materiales` : "Guardar lista"}</button></form></section>`;
}
