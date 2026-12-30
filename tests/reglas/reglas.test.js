// Seguridad del servidor contra los emuladores oficiales de Firebase. Ejecutar: npm run reglas
// "Directo" quiere decir que alguien se salta la página y escribe a la base de datos con un programa.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { coverOf } from "../../web/js/libros.js";
import { addDays, dayOf, mondayOf, monthOf, newId, ratingTags, slotOf } from "../../web/js/logic.js";
import { SERVER_TIME } from "../../web/js/rest.js";
import { loginOf } from "../../web/js/backend.js";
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
  const { number, key, login } = phone.me();
  const day = change.day ?? dayOf(Date.now());
  const item = id();
  const slot = change.slot ?? slotOf(day, "rate", area);
  const receipt = await sha(`${change.key ?? key}|${slot}`);
  const data = { day, ...good, ...change.data };
  return [
    server.create(`receipts/${receipt}`, { key: change.key ?? key, login: change.login ?? login, number: change.number ?? number, slot, item: change.receiptItem ?? item, createdAt: SERVER_TIME }),
    server.create(`areas/${area}/ratings/${item}`, { ...data, tags: change.tags ?? ratingTags(data), receipt, createdAt: SERVER_TIME }),
  ];
}

test("instalación: crea propietario y portal", async () => {
  assert.deepEqual(JSON.parse(deploy("estado")), { owner: true });
  assert.throws(() => deploy("crear", "corta"), { status: 2 });
});

test("cuentas: el propietario las crea, valida los datos y repetir la lista no cambia nada; un proveedor no puede", async () => {
  const rows = [{ number: "700", password: "clave-0700" }, { number: "AB12", password: "clave-ab12" }];
  await assert.rejects(device().signIn("700", "clave-0700"), problem("login"));
  assert.deepEqual(await site.owner.savePeople(rows), { created: 2, changed: 0, same: 0, waiting: 0 });
  assert.deepEqual(await site.owner.savePeople([...rows, { number: "701", password: "clave-0701" }]), { created: 1, changed: 0, same: 2, waiting: 0 });
  const phone = device();
  await phone.signIn("700", "clave-0700");
  assert.equal((await site.owner.readAccount("700")).password, "clave-0700", "el propietario ve la contraseña vigente");

  const vendor = await site.vendor("comedor");
  const account = { password: "clave-0999", login: "a".repeat(64), key: "b".repeat(64), changedAt: SERVER_TIME };
  for (const [who, name] of [[intruder, "público"], [vendor.direct, "proveedor"]]) {
    await denied(who.commit([server.set("accounts/999", account)]), `${name}: alta`);
    await denied(who.commit([server.set(`login/${"a".repeat(64)}`, { number: "999", key: "b".repeat(64) })]), `${name}: entrada`);
    await denied(who.commit([server.remove("accounts/700")]), `${name}: baja`);
    await denied(who.commit([server.remove(`login/${phone.me().login}`)]), `${name}: cerrar la entrada`);
  }
  for (const number of ["0777", "7 77", "a77", "7", "7".repeat(13)]) await denied(site.owner.direct.commit([server.set(`accounts/${encodeURIComponent(number)}`, account)]), number);
  await denied(site.owner.direct.commit([server.set("accounts/999", { ...account, password: "corta" })]), "contraseña corta");
});

test("VOC: el propietario sabe quién lo escribió; el proveedor no. De calificaciones y ánimos no lo sabe nadie", async () => {
  const phone = await site.employee("710");
  await phone.sendRating("comedor", good);
  await phone.sendCheer("comedor", "¡Gracias!");
  const item = await phone.sendVoc("comedor", voc);
  const vendor = await site.vendor("comedor");
  const sent = (await vendor.listVoc("comedor", "status", "new")).find(({ id: other }) => other === item);
  assert.equal(await site.owner.readVocAuthor(sent), "710");
  await denied(vendor.readVocAuthor(sent), "proveedor");
  await denied(intruder.get(`receipts/${sent.receipt}`), "público");
  const mine = (await server.list("receipts")).filter(({ data }) => data.number === "710" && !data.slot.endsWith("_voc"));
  assert.equal(mine.length, 2);
  for (const receipt of mine) await denied(site.owner.direct.get(`receipts/${receipt.id}`), receipt.data.slot);
});

test("otro teléfono: con número y contraseña vuelve todo el historial; con otra contraseña no", async () => {
  const phone = await site.employee("2001", "clave-7391");
  await phone.sendRating("comedor", good);
  await phone.sendVoc("comedor", voc);
  const other = device();
  await assert.rejects(other.signIn("2001", "clave-7392"), problem("login"));
  await assert.rejects(other.signIn("2002", "clave-7391"), problem("login"));
  await other.signIn("2001", "clave-7391");
  const sent = await other.mySent();
  assert.deepEqual(sent.map(({ kind, area, stars, text }) => [kind, area, stars, text]).sort(), [["rate", "comedor", 5, "Muy rico"], ["voc", "comedor", 0, "La sopa estaba fría"]]);
});

test("un solo envío al día por persona, también desde otro teléfono o en ventana privada", async () => {
  const phone = await site.employee("2100", "clave-7391");
  await phone.sendRating("comedor", good);
  await assert.rejects(phone.sendRating("comedor", { ...good, stars: 1 }), problem("used"));
  const hidden = device();
  await hidden.signIn("2100", "clave-7391");
  await assert.rejects(hidden.sendRating("comedor", { ...good, stars: 1 }), problem("used"));
  await hidden.sendRating("transporte", { stars: 5, option: "entrada", aspect: "", comment: "" }); // otra área sí
  await hidden.sendVoc("comedor", voc);
  await assert.rejects(phone.sendVoc("transporte", { ...voc, topic: "retraso" }), problem("used"), "el VOC es uno al día en total");
  await phone.sendCheer("comedor", "¡Gracias!");
  assert.deepEqual((await phone.mySentFrom(dayOf(Date.now()))).map(({ slot }) => slot.slice(11)).sort(), ["cheer_comedor", "rate_comedor", "rate_transporte", "voc"]);
  assert.deepEqual([(await phone.mySentFrom(addDays(dayOf(Date.now()), -14))).length, (await phone.mySentFrom(addDays(dayOf(Date.now()), 1))).length], [4, 0]);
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
  await denied(intruder.commit(await handmade(phone, "comedor", { number: "2201" })), "a nombre de otra persona");
  await denied(intruder.commit(await handmade(phone, "comedor", { login: "c".repeat(64) })), "cuenta que no existe");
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

test("directo: nadie lee recibos, contraseñas ni listas de otras personas", async () => {
  const phone = await site.employee("2400");
  await phone.sendRating("comedor", good);
  const vendor = await site.vendor("comedor");
  for (const [who, name] of [[intruder, "público"], [vendor.direct, "proveedor"], [site.owner.direct, "propietario"]]) {
    for (const path of ["receipts", "personal", "login"]) await denied(who.list(path), `${name}: ${path}`);
  }
  for (const [who, name] of [[intruder, "público"], [vendor.direct, "proveedor"]]) {
    for (const path of ["accounts/2400", "private/registration", "areas/transporte/ratings/abc", "otra/cosa"]) await denied(who.get(path), `${name}: ${path}`);
    for (const path of ["accounts", "access", "areas/transporte/ratings", "areas/transporte/voc", "areas/transporte/cheers", "areas/transporte/notices", "voc_tickets", "admins"]) await denied(who.list(path), `${name}: ${path}`);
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

test("archivo de Excel: el panel recibe completo lo que se mandó entre dos fechas, de su área y de nadie más", async () => {
  const today = dayOf(Date.now());
  const add = (day, text) => server.commit([
    server.create(`areas/comedor/ratings/${id()}`, { day, ...good, comment: text, tags: ratingTags({ day, ...good, comment: text }), createdAt: SERVER_TIME }),
    server.create(`areas/comedor/voc/${id()}`, { day, week: mondayOf(day), month: monthOf(day), topic: "sabor", text, status: "new", createdAt: SERVER_TIME }),
    server.create(`areas/comedor/cheers/${id()}`, { day, week: mondayOf(day), month: monthOf(day), text, createdAt: SERVER_TIME }),
  ]);
  for (const day of ["2025-01-31", "2025-02-01", "2025-02-14", "2025-02-28", "2025-03-01", "2025-12-31"]) await add(day, `Del ${day}`);
  await server.commit([server.create(`areas/comedor/ratings/${id()}`, { day: "2025-02-14", ...good, comment: "", tags: ratingTags({ day: "2025-02-14", ...good, comment: "" }), createdAt: SERVER_TIME })]); // sin comentario: se cuenta, pero no va en la lista
  const read = async (who, from, to) => Object.fromEntries(Object.entries(await who.listSent("comedor", { from, to, tags: coverOf(from, to, today) })).map(([kind, rows]) => [kind, rows.map(({ comment, text }) => comment ?? text).sort()]));
  const same = (days) => { const texts = days.map((day) => `Del ${day}`); return { comments: texts, vocs: texts, cheers: texts }; };
  const vendor = await site.vendor("comedor");
  assert.deepEqual(await read(vendor, "2025-02-01", "2025-02-28"), same(["2025-02-01", "2025-02-14", "2025-02-28"]));
  assert.deepEqual(await read(vendor, "2025-01-31", "2025-03-01"), same(["2025-01-31", "2025-02-01", "2025-02-14", "2025-02-28", "2025-03-01"]));
  assert.deepEqual(await read(vendor, "2025-01-01", "2025-12-31"), same(["2025-01-31", "2025-02-01", "2025-02-14", "2025-02-28", "2025-03-01", "2025-12-31"]));
  assert.deepEqual(await read(vendor, "2025-02-14", "2025-02-14"), same(["2025-02-14"]));
  assert.deepEqual(await read(vendor, "2025-04-01", "2025-04-30"), same([]));
  assert.deepEqual(await read(site.owner, "2025-03-01", "2025-03-31"), same(["2025-03-01"]), "el propietario abre cualquier área");

  const phone = await site.employee("2550"); // y lo que se manda de verdad, desde el teléfono
  await phone.sendRating("comedor", { ...good, stars: 3, comment: "Regular, le faltó sal" });
  await phone.sendVoc("comedor", { ...voc, text: "No hay cucharas" });
  await phone.sendCheer("comedor", "¡Qué buen equipo!");
  const now = await read(vendor, today, today);
  assert.deepEqual([now.comments.includes("Regular, le faltó sal"), now.vocs.includes("No hay cucharas"), now.cheers.includes("¡Qué buen equipo!")], [true, true, true]);

  await denied(read(await site.vendor("transporte"), "2025-02-01", "2025-02-28"), "otra área");
  for (const kind of ["ratings", "voc", "cheers"]) await denied(intruder.list(`areas/comedor/${kind}`, { where: ["day", "EQUAL", "2025-02-14"] }), `público: ${kind}`);
  const busy = await site.vendor("comedor", { fetch: async (url, options) => (String(url).includes(":runAggregationQuery") ? { ok: true, status: 200, json: async () => [{ result: { aggregateFields: { n: { integerValue: "6000" } } } }] } : fetch(url, options)) });
  await assert.rejects(read(busy, "2025-02-14", "2025-02-14"), problem("full"), "si no cabe se dice: nunca falta algo en silencio");
});

test("lista de empleados sin contraseña: quien ya tiene cuenta la conserva y los demás quedan pendientes de registrarse", async () => {
  await site.owner.savePeople([{ number: "8101", password: "clave-8101" }]);
  assert.deepEqual(await site.owner.savePeople([{ number: "8101", password: "" }, { number: "8102", password: "", name: "Ana" }]), { created: 0, changed: 0, same: 1, waiting: 1 });
  assert.equal((await site.owner.readAccount("8101")).password, "clave-8101");
  assert.equal(await site.owner.readAccount("8102"), null);
  assert.deepEqual((await site.owner.listPeople()).filter(({ number }) => ["8101", "8102"].includes(number)).map(({ number, name, isWaiting }) => [number, name, isWaiting]), [["8101", "", undefined], ["8102", "Ana", true]]);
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
  await denied(intruder.commit([server.merge(path, { status: "done", reply: "Intruso", due: "", repliedAt: SERVER_TIME, updatedAt: SERVER_TIME })]));
  await denied(vendor.replyVoc(seen, { status: "done", reply: "" }), "cerrar sin respuesta");
  await denied(vendor.replyVoc(seen, { status: "new", reply: "Volver a nuevo" }));
  await denied(vendor.direct.commit([server.merge(path, { text: "Todo perfecto", status: "progress", reply: "Gracias", due: "", repliedAt: SERVER_TIME, updatedAt: SERVER_TIME })]), "cambiar el texto");
  await denied(vendor.replyVoc(seen, { status: "progress", reply: "", due: "pronto" }), "fecha imposible");
  assert.equal((await phone.readVoc("comedor", item)).seenAt, undefined);
  await denied(rival.markSeen(seen), "leído por otra área");
  await denied(intruder.commit([server.merge(path, { seenAt: SERVER_TIME })]), "leído por el público");
  await vendor.markSeen(seen);
  assert.ok((await phone.readVoc("comedor", item)).seenAt > 0, "la persona sabe que ya lo leyeron");
  await denied(vendor.markSeen(seen), "la hora en que se leyó no cambia");
  await vendor.replyVoc(seen, { status: "progress", reply: "Lo revisamos hoy.", due: "2026-12-30" });
  const first = await phone.readVoc("comedor", item);
  assert.deepEqual([first.status, first.reply, first.due, first.urgent], ["progress", "Lo revisamos hoy.", "2026-12-30", false]);
  await denied(vendor.direct.commit([server.merge(path, { status: "done", reply: "Listo", due: "", repliedAt: SERVER_TIME, updatedAt: SERVER_TIME })]), "mejorar la hora de respuesta");
  await vendor.replyVoc({ ...seen, ...first }, { status: "done", reply: "Ya quedó." });
  const last = await phone.readVoc("comedor", item);
  assert.deepEqual([last.status, last.reply, last.repliedAt], ["done", "Ya quedó.", first.repliedAt]);
});

test("solicitudes: una al día por zona o por servicio, aparte del VOC del día; el propietario sabe de quién son", async () => {
  const [phone, other] = [await site.employee("2610"), await site.employee("2611")];
  const ask = (who, area, change) => who.sendVoc(area, { ...voc, place: "Edificio A, 203", ...change });
  await phone.sendVoc("comedor", voc); // el VOC del día no estorba
  const wifi = await ask(phone, "dormitorio", { topic: "internet" });
  await ask(phone, "dormitorio", { topic: "gas" });
  await assert.rejects(ask(phone, "dormitorio", { topic: "internet" }), problem("used"), "el mismo servicio");
  await ask(phone, "limpieza", { topic: "basura", zone: "lobby" });
  await ask(phone, "limpieza", { topic: "basura", zone: "dock" });
  await ask(phone, "mantenimiento", { topic: "luz", zone: "lobby", photo: bytes(100) });
  await assert.rejects(ask(phone, "limpieza", { topic: "olor", zone: "lobby" }), problem("used"), "la misma zona, con otro tema");
  const [sent] = (await site.owner.listVoc("dormitorio", "status", "new")).filter(({ id: item }) => item === wifi);
  assert.deepEqual([sent.topic, sent.place, "zone" in sent, await site.owner.readVocAuthor(sent)], ["internet", "Edificio A, 203", false, "2610"]);
  assert.deepEqual((await site.owner.listVoc("limpieza", "status", "new")).map(({ zone }) => zone).sort(), ["dock", "lobby"]);
  const vendor = await site.vendor("comedor");
  await denied(vendor.readVocAuthor(sent), "un proveedor no sabe de quién es");
  await site.owner.replyVoc(sent, { status: "done", reply: "Ya hay señal" });
  await assert.rejects(other.judgeVoc("dormitorio", wifi, true), problem("refused"), "la confirma otra persona");
  await phone.judgeVoc("dormitorio", wifi, false, "Se volvió a ir");
  assert.equal((await phone.readVoc("dormitorio", wifi)).verdict, "no");
});

test("directo: una solicitud solo entra con el recibo de su zona o servicio, y solo en las áreas y zonas que existen", async () => {
  const phone = await site.employee("2620");
  const { key, login, number } = phone.me();
  const today = dayOf(Date.now());
  const write = async (area, slot, change) => {
    const item = id();
    const receipt = await sha(`${key}|${slot}`);
    return [
      server.create(`receipts/${receipt}`, { key, login, number, slot, item, createdAt: SERVER_TIME }),
      server.create(`areas/${area}/voc/${item}`, { day: today, week: mondayOf(today), month: monthOf(today), topic: "basura", place: "", text: "Hay basura", contact: "", photo: false, urgent: false, status: "new", reply: "", receipt, createdAt: SERVER_TIME, ...change }),
    ];
  };
  const slot = (area, tile) => `${today}_ask_${area}_${tile}`;
  for (const [message, area, used, change] of [
    ["con el recibo de otra zona", "limpieza", slot("limpieza", "dock"), { zone: "lobby" }], ["con el recibo de otra área", "limpieza", slot("mantenimiento", "lobby"), { zone: "lobby" }],
    ["zona que no existe", "limpieza", slot("limpieza", "azotea"), { zone: "azotea" }], ["sin zona", "limpieza", slot("limpieza", ""), {}], ["servicio que no existe", "dormitorio", slot("dormitorio", "alberca"), { topic: "alberca" }],
    ["un área sin zonas", "comedor", slot("comedor", "lobby"), { zone: "lobby" }], ["zona mal escrita en un VOC", "comedor", `${today}_voc`, { zone: "Lobby 1" }], ["recibo mal escrito", "limpieza", `${today}_ask_limpieza_lobby_2`, { zone: "lobby" }],
  ]) await denied(intruder.commit(await write(area, used, change)), message);
  await denied(intruder.commit((await write("limpieza", `${today}_ask_limpieza_lobby_2`, { zone: "lobby" })).slice(0, 1)), "apartar un recibo mal escrito");
  await intruder.commit(await write("limpieza", slot("limpieza", "lobby"), { zone: "lobby" })); // escrita a mano, pero correcta
  await denied(intruder.commit(await write("limpieza", slot("limpieza", "lobby"), { zone: "lobby" })), "dos veces la misma");
});

test("votos: uno por persona y pregunta, se puede cambiar y nadie sabe de quién es", async () => {
  const [phone, other] = [await site.employee("2800", "clave-2800"), await site.employee("2801")];
  const count = () => site.owner.countVotes("comedor", "post-1", ["o1", "o2"]);
  await phone.vote("comedor", "post-1", "o1");
  await other.vote("comedor", "post-1", "o1");
  assert.deepEqual(await count(), { o1: 2, o2: 0 });
  await phone.vote("comedor", "post-1", "o2");
  assert.equal(phone.myVote("comedor", "post-1"), "o2");
  const second = device(); // otro teléfono de la misma persona: cambia su voto, no agrega otro
  await second.signIn("2800", "clave-2800");
  await second.vote("comedor", "post-1", "o2");
  assert.deepEqual(await device().countVotes("comedor", "post-1", ["o1", "o2"]), { o1: 1, o2: 1 }, "el resultado lo ve cualquiera");
  const votes = await server.list("areas/comedor/votes");
  assert.ok(votes.every(({ data }) => Object.keys(data).sort().join() === "day,tag"));
  for (const who of [intruder, site.owner.direct, (await site.vendor("comedor")).direct]) {
    await denied(who.get(`stubs/${votes[0].id}`), "talón");
    await denied(who.list("stubs"), "lista de talones");
  }
});

test("directo: no se puede votar sin cuenta, dos veces, por otra persona ni con el talón de otra pregunta", async () => {
  const [phone, other] = [await site.employee("2810"), await site.employee("2811")];
  const today = dayOf(Date.now());
  const ballot = async ({ about = "comedor/post-2", area = "comedor", tag = "post-2|o1", day = today, voter = {}, extra = {} } = {}) => {
    const stub = { ...phone.me(), about, at: SERVER_TIME, ...voter };
    const id = await sha(`${stub.key}|${about}`);
    return [server.set(`stubs/${extra.stub ?? id}`, { key: stub.key, login: stub.login, number: stub.number, about, at: SERVER_TIME }), server.set(`areas/${area}/votes/${extra.vote ?? id}`, { tag, day, ...extra.data })];
  };
  await denied(intruder.commit((await ballot()).slice(1)), "sin talón");
  await denied(intruder.commit(await ballot({ extra: { vote: "f".repeat(64) } })), "segundo voto con otro nombre");
  await denied(intruder.commit(await ballot({ extra: { stub: "e".repeat(64), vote: "e".repeat(64) } })), "talón con otro nombre");
  await denied(intruder.commit(await ballot({ about: "comedor/post-9" })), "talón de otra pregunta");
  await denied(intruder.commit(await ballot({ area: "transporte" })), "talón de otra área");
  await denied(intruder.commit(await ballot({ voter: { key: "b".repeat(64) } })), "llave inventada");
  await denied(intruder.commit(await ballot({ voter: { key: other.me().key } })), "llave de otra persona");
  await denied(intruder.commit(await ballot({ voter: { login: "c".repeat(64) } })), "cuenta que no existe");
  await denied(intruder.commit(await ballot({ day: addDays(today, 1) })), "otro día");
  await denied(intruder.commit(await ballot({ tag: "post-2|o1|o1" })), "opción mal escrita");
  await denied(intruder.commit(await ballot({ extra: { data: { number: "2810" } } })), "campo de más");
  await intruder.commit(await ballot());
  const [, vote] = await ballot({ tag: "post-2|o2" });
  await denied(intruder.commit([vote]), "cambiar el voto de alguien sin conocer su llave");
  await site.owner.removePerson("2810");
  await denied(intruder.commit(await ballot({ tag: "post-2|o2" })), "cuenta dada de baja");
  assert.deepEqual(await site.owner.countVotes("comedor", "post-2", ["o1", "o2"]), { o1: 1, o2: 0 });
});

test("VOC resuelto: solo quien lo envió lo confirma o lo reabre; el proveedor no puede confirmarse a sí mismo", async () => {
  const [phone, other] = [await site.employee("2820"), await site.employee("2821")];
  const vendor = await site.vendor("comedor");
  const item = await phone.sendVoc("comedor", voc);
  const read = () => phone.readVoc("comedor", item);
  await assert.rejects(phone.judgeVoc("comedor", item, true), problem("refused"), "todavía no está resuelto");
  await vendor.replyVoc({ ...(await read()), area: "comedor" }, { status: "done", reply: "Ya quedó", photo: bytes(1000) });
  assert.equal((await phone.readVocPhoto("comedor", item, 2)).size, 1000, "foto del trabajo terminado");
  await assert.rejects(other.judgeVoc("comedor", item, true), problem("refused"), "otra persona");
  for (const [who, name] of [[intruder, "público"], [vendor.direct, "proveedor"], [site.owner.direct, "propietario"]]) {
    await denied(who.commit([server.merge(`areas/comedor/voc/${item}`, { verdict: "yes", again: "", status: "done", proof: "a".repeat(64), verdictAt: SERVER_TIME })]), name);
  }
  await phone.judgeVoc("comedor", item, false, "Sigue fría");
  const open = await read();
  assert.deepEqual([open.status, open.verdict, open.again], ["progress", "no", "Sigue fría"]);
  await assert.rejects(phone.judgeVoc("comedor", item, true), problem("refused"), "ya está abierto otra vez");
  await vendor.replyVoc({ ...open, area: "comedor" }, { status: "done", reply: "Se cambió la mesa caliente" });
  await phone.judgeVoc("comedor", item, true);
  const closed = await read();
  assert.deepEqual([closed.status, closed.verdict, closed.again, closed.repliedAt === open.repliedAt], ["done", "yes", "", true]);
  const plain = await other.sendVoc("comedor", voc);
  await denied(vendor.direct.commit([server.set(`areas/comedor/voc/${plain}/photo/2`, { data: bytes(10) })]), "foto sin respuesta");
  await denied(intruder.commit([server.set(`areas/comedor/voc/${item}/photo/2`, { data: bytes(10) })]), "público");
  await denied((await site.vendor("transporte")).direct.commit([server.set(`areas/comedor/voc/${item}/photo/2`, { data: bytes(10) })]), "otra área");
  await site.owner.removeSent("comedor", "voc", { id: item, photo: false, fixed: true });
  assert.equal((await server.get(`areas/comedor/voc/${item}/photo/2`)).data, null);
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
  await denied(vendor.saveDesign("clasico"), "diseño");
  await denied(vendor.direct.commit([server.merge("public/portal", { transporte: { posts: [], wall: [] }, last: "comedor" })]), "disfrazar el área");
  await denied(vendor.direct.commit([server.merge("public/portal", { comedor: { posts: Array(41).fill({ id: "x" }), wall: [] }, last: "comedor" })]), "demasiadas");
  await denied(vendor.direct.commit([server.merge("public/portal", { comedor: { posts: [], wall: [], stops: [] }, last: "comedor" })]), "paradas que no son una lista de nombres");
  await denied(vendor.direct.commit([server.create(`files/${id()}`, { area: "transporte", type: "image/jpeg", data: bytes(10), createdAt: SERVER_TIME })]), "archivo de otra área");
  await denied(vendor.direct.commit([server.create(`files/${id()}`, { area: "comedor", type: "text/html", data: bytes(10), createdAt: SERVER_TIME })]), "tipo no permitido");
  await denied(vendor.direct.commit([server.create(`files/${id()}`, { area: "comedor", type: "image/jpeg", data: bytes(950_001), createdAt: SERVER_TIME })]), "archivo enorme");
  await denied(intruder.commit([server.create(`files/${id()}`, { area: "comedor", type: "image/jpeg", data: bytes(10), createdAt: SERVER_TIME })]), "público");
  await denied(intruder.commit([server.merge("public/portal", { comedor: { posts: [], wall: [] }, last: "comedor" })]), "público");

  await vendor.removePost("comedor", saved);
  assert.equal((await server.get(`files/${saved.pages[0].id}`)).data, null);
  assert.deepEqual((await device().openPortal()).comedor.posts, []);
});

test("estado en vivo y platillos: solo los cambia su área, conservan lo publicado y tienen límite", async () => {
  const [food, bus] = [await site.vendor("comedor"), await site.vendor("transporte")];
  await food.publish("comedor", { ...post, title: "Aviso que se queda" });
  await food.saveRow("comedor", { name: "Barra 1", state: "larga" });
  await food.saveDish({ day: "2099-01-05", meal: "comida", menu: "coreano", name: "Bibimbap", kcal: 640, tags: ["huevo"] });
  await food.saveDish({ day: "2020-01-05", meal: "comida", menu: "", name: "De otro año", kcal: 0, tags: [] });
  let { comedor } = await device().openPortal();
  assert.deepEqual([comedor.posts.length, comedor.board.length, comedor.dishes.map(({ name }) => name)], [1, 1, ["Bibimbap"]]);
  await food.saveRow("comedor", { ...comedor.board[0], state: "libre" });
  await food.saveDish({ ...comedor.dishes[0], name: "Bibimbap de res" });
  ({ comedor } = await device().openPortal());
  assert.deepEqual([comedor.board.map(({ state }) => state), comedor.dishes.map(({ name }) => name)], [["libre"], ["Bibimbap de res"]]);
  await denied(bus.saveRow("comedor", { name: "Barra 9", state: "libre" }), "otra área");
  await denied(intruder.commit([server.merge("public/portal", { comedor: { board: [] }, last: "comedor" })]), "público");
  await denied(food.direct.commit([server.merge("public/portal", { comedor: { board: Array(41).fill({ id: "x" }) }, last: "comedor" })]), "demasiados renglones");
  await food.removeRow("comedor", comedor.board[0].id);
  await food.removeDish(comedor.dishes[0].id);
  await food.removePost("comedor", comedor.posts[0]);
  ({ comedor } = await device().openPortal());
  assert.deepEqual([comedor.posts, comedor.board, comedor.dishes], [[], [], []]);
});

test("materiales: los sube solo MRO y cualquiera consulta si hay", async () => {
  await site.owner.setPassword("mro", "clave-mro-1");
  const store = device();
  await store.signInAdmin("mro", "clave-mro-1");
  const rows = [{ code: "G-01", name: "Guante", ok: true }];
  await store.saveCatalog(rows);
  assert.deepEqual((await device().readCatalog()).rows, rows);
  const food = await site.vendor("comedor");
  await denied(food.saveCatalog(rows), "otra área");
  await denied(intruder.commit([server.set("catalog/mro", { text: "", at: SERVER_TIME })]), "público");
  await denied(store.direct.commit([server.set("catalog/mro", { text: "x".repeat(600_001), at: SERVER_TIME })]), "lista enorme");
  await denied(site.owner.direct.commit([server.set("catalog/comedor", { text: "", at: SERVER_TIME })]), "no existe");
});

test("platillos: los de días pasados se archivan al agregar otro y solo los lee el comedor", async () => {
  const vendor = await site.vendor("comedor");
  const dish = (day, name) => ({ day, name, meal: "comida", menu: "coreano", kcal: 0, tags: [] });
  const today = dayOf(Date.now());
  await vendor.saveDish(dish(today, "Sopa de hoy"));
  const portal = (await server.get("public/portal")).data;
  await server.commit([server.merge("public/portal", { comedor: { ...portal.comedor, dishes: [{ ...dish(addDays(today, -1), "Pozole de ayer"), id: "ayer" }, ...portal.comedor.dishes] } })]);
  for (const name of ["Tacos", "Flan"]) await vendor.saveDish(dish(addDays(today, 1), name));
  assert.deepEqual((await vendor.readDishes()).map(({ name }) => name), ["Pozole de ayer"]);
  assert.deepEqual((await device().openPortal()).comedor.dishes.map(({ name }) => name), ["Sopa de hoy", "Tacos", "Flan"]);
  await denied(intruder.get("catalog/platillos"), "público");
  await denied((await site.vendor("transporte")).readDishes(), "otra área");
  await denied((await site.vendor("transporte")).direct.commit([server.set("catalog/platillos", { text: "", at: SERVER_TIME })]), "otra área");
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

  assert.equal((await site.owner.listPasswords()).transporte, "nueva-clave-1", "el propietario ve la contraseña vigente");
  const other = await site.vendor("comedor");
  for (const who of [intruder, vendor.direct, other.direct]) {
    await denied(who.get("vault/comedor"), "leer la contraseña de un panel");
    await denied(who.commit([server.set("vault/comedor", { password: "robada-123" })]), "cambiar la contraseña guardada");
  }

  await site.owner.removePassword("transporte");
  assert.equal((await site.owner.listPasswords()).transporte, undefined);
  await assert.rejects(device().signInAdmin("transporte", "nueva-clave-1"), problem("closed"));
  await site.owner.setPassword("transporte", "nueva-clave-1");
});

test("contraseña del propietario: se cambia con la actual y se puede reponer desde Cloud Shell", async () => {
  const owner = device();
  await owner.signInAdmin("owner", OWNER_PASSWORD);
  await assert.rejects(owner.changeOwnerPassword("no-es-esta-1", "otra-clave-22"), problem("password"));
  await owner.changeOwnerPassword(OWNER_PASSWORD, "otra-clave-22");
  await owner.countAccounts();
  await assert.rejects(device().signInAdmin("owner", OWNER_PASSWORD), problem("password"));
  deploy("crear", OWNER_PASSWORD);
  await denied(owner.countAccounts(), "la sesión anterior termina");
  await device().signInAdmin("owner", OWNER_PASSWORD);
  await site.owner.signInAdmin("owner", OWNER_PASSWORD);
  assert.ok(await site.owner.countAccounts() > 0);
});

test("contraseña nueva: el teléfono anterior deja de enviar; con la nueva sigue el historial y el límite diario", async () => {
  const phone = await site.employee("2800", "clave-7391");
  await phone.sendRating("comedor", good);
  await denied((await site.vendor("comedor")).savePeople([{ number: "2800", password: "clave-5551" }]));
  assert.deepEqual(await site.owner.savePeople([{ number: "2800", password: "clave-5551" }]), { created: 0, changed: 1, same: 0, waiting: 0 });
  await assert.rejects(phone.sendRating("transporte", { stars: 5, option: "entrada", aspect: "", comment: "" }), problem("stale"));
  await assert.rejects(device().signIn("2800", "clave-7391"), problem("login"), "la contraseña anterior ya no sirve");
  const renewed = device();
  await renewed.signIn("2800", "clave-5551");
  assert.equal((await renewed.mySent()).length, 1);
  await assert.rejects(renewed.sendRating("comedor", good), problem("used"));
  await renewed.sendRating("transporte", { stars: 5, option: "entrada", aspect: "", comment: "" });
  assert.equal(await loginOf("2800", "clave-5551"), renewed.me().login);
});

test("baja: la persona deja de entrar y de enviar en el acto, y su VOC se conserva con su número", async () => {
  const phone = await site.employee("2850");
  const item = await phone.sendVoc("comedor", voc);
  const { login } = phone.me();
  await site.owner.removePerson("2850");
  await assert.rejects(phone.sendRating("comedor", good), problem("stale"));
  await assert.rejects(device().signIn("2850", "clave-4829"), problem("login"));
  assert.deepEqual([await site.owner.readAccount("2850"), (await server.get(`login/${login}`)).data], [null, null]);
  const [kept] = (await site.owner.listVoc("comedor", "status", "new")).filter(({ id: other }) => other === item);
  assert.equal(await site.owner.readVocAuthor(kept), "2850");
  await site.owner.removePerson("2850"); // repetirlo no falla
});

test("sesión: se comprueba cada diez minutos; si la cuenta ya no vale, el teléfono sale", async () => {
  let turns = 0;
  let asked = 0;
  await site.employee("2860");
  const phone = device({ now: () => Date.now() + turns * 11 * 60e3, fetch: (url, options) => { if (options.body.includes("/login/")) asked++; return fetch(url, options); } });
  await phone.signIn("2860", "clave-4829");
  asked = 0;
  assert.deepEqual([await phone.checkMe(), await phone.checkMe(), asked], [true, true, 0]);
  turns = 1;
  await site.owner.savePeople([{ number: "2860", dept: "logistica" }]);
  assert.deepEqual([await phone.checkMe(), await phone.checkMe(), asked, phone.me().dept], [true, true, 1, "logistica"], "pregunta una sola vez, no pide la contraseña y trae el departamento nuevo");
  await site.owner.removePerson("2860");
  turns = 2;
  assert.equal(await phone.checkMe(), false);
  assert.equal(phone.me(), null);
});

test("reloj del teléfono equivocado: se usa la fecha del servidor", async () => {
  for (const [number, gap] of [["2900", 26 * 3600e3], ["2901", -26 * 3600e3]]) {
    await site.employee(number);
    const phone = device({ now: () => Date.now() + gap });
    await phone.openPortal();
    await phone.signIn(number, "clave-4829");
    await phone.sendRating("comedor", good);
    assert.equal((await phone.mySent())[0].slot.slice(0, 10), dayOf(Date.now()));
  }
  const late = device({ now: () => Date.now() + 26 * 3600e3 }); // abrió la página ayer y no ha vuelto a cargar
  await site.employee("2902");
  await late.signIn("2902", "clave-4829");
  await late.sendRating("comedor", good);
});

test("red cortada justo al enviar: no se pierde ni se duplica", async () => {
  let cut = false;
  const phone = device({ fetch: async (url, options) => {
    const response = await fetch(url, options);
    if (cut && String(url).includes(":commit")) { cut = false; throw new TypeError("network"); } // se guardó, pero la respuesta no llegó
    return response;
  } });
  await site.employee("2950");
  await phone.openPortal();
  await phone.signIn("2950", "clave-4829");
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
  const [day] = await site.owner.saveExtra([{ day: addDays(dayOf(Date.now()), 3), start: "08:00", end: "16:00", need: 0, depts: ["hr"], text: "", textKo: "", bus: true, closes: Date.now() + 3600e3 }]); // la cuenta de prueba es de otro departamento
  const collections = ["receipts", "accounts", "login", "roster", "left", "areas/general/ratings", "areas/general/voc", "areas/general/cheers", "areas/general/votes", "stubs", `extra/${day}/people`];
  const before = await Promise.all(collections.map((path) => server.count(path)));
  const good = check(OWNER_PASSWORD);
  assert.equal(good.status, 0, good.text);
  assert.equal(good.text.match(/✔/g).length, 20, good.text);
  assert.deepEqual(await Promise.all(collections.map((path) => server.count(path))), before);
  const bad = check("no-es-la-clave");
  assert.equal(bad.status, 1);
  assert.match(bad.text, /✖.*1차 관리자/);
});
