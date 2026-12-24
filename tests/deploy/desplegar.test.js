// Prueba deploy/desplegar.sh con versiones de mentira de gcloud, firebase y curl: comprueba qué pediría a Google
// en cada situación, sin tocar ningún proyecto real. Ejecutar: npm run despliegue
import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const repo = path.join(import.meta.dirname, "../..");
const PROJECT = "gen-lang-client-0968735728";
const PACKAGE = "com.aistudio.bluefactoryvoc.kvrnxd";
let dir;
const created = [];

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
// Google tarda un poco en incluir una llave recién registrada en la configuración de la app
const visible = () => { if (world.demora > 0) { world.demora -= 1; save(); return []; } return world.sha ?? []; };
if (line.includes("apps:list ANDROID")) json([{ appId: "1:1:android:a", packageName: "${PACKAGE}", platform: "ANDROID" }]);
else if (line.includes("apps:list WEB")) json(world.web ? [{ appId: "1:1:web:w", platform: "WEB" }] : []);
else if (line.includes("apps:create WEB")) {
  // El CLI real preguntaría el nombre del sitio si todavía no existe
  if (!world.sitio) { console.error("falta el sitio de Hosting"); process.exit(1); }
  world.web = true; save(); json({ appId: "1:1:web:w" });
}
else if (line.includes("apps:sdkconfig WEB")) json({ sdkConfig: { projectId: "${PROJECT}", appId: "1:1:web:w", apiKey: "publica", authDomain: "${PROJECT}.firebaseapp.com" } });
else if (line.includes("apps:sdkconfig ANDROID")) json({ fileContents: JSON.stringify({ client: [{ oauth_client: visible().map((h) => ({ android_info: { certificate_hash: h } })) }] }) });
else if (line.includes("apps:android:sha:list")) json((world.sha ?? []).map((shaHash) => ({ shaHash })));
else if (line.includes("apps:android:sha:create")) { world.sha = [...(world.sha ?? []), args[2].toLowerCase()]; save(); json({}); }
else if (line.includes("hosting:sites:create")) { world.sitio = true; save(); }
else if (line.includes("hosting:sites:list")) json({ sites: world.sitio ? [{ name: "projects/x/sites/${PROJECT}", type: "DEFAULT_SITE" }] : [] });
else if (line.includes("billing projects describe")) console.log(world.blaze ? "True" : "False");
else if (line.includes("projects describe")) console.log("1051290528930");
else if (line.includes("print-access-token")) console.log("token");
else if (name === "curl" && line.includes("defaultSupportedIdpConfigs/google.com")) console.log(JSON.stringify({ enabled: true }));
else if (name === "curl" && line.includes("firebase-config.json")) console.log('{"apiKey":"publica"}');
else if (name === "curl" && !line.includes("PATCH")) console.log(JSON.stringify({ authorizedDomains: ["localhost", "otro.com"] }));
`;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "semex-"));
  created.push(dir);
  fs.mkdirSync(path.join(dir, "bin"));
  for (const name of ["gcloud", "npx", "npm", "curl", "cloudshell", "sleep"]) fs.writeFileSync(path.join(dir, "bin", name), FAKE, { mode: 0o755 });
  fs.mkdirSync(path.join(dir, "repo"));
  for (const item of ["deploy", "functions/package.json", "web/index.html", "firebase.json"]) {
    fs.cpSync(path.join(repo, item), path.join(dir, "repo", item), { recursive: true });
  }
});
after(() => created.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true })));

function run(world, input = "\n") {
  fs.writeFileSync(path.join(dir, "mundo.json"), JSON.stringify(world));
  fs.writeFileSync(path.join(dir, "bitacora"), "");
  const result = spawnSync("bash", ["deploy/desplegar.sh"], {
    cwd: path.join(dir, "repo"),
    input,
    encoding: "utf8",
    env: { ...process.env, PATH: `${dir}/bin:${process.env.PATH}`, HOME: dir, MUNDO: `${dir}/mundo.json`, BITACORA: `${dir}/bitacora` },
  });
  const log = fs.readFileSync(path.join(dir, "bitacora"), "utf8");
  return { ...result, text: result.stdout + result.stderr, log, count: (part) => log.split("\n").filter((line) => line.includes(part)).length };
}

const releaseFile = () => path.join(dir, "semex-release/SEMEX_RELEASE.txt");
function unpackRelease() {
  const out = path.join(dir, "abierto");
  fs.mkdirSync(out, { recursive: true });
  execFileSync("tar", ["-xzf", "-", "-C", out], { input: Buffer.from(fs.readFileSync(releaseFile(), "utf8"), "base64") });
  return out;
}
const sha1Of = (folder) => execFileSync("bash", ["-c",
  `openssl pkcs12 -in ${folder}/semex-release.p12 -passin file:${folder}/clave.txt -nokeys | openssl x509 -noout -fingerprint -sha1 | cut -d= -f2 | tr -d ':\\n' | tr A-F a-f`], { encoding: "utf8" });

test("primera vez con Blaze: publica todo y entrega la llave lista para GitHub", () => {
  const result = run({ blaze: true });
  assert.equal(result.status, 0, result.text);
  for (const part of ["deploy --only firestore", "deploy --only hosting", "deploy --only functions", "hosting:sites:create", "apps:create WEB"]) {
    assert.equal(result.count(part), 1, part);
  }
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, "repo/web/firebase-config.json"), "utf8")), {
    projectId: PROJECT, appId: "1:1:web:w", apiKey: "publica", authDomain: `${PROJECT}.firebaseapp.com`,
  });
  assert.ok(result.text.includes(`https://${PROJECT}.firebaseapp.com`));

  const folder = unpackRelease();
  assert.deepEqual(fs.readdirSync(folder).sort(), ["clave.txt", "google-services.json", "semex-release.p12"]);
  assert.ok(fs.readFileSync(path.join(folder, "google-services.json"), "utf8").includes(sha1Of(folder)), "la configuración ya reconoce la llave nueva");
  assert.equal(result.count("cloudshell download"), 1);
});

test("activa el acceso con correo y autoriza el dominio sin borrar los que ya había", () => {
  const { log } = run({ blaze: false });
  const patch = log.split("\n").find((line) => line.includes("PATCH"));
  assert.match(patch, /updateMask=signIn\.email\.enabled,signIn\.email\.passwordRequired,authorizedDomains/);
  assert.ok(patch.includes('"enabled":true'));
  for (const domain of ["localhost", "otro.com", `${PROJECT}.firebaseapp.com`]) assert.ok(patch.includes(`"${domain}"`), domain);
});

test("sin Blaze publica lo demás y explica cómo encender las notificaciones", () => {
  const result = run({ blaze: false });
  assert.equal(result.status, 0, result.text);
  assert.equal(result.count("deploy --only functions"), 0);
  assert.equal(result.count("deploy --only hosting"), 1);
  assert.match(result.text, /Blaze/);
});

test("al repetirlo no crea otra llave ni otra app web", () => {
  run({ blaze: true });
  const firstKey = fs.readFileSync(releaseFile(), "utf8");
  const world = JSON.parse(fs.readFileSync(path.join(dir, "mundo.json"), "utf8"));
  const second = run(world);
  assert.equal(second.status, 0, second.text);
  assert.equal(second.count("apps:create WEB"), 0);
  assert.equal(second.count("hosting:sites:create"), 0);
  assert.equal(second.count("apps:android:sha:create"), 0);
  assert.equal(sha1Of(unpackRelease()), sha1Of(path.join(dir, "semex-release")));
  assert.ok(firstKey.length > 1000);
});

test("espera a que Firebase reconozca la llave nueva antes de entregarla", () => {
  const result = run({ blaze: false, demora: 2 });
  assert.equal(result.status, 0, result.text);
  assert.equal(result.count("apps:sdkconfig ANDROID"), 3);
  const folder = unpackRelease();
  assert.ok(fs.readFileSync(path.join(folder, "google-services.json"), "utf8").includes(sha1Of(folder)));
});

test("si la llave ya está en GitHub y Cloud Shell la perdió, no crea una distinta", () => {
  const result = run({ blaze: true }, "y\n");
  assert.equal(result.status, 0, result.text);
  assert.equal(result.count("apps:android:sha:create"), 0);
  assert.equal(fs.existsSync(releaseFile()), false);
});

test("si las reglas no se pueden publicar, se detiene ahí y lo dice", () => {
  const result = run({ blaze: true, falla: ["deploy --only firestore"] });
  assert.notEqual(result.status, 0);
  assert.match(result.text, /보안 규칙/);
  assert.equal(result.count("deploy --only hosting"), 0);
});

test("las notificaciones se reintentan: la primera vez Google tarda en dar los permisos", () => {
  const result = run({ blaze: true, falla: ["deploy --only functions"] });
  assert.equal(result.count("deploy --only functions"), 3);
  assert.equal(result.status, 0, "lo demás quedó publicado");
  assert.match(result.text, /푸시 알림/);
});

test("la contraseña de la llave nunca aparece en pantalla", () => {
  const result = run({ blaze: true });
  const password = fs.readFileSync(path.join(dir, "semex-release/clave.txt"), "utf8").trim();
  assert.ok(password.length >= 32);
  assert.ok(!result.text.includes(password) && !result.log.includes(password));
});

test("preparar-firma.sh deja la app lista para firmarse con la llave del secreto", () => {
  run({ blaze: true });
  const work = path.join(dir, "ci");
  fs.mkdirSync(path.join(work, "app"), { recursive: true });
  const env = { ...process.env, SEMEX_RELEASE: `  ${fs.readFileSync(releaseFile(), "utf8")}\n`, RUNNER_TEMP: work, GITHUB_ENV: path.join(work, "env"), GITHUB_STEP_SUMMARY: path.join(work, "resumen") };
  const script = path.join(repo, ".github/scripts/preparar-firma.sh");
  const good = spawnSync("bash", [script], { cwd: work, env, encoding: "utf8" });
  assert.equal(good.status, 0, good.stdout + good.stderr);
  const variables = fs.readFileSync(path.join(work, "env"), "utf8");
  for (const name of ["KEYSTORE_PATH=", "STORE_PASSWORD=", "KEY_PASSWORD="]) assert.ok(variables.includes(name), name);
  assert.ok(fs.existsSync(path.join(work, "app/google-services.json")));

  const bad = spawnSync("bash", [script], { cwd: work, env: { ...env, SEMEX_RELEASE: "texto cualquiera" }, encoding: "utf8" });
  assert.notEqual(bad.status, 0);
  assert.match(bad.stdout, /SEMEX_RELEASE/);
});
