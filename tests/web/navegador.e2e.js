// Recorrido completo de la versión web en un navegador real, contra los emuladores oficiales de Firebase
// (sesión, Firestore con las reglas de este repositorio y Hosting). Ejecutar: npm run web:navegador
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import { chromium } from "playwright-core";

const HOSTING = "http://127.0.0.1:5000";
const SITE = "http://127.0.0.1:5001";
const { firestore: [{ database }] } = JSON.parse(fs.readFileSync(new URL("../../firebase.json", import.meta.url), "utf8"));
const PASSWORD = "clave-de-prueba-1";
const WAIT = 15_000;

let browser;
const browserErrors = [];

// Entrega lo mismo que Hosting; solo añade los emuladores (http en esta máquina) a la política de seguridad de la página
const site = http.createServer(async (request, response) => {
  const original = await fetch(HOSTING + request.url);
  const type = original.headers.get("content-type") ?? "";
  let body = Buffer.from(await original.arrayBuffer());
  if (type.includes("text/html")) body = body.toString().replace(/(connect-src|frame-src) 'self'/g, "$1 'self' http://127.0.0.1:*");
  response.writeHead(original.status, { "Content-Type": type });
  response.end(body);
});

// Permiso de administrador del emulador: prepara lo que en producción ya existe
async function setUp(url, method, body) {
  const response = await fetch(url, { method, headers: { Authorization: "Bearer owner", "Content-Type": "application/json" }, body: JSON.stringify(body) });
  assert.ok(response.ok, `${url}: ${response.status} ${await response.text()}`);
}
const createVerifiedAccount = (email, displayName) =>
  setUp("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-semex/accounts", "POST", { email, displayName, password: PASSWORD, emailVerified: true });

async function open({ mobile = false } = {}) {
  const context = await browser.newContext({ locale: "es-MX", isMobile: mobile, hasTouch: mobile, viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 860 } });
  context.setDefaultTimeout(WAIT);
  const page = await context.newPage();
  page.on("console", (message) => { if (message.type() === "error") browserErrors.push(message.text()); });
  page.on("pageerror", (error) => browserErrors.push(String(error)));
  await page.goto(`${SITE}/`);
  return page;
}

async function signIn(page, email) {
  await page.getByRole("button", { name: "Entrar con correo y contraseña" }).click();
  await page.getByLabel("Correo", { exact: true }).fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}

const see = (locator) => locator.first().waitFor({ state: "visible" });
const goTo = (page, name) => page.getByRole("navigation").getByRole("link", { name }).click();
const imageHasPixels = async (locator) => {
  await see(locator);
  await locator.first().evaluate((image) => image.decode());
  assert.ok(await locator.first().evaluate((image) => image.naturalWidth) > 100);
};

before(async () => {
  await createVerifiedAccount("administracion@correo.com", "Administración SEMEX");
  await createVerifiedAccount("comedor@proveedor.com", "Rosa Jiménez");
  await setUp(`http://127.0.0.1:8085/v1/projects/demo-semex/databases/${database}/documents/config/access`, "PATCH", {
    fields: { masterEmails: { arrayValue: { values: [{ stringValue: "administracion@correo.com" }] } } },
  });
  site.listen(5001, "127.0.0.1");
  browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome" });
});
after(async () => {
  await browser?.close();
  site.close();
});

test("Hosting entrega la página sin guardarla en caché y sin permitir que otro sitio la incruste", async () => {
  const { headers } = await fetch(`${HOSTING}/`);
  assert.equal(headers.get("cache-control"), "no-cache");
  assert.equal(headers.get("x-frame-options"), "SAMEORIGIN");
});

test("de la administración al empleado y de vuelta", async (t) => {
  const master = await open();
  const manager = await open();
  const employee = await open({ mobile: true });
  const dialog = (page) => page.getByRole("dialog");

  await t.test("el Master entra por primera vez y las áreas se crean solas", async () => {
    await signIn(master, "administracion@correo.com");
    await see(master.getByRole("heading", { name: "Hola, Administración" }));
    await see(master.getByRole("link", { name: /Transporte de personal/ }));
  });

  await t.test("el Master activa el código de acceso y asigna al responsable del comedor", async () => {
    await goTo(master, "Ajustes");
    await master.getByLabel("Código nuevo").fill("semex-2027");
    await master.getByRole("button", { name: "Activar código" }).click();
    await see(master.getByText("SEMEX-2027"));
    await master.getByRole("button", { name: "Agregar" }).click();
    await dialog(master).getByLabel("Correo con el que inicia sesión").fill("Comedor@proveedor.com");
    await dialog(master).getByLabel("Nombre").fill("Rosa Jiménez");
    await dialog(master).getByRole("button", { name: "Comedor" }).click();
    await dialog(master).getByRole("button", { name: "Guardar" }).click();
    await see(master.getByText("comedor@proveedor.com"));
  });

  await t.test("el Master envía un aviso al comedor", async () => {
    await goTo(master, "Dashboard");
    await master.getByRole("button", { name: "Nuevo aviso" }).click();
    await dialog(master).getByRole("button", { name: "Comedor" }).click();
    await dialog(master).getByLabel("Título").fill("Auditoría de higiene el lunes");
    await dialog(master).getByLabel("Mensaje").fill("Tener lista la bitácora de temperaturas.");
    await dialog(master).getByRole("button", { name: "Enviar aviso" }).click();
    await see(master.getByRole("heading", { name: "Auditoría de higiene el lunes" }));
  });

  await t.test("el responsable ve el aviso en su Dashboard", async () => {
    await signIn(manager, "comedor@proveedor.com");
    await see(manager.getByRole("navigation").getByLabel("1 sin ver"));
    await goTo(manager, /Dashboard/);
    await see(manager.getByRole("heading", { name: "Auditoría de higiene el lunes" }));
    await see(manager.getByText("Nuevo", { exact: true }));
  });

  await t.test("el responsable publica el menú en imagen", async () => {
    const menuImage = { name: "menu.png", mimeType: "image/png", buffer: await manager.screenshot() };
    await goTo(manager, "Inicio");
    await manager.getByRole("link", { name: /^Comedor/ }).click();
    await manager.getByRole("button", { name: "Publicar" }).click();
    await dialog(manager).getByLabel("Título").fill("Menú de la semana");
    await dialog(manager).locator("input[type=file]").setInputFiles(menuImage);
    await see(dialog(manager).getByAltText("Vista previa"));
    await dialog(manager).getByRole("button", { name: "Publicar" }).click();
    await imageHasPixels(manager.getByRole("img", { name: "Menú de la semana" }));
  });

  await t.test("una empleada crea su cuenta y necesita el código correcto para entrar", async () => {
    await employee.getByRole("button", { name: "Entrar con correo y contraseña" }).click();
    await employee.getByRole("button", { name: "No tengo cuenta: crear una" }).click();
    await employee.getByLabel("Nombre y apellido").fill("María García");
    await employee.getByLabel("Correo", { exact: true }).fill("maria@correo.com");
    await employee.getByLabel(/^Contraseña/).fill(PASSWORD);
    await employee.getByRole("button", { name: "Crear cuenta" }).click();
    await employee.getByLabel("Código").fill("OTRO-CODIGO");
    await employee.getByRole("button", { name: "Continuar" }).click();
    await see(employee.getByText("Código incorrecto. Revisa el que publicó Servicios Generales."));
    await employee.getByLabel("Código").fill("semex-2027");
    await employee.getByRole("button", { name: "Continuar" }).click();
    await see(employee.getByRole("heading", { name: "Hola, María" }));
  });

  await t.test("la empleada ve el menú publicado", async () => {
    await employee.getByRole("link", { name: /Menú de la semana/ }).last().click();
    await imageHasPixels(employee.getByRole("img", { name: "Menú de la semana" }));
    assert.equal(await employee.getByRole("button", { name: "Publicar" }).count(), 0);
  });

  await t.test("la empleada envía un VOC con foto y ya no puede enviar otro ese día", async () => {
    await employee.getByRole("link", { name: "Enviar VOC de esta área" }).click();
    await employee.getByRole("radio", { name: "Sabor/Cocción" }).click();
    await employee.getByLabel("Título breve").fill("La sopa llegó fría");
    await employee.getByLabel("Detalle").fill("En la línea 2 la sopa estaba fría.");
    await employee.locator("input[type=file]").setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: await employee.screenshot() });
    await see(employee.getByAltText("Foto adjunta"));
    await employee.getByRole("button", { name: "Enviar VOC" }).click();
    await see(employee.getByRole("heading", { name: "¡VOC enviado!" }));
    await employee.goto(`${SITE}/#/nuevo/dormitory`);
    await see(employee.getByRole("heading", { name: "Ya enviaste tu VOC de hoy" }));
  });

  await t.test("el responsable lo recibe, ve la foto, responde y lo resuelve", async () => {
    await goTo(manager, /Bandeja/);
    await manager.getByRole("link", { name: /La sopa llegó fría/ }).click();
    await see(manager.getByText("En la línea 2 la sopa estaba fría."));
    await imageHasPixels(manager.getByAltText("Foto del VOC"));
    await manager.getByLabel("Escribe la respuesta").fill("Ya se cambió la mesa caliente.");
    await manager.getByRole("button", { name: "Responder y resolver" }).click();
    await see(manager.getByText("Resuelto. Solo un Master puede reabrirlo."));
  });

  await t.test("la empleada recibe la respuesta", async () => {
    await see(employee.getByRole("navigation").getByLabel("1 sin ver"));
    await goTo(employee, /Respuestas/);
    await employee.getByRole("link", { name: /La sopa llegó fría/ }).click();
    await see(employee.getByText("Ya se cambió la mesa caliente."));
    await see(employee.getByText("Resuelto", { exact: true }));
  });

  await t.test("un proveedor sin cuenta de Google verifica su correo y recibe su área", async () => {
    await goTo(master, "Ajustes");
    await master.getByRole("button", { name: "Agregar" }).click();
    await dialog(master).getByLabel("Correo con el que inicia sesión").fill("rutas@proveedor.com");
    await dialog(master).getByLabel("Nombre").fill("Pedro Ramos");
    await dialog(master).getByRole("button", { name: "Transporte de personal" }).click();
    await dialog(master).getByRole("button", { name: "Guardar" }).click();
    await see(master.getByText("rutas@proveedor.com"));

    const provider = await open();
    await provider.getByRole("button", { name: "Entrar con correo y contraseña" }).click();
    await provider.getByRole("button", { name: "No tengo cuenta: crear una" }).click();
    await provider.getByLabel("Nombre y apellido").fill("Pedro Ramos");
    await provider.getByLabel("Correo", { exact: true }).fill("rutas@proveedor.com");
    await provider.getByLabel(/^Contraseña/).fill(PASSWORD);
    await provider.getByRole("button", { name: "Crear cuenta" }).click();
    await provider.getByRole("button", { name: "Verificar mi correo" }).click();
    await provider.getByRole("button", { name: "Ya lo verifiqué" }).click();
    await see(provider.getByText(/Aún no aparece verificado/));

    const { oobCodes } = await (await fetch("http://127.0.0.1:9099/emulator/v1/projects/demo-semex/oobCodes")).json();
    await fetch(oobCodes.find((code) => code.email === "rutas@proveedor.com" && code.requestType === "VERIFY_EMAIL").oobLink);
    await provider.getByRole("button", { name: "Ya lo verifiqué" }).click();
    await goTo(provider, /Bandeja/);
    await see(provider.getByRole("heading", { name: "Bandeja" }));
    assert.equal(await provider.getByText("La sopa llegó fría").count(), 0, "no ve los VOC del comedor");
  });

  await t.test("una empleada no puede abrir la bandeja ni escribiendo la dirección", async () => {
    await employee.goto(`${SITE}/#/bandeja`);
    await see(employee.getByRole("heading", { name: "Hola, María" }));
  });
});

test("entrar con Google abre la ventana de Google y vuelve con la sesión iniciada", async () => {
  const page = await open();
  const [popup] = await Promise.all([page.waitForEvent("popup"), page.getByRole("button", { name: "Entrar con Google" }).click()]);
  await popup.waitForLoadState("load"); // antes de eso, la página de Google simulada ignora los clics
  await popup.getByText("Add new account").click();
  await popup.locator("#autogen-button").click();
  await popup.locator("#sign-in").click();
  await see(page.getByRole("heading", { name: "Código de acceso" }));
});

test("el navegador no reporta errores ni bloqueos de seguridad", () => {
  // El único rechazo esperado es el del código de acceso incorrecto, escrito a propósito en el recorrido
  const [wrongCode, ...others] = browserErrors.filter((text) => !/403 \(Forbidden\)/.test(text));
  assert.match(wrongCode, /false for 'create'/);
  assert.deepEqual(others, []);
});
