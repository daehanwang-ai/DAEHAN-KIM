// Calendario de la planta: eventos, descansos, tiempo extra y días en que un servicio no opera. Sin pantalla ni red.
// Pruebas: tests/web/agenda.test.js
import { addDays, AREA_IDS, cleanPost, cleanTime, isDay, isLive, LIMITS, mondayOf, weekdayOf } from "./logic.js";

const list = (value) => (Array.isArray(value) ? value : []);
const text = (value, max) => (typeof value === "string" ? value.slice(0, max) : "");

/** Lo que publica el propietario para todos: { master: avisos, extra: días de tiempo extra }. */
export function cleanAgenda(raw) {
  const extra = raw?.extra && typeof raw.extra === "object" ? Object.entries(raw.extra) : [];
  return {
    master: list(raw?.master?.posts).map(cleanPost).filter(Boolean).sort((a, b) => b.at - a.at),
    extra: extra.map(([id, each]) => ({
      id, day: each?.day, start: cleanTime(text(each?.start, 5)), end: cleanTime(text(each?.end, 5)), need: Number(each?.need) || 0, depts: list(each?.depts).filter((dept) => typeof dept === "string"),
      text: text(each?.text, LIMITS.post), textKo: text(each?.textKo, LIMITS.post), closes: Number(each?.closes) || 0, bus: each?.bus === true, cancelled: each?.cancelled === true, at: Number(each?.at) || 0,
    })).filter(({ day, start, end }) => isDay(day) && start && end).sort((a, b) => (`${a.day}${a.start}` < `${b.day}${b.start}` ? -1 : 1)),
  };
}

// ---------------------------------------------------------------- Semanas y meses
export const weekDays = (day) => Array.from({ length: 7 }, (_, n) => addDays(mondayOf(day), n));
/** Semanas del mes "2027-01", de lunes a domingo. Los días de otro mes quedan vacíos. */
export function monthWeeks(month) {
  const weeks = [];
  for (let monday = mondayOf(`${month}-01`); monday.slice(0, 7) <= month; monday = addDays(monday, 7)) weeks.push(weekDays(monday).map((day) => (day.startsWith(month) ? day : "")));
  return weeks;
}

/** Descansos obligatorios de la Ley Federal del Trabajo (artículo 74). Vacío si el día no es festivo. */
export function holidayOf(day) {
  const [year, month, date] = [Number(day.slice(0, 4)), day.slice(5, 7), Number(day.slice(8))];
  const isMonday = (n) => weekdayOf(day) === 1 && Math.ceil(date / 7) === n; // primer o tercer lunes del mes
  const fixed = { "01-01": "Año Nuevo", "05-01": "Día del Trabajo", "09-16": "Día de la Independencia", "12-25": "Navidad" }[day.slice(5)];
  if (fixed) return fixed;
  if (month === "02" && isMonday(1)) return "Día de la Constitución";
  if (month === "03" && isMonday(3)) return "Natalicio de Benito Juárez";
  if (month === "11" && isMonday(3)) return "Día de la Revolución";
  return month === "10" && date === 1 && year % 6 === 2 ? "Cambio del Poder Ejecutivo Federal" : ""; // 2024, 2030, 2036
}

// ---------------------------------------------------------------- Qué pasa cada día
const covers = ({ day, until }, date) => day <= date && date <= until;
/** Publicaciones con fecha, del propietario ("") y de las áreas. Las que se programaron para después de [today] todavía no se ven. */
const published = ({ master, areas }, today) => [
  ...master.map((post) => ({ post, area: "" })), ...AREA_IDS.flatMap((area) => (areas[area]?.on || area === "general" ? areas[area]?.posts ?? [] : []).map((post) => ({ post, area }))),
].filter(({ post }) => post.from <= today);
const dated = (data, today) => published(data, today).filter(({ post }) => post.day);

/** Entre [from] y [to]: [{ id, type, day, until, area, post o extra }]. type: off, holiday, extra, event, closed o notice. */
export function agendaOf(data, from, to, today) {
  const items = [
    ...dated(data, today).map(({ post, area }) => ({ id: post.id, type: post.kind, day: post.day, until: post.until, area, post })),
    ...data.extra.map((extra) => ({ id: extra.id, type: "extra", day: extra.day, until: extra.day, area: "", extra })),
  ].filter(({ day, until }) => day <= to && until >= from);
  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (holidayOf(day) && !items.some((item) => item.type === "off" && covers(item, day))) items.push({ id: day, type: "holiday", day, until: day, area: "", name: holidayOf(day) });
  }
  // En el mismo día va primero lo del propietario: descanso, tiempo extra y lo demás; después, lo de cada área
  const rank = ({ area, type }) => (area ? 10 : 0) + ["off", "holiday", "extra", "event", "notice", "closed"].indexOf(type);
  return items.sort((a, b) => (a.day === b.day ? rank(a) - rank(b) : a.day < b.day ? -1 : 1));
}
export const onDay = (items, day) => items.filter((item) => covers(item, day)).sort((a, b) => Boolean(a.area) - Boolean(b.area));
/** Avisos del propietario que no son de un día: vales, cambios de horario... */
export const undated = (master, today) => master.filter((post) => !post.day && isLive(post, today));
/** Los avisos sin fecha, de todos, puestos en el día en que se publicaron: así nada de lo que se avisa falta en el calendario. */
export const postedOn = (data, from, to, today) => published(data, today).filter(({ post }) => post.kind === "notice" && !post.day && isLive(post, today) && post.from >= from && post.from <= to)
  .map(({ post, area }) => ({ id: post.id, type: "notice", day: post.from, until: post.from, area, post }));
/** ¿Pasa la ruta ese día? No, si hay descanso sin camiones o transporte avisó que no opera. */
export const isRunning = (data, routeId, day, today) => !dated(data, today).some(({ post, area }) => covers(post, day) && (area ? area === "transporte" && post.kind === "closed" && (!post.routes.length || post.routes.includes(routeId)) : post.nobus));

// ---------------------------------------------------------------- Tiempo extra
/** "open", "closed" (ya venció) o "cancelled". */
export const extraState = ({ closes, cancelled }, now) => (cancelled ? "cancelled" : now >= closes ? "closed" : "open");
/** ¿Lo abrió otro departamento? La persona se puede inscribir, pero va de apoyo. Sin departamentos, el día es de toda la planta. */
export const isOther = ({ depts }, dept) => Boolean(dept) && depts.length > 0 && !depts.includes(dept);
/** Momento en que cierran las inscripciones, con la hora de Querétaro (UTC-6 todo el año). */
export const closingOf = (day, time) => Date.parse(`${day}T${time}:00Z`) + 6 * 3600e3;
export function hoursOf({ start, end }) {
  const minutes = (clock) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
  return ((minutes(end) - minutes(start) + 1440) % 1440) / 60;
}
