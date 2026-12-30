// Idioma de la página. El código está en español; en coreano, cada texto pasa por aquí justo antes de dibujarse.
const MEMORY = "semex-idioma";
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const SHORT = MONTHS.map((name) => name.slice(0, 3));
const DAYS = { dom: "일", lun: "월", mar: "화", mié: "수", jue: "목", vie: "금", sáb: "토" };
const WORDS = { hoy: "오늘", ayer: "어제", mañana: "내일", al: "~" };

let exact = null; // null: español
let patterns = [];
let done = new Map();
/** Textos que no están en el diccionario: los usan las pruebas para encontrar frases sin traducir. */
export const missing = new Set();
export const language = () => (exact ? "ko" : "es");

export function readDictionary(source) {
  const pairs = source.trim().split("\n").map((line) => line.split(" => "));
  exact = new Map(pairs.filter(([es]) => !es.includes("{")));
  for (const [es, ko] of pairs) if (!es.includes("{") && !exact.has(es.toLowerCase())) exact.set(es.toLowerCase(), ko);
  patterns = pairs.filter(([es]) => es.includes("{")).sort(([a], [b]) => b.replace(/\{n?\}/g, "").length - a.replace(/\{n?\}/g, "").length || a.length - b.length)
    .map(([es, ko]) => [new RegExp(`^${es.replace(/[.*+?^$()[\]|\\]/g, "\\$&").replaceAll("{n}", "([\\d.,:]+)").replaceAll("{}", "(.+?)")}$`, "s"), ko]);
  done = new Map();
  missing.clear();
}

/** "mar 8 dic", "28 dic al 3 ene 2027", "Diciembre 2026", "hoy, 10:30" */
function date(text) {
  const result = text.toLowerCase()
    .replace(/(?:(dom|lun|mar|mié|jue|vie|sáb) )?(\d{1,2}) (ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)(?: (\d{4}))?(?![a-zá-ú])/g, (_, weekday, day, month, year) => `${year ? `${year}년 ` : ""}${SHORT.indexOf(month) + 1}월 ${day}일${weekday ? `(${DAYS[weekday]})` : ""}`)
    .replace(new RegExp(`(${MONTHS.join("|")}) (\\d{4})`, "g"), (_, month, year) => `${year}년 ${MONTHS.indexOf(month) + 1}월`)
    .replace(/[a-zá-ú]+/g, (word) => WORDS[word] ?? word)
    .replace(/^(\d+)월 (\d+)일 ~ (\d{4})년 (\d+)월/, (_, from, day, year, to) => (Number(from) > Number(to) ? `${year - 1}년 ${from}월 ${day}일 ~ ${year}년 ${to}월` : `${year}년 ${from}월 ${day}일 ~ ${to}월`)); // en coreano el año va al principio
  return result !== text.toLowerCase() && !/[a-zá-ú]/.test(result) ? result : null;
}
function find(text) {
  if (exact.has(text)) return exact.get(text);
  const day = text.toLowerCase();
  if (day in DAYS && text !== day) return DAYS[day]; // "Mar" es martes; "mar" es marzo
  if (SHORT.includes(text)) return `${SHORT.indexOf(text) + 1}월`;
  if (exact.has(text.toLowerCase())) return exact.get(text.toLowerCase());
  const asDate = date(text);
  if (asDate) return asDate;
  for (const [pattern, ko] of patterns) {
    const match = pattern.exec(text);
    if (!match) continue;
    let next = 1;
    return ko.replace(/\{(\d?)\}/g, (_, place) => { const part = match[place || next++]; return translate(part, false); });
  }
  const parts = text.split(", "); // "leche, picante"
  if (parts.length > 1) {
    const translated = parts.map(find);
    if (translated.every(Boolean)) return translated.join(", ");
  }
  return null;
}
export function translate(text, isWhole = true) {
  if (!exact || typeof text !== "string" || !/[a-zá-úñ]/i.test(text)) return text;
  if (!done.has(text)) {
    const core = text.trim();
    const found = find(core.replace(/\s+/g, " "));
    if (found === null && isWhole && !/[가-힣]/.test(core)) missing.add(core); // con coreano: ya traducido, o "Editar" y un título escrito en coreano
    done.set(text, found === null ? text : text.replace(core, () => found));
  }
  return done.get(text);
}

/** De un texto escrito en los dos idiomas, el de la página; si falta, el otro. */
export const said = (es, ko) => (language() === "ko" ? ko || es : es || ko);

async function load(id) {
  if (id === "ko") readDictionary((await import("./ko.js")).default); else exact = null;
  document.documentElement.lang = id === "ko" ? "ko" : "es-MX";
}
/** Al abrir: el idioma elegido en este equipo o, si no se ha elegido, coreano cuando el teléfono está en coreano. */
export async function startLanguage() {
  let saved = null;
  try { saved = localStorage.getItem(MEMORY); } catch { /* sin memoria se decide por el teléfono */ }
  try { await load(saved ?? (navigator.language?.startsWith("ko") ? "ko" : "es")); } catch { /* sin diccionario se queda en español */ }
}
export async function changeLanguage() {
  const next = exact ? "es" : "ko";
  await load(next);
  try { localStorage.setItem(MEMORY, next); } catch { /* dura mientras la página está abierta */ }
}
