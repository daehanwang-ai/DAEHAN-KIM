// Lo que cambia durante el día, visto por el empleado: estado en vivo, mi camión, platillos y materiales.
import { isRunning } from "./agenda.js";
import { html, useEffect, useState } from "./html.js";
import { api } from "./api.js";
import { isRiding } from "./gente.js";
import { AREAS, arrivalOf, CONTAINS, dayTitle, findMaterials, isMealOpen, labelOf, leftTitle, menuTitle, reminderOf, routeName, rowState, sinceTitle } from "./logic.js";
import { areaOf, loadPortal, useStore } from "./store.js";
import { Await, Choices, Dialog, Empty, Icon, saveFile, toast, useAction, useLoad } from "./ui.js";
import { DishVote, MealAsk } from "./votes.js";

/** Preferencia guardada solo en este teléfono. */
const readMemory = (name) => { try { return JSON.parse(localStorage.getItem(name)); } catch { return null; } };
const writeMemory = (name, value) => { try { if (value) localStorage.setItem(name, JSON.stringify(value)); else localStorage.removeItem(name); } catch { /* dura mientras la página está abierta */ } };

/** Hora del servidor, que avanza sola cada 20 segundos. */
export function useNow() {
  const [, tick] = useState(0);
  useEffect(() => { const timer = setInterval(() => tick((n) => n + 1), 20e3); return () => clearInterval(timer); }, []);
  return api.serverNow();
}
export const StateBadge = ({ state }) => html`<span class=${`badge ${state.tone}`}>${state.label}</span>`;

// ---------------------------------------------------------------- Tablero en vivo
export function LiveBoard({ area, place }) {
  const now = useNow();
  const { busy, run } = useAction();
  const rows = area.board.map((row) => ({ ...row, now: rowState(area.id, row, now) })).filter((row) => row.now)
    .sort((a, b) => (b.name === place) - (a.name === place) || a.name.localeCompare(b.name, "es", { numeric: true }));
  if (area.id === "transporte" || !rows.length) return null; // en transporte, el estado va en cada ruta
  return html`<section class="block live"><div class="section-head"><h2>${AREAS[area.id].board.title}</h2>
      <button type="button" class="link" disabled=${busy} onClick=${() => run(async () => { await loadPortal(); toast("Información actualizada"); })}><${Icon} name="refresh" />Actualizar</button></div>
    <ul>${rows.map((row) => html`<li key=${row.id}><div><strong>${row.name}</strong>${row.note && html`<p>${row.note}</p>`}
      <small>${area.id === "limpieza" && row.state === "limpio" ? "Última limpieza" : "Reportado"} ${sinceTitle(row.at, now)}</small></div><${StateBadge} state=${row.now} /></li>`)}</ul></section>`;
}

// ---------------------------------------------------------------- Mi camión
const rowOf = (area, post) => area.board.find((row) => row.id === post.id);
export const routeState = (area, post, now) => rowState("transporte", rowOf(area, post), now);

export function Arrival({ area, post, stop }) {
  const now = useNow();
  const found = post.stops.find(({ name }) => name === stop);
  if (!found) return null;
  const { isCancelled, late, left, time } = arrivalOf(found.time, rowOf(area, post), now);
  return html`<div class="arrival" role="status"><small>${found.name}</small>
    <strong>${isCancelled ? "Hoy no pasa" : leftTitle(left)}</strong>
    <p>${isCancelled ? "Transporte canceló esta ruta por hoy." : `${left < 0 ? "Pasó" : "Pasa"} a las ${time}${late ? `, con ${late} min de retraso` : ""}`}</p></div>`;
}
const WEEK = [[1, "Lun"], [2, "Mar"], [3, "Mié"], [4, "Jue"], [5, "Vie"], [6, "Sáb"], [0, "Dom"]];
/** Sin servidor que mande avisos, quien avisa es el calendario del teléfono: una cita que se repite cada semana. */
export function Remind({ post, stop }) {
  const [isOpen, setOpen] = useState(false);
  const [days, setDays] = useState([1, 2, 3, 4, 5]);
  const found = post.stops.find(({ name }) => name === stop);
  if (!found) return null;
  const toggle = (day) => setDays(days.includes(day) ? days.filter((other) => other !== day) : [...days, day]);
  const reminder = days.length > 0 && reminderOf({ title: `Camión, ${post.title}`, place: found.name, time: found.time, days, now: api.serverNow() });
  return html`<button type="button" class="link" onClick=${() => setOpen(true)}><${Icon} name="alarm" />Avisarme antes de que pase</button>
    ${isOpen && html`<${Dialog} title="Avisarme antes de que pase" onClose=${() => setOpen(false)}><div class="stack"><p>Agrega a tu calendario ${found.name}, ${found.time}. El calendario te avisa cada semana, aunque esta página esté cerrada.</p>
      <fieldset class="choices"><legend>¿Qué días lo tomas?</legend><div class="chips">${WEEK.map(([day, name]) => html`<button type="button" key=${day} class="chip" aria-pressed=${days.includes(day) ? "true" : "false"} onClick=${() => toggle(day)}>${name}</button>`)}</div></fieldset>
      ${reminder ? html`<div class="buttons"><a class="button" href=${reminder.google} target="_blank" rel="noopener noreferrer">Google Calendar</a><button type="button" class="button outline" onClick=${() => saveFile(new Blob([reminder.ics], { type: "text/calendar;charset=utf-8" }), "semex-camion.ics")}>iPhone u Outlook</button></div>`
        : html`<p class="hint">Elige al menos un día.</p>`}
      <p class="hint">Usa el horario publicado. Si transporte cambia la ruta, vuelve a agregarlo.</p></div><//>`}`;
}
/** La parada que eligió la persona: { post, stop }, o null si no tiene o si ya no está publicada. */
export function myStop(today) {
  const area = areaOf("transporte");
  const { week } = api.knownRides();
  const post = area.on && week?.days.length > 0 && area.posts.find((each) => each.kind === "route" && each.id === week.route && each.from <= today && today <= each.to);
  const stop = post && post.stops.find(({ name }) => name === week.stop);
  return stop ? { post, stop } : null;
}
/** En el inicio, el día que le toca: a qué hora pasa por su parada y cuánto falta. */
export function MyBus() {
  const data = useStore();
  const { today } = data;
  const now = useNow();
  const mine = myStop(today);
  if (!mine || !isRiding(api.knownRides().week, today)) return null;
  const { post, stop } = mine;
  const area = areaOf("transporte");
  const runs = isRunning(data, post.id, today, today);
  const { left, isCancelled, late, time } = arrivalOf(stop.time, rowOf(area, post), now);
  if (runs && !isCancelled && (left < 0 || left > 720)) return null;
  return html`<section class="block my-bus"><div class="section-head"><h2>Mi camión</h2><a class="link" href="#/a/transporte">Ver ruta</a></div><div class="row-link"><span><strong>${routeName(post)}</strong><small class="text">${[!runs || isCancelled ? "" : time, stop.name].filter(Boolean).join(" ")}</small></span>
    ${!runs || isCancelled ? html`<span class="badge bad">Hoy no pasa</span>` : html`<strong role="status">${leftTitle(left)}${late ? ` (${late} min tarde)` : ""}</strong>`}</div></section>`;
}

// ---------------------------------------------------------------- Platillos
const AVOID = "semex-evito";
export function Dishes({ area }) {
  const { today } = useStore();
  const now = useNow();
  const days = [...new Set(area.dishes.map(({ day }) => day))].filter((day) => day >= today).sort().slice(0, 7);
  const [chosen, setChosen] = useState(null);
  const [avoid, setAvoid] = useState(() => readMemory(AVOID) ?? []);
  if (!days.length) return null;
  const day = days.includes(chosen) ? chosen : days[0];
  const toggle = (tag) => {
    const next = avoid.includes(tag) ? avoid.filter((other) => other !== tag) : [...avoid, tag];
    writeMemory(AVOID, next.length ? next : null);
    setAvoid(next);
  };
  return html`<section class="block dishes"><h2>Platillos</h2>
    ${days.length > 1 ? html`<${Choices} label="Día" options=${days.map((each) => [each, dayTitle(each, today)])} value=${day} onChange=${setChosen} />` : html`<p>${dayTitle(day, today)}</p>`}
    ${AREAS.comedor.options.map(([meal, name]) => {
      const dishes = area.dishes.filter((dish) => dish.day === day && dish.meal === meal).sort((a, b) => (a.menu || "z").localeCompare(b.menu || "z"));
      return dishes.length > 0 && html`<div key=${meal}><h3>${name}</h3><ul>${dishes.map((dish) => {
        const warned = dish.tags.filter((tag) => avoid.includes(tag));
        return html`<li key=${dish.id} class=${warned.length ? "warned" : ""}><div class="dish"><strong>${dish.name}</strong>${day === today && html`<${DishVote} dish=${dish} />`}</div>
          <small>${[menuTitle(area, dish.menu), dish.kcal > 0 && `${dish.kcal} kcal`].filter(Boolean).join(", ")}</small>
          ${warned.length > 0 && html`<p class="contains"><${Icon} name="warning" />Contiene ${warned.map((tag) => labelOf(CONTAINS, tag).toLowerCase()).join(", ")}</p>`}
          ${dish.tags.length > warned.length && html`<p class="hint">${warned.length ? "También" : "Contiene"}: ${dish.tags.filter((tag) => !warned.includes(tag)).map((tag) => labelOf(CONTAINS, tag).toLowerCase()).join(", ")}</p>`}</li>`;
      })}</ul>${isMealOpen(day, meal, now) && html`<${MealAsk} area=${area} day=${day} meal=${meal} dishes=${dishes} />`}</div>`;
    })}
    <details class="avoid"><summary>${avoid.length ? `Te avisamos si contiene: ${avoid.map((tag) => labelOf(CONTAINS, tag).toLowerCase()).join(", ")}` : "Avisarme si un platillo contiene algo que evito"}</summary>
      <div class="chips" role="group" aria-label="Lo que evito">${CONTAINS.map(([tag, name]) => html`<button type="button" key=${tag} class="chip" aria-pressed=${avoid.includes(tag) ? "true" : "false"} onClick=${() => toggle(tag)}>${name}</button>`)}</div>
      <p class="hint">Se guarda solo en este teléfono; nadie más lo ve.</p></details>
    <p class="hint">Los datos los captura el comedor y pueden estar incompletos. Si tienes una alergia, confirma en la barra antes de comer.</p></section>`;
}

// ---------------------------------------------------------------- Materiales
const SHOWN = 20;
export function Materials({ first = "", onAsk }) {
  const [search, setSearch] = useState(first);
  const [isOpen, setOpen] = useState(first !== "");
  const catalog = useLoad(() => (isOpen ? api.readCatalog() : null), [isOpen]); // se descarga hasta que alguien busca
  return html`<section class="block"><h2>¿Hay en existencia?</h2>
    <label class="search"><${Icon} name="search" /><input type="search" placeholder="Material o código" aria-label="Busca un material o código" value=${search} onFocus=${() => setOpen(true)} onInput=${(event) => { setOpen(true); setSearch(event.target.value); }} /></label>
    ${isOpen && search.trim().length > 1 && html`<${Await} of=${catalog}>${({ rows, at } = {}) => {
      const found = findMaterials(rows ?? [], search);
      if (!rows?.length) return html`<${Empty} title="MRO todavía no sube su lista">Pide el material en un VOC.<//>`;
      return html`${found.length ? html`<ul class="materials">${found.slice(0, SHOWN).map((item) => html`<li key=${item.code}><div><strong>${item.name}</strong><small>${item.code}</small></div>
          <span class=${`badge ${item.ok ? "good" : "bad"}`}>${item.ok ? "En existencia" : "Agotado"}</span><button type="button" class="link" aria-label=${`Solicitar ${item.name}`} onClick=${() => onAsk(item)}>Solicitar</button></li>`)}</ul>`
          : html`<${Empty} title="No está en la lista">Revisa el nombre o pídelo en un VOC.<//>`}
        <p class="hint">${found.length > SHOWN ? `Se muestran ${SHOWN} de ${found.length}. Escribe más para afinar. ` : ""}Lista de MRO: ${sinceTitle(at, api.serverNow())}.</p>`;
    }}<//>`}</section>`;
}
