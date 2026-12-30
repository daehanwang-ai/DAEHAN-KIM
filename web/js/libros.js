// Archivos de Excel del panel: qué hojas lleva cada uno, con qué columnas y qué renglones. Sin pantalla ni red.
// Pruebas: tests/web/libros.test.js
import { hoursOf, isOther } from "./agenda.js";
import { deptName, phoneTitle, VISIT_STATUS } from "./gente.js";
import { translate } from "./idioma.js";
import { addCounts, addDays, clockOf, countTiles, dayOf, folio, labelOf, mondayOf, movePeriod, routeName, STATUS, summarize, vocStats } from "./logic.js";
import { compareWork, ridersOn, tripOf } from "./padron.js";
import { toXlsx } from "./xlsx.js";

// ---------------------------------------------------------------- Periodo
export function daysOf(from, to) {
  const days = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}
export const lastDayOf = (month) => addDays(`${movePeriod({ kind: "month", start: month }, 1).start}-01`, -1);
/** Primer y último día de una semana, un mes o un año del tablero. */
export const rangeOf = ({ kind, start }) => (kind === "week" ? { from: start, to: addDays(start, 6) } : kind === "month" ? { from: `${start}-01`, to: lastDayOf(start) } : { from: `${start}-01-01`, to: `${start}-12-31` });
export const rangeProblem = (from, to, most) => (!from || !to ? "Elige las dos fechas." : from > to ? "La fecha final no puede ser anterior a la inicial." : (Date.parse(to) - Date.parse(from)) / 86_400_000 >= most ? `Elige un periodo de ${most} días o menos.` : null);

/** Las etiquetas con las que el servidor cuenta justo de [from] a [to], las menos posibles: meses, semanas y días. Si llega a [today] o más allá, sirve también una semana o un mes que no ha terminado: después de hoy no hay nada. */
export function coverOf(from, to, today) {
  const days = daysOf(from, to < today ? to : today);
  const best = [...days.map(() => null), []]; // best[i]: las que cubren del día i al final
  for (let i = days.length - 1; i >= 0; i--) {
    const [day, month] = [days[i], days[i].slice(0, 7)];
    const choices = [[`d${day}`, 1], day === mondayOf(day) && [`s${day}`, 7], day.endsWith("-01") && [`m${month}`, Number(lastDayOf(month).slice(8))]].filter(Boolean);
    for (const [tag, length] of choices) {
      const rest = best[i + length] ?? (to >= today && i + length > days.length ? [] : null);
      if (rest && (!best[i] || rest.length + 1 <= best[i].length)) best[i] = [tag, ...rest];
    }
  }
  return best[0];
}
const DAILY = 62; // un periodo más largo se resume por mes
/** Los renglones de "Por día", hasta hoy: { label: día o mes, tags }. */
export function stretchesOf(from, to, today) {
  const days = daysOf(from, to < today ? to : today);
  if (days.length <= DAILY) return days.map((day) => ({ label: day, tags: [`d${day}`] }));
  return [...new Set(days.map((day) => day.slice(0, 7)))].map((month) => ({ label: month, tags: coverOf(from > `${month}-01` ? from : `${month}-01`, to < lastDayOf(month) ? to : lastDayOf(month), today) }));
}

// ---------------------------------------------------------------- Hojas
const OWN = { isOwn: true }; // lo escribió una persona o es un número: no se traduce
const LONG = { ...OWN, type: "long" };
const DATE = { ...OWN, type: "day" };
/** [columns]: [título, ancho, qué va en la celda, detalles]. Las que no apliquen se pasan como false. */
function sheetOf(name, columns, records) {
  const kept = columns.filter(Boolean);
  return { name, columns: kept.map(([title, width, , more]) => ({ title, width, ...more })), rows: records.map((record) => kept.map(([, , value]) => value(record))) };
}
/** Promesa con el archivo, en el idioma de la página. */
export const toBook = (sheets) => toXlsx(sheets.map(({ name, columns, rows }) => ({
  name: translate(name), columns: columns.map((column) => ({ ...column, title: translate(column.title) })), rows: rows.map((row) => row.map((cell, i) => (typeof cell === "string" && !columns[i].isOwn ? translate(cell) : cell))),
})));
const yes = (value) => (value ? "Sí" : "");
const round = (value, digits) => (value == null ? "" : Number(value.toFixed(digits)));
const DAY = ["Fecha", 12, ({ day }) => day, DATE];
const SENT = ["Hora", 8, ({ createdAt }) => clockOf(createdAt), OWN];

export const dishSheet = (dishes) => sheetOf("Platillos", [["Platillo", 36, ({ name }) => name, OWN], ["Me gustó", 12, ({ up }) => up], ["No me gustó", 12, ({ down }) => down], ["Gustó a", 11, ({ share }) => share, { type: "share" }], ["Veces servido", 11, ({ times }) => times]], dishes);
export const visitSheet = (visits, depts) => sheetOf("Visitas", [
  DAY, ["Hora", 8, ({ time }) => time, OWN], ["Nombre de quien visita", 26, ({ name }) => name, OWN], ["Personas", 10, ({ people }) => people], ["Placas del auto", 22, ({ plates }) => plates, OWN], ["Motivo de la visita", 34, ({ reason }) => reason, LONG],
  ["La registró", 24, ({ host }) => host, OWN], ["Departamento", 16, ({ dept }) => deptName(depts, dept)], ["Celular", 15, ({ phone }) => phoneTitle(phone), OWN], ["Estado", 14, ({ status }) => VISIT_STATUS[status][0]], ["Motivo de la respuesta", 34, ({ reply }) => reply, LONG],
], [...visits].sort((a, b) => (`${a.day}${a.time}` < `${b.day}${b.time}` ? -1 : 1)));

/**
 * Un servicio entre dos fechas. [stretches]: { label, counts } con las calificaciones de cada día o mes. [options] y [menus]: calificaciones de cada categoría del área; [good] y [bad]: cuántas eligieron cada motivo.
 * [comments], [vocs] y [cheers]: lo que mandaron los empleados. [visits] y [dishes]: solo en las áreas que los tienen.
 */
export function areaSheets(area, { from, to, now, stretches, options, menus, good, bad, comments, vocs, cheers, visits, dishes, depts = [] }) {
  const counts = addCounts(stretches.map((each) => each.counts));
  const { total, average } = summarize(counts);
  const stats = vocStats(vocs, now);
  const isMonthly = stretches[0]?.label.length === 7;
  const sorted = (rows) => [...rows].sort((a, b) => a.createdAt - b.createdAt);
  const inside = (rows, label) => rows.filter(({ day }) => day.startsWith(label)).length;
  const facts = [
    ["Nombre del servicio", translate(area.name)], ["Periodo", from === to ? from : `${from} ~ ${to}`], ["Archivo preparado", `${dayOf(now)} ${clockOf(now)}`],
    ["Promedio", round(average, 2)], ["Calificaciones", total], ...[5, 4, 3, 2, 1].map((star) => [star === 1 ? "1 estrella" : `${star} estrellas`, counts[star - 1]]), ["Comentarios con estrellas", comments.length],
    ["VOC recibidos", stats.total], ...Object.entries(STATUS).map(([id, name]) => [name, vocs.filter(({ status }) => status === id).length]), ["Confirmados", stats.confirmed], ["Reabiertos", stats.reopened], ["Horas a la primera respuesta", round(stats.hours, 1)],
    ["Ánimos", cheers.length], visits && ["Visitas", visits.length],
  ].filter(Boolean);
  const kinds = [
    ...area.options.map(([, name], i) => ({ group: area.zones ? "Por zona" : "Por servicio", name, ...summarize(options[i]) })),
    ...area.menus.map(([, name], i) => ({ group: "Por menú", name, ...summarize(menus[i]) })),
    ...area.aspects.map(([, name], i) => ({ group: "Qué gustó (4 y 5)", name, total: good[i] })), ...area.aspects.map(([, name], i) => ({ group: "Qué falló (1 a 3 estrellas)", name, total: bad[i] })),
    ...(area.zones || area.services ? countTiles(area, vocs).map(({ label, count }) => ({ group: area.zones ? "Solicitudes por zona" : "Solicitudes por servicio", name: label, total: count })) : []),
    ...(area.services ? [] : area.topics.map(([id, name]) => ({ group: "VOC por tema", name, total: vocs.filter(({ topic }) => topic === id).length }))),
  ];
  return [
    sheetOf("Resumen", [["Concepto", 30, ([name]) => name], ["Valor", 34, ([, value]) => value, { ...OWN, type: "left" }]], facts),
    sheetOf(isMonthly ? "Por mes" : "Por día", [
      isMonthly ? ["Mes", 10, ({ label }) => label, OWN] : ["Fecha", 12, ({ label }) => label, DATE],
      ["Promedio", 10, (each) => summarize(each.counts).average, { type: "average" }], ["Calificaciones", 13, (each) => summarize(each.counts).total],
      ...[1, 2, 3, 4, 5].map((star) => [star === 1 ? "1 estrella" : `${star} estrellas`, 10, (each) => each.counts[star - 1]]),
      ...[["Comentarios con estrellas", comments], ["VOC", vocs], ["Ánimos", cheers]].map(([name, rows]) => [name, rows === comments ? 18 : 10, ({ label }) => inside(rows, label)]),
    ], stretches),
    sheetOf("Por categoría", [["Grupo", 28, ({ group }) => group], ["Categoría", 28, ({ name }) => name], ["Registros", 10, (kind) => kind.total], ["Promedio", 10, (kind) => kind.average, { type: "average" }]], kinds),
    sheetOf("Comentarios con estrellas", [
      DAY, SENT, ["Estrellas", 9, ({ stars }) => stars], area.options.length > 0 && [area.zones ? "Zona" : "Servicio", 16, ({ option }) => labelOf(area.options, option)], area.menus.length > 0 && ["Menú", 12, ({ menu }) => labelOf(area.menus, menu)],
      ["Motivo", 18, ({ aspect }) => labelOf(area.aspects, aspect)], ["Comentario", 70, ({ comment }) => comment, LONG],
    ], sorted(comments)),
    sheetOf("VOC", [
      ["Folio", 10, ({ id }) => folio(id), OWN], DAY, SENT, area.zones && ["Zona", 16, ({ zone }) => labelOf(area.zones, zone)], [area.services ? "Servicio que se pide" : "Tema", 20, ({ topic }) => labelOf(area.topics, topic)],
      ["Urgente", 9, ({ urgent }) => yes(urgent)], ["Texto", 60, ({ text }) => text, LONG], ["Lugar", 22, ({ place }) => place, LONG], ["Contacto", 18, ({ contact }) => contact, OWN],
      ["Estado", 12, ({ status }) => STATUS[status]], ["Fecha en que quedará", 13, ({ due }) => due, DATE], ["Respuesta", 50, ({ reply }) => reply, LONG],
      ["Horas a la primera respuesta", 14, ({ repliedAt, createdAt }) => (repliedAt ? round((repliedAt - createdAt) / 3600e3, 1) : "")], ["Confirmación del empleado", 16, ({ verdict }) => ({ yes: "Quedó resuelto", no: "No quedó resuelto" })[verdict] ?? ""],
      ["Por qué no quedó", 40, ({ again }) => again, LONG], ["Foto", 8, ({ photo }) => yes(photo)],
    ], sorted(vocs)),
    sheetOf("Ánimos", [DAY, SENT, ["Texto", 80, ({ text }) => text, LONG]], sorted(cheers)),
    dishes && dishSheet(dishes), visits && visitSheet(visits, depts),
  ].filter(Boolean);
}

// ---------------------------------------------------------------- Tiempo extra
export const RESULTS = { both: ["Se inscribió y trabajó", "good"], absent: ["Se inscribió y no llegó", "bad"], extra: ["Trabajó sin inscribirse", "warn"] };
export const RIDES = { day: "Lo pidió para ese día", week: "Todas las semanas", "": "No lo pidió" };
/** La lista de un día: quienes se inscribieron y, si ya se comparó la asistencia, quien trabajó sin inscribirse. Primero los del departamento que lo abrió. [trips]: lo que da readTrips. */
export function signedRows({ event, people, trips }, { depts, routes }) {
  const rows = event.workedAt > 0 ? compareWork(people, event.worked) : people.filter(({ state }) => state === "yes");
  return rows.map((row) => ({ ...row, phone: "", address: "", ...trips.get(row.number), trip: tripOf(trips.get(row.number), event.day, routes), isSupport: isOther(event, row.dept) }))
    .sort((a, b) => a.isSupport - b.isSupport || deptName(depts, a.dept).localeCompare(deptName(depts, b.dept)) || a.name.localeCompare(b.name));
}
/** [days]: { event, opener, people, trips }. El camión, el celular y el domicilio son solo para el propietario. */
export function extraSheets(days, { depts, routes, isOwner }) {
  const lists = days.map((day) => ({ ...day, day: day.event.day, rows: signedRows(day, { depts, routes }) }));
  const isChecked = days.some(({ event }) => event.workedAt > 0);
  const count = (result) => ({ event, rows }) => (event.workedAt > 0 ? rows.filter((row) => row.result === result).length : "");
  const about = [DAY, ["Horario", 14, ({ event }) => `${event.start} ~ ${event.end}`, OWN], ["Tiempo extra de", 20, ({ opener }) => opener, OWN]];
  return [
    sheetOf("Lista de inscritos", [
      ...about, ["Número de empleado", 12, ({ number }) => number, OWN], ["Nombre", 26, ({ name }) => name, OWN], ["Departamento", 16, ({ dept }) => deptName(depts, dept)], ["Apoyo de otro departamento", 13, ({ isSupport }) => (isSupport ? "Sí" : "No")],
      ["Se inscribió", 17, ({ at }) => (at ? `${dayOf(at)} ${clockOf(at)}` : ""), OWN], isChecked && ["Resultado", 24, ({ result }) => RESULTS[result]?.[0] ?? ""],
      ...(isOwner ? [["Celular", 15, ({ phone }) => phoneTitle(phone), OWN], ["Camión", 20, ({ trip }) => RIDES[trip.kind]], ["Ruta", 26, ({ trip }) => trip.route, OWN], ["Hora", 8, ({ trip }) => trip.time, OWN], ["Parada", 26, ({ trip }) => trip.stop, OWN], ["Domicilio", 50, ({ address }) => address, LONG]] : []),
    ], lists.flatMap(({ rows, ...day }) => rows.map((row) => ({ ...day, ...row })))),
    sheetOf("Totales por día", [
      ...about, ["Horas por persona", 12, ({ event }) => hoursOf(event)], ["Personas que se necesitan", 13, ({ event }) => event.need || ""], ["Inscritos", 10, ({ people }) => people.filter(({ state }) => state === "yes").length],
      ["Apoyo de otros departamentos", 14, ({ event, people }) => people.filter(({ state, dept }) => state === "yes" && isOther(event, dept)).length],
      ...(isChecked ? [["Trabajaron", 11, ({ event }) => (event.workedAt > 0 ? event.worked.length : "")], ["No llegaron", 11, count("absent")], ["Sin inscribirse", 12, count("extra")]] : []), ["Estado", 12, ({ event }) => (event.cancelled ? "Cancelado" : "")],
    ], lists),
  ];
}

// ---------------------------------------------------------------- Pasajeros
/**
 * Quién va cada día en cada ruta. [riders]: inscripciones de todas las semanas, también las de quien dejó su lugar, y de días sueltos. [boarding]: listas que ya se guardaron; quien subió sale aunque hoy ya no esté inscrito.
 * [runs]: ¿la ruta pasa ese día? [isCalled]: ¿sigue en pie el tiempo extra de ese día?
 */
export function riderSheets({ days, routes, riders, boarding, runs, isCalled }) {
  const known = new Map(riders.map((rider) => [rider.number, rider]));
  const rows = days.flatMap((day) => {
    const lists = boarding.filter((list) => list.day === day);
    const singles = isCalled(day) ? riders.filter(({ when }) => when === day) : [];
    const moved = new Set(singles.map(({ number }) => number)); // ese día van donde lo pidieron, no en su ruta de siempre
    const going = [...singles, ...riders.filter(({ when, number, since }) => when === "week" && !moved.has(number) && !(since && dayOf(since) > day))];
    const posts = [...routes.filter(({ id }) => runs(id, day) || lists.some(({ route }) => route === id)), ...lists.filter(({ route }) => !routes.some(({ id }) => id === route)).map(({ route, name }) => ({ id: route, title: name, stops: [] }))];
    return posts.flatMap((post) => {
      const { aboard = [], missing = [] } = lists.find(({ route }) => route === post.id) ?? {};
      const expected = ridersOn(going.filter(({ route }) => route === post.id), day, post.stops).map((rider) => ({ ...rider, kind: RIDES[rider.when === day ? "day" : "week"] }));
      const others = [...aboard.map((number) => ({ number })), ...missing].filter(({ number }) => !expected.some((rider) => rider.number === number)).map((person) => { const { name = "", phone = "" } = known.get(person.number) ?? {}; return { name, phone, stop: "", kind: "", ...person }; });
      return [...expected, ...others].map(({ number, name, phone, stop, kind }) => {
        const absent = missing.find((person) => person.number === number);
        return { day, route: routeName(post), time: post.stops.find((each) => each.name === stop)?.time ?? "", stop, number, name, phone, kind, boarded: aboard.includes(number) ? "Sí" : absent ? "No" : "", note: absent?.note ?? "" };
      });
    });
  });
  const absent = boarding.flatMap(({ day, name: route, missing }) => missing.map((person) => ({ ...person, day, route }))).sort((a, b) => (`${a.day}${a.route}` < `${b.day}${b.route}` ? -1 : 1));
  const [route, stop, number, name, note] = [["Ruta", 28, (row) => row.route, OWN], ["Parada", 28, (row) => row.stop, OWN], ["Número de empleado", 12, (row) => row.number, OWN], ["Nombre", 26, (row) => row.name, OWN], ["Motivo", 22, (row) => row.note]];
  return [
    sheetOf("Pasajeros", [DAY, route, ["Hora", 8, ({ time }) => time, OWN], stop, number, name, ["Celular", 15, ({ phone }) => phoneTitle(phone), OWN], ["Camión", 20, ({ kind }) => kind], ["¿Subió?", 9, ({ boarded }) => boarded], note], rows),
    sheetOf("No subieron", [DAY, route, stop, number, name, note], absent),
  ];
}
