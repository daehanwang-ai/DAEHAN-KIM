// Apoyo de las pruebas contra los emuladores oficiales: teléfonos y paneles simulados que usan el mismo código que la página.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import { createBackend } from "../web/js/backend.js";
import { createLists } from "../web/js/backend-listas.js";
import { randomText } from "../web/js/logic.js";
import { createRest } from "../web/js/rest.js";

const root = new URL("..", import.meta.url);
export const DATABASE = JSON.parse(fs.readFileSync(new URL("firebase.json", root), "utf8")).firestore[0].database;
export const PROJECT = "demo-semex";
export const AUTH = "http://127.0.0.1:9099";
export const FIRESTORE = "http://127.0.0.1:8085";
export const OWNER_PASSWORD = "propietario-2027";
export const config = { apiKey: "prueba", projectId: PROJECT, authDomain: `${PROJECT}.firebaseapp.com`, databaseId: DATABASE, emulators: { auth: AUTH, firestore: FIRESTORE } };

const rest = (getToken) => createRest({ host: FIRESTORE, root: `projects/${PROJECT}/databases/${DATABASE}/documents`, apiKey: "prueba", fetch, getToken });
/** Sin reglas: solo existe en el emulador. Prepara o revisa datos. */
export const server = rest(() => "owner");
/** Alguien sin sesión que escribe directamente a la base de datos, sin pasar por la página. */
export const intruder = rest(() => null);

export function memory() {
  const data = new Map();
  return { get: (key) => (data.has(key) ? structuredClone(data.get(key)) : null), set: (key, value) => data.set(key, structuredClone(value)), remove: (key) => data.delete(key) };
}
/** Un teléfono o computadora nuevos. [env] permite cambiar el reloj o la red. */
export function device(env = {}) {
  const storage = memory();
  const files = memory();
  const backend = createBackend({ config, storage, files: { get: async (id) => files.get(id), set: async () => {} }, fetch, ...env });
  return Object.assign(backend, createLists(backend), { storage, direct: rest(() => storage.get("admin")?.idToken) });
}

/** Lo mismo que hace deploy/desplegar.sh al terminar: contraseña del propietario y datos iniciales. */
export function deploy(command, password = "") {
  return execFileSync("node", ["deploy/propietario.mjs", command], {
    cwd: root, input: password, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env, TOKEN: "owner", PROJECT, DATABASE, AUTH_URL: `${AUTH}/identitytoolkit.googleapis.com`, FIRESTORE_URL: FIRESTORE },
  });
}
/** La prueba real que hace el instalador al terminar (deploy/comprobar.mjs), contra los emuladores. */
export function check(password) {
  const { status, stdout, stderr } = spawnSync("node", ["deploy/comprobar.mjs"], { cwd: root, encoding: "utf8", env: { ...process.env, TOKEN: "owner", PROJECT, DATABASE, SITE: "", OWNER_PASSWORD: password, CONFIG: JSON.stringify(config), FIRESTORE_URL: FIRESTORE } });
  return { status, text: stdout + stderr };
}
export async function eraseAll() {
  await fetch(`${FIRESTORE}/emulator/v1/projects/${PROJECT}/databases/${DATABASE}/documents`, { method: "DELETE" });
  await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: "DELETE" });
}
/** Base recién desplegada con la contraseña de cada área indicada. */
export async function start(areas = []) {
  await eraseAll();
  deploy("crear", OWNER_PASSWORD);
  const owner = device();
  await owner.signInAdmin("owner", OWNER_PASSWORD);
  const passwords = {};
  for (const area of areas) {
    passwords[area] = `${area}-${randomText(crypto.getRandomValues(new Uint8Array(6)))}`;
    await owner.setPassword(area, passwords[area]);
  }
  const vendor = async (area, env) => {
    const panel = device(env);
    await panel.signInAdmin(area, passwords[area]);
    return panel;
  };
  let next = 1000;
  const employee = async (number = String(next++), password = "clave-4829", profile = {}) => {
    await owner.savePeople([{ number, password, name: `Persona ${number}`, phone: "4421234567", dept: "manufactura", ...profile }]);
    const phone = device();
    await phone.openPortal();
    await phone.signIn(number, password);
    return phone;
  };
  return { owner, passwords, vendor, employee };
}
