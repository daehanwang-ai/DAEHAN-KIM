// Recorrido completo en un navegador real contra los emuladores oficiales: propietario, proveedores y empleados a la vez.
// NAVEGADOR=chromium|firefox|webkit (Chrome, Firefox o Safari) y VUELTAS=n. Ejecutar: npm run navegador
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import zlib from "node:zlib";
import * as playwright from "playwright";
import { deploy, device, eraseAll, OWNER_PASSWORD, server as database } from "../apoyo.js";
import { AREA_IDS, AREAS, dayOf, dayTitle } from "../../web/js/logic.js";
import { readXlsx, rowsOf } from "./leer-xlsx.js";
import { serve, SITE } from "./servidor.js";

const ENGINE = process.env.NAVEGADOR ?? "chromium";
const ROUNDS = Number(process.env.VUELTAS ?? 1);
const axe = fs.readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const sample = (name) => new URL(`../../demo/archivos/${name}`, import.meta.url).pathname;
let browser;
let site;
let errors = [];
const asked = new WeakMap(); // por página: lo que pidió a la base de datos y todavía no llega, con su hora

before(async () => {
  site = await serve();
  browser = await playwright[ENGINE].launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ["--no-sandbox"] } : {});
});
after(async () => { await browser?.close(); site?.closeAllConnections(); site?.close(); });

/** Anota los errores de la página y lo que tiene pedido al servidor. */
function watch(page) {
  // Las respuestas 4xx esperadas (contraseña incorrecta, segundo intento) también salen en la consola; no son fallas de la página
  page.on("console", (message) => { if (message.type() === "error" && !/Failed to load resource|status of 4\d\d|network connection was lost|Could not connect|access control checks/i.test(message.text())) errors.push(message.text()); });
  page.on("pageerror", (error) => errors.push(String(error)));
  asked.set(page, new Map());
  page.on("request", (request) => { if (request.url().includes("firestore")) asked.get(page).set(request, Date.now()); });
  for (const end of ["requestfinished", "requestfailed"]) page.on(end, (request) => asked.get(page).delete(request));
}
/** Un teléfono o computadora nuevos: sin memoria de los anteriores, como una ventana privada. */
async function open(address = "/", { mobile = true } = {}) {
  const phone = mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, ...(ENGINE !== "firefox" && { isMobile: true }) } : { viewport: { width: 1280, height: 860 } };
  const context = await browser.newContext({ locale: "es-MX", timezoneId: "America/Mexico_City", ignoreHTTPSErrors: true, reducedMotion: "reduce", acceptDownloads: true, ...phone });
  context.setDefaultTimeout(20_000);
  context.on("page", watch); // también la que se abre después en el mismo teléfono
  const page = await context.newPage();
  await page.goto(address.startsWith("http") ? address : SITE + address);
  return page;
}
const see = (locator) => locator.first().waitFor({ state: "visible" });
const button = (scope, name) => scope.getByRole("button", { name, exact: typeof name === "string" });
const dialog = (page) => page.getByRole("dialog").last();
const press = async (scope, name) => button(scope, name).first().click();
/** Cambia de pantalla y espera a que la página la dibuje: si no, el toque siguiente puede caer en un botón igual de la pantalla anterior. */
const go = (page, hash) => page.evaluate((next) => new Promise((done) => {
  if (location.hash === next) { done(); return; }
  addEventListener("hashchange", () => setTimeout(done), { once: true });
  location.hash = next;
}), hash);
const reload = async (page) => { await page.reload(); await see(page.locator("#app > *")); };
/** Espera a que llegue todo lo que pidió la página: lo que pase después sí es nuevo para esa pantalla y lo avisa, en vez de contarlo con lo que ya había. */
const settle = async (page) => {
  for (let calm = 0; calm < 3;) {
    await page.waitForTimeout(100);
    calm = [...asked.get(page).values()].some((at) => Date.now() - at < 21_000) ? 0 : calm + 1; // a los 20 segundos la página ya no espera esa respuesta: la pide otra vez
  }
};
const hasPixels = async (locator) => {
  await see(locator);
  await locator.first().evaluate((image) => image.decode());
  assert.ok(await locator.first().evaluate((image) => image.naturalWidth) > 100);
};
async function enterPanel(page, area, password) {
  await go(page, `#/admin/${area}`);
  await dialog(page).getByLabel("Contraseña", { exact: true }).fill(password);
  await press(dialog(page), "Entrar");
}
async function login(page, number, password) {
  const form = page.locator("form", { has: page.getByLabel("Mostrar contraseña") });
  await form.getByLabel("Número de empleado").fill(number);
  await form.getByLabel("Contraseña", { exact: true }).fill(password);
  await press(form, "Entrar");
}
async function signUp(page, person) {
  const form = page.locator("form");
  await form.getByLabel("Nombre completo").fill(person.name);
  await form.getByLabel("Número de empleado").fill(person.number);
  await form.getByLabel("Celular").fill(person.phone);
  await form.getByLabel("Departamento").selectOption({ label: person.dept });
  await form.getByLabel("Contraseña", { exact: true }).fill(person.password);
  await press(form, "Registrarme");
}
const isHome = (page) => see(page.getByRole("heading", { name: "Esta semana" }));
const service = (page, name) => page.locator(".signs a", { hasText: name });
/** Como si la persona cerrara y volviera a abrir la pantalla del teléfono: la página busca lo nuevo en ese momento. */
const lookAgain = (page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
/** Regresa a la página después de [minutes], sin recargarla. */
const comeBack = (page, minutes) => page.evaluate((later) => {
  const opened = Date.now();
  Date.now = () => opened + later * 60e3;
  document.dispatchEvent(new Event("visibilitychange"));
}, minutes);
/** La ventana pequeña que aparece sola. */
const popOf = (page, text) => page.locator(".pop", { hasText: text });
const closePop = async (page) => { await press(page.locator(".pop"), "Cerrar"); };
/** Fecha y hora de Querétaro, [days] después de hoy. */
const dayAfter = (days) => dayOf(Date.now() + days * 86_400_000);
/** El archivo de Excel que baja la página al hacer [act], ya abierto: { name, sheets, rows }. rows(hoja) da sus renglones como { título: valor }. */
async function openExcel(page, act) {
  const [download] = await Promise.all([page.waitForEvent("download"), act()]);
  const sheets = readXlsx(fs.readFileSync(await download.path()));
  return { name: download.suggestedFilename(), sheets: Object.keys(sheets), rows: (sheet) => rowsOf(sheets[sheet]) };
}
/** Abre la ventana, elige el periodo y baja el archivo. [period]: el nombre de un atajo, [desde, hasta] o nada, para dejar el que propone. */
async function excel(page, period) {
  await press(page, "Descargar para Excel");
  const form = dialog(page);
  if (typeof period === "string") await press(form, period);
  for (const [i, day] of (Array.isArray(period) ? period : []).entries()) await form.getByLabel(["Fecha inicial", "Fecha final"][i]).fill(day);
  const file = await openExcel(page, () => press(form, "Descargar"));
  await form.waitFor({ state: "detached" });
  return file;
}
/** Página nueva: su nombre está en la pestaña y el cursor en su título, donde empieza a leer el lector de pantalla. */
const arrives = (page, title) => page.waitForFunction((expected) => document.title === expected && document.activeElement.tagName === "H1", title);
/** El nombre de la pestaña se pone un instante después de dibujar la página. */
const isTitled = (page, title) => page.waitForFunction((expected) => document.title === expected, title);
const hasFocus = (locator) => locator.evaluate((element) => element === document.activeElement);
/** Toca [opener] y enfoca el primer [selector] en cuanto aparece: ¿sigue ahí un momento después? */
const keepsFocus = (page, opener, selector) => opener.first().evaluate(async (element, selector) => {
  const drawn = new Promise((done) => {
    const watcher = new MutationObserver(() => { const field = document.querySelector(selector); if (field) { watcher.disconnect(); field.focus(); done(field); } });
    watcher.observe(document.body, { childList: true, subtree: true });
  });
  element.click();
  const field = await drawn;
  await new Promise((done) => setTimeout(done, 300));
  return document.activeElement === field;
}, selector);
const stopValues = (scope) => scope.locator(".line.editable input").evaluateAll((inputs) => inputs.map(({ value }) => value));
/** Lo que recibe un campo al pegar celdas copiadas de Excel. */
const pasteCells = (locator, text) => locator.evaluate((input, value) => {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  event.clipboardData = { getData: () => value };
  input.dispatchEvent(event);
}, text);
/** Toca las estrellas cuando la página terminó de cargar, como una persona: en un teléfono nuevo, al llegar su parada se abre su ruta y lo de abajo se recorre. */
async function rate(page, stars, aspect) {
  await settle(page);
  await page.locator(`.rate-box .stars button:nth-child(${stars})`).click();
  if (aspect) await press(dialog(page), aspect);
}
async function checkLayout(page, name) {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(wide <= 0, `${name}: se sale ${wide}px de la pantalla`);
  const logo = await page.evaluate(() => document.querySelector(".brand img")?.clientWidth ?? 58);
  assert.ok(logo >= 50, `${name}: el logotipo quedó de ${logo}px`);
}
/** Las barras de una gráfica no se tocan ni sus textos se enciman, tampoco con 31 días en un teléfono angosto. */
async function checkColumns(page, name) {
  const size = page.viewportSize();
  for (const width of [320, 360, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const gaps = await page.locator(".columns").evaluate((chart) => {
      const boxOf = (node) => { const range = document.createRange(); range.selectNodeContents(node); return range.getBoundingClientRect(); };
      const between = (boxes) => boxes.slice(1).map((box, i) => Number((box.left - boxes[i].right).toFixed(1)));
      const texts = (selector) => [...chart.querySelectorAll(selector)].filter((node) => node.textContent && getComputedStyle(node).visibility === "visible" && node.getClientRects().length).map(boxOf);
      return { bars: between([...chart.querySelectorAll(".bar")].map((bar) => bar.getBoundingClientRect())), names: between(texts("small")), values: between(texts(".bar b")) };
    });
    assert.ok(gaps.bars.length >= 6 && gaps.bars.every((gap) => gap >= 1), `${name} a ${width}px, espacio entre barras: ${gaps.bars}`);
    assert.ok(gaps.names.every((gap) => gap >= 1), `${name} a ${width}px, espacio entre nombres: ${gaps.names}`);
    assert.ok(gaps.values.every((gap) => gap >= 1), `${name} a ${width}px, espacio entre valores: ${gaps.values}`);
  }
  await page.setViewportSize(size);
}
/** Al recorrer el formulario con Tab, la barra fija de Guardar no tapa el campo en el que se escribe. */
async function checkSaveBar(page, form) {
  await page.setViewportSize({ width: 390, height: 640 });
  await form.getByLabel("Nombre de la ruta").focus();
  const covered = [];
  let visited = 0;
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    const field = await form.evaluate((element) => {
      const current = document.activeElement;
      const bar = element.querySelector(".save-bar");
      if (!element.contains(current) || bar.contains(current)) return null;
      return { name: current.getAttribute("aria-label") || current.labels?.[0]?.textContent || current.innerHTML.slice(0, 80), hidden: Math.round(current.getBoundingClientRect().bottom - bar.getBoundingClientRect().top) };
    });
    if (!field) break;
    visited++;
    if (field.hidden > 0) covered.push(`${field.name}: ${field.hidden}px`);
  }
  assert.ok(visited > 8, `solo recorrió ${visited} campos`);
  assert.deepEqual(covered, [], "campos tapados por la barra");
}
async function checkAccessibility(page, name) {
  await page.evaluate(axe);
  const { violations } = await page.evaluate(() => globalThis.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }));
  assert.deepEqual(violations.map(({ id, nodes }) => `${name}: ${id} ${nodes[0].target}`), []);
}

/** Imagen de la pantalla dentro del registro, para revisar a ojo navegadores que no están en esta máquina. */
async function capture(page, name) {
  await page.setViewportSize({ width: 390, height: 844 });
  const image = (await page.screenshot({ type: "jpeg", quality: 45, scale: "css" })).toString("base64");
  for (let i = 0; i < image.length; i += 4000) console.log(`CAPTURA ${ENGINE} ${name} ${image.slice(i, i + 4000)}`);
}

/** Si un paso falla, deja en el registro lo que se veía en cada pantalla. */
async function describePages() {
  for (const page of browser.contexts().flatMap((context) => context.pages())) {
    console.log(`  [${page.url()}] ${(await page.evaluate(() => document.body.innerText).catch(String)).replace(/\s+/g, " ").slice(0, 500)}`);
  }
}

for (let round = 1; round <= ROUNDS; round++) {
  test(`${ENGINE}, vuelta ${round} de ${ROUNDS}`, async (context) => {
    const t = { test: (name, work) => context.test(name, async () => { try { await work(); } catch (error) { await describePages(); throw error; } }) };
    errors = [];
    await eraseAll();
    deploy("crear", OWNER_PASSWORD);
    const owner = await open("/#/admin", { mobile: false });
    let vendor;
    let bus;
    let employee;
    let worker; // se registra sola a mitad del recorrido
    let hr;
    const passwords = { comedor: "comedor-2027" };

    await t.test("el propietario entra con su contraseña; con otra no", async () => {
      await owner.locator(".owner-door").click();
      await dialog(owner).getByLabel("Contraseña", { exact: true }).fill("no-es-esta");
      await press(dialog(owner), "Entrar");
      await see(dialog(owner).getByText("Contraseña incorrecta."));
      await dialog(owner).getByLabel("Contraseña", { exact: true }).fill(OWNER_PASSWORD);
      await press(dialog(owner), "Entrar");
      await see(owner.getByRole("heading", { name: "Primeros pasos" }));
    });

    await t.test("crea una contraseña distinta para cada área y recibe el mensaje para el proveedor", async () => {
      await go(owner, "#/admin/owner/accesos");
      const row = (name) => owner.locator(".settings-list li", { hasText: name });
      await press(row("Comedor"), "Dar acceso");
      await dialog(owner).getByLabel("Contraseña nueva").fill("corta");
      await press(dialog(owner), "Guardar contraseña");
      await see(dialog(owner).getByText("Usa al menos 8 caracteres."));
      await dialog(owner).getByLabel("Contraseña nueva").fill(passwords.comedor);
      await press(dialog(owner), "Guardar contraseña");
      await see(dialog(owner).getByText(`Contraseña: ${passwords.comedor}`));
      await press(dialog(owner), "Listo");
      await see(row("Comedor").getByText(/Activa/));
      await press(row("Transporte"), "Dar acceso");
      passwords.transporte = await dialog(owner).getByLabel("Contraseña nueva").inputValue();
      assert.match(passwords.transporte, /^[2-9A-Z]{4}-[2-9A-Z]{4}$/);
      await press(dialog(owner), "Guardar contraseña");
      await see(dialog(owner).getByText(`Contraseña: ${passwords.transporte}`));
      await press(dialog(owner), "Listo");
    });

    await t.test("cuenta maestra: el propietario ve la contraseña vigente de cada área y entra a todas", async () => {
      const row = (name) => owner.locator(".settings-list li", { hasText: name });
      assert.equal(await owner.getByText(passwords.comedor).count(), 0, "ocultas hasta que se pidan");
      await owner.getByLabel("Mostrar contraseñas").check();
      await see(row("Comedor").getByText(passwords.comedor));
      await see(row("Transporte").getByText(passwords.transporte));
      await press(owner, "Mensaje para Comedor");
      await see(dialog(owner).getByText(`Contraseña: ${passwords.comedor}`));
      await press(dialog(owner), "Cerrar");
      await owner.getByRole("link", { name: "Abrir panel de Transporte" }).click();
      await see(owner.locator(".panel-title h1", { hasText: "Transporte" }));
      assert.deepEqual(await owner.locator(".tabs a").allInnerTexts(), ["Resumen", "VOC", "Publicar", "Pasajeros", "Opiniones"]);
    });

    await t.test("el propietario entra desde el QR sin número de empleado y ve todo; para enviar sí se pide", async () => {
      const boss = await open("/#/");
      await boss.getByRole("link", { name: "Entrar como administrador" }).click();
      await boss.locator(".owner-door").click();
      await dialog(boss).getByLabel("Contraseña", { exact: true }).fill(OWNER_PASSWORD);
      await press(dialog(boss), "Entrar");
      await see(boss.locator(".panel-title h1", { hasText: "Servicios Generales" }));
      await boss.goto(`${SITE}/?otra-visita#/`); // vuelve a escanear el QR otro día
      await see(boss.locator(".panel-title h1", { hasText: "Servicios Generales" }));
      await boss.getByRole("link", { name: "Página de empleados" }).click();
      await see(service(boss, "Comedor"));
      // En la computadora los servicios van junto al calendario, también cuando arriba no hay ningún aviso
      await boss.setViewportSize({ width: 1280, height: 800 });
      const [calendar, services] = await Promise.all([".home .cal", ".home .services"].map((block) => boss.locator(block).boundingBox()));
      assert.equal(services.y, calendar.y);
      assert.ok(services.x > calendar.x + calendar.width);
      assert.equal(await boss.locator(".install").isVisible(), false, "instalar es para el teléfono");
      await boss.setViewportSize({ width: 390, height: 844 });
      await go(boss, "#/a/comedor");
      await boss.locator(".rate-box .stars button:nth-child(5)").click();
      await see(dialog(boss).getByLabel("Número de empleado"));
      await press(dialog(boss), "Cerrar");
      await go(boss, "#/admin");
      await see(boss.locator(".panel-title h1", { hasText: "Servicios Generales" }));
      await boss.context().close();
    });

    await t.test("empleados: sube la lista de Excel, agrega a una persona, ve las contraseñas y cambia el departamento", async () => {
      await go(owner, "#/admin/owner/empleados");
      await see(owner.getByText("Todavía no hay personas"));
      await press(owner, "Subir lista (CSV)");
      await press(dialog(owner), "Guardar lista");
      await see(dialog(owner).getByText("Elige el archivo o pega al menos un renglón con el número de empleado."));
      await dialog(owner).getByLabel("O pega aquí las columnas de Excel").fill("Número\tNombre\tDepartamento\tCelular\tContraseña\n00451\tAna Ruiz\tManufactura\t442 111 0451\tclave-0451\n7001\tLuis Soto\tLogística\t442 111 7001\tclave-7001\n7002\tEva Paz\tAlmacén\t442 111 7002\tclave-7002\n7005\tRaúl Gil\tManufactura\t\t\n7004\tMal\tManufactura\t\t123\n");
      await see(dialog(owner).getByText(/Renglón 6 .*Usa al menos 6 caracteres/));
      await see(dialog(owner).locator(".note", { hasText: "Almacén" }));
      await press(dialog(owner), "Guardar 4 personas");
      await see(owner.getByText("3 cuentas nuevas, 1 por registrarse, 0 corregidas, 0 sin cambios"));
      const stat = (name) => owner.locator(".stat", { hasText: name }).locator(".stat-value");
      await see(stat("Con cuenta").getByText("3", { exact: true }));
      await see(stat("Almacén").getByText("1", { exact: true }));
      await press(owner, "Agregar");
      await dialog(owner).getByLabel("Número de empleado").fill("0451");
      await press(dialog(owner), "Guardar");
      await see(dialog(owner).getByText(/El número 451 ya está en la lista/));
      await dialog(owner).getByLabel("Número de empleado").fill("7003");
      await dialog(owner).getByLabel("Nombre").fill("Iván Cano");
      await press(dialog(owner), "Usar su número de empleado");
      assert.equal(await dialog(owner).getByLabel("Contraseña", { exact: true }).inputValue(), "7003");
      await press(dialog(owner), "Guardar");
      await see(dialog(owner).getByText("Contraseña: 7003"));
      await press(dialog(owner), "Listo");
      const row = (number) => owner.locator(".account", { hasText: number });
      await see(row("7003").getByText("–").first());
      assert.equal(await owner.getByText("clave-0451").count(), 0, "ocultas hasta que se pidan");
      await owner.getByLabel("Mostrar contraseñas").check();
      await see(row("451").getByText("clave-0451"));
      await see(row("7003").locator(".badge", { hasText: "Su número" }));
      await see(row("7005").getByText("Sin registrarse"));
      await press(owner, "Editar 7003"); // cambio de departamento: lo hace Servicios Generales
      await dialog(owner).getByLabel("Departamento").selectOption({ label: "Logística" });
      await press(dialog(owner), "Guardar");
      await see(owner.getByText("Datos guardados"));
      await see(row("7003").getByText("Logística"));
      await owner.getByLabel("Buscar").fill("eva");
      assert.equal(await owner.locator(".account").count(), 1);
      await see(row("7002").getByText("clave-7002"));
      await owner.getByLabel("Buscar").fill("");
      await owner.locator(".pair").getByLabel("Departamento").selectOption({ label: "Logística (2)" });
      assert.equal(await owner.locator(".account").count(), 2);
    });

    await t.test("el QR abre la página; se entra una vez con número y contraseña, y al volver a abrirla ya no la pide", async () => {
      await go(owner, "#/admin/owner/qr");
      const qr = await owner.locator(".link-text").textContent();
      assert.equal(qr, "https://127.0.0.1:5001/#/");
      employee = await open(qr);
      await see(employee.getByRole("heading", { name: "Entrar a SEMEX" }));
      assert.equal(await employee.locator(".signs a").count(), 0);
      await checkAccessibility(employee, "entrada");
      for (const width of [320, 390, 1280]) { await employee.setViewportSize({ width, height: 800 }); await checkLayout(employee, `entrada a ${width}px`); }
      if (process.env.CAPTURAS && round === 1) await capture(employee, "entrada");
      await employee.setViewportSize({ width: 390, height: 844 });
      await login(employee, "00451", "clave-0452");
      await see(employee.getByText("El número o la contraseña no coinciden."));
      await login(employee, "00451", "clave-0451");
      await isHome(employee);
      const again = await employee.context().newPage(); // cerró la página y volvió a escanear
      await employee.close();
      employee = again;
      await employee.goto(qr);
      await isHome(employee);
      assert.equal(new URL(employee.url()).hash, "#/");
      await isTitled(employee, "SEMEX");
      await service(employee, "Comedor").click();
      await arrives(employee, "Comedor - SEMEX");
      await employee.getByRole("link", { name: "Volver" }).click();
      await arrives(employee, "SEMEX");
      assert.deepEqual((await employee.locator(".signs a").allInnerTexts()).map((name) => name.trim()), ["Comedor", "Transporte", "Limpieza y baños", "Mantenimiento", "Dormitorio", "Vigilancia y accesos", "MRO", "Otros servicios"]);
      assert.deepEqual((await employee.locator(".tabbar a").allInnerTexts()).map((name) => name.trim()), ["Inicio", "Calendario", "Tiempo extra", "Mi cuenta"]);
    });

    await t.test("pesa poco: el empleado no descarga el panel ni el lector de PDF", async () => {
      const files = await employee.evaluate(() => performance.getEntriesByType("resource").map(({ name }) => new URL(name).pathname).filter((name) => !name.startsWith("/emulador")));
      assert.ok(files.length > 5 && !files.some((name) => /admin|owner|publish|board|charts|pdfjs|qr\.js|anuncios|horas|empleados|pasajeros|padron|xlsx|libros|listas|descargar/.test(name)), files.join(" "));
      const weight = files.reduce((sum, name) => { const file = fs.readFileSync(new URL(`../../web${name}`, import.meta.url)); return sum + (/\.(js|css)$/.test(name) ? zlib.gzipSync(file).length : file.length); }, 0);
      console.log(`  Primera visita: ${Math.round(weight / 1024)} KB en ${files.length} archivos`);
      assert.ok(weight < 135 * 1024, `${weight} bytes`);
    });

    await t.test("cada proveedor entra solo a su área", async () => {
      vendor = await open("/", { mobile: false });
      await enterPanel(vendor, "comedor", passwords.transporte);
      await see(dialog(vendor).getByText("Contraseña incorrecta."));
      await dialog(vendor).getByLabel("Contraseña", { exact: true }).fill(passwords.comedor);
      await press(dialog(vendor), "Entrar");
      await see(vendor.getByText("Sin calificaciones en este periodo"));
      await go(vendor, "#/admin/transporte");
      await see(vendor.locator(".panel-title h1", { hasText: "Comedor" }));
      bus = await open("/");
      await enterPanel(bus, "transporte", passwords.transporte);
      await see(bus.locator(".panel-title h1", { hasText: "Transporte" }));
      await bus.getByRole("link", { name: "Publicar la primera ruta" }).click(); // sin rutas, el tablero lleva a donde se crean
      await see(button(bus, "Nueva publicación"));
      const stranger = await open("/#/admin"); // con la entrada ya abierta, el enlace del mensaje también lleva a su área
      await see(stranger.getByRole("heading", { name: "Administración" }));
      await enterPanel(stranger, "limpieza", "cualquiera-1");
      await see(dialog(stranger).getByText(/todavía no tiene contraseña/));
      await stranger.context().close();
    });

    await t.test("el comedor sube la imagen del menú y el empleado la ve", async () => {
      await go(vendor, "#/admin/comedor/publicar");
      await press(vendor, "Nueva publicación");
      await press(dialog(vendor), "Coreano");
      assert.equal(await dialog(vendor).getByLabel("Título").inputValue(), "Menú coreano");
      await press(dialog(vendor), "Publicar menú");
      await see(dialog(vendor).getByText("Agrega la imagen o el PDF del menú."));
      await dialog(vendor).locator("input[type=file]").setInputFiles(sample("menu-coreano.jpg"));
      await hasPixels(dialog(vendor).getByAltText("Primera página de lo que vas a publicar"));
      await press(dialog(vendor), "Publicar menú");
      await see(vendor.locator(".publications", { hasText: "Menú coreano" }));
      // La imagen publicada llega después que el formulario: su lugar ya está apartado y Guardar no se mueve bajo el dedo
      let arrive;
      const held = new Promise((done) => { arrive = done; });
      await vendor.route(/firestore/, async (route) => { if (route.request().postData()?.includes("/files/")) await held; await route.continue(); });
      await press(vendor, "Editar Menú coreano");
      const placeOfSave = () => button(vendor, "Guardar").evaluate((element) => Math.round(element.getBoundingClientRect().top));
      const place = await placeOfSave();
      assert.equal(await vendor.getByAltText("Primera página del archivo publicado").count(), 0);
      arrive();
      await hasPixels(vendor.getByAltText("Primera página del archivo publicado"));
      assert.equal(await placeOfSave(), place);
      await vendor.unrouteAll({ behavior: "wait" });
      await vendor.getByLabel("Texto (opcional)").fill("Hay opción sin picante.");
      await press(vendor, "Guardar");
      await see(vendor.getByText("Cambios guardados. Los empleados ya lo pueden ver."));
      await reload(employee);
      await service(employee, "Comedor").click();
      await see(employee.getByText("Hay opción sin picante."));
      await hasPixels(employee.getByAltText("Menú coreano, página 1"));
      await employee.locator(".page-image").focus(); // también sin tocar la pantalla: abre, amplía y cierra con el teclado
      await employee.keyboard.press("Enter");
      await button(dialog(employee), "Ampliar").press("Enter");
      await see(dialog(employee).locator(".viewer.large"));
      await employee.keyboard.press("Escape");
      await employee.waitForFunction(() => !document.querySelector("dialog") && document.activeElement.matches(".page-image")); // el cursor vuelve a donde estaba
    });

    await t.test("transporte sube una ruta en PDF con sus paradas; el empleado la ve en pantalla y descarga el PDF", async () => {
      await go(bus, "#/admin/transporte/publicar");
      await press(bus, "Nueva publicación");
      await dialog(bus).getByLabel("Nombre de la ruta").fill("Ruta 1 Centro");
      await dialog(bus).getByLabel("Turno (opcional)").fill("Turno 1");
      await pasteCells(dialog(bus).getByLabel("Hora de la parada 1"), "Hora\tParada\n5:50 a. m.\tAlameda Hidalgo\n06:05\tAv. 5 de Febrero\nsin hora\nPlanta 07:15");
      assert.deepEqual(await stopValues(dialog(bus)), ["05:50", "Alameda Hidalgo", "06:05", "Av. 5 de Febrero", "", "sin hora", "07:15", "Planta"]);
      await dialog(bus).locator("input[type=file]").setInputFiles(sample("ruta-1-centro.pdf"));
      await hasPixels(dialog(bus).getByAltText("Primera página de lo que vas a publicar"));
      await press(dialog(bus), "Publicar ruta");
      await see(dialog(bus).getByText("Falta la hora. Escríbela así: 06:10."));
      await press(dialog(bus), "Quitar la parada 3");
      assert.ok(await hasFocus(dialog(bus).getByRole("button", { name: "Quitar la parada 3" })), "el teclado sigue en la lista, en la parada que ocupó ese lugar");
      await press(dialog(bus), "Publicar ruta");
      await see(bus.locator(".publications", { hasText: "3 paradas, 1 imagen, PDF" }));
      await go(employee, "#/a/transporte");
      await reload(employee);
      await press(employee, /Ruta 1 Centro/);
      await see(employee.locator(".line li", { hasText: "Av. 5 de Febrero" }).getByText("06:05"));
      await hasPixels(employee.getByAltText("Ruta 1 Centro, página 1"));
      const [download] = await Promise.all([employee.waitForEvent("download"), press(employee, "Descargar PDF")]);
      const bytes = fs.readFileSync(await download.path());
      assert.equal(download.suggestedFilename(), "ruta-1-centro.pdf");
      assert.ok(bytes.equals(fs.readFileSync(sample("ruta-1-centro.pdf"))), "el PDF llega idéntico");
    });

    await t.test("corrige horas y nombres y agrega una parada en la misma ventana; el empleado ve la ruta en orden y con su archivo", async () => {
      const form = bus.getByRole("form", { name: "Editar Ruta 1 Centro, Turno 1" });
      await press(bus, "Editar Ruta 1 Centro, Turno 1");
      const before = ["05:50", "Alameda Hidalgo", "06:05", "Av. 5 de Febrero", "07:15", "Planta"];
      assert.deepEqual(await stopValues(form), before);
      await press(form, "Quitar la parada 1");
      await press(form, "Cancelar");
      assert.ok(await keepsFocus(bus, button(bus, "Editar Ruta 1 Centro, Turno 1"), ".line.editable input"), "quien toca un campo en cuanto se abre no pierde el cursor");
      assert.deepEqual(await stopValues(form), before, "Cancelar no cambia nada");

      await form.getByLabel("Hora de la parada 2").fill("610");
      await form.getByLabel("Nombre de la parada 2").fill("Av. 5 de Febrero y Zaragoza");
      await form.getByLabel("Nombre de la parada 3").press("Enter"); // en el último renglón agrega otro, con el cursor en la hora
      await bus.keyboard.type("2510");
      await bus.keyboard.press("Tab");
      await bus.keyboard.type("Plaza del Parque");
      await press(form, "Guardar");
      await see(form.getByText("2510 no es una hora. Escríbela así: 06:10."));
      await bus.waitForFunction(() => document.activeElement.getAttribute("aria-label") === "Hora de la parada 4");
      await bus.keyboard.press("Control+A");
      await bus.keyboard.type("0620");
      await see(form.getByText(/El archivo no cambia solo/));
      await press(form, "Guardar");
      await see(bus.getByText("Cambios guardados. Los empleados ya lo pueden ver."));
      await see(bus.locator(".publications", { hasText: "4 paradas, 1 imagen, PDF" }));
      await reload(employee);
      await press(employee, /Ruta 1 Centro/);
      assert.deepEqual((await employee.locator(".line li").allInnerTexts()).map((line) => line.replace(/\s+/g, " ").trim()), ["05:50 Alameda Hidalgo", "06:10 Av. 5 de Febrero y Zaragoza", "06:20 Plaza del Parque", "07:15 Planta"]);
      await hasPixels(employee.getByAltText("Ruta 1 Centro, página 1"));
    });

    await t.test("copia la ruta para otro turno: cambia solo las horas, y el empleado ve las dos", async () => {
      await press(bus, "Copiar Ruta 1 Centro, Turno 1 a otro turno");
      await press(dialog(bus), "Publicar ruta");
      await see(dialog(bus).getByText("Escribe el turno para distinguirla de la original."));
      const shift = dialog(bus).getByLabel("Turno", { exact: true });
      assert.ok(await hasFocus(shift), "lleva el cursor al dato que falta");
      await shift.fill("Turno 2");
      for (const [i, time] of ["1750", "18:10", "6:20 p. m.", "19.15"].entries()) await dialog(bus).getByLabel(`Hora de la parada ${i + 1}`).fill(time);
      await press(dialog(bus), "Publicar ruta");
      await see(bus.locator(".publications", { hasText: "Turno 2, 17:50 a 19:15" }));
      await reload(employee);
      await see(employee.locator(".route-head").nth(1));
      assert.deepEqual((await employee.locator(".route-head").allInnerTexts()).map((head) => head.replace(/\s+/g, " ").trim()), ["Ruta 1 Centro Turno 1, 05:50 a 07:15", "Ruta 1 Centro Turno 2, 17:50 a 19:15"]);
      assert.equal(await employee.locator(".line").count(), 0);
    });

    await t.test("mi camión: toca su parada una sola vez y ve la hora publicada y cuándo cambió el horario; no hay tiempos en vivo", async () => {
      await press(employee, /Ruta 1 Centro Turno 1/);
      await see(employee.getByText("Toca la parada donde subes. Se elige una sola vez."));
      await press(employee, "Alameda Hidalgo");
      await see(dialog(employee).getByText("La parada se elige una sola vez."));
      assert.equal(await dialog(employee).locator(".arrival strong").innerText(), "05:50"); // la hora de todos los días, no si hoy ya pasó
      await checkAccessibility(employee, "elegir parada");
      for (const day of ["Sáb", "Dom"]) await press(dialog(employee), day); // todos los días: la prueba corre en cualquiera
      await press(dialog(employee), "Elegir esta parada");
      await see(employee.getByText("Parada guardada"));
      await see(employee.locator(".line li", { hasText: "Alameda Hidalgo" }).getByText("Mi parada"));
      await press(employee, "Plaza del Parque"); // otra parada: ya no puede
      await see(dialog(employee).getByRole("heading", { name: "Ya elegiste tu parada" }));
      await see(dialog(employee).getByText("05:50 Alameda Hidalgo"));
      await press(dialog(employee), "Listo");
      await reload(employee); // su ruta sale primero y es la única que se abre sola
      await see(employee.locator(".line"));
      assert.deepEqual((await employee.locator(".route-head").allInnerTexts()).map((head) => head.replace(/\s+/g, " ").trim()), ["Ruta 1 Centro Turno 1, 05:50 a 07:15 Mi ruta", "Ruta 1 Centro Turno 2, 17:50 a 19:15"]);
      assert.equal(await employee.locator(".line").count(), 1);
      await see(employee.locator(".route").first().getByText(/^Horario actualizado: hoy, \d\d:\d\d$/));
      let answer; // la parada que este teléfono ya sabe se ve sin esperar al servidor: nada se recorre mientras la persona toca
      const waits = new Promise((done) => { answer = done; });
      const asksRide = (url) => url.pathname.startsWith("/emulador/firestore");
      await employee.route(asksRide, async (route) => { if (/documents\/bus\//.test(route.request().postData() ?? "")) await waits; await route.continue(); });
      await reload(employee);
      await see(employee.locator(".block", { hasText: "Mi camión" }).getByText("05:50 Alameda Hidalgo"));
      answer();
      await settle(employee);
      await employee.unroute(asksRide);
      assert.equal(await employee.locator(".arrival, .live, .route .badge.good, .route .badge.warn").count(), 0, "ni cuánto falta ni si va a tiempo: nadie lo puede actualizar mientras maneja");
      await press(employee, "Avisarme antes de que pase");
      for (const day of ["Mar", "Mié", "Jue", "Vie"]) await press(dialog(employee), day);
      const google = new URL(await dialog(employee).getByRole("link", { name: "Google Calendar" }).getAttribute("href"));
      assert.equal(google.searchParams.get("recur"), "RRULE:FREQ=WEEKLY;BYDAY=MO");
      assert.match(google.searchParams.get("dates"), /T055000\//);
      const [calendar] = await Promise.all([employee.waitForEvent("download"), press(dialog(employee), "iPhone u Outlook")]);
      assert.match(fs.readFileSync(await calendar.path(), "utf8"), /RRULE:FREQ=WEEKLY;BYDAY=MO\r\nSUMMARY:Camión\\, Ruta 1 Centro\r\nLOCATION:Alameda Hidalgo\r\n/);
      await press(dialog(employee), "Cerrar");
      await go(employee, "#/");
      await see(employee.locator(".my-bus").getByText("05:50 Alameda Hidalgo"));
      await go(employee, "#/a/transporte");
    });

    await t.test("fila y platillos del comedor: el empleado ve la fila de ahora y se le avisa de lo que evita", async () => {
      await go(vendor, "#/admin/comedor/vivo");
      await press(vendor, "Agregar");
      await press(dialog(vendor), "Guardar");
      await see(dialog(vendor).getByText("Escribe el nombre."));
      await dialog(vendor).getByLabel("Nombre").fill("Barra 1");
      await press(dialog(vendor), "Guardar");
      await see(vendor.locator(".live-row .badge", { hasText: "Sin fila" }));
      await press(vendor, "Fila larga");
      await see(vendor.locator(".live-row .badge", { hasText: "Fila larga" }));
      await go(vendor, "#/admin/comedor/platillos");
      for (const [name, menu, tag] of [["Bibimbap", "Coreano", "Huevo"], ["Enchiladas", "Mexicano", "Leche"]]) {
        await press(vendor, "Agregar platillo");
        await dialog(vendor).getByLabel("Platillo").fill(name);
        await press(dialog(vendor), "Cena"); // a cualquier hora en que corra la prueba, la cena de hoy no ha terminado
        await press(dialog(vendor), menu);
        await dialog(vendor).getByLabel(/Calorías/).fill("640");
        await press(dialog(vendor), tag);
        await press(dialog(vendor), "Guardar platillo");
        await see(vendor.locator(".publications li", { hasText: name }).getByText(`Contiene: ${tag.toLowerCase()}`));
      }
      await go(employee, "#/a/comedor");
      await reload(employee);
      await see(employee.locator(".live li", { hasText: "Barra 1" }).getByText("Fila larga"));
      await see(employee.locator(".dishes li", { hasText: "Bibimbap" }).getByText("Coreano, 640 kcal"));
      await employee.locator(".avoid summary").click();
      await press(employee.locator(".avoid"), "Leche");
      await see(employee.locator(".dishes li", { hasText: "Enchiladas" }).getByText("Contiene leche"));
      assert.equal(await employee.locator(".dishes .warned").count(), 1);
      await reload(employee);
      await see(employee.locator(".dishes .warned", { hasText: "Enchiladas" }));
      await go(employee, "#/a/transporte");
    });

    await t.test("voy a comer: la persona avisa desde el inicio, puede cambiar, y el comedor ve cuántos van", async () => {
      await go(employee, "#/");
      const card = employee.locator(".today", { hasText: "Cena de hoy" });
      await see(card.getByText("Bibimbap"));
      await press(card, "Coreano");
      await see(card.getByText("Respuesta guardada. Puedes cambiarla."));
      await press(card, "Mexicano");
      await see(card.locator(".chip[aria-pressed='true']", { hasText: "Mexicano" }));
      const phone = device();
      await phone.openPortal();
      await phone.signIn("7001", "clave-7001");
      await phone.vote("comedor", `meal-${dayOf(phone.serverNow())}-cena`, "no");
      const count = vendor.locator(".box", { hasText: "¿Cuántos van a comer?" });
      await press(count, "Actualizar");
      await see(count.getByText("Cena: 1 persona"));
      await see(count.locator(".tally > div", { hasText: "Mexicano" }).getByText("1 (50 %)"));
      await see(count.locator(".tally > div", { hasText: "Coreano" }).getByText("0 (0 %)"));
      await reload(employee);
      await see(card.locator(".chip[aria-pressed='true']", { hasText: "Mexicano" }));
    });

    await t.test("platillos favoritos: un pulgar por persona y el comedor ve cuáles gustaron", async () => {
      await go(employee, "#/a/comedor");
      const dish = (name) => employee.locator(".dishes li", { hasText: name });
      const chosen = (name, thumb) => see(dish(name).getByRole("button", { name: thumb, exact: true, pressed: true }));
      const slowly = async (route) => { await new Promise((done) => { setTimeout(done, 700); }); await route.continue(); };
      await employee.route(/:commit/, slowly);
      await press(dish("Bibimbap"), "No me gustó");
      await press(dish("Bibimbap"), "Me gustó"); // se equivocó de pulgar y lo corrige antes de que se guarde el primero: cuenta el último
      await chosen("Bibimbap", "Me gustó");
      await employee.unroute(/:commit/, slowly);
      await press(dish("Enchiladas"), "No me gustó");
      await chosen("Enchiladas", "No me gustó");
      await reload(vendor);
      const favorites = vendor.locator(".bars").last();
      await see(favorites.locator("> div", { hasText: "Bibimbap" }).getByText("100 % (1)"));
      await see(favorites.locator("> div", { hasText: "Enchiladas" }).getByText("0 % (1)"));
      const { name, rows } = await excel(vendor, "Hoy");
      assert.equal(name, `semex-platillos-${dayAfter(0)}.xlsx`);
      assert.deepEqual(rows("Platillos"), [["Bibimbap", 1, 0, 1], ["Enchiladas", 0, 1, 0]].map(([dish, up, down, share]) => ({ Platillo: dish, "Me gustó": up, "No me gustó": down, "Gustó a": share, "Veces servido": 1 })));
    });

    await t.test("encuesta y aviso con confirmación: se contesta una vez, se ve el resultado y se cuenta a quienes leyeron", async () => {
      await go(vendor, "#/admin/comedor/publicar");
      await press(vendor, "Nueva publicación");
      await press(dialog(vendor), "Encuesta");
      await dialog(vendor).getByLabel("Pregunta").fill("¿Qué postre quieres?");
      await press(dialog(vendor), "Publicar encuesta");
      await see(dialog(vendor).getByText("Escribe al menos dos opciones, una por renglón."));
      await dialog(vendor).getByLabel("Opciones, una por renglón").fill("Flan\nArroz con leche");
      await press(dialog(vendor), "Publicar encuesta");
      await see(vendor.locator(".publications", { hasText: "¿Qué postre quieres?" }));
      await press(vendor, "Nueva publicación");
      await press(dialog(vendor), "Aviso");
      await dialog(vendor).getByLabel("Título").fill("Simulacro a las 11:00");
      await dialog(vendor).getByLabel("Texto (opcional)").fill("Sal por la puerta norte.");
      await dialog(vendor).getByLabel(/^Urgente/).check();
      await dialog(vendor).getByLabel("Pedir que confirmen que lo leyeron").check();
      await press(dialog(vendor), "Publicar aviso");
      await see(vendor.locator(".publications", { hasText: "Simulacro a las 11:00" }));

      await go(employee, "#/");
      await reload(employee);
      await employee.getByRole("link", { name: /¿Qué postre quieres\?/ }).click();
      await press(employee, "Flan");
      await see(employee.locator(".tally > div", { hasText: "Flan" }).getByText("1 (100 %)"));
      await press(employee, "Cambiar mi voto");
      await press(employee, "Arroz con leche");
      await see(employee.locator(".tally > div", { hasText: "Arroz con leche" }).getByText("1 (100 %)"));
      await reload(employee);
      await see(employee.getByText("Ya votaste"));
      assert.equal(await employee.locator(".tally").count(), 0, "en otra visita no vuelve a contar si no lo piden");
      await press(employee, "Ver resultado");
      await see(employee.locator(".tally > div", { hasText: "Arroz con leche" }).getByText("1 (100 %)"));
      await go(employee, "#/");
      assert.equal(await employee.getByRole("link", { name: /¿Qué postre quieres/ }).count(), 0, "contestada, ya no ocupa el inicio");
      await employee.getByRole("link", { name: /Simulacro a las 11:00/ }).click();
      await press(employee, "Enterado");
      await see(employee.getByText("Confirmaste que lo leíste"));
      await go(employee, "#/");
      assert.equal(await employee.getByRole("link", { name: /Simulacro/ }).count(), 0);
      await press(vendor, "Ver votos de ¿Qué postre quieres?");
      await see(vendor.locator(".tally > div", { hasText: "Arroz con leche" }).getByText("1 (100 %)"));
      await press(vendor, "Ver confirmaciones de Simulacro a las 11:00");
      await see(vendor.locator(".tally > div", { hasText: "Confirmaron que lo leyeron" }).getByText("1 (100 %)"));
      await press(vendor, "Retirar Simulacro a las 11:00");
      await press(dialog(vendor), "Retirar");
      await vendor.locator(".publications", { hasText: "Simulacro" }).waitFor({ state: "detached" });
      await go(employee, "#/a/transporte");
    });

    await t.test("materiales de MRO: pega la lista de Excel y el empleado busca, ve si hay y lo solicita", async () => {
      await go(owner, "#/admin/mro/materiales");
      await owner.getByLabel("Código, material y existencia").fill("Código\tMaterial\tExistencia\nG-01\tGuante de nitrilo\t1,200\nB-14\tBroca 1/4\t0\nX-1\tSin dato");
      await see(owner.getByText("Renglón 4 (X-1)"));
      await press(owner, "Guardar 2 materiales");
      await see(owner.getByText(/Hay 2 materiales/));
      await go(employee, "#/a/mro");
      await employee.getByLabel("Busca un material o código").fill("broca");
      await see(employee.locator(".materials li", { hasText: "Broca 1/4" }).getByText("Agotado"));
      await employee.getByLabel("Busca un material o código").fill("nitrilo guante");
      await see(employee.locator(".materials li", { hasText: "G-01" }).getByText("En existencia"));
      await press(employee, "Solicitar Guante de nitrilo");
      assert.equal(await dialog(employee).getByLabel(/Cuéntanos/).inputValue(), "Solicito Guante de nitrilo (G-01). Cantidad: ");
      await press(dialog(employee), "Cerrar");
      await go(employee, "#/a/transporte");
    });

    await t.test("dos personas corrigen la misma ruta: avisa, no pisa lo del otro y al volver a abrirla está la versión nueva", async () => {
      const [mine, theirs] = [bus, owner].map((page) => page.getByRole("form", { name: "Editar Ruta 1 Centro, Turno 1" }));
      await go(owner, "#/admin/transporte/publicar");
      for (const page of [bus, owner]) await press(page, "Editar Ruta 1 Centro, Turno 1");
      await mine.getByLabel("Hora de la parada 1").fill("05:45");
      await press(mine, "Guardar");
      await see(bus.getByText("Turno 1, 05:45 a 07:15"));
      await theirs.getByLabel("Nombre de la parada 4").fill("Planta, acceso 1");
      await press(theirs, "Guardar");
      await see(theirs.getByText(/cambió mientras la editabas/));
      assert.equal(await theirs.getByLabel("Nombre de la parada 4").inputValue(), "Planta, acceso 1", "lo escrito sigue ahí");
      await press(theirs, "Cancelar");
      await see(owner.getByText("Turno 1, 05:45 a 07:15"));
      await press(owner, "Editar Ruta 1 Centro, Turno 1");
      await theirs.getByLabel("Nombre de la parada 4").fill("Planta, acceso 1");
      await press(theirs, "Guardar");
      await see(owner.getByText("Cambios guardados. Los empleados ya lo pueden ver."));
      await reload(employee);
      await see(employee.locator(".line li", { hasText: "Planta, acceso 1" }));
      await see(employee.locator(".line li", { hasText: "05:45" }));
    });

    await t.test("calificar: pide el motivo si es mala y queda guardada", async () => {
      await go(employee, "#/a/comedor");
      await rate(employee, 2);
      await press(dialog(employee), "Enviar calificación");
      await see(dialog(employee).getByText(/Elige qué falló/));
      await press(dialog(employee), "Temperatura");
      await press(dialog(employee), "Comida");
      const menus = dialog(employee).getByRole("group", { name: /Qué menú/ }).getByRole("button");
      assert.deepEqual(await menus.allInnerTexts(), ["Coreano", "Mexicano"]);
      await menus.nth(1).click();
      await dialog(employee).getByLabel("Comentario (opcional)").fill("La sopa llegó fría");
      await press(dialog(employee), "Enviar calificación");
      await see(dialog(employee).getByText("Tu calificación quedó guardada"));
      await press(dialog(employee), "Listo");
      await see(employee.getByRole("heading", { name: "Hoy calificaste 2 de 5" }));
      assert.equal(await employee.locator(".rate-box .stars").count(), 0);
    });

    await t.test("no se puede repetir: ni recargando, ni en ventana privada, ni desde otro teléfono", async () => {
      await reload(employee);
      await see(employee.getByRole("heading", { name: "Hoy calificaste 2 de 5" }));
      const hidden = await open("/#/a/comedor");
      await login(hidden, "451", "clave-0451");
      await see(hidden.getByRole("heading", { name: "Hoy calificaste 2 de 5" })); // después de entrar sigue en el área del QR
      const raced = device(); // y aunque la página no lo mostrara, el servidor lo rechaza
      await raced.signIn("451", "clave-0451");
      await assert.rejects(raced.sendRating("comedor", { stars: 1, option: "comida", menu: "", aspect: "sabor", comment: "" }), { code: "used" });
      await hidden.context().close();
    });

    await t.test("dos teléfonos de la misma persona envían a la vez: solo cuenta uno", async () => {
      const other = await open("/#/mis");
      await login(other, "0451", "clave-0451");
      await see(other.getByText("La sopa llegó fría")); // el historial completo aparece en el teléfono nuevo
      await Promise.all([employee, other].map(async (page) => { await go(page, "#/a/transporte"); await rate(page, 5, "Puntualidad"); }));
      await Promise.all([employee, other].map((page) => press(dialog(page), "Enviar calificación")));
      const results = await Promise.all([employee, other].map(async (page) => { await see(dialog(page).getByText(/quedó guardada|Ya participaste hoy/)); return dialog(page).getByText(/quedó guardada/).count(); }));
      assert.equal(results[0] + results[1], 1);
      assert.equal((await database.list("areas/transporte/ratings")).length, 1);
      await other.context().close();
      await reload(employee);
    });

    await t.test("VOC con foto desde el QR de un lugar; el segundo VOC del día no pasa", async () => {
      await settle(vendor);
      await go(employee, "#/a/comedor?l=Barra%202");
      await reload(employee);
      await see(popOf(employee, "Cambió la hora de tu camión").getByText("Ahora pasa a las 05:45. Antes: 05:50.")); // la que acaban de corregir es la de su parada
      await closePop(employee);
      await press(employee, "Escribir un VOC");
      assert.equal(await dialog(employee).getByLabel(/Comedor o barra/).inputValue(), "Barra 2");
      await press(dialog(employee), "Higiene");
      await dialog(employee).getByLabel(/Cuéntanos/).fill("Hay charolas mojadas <b>desde ayer</b>");
      await dialog(employee).locator("input[type=file]").setInputFiles(sample("menu-coreano.jpg"));
      await hasPixels(dialog(employee).getByAltText("Foto que vas a enviar"));
      await press(dialog(employee), "Enviar VOC");
      await see(dialog(employee).getByText("VOC recibido"));
      await press(dialog(employee), "Listo");
      await see(employee.locator('.steps-line [aria-current="step"]', { hasText: "Enviado" })); // ahí mismo queda cómo va
      await go(employee, "#/a/transporte");
      await press(employee, "Escribir un VOC");
      await see(dialog(employee).getByRole("heading", { name: "Ya enviaste tu VOC de hoy" }));
      await press(dialog(employee), "Cerrar");
    });

    await t.test("el proveedor se entera del VOC sin recargar y no sabe de quién es; el propietario sí", async () => {
      await go(vendor, "#/admin/comedor/voc");
      await lookAgain(vendor);
      await see(vendor.getByText("Llegó un VOC nuevo de Comedor"));
      await see(vendor.locator(".tabs .dot", { hasText: "1" }));
      await go(owner, "#/admin/comedor/voc");
      await owner.locator(".inbox-item").click();
      await see(dialog(owner).getByText("Número de empleado: 451"));
      await press(dialog(owner), "Cerrar");
      await vendor.locator(".inbox-item").click();
      await see(dialog(vendor).getByText("Hay charolas mojadas <b>desde ayer</b>")); // el texto se muestra tal cual, sin interpretarse
      await see(dialog(vendor).getByText(/no dejó sus datos de contacto/));
      assert.equal(await vendor.getByText("451").count(), 0);
      await press(dialog(vendor), "Ver foto");
      await hasPixels(vendor.getByAltText("Foto que acompaña al VOC"));
      await press(dialog(vendor), "Cerrar");
    });

    await t.test("el empleado ve en una ventana, sin recargar ni tocar nada: que ya lo leyeron, para cuándo quedará y que quedó resuelto", async () => {
      const step = (page, name) => page.locator('.steps-line [aria-current="step"]', { hasText: name });
      await popOf(employee, "Ya leyeron tu VOC").waitFor({ timeout: 45_000 }); // la página pregunta cada 20 segundos
      await see(step(popOf(employee, "Ya leyeron tu VOC"), "Leído"));
      await see(employee.locator(".tabbar .dot", { hasText: "1" }));
      await checkAccessibility(employee, "ventana de respuesta");
      await closePop(employee);
      await employee.locator(".pop").waitFor({ state: "detached" });

      await press(dialog(vendor), "En revisión");
      await press(dialog(vendor), "Guardar respuesta");
      await see(dialog(vendor).getByText("Elige para cuándo quedará. Esa fecha le aparece al empleado."));
      await press(dialog(vendor), "En 3 días");
      assert.equal(await dialog(vendor).getByLabel("¿Para cuándo quedará?").inputValue(), dayAfter(3));
      await press(dialog(vendor), "Guardar respuesta");
      await see(vendor.getByText("Respuesta guardada. Al empleado le aparece un aviso."));
      await popOf(employee, "Tu VOC está en proceso").waitFor({ timeout: 45_000 });
      await see(employee.locator(".pop").getByText(/^Fecha estimada: /));
      await see(employee.locator(".pop").getByText("Gracias por avisarnos. Ya lo estamos revisando."));
      await closePop(employee);

      await vendor.locator(".inbox-item").click();
      await press(dialog(vendor), "Atendido");
      await dialog(vendor).locator("input[type=file]").setInputFiles(sample("menu-mexicano.jpg"));
      await hasPixels(dialog(vendor).getByAltText("Foto del trabajo que vas a guardar"));
      await press(dialog(vendor), "Guardar respuesta");
      await see(vendor.getByText("No hay VOC pendientes"));
      await employee.waitForTimeout(500);
      await lookAgain(employee); // al regresar a la página no hay que esperar
      await see(popOf(employee, "Tu VOC quedó resuelto").getByText("Ya quedó atendido. Si vuelve a ocurrir, envíanos otro VOC."));
      await employee.locator(".pop").getByRole("link", { name: "Decir si quedó resuelto" }).click();
      await see(step(employee.locator(".sent-item", { hasText: "Hay charolas mojadas" }), "Resuelto"));
      await go(employee, "#/");
      await isHome(employee);
      assert.equal(await employee.locator(".pop, .tabbar .dot").count(), 0, "ya visto, no vuelve a salir");
    });

    await t.test("quien reportó tiene la última palabra: ve la foto del trabajo, reabre el VOC y después lo confirma", async () => {
      await go(employee, "#/mis");
      const sent = employee.locator(".sent-item", { hasText: "Hay charolas mojadas" });
      await press(sent, "Ver foto del trabajo");
      await hasPixels(employee.getByAltText("Trabajo terminado"));
      await press(dialog(employee), "Cerrar");
      await press(sent, "No, sigue igual");
      await sent.getByLabel("¿Qué sigue pasando? (opcional)").fill("Hoy también estaban mojadas");
      await press(sent, "Reabrir VOC");
      await see(sent.getByText("Lo reabriste porque no quedó resuelto."));
      await see(sent.locator('[aria-current="step"]', { hasText: "En proceso" }));
      await lookAgain(vendor); // sin recargar
      await see(vendor.getByText("Reabrieron un VOC de Comedor"));
      await see(vendor.locator(".inbox-item .badge", { hasText: "Reabierto" }));
      await vendor.locator(".inbox-item").click();
      await see(dialog(vendor).getByText("Hoy también estaban mojadas"));
      await press(dialog(vendor), "Resuelto");
      await dialog(vendor).getByLabel("Respuesta", { exact: true }).fill("Cambiamos la secadora de charolas.");
      await press(dialog(vendor), "Guardar respuesta");
      await see(vendor.getByText("No hay VOC pendientes"));
      await employee.waitForTimeout(500);
      await lookAgain(employee); // con la lista abierta, la respuesta entra sola
      await see(sent.getByText("Cambiamos la secadora de charolas."));
      await press(sent, "Sí, gracias");
      await see(sent.getByText("Confirmaste que quedó resuelto."));
      await go(vendor, "#/admin/comedor/resumen");
      await see(vendor.locator(".stat", { hasText: "Confirmados" }).locator(".stat-value", { hasText: "1" }));
      await go(employee, "#/");
    });

    await t.test("buscador, compartir y agregar a la pantalla", async () => {
      await employee.locator(".top").getByRole("link", { name: "Buscar" }).click();
      const search = employee.getByLabel("Busca un platillo, parada o servicio");
      await search.fill("alameda");
      await employee.getByRole("link", { name: /Ruta 1 Centro, Turno 1/ }).click();
      assert.equal(await employee.getByLabel("Busca tu parada o colonia").inputValue(), "Alameda Hidalgo", "la búsqueda queda a la vista para poder borrarla");
      await see(employee.locator(".route", { hasText: "Ruta 1 Centro" }));
      await employee.evaluate(() => { navigator.share = async (data) => { globalThis.shared = data; }; });
      await employee.locator(".route .share").first().click();
      const shared = await employee.evaluate(() => globalThis.shared);
      assert.match(shared.url, /#\/a\/transporte\?q=Ruta%201%20Centro$/);
      await go(employee, "#/buscar");
      await search.fill("fuga");
      await employee.getByRole("link", { name: /Reportar: Agua o fugas/ }).click();
      await see(dialog(employee).getByRole("heading", { name: "Reporte de Mantenimiento" }));
      await press(dialog(employee), "Cerrar");
      await go(employee, "#/buscar");
      await search.fill("lobby"); // también se busca por zona
      await employee.getByRole("link", { name: /Reportar: Lobby Limpieza y baños/ }).click();
      assert.equal(await dialog(employee).getByLabel("Zona").inputValue(), "lobby");
      await press(dialog(employee), "Cerrar");
      await go(employee, "#/buscar");
      await search.fill("zzzz");
      await see(employee.getByText("Buscar en la lista de MRO"));
      await go(employee, "#/");
    });

    await t.test("instalar: el botón de arriba pone el icono con un toque; sin permiso del navegador explica cómo, también en iPhone", async () => {
      /** El navegador permite instalar. [outcome]: lo que contesta la persona en la ventana del teléfono. */
      const allow = (page, outcome) => page.evaluate((answer) => dispatchEvent(Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt: () => { globalThis.offered = (globalThis.offered ?? 0) + 1; }, userChoice: Promise.resolve({ outcome: answer }) })), outcome);
      const offers = (page) => page.evaluate(() => globalThis.offered ?? 0);
      const newcomer = await open("/#/"); // acaba de escanear el QR
      const above = button(newcomer.locator(".top"), "Instalar SEMEX en tu pantalla");
      await press(newcomer.locator("main"), "Instalar SEMEX en tu pantalla"); // también se ofrece junto a la entrada
      await see(dialog(newcomer).getByText(/Toca el menú del navegador/));
      await checkAccessibility(newcomer, "instalar");
      await allow(newcomer, "dismissed"); // el teléfono ya lo permite: el botón aparece en la misma ventana
      await press(dialog(newcomer), "Instalar ahora");
      await see(dialog(newcomer).getByText(/Toca el menú del navegador/)); // dijo que no: puede hacerlo después
      await press(dialog(newcomer), "Cerrar");
      await allow(newcomer, "accepted");
      await above.click(); // un solo toque
      await above.waitFor({ state: "detached" });
      assert.equal(await offers(newcomer), 2);
      assert.equal(await newcomer.locator(".install").count(), 0);
      await reload(newcomer);
      await see(newcomer.getByRole("heading", { name: "Entrar a SEMEX" }));
      assert.equal(await newcomer.locator(".install").count(), 0, "ya tiene el icono");
      await allow(newcomer, "dismissed"); // lo quitó del teléfono: se puede instalar otra vez
      await see(above);
      await newcomer.context().close();

      const apple = await open("/#/");
      await apple.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: false, configurable: true })); // como Safari en un iPhone
      await reload(apple);
      await press(apple.locator(".top"), "Instalar SEMEX en tu pantalla");
      await see(dialog(apple).getByText(/Toca Compartir/));
      await press(dialog(apple), "Ya tengo el icono");
      await apple.locator(".install").first().waitFor({ state: "detached" });
      await apple.context().close();
    });

    await t.test("compartir: un empleado enseña el QR, manda el enlace o guarda la imagen, y su compañero llega a la entrada", async () => {
      const stub = (page) => page.evaluate(() => { navigator.share = async (data) => { globalThis.shared = data; }; });
      const colleague = await open("/#/");
      for (const page of [employee, colleague]) { // con su cuenta abierta y también desde la entrada
        await stub(page);
        await press(page.locator("main"), /^Compartir SEMEX/);
        await see(dialog(page).getByRole("img", { name: "Código QR" }));
        await see(dialog(page).getByText(`${SITE}/`, { exact: true }));
        await checkAccessibility(page, "compartir SEMEX");
        for (const width of [320, 390, 1280]) { await page.setViewportSize({ width, height: 800 }); await checkLayout(page, `compartir a ${width}px`); }
        await page.setViewportSize({ width: 390, height: 844 });
        await press(dialog(page), "Enviar enlace");
        assert.equal((await page.evaluate(() => globalThis.shared)).url, `${SITE}/`);
        const [download] = await Promise.all([page.waitForEvent("download"), press(dialog(page), "Guardar imagen")]);
        assert.equal(download.suggestedFilename(), "semex-qr.png");
        const image = fs.readFileSync(await download.path());
        assert.deepEqual([image.subarray(1, 4).toString(), image.readUInt32BE(16) >= 1000], ["PNG", true]);
        await press(dialog(page), "Cerrar");
      }
      await go(employee, "#/mis");
      await see(button(employee, /^Compartir SEMEX/));
      await colleague.context().close();
      await go(employee, "#/");
    });

    await t.test("reporte urgente: sale primero en el panel y el empleado ve la fecha estimada", async () => {
      await go(owner, "#/admin/owner/accesos");
      const waiting = owner.locator('.tabs a[href$="/resumen"] .dot');
      await see(owner.locator(".settings-list"));
      await settle(owner);
      assert.equal(await waiting.count(), 0);
      const worker = await open("/#/a/mantenimiento");
      await login(worker, "7002", "clave-7002");
      await press(worker, "Lockers"); // la zona se elige con un botón
      assert.equal(await dialog(worker).getByLabel("Zona").inputValue(), "lockers");
      await press(dialog(worker), "Agua o fugas");
      await dialog(worker).getByLabel(/Cuéntanos/).fill("Fuga grande junto al tablero eléctrico");
      await dialog(worker).getByLabel("Es urgente").check();
      await see(dialog(worker).getByText(/avisa de inmediato a vigilancia/));
      await press(dialog(worker), "Enviar reporte");
      await see(dialog(worker).getByText("Reporte recibido"));
      await press(dialog(worker), "Listo");
      await comeBack(owner, 1); // el propietario se entera en cualquier pantalla de su panel
      await see(owner.getByText("Llegó un VOC nuevo de Mantenimiento"));
      await see(waiting.getByText("1"));
      await go(owner, "#/admin/mantenimiento/voc");
      await see(owner.locator(".inbox-item .badge", { hasText: "Urgente" }));
      await see(owner.locator(".inbox-item", { hasText: "Lockers, Agua o fugas" }));
      await owner.locator(".inbox-item").click();
      await press(dialog(owner), "En revisión");
      await dialog(owner).getByLabel("¿Para cuándo quedará?").fill("2099-01-05");
      await press(dialog(owner), "Guardar respuesta");
      await see(owner.getByText("Respuesta guardada. Al empleado le aparece un aviso."));
      await go(worker, "#/mis");
      await see(worker.getByText("Fecha estimada: lun 5 ene"));
      await worker.context().close();
    });

    await t.test("dormitorio: pide internet y gas el mismo día con un botón para cada uno; el mismo servicio no se repite", async () => {
      await go(employee, "#/a/dormitorio");
      await press(employee, "Internet");
      await dialog(employee).getByLabel(/Qué pasa o qué te hace falta/).fill("No hay señal en el piso 2");
      await press(dialog(employee), "Enviar solicitud");
      await see(dialog(employee).getByText("Escribe tu edificio y habitación."));
      await dialog(employee).getByLabel("Edificio y habitación").fill("Edificio A, 203");
      await checkAccessibility(employee, "solicitud de dormitorio");
      await press(dialog(employee), "Enviar solicitud");
      await see(dialog(employee).getByText("Solicitud recibida"));
      await press(dialog(employee), "Listo");
      await press(employee, "Internet");
      await see(dialog(employee).getByText(/Hoy ya enviaste esa solicitud/));
      assert.ok(await button(dialog(employee), "Enviar solicitud").isDisabled());
      await press(dialog(employee), "Cerrar");
      await press(employee, "Gas");
      assert.equal(await dialog(employee).getByLabel("Edificio y habitación").inputValue(), "Edificio A, 203", "la habitación se escribe una sola vez");
      await dialog(employee).getByLabel(/Qué pasa o qué te hace falta/).fill("Se terminó el gas de la cocina");
      await press(dialog(employee), "Enviar solicitud");
      await see(dialog(employee).getByText("Solicitud recibida"));
      await press(dialog(employee), "Listo");
      await go(employee, "#/");
      await see(employee.getByRole("link", { name: /Mis solicitudes/ }).getByText("2 en espera de respuesta"));
      await go(owner, "#/admin/dormitorio/voc");
      await owner.locator(".inbox-item", { hasText: "Internet, Edificio A, 203" }).click();
      await see(dialog(owner).getByText("Número de empleado: 451"));
      await press(dialog(owner), "En revisión");
      await dialog(owner).getByLabel("¿Para cuándo quedará?").fill("2099-01-05");
      await press(dialog(owner), "Guardar respuesta");
      await see(owner.getByText("Respuesta guardada. Al empleado le aparece un aviso."));
      await lookAgain(employee);
      await see(popOf(employee, "Tu solicitud está en proceso"));
      await closePop(employee);
    });

    await t.test("visitas: la persona registra quién viene, el propietario autoriza o no, y la respuesta le llega sin recargar; vigilancia solo las ve", async () => {
      await go(owner, "#/admin/owner/accesos");
      await press(owner.locator(".settings-list li", { hasText: "Vigilancia y accesos" }), "Dar acceso");
      passwords.vigilancia = await dialog(owner).getByLabel("Contraseña nueva").inputValue();
      await press(dialog(owner), "Guardar contraseña");
      await press(dialog(owner), "Listo");
      const guard = await open("/", { mobile: false });
      await enterPanel(guard, "vigilancia", passwords.vigilancia);

      await settle(owner);
      await go(employee, "#/a/vigilancia");
      const register = async (name, people, plates, day) => {
        await press(employee, "Registrar visita");
        await dialog(employee).getByLabel("Nombre del visitante").fill(name);
        await dialog(employee).getByLabel("¿Cuántas personas vienen?").fill(people);
        await dialog(employee).getByLabel("Placas del vehículo (opcional)").fill(plates);
        if (day) await press(dialog(employee), day);
        await press(dialog(employee), "Registrar visita");
      };
      await register("Juan Pérez", "0", "abc-123-d", "Mañana");
      await see(dialog(employee).getByText("Escribe cuántas personas vienen, de 1 a 50."));
      await checkAccessibility(employee, "registrar visita");
      await dialog(employee).getByLabel("¿Cuántas personas vienen?").fill("2");
      await press(dialog(employee), "Registrar visita");
      await see(dialog(employee).getByText("Visita registrada"));
      await press(dialog(employee), "Listo");
      const visit = (name) => employee.locator(".visit", { hasText: name });
      await see(visit("Juan Pérez").getByText("Por autorizar"));
      await see(visit("Juan Pérez").getByText("Placas: ABC-123-D"));
      await register("Grupo escolar", "12", "", "Hoy");
      await see(dialog(employee).getByText("Visita registrada"));
      await press(dialog(employee), "Listo");
      await see(visit("Grupo escolar").getByText("12 personas"));

      await lookAgain(owner);
      await see(owner.getByText("Hay una visita nueva por autorizar"));
      await see(owner.locator('.tabs a[href$="/visitas"] .dot').getByText("2"));
      await go(owner, "#/admin/owner/visitas");
      const next = await owner.locator(".record", { hasText: "Grupo escolar" }).first().elementHandle();
      await press(owner, "Autorizar la visita de Juan Pérez");
      await see(owner.getByText("Visita autorizada. A quien la registró le aparece un aviso."));
      await button(owner, "Autorizar la visita de Juan Pérez").first().waitFor({ state: "detached" });
      assert.ok(await next.evaluate((row) => row.isConnected), "al decidir una, las demás siguen en la lista: no se vuelve a cargar desde cero bajo el dedo");
      await press(owner, "No autorizar la visita de Grupo escolar");
      await dialog(owner).getByLabel("Motivo (opcional)").fill("Ese día hay inventario");
      await press(dialog(owner), "No autorizar");
      await see(owner.getByText("Ninguna visita espera respuesta"));

      await lookAgain(employee);
      await see(popOf(employee, "Tu visita no fue autorizada").getByText("Ese día hay inventario"));
      await checkAccessibility(employee, "respuesta de una visita");
      await closePop(employee);
      await see(popOf(employee, "Tu visita quedó autorizada").getByText("Juan Pérez"));
      await closePop(employee);
      await employee.locator(".pop").waitFor({ state: "detached" });
      await see(visit("Juan Pérez").locator(".badge.good", { hasText: "Autorizada" }));
      await go(employee, "#/mis");
      await see(employee.locator(".sent-item", { hasText: "Grupo escolar" }).getByText("No autorizada"));

      await go(guard, "#/admin/vigilancia/visitas");
      await see(guard.locator(".record", { hasText: "Grupo escolar" }).getByText("No autorizada"));
      await press(guard, "Día siguiente");
      const expected = guard.locator(".record", { hasText: "Juan Pérez" });
      await see(expected.getByText("Autorizada", { exact: true }));
      assert.equal(await expected.getByRole("link", { name: "Llamar a Ana Ruiz" }).getAttribute("href"), "tel:+524421110451");
      assert.equal(await button(guard, /utorizar/).count(), 0, "vigilancia no decide");
      await guard.context().close();
    });

    await t.test("tablero por categoría: camión por ruta y parada, visitas, dormitorio por servicio y mantenimiento por zona", async () => {
      await go(owner, "#/admin/owner/resumen");
      const card = (title) => owner.locator(".chart", { has: owner.getByRole("heading", { name: title }) });
      const row = (title, label) => card(title).locator(".bars > div", { hasText: label });
      await see(card(/^Camión/).locator("summary", { hasText: "Ruta 1 Centro, Turno 1" }).getByText("1 persona"));
      await see(row(/^Camión/, "05:45 Alameda Hidalgo").getByText("1", { exact: true }));
      await see(row(/^Camión/, "06:20 Plaza del Parque").getByText("0", { exact: true }));
      await see(card("Visitas").locator(".headline").getByText("0"));
      await see(row("Visitas", "No autorizadas").getByText("12 personas"));
      await see(row("Dormitorio: por servicio", "Internet").getByText("1 sin resolver"));
      await see(card("Dormitorio: por servicio").locator(".headline").getByText("2"));
      await see(row("Mantenimiento: por zona", "Lockers").getByText("1 sin resolver"));
      await see(card("Limpieza y baños: por zona").getByText("Sin solicitudes en este periodo"));
      for (const width of [320, 390, 768, 1280]) { await owner.setViewportSize({ width, height: 800 }); await checkLayout(owner, `tablero a ${width}px`); }
      await owner.setViewportSize({ width: 1280, height: 860 });
      await checkAccessibility(owner, "tablero por categoría");
    });

    await t.test("objeto encontrado: vigilancia lo publica y el empleado lo ve", async () => {
      await go(owner, "#/admin/vigilancia/publicar");
      await press(owner, "Nueva publicación");
      await press(dialog(owner), "Objeto encontrado");
      await dialog(owner).getByLabel("Título").fill("Llaves con llavero rojo");
      await dialog(owner).getByLabel("Texto (opcional)").fill("Recógelas en la caseta 1.");
      await press(dialog(owner), "Publicar objeto");
      await see(owner.locator(".publications", { hasText: "Llaves con llavero rojo" }));
      await go(employee, "#/a/vigilancia");
      await reload(employee);
      await see(employee.locator(".posts", { hasText: "Objetos encontrados" }).getByText("Recógelas en la caseta 1."));
    });

    await t.test("ánimo: llega al proveedor y solo se publica si él lo elige", async () => {
      await go(employee, "#/a/comedor");
      await press(employee, /Mandar ánimo/);
      await press(dialog(employee), "¡Gracias por su trabajo!");
      await press(dialog(employee), "Mandar ánimo");
      await see(dialog(employee).getByText("El equipo recibirá tu mensaje"));
      await press(dialog(employee), "Listo");
      await go(vendor, "#/admin/comedor/opiniones");
      await see(vendor.locator(".opinions", { hasText: "La sopa llegó fría" }));
      await press(vendor, "Ánimos");
      await see(vendor.locator(".opinions", { hasText: "¡Gracias por su trabajo!" }));
      await reload(employee);
      assert.equal(await employee.getByRole("heading", { name: "Mensajes para el equipo" }).count(), 0);
      await press(vendor, "Mostrar a los empleados");
      await see(button(vendor, "Dejar de mostrar"));
      await reload(employee);
      await see(employee.locator(".wall", { hasText: "¡Gracias por su trabajo!" }));
    });

    await t.test("tablero: promedio, total y archivo de Excel coinciden con lo enviado", async () => {
      for (const [number, stars, menu] of [["7001", 5, "mexicano"], ["7002", 4, "coreano"]]) {
        const phone = device();
        await phone.openPortal();
        await phone.signIn(number, `clave-${number}`);
        await phone.sendRating("comedor", { stars, option: "comida", menu, aspect: "sabor", comment: stars === 5 ? "=Muy rico, \"de verdad\"" : "" });
      }
      await go(vendor, "#/admin/comedor/resumen");
      const stat = (name) => vendor.locator(".stat", { hasText: name }).locator(".stat-value");
      for (const kind of ["Semana", "Mes", "Año"]) {
        await press(vendor, kind);
        await vendor.getByRole("button", { name: "Actualizar" }).click();
        await see(stat("Promedio").getByText("3.7")); // (2 + 5 + 4) / 3
        assert.equal((await stat("Calificaciones").textContent()).trim(), "3");
        await checkColumns(vendor, `tablero, ${kind}`);
      }
      await press(vendor, "Semana");
      await isTitled(vendor, "Resumen - Comedor - SEMEX");
      const columns = vendor.locator(".column");
      await see(columns);
      assert.equal(await vendor.locator(".column[tabindex='0']").count(), 1, "con Tab se llega una vez a la gráfica");
      await columns.first().focus();
      await vendor.keyboard.press("ArrowRight");
      assert.ok(await hasFocus(columns.nth(1)), "dentro de la gráfica se avanza con las flechas");
      await see(vendor.locator(".bars", { hasText: "Comida" }).getByText("3.7 (3)"));
      const menus = vendor.locator(".chart", { hasText: "Por menú" });
      await see(menus.locator(".bars > div", { hasText: "Coreano" }).getByText("4.0 (1)"));
      await see(menus.locator(".bars > div", { hasText: "Mexicano" }).getByText("3.5 (2)"));
    });

    await t.test("archivo de Excel: el proveedor elige de qué día a qué día; comentarios, VOC y ánimos salen cada uno en su hoja", async () => {
      const today = dayAfter(0);
      const check = ({ sheets, rows }, byTime = "Por día") => {
        assert.deepEqual(sheets, ["Resumen", byTime, "Por categoría", "Comentarios con estrellas", "VOC", "Ánimos", "Platillos"]);
        assert.deepEqual(rows("Comentarios con estrellas").map((row) => [row.Fecha, row.Estrellas, row.Servicio, row["Menú"], row.Motivo, row.Comentario]).sort((a, b) => a[1] - b[1]), [
          [today, 2, "Comida", "Mexicano", "Temperatura", "La sopa llegó fría"], [today, 5, "Comida", "Mexicano", "Sabor", '=Muy rico, "de verdad"'],
        ]);
        assert.deepEqual(rows("VOC").map((row) => [row.Fecha, row.Tema, row.Texto, row.Lugar, row.Estado, row.Respuesta, row["Confirmación del empleado"], row.Foto]), [[today, "Higiene", "Hay charolas mojadas <b>desde ayer</b>", "Barra 2", "Resuelto", "Cambiamos la secadora de charolas.", "Quedó resuelto", "Sí"]]);
        assert.deepEqual(rows("Ánimos").map((row) => [row.Fecha, row.Texto]), [[today, "¡Gracias por su trabajo!"]]);
        const facts = Object.fromEntries(rows("Resumen").map(({ Concepto, Valor }) => [Concepto, Valor]));
        assert.deepEqual([facts.Promedio, facts.Calificaciones, facts["Comentarios con estrellas"], facts["VOC recibidos"], facts.Confirmados, facts["Ánimos"]], [3.67, 3, 2, 1, 1, 1]);
        const kind = (group, name) => rows("Por categoría").find((row) => row.Grupo === group && row["Categoría"] === name);
        assert.deepEqual([kind("Por menú", "Coreano").Registros, kind("Por menú", "Mexicano").Promedio, kind("Qué falló (1 a 3 estrellas)", "Temperatura").Registros, kind("Qué gustó (4 y 5)", "Sabor").Registros, kind("VOC por tema", "Higiene").Registros], [1, 3.5, 1, 2, 1]);
        return rows(byTime).find((row) => row.Fecha === today || row.Mes === today.slice(0, 7));
      };
      const week = await excel(vendor); // propone la semana que se está viendo
      assert.match(week.name, /^semex-comedor-\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.xlsx$/);
      const row = check(week);
      assert.deepEqual([row.Calificaciones, row["2 estrellas"], row["4 estrellas"], row["5 estrellas"], row["Comentarios con estrellas"], row.VOC, row["Ánimos"]], [3, 1, 1, 1, 2, 1, 1]);
      for (const [period, byTime] of [["Hoy"], ["Este mes"], ["Este año", today.slice(5) > "03-03" ? "Por mes" : "Por día"], [[dayAfter(-40), today]], [[dayAfter(-80), today], "Por mes"]]) assert.equal(check(await excel(vendor, period), byTime).Calificaciones, 3); // más de 62 días se resumen por mes
      const former = await excel(vendor, [dayAfter(-9), dayAfter(-1)]);
      assert.equal(former.name, `semex-comedor-${dayAfter(-9)}_${dayAfter(-1)}.xlsx`);
      for (const sheet of ["Comentarios con estrellas", "VOC", "Ánimos"]) assert.deepEqual(former.rows(sheet), [], `${sheet}: hasta ayer no había nada`);
      assert.deepEqual([former.sheets.length, former.rows("Por día").length], [7, 9]);
      await press(vendor, "Descargar para Excel");
      await dialog(vendor).getByLabel("Fecha inicial").fill(dayAfter(1));
      await dialog(vendor).getByLabel("Fecha final").fill(today);
      await press(dialog(vendor), "Descargar");
      await see(dialog(vendor).getByText("La fecha final no puede ser anterior a la inicial."));
      await dialog(vendor).getByLabel("Fecha inicial").fill(dayAfter(-500));
      await press(dialog(vendor), "Descargar");
      await see(dialog(vendor).getByText("Elige un periodo de 366 días o menos."));
      await checkAccessibility(vendor, "elegir el periodo del archivo");
      await press(dialog(vendor), "Cerrar");
    });

    await t.test("avisos de un área: en su página salen antes de calificar, en el inicio se anuncian y en el calendario quedan en su día", async () => {
      await go(bus, "#/admin/transporte/publicar");
      await press(bus, "Nueva publicación");
      await press(dialog(bus), "Aviso");
      await dialog(bus).getByLabel("Título").fill("Cambio de unidad en la ruta 1");
      await dialog(bus).getByLabel(/^Texto|^Mensaje/).fill("Desde el lunes pasa la unidad 14.");
      await press(dialog(bus), "Publicar aviso");
      await see(bus.locator(".publications", { hasText: "Cambio de unidad" }));
      await go(employee, "#/");
      await reload(employee);
      const top = async (locator) => { await see(locator); return (await locator.first().boundingBox()).y; };
      assert.ok(await top(employee.locator(".week")) < await top(employee.locator(".signs")), "primero el calendario y debajo los servicios");
      await see(employee.locator(".day.today .mark", { hasText: "Aviso" }));
      await employee.locator(".day.today").click();
      await see(employee.locator(".agenda li", { hasText: "Cambio de unidad" }));
      await press(employee, "Ver todo");
      await employee.locator(".block .row-link", { hasText: "Cambio de unidad" }).click();
      const notice = await top(employee.locator(".post", { hasText: "Cambio de unidad" }));
      assert.ok(notice < await top(employee.locator(".rate-box")) && notice < await top(employee.locator(".route")));
    });

    await t.test("aviso del propietario: le llega al área elegida sin recargar y se sabe quién lo leyó", async () => {
      await go(vendor, "#/admin/comedor/voc");
      await see(vendor.getByText("No hay VOC pendientes"));
      await go(owner, "#/admin/owner/avisos");
      await press(owner, "Para proveedores");
      await press(owner, "Nuevo aviso");
      await press(dialog(owner), "Comedor");
      await dialog(owner).getByLabel("Título").fill("Auditoría el lunes");
      await dialog(owner).getByLabel("Mensaje").fill("Tengan listas las bitácoras.");
      await press(dialog(owner), "Enviar aviso");
      await see(owner.getByText("Comedor: sin leer"));
      await lookAgain(vendor);
      await see(vendor.getByText("Nuevo aviso de Servicios Generales"));
      const unread = vendor.locator('.tabs a[href$="/resumen"] .dot');
      await see(unread.getByText("1"));
      await go(vendor, "#/admin/comedor/resumen");
      await see(vendor.getByText("Auditoría el lunes"));
      await press(vendor, "Marcar como leído");
      await see(vendor.getByText("No tienes avisos nuevos."));
      await unread.waitFor({ state: "detached" });
      await go(bus, "#/admin/transporte/resumen");
      await reload(bus);
      await see(bus.locator(".stat"));
      assert.equal(await bus.getByText("Auditoría el lunes").count(), 0);
      await reload(owner);
      await press(owner, "Para proveedores");
      await see(owner.getByText("Comedor: leído"));
    });

    await t.test("registro: la persona crea su cuenta con nombre, número, celular, departamento y contraseña", async () => {
      worker = await open("/#/");
      await press(worker, "Registrarme");
      await checkAccessibility(worker, "registro");
      const form = worker.locator("form");
      await press(form, "Registrarme");
      await see(form.getByText("Escribe tu nombre completo."));
      assert.ok(await hasFocus(form.getByLabel("Nombre completo")), "lleva el cursor a lo que falta");
      const person = { name: "Marta  Lima", number: "07010", phone: "442 123", dept: "Manufactura", password: "marta-7010" };
      await signUp(worker, person);
      await see(form.getByText("Escribe tu celular a 10 dígitos."));
      await signUp(worker, { ...person, number: "0451", phone: "+52 1 442 123 7010" });
      await see(form.getByText(/Este número ya tiene cuenta/)); // no se puede tomar el número de otra persona
      await signUp(worker, { ...person, phone: "+52 1 442 123 7010" });
      await isHome(worker);
      await worker.locator(".tabbar").getByRole("link", { name: "Mi cuenta" }).click();
      for (const text of ["Marta Lima", "7010", "Manufactura", "442 123 7010"]) await see(worker.locator(".data").getByText(text, { exact: true }));
      await go(owner, "#/admin/owner/empleados");
      await reload(owner);
      await see(owner.locator(".account", { hasText: "7010" }).getByText("442 123 7010"));
      const again = await open("/#/"); // entra en otro teléfono con lo que ella misma eligió
      await login(again, "7010", "marta-7010");
      await isHome(again);
      await again.context().close();
    });

    await t.test("cuenta sin datos: el inicio pide completarlos una vez", async () => {
      await press(owner, "Agregar");
      await dialog(owner).getByLabel("Número de empleado").fill("7011");
      await dialog(owner).getByLabel("Contraseña", { exact: true }).fill("clave-7011");
      await press(dialog(owner), "Guardar");
      await press(dialog(owner), "Listo");
      const phone = await open("/#/");
      await login(phone, "7011", "clave-7011");
      await press(phone, /Completa tus datos/);
      await dialog(phone).getByLabel("Nombre completo").fill("Pedro Nava");
      await dialog(phone).getByLabel("Celular").fill("4421237011");
      await dialog(phone).getByLabel("Departamento").selectOption({ label: "Logística" });
      await press(dialog(phone), "Guardar");
      await phone.locator("dialog").waitFor({ state: "detached" });
      assert.equal(await phone.getByText("Completa tus datos").count(), 0);
      await reload(owner);
      await see(owner.locator(".account", { hasText: "7011" }).getByText("Pedro Nava"));
      await phone.context().close();
    });

    await t.test("aviso para todos: sale en el calendario, se abre solo una vez y se cuenta quién lo leyó", async () => {
      await go(owner, "#/admin/owner/avisos");
      await press(owner, "Nuevo aviso");
      await press(dialog(owner), "Evento");
      await press(dialog(owner), "Publicar aviso");
      await see(dialog(owner).getByText("Elige la fecha."));
      await dialog(owner).getByLabel("Fecha", { exact: true }).fill(dayAfter(1));
      await press(dialog(owner), "Publicar aviso");
      await see(dialog(owner).getByText("Escribe el título en español o en coreano."));
      await dialog(owner).getByLabel("Título en español").fill("Posada de la planta");
      await dialog(owner).getByLabel("Título en coreano").fill("포사다 행사");
      await dialog(owner).getByLabel("Hora (opcional)").fill("18:00");
      await dialog(owner).getByLabel("Lugar (opcional)").fill("Comedor norte");
      await dialog(owner).getByLabel("Abrir solo al entrar a la página").check();
      await dialog(owner).getByLabel("Pedir que confirmen que lo leyeron").check();
      await press(dialog(owner), "Publicar aviso");
      await see(owner.getByText("Aviso publicado"));
      await press(owner, "Nuevo aviso");
      await press(dialog(owner), "Descanso");
      await dialog(owner).getByLabel("Fecha", { exact: true }).fill(dayAfter(2));
      await dialog(owner).getByLabel("Título en español (opcional)").fill("Descanso de fin de año");
      assert.equal(await dialog(owner).getByLabel("Ese día tampoco hay camiones").isChecked(), true);
      await press(dialog(owner), "Publicar aviso");
      await see(owner.locator(".publications li", { hasText: "Descanso de fin de año" }));

      await go(worker, "#/");
      await reload(worker);
      await see(popOf(worker, "Posada de la planta").getByText(/18:00, Comedor norte/));
      await closePop(worker);
      await reload(worker);
      await see(worker.locator(".agenda li", { hasText: "Posada de la planta" }).getByText("[Evento]"));
      await see(worker.locator(".agenda li", { hasText: "Descanso de fin de año" }).getByText("Sin camiones"));
      assert.equal(await worker.locator(".pop").count(), 0, "ya cerrada, no vuelve a salir");
      await worker.locator(".agenda a", { hasText: "Posada de la planta" }).click();
      await press(worker, "Enterado");
      await see(worker.getByText("Confirmaste que lo leíste"));
      await press(owner, "Ver confirmaciones");
      await see(owner.locator(".tally > div", { hasText: "Confirmaron que lo leyeron" }).getByText("1 (100 %)"));
      await go(worker, "#/calendario");
      const month = dayAfter(1).slice(0, 7) !== dayAfter(0).slice(0, 7);
      if (month) await press(worker, "Mes siguiente");
      await worker.locator(".month .day", { hasText: "Evento" }).first().click();
      await see(worker.locator(".agenda li", { hasText: "Posada de la planta" }));
      await go(employee, "#/");
      await reload(employee);
      await closePop(employee);
    });

    const extraDay = dayAfter(5); // el día de tiempo extra
    const dayButton = async (scope, day) => { // el calendario puede abrir ya en el mes del día que se busca
      const found = scope.locator(".month").getByRole("button", { name: new RegExp(`^${dayTitle(day, dayAfter(0))}(:|\\d|$)`) });
      await see(scope.locator(".month"));
      if (!(await found.count())) await press(scope, "Mes siguiente");
      return found;
    };
    await t.test("tiempo extra: el propietario abre el día en el calendario y cada quien se inscribe desde el suyo", async () => {
      await go(owner, "#/admin/owner/extra");
      await press(owner, "Abrir días");
      await press(dialog(owner), "Publicar en el calendario");
      await see(dialog(owner).getByText("Elige qué departamento abre el tiempo extra."));
      await press(dialog(owner), "Manufactura");
      await press(dialog(owner), "Publicar en el calendario");
      await see(dialog(owner).getByText("Toca en el calendario los días de tiempo extra."));
      await (await dayButton(dialog(owner), extraDay)).click();
      await dialog(owner).getByLabel(/Personas que se necesitan/).fill("3");
      await press(dialog(owner), "Logística"); // con dos, avisa que comparten la lista
      await see(dialog(owner).getByText(/llevan una sola lista/));
      await press(dialog(owner), "Logística");
      await dialog(owner).getByLabel(/Texto en español/).fill("Línea 2.");
      await checkAccessibility(owner, "abrir días");
      await press(dialog(owner), "Publicar en el calendario");
      await see(owner.getByText("Día publicado en el calendario"));
      const published = owner.locator(".publications li", { hasText: "08:00 a 16:00" });
      await see(published.getByText("0 inscritos, se necesitan 3"));
      await see(published.locator("strong", { hasText: "Manufactura" })); // qué departamento lo abrió

      await go(worker, "#/extra");
      await reload(worker);
      const row = (page) => page.locator(".agenda li", { hasText: "08:00 a 16:00" });
      await (await dayButton(worker, extraDay)).click();
      await see(row(worker).getByText("Línea 2."));
      await see(row(worker).locator("strong", { hasText: "Manufactura" }));
      await press(row(worker), /^Inscribirme/);
      await press(dialog(worker), "Inscribirme");
      await see(dialog(worker).getByText("Elige si necesitas camión."));
      await press(dialog(worker), "No");
      await press(dialog(worker), "Inscribirme");
      await see(worker.getByText(/^Inscripción guardada: /));
      await see(row(worker).getByText(/^1 inscrito/));

      await go(employee, "#/extra");
      await reload(employee);
      await press(row(employee), /^Inscribirme/);
      await press(dialog(employee), "Sí");
      await dialog(employee).getByLabel("Ruta").selectOption({ label: "Ruta 1 Centro, Turno 1" });
      await dialog(employee).getByLabel("Parada").selectOption({ index: 1 });
      await press(dialog(employee), "Inscribirme");
      await see(row(employee).getByText(/^2 inscritos/));
      await press(row(employee), /^Inscrito el/);
      await press(dialog(employee), "Cancelar mi inscripción");
      await see(row(employee).getByText(/^1 inscrito,/));
      await press(row(employee), /^Inscribirme/); // cambió de opinión otra vez
      await press(dialog(employee), "No");
      await press(dialog(employee), "Inscribirme");
      await see(row(employee).getByText(/^2 inscritos/));

      const second = await open("/#/extra"); // otro teléfono de la misma persona: ya sabe que se inscribió
      await login(second, "451", "clave-0451");
      await see(row(second).getByRole("button", { name: /^Inscrito el/ }));
      await second.context().close();

      const change = async (start) => {
        await press(owner, /^Editar el/);
        await dialog(owner).getByLabel("Empieza").fill(start);
        await press(dialog(owner), "Guardar");
        await see(owner.getByText("Cambios guardados"));
        await dialog(owner).waitFor({ state: "detached" });
      };
      await press(owner, /^Editar el/);
      await see(dialog(owner).getByText("Ya hay inscritos. Para cambiar la fecha, cancela este día y abre otro."));
      assert.equal(await dialog(owner).getByRole("button", { name: "Mes siguiente" }).count(), 0, "se inscribieron para ese día, no para otro");
      await press(dialog(owner), "Cerrar");
      await change("07:00"); // a quien ya se inscribió se le avisa en una ventana
      await comeBack(employee, 1);
      const pop = popOf(employee, "Cambió el horario de tu tiempo extra");
      await see(pop.getByText(/07:00 a 16:00/));
      await closePop(employee);
      await pop.waitFor({ state: "detached" });
      await reload(employee);
      await see(row(employee).or(employee.locator(".agenda li", { hasText: "07:00 a 16:00" })));
      assert.equal(await employee.locator(".pop").count(), 0, "una sola vez");
      await press(owner, /^Cancelar el/);
      await press(dialog(owner), "Cancelar el día");
      await see(owner.locator(".publications .badge", { hasText: "Cancelado" }));
      await comeBack(employee, 1);
      await see(popOf(employee, "Se canceló tu tiempo extra"));
      await checkAccessibility(employee, "aviso de tiempo extra cancelado");
      await closePop(employee);
      await press(owner, /^Reactivar el/);
      await press(dialog(owner), "Reactivar");
      await owner.locator(".publications .badge", { hasText: "Cancelado" }).waitFor({ state: "detached" });
      await change("08:00");
      await comeBack(employee, 1);
      await see(popOf(employee, "Sí habrá tiempo extra").getByText(/08:00 a 16:00/));
      await closePop(employee);

      const other = await open("/"); // es de otro departamento: el día no ocupa lugar en su inicio, pero sí está en el calendario
      await login(other, "7002", "clave-7002");
      for (let i = 0; i < 2; i++) await closePop(other); // lo que ya le contestaron y el aviso de la posada
      await see(other.getByRole("link", { name: /^Ver los \d+ avisos/ }));
      assert.equal(await row(other).count(), 0);
      await go(other, "#/calendario");
      await (await dayButton(other, extraDay)).click();
      await see(row(other).locator("strong", { hasText: "Manufactura" }));
      await go(other, "#/extra");
      await see(other.getByRole("heading", { name: "De otros departamentos" }));
      await see(other.locator(".mark.extra.other")); // más tenue que el propio
      assert.equal(await row(other).getByRole("button", { name: /^Inscribirme/ }).count(), 0);
      await press(row(other), /^Ir como apoyo/); // no se le impide: se le pregunta
      await see(dialog(other).getByText("No es de tu departamento (Almacén). Inscríbete solo si vas a apoyar a Manufactura."));
      await checkAccessibility(other, "ir como apoyo");
      await press(dialog(other), "Cancelar");
      await see(row(other).getByRole("button", { name: /^Ir como apoyo/ }));
      const move = async (dept) => {
        await go(owner, "#/admin/owner/empleados");
        await press(owner, "Editar 7002");
        await dialog(owner).getByLabel("Departamento").selectOption({ label: dept });
        await press(dialog(owner), "Guardar");
        await dialog(owner).waitFor({ state: "detached" });
      };
      await move("Manufactura"); // el propietario corrige su departamento y ya se puede inscribir, sin volver a entrar
      await comeBack(other, 11);
      await see(row(other).getByRole("button", { name: /^Inscribirme/ }));
      await move("Almacén");
      await comeBack(other, 11);
      await press(row(other), /^Ir como apoyo/);
      await press(dialog(other), "Sí");
      await dialog(other).getByLabel("Ruta").selectOption({ label: "Ruta 1 Centro, Turno 1" });
      await dialog(other).getByLabel("Parada").selectOption({ label: "06:20 Plaza del Parque" });
      await press(dialog(other), "Inscribirme como apoyo");
      await see(row(other).getByRole("button", { name: /^Inscrito el/ }));
      await see(other.locator(".mark.extra:not(.other)", { hasText: "✓ Extra" }));
      await other.context().close();
    });

    await t.test("el propietario ve quién se inscribió, de qué departamento es y quién va de apoyo", async () => {
      await go(owner, "#/admin/owner/extra");
      await press(owner, "Abrir días"); // el mismo día, otro departamento: cada uno con su lista
      await press(dialog(owner), "Almacén");
      await (await dayButton(dialog(owner), extraDay)).click();
      await dialog(owner).getByLabel("Empieza").fill("17:00");
      await dialog(owner).getByLabel("Termina").fill("21:00");
      await press(dialog(owner), "Publicar en el calendario");
      await see(owner.getByText("Día publicado en el calendario"));
      await reload(owner);
      await see(owner.locator(".publications li", { hasText: "17:00 a 21:00" }).getByText("0 inscritos"));
      await reload(worker); // a quien ya tiene ese día se le recuerda antes de inscribirse en otro
      await press(worker.locator(".agenda li", { hasText: "17:00 a 21:00" }), /^Ir como apoyo/);
      await see(dialog(worker).getByText("Ya estás inscrito ese día: Manufactura, 08:00 a 16:00"));
      await press(dialog(worker), "Cancelar");
      const event = owner.locator(".publications li", { hasText: "08:00 a 16:00" });
      await see(event.getByText("3 inscritos, se necesitan 3"));
      await see(event.locator(".from", { hasText: "Manufactura 2" }));
      await see(event.locator(".from", { hasText: "Almacén 1 (apoyo)" }));
      await event.getByRole("link", { name: /^Ver lista del/ }).click();
      await see(owner.locator(".stat", { hasText: "Apoyo de otros departamentos" }).locator(".stat-value").getByText("1"));
      const eva = owner.locator(".people tr", { hasText: "Eva Paz" });
      await see(eva.getByText("Almacén"));
      await see(eva.locator(".badge", { hasText: "Apoyo" }));
      assert.equal(await owner.locator(".people .badge", { hasText: "Apoyo" }).count(), 1);
      await owner.getByLabel("Departamento").selectOption({ label: "Apoyo de otros departamentos (1)" });
      assert.equal(await owner.locator(".people tbody tr").count(), 1);
      await owner.getByLabel("Departamento").selectOption({ label: "Todos" });
      assert.equal(await owner.locator(".people tbody tr").count(), 3);
      await go(owner, "#/admin/owner/resumen");
      const card = owner.locator(".chart", { has: owner.getByRole("heading", { name: "Tiempo extra: quién va, por departamento" }) });
      await see(card.locator(".headline strong", { hasText: "3" }));
      await see(card.locator("details", { hasText: "Manufactura" }).locator(".bars > div", { hasText: "Almacén" }).getByText("apoyo"));
      await card.locator("details", { hasText: "Manufactura" }).getByRole("link", { name: /^Ver lista/ }).click();
      await see(owner.locator(".people tr", { hasText: "Eva Paz" }));
    });

    await t.test("traslado: la lista y el archivo traen el camión que pidió cada quien y su domicilio, que escribe el propietario", async () => {
      const person = (name) => owner.locator(".people tr", { hasText: name });
      const stop = (name) => owner.locator(".by-stop tr", { hasText: name }).locator(".num");
      await see(person("Eva Paz").locator(".trip").first().getByText("06:20 Plaza del Parque")); // lo pidió al inscribirse
      await see(person("Eva Paz").getByText("Ruta 1 Centro, Turno 1"));
      await see(person("Ana Ruiz").getByText("05:45 Alameda Hidalgo")); // su camión de todas las semanas también pasa ese día
      await see(person("Ana Ruiz").getByText("Todas las semanas"));
      assert.deepEqual([await stop("Alameda Hidalgo").innerText(), await stop("Plaza del Parque").innerText(), await stop("No van en camión").innerText()], ["1", "1", "1"]);
      await owner.getByLabel("Camión").selectOption({ label: "No van en camión (1)" });
      assert.equal(await owner.locator(".people tbody tr").count(), 1);
      await press(person("Marta Lima"), "Domicilio de Marta Lima");
      await dialog(owner).getByLabel("Domicilio").fill("  Calle Pino 14,\n Col. Centro  ");
      await checkAccessibility(owner, "escribir domicilio");
      await press(dialog(owner), "Guardar");
      await see(owner.getByText("Domicilio guardado"));
      await see(person("Marta Lima").getByText("Calle Pino 14, Col. Centro"));
      const file = await openExcel(owner, () => press(owner, "Descargar para Excel"));
      assert.equal(file.name, `semex-tiempo-extra-${extraDay}.xlsx`);
      const line = (name) => { const row = file.rows("Lista de inscritos").find((each) => each.Nombre === name); return [row.Fecha, row["Número de empleado"], row.Departamento, row["Apoyo de otro departamento"], row["Camión"], row.Ruta, row.Hora, row.Parada, row.Domicilio]; };
      assert.deepEqual(line("Eva Paz"), [extraDay, "7002", "Almacén", "Sí", "Lo pidió para ese día", "Ruta 1 Centro, Turno 1", "06:20", "Plaza del Parque", ""]);
      assert.deepEqual(line("Ana Ruiz"), [extraDay, "451", "Manufactura", "No", "Todas las semanas", "Ruta 1 Centro, Turno 1", "05:45", "Alameda Hidalgo", ""]);
      assert.deepEqual(line("Marta Lima"), [extraDay, "7010", "Manufactura", "No", "No lo pidió", "", "", "", "Calle Pino 14, Col. Centro"]);
      const [marta] = file.rows("Lista de inscritos").filter((each) => each.Nombre === "Marta Lima");
      assert.match(`${marta["Se inscribió"]} ${marta.Celular}`, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2} 442 123 7010$/);
      await go(owner, "#/admin/owner/extra"); // y varios días en un solo archivo
      const { name, rows } = await excel(owner, [dayAfter(0), dayAfter(10)]);
      assert.equal(name, `semex-tiempo-extra-${dayAfter(0)}_${dayAfter(10)}.xlsx`);
      assert.deepEqual(rows("Totales por día").map((row) => [row.Fecha, row.Horario, row["Tiempo extra de"], row.Inscritos, row["Apoyo de otros departamentos"]]), [[extraDay, "08:00 ~ 16:00", "Manufactura", 3, 1], [extraDay, "17:00 ~ 21:00", "Almacén", 0, 0]]);
      assert.deepEqual(rows("Lista de inscritos").map((row) => [row.Nombre, row.Parada]), [["Ana Ruiz", "Alameda Hidalgo"], ["Marta Lima", ""], ["Eva Paz", "Plaza del Parque"]]);
      await go(owner, "#/admin/owner/empleados"); // también se ve y se corrige en su ficha
      await owner.getByLabel("Buscar").fill("calle pino");
      await see(owner.locator(".account", { hasText: "Marta Lima" }).getByText("Calle Pino 14, Col. Centro"));
      assert.equal(await owner.locator(".account").count(), 1);
      await owner.getByLabel("Buscar").fill("");
      await press(owner, "Editar 7010");
      await dialog(owner).getByLabel("Domicilio (opcional)").fill("Calle Encino 8, Col. Centro");
      await press(dialog(owner), "Guardar");
      await dialog(owner).waitFor({ state: "detached" });
      await see(owner.locator(".account", { hasText: "Marta Lima" }).getByText("Calle Encino 8, Col. Centro"));
      await owner.getByLabel("Cuenta").selectOption({ label: "Sin domicilio" });
      assert.equal(await owner.locator(".account", { hasText: "Marta Lima" }).count(), 0);
      await owner.getByLabel("Cuenta").selectOption({ label: "Todos" });
      // Transporte baja la lista del día con todas las rutas
      await go(bus, "#/admin/transporte/pasajeros");
      await reload(bus);
      for (let i = 0; i < 5; i++) await press(bus, "Día siguiente");
      const riders = await excel(bus); // propone el día que se está viendo
      assert.equal(riders.name, `semex-pasajeros-${extraDay}.xlsx`);
      assert.deepEqual(riders.rows("Pasajeros").map((row) => [row.Fecha, row.Ruta, row.Hora, row.Parada, row["Número de empleado"], row.Nombre, row["Camión"]]), [
        [extraDay, "Ruta 1 Centro, Turno 1", "05:45", "Alameda Hidalgo", "451", "Ana Ruiz", "Todas las semanas"], [extraDay, "Ruta 1 Centro, Turno 1", "06:20", "Plaza del Parque", "7002", "Eva Paz", "Lo pidió para ese día"],
      ]);
      await reload(bus);
    });

    await t.test("RH ve cuántos se inscribieron por departamento y lo compara con quien trabajó", async () => {
      await go(owner, "#/admin/owner/accesos");
      await press(owner.locator(".settings-list li", { hasText: "Recursos Humanos" }), "Dar acceso");
      await dialog(owner).getByLabel("Contraseña nueva").fill("personal-2027");
      await press(dialog(owner), "Guardar contraseña");
      await press(dialog(owner), "Listo");
      hr = await open("/", { mobile: false });
      await enterPanel(hr, "nomina", "personal-2027");
      await see(hr.locator(".panel-title h1", { hasText: "Recursos Humanos" }));
      assert.deepEqual(await hr.locator(".tabs a").allInnerTexts(), ["Tiempo extra"]);
      assert.equal(await button(hr, "Abrir días").count(), 0, "los días los abre el propietario");
      await hr.locator(".publications li", { hasText: "08:00 a 16:00" }).getByRole("link", { name: /^Ver lista del/ }).click();
      const stat = (name) => hr.locator(".stat", { hasText: name }).locator(".stat-value");
      await see(stat("Inscritos").getByText("3"));
      await see(hr.locator(".by-dept tr", { hasText: "Manufactura" }).getByText("2"));
      await see(hr.locator(".people tr", { hasText: "Marta Lima" }).getByText("7010"));
      assert.equal(await hr.getByText(/442 123 7010|Calle Encino|Alameda Hidalgo/).count(), 0, "RH no ve el celular, el domicilio ni el camión");
      await press(hr, "Comparar con asistencia");
      await dialog(hr).getByLabel("Números de empleado").fill("Número\tNombre\n07010\tMarta\n9001\tHugo Mora");
      await see(dialog(hr).getByText("2 personas, 1 de ellas inscritas"));
      await press(dialog(hr), "Guardar asistencia");
      await see(stat("Trabajaron").getByText("2"));
      await see(stat("No llegaron").getByText("2"));
      await see(stat("Sin inscribirse").getByText("1"));
      await press(hr, "No llegaron (2)");
      await see(hr.locator(".people tr", { hasText: "Ana Ruiz" }).getByText("Se inscribió y no llegó"));
      const people = [["Ana Ruiz", "451", "Manufactura", "No", "Se inscribió y no llegó"], ["Marta Lima", "7010", "Manufactura", "No", "Se inscribió y trabajó"], ["Eva Paz", "7002", "Almacén", "Sí", "Se inscribió y no llegó"], ["Hugo Mora", "9001", "Sin departamento", "No", "Trabajó sin inscribirse"]].sort();
      const check = ({ rows }) => {
        const list = rows("Lista de inscritos");
        assert.deepEqual(list.map((row) => [row.Nombre, row["Número de empleado"], row.Departamento, row["Apoyo de otro departamento"], row.Resultado]).sort(), people);
        for (const title of ["Celular", "Camión", "Ruta", "Parada", "Domicilio"]) assert.ok(!(title in list[0]), `RH no recibe ${title}`);
        return rows("Totales por día").find((row) => row.Horario === "08:00 ~ 16:00");
      };
      check(await openExcel(hr, () => press(hr, "Descargar para Excel")));
      await go(hr, "#/admin/nomina/extra");
      const totals = check(await excel(hr, [dayAfter(0), dayAfter(10)]));
      assert.deepEqual([totals["Personas que se necesitan"], totals.Inscritos, totals.Trabajaron, totals["No llegaron"], totals["Sin inscribirse"]], [3, 3, 2, 2, 1]);
      assert.equal(await hr.getByRole("button", { name: /^(Borrar|Editar|Cancelar) el/ }).count(), 0, "RH no borra ni cambia los días");
    });

    await t.test("el propietario quita a alguien de la lista y esa persona se entera", async () => {
      await go(owner, "#/admin/owner/extra");
      await owner.locator(".publications li", { hasText: "08:00 a 16:00" }).getByRole("link", { name: /^Ver lista del/ }).click();
      await press(owner, "Quitar a Marta Lima");
      await see(owner.getByText("7010 ya no está en la lista"));
      await comeBack(worker, 11);
      await see(popOf(worker, "Ya no estás en la lista de tiempo extra"));
      await closePop(worker);
      await see(worker.locator(".agenda li", { hasText: "08:00 a 16:00" }).getByRole("button", { name: /^Inscribirme/ }));
    });

    await t.test("borrar un día: desaparece de la lista y del calendario, quien se inscribió se entera y transporte ya no lo espera", async () => {
      const day = dayAfter(6);
      const publish = async (start, end) => {
        await press(owner, "Abrir días");
        await press(dialog(owner), "Manufactura");
        await (await dayButton(dialog(owner), day)).click();
        await dialog(owner).getByLabel("Empieza").fill(start);
        await dialog(owner).getByLabel("Termina").fill(end);
        await press(dialog(owner), "Publicar en el calendario");
        await dialog(owner).waitFor({ state: "detached" });
        await see(owner.locator(".publications li", { hasText: `${start} a ${end}` }));
      };
      await go(owner, "#/admin/owner/extra");
      await publish("06:00", "14:00");
      await publish("14:00", "22:00"); // a este nadie se inscribe
      const [published, empty] = ["06:00 a 14:00", "14:00 a 22:00"].map((hours) => owner.locator(".publications li", { hasText: hours }));
      const row = employee.locator(".agenda li", { hasText: "06:00 a 14:00" });
      await go(employee, "#/extra");
      await reload(employee);
      await press(row, /^Inscribirme/);
      await press(dialog(employee), "Sí");
      await dialog(employee).getByLabel("Ruta").selectOption({ label: "Ruta 1 Centro, Turno 1" });
      await dialog(employee).getByLabel("Parada").selectOption({ index: 1 });
      await press(dialog(employee), "Inscribirme");
      await see(row.getByRole("button", { name: /^Inscrito el/ }));
      const rides = () => database.list("bus", { where: ["when", "EQUAL", day] });
      assert.equal((await rides()).length, 1);

      await press(published, /^Borrar el/);
      await see(dialog(owner).getByText(/Hay 1 inscrito\. Se borran la lista y el camión que pidieron para ese día\. A los inscritos les aparece que se canceló\. No se puede deshacer\./));
      await checkAccessibility(owner, "borrar un día");
      await press(dialog(owner), "Cerrar"); // se arrepiente: todo sigue igual
      await see(published);
      await press(published, /^Borrar el/);
      await press(dialog(owner), "Borrar");
      await see(owner.getByText("Día borrado"));
      await published.waitFor({ state: "detached" });
      assert.equal((await rides()).length, 0);
      await press(empty, /^Cancelar el/); // uno cancelado también se quita
      await press(dialog(owner), "Cancelar el día");
      await see(empty.getByText("Cancelado"));
      await press(empty, /^Borrar el/);
      await see(dialog(owner).getByText("Desaparece de esta lista y del calendario de los empleados. No se puede deshacer."));
      await press(dialog(owner), "Borrar");
      await empty.waitFor({ state: "detached" });
      await see(owner.locator(".publications li", { hasText: "08:00 a 16:00" })); // los demás días siguen ahí

      await comeBack(employee, 11);
      await see(popOf(employee, "Se canceló tu tiempo extra").getByText(/06:00 a 14:00/));
      await closePop(employee);
      await row.waitFor({ state: "detached" });
      await go(employee, "#/calendario");
      const cell = await dayButton(employee, day);
      assert.equal(await cell.locator(".mark.extra").count(), 0, "el calendario queda limpio");
      await reload(employee);
      await see(employee.locator(".month"));
      assert.equal(await employee.locator(".pop").count(), 0, "se le avisa una sola vez");

      const boss = device(); // un día que ya pasó, con su asistencia
      await boss.signInAdmin("owner", OWNER_PASSWORD);
      const [past] = await boss.saveExtra([{ day: dayAfter(-1), start: "07:00", end: "15:00", need: 0, depts: [], text: "", textKo: "", closes: Date.now() - 2 * 86_400_000, bus: false }]);
      await boss.joinExtraFor("451", past, "yes");
      await boss.saveWorked(past, [{ number: "451", name: "" }]);
      await reload(owner);
      if (dayAfter(-1).slice(0, 7) !== dayAfter(0).slice(0, 7)) await press(owner, "Mes anterior");
      const old = owner.locator(".rows li", { hasText: "07:00 a 15:00" });
      await see(old.getByText("Asistencia registrada"));
      await press(old, /^Borrar el/);
      await see(dialog(owner).getByText(/Se borran la lista de inscritos y la asistencia registrada/));
      await press(dialog(owner), "Borrar");
      await old.waitFor({ state: "detached" });
      assert.deepEqual([await boss.readExtra(past), (await database.list(`extra/${past}/people`)).length], [null, 0]);
      await comeBack(employee, 11);
      await settle(employee);
      assert.equal(await employee.locator(".pop").count(), 0, "de un día que ya pasó no se avisa");
      await go(employee, "#/");
    });

    await t.test("camión: la persona avisa el día que no sube, transporte llama a quien no llegó y puede permitirle elegir otra parada", async () => {
      await go(employee, "#/a/transporte");
      const mine = employee.locator(".block", { hasText: "Mi camión" });
      await see(mine.getByText("Ruta 1 Centro, Turno 1"));
      await see(mine.locator(".chip", { hasText: "sin camión" })); // el descanso de pasado mañana no hay camiones
      await mine.locator(".chip").nth(1).click();
      await see(employee.getByText("Avisado: ese día no subes"));
      await see(mine.locator(".chip").nth(1).getByText(/no subo/));

      await go(bus, "#/admin/transporte/pasajeros");
      await reload(bus);
      const route = bus.locator(".publications > li", { hasText: "Ruta 1 Centro, Turno 1" });
      await see(route.getByText(/1 inscrito/));
      await press(route, "Ver lista de Ruta 1 Centro, Turno 1");
      await see(route.locator(".check", { hasText: "Ana Ruiz" }));
      await press(route, "Guardar quién subió"); // nadie la marcó: no subió
      await see(route.getByRole("heading", { name: "No subieron: 1" }));
      assert.equal(await route.getByRole("link", { name: "Llamar a Ana Ruiz" }).getAttribute("href"), "tel:+524421110451");
      assert.match(await route.getByRole("link", { name: "WhatsApp a Ana Ruiz" }).getAttribute("href"), /^https:\/\/wa\.me\/524421110451\?text=Hola/);
      await route.getByLabel("Motivo de Ana Ruiz").selectOption({ label: "Enfermedad" });
      await see(bus.getByText("Lista guardada"));
      await checkAccessibility(bus, "pasajeros");
      const { rows } = await excel(bus, "Este mes");
      assert.deepEqual(rows("No subieron").map((each) => [each.Fecha, each.Ruta, each["Número de empleado"], each.Nombre, each.Motivo]), [[dayAfter(0), "Ruta 1 Centro, Turno 1", "451", "Ana Ruiz", "Enfermedad"]]);
      const [first] = rows("Pasajeros");
      assert.deepEqual([first.Fecha, first.Nombre, first["¿Subió?"], first.Motivo], [dayAfter(0), "Ana Ruiz", "No", "Enfermedad"], "antes de inscribirse no iba");
      await press(bus, "Día siguiente"); // la lista sigue abierta y muestra la de ese día
      await see(route.getByText("Nadie inscrito para ese día"));
      await see(route.getByText("Avisaron que no suben: Ana Ruiz"));
      // Se equivocó de parada: transporte le permite elegir otra, una vez más
      const release = async () => {
        await route.locator("details.avoid").evaluate((list) => { list.open = true; });
        await press(route, "Permitir otra parada a Ana Ruiz");
        await see(route.getByText("Ya puede elegir otra"));
        await reload(employee);
        await see(mine.getByText(/Transporte te permite elegir otra parada/));
      };
      const choose = async (stop) => { await press(employee, stop); await press(dialog(employee), "Elegir esta parada"); await see(employee.locator(".line li", { hasText: stop }).getByText("Mi parada")); };
      await release();
      await choose("Plaza del Parque");
      await press(employee, "Alameda Hidalgo");
      await see(dialog(employee).getByRole("heading", { name: "Ya elegiste tu parada" }));
      await press(dialog(employee), "Listo");
      await press(route, "Actualizar");
      await release();
      await choose("Alameda Hidalgo");
      await see(mine.locator(".chip").nth(1).getByText(/no subo/)); // lo que ya había avisado no se pierde
      // Deja su lugar y vuelve: sigue siendo la misma parada
      await press(mine, "Ya no lo necesito");
      await press(dialog(employee), "Dejar mi lugar");
      await see(mine.getByText(/Tu parada sigue siendo la misma/));
      await press(mine, "Volver a subir");
      for (const day of ["Sáb", "Dom"]) await press(dialog(employee), day); // propone de lunes a viernes
      await press(dialog(employee), "Guardar");
      await see(employee.getByText("Días guardados"));
      await see(mine.getByText("Alameda Hidalgo"));
    });

    await t.test("cambio de horario del camión: una ventana le avisa a quien se inscribió, y si su parada ya no está le pide elegir otra", async () => {
      await go(bus, "#/admin/transporte/publicar");
      const correct = async (label, value) => {
        await press(bus, "Editar Ruta 1 Centro, Turno 1");
        const form = bus.getByRole("form", { name: "Editar Ruta 1 Centro, Turno 1" });
        await form.getByLabel(label).fill(value);
        await press(form, "Guardar");
        await form.waitFor({ state: "detached" });
        await comeBack(employee, 4);
      };
      await correct("Hora de la parada 1", "05:40");
      await see(popOf(employee, "Cambió la hora de tu camión").getByText("Ahora pasa a las 05:40. Antes: 05:45."));
      await checkAccessibility(employee, "aviso de cambio de horario");
      await closePop(employee);
      await reload(employee);
      await see(employee.locator(".block", { hasText: "Mi camión" }).getByText("05:40 Alameda Hidalgo"));
      assert.equal(await employee.locator(".pop").count(), 0, "una sola vez");
      await correct("Nombre de la parada 1", "Alameda Norte");
      await see(popOf(employee, "Cambió tu parada de camión").getByText(/Elige otra para que te esperen/));
      await closePop(employee);
      await see(employee.locator(".block", { hasText: "Mi camión" }).getByText("Esa parada ya no está en la ruta. Toca otra para que te esperen."));
      await correct("Nombre de la parada 1", "Alameda Hidalgo");
      await closePop(employee);
      await correct("Hora de la parada 1", "05:45");
      await closePop(employee);
    });

    await t.test("día sin servicio: transporte lo publica y el empleado lo ve en su calendario y en su ruta", async () => {
      await go(bus, "#/admin/transporte/publicar");
      await press(bus, "Nueva publicación");
      await press(dialog(bus), "Sin servicio");
      await press(dialog(bus), "Ruta 1 Centro, Turno 1");
      await dialog(bus).getByLabel("Motivo").fill("La unidad entra al taller");
      await press(dialog(bus), "Publicar día sin servicio");
      await see(dialog(bus).getByText("Elige el día sin servicio."));
      await dialog(bus).getByLabel("Día sin servicio").fill(dayAfter(0));
      await press(dialog(bus), "Publicar día sin servicio");
      await see(bus.locator(".publications li", { hasText: "La unidad entra al taller" }).getByText("Ruta 1 Centro, Turno 1"));
      await go(employee, "#/");
      await reload(employee);
      await see(employee.locator(".agenda li", { hasText: "La unidad entra al taller" }).getByText("Sin camión"));
      await see(employee.locator(".day.today .mark", { hasText: "Sin bus" }));
      await see(employee.locator(".my-bus").getByText("Hoy no pasa"));
      await go(employee, "#/a/transporte");
      await see(employee.locator(".route-head", { hasText: "Turno 1" }).getByText("Hoy no pasa"));
      assert.equal(await employee.locator(".route-head", { hasText: "Turno 2" }).getByText("Hoy no pasa").count(), 0);
      await press(bus, "Retirar La unidad entra al taller");
      await press(dialog(bus), "Retirar");
      await bus.locator(".publications li", { hasText: "La unidad entra al taller" }).waitFor({ state: "detached" });
    });

    await t.test("comparativo del propietario y eliminación de un comentario", async () => {
      await go(owner, "#/admin/owner/resumen");
      await see(owner.locator(".comparison tr", { hasText: "Comedor" }).getByText("3.7"));
      await press(owner, "Crear reporte");
      const report = dialog(owner).getByLabel("Puedes corregirlo antes de copiarlo");
      await see(report);
      assert.match(await report.inputValue(), /- Comedor: 3\.7 de 5, 3 calificaciones, 1 VOC/);
      assert.match(await report.inputValue(), /Lo que más falló: temperatura \(1\)/);
      await press(dialog(owner), "Cerrar");
      await owner.locator(".comparison").getByRole("link", { name: "Comedor" }).click();
      await owner.getByRole("link", { name: "Opiniones" }).click();
      await press(owner.locator(".opinions li", { hasText: "La sopa llegó fría" }), "Eliminar");
      await press(dialog(owner), "Eliminar");
      await owner.locator(".opinions li", { hasText: "La sopa llegó fría" }).waitFor({ state: "detached" });
      await owner.getByRole("link", { name: "Resumen" }).click();
      await see(owner.locator(".stat", { hasText: "Promedio" }).getByText("4.5"));
      assert.equal(await button(vendor, "Eliminar").count(), 0);
    });

    await t.test("al cambiar la contraseña, el proveedor queda fuera y entra con la nueva", async () => {
      await go(owner, "#/admin/owner/accesos");
      await press(owner.locator(".settings-list li", { hasText: "Comedor" }), "Cambiar");
      await dialog(owner).getByLabel("Contraseña nueva").fill("comedor-nueva-9");
      await press(dialog(owner), "Guardar contraseña");
      await see(dialog(owner).getByText("Contraseña guardada"));
      await press(dialog(owner), "Listo");
      await reload(vendor);
      await see(vendor.getByText("Tu acceso terminó o la contraseña cambió. Vuelve a entrar."));
      await dialog(vendor).getByLabel("Contraseña", { exact: true }).fill(passwords.comedor);
      await press(dialog(vendor), "Entrar");
      await see(dialog(vendor).getByText("Contraseña incorrecta."));
      await dialog(vendor).getByLabel("Contraseña", { exact: true }).fill("comedor-nueva-9");
      await press(dialog(vendor), "Entrar");
      await see(vendor.locator(".stat", { hasText: "Promedio" }));
    });

    await t.test("áreas: ocultar y cambiar de nombre se refleja en la página de los empleados", async () => {
      await go(owner, "#/admin/owner/ajustes");
      await owner.locator(".settings-list li").nth(6).getByLabel("Visible").uncheck();
      await owner.getByLabel("Nombre de Otros servicios").fill("Buzón general");
      await owner.getByLabel("Teléfono de Vigilancia y accesos").fill("442 555 0100");
      await owner.getByLabel("Teléfono del servicio médico").fill("442 555 0111");
      await press(owner, "Guardar áreas");
      await see(owner.getByText("Áreas guardadas"));
      await go(employee, "#/");
      await reload(employee);
      await see(employee.getByText("Buzón general"));
      assert.equal(await employee.locator(".signs a").count(), 7);
      await go(employee, "#/a/vigilancia");
      assert.equal(await employee.getByRole("link", { name: /Llamar/ }).getAttribute("href"), "tel:4425550100");
      assert.equal(await employee.getByRole("link", { name: "Servicio médico" }).getAttribute("href"), "tel:4425550111");
    });

    await t.test("color de la página: el propietario lo elige, los empleados lo ven al abrirla y se puede regresar", async () => {
      const colorOf = (page) => page.evaluate(() => document.documentElement.dataset.design);
      const choose = async (name) => {
        await go(owner, "#/admin/owner/ajustes");
        await press(owner.locator(".colors"), name);
        await see(owner.locator('.colors [aria-pressed="true"]', { hasText: name }));
      };
      assert.deepEqual([await colorOf(owner), await colorOf(employee)], ["azul", "azul"]);
      const tested = [];
      for (const [name, id] of [["Verde", "verde"], ["Vino", "vino"]]) {
        await choose(name);
        await see(owner.getByText("Color guardado. Los empleados lo verán al abrir la página."));
        assert.equal(await colorOf(owner), id);
        await press(owner, "Guardar áreas"); // guardar otra cosa no regresa el color
        await see(owner.getByText("Áreas guardadas"));
        const visitor = await open(); // teléfono nuevo, todavía sin entrar
        await see(visitor.getByLabel("Número de empleado"));
        await go(employee, "#/");
        await reload(employee);
        await see(employee.getByText("Buzón general")); // y elegir el color no borró los nombres de las áreas
        assert.deepEqual([await colorOf(visitor), await colorOf(employee), await colorOf(owner)], [id, id, id]);
        for (const [page, address] of [[visitor, "#/"], [employee, "#/"], [employee, "#/a/comedor"], [employee, "#/a/transporte"], [owner, "#/admin/owner/resumen"], [owner, "#/admin/owner/ajustes"]]) {
          await go(page, address);
          await page.locator(".loading").first().waitFor({ state: "detached" });
          await checkAccessibility(page, `color ${name}, ${address}`);
          tested.push(address);
        }
        await visitor.context().close();
      }
      assert.equal(tested.length, 12);
      await choose("Azul");
      assert.equal(await colorOf(owner), "azul");
    });

    await t.test("página que quedó abierta: al volver trae lo nuevo, después de una hora también la versión nueva, y no borra lo que se escribía", async () => {
      const isSamePage = () => employee.evaluate(() => globalThis.notReloaded === true);
      await go(employee, "#/buscar");
      await see(employee.getByRole("searchbox"));
      await employee.evaluate(() => { globalThis.notReloaded = true; });
      assert.equal(await employee.evaluate(() => document.documentElement.dataset.design), "vino"); // el propietario ya eligió otro
      await comeBack(employee, 4);
      await see(employee.locator('html[data-design="azul"] .search'));
      assert.equal(await isSamePage(), true);
      await employee.getByRole("searchbox").fill("flan");
      await comeBack(employee, 90);
      await employee.waitForTimeout(600);
      assert.equal(await isSamePage(), true, "con algo escrito no se recarga");
      assert.equal(await employee.getByRole("searchbox").inputValue(), "flan");
      await employee.getByRole("searchbox").fill("");
      await employee.context().setOffline(true);
      await comeBack(employee, 90);
      await employee.waitForTimeout(600);
      assert.equal(await isSamePage(), true, "sin conexión se queda lo que ya se veía");
      await employee.context().setOffline(false);
      await Promise.all([employee.waitForEvent("load"), comeBack(employee, 90)]);
      await see(employee.getByRole("searchbox"));
      assert.equal(await isSamePage(), false);
    });

    await t.test("contraseña nueva: el teléfono anterior sale al enviar y con la nueva conserva su historial", async () => {
      await go(owner, "#/admin/owner/empleados");
      await press(owner, "Editar 451");
      await dialog(owner).getByLabel("Contraseña", { exact: true }).fill("nueva-0451");
      await press(dialog(owner), "Guardar");
      await press(dialog(owner), "Listo");
      await owner.getByLabel("Mostrar contraseñas").check();
      await see(owner.locator(".account", { hasText: "451" }).getByText("nueva-0451"));
      await go(employee, "#/a/limpieza");
      await rate(employee, 4);
      await press(dialog(employee), "Enviar calificación");
      await see(dialog(employee).getByText("Elige qué calificas."));
      await press(dialog(employee), "Baños");
      await press(dialog(employee), "Enviar calificación");
      await see(employee.getByText(/Tu acceso cambió/));
      await login(employee, "451", "clave-0451");
      await see(employee.getByText("El número o la contraseña no coinciden."));
      await login(employee, "451", "nueva-0451");
      for (let i = 0; i < 3; i++) await closePop(employee); // al entrar se vuelve a avisar de lo que ya contestaron: una solicitud y dos visitas
      await employee.locator(".pop").waitFor({ state: "detached" });
      await rate(employee, 4, "Baños");
      await press(dialog(employee), "Enviar calificación");
      await see(dialog(employee).getByText("Tu calificación quedó guardada"));
      await press(dialog(employee), "Listo");
      await go(employee, "#/mis");
      await see(employee.locator(".sent-item", { hasText: "Hay charolas mojadas" }).getByText("Confirmaste que quedó resuelto."));
    });

    await t.test("mi contraseña: la persona la cambia en Mi cuenta, entra con la nueva y Servicios Generales la ve", async () => {
      await go(employee, "#/mis");
      await press(employee, "Cambiar mi contraseña");
      const fill = async (current, next) => { await dialog(employee).getByLabel("Contraseña actual").fill(current); await dialog(employee).getByLabel("Contraseña nueva").fill(next); await press(dialog(employee), "Guardar"); };
      for (const [current, next, message] of [["", "mia-0451", "Escribe tu contraseña actual."], ["nueva-0451", "123456", "Es demasiado fácil de adivinar."], ["nueva-0451", "nueva-0451", "La contraseña nueva es igual a la actual."], ["otra-cosa", "mia-0451", "Contraseña incorrecta."]]) {
        await fill(current, next);
        await see(dialog(employee).getByText(message));
      }
      await checkAccessibility(employee, "cambiar mi contraseña");
      await fill("nueva-0451", "mia-0451");
      await see(employee.getByText("Contraseña cambiada"));
      const other = await open("/#/mis");
      await login(other, "451", "nueva-0451");
      await see(other.getByText("El número o la contraseña no coinciden."));
      await login(other, "451", "mia-0451");
      await see(button(other, "Cambiar mi contraseña"));
      await other.context().close();
      await reload(employee);
      await see(button(employee, "Cambiar mi contraseña")); // este teléfono sigue dentro
      await reload(owner);
      await owner.getByLabel("Mostrar contraseñas").check();
      await see(owner.locator(".account", { hasText: "451" }).getByText("mia-0451"));
    });

    await t.test("baja: al eliminar la cuenta, la persona ya no puede enviar, entrar ni volver a registrarse", async () => {
      const leaver = await open("/#/a/comedor");
      await login(leaver, "7001", "clave-7001");
      await see(leaver.getByRole("heading", { name: "Hoy calificaste 5 de 5" }));
      await press(owner, "Eliminar 7001");
      await press(dialog(owner), "Eliminar");
      await see(owner.getByText("7001 eliminado"));
      await owner.locator(".account", { hasText: "7001" }).waitFor({ state: "detached" });
      await go(leaver, "#/a/limpieza");
      await rate(leaver, 5, "Lobby");
      await press(dialog(leaver), "Enviar calificación");
      await see(leaver.getByText(/Tu acceso cambió/));
      await login(leaver, "7001", "clave-7001");
      await see(leaver.getByText("El número o la contraseña no coinciden."));
      await press(leaver, "Registrarme");
      await signUp(leaver, { name: "Luis Soto", number: "7001", phone: "4421117001", dept: "Logística", password: "otra-7001" });
      await see(leaver.getByText(/Este número ya tiene cuenta o todavía no está en la lista/));
      await owner.locator("details", { hasText: "Dados de baja" }).locator("summary").click();
      await press(owner, "Permitir que 7001 se registre");
      await see(owner.getByText("7001 ya se puede registrar"));
      await press(leaver.locator("form"), "Registrarme");
      await see(button(leaver, "Lobby"));
      await leaver.context().close();
    });

    await t.test("sin conexión: avisa, no pierde lo escrito y al volver se envía una sola vez", async () => {
      await go(employee, "#/a/limpieza");
      await press(employee, /Mandar ánimo/);
      await dialog(employee).getByLabel("O escribe tu mensaje").fill("Todo muy limpio hoy");
      await employee.context().setOffline(true);
      await press(dialog(employee), "Mandar ánimo");
      await see(dialog(employee).getByText(/Sin conexión/));
      await employee.context().setOffline(false);
      await press(dialog(employee), "Mandar ánimo");
      await see(dialog(employee).getByText("El equipo recibirá tu mensaje"));
      await press(dialog(employee), "Listo");
      assert.equal((await database.list("areas/limpieza/cheers")).length, 1);
    });

    await t.test("lista de empleados: se descarga en CSV y el mismo archivo se vuelve a subir, corregido y con una persona más", async () => {
      await go(owner, "#/admin/owner/empleados");
      await reload(owner);
      await see(owner.locator(".account"));
      const [download] = await Promise.all([owner.waitForEvent("download"), press(owner, "Descargar (CSV)")]);
      const text = fs.readFileSync(await download.path(), "utf8");
      assert.match(text, /^\ufeff"Número de empleado","Nombre","Departamento","Celular","Contraseña","Domicilio"\r\n/);
      assert.match(text, /"7010",.*"Calle Encino 8, Col. Centro"/);
      const people = text.trim().split("\r\n").length - 1;
      assert.equal(await owner.locator(".account").count(), people);
      await press(owner, "Subir lista (CSV)");
      const upload = (name, content) => dialog(owner).locator("input[type=file]").setInputFiles({ name, mimeType: "text/csv", buffer: Buffer.from(content) });
      await upload("lista.xlsx", "PK\u0003\u0004");
      await see(dialog(owner).getByText(/Es un libro de Excel/));
      await upload("lista.csv", `${text.replace('"Eva Paz","Almacén"', '"Eva Paz","Logística"')}"7099","Nora Vela","Almacén","4421117099","clave-7099"\r\n`);
      await press(dialog(owner), `Guardar ${people + 1} personas`);
      await see(owner.getByText(`1 cuentas nuevas, 0 por registrarse, 1 corregidas, ${people - 1} sin cambios`));
      await see(owner.locator(".account", { hasText: "7099" }));
      await see(owner.locator(".account", { hasText: "7002" }).getByText("Logística"));
      await press(owner, "Subir lista (CSV)"); // solo números: quedan en la lista y cada quien crea su contraseña
      await upload("numeros.csv", "Número de empleado\r\n7098\r\n7099\r\n");
      await press(dialog(owner), "Guardar 2 personas");
      await see(owner.getByText("0 cuentas nuevas, 1 por registrarse, 0 corregidas, 1 sin cambios"));
      await see(owner.locator(".account", { hasText: "7098" }).getByText("Sin registrarse"));
    });

    await t.test("solo los de la lista: quien no está no se puede registrar", async () => {
      await press(owner, "Solo los de la lista");
      await see(owner.getByText("Solo se registran los números de la lista"));
      const outsider = await open("/#/");
      await press(outsider, "Registrarme");
      const person = { name: "Olga Rey", phone: "4421118888", dept: "Manufactura", password: "olga-8888" };
      await signUp(outsider, { ...person, number: "8888" });
      await see(outsider.getByText(/todavía no está en la lista de Servicios Generales/));
      await signUp(outsider, { ...person, number: "7098" });
      await isHome(outsider);
      await outsider.context().close();
      await reload(owner);
      await see(owner.locator(".account", { hasText: "7098" }).getByText("Manufactura"));
      await press(owner, "Solo el administrador"); // 관리자만: 로그인 화면에서 회원가입이 사라진다
      await see(owner.getByText("Solo tú creas las cuentas"));
      const nadie = await open("/#/");
      await see(nadie.getByText(/Tu cuenta y tu contraseña las crea/));
      assert.equal(await nadie.getByRole("button", { name: "Registrarme" }).count(), 0, "en 'solo el administrador' no hay registro");
      await nadie.context().close();
    });

    await t.test("contraseña inicial: es el número de empleado; la persona decide si la cambia y el propietario la unifica sin tocar la de quien ya eligió la suya", async () => {
      const account = (number) => owner.locator(".account", { hasText: number });
      await press(owner, "Agregar");
      await dialog(owner).getByLabel("Número de empleado").fill("07097");
      await dialog(owner).getByLabel("Nombre").fill("Rosa Mar");
      assert.equal(await dialog(owner).getByLabel("Contraseña", { exact: true }).inputValue(), "");
      await press(dialog(owner), "Guardar");
      await see(dialog(owner).getByText("Contraseña: 7097"));
      await press(dialog(owner), "Listo");
      await see(account("7097").locator(".badge", { hasText: "Su número" }));

      const rosa = await open("/#/");
      await login(rosa, "07097", "07097"); // tal como aparece en su gafete
      const hint = rosa.locator(".strip", { hasText: "Tu contraseña es tu número de empleado" });
      await see(hint);
      await checkAccessibility(rosa, "contraseña inicial");
      await press(hint, "No mostrar más"); // si no quiere cambiarla, no se insiste
      await hint.waitFor({ state: "detached" });
      await reload(rosa);
      await isHome(rosa);
      assert.equal(await hint.count(), 0);
      await go(rosa, "#/mis");
      await see(rosa.locator(".data").getByText("Es tu número de empleado"));
      await press(rosa, "Cambiar mi contraseña");
      await dialog(rosa).getByLabel("Contraseña actual").fill("7097");
      await dialog(rosa).getByLabel("Contraseña nueva").fill("rosa-7097");
      await press(dialog(rosa), "Guardar");
      await see(rosa.getByText("Contraseña cambiada"));
      assert.equal(await rosa.locator(".data").getByText("Es tu número de empleado").count(), 0);
      await rosa.context().close();

      await reload(owner);
      await press(owner, "Poner su número como contraseña");
      await see(dialog(owner).getByText(/Quien ya eligió su propia contraseña la conserva/));
      await press(dialog(owner), "Poner a todos");
      await see(owner.getByText(/ahora entran con su número de empleado/));
      await owner.getByLabel("Mostrar contraseñas").check();
      for (const number of ["7002", "7003", "7099"]) await see(account(number).locator(".badge", { hasText: "Su número" }));
      for (const [number, password] of [["451", "mia-0451"], ["7097", "rosa-7097"], ["7010", "marta-7010"]]) await see(account(number).getByText(password));
      assert.equal(await button(owner, "Poner su número como contraseña").count(), 0, "ya no falta nadie");
      const eva = await open("/#/");
      await login(eva, "7002", "clave-7002");
      await see(eva.getByText("El número o la contraseña no coinciden."));
      await login(eva, "7002", "7002");
      await isHome(eva);
      await eva.context().close();
      await press(owner, "Cualquier número");
      await see(owner.getByText("Cualquier número se puede registrar"));
    });

    await t.test("coreano: un botón cambia toda la página, se recuerda y no queda ninguna frase en español", async () => {
      const place = await employee.evaluate(() => location.hash);
      const written = new Set(); // lo que no está en el diccionario porque lo escribió una persona
      const collect = async (page, hashes) => {
        for (const hash of hashes) {
          await go(page, hash);
          await page.waitForTimeout(350);
          await page.locator(".loading").first().waitFor({ state: "detached" });
          for (const text of await page.evaluate(async () => [...(await import("/js/idioma.js")).missing])) written.add(text);
          const size = page.viewportSize();
          await page.setViewportSize({ width: 320, height: 800 });
          await checkLayout(page, `coreano, ${hash}`);
          await page.setViewportSize(size);
        }
      };
      await go(employee, "#/");
      await press(employee, "한국어");
      await see(employee.getByRole("heading", { name: "이번 주" }));
      await reload(employee);
      await see(employee.getByRole("heading", { name: "이번 주" }));
      assert.deepEqual((await employee.locator(".signs a").allInnerTexts()).map((name) => name.trim().split("\n").at(-1).replace(/[\s\u200b]/g, "")), ["식당", "통근버스", "청소(화장실)", "시설보수", "기숙사", "경비(출입)", "Buzóngeneral"]);
      await see(employee.locator(".agenda li", { hasText: "포사다 행사" }).getByText("[행사]")); // el aviso trae los dos idiomas
      assert.equal(await employee.evaluate(() => document.documentElement.lang), "ko");
      const areas = ["comedor", "transporte", "limpieza", "mantenimiento", "dormitorio", "vigilancia", "mro"];
      await collect(employee, ["#/", ...areas.map((id) => `#/a/${id}`), "#/mis", "#/calendario", "#/extra", "#/buscar"]);
      await go(employee, "#/a/limpieza");
      await press(employee, "락커룸");
      await see(dialog(employee).getByRole("heading", { name: "청소(화장실) 신고" }));
      await press(dialog(employee), "닫기");
      await press(owner, "한국어");
      await collect(owner, [...["resumen", "visitas", "avisos", "extra", "empleados", "accesos", "qr", "ajustes"].map((tab) => `#/admin/owner/${tab}`), "#/admin/transporte/pasajeros", "#/admin/vigilancia/visitas", ...areas.flatMap((id) => ["resumen", "voc", "opiniones", ...(id === "transporte" ? [] : ["vivo"]), "publicar"].map((tab) => `#/admin/${id}/${tab}`)), "#/admin/comedor/platillos", "#/admin/mro/materiales"]);
      for (const hash of ["#/admin/owner/extra", "#/admin/owner/visitas", "#/admin/transporte/pasajeros", "#/admin/comedor/platillos", "#/admin/comedor/resumen"]) {
        await go(owner, hash);
        await press(owner, "엑셀로 내려받기");
        await see(dialog(owner).getByLabel("시작일"));
        await owner.setViewportSize({ width: 320, height: 800 });
        await checkLayout(owner, `periodo en coreano, ${hash}`);
        await owner.setViewportSize({ width: 1280, height: 860 });
        if (!hash.endsWith("comedor/resumen")) await press(dialog(owner), "닫기");
      }
      const korean = await openExcel(owner, () => press(dialog(owner), "내려받기"));
      assert.deepEqual(korean.sheets, ["요약", "일별", "항목별", "별점 의견(코멘트)", "VOC", "응원", "음식"]);
      assert.ok(korean.rows("별점 의견(코멘트)").some((row) => row["의견"].startsWith("=Muy rico") && row["사유"] === "맛" && row["메뉴"] === "멕시코식"), "lo que escribió la persona queda igual");
      await go(owner, "#/admin/owner/extra");
      await owner.getByRole("button", { name: /지우기$/ }).first().click();
      await see(dialog(owner).getByText(/되돌릴 수 없습니다/));
      await press(dialog(owner), "닫기");
      for (const text of await owner.evaluate(async () => [...(await import("/js/idioma.js")).missing])) written.add(text);
      await go(owner, "#/admin/owner/accesos");
      await see(owner.getByRole("heading", { name: "업체별 비밀번호" }));
      await see(owner.locator(".tabs a", { hasText: "업체 권한" }));
      const people = ["Cambio de unidad en la ruta 1", "Buzón general", "Bibimbap", "Enchiladas", "Alameda Hidalgo", "Av. 5 de Febrero y Zaragoza", "Plaza del Parque", "Planta, acceso 1", "Ruta 1 Centro", "Barra 1", "¿Qué postre quieres?", "Flan", "Arroz con leche", "Llaves con llavero rojo", "Auditoría el lunes", "Fuga grande junto al tablero eléctrico", "Almacén"];
      assert.deepEqual([...written].filter((text) => !people.includes(text)), []);
      for (const page of [employee, owner]) { await press(page, "Español"); await see(page.getByRole("button", { name: "한국어" })); }
      await go(employee, "#/");
      await isHome(employee);
      await go(employee, place);
    });

    await t.test("todas las pantallas caben de 320 a 1280 px y cumplen accesibilidad WCAG AA", async () => {
      const screens = [[employee, ["#/", "#/calendario", "#/extra", "#/buscar", "#/a/comedor", "#/a/transporte", "#/a/dormitorio", "#/a/mantenimiento", "#/a/vigilancia", "#/mis"]], [hr, ["#/admin/nomina/extra"]], [vendor, ["#/admin/comedor/resumen", "#/admin/comedor/voc", "#/admin/comedor/opiniones", "#/admin/comedor/vivo", "#/admin/comedor/platillos", "#/admin/comedor/publicar"]],
        [owner, ["#/admin/owner/resumen", "#/admin/owner/visitas", "#/admin/dormitorio/resumen", "#/admin/owner/accesos", "#/admin/owner/avisos", "#/admin/owner/qr", "#/admin/owner/extra", "#/admin/owner/empleados", "#/admin/owner/ajustes", "#/admin/transporte/pasajeros", "#/admin/mro/materiales"]]];
      for (const [page, addresses] of screens) for (const address of addresses) {
        await go(page, address);
        await page.locator(".loading").first().waitFor({ state: "detached" });
        for (const width of [320, 360, 390, 768, 1280]) { await page.setViewportSize({ width, height: 800 }); await checkLayout(page, `${address} a ${width}px`); }
        await checkAccessibility(page, address);
        if (process.env.CAPTURAS && round === 1) await capture(page, address);
      }
      await go(employee, "#/a/transporte");
      await press(employee, /Mandar ánimo/);
      await checkAccessibility(employee, "ventana de ánimo");
      await go(bus, "#/admin/transporte/publicar");
      await press(bus, "Editar Ruta 1 Centro, Turno 1");
      for (const width of [320, 360, 390, 768, 1280]) { await bus.setViewportSize({ width, height: 800 }); await checkLayout(bus, `editar ruta a ${width}px`); }
      await checkAccessibility(bus, "editar ruta");
      if (process.env.CAPTURAS && round === 1) await capture(bus, "editar ruta");
      await checkSaveBar(bus, bus.getByRole("form", { name: "Editar Ruta 1 Centro, Turno 1" }));
    });

    await t.test("Excel de cada servicio: lo que mandan los empleados sale completo, cada cosa en su hoja y con su categoría", async () => {
      const ids = AREA_IDS.filter((id) => id !== "nomina");
      const today = dayAfter(0);
      const boss = device();
      await boss.signInAdmin("owner", OWNER_PASSWORD);
      await boss.savePeople(ids.map((_, i) => ({ number: String(7200 + i), name: `Persona ${i}`, phone: "4421117200", dept: "manufactura", password: `clave-720${i}` })));
      for (const [i, id] of ids.entries()) {
        const { options, menus = [], aspects, topics, zones } = AREAS[id];
        const phone = device();
        await phone.openPortal();
        await phone.signIn(String(7200 + i), `clave-720${i}`);
        await phone.sendRating(id, { stars: 2, option: options.at(-1)?.[0] ?? "", menu: menus.at(-1)?.[0] ?? "", aspect: aspects[1][0], comment: `Comentario de ${id}` });
        await phone.sendVoc(id, { topic: topics[1][0], zone: zones?.[2][0] ?? "", place: "Edificio A, 101", text: `VOC de ${id}`, contact: "", photo: null });
        await phone.sendCheer(id, `Ánimo para ${id}`);
      }
      const page = await open("/#/admin/owner", { mobile: false });
      await dialog(page).getByLabel("Contraseña", { exact: true }).fill(OWNER_PASSWORD);
      await press(dialog(page), "Entrar");
      await see(page.locator(".panel-title h1", { hasText: "Servicios Generales" }));
      for (const id of ids) {
        const { options, menus = [], aspects, topics, zones, services } = AREAS[id];
        await go(page, `#/admin/${id}`);
        await see(page.locator(".stat"));
        const { name, rows } = await excel(page, "Hoy");
        assert.equal(name, `semex-${id}-${today}.xlsx`);
        const [comments, vocs, cheers] = ["Comentarios con estrellas", "VOC", "Ánimos"].map(rows);
        const [comment, voc] = [comments.find((row) => row.Comentario === `Comentario de ${id}`), vocs.find((row) => row.Texto === `VOC de ${id}`)];
        assert.deepEqual([comment?.Fecha, comment?.Estrellas, comment?.Motivo, comment?.Zona ?? comment?.Servicio ?? "", comment?.["Menú"] ?? ""], [today, 2, aspects[1][1], options.at(-1)?.[1] ?? "", menus.at(-1)?.[1] ?? ""], id);
        assert.deepEqual([voc?.Fecha, voc?.[services ? "Servicio que se pide" : "Tema"], voc?.Zona ?? "", voc?.Lugar, voc?.Estado], [today, topics[1][1], zones?.[2][1] ?? "", "Edificio A, 101", "Recibido"], id);
        assert.equal(cheers.filter((row) => row.Fecha === today && row.Texto === `Ánimo para ${id}`).length, 1, id);
        const all = [...comments.map((row) => row.Comentario), ...vocs.map((row) => row.Texto), ...cheers.map((row) => row.Texto)].filter((text) => /^(Comentario de|VOC de|Ánimo para) /.test(text));
        assert.deepEqual(all.sort(), [`Comentario de ${id}`, `VOC de ${id}`, `Ánimo para ${id}`].sort(), `${id}: nada de otro servicio`);
        const facts = Object.fromEntries(rows("Resumen").map(({ Concepto, Valor }) => [Concepto, Valor]));
        assert.deepEqual([facts["Comentarios con estrellas"], facts["VOC recibidos"], facts["Ánimos"]], [comments.length, vocs.length, cheers.length], id);
      }
      await go(page, "#/admin/owner/visitas"); // y las visitas, desde su pestaña
      const { rows } = await excel(page, [dayAfter(-1), dayAfter(30)]); // desde ayer: la vuelta pudo empezar antes de medianoche
      const saved = await database.list("visits");
      assert.ok(saved.length > 0);
      assert.deepEqual(rows("Visitas").map((row) => row["Nombre de quien visita"]).sort(), saved.map(({ data }) => data.name).sort());
      await page.context().close();
    });

    // Al tomar una captura, Playwright agrega un estilo propio y Safari avisa que la página lo bloqueó
    if (process.env.CAPTURAS) errors = errors.filter((message) => !message.includes("Refused to apply a stylesheet"));
    await t.test("ningún error en la consola de los navegadores", () => assert.deepEqual(errors, []));
    await Promise.all(browser.contexts().map((context) => context.close()));
  });
}
