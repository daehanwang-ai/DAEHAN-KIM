// Calendario del inicio: qué pasa cada día en la planta. Ejecutar: npm run logica
import { test } from "node:test";
import assert from "node:assert/strict";
import * as agenda from "../../web/js/agenda.js";
import { cleanPortal, cleanPost } from "../../web/js/logic.js";

const post = (id, more) => ({ id, title: id, from: "2026-12-20", to: "2027-01-31", at: 1, ...more });
const portal = {
  master: { posts: [
    post("posada", { kind: "event", title: "POSADA", day: "2026-12-24", time: "18:00", at: 5 }), post("descanso", { kind: "off", day: "2027-01-05", nobus: true, at: 4 }),
    post("vales", { kind: "notice", title: "Entrega de vales", at: 9 }), post("sin-fecha", { kind: "event" }), post("vieja", { kind: "notice", to: "2026-12-21" }),
  ] },
  extra: { e1: { day: "2027-01-10", start: "08:00", end: "16:00", need: 40, depts: [], closes: 1, at: 3 }, malo: { day: "mañana", start: "08:00", end: "16:00" } },
  transporte: { posts: [post("ruta1", { kind: "route", title: "Ruta 1" }), post("obras", { kind: "closed", day: "2027-01-06", routes: ["ruta1"] }), post("cambio", { kind: "notice", title: "Cambio de unidad", day: "2027-01-07" })] },
  comedor: { posts: [post("fumigacion", { kind: "closed", day: "2027-01-09", until: "2027-01-10" })] },
};
const read = () => ({ ...agenda.cleanAgenda(portal), areas: cleanPortal(portal) });

test("avisos del propietario y tiempo extra: se descarta lo que no tiene forma", () => {
  const { master, extra } = read();
  assert.deepEqual(master.map(({ id }) => id), ["vales", "posada", "descanso", "vieja"], "lo más nuevo primero; un evento sin fecha no vale");
  assert.deepEqual(extra.map(({ id, day, start, end, need, depts, cancelled }) => [id, day, start, end, need, depts, cancelled]), [["e1", "2027-01-10", "08:00", "16:00", 40, [], false]]);
  assert.deepEqual(agenda.cleanAgenda(undefined), { master: [], extra: [] });
  assert.deepEqual(agenda.cleanAgenda({ extra: "x", master: { posts: 5 } }), { master: [], extra: [] });
});

test("semana de lunes a domingo y mes completo", () => {
  assert.deepEqual(agenda.weekDays("2027-01-07"), ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09", "2027-01-10"]);
  const month = agenda.monthWeeks("2027-02");
  assert.equal(month.length, 4, "febrero de 2027 empieza en lunes y tiene 28 días");
  assert.deepEqual(agenda.monthWeeks("2027-01")[0], ["", "", "", "", "2027-01-01", "2027-01-02", "2027-01-03"]);
  assert.equal(agenda.monthWeeks("2027-01").flat().filter(Boolean).length, 31);
});

test("días festivos oficiales de México", () => {
  const named = (year) => Array.from({ length: 366 }, (_, n) => new Date(Date.UTC(year, 0, 1 + n)).toISOString().slice(0, 10)).filter((day) => day.startsWith(String(year)) && agenda.holidayOf(day));
  assert.deepEqual(named(2027), ["2027-01-01", "2027-02-01", "2027-03-15", "2027-05-01", "2027-09-16", "2027-11-15", "2027-12-25"]);
  assert.deepEqual(named(2030), ["2030-01-01", "2030-02-04", "2030-03-18", "2030-05-01", "2030-09-16", "2030-10-01", "2030-11-18", "2030-12-25"], "cada seis años, el cambio de gobierno");
});

test("lo de la semana: primero lo del propietario; un cierre de varios días sale en cada uno", () => {
  const week = agenda.agendaOf(read(), "2027-01-04", "2027-01-10", "2026-12-26");
  assert.deepEqual(week.map(({ day, type, id }) => [day, type, id]), [
    ["2027-01-05", "off", "descanso"], ["2027-01-06", "closed", "obras"], ["2027-01-07", "notice", "cambio"], ["2027-01-09", "closed", "fumigacion"], ["2027-01-10", "extra", "e1"],
  ]);
  assert.deepEqual(agenda.onDay(week, "2027-01-10").map(({ id }) => id), ["e1", "fumigacion"], "lo del propietario va antes que lo del comedor");
  assert.equal(week.find(({ id }) => id === "obras").area, "transporte");
  assert.deepEqual(agenda.agendaOf(read(), "2026-12-21", "2026-12-27", "2026-12-26").map(({ type, id }) => [type, id]), [["event", "posada"], ["holiday", "2026-12-25"]]);
  assert.deepEqual(agenda.agendaOf(read(), "2027-01-04", "2027-01-10", "2026-12-19").map(({ id }) => id), ["e1"], "lo programado para publicarse después todavía no se ve");
});

test("avisos sin fecha: los vigentes del propietario, el más nuevo primero; en el calendario quedan en el día en que se publicaron", () => {
  assert.deepEqual(agenda.undated(read().master, "2026-12-26").map(({ id }) => id), ["vales"]);
  const data = { ...read(), areas: cleanPortal({ ...portal, mro: { posts: [post("horario", { kind: "notice", title: "Horario de MRO", from: "2026-12-23" }), post("folleto", { kind: "doc", from: "2026-12-23" }), post("futuro", { kind: "notice", from: "2026-12-27" })] } }) };
  assert.deepEqual(agenda.postedOn(data, "2026-12-21", "2026-12-27", "2026-12-26").map(({ id, day, area, type }) => [id, day, area, type]), [["horario", "2026-12-23", "mro", "notice"]], "solo avisos, y no los que todavía no se publican");
  assert.deepEqual(agenda.postedOn(data, "2026-12-14", "2026-12-20", "2026-12-26").map(({ id }) => id), ["vales"], "los que ya vencieron no salen");
});

test("¿pasa el camión ese día?", () => {
  const data = read();
  assert.equal(agenda.isRunning(data, "ruta1", "2027-01-04", "2026-12-26"), true);
  assert.equal(agenda.isRunning(data, "ruta1", "2027-01-05", "2026-12-26"), false, "día de descanso sin camiones");
  assert.equal(agenda.isRunning(data, "ruta1", "2027-01-06", "2026-12-26"), false, "ruta con obras");
  assert.equal(agenda.isRunning(data, "ruta2", "2027-01-06", "2026-12-26"), true, "las demás sí pasan");
});

test("tiempo extra: hasta cuándo se puede inscribir alguien y si lo abrió otro departamento", () => {
  const extra = { id: "e1", day: "2027-01-10", start: "08:00", end: "16:00", depts: ["hr"], closes: 1000, cancelled: false };
  const state = (change, now = 500) => agenda.extraState({ ...extra, ...change }, now);
  assert.equal(state({}), "open");
  assert.equal(state({}, 1000), "closed");
  assert.equal(state({ cancelled: true }), "cancelled");
  assert.equal(agenda.isOther(extra, "hr"), false);
  assert.equal(agenda.isOther(extra, "manufactura"), true);
  assert.equal(agenda.isOther({ ...extra, depts: [] }, "manufactura"), false, "es de toda la planta");
  assert.equal(agenda.isOther(extra, ""), false, "la persona todavía no dice su departamento");
  assert.equal(agenda.closingOf("2027-01-08", "15:00"), Date.parse("2027-01-08T21:00:00Z"), "hora de Querétaro");
  assert.equal(agenda.hoursOf({ start: "22:00", end: "06:00" }), 8, "turno que cruza la medianoche");
});

test("una publicación vieja, sin los campos nuevos, sigue valiendo", () => {
  const old = cleanPost({ id: "a", kind: "notice", title: "Aviso", from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual([old.day, old.until, old.time, old.place, old.popup, old.nobus, old.routes, old.titleKo], ["", "", "", "", false, false, [], ""]);
  assert.equal(cleanPost({ id: "a", kind: "closed", title: "Sin fecha", from: "2026-12-01", to: "2026-12-31" }), null);
  assert.equal(cleanPost({ id: "a", kind: "off", title: "", from: "2026-12-01", to: "2026-12-31", day: "2026-12-10", until: "2026-12-09" }).until, "2026-12-10", "un final anterior al principio no cuenta");
});
