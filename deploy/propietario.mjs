// Contraseña del propietario (1차 관리자) y datos iniciales de la web. Lo ejecuta deploy/desplegar.sh en Cloud Shell.
//   node deploy/propietario.mjs estado   → {"owner":true}
//   node deploy/propietario.mjs crear    → lee la contraseña por la entrada estándar
//   node deploy/propietario.mjs preparar → completa los datos que pide esta versión
// Variables: TOKEN (gcloud), PROJECT, DATABASE. AUTH_URL y FIRESTORE_URL solo para pruebas con los emuladores.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { newId, OWNER, passwordProblem, stopsOf } from "../web/js/logic.js";
import { createRest, SERVER_TIME } from "../web/js/rest.js";

const { TOKEN, PROJECT, DATABASE, AUTH_URL = "https://identitytoolkit.googleapis.com", FIRESTORE_URL = "https://firestore.googleapis.com" } = process.env;
const headers = { "X-Goog-User-Project": PROJECT };
const db = createRest({ host: FIRESTORE_URL, root: `projects/${PROJECT}/databases/${DATABASE}/documents`, fetch, getToken: () => TOKEN, headers });

const owner = (await db.get(`access/${OWNER}`)).data;

if (process.argv[2] === "crear") {
  const password = readFileSync(0, "utf8").replace(/\r?\n$/, "");
  if (passwordProblem(password)) {
    console.error("비밀번호는 공백 없이 8자 이상이어야 하며, 쉽게 추측할 수 있는 값은 사용할 수 없습니다.");
    process.exit(2);
  }
  const account = `${OWNER}.${newId(Date.now(), randomBytes(16))}@${PROJECT}.firebaseapp.com`;
  const reply = await fetch(`${AUTH_URL}/v1/projects/${PROJECT}/accounts`, {
    method: "POST", headers: { ...headers, Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify({ email: account, password }),
  });
  const created = await reply.json();
  if (!reply.ok) throw new Error(`Identity Toolkit: ${created.error?.message ?? reply.status}`);
  const portal = (await db.get("public/portal")).data;
  await db.commit([
    db.set(`access/${OWNER}`, { account, uid: created.localId, changedAt: SERVER_TIME }),
    ...(portal ? [] : [db.create("public/portal", { settings: { areas: {} } })]),
  ]);
} else if (process.argv[2] === "preparar") {
  // Solo completa lo que falta: lo que alguien ya eligió no cambia al volver a instalar
  const { data: portal, updateTime } = await db.get("public/portal");
  const { settings = { areas: {} }, transporte, nomina } = portal ?? {};
  const isUnset = settings.join === undefined; // cómo se registran los empleados: si nadie eligió, solo el administrador
  const isOld = Boolean(transporte?.posts && !transporte.stops); // rutas publicadas antes de que cada persona eligiera su parada una sola vez
  const { rulesAt, ...hr } = nomina ?? {}; // marca del asistente del reglamento, que se retiró: con ella, las reglas no dejarían publicar a RH
  const missing = { ...(isUnset && { settings: { ...settings, join: "closed" } }), ...(isOld && { transporte: { ...transporte, stops: stopsOf(transporte.posts) } }), ...(rulesAt !== undefined && { nomina: hr }) };
  if (Object.keys(missing).length) await db.commit([portal ? db.merge("public/portal", missing, updateTime) : db.create("public/portal", missing)]);
  console.log(isUnset ? "  회원가입을 1차 관리자 전용으로 설정했습니다." : `  회원가입 설정은 '${settings.join}' 그대로 둡니다.`);
  if (isOld) console.log(`  이미 게시된 통근버스 정류장 ${Object.keys(missing.transporte.stops).length}곳을 새 신청 방식에 맞게 준비했습니다.`);
} else {
  console.log(JSON.stringify({ owner: Boolean(owner) }));
}
