// Pruebas de la lógica de la versión web (web/js/logic.js). Ejecutar: npm run web:logica
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as L from "../../web/js/logic.js";

const kotlin = (name) =>
  fs.readFileSync(new URL(`../../app/src/main/java/com/example/${name}`, import.meta.url), "utf8");
// Querétaro es UTC-6: medianoche local = 06:00 UTC
const at = (iso) => Date.parse(iso);
const HOUR = 3600e3;

test("el día cambia a medianoche de Querétaro, no de UTC", () => {
  assert.equal(L.dayKey(at("2027-01-05T05:59:00Z")), "2027-01-04");
  assert.equal(L.dayKey(at("2027-01-05T06:00:00Z")), "2027-01-05");
  assert.equal(L.addDays("2026-12-31", 1), "2027-01-01");
});

test("un VOC por día: se libera al día siguiente", () => {
  const sent = at("2027-01-05T18:00:00Z");
  assert.equal(L.isLimitUsed(null, sent), false);
  assert.equal(L.isLimitUsed({ lastVocAt: sent }, at("2027-01-06T05:59:00Z")), true);
  assert.equal(L.isLimitUsed({ lastVocAt: sent }, at("2027-01-06T06:00:00Z")), false);
});

test("un reloj atrasado no libera un segundo VOC", () => {
  assert.equal(L.isLimitUsed({ lastVocAt: at("2027-01-06T18:00:00Z") }, at("2027-01-05T18:00:00Z")), true);
});

test("el código se acepta en minúsculas y con espacios", () => {
  assert.equal(L.normalizeCode(" semex 2027 "), "SEMEX2027");
  assert.equal(L.isCodeValid("SEMEX-2027"), true);
  assert.equal(L.isCodeValid("ABC"), false);
  assert.equal(L.isCodeValid("SEMEX_2027"), false);
});

test("al cambiar el código, todos deben registrarse otra vez", () => {
  assert.equal(L.isRegistered({ required: false, since: null, joinedAt: null }), true);
  assert.equal(L.isRegistered({ required: true, since: 100, joinedAt: null }), false);
  assert.equal(L.isRegistered({ required: true, since: 100, joinedAt: 100 }), true);
  assert.equal(L.isRegistered({ required: true, since: 101, joinedAt: 100 }), false);
});

const master = (email, coMasters = []) => L.resolveProfile({ email, emailVerified: true }, coMasters, null);
const manager = L.resolveProfile({ email: "Jefe@correo.com", emailVerified: true }, null,
  { email: "jefe@correo.com", active: true, channelIds: ["cafeteria"] });

test("es Master quien puede leer la lista de Masters; el propietario es el que no aparece en ella", () => {
  assert.equal(master("dueno@correo.com", ["co@correo.com"]).isOwner, true);
  assert.equal(master("Co@correo.com", ["co@correo.com"]).isOwner, false);
  assert.equal(master("Co@correo.com", ["co@correo.com"]).isMaster, true);
  assert.equal(L.administers(master("dueno@correo.com"), "cafeteria"), true);
});

test("el administrador solo gestiona sus áreas y el colaborador ninguna", () => {
  assert.equal(manager.isAreaAdmin, true);
  assert.equal(L.administers(manager, "cafeteria"), true);
  assert.equal(L.administers(manager, "commuter_bus"), false);
  const employee = L.resolveProfile({ email: "ana@correo.com", emailVerified: true }, null, null);
  assert.equal(employee.isAdmin, false);
  assert.equal(employee.title, "Colaborador");
});

test("sin correo verificado o con el acceso desactivado no hay permisos de responsable (igual que las reglas)", () => {
  const admin = { email: "jefe@correo.com", active: true, channelIds: ["cafeteria"] };
  assert.equal(L.resolveProfile({ email: "jefe@correo.com", emailVerified: false }, null, admin).isAdmin, false);
  assert.equal(L.resolveProfile({ email: "jefe@correo.com", emailVerified: true }, null, { ...admin, active: false }).isAdmin, false);
});

test("un VOC resuelto solo lo reabre un Master", () => {
  const ticket = { channelId: "cafeteria", status: "RESOLVED" };
  assert.equal(L.canChangeStatus(manager, ticket), false);
  assert.equal(L.canChangeStatus(manager, { ...ticket, status: "HOLD" }), true);
  assert.equal(L.canChangeStatus(manager, { channelId: "commuter_bus", status: "HOLD" }), false);
  assert.equal(L.canChangeStatus(master("dueno@correo.com"), ticket), true);
});

test("validación del VOC", () => {
  const ok = { subCategory: "Otros", title: "Ab", content: "12345", location: "", rating: 0 };
  assert.equal(L.validateVoc(ok), null);
  assert.match(L.validateVoc({ ...ok, subCategory: "" }), /subcategoría/);
  assert.match(L.validateVoc({ ...ok, title: " a " }), /título/);
  assert.match(L.validateVoc({ ...ok, title: "a".repeat(101) }), /título/);
  assert.match(L.validateVoc({ ...ok, content: "1234 " }), /detalle/);
  assert.match(L.validateVoc({ ...ok, content: "a".repeat(2001) }), /detalle/);
});

test("validación de publicaciones, avisos y enlaces", () => {
  const post = { title: "Menú", body: "", linkUrl: "", hasImage: true };
  assert.equal(L.validatePost(post), null);
  assert.match(L.validatePost({ ...post, hasImage: false }), /Agrega una imagen/);
  assert.equal(L.validatePost({ ...post, hasImage: false, linkUrl: "https://drive.google.com/x" }), null);
  for (const bad of ["http://a.com/x.pdf", "javascript:alert(1)", "https://a b.com", "drive.google.com/x"]) {
    assert.match(L.validatePost({ ...post, linkUrl: bad }), /https:\/\//, bad);
  }
  const notice = { title: "Auditoría", body: "Lunes", linkUrl: "", areaCount: 1 };
  assert.equal(L.validateNotice(notice), null);
  assert.match(L.validateNotice({ ...notice, areaCount: 0 }), /área/);
  assert.match(L.validateNotice({ ...notice, body: "  " }), /mensaje/);
});

test("un enlace guardado solo se abre si es https", () => {
  assert.equal(L.safeLink("https://drive.google.com/x"), "https://drive.google.com/x");
  assert.equal(L.safeLink("javascript:alert(1)"), null);
  assert.equal(L.safeLink(""), null);
});

test("un aviso enviado a varias áreas se muestra una sola vez", () => {
  const groups = L.groupNotices([
    { id: "1", groupId: "g1", channelName: "Transporte", title: "A", createdAt: 10 },
    { id: "2", groupId: "g1", channelName: "Comedor", title: "A", createdAt: 10 },
    { id: "3", groupId: "g2", channelName: "Comedor", title: "B", createdAt: 20 },
  ]);
  assert.deepEqual(groups.map((g) => [g.title, g.channelNames, g.ids]), [
    ["B", ["Comedor"], ["3"]],
    ["A", ["Comedor", "Transporte"], ["1", "2"]],
  ]);
});

const ticket = (over) => ({
  id: "abcdef99", userId: "u", channelId: "cafeteria", channelName: "Comedor", subCategory: "Otros", title: "Sopa fría",
  content: "Llegó fría", authorName: "Ana", anonymousRequested: false, urgency: "NORMAL", status: "SUBMITTED",
  commentCount: 0, rating: 0, createdAt: at("2027-01-06T18:00:00Z"), firstReplyAt: null, ...over,
});

test("la bandeja filtra por texto, folio, estado, área y urgencia", () => {
  const list = [
    ticket(),
    ticket({ id: "zz1111", title: "Ruta 4 tarde", channelId: "commuter_bus", commentCount: 1, status: "IN_REVIEW" }),
    ticket({ id: "zz2222", title: "Fuga", urgency: "CRITICAL", status: "RESOLVED", commentCount: 2 }),
    ticket({ id: "zz3333", title: "Baño", anonymousRequested: true, authorName: "Anónimo" }),
  ];
  const ids = (f) => L.filterTickets(list, f).map((t) => t.id);
  assert.deepEqual(ids({ query: "SOPA" }), ["abcdef99"]);
  assert.deepEqual(ids({ query: "abcdef" }), ["abcdef99"]);
  assert.deepEqual(ids({ query: "bano" }), ["zz3333"], "sin distinguir acentos");
  assert.deepEqual(ids({ state: "unanswered" }), ["abcdef99", "zz3333"]);
  assert.deepEqual(ids({ state: "pending" }), ["abcdef99", "zz1111", "zz3333"]);
  assert.deepEqual(ids({ state: "resolved" }), ["zz2222"]);
  assert.deepEqual(ids({ channelId: "commuter_bus" }), ["zz1111"]);
  assert.deepEqual(ids({ criticalOnly: true }), ["zz2222"]);
});

test("respuestas nuevas: solo las que aún no se han abierto", () => {
  const mine = [ticket({ id: "a", commentCount: 2 }), ticket({ id: "b", commentCount: 1 }), ticket({ id: "c" })];
  assert.deepEqual([...L.unreadTicketIds(mine, { a: 1, b: 1 })], ["a"]);
});

test("dashboard: mismas definiciones que la app", () => {
  // Miércoles 6 de enero de 2027, 12:00 en Querétaro; la semana empezó el lunes 4
  const now = at("2027-01-06T18:00:00Z");
  const tickets = [
    ticket({ id: "1", createdAt: now - 1 * HOUR }),
    ticket({ id: "2", createdAt: now - 50 * HOUR, urgency: "CRITICAL" }),
    ticket({ id: "3", createdAt: now - 10 * 24 * HOUR, status: "RESOLVED", commentCount: 1, firstReplyAt: now - 10 * 24 * HOUR + 12 * HOUR, rating: 4 }),
    ticket({ id: "4", createdAt: now - 100 * 24 * HOUR, status: "RESOLVED", commentCount: 1 }),
    ticket({ id: "5", createdAt: now - 2 * HOUR, channelId: "commuter_bus", commentCount: 1, firstReplyAt: now - 2 * HOUR + 36e5 / 2, rating: 1 }),
  ];
  const menus = [{ dateLabel: "2027-01-05", ratingSum: 9, ratingCount: 2 }, { dateLabel: "2026-01-05", ratingSum: 5, ratingCount: 1 }];
  const all = L.dashboard({ tickets, menus, channelId: null, now });
  assert.equal(all.weeks.length, 8);
  assert.equal(all.weeks.at(-1).label, "Esta sem.");
  assert.equal(all.weeks.at(-2).label, "28/12");
  assert.equal(all.periodTotal, 4);
  assert.equal(all.resolvedPercent, 25);
  assert.equal(all.unanswered, 2);
  assert.equal(all.unansweredOver48h, 1);
  assert.equal(all.openCritical, 1);
  assert.equal(all.avgFirstReplyHours, 6.25);
  assert.equal(all.menuAverage, 4.5);
  assert.equal(all.vocAverage, 4, "sin área elegida solo cuenta la calificación del comedor");
  assert.equal(all.weeks.at(-1).total, 3);
  const bus = L.dashboard({ tickets, menus, channelId: "commuter_bus", now });
  assert.equal(bus.periodTotal, 1);
  assert.equal(bus.menuAverage, null);
  assert.equal(bus.vocAverage, 1);
});

test("resumen por área: primero la que tiene más pendientes", () => {
  const channels = [{ id: "cafeteria", name: "Comedor" }, { id: "commuter_bus", name: "Transporte" }];
  const rows = L.areaSummary([ticket({ channelId: "commuter_bus" }), ticket({ channelId: "commuter_bus" }), ticket()], channels);
  assert.deepEqual(rows.map((r) => [r.name, r.total, r.open, r.unanswered]), [["Transporte", 2, 2, 2], ["Comedor", 1, 1, 1]]);
});

test("los menús solo se califican el mismo día y los 2 siguientes", () => {
  const now = at("2027-01-06T18:00:00Z");
  assert.equal(L.canRateMenu("2027-01-06", now), true);
  assert.equal(L.canRateMenu("2027-01-04", now), true);
  assert.equal(L.canRateMenu("2027-01-03", now), false);
  assert.equal(L.canRateMenu("2027-01-07", now), false);
  assert.equal(L.dayTitle("2027-01-06", now), "Hoy 06/01");
  assert.equal(L.dayTitle("2027-01-07", now), "Mañana 07/01");
  assert.equal(L.dayTitle("2027-01-05", now), "Ayer 05/01");
  assert.equal(L.dayTitle("2027-01-08", now), "Vie 08/01");
});

test("el turno sugerido depende de la hora de Querétaro", () => {
  assert.equal(L.currentMeal(at("2027-01-06T18:00:00Z")), "LUNCH");
  assert.equal(L.currentMeal(at("2027-01-07T02:00:00Z")), "LATE_NIGHT", "20:00");
  assert.equal(L.currentMeal(at("2027-01-07T11:59:00Z")), "LATE_NIGHT", "05:59");
  assert.equal(L.currentMeal(at("2027-01-07T12:00:00Z")), "LUNCH", "06:00");
});

test("las fechas se muestran en hora de Querétaro", () => {
  assert.equal(L.shortDate(at("2027-01-06T05:05:00Z")), "05/01 23:05");
});

test("Google no permite iniciar sesión dentro de otras apps: se detectan sus navegadores", () => {
  const ios = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
  assert.equal(L.isInAppBrowser(`${ios} Version/26.1 Mobile/15E148 Safari/604.1`), false);
  assert.equal(L.isInAppBrowser(`${ios} CriOS/143.0 Mobile/15E148 Safari/604.1`), false);
  assert.equal(L.isInAppBrowser(`${ios} Mobile/15E148 Instagram 400.0`), true);
  assert.equal(L.isInAppBrowser(`${ios} Mobile/15E148 KAKAOTALK 26.1`), true);
  assert.equal(L.isInAppBrowser(`${ios} Mobile/15E148 [FBAN/FBIOS;FBAV/500.0]`), true);
  assert.equal(L.isInAppBrowser("Mozilla/5.0 (Linux; Android 16; SM-S931B; wv) AppleWebKit/537.36 Version/4.0 Chrome/143.0 Mobile Safari/537.36"), true);
  assert.equal(L.isInAppBrowser("Mozilla/5.0 (Linux; Android 16; SM-S931B) AppleWebKit/537.36 SamsungBrowser/29.0 Chrome/140.0 Mobile Safari/537.36"), false);
});

test("los mensajes de validación y acceso son los mismos que en la app Android", () => {
  const sources = ["data/VocValidator.kt", "data/AreaContent.kt", "data/EmployeeAccess.kt", "data/DailyVocLimit.kt", "auth/AuthMessages.kt"].map(kotlin).join("\n").replaceAll('\\"', '"');
  for (const message of L.SHARED_MESSAGES) assert.ok(sources.includes(message), message);
});

test("las áreas iniciales son las mismas que crea la app Android", () => {
  const source = kotlin("data/VocModels.kt");
  assert.equal(L.DEFAULT_CHANNELS.length, 4);
  for (const channel of L.DEFAULT_CHANNELS) {
    for (const text of [channel.code, channel.name, channel.subtitle, channel.iconKey, channel.accentHex, channel.managerName, channel.managerEmail, ...channel.subCategories]) {
      assert.ok(source.includes(`"${text}"`), text);
    }
  }
});
