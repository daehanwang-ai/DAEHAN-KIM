// Demostración: la misma página y el mismo código de datos, con Firebase de mentira y datos de ejemplo.
// La barra de arriba está en coreano porque la usa el propietario para revisar la página antes de publicarla.
import { setApi } from "../web/js/api.js";
import { startApp } from "../web/js/app.js";
import { createBackend } from "../web/js/backend.js";
import { language } from "../web/js/idioma.js";
import { AREA_IDS, OWNER } from "../web/js/logic.js";
import { toast } from "../web/js/ui.js";
import coreano from "./archivos/menu-coreano.jpg";
import mexicano from "./archivos/menu-mexicano.jpg";
import routePage from "./archivos/ruta-1-centro.jpg";
import { DEMO_EMPLOYEE, DEMO_PASSWORDS, fillDemo } from "./datos.js";
import { createFakeFirebase } from "./firebase-falso.js";
import { DEMO_RULES } from "./reglas-ejemplo.js";

globalThis.semexPdfjs = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/";
const PREFIX = "semex-demo8-"; // otro número al cambiar los datos de ejemplo: lo que se guardó antes ya no coincide
const temporary = new Map();
const storage = {
  get: (key) => { try { return JSON.parse(localStorage.getItem(PREFIX + key)) ?? temporary.get(key) ?? null; } catch { return temporary.get(key) ?? null; } },
  set: (key, value) => { temporary.set(key, value); try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* dura mientras la página está abierta */ } },
  remove: (key) => { temporary.delete(key); try { localStorage.removeItem(PREFIX + key); } catch { /* nada que quitar */ } },
};

// Los datos de ejemplo parten del momento en que se abrió por primera vez; "다음 날로" adelanta el reloj
const start = storage.get("inicio") ?? Date.now();
storage.set("inicio", start);
const days = storage.get("dias") ?? 0;
const now = () => Date.now() + days * 86_400_000;

// Lo que haga quien prueba se guarda en su navegador y se repite al volver a abrir
const journal = storage.get("diario") ?? [];
let isReady = false;
const firebase = createFakeFirebase({ now, journal: (entry) => { if (isReady) { journal.push(entry); storage.set("diario", journal); } } });
const config = { apiKey: "demo", projectId: "demo", authDomain: "demo", databaseId: "demo" };
await fillDemo(firebase, { config, now: start, menus: { coreano, mexicano }, menuSize: { w: 1400, h: 1036 }, routePage, routeSize: { w: 1287, h: 909 } });
// Las reglas se guardan cifradas, igual que en el panel; con la hora de inicio, el teléfono no las vuelve a descargar
const hr = new Map();
const office = createBackend({ config, storage: { get: (key) => hr.get(key) ?? null, set: (key, value) => hr.set(key, value), remove: (key) => hr.delete(key) }, files: { get: async () => undefined, set: async () => {} }, fetch: firebase.fetch, now: () => start });
await office.signInAdmin("nomina", DEMO_PASSWORDS.nomina);
await office.saveRules(DEMO_RULES);
journal.forEach(firebase.replay);
isReady = true;

const backend = createBackend({ config, storage, files: { get: async () => undefined, set: async () => {} }, fetch: firebase.fetch, now });
backend.saveFile = async (blob, name) => {
  const downloads = await globalThis.claude?.use?.("downloads").catch(() => null);
  if (!downloads) return toast(language() === "ko" ? "체험판에서는 파일을 내려받을 수 없습니다." : "En la demostración no se pueden descargar archivos.");
  return downloads.save({ filename: name, data: blob }).catch(() => {});
};
setApi(backend);
// La primera vez se abre ya con la sesión del empleado de ejemplo: lo primero que se ve es el calendario
if (!storage.get("entro")) {
  await backend.openPortal();
  await backend.signIn(DEMO_EMPLOYEE.number, DEMO_EMPLOYEE.password);
  // Lo que ya había pedido, sin que se abra una ventana por cada respuesta
  const sent = await backend.mySent();
  const remember = (name, kind, itemOf) => localStorage.setItem(name, JSON.stringify(Object.fromEntries(sent.filter((each) => each.kind === kind).map((each) => [each.item, itemOf(each)]))));
  try { remember("semex-vistos", "voc", ({ area }) => ({ area, at: now(), seenAt: now(), open: true })); remember("semex-visitas", "visit", () => ({ day: "", at: 0 })); } catch { /* sin memoria se ve sin pendientes */ }
  storage.set("entro", true);
}

const bar = document.getElementById("barra");
bar.querySelector("[data-dia]").textContent = days ? `${days}일 뒤로 이동한 상태` : "";
bar.addEventListener("click", ({ target }) => {
  if (target.dataset.accion === "dia") storage.set("dias", days + 1);
  else if (target.dataset.accion === "borrar") {
    for (const key of ["inicio", "dias", "diario", "entro", "me", "admin", "votes", "rides", "ridesAt", "extra", "asked", ...[OWNER, ...AREA_IDS].map((id) => `counts-${id}`)]) storage.remove(key);
    try { for (const key of ["semex-vistos", "semex-visitas", "semex-avisos", "semex-horario", "semex-mi-camion", "semex-habitacion"]) localStorage.removeItem(key); } catch { /* no había nada guardado */ }
  }
  else return;
  location.reload();
});
bar.querySelector("[data-claves]").textContent = `화면 위 "관리자"의 비밀번호: 1차 관리자 ${DEMO_PASSWORDS[OWNER]} / 식당 ${DEMO_PASSWORDS.comedor} / 버스 ${DEMO_PASSWORDS.transporte} / 인사과 ${DEMO_PASSWORDS.nomina}. 직원 ${DEMO_EMPLOYEE.number} 비밀번호 ${DEMO_EMPLOYEE.password}`;

const root = document.getElementById("app");
root.replaceChildren();
startApp(root);
