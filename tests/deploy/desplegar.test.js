// Prueba deploy/desplegar.sh con versiones de mentira de gcloud, firebase y curl: comprueba qué pediría a Google en cada
// situación, sin tocar ningún proyecto real. Lo que escribe en la base de datos se prueba en tests/reglas. Ejecutar: npm run logica
import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const repo = path.join(import.meta.dirname, "../..");
const PROJECT = "gen-lang-client-0968735728";
const { firestore: [{ database: DATABASE }] } = JSON.parse(fs.readFileSync(path.join(repo, "firebase.json"), "utf8"));
const PASSWORD = "clave-segura-1";
const created = [];
let dir;

const FAKE = `#!/usr/bin/env node
const fs = require("node:fs"), path = require("node:path");
const world = JSON.parse(fs.readFileSync(process.env.MUNDO)), name = path.basename(process.argv[1]);
let args = process.argv.slice(2);
if (name === "npx") args = args.filter((a) => a !== "--yes" && !a.startsWith("firebase-tools@"));
const line = [name === "npx" ? "firebase" : name, ...args].join(" ");
fs.appendFileSync(process.env.BITACORA, line + "\\n");
if ((world.falla ?? []).some((f) => line.includes(f))) { console.error("error simulado"); process.exit(1); }
const json = (result) => console.log(JSON.stringify({ status: "success", result }));
const save = () => fs.writeFileSync(process.env.MUNDO, JSON.stringify(world));
if (line.includes("apps:list WEB")) json(world.web ? [{ appId: "1:1:web:w", platform: "WEB" }] : []);
else if (line.includes("apps:create WEB")) {
  // El CLI real preguntaría el nombre del sitio si todavía no existe
  if (!world.sitio) { console.error("falta el sitio de Hosting"); process.exit(1); }
  world.web = true; save(); json({ appId: "1:1:web:w" });
}
else if (line.includes("apps:sdkconfig WEB")) json({ sdkConfig: { projectId: "${PROJECT}", appId: "1:1:web:w", apiKey: "publica", authDomain: "${PROJECT}.firebaseapp.com" } });
else if (line.includes("hosting:sites:create")) { world.sitio = true; save(); }
else if (line.includes("hosting:sites:list")) json({ sites: world.sitio ? [{ name: "projects/x/sites/${PROJECT}", type: "DEFAULT_SITE" }] : [] });
else if (line.includes("print-access-token")) console.log("token");
`;
const OWNER = `import fs from "node:fs";
const world = JSON.parse(fs.readFileSync(process.env.MUNDO));
fs.appendFileSync(process.env.BITACORA, "propietario " + process.argv[2] + " " + process.env.TOKEN + " " + process.env.DATABASE + "\\n");
if (process.argv[2] === "estado") console.log(JSON.stringify({ owner: Boolean(world.owner) }));
else if (process.argv[2] === "cerrar") { /* deja el registro en "solo el administrador"; no lee nada */ }
else if (fs.readFileSync(0, "utf8").length < 8) { console.error("8자 이상이어야"); process.exit(2); }
else { world.owner = true; fs.writeFileSync(process.env.MUNDO, JSON.stringify(world)); }
`;
const CHECK = `import fs from "node:fs";
const world = JSON.parse(fs.readFileSync(process.env.MUNDO));
fs.appendFileSync(process.env.BITACORA, "comprobar " + process.env.SITE + " " + (process.env.OWNER_PASSWORD || "sin contraseña") + "\\n");
process.exit(world.problema ? 1 : 0);
`;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "semex-"));
  created.push(dir);
  fs.mkdirSync(path.join(dir, "bin"));
  for (const name of ["gcloud", "npx", "curl"]) fs.writeFileSync(path.join(dir, "bin", name), FAKE, { mode: 0o755 });
  for (const item of ["deploy/desplegar.sh", "web/index.html", "firebase.json"]) fs.cpSync(path.join(repo, item), path.join(dir, "repo", item), { recursive: true });
  fs.writeFileSync(path.join(dir, "repo/deploy/propietario.mjs"), OWNER);
  fs.writeFileSync(path.join(dir, "repo/deploy/comprobar.mjs"), CHECK);
});
after(() => created.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true })));

function run(world, input) {
  fs.writeFileSync(path.join(dir, "mundo.json"), JSON.stringify(world));
  fs.writeFileSync(path.join(dir, "bitacora"), "");
  const result = spawnSync("bash", ["deploy/desplegar.sh"], {
    cwd: path.join(dir, "repo"), input, encoding: "utf8",
    env: { ...process.env, PATH: `${dir}/bin:${process.env.PATH}`, HOME: dir, MUNDO: `${dir}/mundo.json`, BITACORA: `${dir}/bitacora` },
  });
  const log = fs.readFileSync(path.join(dir, "bitacora"), "utf8");
  return { ...result, text: result.stdout + result.stderr, log, count: (part) => log.split("\n").filter((line) => line.includes(part)).length };
}

test("primera vez: reglas, contraseña, sitio, página, propietario y prueba real, en ese orden", () => {
  const { status, text, log } = run({}, `${PASSWORD}\n`);
  assert.equal(status, 0, text);
  const order = ["deploy --only firestore", "curl -fsS -X PATCH", "hosting:sites:create", "apps:create WEB", "deploy --only hosting", "propietario crear token", `comprobar https://${PROJECT}.web.app ${PASSWORD}`].map((part) => log.indexOf(part));
  assert.ok(order.every((place, i) => place >= 0 && (i === 0 || place > order[i - 1])), log);
  assert.match(text, /배포가 끝났습니다/);
  assert.ok(text.includes(`https://${PROJECT}.web.app`));
  assert.ok(!text.includes(PASSWORD), "la contraseña no se muestra");
  assert.ok(log.includes('{"signIn":{"email":{"enabled":true,"passwordRequired":true}}}'));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, "repo/web/firebase-config.json"), "utf8")), { apiKey: "publica", projectId: PROJECT, authDomain: `${PROJECT}.firebaseapp.com`, databaseId: DATABASE });
});

test("solo usa servicios del plan gratuito", () => {
  const { log } = run({}, `${PASSWORD}\n`);
  assert.doesNotMatch(log, /cloudfunctions|cloudbuild|billing|storage|fcm/);
});

test("repetir: no crea nada dos veces y conserva la contraseña con Enter", () => {
  const { status, count, log } = run({ web: true, sitio: true, owner: true }, "\n");
  assert.equal(status, 0);
  assert.equal(count("sites:create") + count("apps:create") + count("propietario crear"), 0);
  assert.ok(log.includes("sin contraseña"));
});

test("repetir y responder y: cambia la contraseña olvidada", () => {
  const { status, count } = run({ web: true, sitio: true, owner: true }, `y\n${PASSWORD}\n`);
  assert.equal(status, 0);
  assert.equal(count("propietario crear"), 1);
});

test("contraseña corta: explica y vuelve a preguntar; la buena se escribe una sola vez", () => {
  const { status, text, count } = run({}, `corta\n${PASSWORD}\n`);
  assert.equal(status, 0, text);
  assert.match(text, /8자 이상이어야/);
  assert.equal(count("propietario crear"), 2);
});

test("si las reglas fallan, no publica nada", () => {
  const { status, text, count } = run({ falla: ["deploy --only firestore"] }, `${PASSWORD}\n`);
  assert.equal(status, 1);
  assert.match(text, /보안 규칙을 배포하지 못했습니다/);
  assert.equal(count("deploy --only hosting") + count("propietario"), 0);
});

test("cada falla se explica: cuenta, Authentication, página y prueba final", () => {
  for (const [world, message] of [[{ falla: ["services enable"] }, /소유자 계정인지 확인/], [{ falla: ["-X PATCH"] }, /Authentication을 한 번 열어/], [{ falla: ["deploy --only hosting"] }, /웹 페이지를 게시하지 못했습니다/], [{ problema: true }, /✖ 줄을 그대로 복사해/]]) {
    const { status, text } = run(world, `${PASSWORD}\n`);
    assert.equal(status, 1);
    assert.match(text, message);
    assert.doesNotMatch(text, /배포가 끝났습니다/);
  }
});

test("sin contraseña por la entrada, se detiene en lugar de repetir sin fin", () => {
  const { status, text } = run({}, "");
  assert.equal(status, 1);
  assert.match(text, /비밀번호를 입력받지 못했습니다/);
});
