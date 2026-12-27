// Seguridad del registro, tiempo extra, camión y reglamento contra los emuladores oficiales. Ejecutar: npm run reglas
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { closingOf } from "../../web/js/agenda.js";
import { loginOf } from "../../web/js/backend.js";
import { addDays, dayOf, newId } from "../../web/js/logic.js";
import { SERVER_TIME } from "../../web/js/rest.js";
import { device, intruder, server, start } from "../apoyo.js";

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
    ["campo de más", { isOwner: true }], ["entrada con otro nombre", {}, { name: "Otra" }], ["entrada con otra llave", {}, { key: hex() }], ["entrada de otro número", {}, { number: "3010" }], ["sin decir que se registró sola", { self: false }],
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
    ["cambiando el departamento", renew({ dept: "hr" }, { dept: "hr" })], ["sin marcar que fue la persona", renew({ own: false })], ["contraseña corta", renew({ password: "123" })],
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

test("directo: nadie se inscribe después del cierre, por otra persona, desde otro departamento ni infla el total", async () => {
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
  await assert.rejects(phone.joinExtra({ id: only, day: extra().day }, "yes"), problem("refused"), "es para otro departamento");
  await assert.rejects(phone.joinExtra({ id: cancelled, day: extra().day }, "yes"), problem("refused"), "se canceló");
  for (const [message, change] of Object.entries({
    "sin talón": { parts: [1, 2] }, "voto sin renglón en la lista": { parts: [0, 2] }, "renglón sin voto": { parts: [0, 1] }, "el voto dice otra cosa": { tag: "no" }, "a nombre de otra persona": { person: { number: "4011" } }, "con otro nombre": { person: { name: "Falso" } },
    "con otro departamento": { person: { dept: "hr" } }, "campo de más": { person: { note: "x" } }, "con la llave de otra persona": { signer: { key: other.key } }, "un día que no existe": { event: newId(Date.now(), new Uint8Array(16)) },
  })) await denied(intruder.commit(await write(change)), message);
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
test("camión: la persona se inscribe, avisa qué día no sube y se da de baja; solo transporte ve su celular", async () => {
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
  }
  const { key, login, number } = phone.me();
  const write = (change, about = "bus/week") => [server.set(`stubs/${rider.id}`, { key, login, number, about, at: SERVER_TIME }), server.set(`bus/${rider.id}`, { list: "week|ruta1", when: "week", route: "ruta1", stop: "Centro", days: [1], skip: [], number, name: "Ana López", phone: "4429998877", dept: "manufactura", at: SERVER_TIME, ...change })];
  for (const [message, change] of Object.entries({ "celular de otra persona": { phone: "4420000000" }, "otro nombre": { name: "Falso" }, "lista equivocada": { list: "week|ruta2" }, "sin parada": { stop: "" }, "otro día": { when: "2027-01-10", list: "2027-01-10|ruta1" } })) await denied(intruder.commit(write(change)), message);
  await denied(intruder.commit(write({}).slice(1)), "sin talón");
  await intruder.commit(write({}));
  await phone.leaveRide("week");
  assert.deepEqual([await bus.listRiders("ruta1", ["week"]), await phone.readRides()], [[], {}]);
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
test("quién subió: lo guarda transporte por ruta y día, y se consulta por mes", async () => {
  const bus = await site.vendor("transporte");
  const list = { day: "2027-01-04", route: "ruta1", name: "Ruta 1", aboard: ["5001"], missing: [{ number: "5002", name: "Beto", note: "Enfermedad" }] };
  await bus.saveBoarding(list);
  const saved = await site.owner.readBoarding("2027-01-04", "ruta1");
  assert.deepEqual([saved.aboard, saved.missing], [list.aboard, list.missing]);
  assert.deepEqual((await bus.listBoarding("2027-01")).map(({ route }) => route), ["ruta1"]);
  await denied((await site.vendor("comedor")).saveBoarding(list), "otra área");
  await denied(bus.direct.commit([server.set("boarding/2027-01-05_ruta1", { ...list, month: "2027-01", at: SERVER_TIME })]), "con otra fecha en el nombre");
});

// ---------------------------------------------------------------- Avisos del propietario y reglamento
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

test("reglamento: se guarda cifrado; lo abre quien tiene cuenta y nadie más", async () => {
  const entries = [{ id: "r1", title: "Vacaciones", text: "Doce días el primer año." }];
  await hr.saveRules(entries);
  const version = (await device().openPortal()).nomina.rulesAt;
  const phone = await joined("6001");
  assert.deepEqual(await phone.readRules(version), entries);
  const { text } = (await intruder.get("catalog/reglas")).data;
  assert.ok(!Buffer.from(text, "base64").toString("latin1").includes("Vacaciones"), "lo que se puede descargar sin cuenta no se entiende");
  const food = await site.vendor("comedor");
  for (const [who, name] of [[intruder, "público"], [food.direct, "comedor"]]) {
    await denied(who.get("gate/0"), `${name}: llave`);
    await denied(who.commit([server.signFor("gate/0", { by: "a".repeat(64) }, ["a", "b", "c", "d"])]), `${name}: pedir la llave sin firmar`);
    await denied(who.commit([server.set("catalog/reglas", { text: "", at: SERVER_TIME })]), `${name}: cambiar el contenido`);
  }
  const { key, login, number } = phone.me();
  const stub = await sha(`${key}|gate/reglas`);
  const sign = (about = "gate/reglas") => server.set(`stubs/${stub}`, { key, login, number, about, at: SERVER_TIME });
  await denied(intruder.commit([sign(), { ...server.merge("gate/0", { by: stub, a: 1 }) }]), "cambiar la llave");
  await denied(intruder.commit([server.set(`stubs/${await sha(`${key}|comedor/x`)}`, { key, login, number, about: "comedor/x", at: SERVER_TIME }), server.signFor("gate/0", { by: await sha(`${key}|comedor/x`) }, ["a"])]), "con el talón de otra cosa");
  assert.deepEqual([await hr.openRules(), await site.owner.openRules()], [entries, entries]);
  await site.owner.saveRules([...entries, { id: "r2", title: "Uniforme", text: "Todos los días." }]);
  const next = (await device().openPortal()).nomina.rulesAt;
  assert.equal((await (await joined("6002")).readRules(next)).length, 2, "la versión nueva la abre quien entra después");
  await site.owner.removePerson("6001", true);
  await assert.rejects(phone.readRules(next), problem("stale"), "quien ya no tiene cuenta no abre lo nuevo");
});

test("preguntas sin respuesta: llegan a RH sin decir de quién son, cinco al día por persona", async () => {
  const phone = await joined("6010");
  for (let n = 0; n < 7; n++) await phone.leaveQuestion(`¿Pregunta ${n}?`);
  const questions = await hr.listQuestions();
  assert.equal(questions.length, 5);
  assert.ok(questions.every((question) => Object.keys(question).sort().join() === "at,id,text"));
  for (const who of [intruder, (await site.vendor("comedor")).direct]) await denied(who.list("asked"), "leer las preguntas");
  const { key, login, number } = phone.me();
  const about = `ask/${today}/7`;
  const id = await sha(`${key}|${about}`);
  await denied(intruder.commit([server.set(`stubs/${id}`, { key, login, number, about, at: SERVER_TIME }), server.create(`asked/${id}`, { text: "De más", at: SERVER_TIME })]), "más de cinco");
  await hr.removeQuestion(questions[0].id);
  assert.equal((await hr.listQuestions()).length, 4);
});
