// Arranque: elige la configuración, prepara la memoria del teléfono y abre la página.
import { setApi } from "./api.js";
import { startApp } from "./app.js";
import { createBackend } from "./backend.js";

const PREFIX = "semex-";
const temporary = new Map(); // si el navegador bloquea su memoria, la sesión dura lo que la pestaña
const storage = {
  get(key) {
    try { return JSON.parse(localStorage.getItem(PREFIX + key)) ?? temporary.get(key) ?? null; } catch { return temporary.get(key) ?? null; }
  },
  set(key, value) {
    temporary.set(key, value);
    try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* queda en temporary */ }
  },
  remove(key) {
    temporary.delete(key);
    try { localStorage.removeItem(PREFIX + key); } catch { /* ya no está en temporary */ }
  },
};
// Menús y rutas se descargan una vez por teléfono
const FILES = "semex-archivos";
const files = {
  async get(id) {
    try { return await (await (await caches.open(FILES)).match(`/archivo/${id}`))?.blob(); } catch { return undefined; }
  },
  async set(id, blob) {
    try { await (await caches.open(FILES)).put(`/archivo/${id}`, new Response(blob)); } catch { /* sin caché se vuelve a descargar */ }
  },
};

async function readConfig() {
  // En esta máquina siempre se usan los emuladores (tests/web/servidor.js): las pruebas nunca tocan los datos reales
  if (["localhost", "127.0.0.1"].includes(location.hostname)) {
    return { apiKey: "prueba", projectId: "demo-semex", authDomain: "demo-semex.firebaseapp.com", databaseId: "ai-studio-android-bluefact-7518fa92-3779-43b5-a740-109c0b9300d2", emulators: { auth: `${location.origin}/emulador/auth`, firestore: `${location.origin}/emulador/firestore` } };
  }
  const response = await fetch("firebase-config.json"); // la crea deploy/desplegar.sh
  if (!response.ok) throw new Error("Falta firebase-config.json");
  return response.json();
}

// Firebase publica la página en dos direcciones y la memoria del teléfono es distinta en cada una: se usa siempre la misma
if (location.hostname.endsWith(".firebaseapp.com")) location.replace(location.href.replace(".firebaseapp.com", ".web.app"));

const root = document.getElementById("app");
try {
  setApi(createBackend({ config: await readConfig(), storage, files, fetch: (...request) => fetch(...request) }));
  root.replaceChildren();
  await startApp(root);
} catch (error) {
  console.error(error);
  document.getElementById("arranque")?.replaceChildren("No se pudo abrir la página. Revisa tu conexión y vuelve a cargarla.");
}
