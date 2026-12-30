// Listas de personas que entran y salen de Excel: empleados, inscritos a tiempo extra y asistencia. Solo lo descarga el panel.
// Pruebas: tests/web/gente.test.js
import { isOther } from "./agenda.js";
import { cleanName, cleanPhone, deptName, findDept, isPhone, isRiding } from "./gente.js";
import { cleanNumber, employeePasswordProblem, isNumber, plain, routeName } from "./logic.js";

export const ADDRESS = 200;
export const cleanAddress = (raw) => raw.replace(/\s+/g, " ").trim().slice(0, ADDRESS);

/** Celdas de un renglón: separadas por tabulador (pegado), por coma o punto y coma (CSV) o por espacios. */
function readCells(line) {
  if (line.includes("\t")) return line.split("\t").map((cell) => cell.trim());
  if (!/[;,]/.test(line)) return line.trim().split(/\s+/);
  const cells = [""];
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"' && quoted && line[i + 1] === '"') { cells[cells.length - 1] += '"'; i++; }
    else if (char === '"') quoted = !quoted;
    else if (!quoted && (char === "," || char === ";")) cells.push("");
    else cells[cells.length - 1] += char;
  }
  return cells.map((cell) => cell.trim().replace(/^="(.*)"$/, "$1").replace(/^'(?=[=+\-@])/, ""));
}
const COLUMNS = [["name", /^(nombre|name|이름|성명)/], ["number", /^(num|no\b|n°|empleado|employee|nomina|id\b|사번|사원)/], ["dept", /^(dep|area|부서|소속)/], ["phone", /^(cel|tel|mov|phone|mobile|whats|휴대|핸드폰|핸폰|전화)/], ["password", /^(contra|clave|pass|비밀|비번)/], ["address", /^(domic|direc|calle|address|주소|거주|실거주|실제거주)/]];
const columnOf = (cell) => COLUMNS.find(([, pattern]) => pattern.test(plain(cell)))?.[0];

/** Una celda de Excel con saltos de línea llega entre comillas: se pone en un solo renglón. */
const oneLine = (raw) => raw.replace(/(^|[\t,;\n])"((?:[^"]|"")*)"(?=[\t,;\r\n]|$)/g, (all, before, text) => {
  if (!/[\r\n]/.test(text)) return all;
  const joined = text.replace(/\s*[\r\n]+\s*/g, " ");
  return before + (raw.includes("\t") ? joined.replaceAll('""', '"') : `"${joined}"`);
});
/** { lines: [{ line, cells: { number, name... } }], hasNumber }. Con encabezado, las columnas van en cualquier orden; sin él, en el de la lista que se descarga. */
function readTable(raw, order) {
  const lines = oneLine(raw.replace(/^\ufeff/, "")).split(/\r?\n/).map((source, i) => ({ line: i + 1, source })).filter(({ source }) => source.replace(/["\s;,]/g, ""));
  if (!lines.length) return { lines, hasNumber: true };
  const first = readCells(lines[0].source);
  const isHeader = first.some(columnOf) && !first.some((cell) => /\d{2}/.test(cell));
  const columns = isHeader ? first.map(columnOf) : order(first.length);
  return {
    lines: lines.slice(isHeader ? 1 : 0).map(({ line, source }) => ({ line, cells: Object.fromEntries(readCells(source).map((cell, i) => [columns[i], cell]).filter(([column]) => column)) })),
    hasNumber: columns.includes("number"),
  };
}
const FULL = ["number", "name", "dept", "phone", "password", "address"];

/**
 * Lista de empleados. Con contraseña, la cuenta queda lista; sin ella, la persona se registra sola.
 * { rows: [{ number, name, dept, phone, password, address }], wrong: [{ line, text, problem }], newDepts: nombres que no existen, withPassword, waiting, shared }
 * En un departamento que no existe, dept trae el nombre escrito. address solo viene si la lista lo trae.
 */
export function readPeople(raw, depts) {
  const { lines, hasNumber } = readTable(raw, (width) => (width < 3 ? ["number", "password"] : FULL));
  const rows = new Map();
  const wrong = [];
  const fresh = new Map();
  if (!hasNumber) return { rows: [], wrong: [{ line: 1, text: "", problem: "Falta la columna del número de empleado." }], newDepts: [], withPassword: 0, waiting: 0, shared: 0 };
  for (const { line, cells } of lines) {
    const number = cleanNumber(cells.number ?? "");
    const [name, phone, password] = [cleanName(cells.name ?? ""), cells.phone ? cleanPhone(cells.phone) : "", cells.password ?? ""];
    const problem = !isNumber(number) ? "El número no es válido." : rows.has(number) ? "Este número está repetido." : name && !/\p{L}{2}/u.test(name) ? "El nombre no es válido." : phone && !isPhone(phone) ? "El celular no es válido." : password ? employeePasswordProblem(password, number) : null;
    if (problem) { wrong.push({ line, text: cells.number ?? "", problem }); continue; }
    const typed = cleanName(cells.dept ?? "");
    const known = typed && findDept(depts, typed);
    if (typed && !known && !fresh.has(plain(typed))) fresh.set(plain(typed), typed);
    const address = cleanAddress(cells.address ?? "");
    rows.set(number, { number, name, dept: known ? known.id : typed ? fresh.get(plain(typed)) : "", phone, password, ...(address && { address }) });
  }
  const people = [...rows.values()];
  const times = new Map();
  for (const { password } of people) if (password) times.set(password, (times.get(password) ?? 0) + 1);
  const withPassword = people.filter(({ password }) => password).length;
  return { rows: people, wrong, newDepts: [...fresh.values()], withPassword, waiting: people.length - withPassword, shared: [...times.values()].filter((n) => n > 1).reduce((sum, n) => sum + n, 0) };
}

/** Excel quita los ceros y convierte un celular en 4.42E+09: los números se protegen. Un texto que empieza con = no se ejecuta. */
const cell = (value) => `"${(/^[\d.,:/+\-eE]+$/.test(value) ? `="${value}"` : /^[=+\-@]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`;
export function peopleCsv(people, depts) {
  const rows = people.map(({ number, name = "", dept = "", phone = "", password = "", address = "" }) => `"${number}",${[name, dept && deptName(depts, dept), phone, password, address].map(cell).join(",")}`);
  return `\ufeff${['"Número de empleado","Nombre","Departamento","Celular","Contraseña","Domicilio"', ...rows].join("\r\n")}\r\n`;
}

// ---------------------------------------------------------------- Tiempo extra
/** Cuántos se inscribieron de cada departamento: { departamento: personas }. */
export function countByDept(people) {
  const counts = {};
  for (const { state, dept } of people) if (state === "yes") counts[dept] = (counts[dept] ?? 0) + 1;
  return counts;
}
/** [{ id, name, count, isSupport }]: primero los departamentos que abrieron el día, aunque nadie se haya inscrito, y después los que van de apoyo. */
export function deptRows(counts, event, depts) {
  const known = depts.map(({ id, name }) => ({ id, name, count: counts[id] ?? 0, isSupport: isOther(event, id) }));
  const others = Object.values(counts).reduce((sum, count) => sum + count, 0) - known.reduce((sum, { count }) => sum + count, 0); // su departamento ya no existe
  return [...known, { id: "", name: "Sin departamento", count: others, isSupport: event.depts.length > 0 }]
    .filter(({ id, count }) => count > 0 || event.depts.includes(id)).sort((a, b) => a.isSupport - b.isSupport);
}
/**
 * Camión que toma una persona ese día: { kind, route, stop, time }. [trip]: { single, week }, el que pidió para ese día y el de todas las semanas.
 * kind: "day", lo pidió para ese día; "week", le toca el de siempre; "", ninguno. Si la ruta ya no está publicada, queda la parada.
 */
export function tripOf({ single, week } = {}, day, routes) {
  const ride = single ?? (week && isRiding(week, day) ? week : null);
  if (!ride) return { kind: "", route: "", stop: "", time: "" };
  const post = routes.find(({ id }) => id === ride.route);
  return { kind: single ? "day" : "week", route: post ? routeName(post) : "", stop: ride.stop, time: post?.stops.find(({ name }) => name === ride.stop)?.time ?? "" };
}
/** Quiénes van en una ruta ese día, en el orden de sus paradas. [riders]: sus inscripciones. Quien va cada semana y además pidió ese día sale una vez, en la parada que pidió. */
export function ridersOn(riders, day, stops) {
  const order = (stop) => { const i = stops.findIndex(({ name }) => name === stop); return i < 0 ? stops.length : i; };
  const going = riders.filter((rider) => rider.when === day || isRiding(rider, day)).sort((a, b) => (a.when === day) - (b.when === day));
  return [...new Map(going.map((rider) => [rider.number, rider])).values()].sort((a, b) => order(a.stop) - order(b.stop) || a.name.localeCompare(b.name));
}
/** Cuántos suben en cada parada, en el orden de la ruta: [{ route, time, stop, count }]. [trips]: lo que da tripOf. */
export function stopRows(trips) {
  const rows = new Map();
  for (const { kind, route, time, stop } of trips) {
    if (!kind) continue;
    const key = JSON.stringify([route, stop]);
    rows.set(key, { route, time, stop, count: (rows.get(key)?.count ?? 0) + 1 });
  }
  return [...rows.values()].sort((a, b) => a.route.localeCompare(b.route, "es", { numeric: true }) || a.time.localeCompare(b.time) || a.stop.localeCompare(b.stop));
}
/** Números de quienes trabajaron, pegados del reloj checador. Si trae nombres, se conservan. */
export function readWorked(raw) {
  const { lines } = readTable(raw, () => ["number", "name"]);
  const rows = new Map();
  const wrong = [];
  for (const { line, cells } of lines) {
    const number = cleanNumber(cells.number ?? "");
    if (!isNumber(number) || !/\d/.test(number)) wrong.push({ line, text: cells.number ?? "" });
    else if (!rows.has(number)) rows.set(number, { number, name: cleanName(cells.name ?? "") });
  }
  return { rows: [...rows.values()], wrong };
}
/** result: "both", se inscribió y trabajó; "absent", se inscribió y no llegó; "extra", trabajó sin inscribirse. */
export function compareWork(people, worked) {
  const here = new Set(worked.map(({ number }) => number));
  const signed = people.filter(({ state }) => state === "yes");
  const names = new Map(people.map((person) => [person.number, person]));
  return [
    ...signed.map((person) => ({ ...person, result: here.has(person.number) ? "both" : "absent" })),
    ...worked.filter(({ number }) => names.get(number)?.state !== "yes").map(({ number, name }) => ({ dept: "", name, ...names.get(number), number, result: "extra" })),
  ];
}
