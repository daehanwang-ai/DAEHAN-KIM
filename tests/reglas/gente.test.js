// Seguridad del registro, tiempo extra, camión y visitas contra los emuladores oficiales. Ejecutar: npm run reglas
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { closingOf } from "../../web/js/agenda.js";
import { loginOf } from "../../web/js/backend.js";
import { addDays, dayOf, newId } from "../../web/js/logic.js";
import { SERVER_TIME } from "../../web/js/rest.js";
import { deploy, device, intruder, server, start } from "../apoyo.js";

const denied = (work, message) => assert.rejects(work, (error) => ["denied", "exists", "conflict"].includes(error.code), message);
const problem = (code) => (error) => error.code === code;
const sha = async (text) => Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))).toString("hex");
const hex = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("hex");
const today = dayOf(Date.now());
const ana = { name: "Ana López", phone: "4421234567", dept: "manufactura", password: "clave-ana-1" };

let site;
let hr;
before(async () => {
  site = await start(["comedor", "transporte", "nomina"]);
  hr = await site.vendor("nomina");
});
const enter = async (number, password = ana.password) => { const phone = device(); await phone.openPortal(); await phone.signIn(number, password); return phone; };
const joined = async (number, change = {}) => { const phone = device(); await phone.openPortal(); await phone.signUp({ number, ...ana, ...change }); return phone; };

// ---------------------------------------------------------------- Registro
test("registro: la persona crea su cuenta, entra en el mismo momento y el propietario ve sus datos", async () => {
  const phone = await joined("3001");
  const { number, name, phone: cell, dept } = phone.me();
  assert.deepEqual([number, name, cell, dept], ["3001", "Ana López", "4421234567", "manufactura"]);
  await phone.sendRating("general", { stars: 5, option: "", aspect: "", comment: "" });
  const account = await site.owner.readAccount("3001");
  assert.deepEqual([account.name, account.phone, account.dept, account.password, account.self], ["Ana López", "4421234567", "manufactura", "clave-ana-1", true]);
  const other = await enter("3001"); // otro teléfono: mismo historial y mismos datos
  assert.deepEqual([(await other.mySent()).length, other.me().name], [1, "Ana López"]);
  await assert.rejects(joined("3001", { password: "otra-clave-1" }), problem("taken"), "un número ya registrado no se puede quitar a su dueño");
  assert.equal((await site.owner.readAccount("3001")).password, "clave-ana-1");
});

test("directo: nadie se registra con datos a medias, a nombre de otro ni toca la cuenta de alguien más", async () => {
  const phone = await joined("3010");
  const make = async (change = {}, person = {}, number = "3011") => {
    const login = hex(); const key = hex();
    const { password, ...profile } = ana;
    return [server.create(`accounts/${number}`, { password, login, key, self: true, ...profile, changedAt: SERVER_TIME, ...change }), server.create(`login/${change.login ?? login}`, { number, key, ...profile, ...person })];
  };
  for (const [name, change, person, number] of [
    ["sin nombre", { name: "" }, { name: "" }], ["celular inventado", { phone: "123" }, { phone: "123" }], ["sin departamento", { dept: "" }, { dept: "" }], ["contraseña corta", { password: "123" }], ["número imposible", {}, { number: "0777" }, "0777"],
    ["campo de más", { isOwner: true }], ["con el domicilio, que solo escribe el propietario", { address: "Calle 5 #12" }], ["entrada con otro nombre", {}, { name: "Otra" }], ["entrada con otra llave", {}, { key: hex() }], ["entrada de otro número", {}, { number: "3010" }], ["sin decir que se registró sola", { self: false }],
  ]) await denied(intruder.commit(await make(change, person, number)), name);
  const [account, login] = await make();
  await denied(intruder.commit([account]), "cuenta sin entrada");
  await denied(intruder.commit([login]), "entrada sin cuenta");
  await denied(intruder.commit([server.create(`login/${hex()}`, { number: "3010", key: hex(), name: "Ladrón", phone: ana.phone, dept: ana.dept })]), "segunda entrada para la cuenta de otro");
  await denied(intruder.commit([server.set("accounts/3010", { ...ana, login: hex(), key: hex(), self: true, changedAt: SERVER_TIME })]), "reemplazar una cuenta");
  await denied(intruder.commit([server.merge("accounts/3010", { password: "robada-123" })]), "cambiar una contraseña");
  await denied(intruder.commit([server.merge("accounts/3010", { dept: "hr" })]), "cambiar el departamento de otro");
  await denied(intruder.commit([server.remove(`login/${phone.me().login}`)]), "cerrar una entrada");
  await denied(intruder.get("accounts/3010"), "leer una cuenta");
  await intruder.commit([account, login]); // escrito a mano, pero correcto
});

test("datos: quien no los tenía los completa una vez; después solo cambia su celular, y el departamento lo corrige el propietario", async () => {
  await site.owner.savePeople([{ number: "3020", password: ana.password }]); // cuenta de antes, sin nombre
  const phone = await enter("3020");
  assert.equal(phone.me().name, "");
  const { password: _, ...profile } = ana;
  await phone.saveProfile(profile);
  assert.deepEqual([(await site.owner.readAccount("3020")).name, phone.me().dept], ["Ana López", "manufactura"]);
  await phone.saveProfile({ phone: "4427654321" });
  assert.equal((await site.owner.readAccount("3020")).phone, "4427654321");
  const { login } = phone.me();
  for (const change of [{ dept: "hr" }, { name: "Otra Persona" }]) await denied(intruder.commit([server.merge(`login/${login}`, change), server.merge("accounts/3020", change)]), Object.keys(change)[0]);
  await denied(intruder.commit([server.merge(`login/${login}`, { phone: "4420000000" })]), "sin que se entere el propietario");
  assert.deepEqual(await site.owner.savePeople([{ number: "3020", dept: "logistica" }]), { created: 0, changed: 1, same: 0, waiting: 0 });
  assert.equal(await phone.checkMe(true), true, "cambiar de departamento no cierra la sesión");
  assert.deepEqual([phone.me().dept, phone.me().phone, (await enter("3020")).me().dept], ["logistica", "4427654321", "logistica"]);
});

test("contraseña: la persona cambia la suya; la anterior deja de servir en todos lados y conserva su historial", async () => {
  await site.owner.savePeople([{ number: "3060", name: ana.name, phone: ana.phone, dept: ana.dept, password: ana.password }]);
  const [phone, other] = [await enter("3060"), await enter("3060")];
  await phone.sendRating("general", { stars: 5, option: "", aspect: "", comment: "" });
  await assert.rejects(phone.changePassword("no-es-esta", "nueva-3060"), problem("password"), "hay que saber la actual");
  await phone.changePassword(ana.password, "nueva-3060");
  await phone.sendCheer("general", "Sigo dentro");
  await assert.rejects(other.sendCheer("limpieza", "Hola"), problem("stale"), "el otro teléfono ya no envía");
  assert.equal(await other.checkMe(true), false);
  await assert.rejects(enter("3060"), problem("login"), "la anterior ya no entra");
  assert.equal((await (await enter("3060", "nueva-3060")).mySent()).length, 2);
  const account = await site.owner.readAccount("3060");
  assert.deepEqual([account.password, account.own, account.name], ["nueva-3060", true, ana.name], "Servicios Generales la puede volver a decir");
  await phone.changePassword("nueva-3060", ana.password); // regresar a la primera también se puede
  await phone.changePassword(ana.password, "nueva-3060");
  assert.deepEqual(await site.owner.savePeople([{ number: "3060", password: ana.password, dept: "hr" }], () => {}, true), { created: 0, changed: 1, same: 0, waiting: 0 }, "una lista vieja corrige el departamento");
  assert.equal(await phone.checkMe(true), true, "pero no le quita su contraseña");
  await phone.changePassword("nueva-3060", "otra-3060");
  await site.owner.savePeople([{ number: "3060", password: "puesta-3060" }]); // el propietario sí la cambia a mano
  assert.deepEqual([(await site.owner.readAccount("3060")).own ?? false, await phone.checkMe(true)], [false, false]);
});

test("contraseña inicial: con 'solo el administrador' es el número de empleado; quien quiera la cambia y puede regresar a ella", async () => {
  await site.owner.saveJoin("closed");
  assert.deepEqual(await site.owner.savePeople([{ number: "451", name: ana.name, phone: ana.phone, dept: ana.dept }, { number: "AB12" }]), { created: 2, changed: 0, same: 0, waiting: 0 });
  assert.equal((await site.owner.readAccount("451")).password, "451", "aunque tenga menos de seis caracteres");
  for (const written of ["451", "00451"]) assert.deepEqual([(await enter("451", written)).me().number, (await enter("451", written)).me().usesNumber], ["451", true], "como aparezca en el gafete");
  assert.equal((await enter("AB12", "ab12")).me().number, "AB12");
  await assert.rejects(enter("451", "4510"), problem("login"));
  const phone = await enter("451", "451");
  await phone.changePassword("0451", "mia-0451");
  assert.equal(phone.me().usesNumber, false);
  await assert.rejects(enter("451", "451"), problem("login"), "la inicial deja de servir");
  await phone.changePassword("mia-0451", "00451");
  assert.deepEqual([phone.me().usesNumber, (await site.owner.readAccount("451")).password], [true, "451"]);
  await phone.changePassword("451", "mia-0451");
  assert.deepEqual(await site.owner.savePeople([{ number: "451", password: "451" }], () => {}, true), { created: 0, changed: 0, same: 1, waiting: 0 }, "al unificar las contraseñas, quien ya la cambió conserva la suya");
  await site.owner.saveJoin("open");
});

test("directo: nadie cambia la contraseña de otro, ni con la suya toca más que su contraseña", async () => {
  const [phone, thief] = [await joined("3065"), await joined("3066")];
  const { login: old, key, name, phone: cell, dept } = phone.me();
  const renew = (account = {}, entry = {}, { number = "3065", closes = old, id = hex() } = {}) => [
    server.merge(`accounts/${number}`, { password: "robada-123", login: id, own: true, changedAt: SERVER_TIME, ...account }),
    server.create(`login/${id}`, { number, key, name, phone: cell, dept, ...entry }), ...(closes ? [server.remove(`login/${closes}`)] : []),
  ];
  for (const [what, writes] of [
    ["sin cerrar la entrada anterior", renew({}, {}, { closes: null })], ["cerrando otra entrada", renew({}, {}, { closes: hex() })], ["cerrando la propia", renew({}, {}, { closes: thief.me().login })],
    ["con otra llave", renew({ key: hex() })], ["entrada con otra llave", renew({}, { key: hex() })], ["entrada de otro número", renew({}, { number: "3066" })], ["entrada con otro nombre", renew({}, { name: "Otra" })],
    ["cambiando el departamento", renew({ dept: "hr" }, { dept: "hr" })], ["cambiando el domicilio", renew({ address: "Calle 5 #12" })], ["sin marcar que fue la persona", renew({ own: false })], ["contraseña corta", renew({ password: "123" })], ["contraseña corta que es el número de otra persona", renew({ password: "451" })],
    ["cuenta sin entrada nueva", [renew()[0], server.remove(`login/${old}`)]], ["solo la entrada nueva", [renew()[1]]], ["solo cerrar la anterior", [server.remove(`login/${old}`)]],
  ]) await denied(intruder.commit(writes), what);
  assert.equal((await site.owner.readAccount("3065")).password, ana.password);
  assert.equal(await phone.checkMe(true), true);
  await intruder.commit(renew()); // escrito a mano, pero con la entrada anterior correcta
});

test("lista: si el propietario lo decide, solo se registran los números de la lista; quien se va no regresa solo", async () => {
  await site.owner.savePeople([{ number: "3030", name: "Beto", dept: "hr" }, { number: "3031", name: "Caro", dept: "hr" }]);
  await denied(intruder.get("roster/3030"), "la lista no es pública");
  await denied(intruder.commit([server.remove("roster/3030")]), "borrar de la lista sin registrarse");
  await denied(hr.direct.list("roster"), "RH no necesita la lista");
  await site.owner.saveJoin("list");
  await assert.rejects(joined("3032"), problem("taken"), "no está en la lista");
  await joined("3030");
  assert.deepEqual((await site.owner.listPeople()).filter(({ number }) => ["3030", "3031"].includes(number)).map(({ number, isWaiting = false }) => [number, isWaiting]), [["3030", false], ["3031", true]], "al registrarse sale de la lista");
  await site.owner.saveJoin("open");
  await joined("3032");
  await site.owner.removePerson("3032", true);
  assert.deepEqual(await site.owner.listLeft(), ["3032"]);
  await assert.rejects(joined("3032"), problem("taken"), "dado de baja");
  await site.owner.allowAgain("3032");
  await joined("3032");
  await site.owner.removePerson("3032", false);
  await joined("3032", { name: "Otra vez" }); // baja sin bloqueo: se puede registrar de nuevo
  for (const who of [intruder, hr.direct]) await denied(who.commit([server.set("left/3010", { at: SERVER_TIME })]), "dar de baja sin ser el propietario");
});

test("cerrado: con 'solo el administrador' nadie se registra solo, ni un número de la lista; el propietario sí crea cuentas", async () => {
  await site.owner.saveJoin("open");
  await site.owner.savePeople([{ number: "3050", name: "Dora", dept: "hr" }]); // queda en la lista, sin contraseña
  await site.owner.saveJoin("closed");
  await assert.rejects(joined("3050"), problem("taken"), "ni un número de la lista se registra solo");
  await assert.rejects(joined("3051"), problem("taken"), "ni un número nuevo");
  // Ataque directo a mano, sin pasar por la página: crear la cuenta también se rechaza
  const key = hex();
  const login = await loginOf("3052", ana.password);
  await denied(intruder.commit([
    server.create(`accounts/3052`, { password: ana.password, login, key, name: ana.name, phone: ana.phone, dept: ana.dept, self: true, changedAt: SERVER_TIME }),
    server.create(`login/${login}`, { number: "3052", key, name: ana.name, phone: ana.phone, dept: ana.dept }),
  ]), "cuenta escrita a mano en modo cerrado");
  // El propietario crea la cuenta y la persona entra
  await site.owner.savePeople([{ number: "3050", password: "clave-3050" }]);
  assert.equal((await enter("3050", "clave-3050")).me().number, "3050", "el propietario crea la cuenta y la persona entra");
  await site.owner.saveJoin("open");
});

test("domicilio: solo lo escribe y lo ve el propietario; no se pierde cuando la persona cambia sus datos o su contraseña", async () => {
  const { owner } = site;
  const phone = await joined("3071");
  const saved = async () => (await owner.readAccount("3071")).address;
  await owner.saveAddress("3071", "Calle 5 #12, Col. Centro");
  assert.equal(await saved(), "Calle 5 #12, Col. Centro");
  await phone.saveProfile({ phone: "4420001122" });
  await phone.changePassword(ana.password, "clave-nueva-1");
  assert.equal(await saved(), "Calle 5 #12, Col. Centro");
  const row = { number: "3071", name: "", phone: "", dept: "", password: "" };
  assert.equal((await owner.savePeople([{ ...row, name: "Ana López Ruiz" }], () => {}, true)).changed, 1);
  assert.equal(await saved(), "Calle 5 #12, Col. Centro", "una lista sin esa columna no lo borra");
  assert.deepEqual(await owner.savePeople([{ ...row, address: "Av. Zaragoza 8" }], () => {}, true), { created: 0, changed: 1, same: 0, waiting: 0 });
  assert.deepEqual(await owner.savePeople([{ ...row, address: "Av. Zaragoza 8" }], () => {}, true), { created: 0, changed: 0, same: 1, waiting: 0 }, "la misma lista no cambia nada");
  assert.equal(await phone.checkMe(true), true, "su teléfono sigue adentro");
  assert.equal((await owner.listPeople()).find(({ number }) => number === "3071").address, "Av. Zaragoza 8");
  const [food, bus] = [await site.vendor("comedor"), await site.vendor("transporte")];
  for (const [who, name] of [[intruder, "público"], [hr.direct, "RH"], [food.direct, "comedor"], [bus.direct, "transporte"]]) {
    await denied(who.get("accounts/3071"), `${name}: leer`);
    await denied(who.commit([server.merge("accounts/3071", { address: "Otra calle", changedAt: SERVER_TIME })]), `${name}: escribir`);
  }
  assert.equal("address" in (await intruder.get(`login/${phone.me().login}`)).data, false, "la entrada, que abre quien conoce la contraseña, no lo trae");
  await denied(owner.saveAddress("3071", "a".repeat(201)), "demasiado largo");
  await owner.savePeople([{ ...row, address: "" }]);
  assert.equal(await saved(), undefined, "se puede borrar");
});

test("red cortada justo al registrarse: la cuenta queda y la persona entra", async () => {
  let cut = true;
  const phone = device({ fetch: async (url, options) => {
    const response = await fetch(url, options);
    if (cut && String(url).includes(":commit")) { cut = false; throw new TypeError("network"); }
    return response;
  } });
  await phone.openPortal();
  await phone.signUp({ number: "3040", ...ana });
  assert.equal(phone.me().login, await loginOf("3040", ana.password));
  assert.equal(await phone.checkMe(true), true);
});

// ---------------------------------------------------------------- Tiempo extra
const extra = (change = {}) => ({ day: addDays(today, 7), start: "08:00", end: "16:00", need: 20, depts: [], text: "", textKo: "", closes: closingOf(addDays(today, 5), "15:00"), bus: true, ...change });

test("tiempo extra: la persona se inscribe y se arrepiente; todos ven el total y solo RH y el propietario, los nombres", async () => {
  const [id] = await site.owner.saveExtra([extra()]);
  const event = { id, day: addDays(today, 7) };
  const [one, two] = [await joined("4001"), await joined("4002", { name: "Beto Ruiz", dept: "logistica" })];
  await one.joinExtra(event, "yes");
  await two.joinExtra(event, "yes");
  await two.joinExtra(event, "no");
  await two.joinExtra(event, "yes");
  assert.equal((await device().countVotes("general", `extra-${id}`, ["yes"])).yes, 2, "el total lo ve cualquiera");
  assert.deepEqual((await hr.listSigned(id)).map(({ number, name, dept, state }) => [number, name, dept, state]).sort(), [["4001", "Ana López", "manufactura", "yes"], ["4002", "Beto Ruiz", "logistica", "yes"]]);
  let late = 0;
  const again = device({ now: () => Date.now() + late });
  await again.openPortal();
  await again.signIn("4001", ana.password);
  await again.loadExtra([event]);
  assert.equal(again.myExtra(id), "yes", "en otro teléfono sabe que ya se inscribió");
  await site.owner.joinExtraFor("4001", id, "no");
  await again.loadExtra([event]);
  assert.equal(again.myExtra(id), "yes", "no pregunta a cada momento");
  late = 11 * 60e3;
  await again.loadExtra([event]);
  assert.equal(again.myExtra(id), "no", "el propietario lo quitó de la lista y su teléfono se entera");
  await one.joinExtra(event, "yes");
  const bus = await site.vendor("transporte");
  for (const [who, name] of [[intruder, "público"], [bus.direct, "otra área"]]) {
    await denied(who.list(`extra/${id}/people`), `${name}: nombres`);
    await denied(who.get(`extra/${id}`), `${name}: detalle`);
  }
  const votes = (await server.list("areas/general/votes")).filter(({ data }) => data.tag.startsWith(`extra-${id}`));
  for (const vote of votes) assert.equal((await intruder.get(`extra/${id}/people/${vote.id}`)).data, null, "el voto público no lleva al renglón con el nombre");
  await one.joinExtra(event, "no");
  assert.equal((await device().countVotes("general", `extra-${id}`, ["yes"])).yes, 1);
});

test("tiempo extra de un departamento: quien es de otro también se inscribe, y se ve de cuál es cada quien", async () => {
  const [id] = await site.owner.saveExtra([extra({ depts: ["manufactura"] })]);
  const event = { id, day: extra().day };
  for (const [number, dept] of [["4101", "manufactura"], ["4102", "manufactura"], ["4103", "hr"], ["4104", "hr"]]) await (await joined(number, { dept })).joinExtra(event, "yes");
  const undecided = await enter("4104");
  await undecided.loadExtra([event]);
  await undecided.joinExtra(event, "no");
  assert.deepEqual((await hr.listSigned(id)).filter(({ state }) => state === "yes").map(({ number, dept }) => [number, dept]).sort(), [["4101", "manufactura"], ["4102", "manufactura"], ["4103", "hr"]]);
  for (const who of [hr, site.owner]) assert.deepEqual(await who.countSigned(id, ["manufactura", "hr", "logistica"]), { manufactura: 2, hr: 1, logistica: 0, "": 0 });
  assert.deepEqual(await site.owner.countSigned(id, ["manufactura"]), { manufactura: 2, "": 1 }, "si su departamento ya no existe, la persona sigue contando");
  await denied((await site.vendor("comedor")).countSigned(id, ["hr"]), "otra área");
});

test("directo: nadie se inscribe después del cierre, por otra persona, con otro departamento ni infla el total", async () => {
  const [open, closed, only, cancelled] = await site.owner.saveExtra([extra(), extra({ closes: Date.now() - 1000 }), extra({ depts: ["hr"] }), extra({ cancelled: true })]);
  const phone = await joined("4010");
  const { key, login, number, name, dept } = phone.me();
  const other = (await joined("4011")).me();
  const write = async ({ event = open, state = "yes", person = {}, signer = {}, owner = key, parts = [0, 1, 2], tag = state } = {}) => {
    const me = { key, login, number, ...signer };
    const vote = await sha(`${me.key}|general/extra-${event}`);
    const all = [
      server.set(`stubs/${vote}`, { ...me, about: `general/extra-${event}`, at: SERVER_TIME }),
      server.set(`extra/${event}/people/${await sha(`${signer.key ?? owner}|extra/${event}`)}`, { number, name, dept, state, vote, at: SERVER_TIME, ...person }),
      server.set(`areas/general/votes/${vote}`, { tag: `extra-${event}|${tag}`, day: today }),
    ];
    return parts.map((n) => all[n]);
  };
  await assert.rejects(phone.joinExtra({ id: closed, day: extra().day }, "yes"), problem("refused"), "ya cerró");
  await assert.rejects(phone.joinExtra({ id: cancelled, day: extra().day }, "yes"), problem("refused"), "se canceló");
  for (const [message, change] of Object.entries({
    "sin talón": { parts: [1, 2] }, "voto sin renglón en la lista": { parts: [0, 2] }, "renglón sin voto": { parts: [0, 1] }, "el voto dice otra cosa": { tag: "no" }, "a nombre de otra persona": { person: { number: "4011" } }, "con otro nombre": { person: { name: "Falso" } },
    "con otro departamento": { person: { dept: "hr" } }, "campo de más": { person: { note: "x" } }, "con la llave de otra persona": { signer: { key: other.key } }, "un día que no existe": { event: newId(Date.now(), new Uint8Array(16)) },
  })) await denied(intruder.commit(await write(change)), message);
  await denied(intruder.commit(await write({ event: only, person: { dept: "hr" } })), "decir que es del departamento que abrió el día");
  await intruder.commit(await write()); // escrito a mano, pero correcto
  await denied(intruder.commit(await write({ owner: other.key })), "sus datos en el renglón de otra persona");
  await denied(hr.direct.commit(await write({ event: closed })), "RH tampoco inscribe fuera de tiempo");
  await site.owner.joinExtraFor("4010", closed, "yes"); // el propietario sí corrige después del cierre
  assert.deepEqual((await hr.listSigned(closed)).map(({ number: each, state }) => [each, state]), [["4010", "yes"]]);
  for (const who of [intruder, hr.direct, (await site.vendor("comedor")).direct]) await denied(who.commit([server.create(`extra/${newId(Date.now(), new Uint8Array(16))}`, { day: today })]), "crear un día sin ser el propietario");
});

test("asistencia: RH marca quién trabajó y no puede cambiar nada más; al cambiar de departamento se corrige la lista", async () => {
  const [id] = await site.owner.saveExtra([extra()]);
  const phone = await joined("4020");
  await phone.joinExtra({ id, day: extra().day }, "yes", { route: "ruta1", stop: "Alameda" });
  await hr.saveWorked(id, [{ number: "4020", name: "" }]);
  assert.deepEqual((await site.owner.readExtra(id)).worked, [{ number: "4020", name: "" }]);
  await denied(hr.direct.commit([server.merge(`extra/${id}`, { worked: [], workedAt: SERVER_TIME, need: 1 })]), "cambiar el día");
  await denied((await site.vendor("comedor")).saveWorked(id, []), "otra área");
  await denied(intruder.commit([server.merge(`extra/${id}`, { worked: [], workedAt: SERVER_TIME })]), "público");
  await site.owner.savePeople([{ number: "4020", dept: "hr", name: "Ana Actualizada" }]);
  assert.deepEqual((await hr.listSigned(id)).map(({ name, dept }) => [name, dept]), [["Ana Actualizada", "hr"]]);
  const bus = await site.vendor("transporte");
  assert.deepEqual((await bus.listRiders("ruta1", ["week", extra().day])).map(({ number, name, when }) => [number, name, when]), [["4020", "Ana Actualizada", extra().day]]);
  await site.owner.saveExtra([{ id, ...extra({ need: 30 }) }]);
  assert.deepEqual([(await site.owner.readExtra(id)).worked.length, (await device().openPortal()).extra[id].need], [1, 30], "corregir el día conserva la asistencia");
  const other = await enter("4020");
  assert.deepEqual(Object.keys(await other.readRides([extra().day])), [extra().day], "en otro teléfono también ve su camión de ese día");
  await phone.joinExtra({ id, day: extra().day }, "no"); // al arrepentirse también deja su lugar en el camión. El teléfono todavía no sabía que cambió de departamento
  assert.deepEqual(await bus.listRiders("ruta1", [extra().day]), []);
  await site.owner.removeExtra(id);
  assert.deepEqual([await site.owner.readExtra(id), (await device().openPortal()).extra[id]], [null, undefined]);
});

test("tiempo extra: borrar un día quita la lista y el camión que se pidió para ir; quien ese día va a otro conserva el suyo, y nadie más puede borrarlo", async () => {
  const { owner } = site;
  const day = addDays(today, 9); // un día que no usa otra prueba
  const [id, other, off] = await owner.saveExtra([extra({ day }), extra({ day, start: "16:00", end: "20:00" }), extra({ day, start: "20:00", end: "23:00" })]);
  const bus = await site.vendor("transporte");
  const riding = async () => (await bus.listRiders("ruta7", [day])).map(({ number }) => number).sort();
  const ride = { route: "ruta7", stop: "Norte" };
  const [only, both, quit, gone] = [await joined("4041"), await joined("4042"), await joined("4043"), await joined("4044")];
  await only.joinExtra({ id, day }, "yes", ride);
  await only.saveRide("week", { ...ride, days: [1], skip: [] });
  for (const event of [id, other]) await both.joinExtra({ id: event, day }, "yes", ride);
  for (const answer of ["yes", "no"]) await quit.joinExtra({ id, day }, answer);
  for (const event of [id, off]) await gone.joinExtra({ id: event, day }, "yes", ride);
  await owner.saveExtra([{ id: off, ...extra({ day, start: "20:00", end: "23:00", cancelled: true }) }]);
  for (let i = 0; i < 3; i++) await server.commit(Array.from({ length: 150 }, (_, n) => server.create(`extra/${id}/people/${hex()}`, { number: `9${i}${n}`, name: "Persona", dept: "hr", state: "yes", vote: hex(), at: SERVER_TIME }))); // una lista larga
  assert.deepEqual(await riding(), ["4041", "4042", "4044"]);

  for (const [who, name] of [[hr, "RH"], [bus, "transporte"], [await site.vendor("comedor"), "comedor"]]) await denied(who.removeExtra(id), name);
  for (const [who, name] of [[intruder, "público"], [hr.direct, "RH"]]) await denied(who.commit([server.remove(`extra/${id}`)]), `directo, ${name}`);
  assert.deepEqual([(await hr.listSigned(id)).length, (await device().openPortal()).extra[id].cancelled], [454, false], "todo sigue igual");

  await owner.removeExtra(id);
  assert.deepEqual([await owner.readExtra(id), (await hr.listSigned(id)).length, (await device().openPortal()).extra[id]], [null, 0, undefined]);
  assert.deepEqual(await riding(), ["4042"], "al otro día de esa fecha todavía va alguien; el que ya estaba cancelado no cuenta");
  assert.deepEqual((await bus.listRiders("ruta7", ["week"])).map(({ number }) => number), ["4041"], "el camión de todas las semanas no se toca");
  assert.deepEqual((await hr.listSigned(other)).map(({ number }) => number), ["4042"]);
  const late = await enter("4043"); // su teléfono todavía muestra el botón
  await assert.rejects(late.joinExtra({ id, day }, "yes"), problem("refused"));
  await owner.removeExtra(id); // repetirlo no falla: la primera vez pudo cortarse la red a la mitad
});

test("archivo de tiempo extra: los días entre dos fechas con sus inscritos y su traslado; RH sin el traslado y otra área nada", async () => {
  const { owner } = site;
  const [first, second, away] = [addDays(today, 11), addDays(today, 12), addDays(today, 13)];
  const ids = await owner.saveExtra([first, second, away].map((day) => extra({ day })));
  const [one, two] = [await joined("4051"), await joined("4052", { phone: "4425022000" })];
  await one.joinExtra({ id: ids[0], day: first }, "yes", { route: "ruta8", stop: "Sur" });
  for (const [i, day] of [[0, first], [1, second], [2, away]]) await two.joinExtra({ id: ids[i], day }, "yes");
  for (const who of [owner, hr]) {
    const events = (await who.listExtraDays(first, second)).filter(({ id }) => ids.includes(id));
    assert.deepEqual(events.map(({ id, day }) => [id, day]).sort(), [[ids[0], first], [ids[1], second]].sort());
    assert.deepEqual((await who.listSignedOf(ids.slice(0, 2))).map((people) => people.map(({ number }) => number).sort()), [["4051", "4052"], ["4052"]]);
  }
  const [trips, later] = await owner.readTrips([{ day: first, numbers: ["4051", "4052"] }, { day: second, numbers: ["4052"] }]);
  assert.deepEqual([[...trips.keys()], trips.get("4051").single.stop, trips.get("4052").single, [...later.keys()], later.get("4052").phone], [["4051", "4052"], "Sur", null, ["4052"], "4425022000"]);
  await denied((await site.vendor("comedor")).listExtraDays(first, second), "comedor");
  await denied((await site.vendor("comedor")).listSignedOf(ids), "comedor: nombres");
});

test("baja: sale de los días de tiempo extra que vienen y del camión", async () => {
  const [id] = await site.owner.saveExtra([extra()]);
  const phone = await joined("4030");
  const bus = await site.vendor("transporte");
  await phone.joinExtra({ id, day: extra().day }, "yes", { route: "ruta9", stop: "Centro" });
  await phone.saveRide("week", { route: "ruta9", stop: "Centro", days: [1, 2], skip: [] });
  assert.equal((await bus.listRiders("ruta9", ["week", extra().day])).length, 2);
  await site.owner.removePerson("4030", true);
  assert.equal((await device().countVotes("general", `extra-${id}`, ["yes"])).yes, 0);
  assert.deepEqual(await bus.listRiders("ruta9", ["week", extra().day]), []);
  assert.equal(await phone.checkMe(true), false);
});

// ---------------------------------------------------------------- Camión
test("camión: la persona se inscribe, avisa qué día no sube y deja su lugar; solo transporte ve su celular", async () => {
  const phone = await joined("5001");
  const bus = await site.vendor("transporte");
  await phone.saveRide("week", { route: "ruta1", stop: "Alameda", days: [1, 2, 3, 4, 5], skip: [] });
  await phone.saveRide("week", { route: "ruta1", stop: "Alameda", days: [1, 2, 3, 4, 5], skip: [addDays(today, -3), addDays(today, 1)] });
  const [rider] = await bus.listRiders("ruta1", ["week"]);
  assert.deepEqual([rider.number, rider.name, rider.phone, rider.stop, rider.skip], ["5001", "Ana López", "4421234567", "Alameda", [addDays(today, 1)]], "los días que ya pasaron no se guardan");
  assert.equal(await bus.countRiders("ruta1", "week"), 1);
  assert.deepEqual((await (await enter("5001")).readRides()).week.stop, "Alameda", "en otro teléfono también");
  await phone.saveRide(addDays(today, 6), { route: "ruta1", stop: "Alameda", days: [], skip: [] });
  await phone.saveProfile({ phone: "4429998877" });
  assert.deepEqual((await bus.listRiders("ruta1", ["week", addDays(today, 6)])).map(({ phone: cell }) => cell), ["4429998877", "4429998877"], "transporte ve el celular nuevo, también el día suelto");
  await phone.leaveRide(addDays(today, 6));
  const food = await site.vendor("comedor");
  for (const [who, name] of [[intruder, "público"], [food.direct, "comedor"], [hr.direct, "RH"]]) {
    await denied(who.list("bus"), `${name}: pasajeros`);
    await denied(who.list("boarding"), `${name}: quién subió`);
    await denied(who.commit([server.remove(`bus/${rider.id}`)]), `${name}: borrar`);
    await denied(who.commit([server.merge(`bus/${rider.id}`, { free: true })]), `${name}: permitir otra parada`);
  }
  const { key, login, number } = phone.me();
  const write = (change, about = "bus/week") => [server.set(`stubs/${rider.id}`, { key, login, number, about, at: SERVER_TIME }), server.set(`bus/${rider.id}`, { list: "week|ruta1", when: "week", route: "ruta1", stop: "Alameda", days: [1], skip: [], free: false, number, name: "Ana López", phone: "4429998877", dept: "manufactura", at: SERVER_TIME, ...change })];
  for (const [message, change] of Object.entries({ "celular de otra persona": { phone: "4420000000" }, "otro nombre": { name: "Falso" }, "lista equivocada": { list: "week|ruta2" }, "sin parada": { stop: "" }, "sin días y contada": { days: [] }, "permiso que se da sola": { free: true }, "campo de más": { note: "x" }, "otro día": { when: "2027-01-10", list: "2027-01-10|ruta1" } })) await denied(intruder.commit(write(change)), message);
  await denied(intruder.commit(write({}).slice(1)), "sin talón");
  await intruder.commit(write({}));
  await phone.saveRide("week", { route: "ruta1", stop: "Alameda", days: [], skip: [] });
  assert.deepEqual([await bus.countRiders("ruta1", "week"), (await bus.listRiders("ruta1", ["off"])).map(({ number: each }) => each)], [0, ["5001"]], "sale de la cuenta, pero su parada queda apartada");
});

test("camión: cada persona elige su parada una sola vez; puede elegir otra si transporte lo permite o si la suya ya no está publicada", async () => {
  const bus = await site.vendor("transporte");
  const route = { kind: "route", title: "Ruta 7", text: "", from: today, to: addDays(today, 90), urgent: false, shift: "", stops: [{ time: "05:50", name: "Alameda" }, { time: "06:05", name: "Av. 5 de Febrero" }, { time: "06:20", name: "Centro" }] };
  await bus.publish("transporte", route);
  const read = async () => (await device().openPortal()).transporte.posts.find(({ title }) => title === route.title);
  const { id } = await read();
  const [phone, other] = [await joined("5020"), await joined("5021")];
  assert.deepEqual((await device().openPortal()).transporte.stops[`${id}|Av. 5 de Febrero`], addDays(today, 90), "la página anota qué paradas están publicadas");
  const choose = (who, stop, where = id) => who.saveRide("week", { route: where, stop, days: [1, 2, 3, 4, 5], skip: [] });
  await choose(phone, "Alameda");
  await choose(other, "Alameda");
  assert.deepEqual(await bus.countStops([await read()]), { [id]: { total: 2, stops: { Alameda: 2, "Av. 5 de Febrero": 0, Centro: 0 } } });
  const stays = async (message) => {
    await assert.rejects(choose(phone, "Centro"), problem("refused"), `${message}: otra parada`);
    await assert.rejects(choose(phone, "Alameda", "ruta8"), problem("refused"), `${message}: otra ruta`);
    await assert.rejects(phone.leaveRide("week"), problem("refused"), `${message}: borrarla para volver a empezar`);
  };
  await stays("ya eligió");
  await phone.saveRide("week", { route: id, stop: "Alameda", days: [6], skip: [] }); // sus días sí
  await phone.saveRide("week", { route: id, stop: "Alameda", days: [], skip: [] });
  await stays("dejó su lugar");
  await choose(phone, "Alameda");

  const [rider] = (await bus.listRiders(id, ["week"])).filter(({ number }) => number === "5020");
  await denied(bus.direct.commit([server.merge(`bus/${rider.id}`, { free: true, stop: "Centro" })]), "transporte no la cambia por ella");
  await bus.freeRider(rider);
  assert.equal((await phone.readRides([], true)).week.free, true, "la persona se entera");
  await phone.saveProfile({ phone: "4425550199" }); // guardar otra cosa no gasta el permiso
  const { key, login, number, name, phone: cell, dept } = phone.me();
  await denied(intruder.commit([
    server.set(`stubs/${rider.id}`, { key, login, number, about: "bus/week", at: SERVER_TIME }),
    server.set(`bus/${rider.id}`, { list: `week|${id}`, when: "week", route: id, stop: "Centro", days: [1], skip: [], free: true, number, name, phone: cell, dept, at: SERVER_TIME }),
  ]), "elegir otra y guardarse el permiso");
  await choose(phone, "Centro");
  await assert.rejects(choose(phone, "Alameda"), problem("refused"), "el permiso sirve una vez");
  assert.deepEqual((await bus.countStops([await read()]))[id], { total: 2, stops: { Alameda: 1, "Av. 5 de Febrero": 0, Centro: 1 } });

  await bus.changePost("transporte", await read(), { stops: route.stops.slice(0, 2) }); // quitan la parada Centro
  await choose(phone, "Av. 5 de Febrero");
  await assert.rejects(choose(phone, "Alameda"), problem("refused"), "la nueva también se elige una vez");
  await assert.rejects(choose(other, "Av. 5 de Febrero"), problem("refused"), "a quien conserva su parada no le cambia nada");
  await bus.changePost("transporte", await read(), { to: addDays(today, -1) }); // la ruta venció
  await choose(other, "Av. 5 de Febrero");
  await bus.removePost("transporte", await read());
  await choose(phone, "Alameda", "ruta9");
});

test("camión: lo que se guardó antes de la parada única sirve igual después de instalar esta versión", async () => {
  const bus = await site.vendor("transporte");
  await bus.publish("transporte", { kind: "route", title: "Ruta 8", text: "", from: today, to: addDays(today, 90), urgent: false, shift: "", stops: [{ time: "05:50", name: "Alameda" }, { time: "06:05", name: "Centro" }] });
  const { id } = (await device().openPortal()).transporte.posts.find(({ title }) => title === "Ruta 8");
  const [phone, other] = [await joined("5022"), await joined("5023")];
  const choose = (who, stop) => who.saveRide("week", { route: id, stop, days: [1], skip: [] });
  await Promise.all([phone, other].map((who) => choose(who, "Alameda")));
  // Como estaba en la base: inscripciones sin permiso anotado, una en una parada que ya habían quitado, y rutas sin su lista de paradas
  const { settings, transporte: { stops, ...routes } } = (await server.get("public/portal")).data;
  const { join, ...chosen } = settings;
  const rides = await server.list("bus", { where: ["list", "EQUAL", `week|${id}`] });
  await server.commit([
    server.merge("public/portal", { settings: chosen, transporte: routes }),
    ...rides.map(({ id: ride, data: { free, ...data } }) => server.set(`bus/${ride}`, { ...data, at: SERVER_TIME, ...(data.number === "5023" && { stop: "Plaza" }) })),
  ]);
  await choose(phone, "Alameda");
  await assert.rejects(choose(other, "Centro"), problem("refused"), "sin la lista, el servidor no puede saber que Plaza ya no está");
  deploy("preparar");
  const ready = (await server.get("public/portal")).data;
  assert.deepEqual([ready.transporte, ready.settings], [{ ...routes, stops }, { ...chosen, join: "closed" }], "completa lo que falta y no toca lo demás");
  await choose(other, "Centro");
  await assert.rejects(choose(phone, "Centro"), problem("refused"), "quien ya tenía una parada publicada la conserva");
  await server.commit([server.merge("public/portal", { settings: { ...chosen, join: "list" } })]);
  deploy("preparar");
  assert.equal((await server.get("public/portal")).data.settings.join, "list", "lo que eligió el propietario no cambia al volver a instalar");
  await server.commit([server.merge("public/portal", { settings })]);
});

test("RH publica después de instalar esta versión, aunque la base traiga la marca del asistente que se retiró", async () => {
  const readPart = async () => (await server.get("public/portal")).data.nomina ?? {};
  await server.commit([server.merge("public/portal", { nomina: { ...(await readPart()), rulesAt: 1798561766307 } })]);
  const notice = { kind: "notice", title: "Vales de despensa", text: "", from: today, to: addDays(today, 3), urgent: false };
  await denied(hr.publish("nomina", notice), "con la marca, las reglas no reconocen su parte");
  const { rulesAt, ...rest } = await readPart();
  assert.equal(rulesAt, 1798561766307);
  deploy("preparar");
  assert.deepEqual(await readPart(), rest, "quita la marca y no toca lo demás");
  await hr.publish("nomina", notice);
  assert.deepEqual((await device().openPortal()).nomina.posts.map(({ title }) => title).slice(-1), ["Vales de despensa"]);
});

test("camión de tiempo extra: a quien sacan de la lista tampoco lo esperan ese día", async () => {
  const [id] = await site.owner.saveExtra([extra()]);
  const { day } = extra();
  const bus = await site.vendor("transporte");
  const phone = await joined("5010");
  await phone.joinExtra({ id, day }, "yes", { route: "ruta5", stop: "Centro" });
  assert.equal(await bus.countRiders("ruta5", day), 1);
  await site.owner.joinExtraFor("5010", id, "no");
  assert.equal(await bus.countRiders("ruta5", day), 0);
});

test("traslado: el propietario ve qué camión pidió cada inscrito, su celular y su domicilio; RH y transporte no", async () => {
  const { owner } = site;
  const [id] = await owner.saveExtra([extra()]);
  const event = { id, day: extra().day };
  const [asks, rides, none] = [await joined("5091"), await joined("5092", { phone: "4425022000" }), await joined("5093")];
  await asks.joinExtra(event, "yes", { route: "ruta6", stop: "Norte" });
  await rides.saveRide("week", { route: "ruta6", stop: "Sur", days: [0, 1, 2, 3, 4, 5, 6], skip: [] });
  await rides.joinExtra(event, "yes");
  await none.joinExtra(event, "yes");
  await owner.saveAddress("5093", "Calle 9 #4");
  const [trips] = await owner.readTrips([{ day: event.day, numbers: ["5091", "5092", "5093", "9999"] }]);
  assert.deepEqual([...trips.keys()], ["5091", "5092", "5093"], "quien no tiene cuenta no aparece");
  const brief = ({ single, week, ...trip }) => [trip, single && `${single.route} ${single.stop}`, week && `${week.route} ${week.stop}`];
  assert.deepEqual([...trips.values()].map(brief), [
    [{ phone: "4421234567", address: "" }, "ruta6 Norte", null], [{ phone: "4425022000", address: "" }, null, "ruta6 Sur"], [{ phone: "4421234567", address: "Calle 9 #4" }, null, null],
  ]);
  assert.equal((await owner.readTrips([{ day: event.day, numbers: [] }]))[0].size, 0);
  for (const [who, name] of [[hr, "RH"], [await site.vendor("transporte"), "transporte"]]) await denied(who.readTrips([{ day: event.day, numbers: ["5091"] }]), name);
});

// ---------------------------------------------------------------- Visitas
const visit = { name: "Juan Pérez", people: 2, plates: "ABC-123-D", day: addDays(today, 1), time: "10:00", reason: "Revisión del clima" };
test("visitas: las registra quien tiene cuenta, solo el propietario las autoriza y vigilancia nada más las ve", async () => {
  const phone = await joined("5101");
  await site.owner.setPassword("vigilancia", "clave-vigilancia-1");
  const guard = device();
  await guard.signInAdmin("vigilancia", "clave-vigilancia-1");
  const [id, second] = [await phone.sendVisit(visit), await phone.sendVisit({ ...visit, name: "Lucía Herrera", plates: "", day: today }, 1)];
  assert.equal(await site.owner.countNewVisits(), 2);
  const [saved] = (await site.owner.listNewVisits()).filter((each) => each.id === id);
  assert.deepEqual([saved.name, saved.people, saved.plates, saved.day, saved.number, saved.host, saved.phone, saved.dept, saved.status], ["Juan Pérez", 2, "ABC-123-D", visit.day, "5101", "Ana López", "4421234567", "manufactura", "new"]);
  for (const [who, name] of [[intruder, "público"], [hr.direct, "RH"], [(await site.vendor("comedor")).direct, "otra área"]]) {
    await denied(who.list("visits"), `${name}: lista`);
    await denied(who.commit([server.merge(`visits/${id}`, { status: "yes", reply: "", decidedAt: SERVER_TIME })]), `${name}: autorizar`);
  }
  assert.deepEqual((await guard.listVisits(today, addDays(today, 7))).map(({ name }) => name), ["Lucía Herrera", "Juan Pérez"], "vigilancia ve quién llega");
  await denied(guard.decideVisit({ id }, "yes"), "vigilancia: autorizar");
  await denied(guard.direct.commit([server.remove(`visits/${id}`)]), "vigilancia: borrar");
  await denied(site.owner.decideVisit({ id }, "new"), "volver a pendiente");
  await denied(site.owner.direct.commit([server.merge(`visits/${id}`, { status: "yes", reply: "", name: "Otra persona", decidedAt: SERVER_TIME })]), "cambiar quién viene");
  await site.owner.decideVisit({ id }, "yes");
  await site.owner.decideVisit({ id: second }, "no", "Ese día hay inventario");
  const mine = await phone.readVisits([id, second]);
  assert.deepEqual([mine.get(id).status, mine.get(second).status, mine.get(second).reply, mine.get(id).decidedAt > 0], ["yes", "no", "Ese día hay inventario", true]);
  await site.owner.decideVisit({ id }, "no", "Se canceló"); // también puede corregir su decisión
  assert.equal((await phone.readVisits([id])).get(id).status, "no");
  assert.deepEqual((await phone.mySent()).filter(({ kind }) => kind === "visit").map(({ text, item }) => [text, item]).sort(), [["Juan Pérez", id], ["Lucía Herrera", second]].sort(), "queda en su historial");
});

test("directo: nadie registra una visita sin cuenta, a nombre de otra persona, ya autorizada ni más de diez al día", async () => {
  const phone = await joined("5110");
  const { key, login, number } = phone.me();
  const other = (await joined("5111", { name: "Beto Ruiz", dept: "logistica" })).me();
  const write = async ({ data = {}, slot = `${today}_visit_0`, signer = {}, parts = [0, 1] } = {}) => {
    const me = { key, login, number, ...signer };
    const id = newId(Date.now(), crypto.getRandomValues(new Uint8Array(16)));
    const receipt = await sha(`${me.key}|${slot}`);
    const all = [
      server.create(`receipts/${receipt}`, { ...me, slot, item: id, createdAt: SERVER_TIME }),
      server.create(`visits/${id}`, { ...visit, number, host: "Ana López", phone: "4421234567", dept: "manufactura", status: "new", reply: "", receipt, createdAt: SERVER_TIME, ...data }),
    ];
    return parts.map((n) => all[n]);
  };
  for (const [message, change] of Object.entries({
    "sin recibo": { parts: [1] }, "con el recibo de una calificación": { slot: `${today}_rate_vigilancia` }, "la número once": { slot: `${today}_visit_10` }, "recibo de ayer": { slot: `${addDays(today, -1)}_visit_0` },
    "con la llave de otra persona": { signer: { key: other.key } }, "a nombre de otra persona": { data: { number: "5111", host: "Beto Ruiz" } }, "con otro celular": { data: { phone: "4420000000" } }, "ya autorizada": { data: { status: "yes" } },
    "con respuesta": { data: { reply: "Autorizada" } }, "para ayer": { data: { day: addDays(today, -1) } }, "fecha imposible": { data: { day: "mañana" } }, "cero personas": { data: { people: 0 } }, "cien personas": { data: { people: 100 } },
    "personas como texto": { data: { people: "2" } }, "sin nombre": { data: { name: "" } }, "placas raras": { data: { plates: "<b>" } }, "hora imposible": { data: { time: "a las 10" } }, "motivo enorme": { data: { reason: "x".repeat(121) } }, "campo de más": { data: { note: "x" } },
  })) await denied(intruder.commit(await write(change)), message);
  await denied(intruder.commit(await write({ slot: `${today}_visit_10`, parts: [0] })), "apartar el recibo de la número once");
  await intruder.commit(await write()); // escrito a mano, pero correcto
  await denied(intruder.commit(await write()), "dos con el mismo lugar");
  const busy = await joined("5112");
  for (let n = 0; n < 10; n++) await busy.sendVisit(visit, n);
  await assert.rejects(busy.sendVisit(visit), problem("full"), "diez al día");
});

// ---------------------------------------------------------------- Pasajeros del día
test("quién subió: lo guarda transporte por ruta y día, y se consulta entre dos fechas", async () => {
  const bus = await site.vendor("transporte");
  const list = { day: "2027-01-04", route: "ruta1", name: "Ruta 1", aboard: ["5001"], missing: [{ number: "5002", name: "Beto", note: "Enfermedad" }] };
  await bus.saveBoarding(list);
  const saved = await site.owner.readBoarding("2027-01-04", "ruta1");
  assert.deepEqual([saved.aboard, saved.missing], [list.aboard, list.missing]);
  await bus.saveBoarding({ ...list, day: "2027-02-01" });
  assert.deepEqual((await bus.listBoarding("2027-01-04", "2027-02-01")).map(({ day }) => day).sort(), ["2027-01-04", "2027-02-01"]);
  assert.deepEqual(await bus.listBoarding("2027-01-05", "2027-01-31"), []);
  await denied((await site.vendor("comedor")).listBoarding("2027-01-01", "2027-01-31"), "otra área: leer");
  await denied((await site.vendor("comedor")).saveBoarding(list), "otra área");
  await denied(bus.direct.commit([server.set("boarding/2027-01-05_ruta1", { ...list, month: "2027-01", at: SERVER_TIME })]), "con otra fecha en el nombre");
});

// ---------------------------------------------------------------- Avisos del propietario
test("avisos del propietario: solo él los publica, también sus archivos", async () => {
  const page = { bytes: new Uint8Array(1000), w: 100, h: 100 };
  const post = { kind: "event", title: "POSADA", text: "", day: "2026-12-24", from: "2026-12-20", to: "2026-12-24" };
  await site.owner.publish("master", post, { pages: [page] });
  const [saved] = (await device().openPortal()).master.posts;
  assert.equal(saved.title, "POSADA");
  const general = await (async () => { await site.owner.setPassword("general", "clave-general-1"); const panel = device(); await panel.signInAdmin("general", "clave-general-1"); return panel; })();
  for (const [who, name] of [[general, "otros servicios"], [hr, "RH"]]) {
    await denied(who.publish("master", post), `${name}: publicar`);
    await denied(who.direct.commit([server.merge("public/portal", { extra: {}, last: name === "RH" ? "nomina" : "general" })]), `${name}: tiempo extra`);
    await denied(who.direct.commit([server.remove(`files/${saved.pages[0].id}`)]), `${name}: archivo`);
  }
  await site.owner.removePost("master", saved);
  assert.equal((await server.get(`files/${saved.pages[0].id}`)).data, null);
});

test("asistente del reglamento: se retiró; lo que dejó guardado queda cerrado para todos", async () => {
  const paths = ["asked/pregunta", "gate/0", "catalog/reglas"];
  await server.commit(paths.map((path) => server.set(path, { text: "¿Pregunta?", at: SERVER_TIME })));
  for (const [who, name] of [[intruder, "público"], [hr.direct, "RH"], [site.owner.direct, "propietario"]]) for (const path of paths) {
    await denied(who.get(path), `${name}: leer ${path}`);
    await denied(who.commit([server.set(path, { text: "", at: SERVER_TIME })]), `${name}: cambiar ${path}`);
  }
});
