// Seguridad del servidor contra los emuladores oficiales de Firebase. Ejecutar: npm run reglas
// "Directo" quiere decir que alguien se salta la página y escribe a la base de datos con un programa.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { addDays, dayOf, mondayOf, monthOf, newId, ratingTags, slotOf } from "../../web/js/logic.js";
import { SERVER_TIME } from "../../web/js/rest.js";
import { check, deploy, device, intruder, OWNER_PASSWORD, server, start } from "../apoyo.js";

const denied = (work, message) => assert.rejects(work, (error) => ["denied", "exists", "conflict"].includes(error.code), message);
const problem = (code) => (error) => error.code === code;
const bytes = (size) => crypto.getRandomValues(new Uint8Array(Math.min(size, 65536))).length === size ? new Uint8Array(size) : new Uint8Array(size);
const id = () => newId(Date.now(), crypto.getRandomValues(new Uint8Array(16)));
const sha = async (text) => Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))).toString("hex");
const good = { stars: 5, option: "comida", menu: "b", aspect: "sabor", comment: "Muy rico" };
const voc = { topic: "sabor", place: "Barra 2", text: "La sopa estaba fría", contact: "", photo: null };
const post = { kind: "notice", title: "Aviso", text: "Texto", from: "2026-01-01", to: "2099-12-31", urgent: false, shift: "", stops: [] };

let site;
before(async () => { site = await start(["comedor", "transporte"]); });

/** Envío escrito a mano: permite falsificar cualquier parte. */
async function handmade(phone, area, change = {}) {
  const { number, key } = phone.me();
  const day = change.day ?? dayOf(Date.now());
  const item = id();
  const slot = change.slot ?? slotOf(day, "rate", area);
  const receipt = await sha(`${change.key ?? key}|${slot}`);
  const data = { day, ...good, ...change.data };
  return [
    server.create(`receipts/${receipt}`, { key: change.key ?? key, number, slot, item: change.receiptItem ?? item, createdAt: SERVER_TIME }),
    server.create(`areas/${area}/ratings/${item}`, { ...data, tags: change.tags ?? ratingTags(data), receipt, createdAt: SERVER_TIME }),
  ];
}

test("instalación: crea propietario, código y portal, y repetirla conserva el código", async () => {
  assert.deepEqual(JSON.parse(deploy("estado")), { owner: true, code: site.code });
  assert.match(site.code, /^[A-Z0-9]{6}$/);
  assert.throws(() => deploy("crear", "corta"), { status: 2 });
});

test("registro: hace falta el código del QR y cada número se registra una sola vez", async () => {
  const phone = device();
  await assert.rejects(phone.register("777", "482913", "MALO22"), problem("code"));
  await assert.rejects(phone.register("777", "482913", ""), problem("code"));
  assert.equal(await phone.isRegistered("777"), false);
  await phone.register("777", "482913", site.code);
  assert.equal(await phone.isRegistered("777"), true);
  await assert.rejects(device().register("777", "111222", site.code), problem("taken"));
  for (const number of ["0777", "7 77", "a77", "7", "7".repeat(13)]) {
    await denied(intruder.commit([
      server.create(`registered/${encodeURIComponent(number)}`, { createdAt: SERVER_TIME }),
      server.create(`employees/${encodeURIComponent(number)}`, { print: "a".repeat(64), code: site.code, createdAt: SERVER_TIME }),
    ]), number);
  }
});

test("lista de números: cuando está activa, un número inventado no entra", async () => {
  await site.owner.saveRegistration({ code: site.code, rosterOn: true, roster: ["888", "889"] });
  await assert.rejects(device().register("999", "482913", site.code), problem("code"));
  await device().register("888", "482913", site.code);
  await site.owner.saveRegistration({ code: site.code, rosterOn: false, roster: ["888", "889"] });
  await device().register("999", "482913", site.code);
});

test("otro teléfono: con número y NIP vuelve todo el historial; con NIP equivocado no", async () => {
  const phone = await site.employee("2001", "739164");
  await phone.sendRating("comedor", good);
  await phone.sendVoc("comedor", voc);
  const other = device();
  await assert.rejects(other.signIn("2001", "739165"), problem("nip"));
  await assert.rejects(other.signIn("2002", "739164"), problem("nip"));
  await other.signIn("2001", "739164");
  const sent = await other.mySent();
  assert.deepEqual(sent.map(({ kind, area, stars, text }) => [kind, area, stars, text]).sort(), [["rate", "comedor", 5, "Muy rico"], ["voc", "comedor", 0, "La sopa estaba fría"]]);
});

test("un solo envío al día por persona, también desde otro teléfono o en ventana privada", async () => {
  const phone = await site.employee("2100", "739164");
  await phone.sendRating("comedor", good);
  await assert.rejects(phone.sendRating("comedor", { ...good, stars: 1 }), problem("used"));
  const hidden = device();
  await hidden.signIn("2100", "739164");
  await assert.rejects(hidden.sendRating("comedor", { ...good, stars: 1 }), problem("used"));
  await hidden.sendRating("transporte", { stars: 5, option: "entrada", aspect: "", comment: "" }); // otra área sí
  await hidden.sendVoc("comedor", voc);
  await assert.rejects(phone.sendVoc("transporte", { ...voc, topic: "retraso" }), problem("used"), "el VOC es uno al día en total");
  await phone.sendCheer("comedor", "¡Gracias!");
  assert.deepEqual((await phone.mySentToday()).map(({ slot }) => slot.slice(11)).sort(), ["cheer_comedor", "rate_comedor", "rate_transporte", "voc"]);
  await assert.rejects(hidden.sendCheer("comedor", "¡Gracias otra vez!"), problem("used"));
});

test("directo: no se puede calificar de más, en otro día, sin recibo ni con el recibo de otra cosa", async () => {
  const phone = await site.employee("2200");
  const other = await site.employee("2201");
  const today = dayOf(Date.now());
  const yesterday = addDays(today, -1);
  const tomorrow = addDays(today, 1);
  await denied(intruder.commit((await handmade(phone, "comedor")).slice(1)), "sin recibo");
  await denied(intruder.commit(await handmade(phone, "comedor", { receiptItem: id() })), "recibo de otro envío");
  await denied(intruder.commit(await handmade(phone, "comedor", { slot: slotOf(today, "rate", "transporte") })), "recibo de otra área");
  await denied(intruder.commit(await handmade(phone, "comedor", { slot: slotOf(today, "cheer", "comedor") })), "recibo de otro tipo");
  await denied(intruder.commit(await handmade(phone, "comedor", { slot: `${today}_rate_comedor2` })), "recibo inventado");
  await denied(intruder.commit(await handmade(phone, "comedor", { day: yesterday })), "ayer");
  await denied(intruder.commit(await handmade(phone, "comedor", { day: tomorrow })), "mañana");
  await denied(intruder.commit(await handmade(phone, "comedor", { key: "b".repeat(64) })), "llave inventada");
  await denied(intruder.commit(await handmade(phone, "comedor", { key: other.me().key })), "llave de otra persona");
  await denied(intruder.commit(await handmade(phone, "cocina")), "área que no existe");
  await denied(intruder.commit((await handmade(phone, "comedor", { day: tomorrow })).slice(0, 1)), "apartar un recibo de mañana");
  await intruder.commit(await handmade(phone, "comedor")); // escrito a mano, pero correcto: la regla no depende de la página
  await denied(intruder.commit(await handmade(phone, "comedor")), "segunda vez");
});

test("directo: calificaciones con datos imposibles se rechazan", async () => {
  const phone = await site.employee("2300");
  const today = dayOf(Date.now());
  const cases = {
    "cero estrellas": { data: { stars: 0 } }, "seis estrellas": { data: { stars: 6 } }, "estrellas con decimales": { data: { stars: 4.5 } }, "estrellas como texto": { data: { stars: "5" } },
    "mala sin motivo": { data: { stars: 1, aspect: "" } }, "comentario enorme": { data: { comment: "x".repeat(301) } }, "servicio extraño": { data: { option: "Comida 1" } }, "menú extraño": { data: { menu: "Menú 1" } },
    "campo de más": { data: { number: "2300" } }, "etiquetas infladas": { tags: [...ratingTags({ day: today, ...good }), `m${monthOf(today)}|5`] },
    "etiquetas de otro mes": { tags: ratingTags({ day: "2026-01-05", ...good }) }, "sin etiquetas": { tags: [] }, "etiquetas de otro menú": { tags: ratingTags({ day: today, ...good, menu: "a" }) },
  };
  for (const [name, change] of Object.entries(cases)) await denied(intruder.commit(await handmade(phone, "comedor", change)), name);
  await phone.sendRating("comedor", good);
});

test("directo: nadie lee recibos, huellas, códigos ni listas de otras personas", async () => {
  const phone = await site.employee("2400");
  await phone.sendRating("comedor", good);
  const vendor = await site.vendor("comedor");
  for (const [who, name] of [[intruder, "público"], [vendor.direct, "proveedor"], [site.owner.direct, "propietario"]]) {
    for (const path of ["receipts", "employees", "personal"]) await denied(who.list(path), `${name}: ${path}`);
    await denied(who.get("employees/2400"), `${name}: huella`);
  }
  for (const [who, name] of [[intruder, "público"], [vendor.direct, "proveedor"]]) {
    for (const path of ["private/registration", "areas/transporte/ratings/abc", "otra/cosa"]) await denied(who.get(path), `${name}: ${path}`);
    for (const path of ["registered", "access", "areas/transporte/ratings", "areas/transporte/voc", "areas/transporte/cheers", "areas/transporte/notices", "voc_tickets", "admins"]) await denied(who.list(path), `${name}: ${path}`);
    await denied(who.count("areas/transporte/ratings", ["tags", "ARRAY_CONTAINS", "x"]), `${name}: cuentas de otra área`);
  }
  for (const path of ["areas/comedor/ratings", "areas/comedor/voc", "areas/comedor/cheers"]) await denied(intruder.list(path), path);
});

test("anonimato: lo que ve el proveedor no trae número, llave ni nada que una dos envíos de la misma persona", async () => {
  const phone = await site.employee("2500");
  await phone.sendRating("comedor", { ...good, comment: "Prueba 2500" });
  await phone.sendVoc("comedor", voc);
  await phone.sendCheer("comedor", "¡Gracias equipo!");
  const { number, key } = phone.me();
  const docs = [...await server.list("areas/comedor/ratings"), ...await server.list("areas/comedor/voc"), ...await server.list("areas/comedor/cheers")];
  const receipts = docs.map((doc) => doc.data.receipt);
  assert.equal(new Set(receipts).size, receipts.length);
  for (const { data } of docs) {
    const { comment, ...rest } = data;
    assert.ok(!JSON.stringify(rest).includes(key));
    assert.ok(!Object.values(rest).includes(number));
  }
});

test("VOC: foto con límite, respuesta solo del área y sin tocar lo que escribió el empleado", async () => {
  const phone = await site.employee("2600");
  const vendor = await site.vendor("comedor");
  const rival = await site.vendor("transporte");
  await assert.rejects(phone.sendVoc("comedor", { ...voc, photo: bytes(700_001) }));
  const item = await phone.sendVoc("comedor", { ...voc, photo: bytes(650_000) });
  const path = `areas/comedor/voc/${item}`;
  assert.equal((await phone.readVocPhoto("comedor", item)).size, 650_000);
  await denied(intruder.commit([server.create(`${path}/photo/2`, { data: bytes(10) })]), "segunda foto");
  const plain = await (await site.employee("2601")).sendVoc("comedor", voc);
  await denied(intruder.commit([server.create(`areas/comedor/voc/${plain}/photo/1`, { data: bytes(10) })]), "foto en el VOC de otra persona");

  const [seen] = (await vendor.listVoc("comedor", "status", "new")).filter((each) => each.id === item);
  assert.equal(seen.text, voc.text);
  await denied(rival.replyVoc(seen, { status: "done", reply: "No es mi área" }));
  await denied(intruder.commit([server.merge(path, { status: "done", reply: "Intruso", repliedAt: SERVER_TIME, updatedAt: SERVER_TIME })]));
  await denied(vendor.replyVoc(seen, { status: "done", reply: "" }), "cerrar sin respuesta");
  await denied(vendor.replyVoc(seen, { status: "new", reply: "Volver a nuevo" }));
  await denied(vendor.direct.commit([server.merge(path, { text: "Todo perfecto", status: "progress", reply: "Gracias", repliedAt: SERVER_TIME, updatedAt: SERVER_TIME })]), "cambiar el texto");
  await vendor.replyVoc(seen, { status: "progress", reply: "Lo revisamos hoy." });
  const first = await phone.readVoc("comedor", item);
  assert.deepEqual([first.status, first.reply], ["progress", "Lo revisamos hoy."]);
  await denied(vendor.direct.commit([server.merge(path, { status: "done", reply: "Listo", repliedAt: SERVER_TIME, updatedAt: SERVER_TIME })]), "mejorar la hora de respuesta");
  await vendor.replyVoc({ ...seen, ...first }, { status: "done", reply: "Ya quedó." });
  const last = await phone.readVoc("comedor", item);
  assert.deepEqual([last.status, last.reply, last.repliedAt], ["done", "Ya quedó.", first.repliedAt]);
});

test("borrar: el proveedor no puede quitar malas calificaciones; el propietario sí", async () => {
  const phone = await site.employee("2700");
  const item = await phone.sendRating("comedor", { ...good, stars: 1 });
  const vocId = await phone.sendVoc("comedor", { ...voc, photo: bytes(100) });
  const vendor = await site.vendor("comedor");
  await denied(vendor.removeSent("comedor", "ratings", { id: item }));
  await denied(vendor.removeSent("comedor", "voc", { id: vocId, photo: true }));
  await denied(vendor.direct.commit([server.merge(`areas/comedor/ratings/${item}`, { stars: 5 })]), "cambiar estrellas");
  await denied(intruder.commit([server.remove(`areas/comedor/ratings/${item}`)]));
  await site.owner.removeSent("comedor", "ratings", { id: item });
  await site.owner.removeSent("comedor", "voc", { id: vocId, photo: true });
  assert.equal((await server.get(`areas/comedor/voc/${vocId}/photo/1`)).data, null);
  await assert.rejects(phone.sendRating("comedor", good), problem("used"), "borrar el envío no regala otro intento");
});

test("publicar: cada proveedor cambia solo su parte del portal y sus archivos", async () => {
  const vendor = await site.vendor("comedor");
  const page = { bytes: bytes(300_000), w: 1240, h: 1754 };
  await vendor.publish("comedor", { ...post, kind: "menu", title: "Menú" }, { pages: [page], pdf: { name: "menu.pdf", bytes: bytes(2_000_000) } });
  const portal = await device().openPortal();
  const [saved] = portal.comedor.posts;
  assert.equal(saved.title, "Menú");
  assert.equal(saved.pdf.ids.length, 3);
  assert.equal((await device().readFile(saved.pages[0].id)).size, 300_000);

  await denied(vendor.publish("transporte", post));
  await denied(vendor.saveAreas({ comedor: { on: false } }), "ajustes");
  await denied(vendor.direct.commit([server.merge("public/portal", { transporte: { posts: [], wall: [] }, last: "comedor" })]), "disfrazar el área");
  await denied(vendor.direct.commit([server.merge("public/portal", { comedor: { posts: Array(41).fill({ id: "x" }), wall: [] }, last: "comedor" })]), "demasiadas");
  await denied(vendor.direct.commit([server.create(`files/${id()}`, { area: "transporte", type: "image/jpeg", data: bytes(10), createdAt: SERVER_TIME })]), "archivo de otra área");
  await denied(vendor.direct.commit([server.create(`files/${id()}`, { area: "comedor", type: "text/html", data: bytes(10), createdAt: SERVER_TIME })]), "tipo no permitido");
  await denied(vendor.direct.commit([server.create(`files/${id()}`, { area: "comedor", type: "image/jpeg", data: bytes(950_001), createdAt: SERVER_TIME })]), "archivo enorme");
  await denied(intruder.commit([server.create(`files/${id()}`, { area: "comedor", type: "image/jpeg", data: bytes(10), createdAt: SERVER_TIME })]), "público");
  await denied(intruder.commit([server.merge("public/portal", { comedor: { posts: [], wall: [] }, last: "comedor" })]), "público");

  await vendor.removePost("comedor", saved);
  assert.equal((await server.get(`files/${saved.pages[0].id}`)).data, null);
  assert.deepEqual((await device().openPortal()).comedor.posts, []);
});

test("corregir una ruta: cambia horas y paradas sin perder el archivo, y no pisa lo que otra persona acaba de guardar", async () => {
  const bus = await site.vendor("transporte");
  const route = { ...post, kind: "route", title: "Ruta 1", shift: "Turno 1", stops: [{ time: "05:50", name: "Alameda" }, { time: "06:05", name: "Centro" }] };
  const page = { bytes: bytes(1000), w: 100, h: 100 };
  await bus.publish("transporte", route, { pages: [page], pdf: { name: "ruta.pdf", bytes: bytes(1000) } });
  const read = async () => (await device().openPortal()).transporte.posts.find(({ title }) => title.startsWith("Ruta 1"));
  const first = await read();
  const stops = [{ time: "05:55", name: "Alameda Hidalgo" }, { time: "06:05", name: "Centro" }, { time: "06:20", name: "Jurica" }];
  await bus.changePost("transporte", first, { title: "Ruta 1 Centro", stops });
  const second = await read();
  assert.deepEqual([second.id, second.title, second.shift, second.stops, second.pages, second.pdf], [first.id, "Ruta 1 Centro", "Turno 1", stops, first.pages, first.pdf]);
  assert.equal((await device().readFile(first.pages[0].id)).size, 1000);

  await assert.rejects(site.owner.changePost("transporte", first, { title: "Encima" }), problem("changed"), "el propietario tenía abierta la versión anterior");
  assert.equal((await read()).title, "Ruta 1 Centro");
  await denied((await site.vendor("comedor")).changePost("transporte", second, { title: "Ajena" }), "otra área");
  await assert.rejects(device().changePost("transporte", second, { title: "Pública" }), problem("expired"), "sin contraseña");

  await site.owner.changePost("transporte", second, {}, { pages: [page] });
  const third = await read();
  assert.equal(third.pdf, null);
  assert.notEqual(third.pages[0].id, first.pages[0].id);
  assert.deepEqual(await Promise.all([first.pages[0].id, first.pdf.ids[0]].map(async (name) => (await server.get(`files/${name}`)).data)), [null, null], "los archivos cambiados se borran");
  await bus.changePost("transporte", third, {}, {});
  assert.deepEqual((await read()).pages, []);
  const last = await read();
  await bus.removePost("transporte", last);
  await assert.rejects(bus.changePost("transporte", last, { title: "Revivir" }), problem("missing"));
});

test("red cortada justo al publicar o corregir: ni duplica ni deja una ruta sin su archivo", async () => {
  let cut = false;
  let down = 0; // peticiones que tampoco llegan después del corte
  const bus = await site.vendor("transporte", { fetch: async (url, options) => {
    if (!cut && down > 0) { down--; throw new TypeError("network"); }
    const response = await fetch(url, options);
    if (cut && String(url).includes(":commit") && options.body.includes("public/portal")) { cut = false; throw new TypeError("network"); } // se guardó, pero la respuesta no llegó
    return response;
  } });
  const page = { bytes: bytes(1000), w: 100, h: 100 };
  cut = true;
  await bus.publish("transporte", { ...post, kind: "route", title: "Ruta 9" }, { pages: [page] });
  const read = async () => (await device().openPortal()).transporte.posts.filter(({ title }) => title.startsWith("Ruta 9"));
  const [saved, ...others] = await read();
  assert.deepEqual(others, []);
  assert.equal((await device().readFile(saved.pages[0].id)).size, 1000);
  cut = true;
  await bus.changePost("transporte", saved, { title: "Ruta 9 Norte" }, { pages: [page] });
  const [changed] = await read();
  assert.equal(changed.title, "Ruta 9 Norte");
  assert.equal((await device().readFile(changed.pages[0].id)).size, 1000);
  cut = true;
  down = 3; // la comprobación y sus dos reintentos
  await assert.rejects(bus.changePost("transporte", changed, { title: "Ruta 9 Sur" }, { pages: [page] }), problem("offline"));
  const [unsure] = await read();
  assert.equal(unsure.title, "Ruta 9 Sur");
  assert.equal((await device().readFile(unsure.pages[0].id)).size, 1000, "si no se pudo comprobar, no borra un archivo que quizá ya está en uso");
  await bus.removePost("transporte", unsure);
});

test("avisos del propietario: los lee solo el área elegida, que nada más puede marcarlos como leídos", async () => {
  await site.owner.sendNotice(["comedor"], { title: "Auditoría", text: "El lunes a las 10:00" });
  const vendor = await site.vendor("comedor");
  const rival = await site.vendor("transporte");
  const [notice] = await vendor.listNotices("comedor");
  assert.equal(notice.title, "Auditoría");
  await denied(rival.listNotices("comedor"));
  await denied(rival.markRead(notice));
  await denied(vendor.sendNotice(["comedor"], { title: "Falso", text: "" }));
  await denied(vendor.direct.commit([server.merge(`areas/comedor/notices/${notice.id}`, { title: "Cambiado" })]));
  await denied(vendor.removeNotice(notice));
  await vendor.markRead(notice);
  assert.ok((await site.owner.listNotices("comedor"))[0].readAt > 0);
});

test("contraseñas: cada área con la suya; al cambiarla, la sesión anterior termina en el acto", async () => {
  const vendor = await site.vendor("transporte");
  await assert.rejects(device().signInAdmin("transporte", site.passwords.comedor), problem("password"));
  await assert.rejects(device().signInAdmin("limpieza", "cualquiera-1"), problem("closed"));
  await assert.rejects(device().signInAdmin("owner", site.passwords.comedor), problem("password"));
  await denied(vendor.setPassword("transporte", "nueva-clave-1"), "un proveedor no cambia contraseñas");
  await denied(vendor.direct.commit([server.set("access/owner", { account: "x@x.x", uid: vendor.admin().uid, changedAt: SERVER_TIME })]), "hacerse propietario");
  await denied(site.owner.direct.commit([server.set("access/owner", { account: "x@x.x", uid: "a".repeat(20), changedAt: SERVER_TIME })]), "ni el propietario cambia de dueño desde la página");

  assert.equal((await vendor.listRatings("transporte", ["x"])).length, 0);
  await site.owner.setPassword("transporte", "nueva-clave-1");
  await denied(vendor.listRatings("transporte", ["x"]), "sesión anterior");
  assert.equal(await vendor.isAdminValid(), false);
  await assert.rejects(device().signInAdmin("transporte", site.passwords.transporte), problem("password"));
  await device().signInAdmin("transporte", "nueva-clave-1");
  site.passwords.transporte = "nueva-clave-1";

  await site.owner.removePassword("transporte");
  await assert.rejects(device().signInAdmin("transporte", "nueva-clave-1"), problem("closed"));
  await site.owner.setPassword("transporte", "nueva-clave-1");
});

test("contraseña del propietario: se cambia con la actual y se puede reponer desde Cloud Shell", async () => {
  const owner = device();
  await owner.signInAdmin("owner", OWNER_PASSWORD);
  await assert.rejects(owner.changeOwnerPassword("no-es-esta-1", "otra-clave-22"), problem("password"));
  await owner.changeOwnerPassword(OWNER_PASSWORD, "otra-clave-22");
  await owner.readRegistration();
  await assert.rejects(device().signInAdmin("owner", OWNER_PASSWORD), problem("password"));
  deploy("crear", OWNER_PASSWORD);
  await denied(owner.readRegistration(), "la sesión anterior termina");
  await device().signInAdmin("owner", OWNER_PASSWORD);
  await site.owner.signInAdmin("owner", OWNER_PASSWORD);
  assert.equal((await site.owner.readRegistration()).code, site.code);
});

test("NIP olvidado: el propietario libera el número y el teléfono anterior deja de enviar", async () => {
  const phone = await site.employee("2800", "739164");
  await denied((await site.vendor("comedor")).resetNumber("2800"));
  await site.owner.resetNumber("2800");
  await assert.rejects(phone.sendRating("comedor", good), problem("stale"));
  const renewed = device();
  await renewed.register("2800", "555123", site.code);
  await renewed.sendRating("comedor", good);
  assert.ok(await site.owner.countRegistered() > 5);
});

test("reloj del teléfono equivocado: se usa la fecha del servidor", async () => {
  for (const [number, gap] of [["2900", 26 * 3600e3], ["2901", -26 * 3600e3]]) {
    const phone = device({ now: () => Date.now() + gap });
    await phone.openPortal();
    await phone.register(number, "482913", site.code);
    await phone.sendRating("comedor", good);
    assert.equal((await phone.mySent())[0].slot.slice(0, 10), dayOf(Date.now()));
  }
  const late = device({ now: () => Date.now() + 26 * 3600e3 }); // abrió la página ayer y no ha vuelto a cargar
  await late.register("2902", "482913", site.code);
  await late.sendRating("comedor", good);
});

test("red cortada justo al enviar: no se pierde ni se duplica", async () => {
  let cut = false;
  const phone = device({ fetch: async (url, options) => {
    const response = await fetch(url, options);
    if (cut && String(url).includes(":commit")) { cut = false; throw new TypeError("network"); } // se guardó, pero la respuesta no llegó
    return response;
  } });
  await phone.openPortal();
  cut = true;
  await phone.register("2950", "482913", site.code);
  cut = true;
  const item = await phone.sendVoc("comedor", voc);
  assert.equal((await phone.readVoc("comedor", item)).text, voc.text);
  const offline = device({ fetch: async () => { throw new TypeError("network"); } });
  await assert.rejects(offline.openPortal(), problem("offline"));
});

test("semana y mes: el servidor y la página calculan lo mismo", async () => {
  const [{ data }] = await server.list("areas/comedor/voc", { limit: 1 });
  assert.deepEqual([data.week, data.month], [mondayOf(data.day), monthOf(data.day)]);
});

test("prueba real del instalador: pasa, no deja rastro y avisa si algo está mal", async () => {
  const before = await Promise.all(["receipts", "registered", "employees", "personal", "areas/general/ratings"].map((path) => server.count(path)));
  const good = check(OWNER_PASSWORD);
  assert.equal(good.status, 0, good.text);
  assert.equal(good.text.match(/✔/g).length, 9, good.text);
  assert.deepEqual(await Promise.all(["receipts", "registered", "employees", "personal", "areas/general/ratings"].map((path) => server.count(path))), before);
  const bad = check("no-es-la-clave");
  assert.equal(bad.status, 1);
  assert.match(bad.text, /✖.*1차 관리자/);
});
