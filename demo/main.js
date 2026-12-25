// Demostración: la misma página y el mismo código de datos, con Firebase de mentira y datos de ejemplo.
import { setApi } from "../web/js/api.js";
import { startApp } from "../web/js/app.js";
import { createBackend } from "../web/js/backend.js";
import { AREAS, OWNER } from "../web/js/logic.js";
import menu from "./archivos/menu.jpg";
import routePage from "./archivos/ruta-1-centro.jpg";
import routePdf from "./archivos/ruta-1-centro.pdf";
import { DEMO_CODE, DEMO_PASSWORDS, fillDemo } from "./datos.js";
import { createFakeFirebase } from "./firebase-falso.js";

globalThis.semexPdfjs = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/";
const PREFIX = "semex-demo-";
const temporary = new Map();
const storage = {
  get: (key) => { try { return JSON.parse(localStorage.getItem(PREFIX + key)) ?? temporary.get(key) ?? null; } catch { return temporary.get(key) ?? null; } },
  set: (key, value) => { temporary.set(key, value); try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* dura mientras la página está abierta */ } },
  remove: (key) => { temporary.delete(key); try { localStorage.removeItem(PREFIX + key); } catch { /* nada que quitar */ } },
};

// Lo que haga quien prueba se guarda en su navegador y se repite al volver a abrir
const journal = storage.get("diario") ?? [];
let isReady = false;
const firebase = createFakeFirebase({ journal: (entry) => { if (isReady) { journal.push(entry); storage.set("diario", journal); } } });
const config = { apiKey: "demo", projectId: "demo", authDomain: "demo", databaseId: "demo" };
fillDemo(firebase, { config, now: Date.now(), menu, menuSize: { w: 1400, h: 1036 }, routePdf, routePage, routeSize: { w: 1287, h: 909 } });
journal.forEach(firebase.replay);
isReady = true;

const backend = createBackend({ config, storage, files: { get: async () => undefined, set: async () => {} }, fetch: firebase.fetch });
backend.demoNote = `Demostración con datos de ejemplo. Contraseñas: Propietario ${DEMO_PASSWORDS[OWNER]}; ${AREAS.comedor.name} ${DEMO_PASSWORDS.comedor}; ${AREAS.transporte.name} ${DEMO_PASSWORDS.transporte}. En las demás áreas es demo- y el nombre corto del área.`;
if (!backend.savedCode()) backend.saveCode(DEMO_CODE); // en la planta llega con el QR
setApi(backend);
const root = document.getElementById("app");
root.replaceChildren();
startApp(root);
