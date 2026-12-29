// Calendario: la semana en el inicio, el mes completo y los renglones con lo que pasa cada día.
import { agendaOf, extraState, holidayOf, isOther, monthWeeks, onDay, postedOn, undated, weekDays } from "./agenda.js";
import { html, useEffect, useState } from "./html.js";
import { api } from "./api.js";
import { JoinExtra } from "./extra.js";
import { language, said, translate } from "./idioma.js";
import { addDays, dayTitle, mondayOf, momentTitle, movePeriod, periodTitle, rangeTitle, routeName, weekdayOf } from "./logic.js";
import { useNow } from "./live.js";
import { areaOf, countExtra, openerOf, useStore } from "./store.js";
import { Icon, TitleBar } from "./ui.js";

const NAMES = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
/** Etiqueta de cada tipo: la corta va dentro del día. */
const TAGS = { extra: ["[Tiempo extra]", "T. extra"], off: ["[Descanso]", "Libre"], holiday: ["[Festivo]", "Festivo"], event: ["[Evento]", "Evento"], closed: ["[Sin servicio]", "Sin serv."], notice: ["[Aviso]", "Aviso"] };
const CLOSED = { transporte: ["Sin camión", "Sin bus"], comedor: ["Comedor cerrado", "No abre"] };
const markOf = ({ type, area }) => (type === "closed" && CLOSED[area]?.[1]) || TAGS[type][1];
/** ¿Es tiempo extra de otro departamento? Se ve más tenue que el propio. */
const isTheirs = ({ extra }) => Boolean(extra) && isOther(extra, api.me()?.dept);

/** [strong, small] de un renglón. */
function wordsOf({ type, area, post, extra, name }) {
  const title = post && said(post.title, post.titleKo);
  if (type === "extra") return [openerOf(extra), `${extra.start} a ${extra.end}`];
  if (type === "holiday") return [name, ""];
  const when = [post.time, post.place].filter(Boolean).join(", ");
  if (type === "off") return [title || holidayOf(post.day) || "Día de descanso", post.nobus ? translate("Sin camiones") : when];
  if (type === "closed") {
    const routes = areaOf("transporte").posts.filter(({ id }) => post.routes.includes(id)).map((route) => translate(routeName(route)));
    return [CLOSED[area]?.[0] ?? areaOf(area).name, [routes.join(", "), title].filter(Boolean).join(". ")];
  }
  return [title, [when, area && translate(areaOf(area).name)].filter(Boolean).join(", ")];
}

function Day({ day, items, today, isChosen, onChoose }) {
  const marks = onDay(items, day);
  const isRed = weekdayOf(day) === 0 || marks.some(({ type }) => ["off", "holiday"].includes(type));
  const signed = (item) => item.type === "extra" && !item.extra.cancelled && api.myExtra(item.id) === "yes";
  return html`<button type="button" class=${`day ${isRed ? "red" : ""} ${day < today ? "past" : ""} ${day === today ? "today" : ""}`} aria-pressed=${isChosen ? "true" : "false"} aria-current=${day === today ? "date" : undefined} onClick=${() => onChoose(isChosen ? null : day)}>
    <span class="hidden">${dayTitle(day, today)}${marks.length ? `: ${marks.length} ${marks.length === 1 ? "aviso" : "avisos"}` : ""}</span><span class="date" aria-hidden="true">${Number(day.slice(8))}</span>
    ${marks.slice(0, marks.length > 3 ? 2 : 3).map((item) => html`<span key=${item.id} class=${`mark ${item.type} ${item.extra?.cancelled ? "void" : isTheirs(item) ? "other" : ""}`} aria-hidden="true">${signed(item) ? "✓ Extra" : markOf(item)}</span>`)}${marks.length > 3 && html`<span class="mark" aria-hidden="true">+${marks.length - 2}</span>`}</button>`;
}
const Names = () => NAMES.map((name) => html`<span key=${name} class=${`week-names ${name === "Dom" ? "red" : ""}`} aria-hidden="true">${name}</span>`);

/** "3", o "1 feb" y "2.1" si es de otro mes. */
const dateOf = (day, today) => { const date = Number(day.slice(8)); return day.slice(0, 7) === today.slice(0, 7) ? date : language() === "ko" ? `${Number(day.slice(5, 7))}.${date}` : dayTitle(day, today).split(" ").slice(1, 3).join(" "); };
/** Un renglón: fecha, qué es y, si es tiempo extra, el botón para inscribirse. */
function Item({ item, today }) {
  const { type, day, until, area, post, extra } = item;
  const [title, note] = wordsOf(item);
  const { counts } = useStore();
  const now = useNow();
  useEffect(() => { if (extra) countExtra(extra.id); }, [extra]); // al traer otra vez lo publicado también se vuelve a contar
  const people = extra && counts[extra.id]?.people;
  const details = extra && said(extra.text, extra.textKo);
  const isOpen = extra && extraState(extra, now) === "open";
  const isRed = day && (["off", "holiday"].includes(type) || weekdayOf(day) === 0);
  const text = html`<span><span class=${`tag ${type} ${isTheirs(item) ? "other" : ""}`}>${TAGS[type][0]}</span> <strong class=${post && title === said(post.title, post.titleKo) ? "text" : undefined}>${title}</strong></span>
    ${note && html`<small class=${post ? "text" : undefined}>${note}</small>`}${details && html`<small class="text">${details}</small>`}
    ${extra && html`<small>${[people !== null && people !== undefined && `${people} ${people === 1 ? "inscrito" : "inscritos"}`, extra.need > 0 && `se necesitan ${extra.need}`].filter(Boolean).join(", ")}</small>`}
    ${isOpen && html`<small>Inscríbete antes del ${momentTitle(extra.closes, today).toLowerCase()}</small>`}`;
  const href = type === "extra" ? "#/extra" : post && (area ? `#/a/${area}` : `#/aviso/${post.id}`);
  const date = !day ? html`<span class="when"><${Icon} name="notice" /></span>` : html`<span class=${`when ${isRed ? "red" : ""}`}><b aria-hidden="true">${until > day ? `${Number(day.slice(8))}-${Number(until.slice(8))}` : dateOf(day, today)}</b><small aria-hidden="true">${NAMES[(weekdayOf(day) + 6) % 7]}</small><span class="hidden">${rangeTitle(day, until)}</span></span>`;
  return html`<li class=${day && until < today ? "past" : ""}>${date}
    ${href ? html`<a class="what" href=${href}>${text}</a>` : html`<div class="what">${text}</div>`}${extra && html`<${JoinExtra} extra=${extra} />`}</li>`;
}
export const Items = ({ items }) => { const { today } = useStore(); return html`<ul class="rows agenda">${items.map((item) => html`<${Item} key=${`${item.type}${item.id}`} item=${item} today=${today} />`)}</ul>`; };

/** Lo que se sirve y se publica ese día, además del calendario. */
function Meals({ day }) {
  const area = areaOf("comedor");
  const dishes = area.on ? area.dishes.filter((dish) => dish.day === day) : [];
  return dishes.length > 0 && html`<dl>${area.options.map(([meal, name]) => { const served = dishes.filter((dish) => dish.meal === meal); return served.length > 0 && html`<div class="meal" key=${meal}><dt>${name}</dt><dd class="text">${served.map((dish) => dish.name).join(", ")}</dd></div>`; })}</dl>`;
}

const SHOWN = 3; // con más, los servicios quedan fuera de la primera vista
const asItem = (post) => ({ id: post.id, type: "notice", day: "", until: "", area: "", post });
/** Primera pantalla: la semana y lo que viene. Al tocar un día se ve solo lo de ese día. */
export function Week() {
  const data = useStore();
  const { today } = data;
  const [monday, setMonday] = useState(mondayOf(today));
  const [chosen, setChosen] = useState(null);
  useEffect(() => { setMonday(mondayOf(today)); setChosen(null); }, [today]); // la página quedó abierta de un día para otro
  const days = weekDays(monday);
  const items = agendaOf(data, days[0], days[6], today);
  const marks = [...items, ...postedOn(data, days[0], days[6], today)];
  const isCurrent = monday === mondayOf(today);
  const all = [...undated(data.master, today).map(asItem), ...agendaOf(data, today, addDays(today, 45), today)]; // los avisos sin fecha van primero
  const mine = all.filter((item) => !isTheirs(item) || api.myExtra(item.id) === "yes"); // el tiempo extra de otros se ve en el calendario y en su página, sin quitar lugar aquí
  const shown = chosen ? onDay(marks, chosen) : isCurrent ? mine.slice(0, SHOWN) : items;
  const move = (weeks) => { setMonday(weeks ? addDays(monday, 7 * weeks) : mondayOf(today)); setChosen(null); };
  const name = { "-7": "Semana pasada", 0: "Esta semana", 7: "Próxima semana" }[Math.round((Date.parse(monday) - Date.parse(mondayOf(today))) / 86_400_000)];
  return html`<section class="block cal" aria-label="Calendario de la semana">
    <div class="cal-head"><div>${name ? html`<h2>${name}</h2><small>${rangeTitle(days[0], days[6])}</small>` : html`<h2>${rangeTitle(days[0], days[6])}</h2>`}</div>
      ${!isCurrent && html`<button type="button" class="link" onClick=${() => move(0)}>Hoy</button>`}<button type="button" class="icon-button" onClick=${() => move(-1)}><${Icon} name="previous" label="Semana anterior" /></button><button type="button" class="icon-button" onClick=${() => move(1)}><${Icon} name="next" label="Semana siguiente" /></button></div>
    <div class="week"><${Names} />${days.map((day) => html`<${Day} key=${day} day=${day} items=${marks} today=${today} isChosen=${day === chosen} onChoose=${setChosen} />`)}</div>
    ${chosen && html`<div class="section-head"><h3>${dayTitle(chosen, today)}</h3><button type="button" class="link" onClick=${() => setChosen(null)}>Ver todo</button></div><${Meals} day=${chosen} />`}
    ${shown.length ? html`<${Items} items=${shown} />` : html`<p class="hint">${chosen ? "Sin avisos para ese día." : isCurrent && all.length ? "Por ahora solo hay tiempo extra de otros departamentos." : "Sin avisos en estas fechas."}</p>`}
    ${!chosen && isCurrent && all.length > shown.length && html`<a class="link" href="#/calendario">${all.length === 1 ? "Ver el aviso" : `Ver los ${all.length} avisos`}</a>`}
  </section>`;
}

/** Un mes con flechas. [items]: función que da lo que se marca entre dos fechas. */
export function Month({ month, onMonth, items, chosen, onChoose }) {
  const { today } = useStore();
  const weeks = monthWeeks(month);
  const marked = items(`${month}-01`, `${month}-31`);
  const move = (step) => onMonth(movePeriod({ kind: "month", start: month }, step).start);
  return html`<div class="cal-head"><div><h2>${periodTitle({ kind: "month", start: month })}</h2></div><button type="button" class="icon-button" onClick=${() => move(-1)}><${Icon} name="previous" label="Mes anterior" /></button><button type="button" class="icon-button" onClick=${() => move(1)}><${Icon} name="next" label="Mes siguiente" /></button></div>
    <div class="month"><${Names} />${weeks.flat().map((day, i) => (day ? html`<${Day} key=${day} day=${day} items=${marked} today=${today} isChosen=${Array.isArray(chosen) ? chosen.includes(day) : day === chosen} onChoose=${() => onChoose(day)} />` : html`<span key=${i} class="day"></span>`))}</div>`;
}

export function CalendarPage() {
  const data = useStore();
  const { today } = data;
  const [month, setMonth] = useState(today.slice(0, 7));
  const [chosen, setChosen] = useState(null);
  const items = (from, to) => agendaOf(data, from, to, today);
  const marks = (from, to) => [...items(from, to), ...postedOn(data, from, to, today)];
  const shown = chosen ? onDay(marks(chosen, chosen), chosen) : [...(month === today.slice(0, 7) ? undated(data.master, today).map(asItem) : []), ...items(`${month}-01`, `${month}-31`)];
  return html`<div class="sheet"><${TitleBar}>Calendario<//><section class="block"><${Month} month=${month} onMonth=${(next) => { setMonth(next); setChosen(null); }} items=${marks} chosen=${chosen} onChoose=${(day) => setChosen(day === chosen ? null : day)} /></section>
    <section class="block"><div class="section-head"><h2>${chosen ? dayTitle(chosen, today) : "Avisos del mes"}</h2>${chosen && html`<button type="button" class="link" onClick=${() => setChosen(null)}>Ver todo</button>`}</div>
      ${chosen && html`<${Meals} day=${chosen} />`}${shown.length ? html`<${Items} items=${shown} />` : html`<p class="hint">${chosen ? "Sin avisos para ese día." : "Sin avisos en estas fechas."}</p>`}</section></div>`;
}
