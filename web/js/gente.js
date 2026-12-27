// Personas: datos del registro, departamentos y camión. Repite lo que exige el servidor (firestore.rules). Pruebas: tests/web/gente.test.js
import { addDays, cleanNumber, employeePasswordProblem, isNumber, plain, weekdayOf } from "./logic.js";

// ---------------------------------------------------------------- Departamentos
/** Los de fábrica. El propietario los cambia en Ajustes; el id se guarda en cada cuenta y no cambia al renombrar. */
const DEPTS = [["manufactura", "Manufactura"], ["hr", "Recursos Humanos"], ["logistica", "Logística"], ["otro", "Otro"]].map(([id, name]) => ({ id, name }));
/** Otras formas de escribirlos en una lista de Excel. */
const ALIASES = { manufactura: ["produccion", "manufacturing", "제조", "생산"], hr: ["hr", "rh", "인사", "인사과"], logistica: ["logistic", "logistics", "물류"], otro: ["other", "기타"] };
export const DEPT_NAME = 40;

export function deptsOf(raw) {
  const saved = Array.isArray(raw?.settings?.depts) ? raw.settings.depts : [];
  const valid = saved.filter((dept) => /^[a-z0-9]{1,20}$/.test(dept?.id) && typeof dept.name === "string" && dept.name.trim()).map(({ id, name }) => ({ id, name: name.trim().slice(0, DEPT_NAME) }));
  return valid.length ? valid : DEPTS;
}
export const deptName = (depts, id) => depts.find((dept) => dept.id === id)?.name ?? "Sin departamento";
export const findDept = (depts, text) => depts.find(({ id, name }) => plain(name) === plain(text) || id === plain(text) || ALIASES[id]?.includes(plain(text)));
/** Quién se puede registrar: "open", cualquier número; "list", solo los de la lista que subió el propietario. */
export const joinOf = (raw) => { const j = raw?.settings?.join; return j === "list" || j === "closed" ? j : "open"; };

// ---------------------------------------------------------------- Celular
/** Diez cifras si es de México; con + y clave de país si es de otro lado. "044 442...", "+52 1 442..." y "442..." son el mismo. */
export function cleanPhone(raw) {
  const digits = raw.replace(/\D/g, "").replace(/^00(?=\d{11})/, "");
  if (/^010\d{8}$/.test(digits)) return `+82${digits.slice(1)}`; // Corea, como se escribe allá
  const isForeign = /^\s*(\+|00)/.test(raw) && !digits.startsWith("52");
  if (isForeign) return `+${digits}`;
  const local = /^\s*(\+|00)/.test(raw) || digits.length > 11 ? digits.replace(/^52/, "") : digits;
  return local.replace(/^(?:1|01|044|045)(?=\d{10}$)/, "");
}
export const isPhone = (phone) => /^(\d{10}|\+\d{10,15})$/.test(phone);
export const phoneTitle = (phone) => phone.replace(/^(\d{3})(\d{3})(\d{4})$/, "$1 $2 $3");
const worldwide = (phone) => (phone.startsWith("+") ? phone.slice(1) : `52${phone}`);
export const telOf = (phone) => `tel:+${worldwide(phone)}`;
export const whatsappOf = (phone, text) => `https://wa.me/${worldwide(phone)}?text=${encodeURIComponent(text)}`;

// ---------------------------------------------------------------- Registro
export const NAME = 60;
export const cleanName = (raw) => raw.replace(/\s+/g, " ").trim().slice(0, NAME);
/** Lo primero que falta corregir: { field, text }, o null. Revisa solo los campos que trae [person]. */
export function personProblem(person, depts) {
  const { name, number, phone, dept, password } = person;
  if ("name" in person && !/\p{L}{2}/u.test(cleanName(name))) return { field: "name", text: "Escribe tu nombre completo." };
  if ("number" in person && !isNumber(cleanNumber(number))) return { field: "number", text: "Escribe tu número de empleado, como aparece en tu gafete." };
  if ("phone" in person && !isPhone(cleanPhone(phone))) return { field: "phone", text: "Escribe tu celular a 10 dígitos." };
  if ("dept" in person && !depts.some(({ id }) => id === dept)) return { field: "dept", text: "Elige tu departamento." };
  const bad = "password" in person && employeePasswordProblem(password, cleanNumber(number ?? ""));
  return bad ? { field: "password", text: bad } : null;
}

// ---------------------------------------------------------------- Camión
/** [rider]: { days: de 0 (domingo) a 6, skip: fechas en que avisó que no sube }. */
export const isRiding = ({ days, skip }, day) => days.includes(weekdayOf(day)) && !skip.includes(day);
/** Los siguientes [count] días que le toca, para avisar cuáles no. */
export function rideDays({ days }, from, count) {
  const found = [];
  for (let day = from; days.length && found.length < count; day = addDays(day, 1)) if (days.includes(weekdayOf(day))) found.push(day);
  return found;
}
