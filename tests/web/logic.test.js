// Pruebas de la lógica pura. Ejecutar: npm run logica
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as logic from "../../web/js/logic.js";
import { decode, encode } from "../../web/js/rest.js";

const at = (iso) => Date.parse(iso);

test("el día cambia a medianoche de Querétaro, no a la de Londres", () => {
  assert.equal(logic.dayOf(at("2026-12-25T05:59:59Z")), "2026-12-24");
  assert.equal(logic.dayOf(at("2026-12-25T06:00:00Z")), "2026-12-25");
  assert.equal(logic.clockOf(at("2026-07-01T18:05:00Z")), "12:05"); // sin horario de verano
});

test("semanas de lunes a domingo, también entre años", () => {
  assert.equal(logic.mondayOf("2026-12-24"), "2026-12-21");
  assert.equal(logic.mondayOf("2026-12-27"), "2026-12-21");
  assert.equal(logic.mondayOf("2026-12-28"), "2026-12-28");
  assert.equal(logic.mondayOf("2027-01-01"), "2026-12-28");
});

test("periodos: avanzar, retroceder, título y días", () => {
  assert.deepEqual(logic.movePeriod({ kind: "month", start: "2026-12" }, 1), { kind: "month", start: "2027-01" });
  assert.deepEqual(logic.movePeriod({ kind: "month", start: "2026-01" }, -1), { kind: "month", start: "2025-12" });
  assert.deepEqual(logic.movePeriod({ kind: "week", start: "2026-12-28" }, 1), { kind: "week", start: "2027-01-04" });
  assert.deepEqual(logic.movePeriod({ kind: "year", start: "2026" }, -1), { kind: "year", start: "2025" });
  assert.equal(logic.periodTitle({ kind: "week", start: "2026-12-28" }), "28 dic al 3 ene 2027");
  assert.equal(logic.periodTitle({ kind: "month", start: "2026-12" }), "Diciembre 2026");
  assert.deepEqual([["2026-12-24", "2026-12-24"], ["2026-12-21", "2026-12-27"], ["2026-12-24", "2027-12-23"]].map(([from, to]) => logic.rangeTitle(from, to)), ["24 dic", "21 dic al 27 dic", "24 dic 2026 al 23 dic 2027"]);
  assert.equal(logic.bucketsOf({ kind: "month", start: "2028-02" }).length, 29);
  assert.equal(logic.bucketsOf({ kind: "month", start: "2026-12" }).at(-1).tag, "d2026-12-31");
  assert.equal(logic.bucketsOf({ kind: "year", start: "2026" })[11].tag, "m2026-12");
  assert.deepEqual(logic.bucketsOf({ kind: "week", start: "2026-12-21" }).map(({ short }) => short), ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]);
});

test("solo se guardan en el equipo las cuentas de periodos terminados", () => {
  const today = "2026-12-24";
  assert.deepEqual(["d2026-12-23|5", "d2026-12-24|5", "s2026-12-14|5", "s2026-12-21|5", "m2026-11|5", "m2026-12|5"].map((tag) => logic.isClosedTag(tag, today)), [true, false, true, false, true, false]);
  assert.deepEqual(["d2026-12-24", "d2026-12-25", "m2026-12", "m2027-01"].map((tag) => logic.isFutureTag(tag, today)), [false, true, false, true]);
});

test("un envío por persona: VOC uno en total, estrellas y ánimos uno por área", () => {
  assert.equal(logic.slotOf("2026-12-24", "voc", "comedor"), logic.slotOf("2026-12-24", "voc", "limpieza"));
  assert.notEqual(logic.slotOf("2026-12-24", "rate", "comedor"), logic.slotOf("2026-12-24", "rate", "limpieza"));
});

test("identificadores: 25 caracteres, lo nuevo sale primero", () => {
  const ids = [1, 2, 3].map((n) => logic.newId(at("2026-12-24T00:00:00Z") + n * 1000, new Uint8Array(16).fill(n)));
  assert.ok(ids.every((id) => /^[0-9a-z]{25}$/.test(id)));
  assert.deepEqual([...ids].sort(), [...ids].reverse());
});

test("etiquetas de una calificación", () => {
  const tags = logic.ratingTags({ day: "2027-01-01", stars: 2, option: "cena", aspect: "sabor", comment: "Frío" });
  assert.equal(tags.length, 12);
  const withMenu = logic.ratingTags({ day: "2027-01-01", stars: 2, option: "cena", menu: "b", aspect: "sabor", comment: "Frío" });
  assert.equal(withMenu.length, 15);
  assert.ok(withMenu.includes("d2027-01-01|menu-b|2") && withMenu.includes("m2027-01|menu-b|2") && tags.every((tag) => withMenu.includes(tag)));
  assert.deepEqual(tags.slice(0, 4), ["d2027-01-01|2", "d2027-01-01|cena|2", "d2027-01-01|bad|sabor", "d2027-01-01|comment|bad"]);
  assert.ok(tags.includes("s2026-12-28|2") && tags.includes("m2027-01|2"));
});

test("una mala calificación necesita motivo", () => {
  const rating = { stars: 2, option: "comida", aspect: "", comment: "" };
  assert.match(logic.ratingProblem("comedor", rating), /qué falló/);
  assert.equal(logic.ratingProblem("comedor", { ...rating, aspect: "sabor" }), null);
  assert.equal(logic.ratingProblem("comedor", { ...rating, stars: 3 }), null);
  assert.match(logic.ratingProblem("comedor", { ...rating, stars: 4, option: "" }), /servicio/);
  assert.equal(logic.ratingProblem("general", { ...rating, stars: 4, option: "" }), null);
  assert.ok(logic.ratingProblem("comedor", { ...rating, stars: 0 }));
});

test("número de empleado: distintas formas de escribirlo son la misma persona", () => {
  assert.deepEqual(["00123", " 0123 ", "123", "1-23"].map(logic.cleanNumber), ["123", "123", "123", "123"]);
  assert.equal(logic.cleanNumber("ab-0012"), "AB0012");
  assert.deepEqual(["123", "AB0012", "0", "1", "1234567890123"].map(logic.isNumber), [true, true, false, false, false]);
});

test("contraseña de empleado: ni corta, ni obvia, ni igual al número", () => {
  const cases = { "": /Falta/, 12345: /al menos 6/, "con espacio": /espacios/, 123456: /adivinar/, 987654: /adivinar/, 777777: /adivinar/, "0070451": /número de empleado/, ["x".repeat(41)]: /máximo/ };
  for (const [password, message] of Object.entries(cases)) assert.match(logic.employeePasswordProblem(password, "70451"), message, password);
  for (const password of ["semex-70", "482913", "a1b2c3"]) assert.equal(logic.employeePasswordProblem(password, "70451"), null);
  assert.match(logic.randomDigits(new Uint8Array([0, 10, 255, 9, 100, 7, 33, 41])), /^1\d{7}$/);
});

test("lista de Excel: encabezado, separadores, renglones malos y contraseñas repetidas", () => {
  const { rows, wrong, shared } = logic.readAccounts("Número\tContraseña\r\n00451\tclave-1a\r\n\r\n452;clave-2b\n453, clave-1a\n454 clave-4d\n455\n456\t123\n0451\tclave-9z\n\u00f1\tclave-0k");
  assert.deepEqual(rows, [{ number: "451", password: "clave-1a" }, { number: "452", password: "clave-2b" }, { number: "453", password: "clave-1a" }, { number: "454", password: "clave-4d" }]);
  assert.deepEqual(wrong.map(({ line, text }) => [line, text]), [[7, "455"], [8, "456"], [9, "0451"], [10, "\u00f1"]]);
  assert.match(wrong[0].problem, /Falta/);
  assert.match(wrong[2].problem, /repetido/);
  assert.equal(shared, 2);
  assert.deepEqual(logic.readAccounts("451\tclave-1a").rows.length, 1, "sin encabezado no se pierde el primero");
});

test("lista de empleados: el CSV descargado se vuelve a subir igual, también después de pasar por Excel", () => {
  const accounts = [["451", "clave-1a"], ["A77", "004821"], ["460", "12345678901234567"], ["461", "a,b;c\"d1"], ["462", "=suma1+2"], ["463", "1E50000"]].map(([number, password]) => ({ number, password, login: "x" }));
  const file = logic.accountsCsv(accounts);
  assert.ok(file.startsWith("\ufeff\"Número de empleado\",\"Contraseña\"\r\n"));
  assert.ok(file.includes('"A77","=""004821"""'), "Excel no le quita los ceros");
  const read = (text) => { const { rows, wrong } = logic.readAccounts(text.replace(/^\ufeff/, "")); assert.deepEqual(wrong, []); return rows; };
  assert.deepEqual(read(file), accounts.map(({ number, password }) => ({ number, password })));
  assert.deepEqual(read("N\u00famero de empleado,Contrase\u00f1a\r\n451,clave-1a\r\nA77,004821\r\n,\r\n"), [{ number: "451", password: "clave-1a" }, { number: "A77", password: "004821" }]);
  assert.deepEqual(read("Número;Contraseña\r\n451;clave-1a"), [{ number: "451", password: "clave-1a" }]);
  assert.deepEqual(read(logic.accountsCsv([])), [], "sin cuentas sirve de formato vacío");
  // Sin contraseña: se asigna sola. Vale con la celda vacía o con una sola columna de números, no con un renglón a medias
  const blank = (text) => { const { rows, wrong, blanks, shared } = logic.readAccounts(text); return [rows.map(({ number, password }) => `${number}:${password}`), wrong.length, blanks, shared]; };
  assert.deepEqual(blank("Número,Contraseña\r\n451,\r\n452,clave-2b\r\n453,"), [["451:", "452:clave-2b", "453:"], 0, 2, 0]);
  assert.deepEqual(blank("451\t\n452\tclave-2b"), [["451:", "452:clave-2b"], 0, 1, 0]);
  assert.deepEqual(blank("Número\n451\n452\n453"), [["451:", "452:", "453:"], 0, 3, 0]);
  assert.deepEqual(blank("451 clave-1a\n452"), [["451:clave-1a"], 1, 0, 0]);
});

test("coreano: frases completas, con datos dentro, fechas y listas; lo desconocido se queda igual", async () => {
  const { missing, readDictionary, translate } = await import("../../web/js/idioma.js");
  assert.equal(translate("Guardar"), "Guardar", "en español no cambia nada");
  readDictionary((await import("../../web/js/ko.js")).default);
  for (const [es, ko] of Object.entries({
    " Guardar ": " 저장 ", "Hoy calificaste 4 de 5": "오늘 5점 중 4점을 주셨습니다", "En 1 h 15 min": "1시간 15분 후", "15 min de retraso": "15분 지연", "Entrar a Comedor": "식당 로그인",
    "Mar 8 dic": "12월 8일(화)", "28 dic 2026 al 3 ene 2027": "2026년 12월 28일 ~ 2027년 1월 3일", "21 dic al 27 dic 2026": "2026년 12월 21일 ~ 12월 27일", "28 dic al 3 ene 2027": "2026년 12월 28일 ~ 2027년 1월 3일", "21 dic al 27 dic": "12월 21일 ~ 12월 27일", "Diciembre 2026": "2026년 12월", "hoy, 10:30": "오늘, 10:30", Mar: "화", mar: "3월",
    "leche, picante": "우유, 매움", "Activa. Cambió: mar 8 dic, 10:00": "권한 있음. 변경: 12월 8일(화), 10:00", "Se muestran 20 de 35. Escribe más para afinar. Lista de MRO: hace 5 min.": "35개 중 20개를 표시합니다. 더 입력하면 좁혀집니다. MRO 목록 갱신: 5분 전",
    "Por ejemplo: Barra 1.": "예: 배식대 1.", "Comedor o barra (opcional)": "식당 또는 배식대(선택)", "Ruta 1 Centro, Turno 1": "Ruta 1 Centro, 1근무조", "Cambios guardados. Los empleados ya lo pueden ver.": "변경 내용을 저장했습니다. 이제 직원이 볼 수 있습니다.",
    "Barra 1": "Barra 1", "La comida estuvo rica": "La comida estuvo rica", // lo que escribe el proveedor no se traduce
  })) assert.equal(translate(es), ko);
  assert.deepEqual([...missing], ["Barra 1", "La comida estuvo rica"]);
  const repeated = (await import("../../web/js/ko.js")).default.trim().split("\n").map((line) => line.split(" => "));
  assert.ok(repeated.every((pair) => pair.length === 2 && pair.every(Boolean)), "cada renglón tiene las dos partes");
  assert.equal(new Set(repeated.map(([es]) => es)).size, repeated.length, "sin frases repetidas");
});

const css = fs.readFileSync(new URL("../../web/css/app.css", import.meta.url), "utf8");
/** Colores de cada diseño: "azulejo" parte de la lista de :root y cambia algunos. */
const colorsOf = (selector) => Object.fromEntries([...css.slice(css.indexOf(`${selector} {`)).split("\n}")[0].matchAll(/--([\w-]+): (#[0-9A-Fa-f]{6}|#fff)\b/g)].map(([, name, color]) => [name, color === "#fff" ? "#FFFFFF" : color]));
const palettes = { clasico: colorsOf(":root"), azulejo: { ...colorsOf(":root"), ...colorsOf(':root[data-design="azulejo"]') } };
/** Contraste entre dos colores, de 1 a 21, como lo define WCAG 2.1. */
function contrast(...pair) {
  const [light, dark] = pair.map((color) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)))
    .map(([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b).sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}
test("diseño: sin elección es el primero; una elección desconocida no deja la página sin estilo", () => {
  assert.deepEqual([null, {}, { settings: {} }, { settings: { design: "clasico" } }, { settings: { design: "azulejo" } }, { settings: { design: "<x>" } }].map(logic.designOf), ["azulejo", "azulejo", "azulejo", "clasico", "azulejo", "azulejo"]);
  assert.deepEqual(Object.keys(palettes).sort(), [...logic.DESIGNS].sort());
  assert.notEqual(palettes.azulejo.blue, palettes.clasico.blue);
});
for (const [design, colors] of Object.entries(palettes)) test(`colores del diseño ${design}: los textos tienen contraste de 4.5 o más; bordes, estrellas, barras y el marco del teclado, de 3 o más`, () => {
  const { white, paper, fill, blue, night, ink } = colors;
  const texts = [["ink", paper, white, fill], ["ink-2", paper, white, fill, colors["blue-soft"], colors["warn-paper"]], ["blue", paper, white, colors["blue-soft"]], ["danger", paper, white], ["danger-ink", white, colors["danger-paper"]], ["warn", colors["warn-paper"]], ["ok", colors["ok-paper"]], ["night-ink", night], ["white", blue, colors["blue-dark"], colors.danger, night, ink]];
  const marks = [["edge", paper, white, fill], ["star", paper, white], ["blue", paper, white], ["bar", white], ["bar-bad", white], ["bar-on", white]]; // blue: también es el marco del teclado
  const low = [[4.5, texts], [3, marks]].flatMap(([least, list]) => list.flatMap(([name, ...grounds]) => grounds.filter((ground) => contrast(colors[name], ground) < least).map((ground) => `${name} sobre ${ground}`)));
  for (const [id, { color }] of Object.entries(logic.AREAS)) if (contrast(white, color) < 4.5 || contrast(color, paper) < 3) low.push(id); // texto y marco blancos sobre el color del área
  assert.deepEqual(low, []);
});
test("estilos: colores, tamaños de letra y esquinas salen de la lista de :root", () => {
  const rules = css.slice(css.indexOf("*, ::before"));
  assert.deepEqual(rules.match(/#[0-9A-Fa-f]{3,8}\b|font-size: [\d.]+\w+|border-radius: (?!0;|4px|2px|0 4px|0 0 var|50%|28%|16%)\d\S*/g) ?? [], []);
  const used = new Set([...css.matchAll(/var\(--([\w-]+)\)/g)].map(([, name]) => name));
  assert.deepEqual([...css.slice(0, css.indexOf("*, ::before")).matchAll(/--([\w-]+):/g)].map(([, name]) => name).filter((name) => !used.has(name)), [], "valores que nadie usa");
});

test("contraseñas de panel fáciles se rechazan", () => {
  assert.deepEqual(["corta", "con espacio 1", "11111111", "password1", "K7P4-29XM"].map((password) => logic.passwordProblem(password) === null), [false, false, false, false, true]);
  assert.match(logic.randomText(new Uint8Array(200).map((_, i) => i)), /^[2-9A-HJKMNP-Z]{200}$/);
});

test("horas: escritas a mano, en Excel o con a. m. y p. m.", () => {
  const cases = {
    615: "06:15", "0615": "06:15", "6:15": "06:15", "06.15": "06:15", " 06:15:00 ": "06:15", "6:15 a. m.": "06:15", "6:15 p. m.": "18:15", "6:15 PM": "18:15",
    "12:10 a.m.": "00:10", "12:10 p.m.": "12:10", "18:15 hrs": "18:15", "23:59": "23:59", "24:00": "", "6:60": "", 6: "", "": "", seis: "",
  };
  for (const [typed, expected] of Object.entries(cases)) assert.equal(logic.cleanTime(typed), expected, typed);
});

test("paradas pegadas de Excel o escritas: separa hora y nombre, y lo que no entiende queda a la vista para corregirlo", () => {
  const read = (text) => logic.readStops(text).map(({ time, name }) => `${time}/${name}`);
  assert.deepEqual(read("Hora\tParada\n6:10 Plaza Boulevares\nCentro 06:20\n06:30\tJurica 2ª sección\r\n\n07:05:00\tAv. 5 de Febrero\n19:30 hrs - Planta\n05:40 p. m.\tPlanta\nsin hora\n25:10 Error"),
    ["06:10/Plaza Boulevares", "06:20/Centro", "06:30/Jurica 2ª sección", "07:05/Av. 5 de Febrero", "19:30/Planta", "17:40/Planta", "/sin hora", "25:10/Error"]);
  // Nombres que empiezan igual que una unidad de tiempo: no se recortan
  assert.deepEqual(read("06:10 Hércules\n06:20 Hotel Real\n06:30 Amazcala\n06:40 A Mano\nParque Alameda 06:50"), ["06:10/Hércules", "06:20/Hotel Real", "06:30/Amazcala", "06:40/A Mano", "06:50/Parque Alameda"]);
  assert.deepEqual(read("Alameda Hidalgo\n06:05 Jurica"), ["/Alameda Hidalgo", "06:05/Jurica"], "una parada sin hora no se confunde con un encabezado");
});

test("editor de paradas: ordena por hora, ignora renglones vacíos y señala el campo que falta", () => {
  const row = (key, time, name) => ({ key, time, name });
  assert.deepEqual(logic.checkStops([row(1, "0615", " Centro "), row(2, "", " "), row(3, "5:50", "Alameda")]).stops, [{ time: "05:50", name: "Alameda" }, { time: "06:15", name: "Centro" }]);
  assert.deepEqual(logic.checkStops([]).stops, []);
  const wrong = (rows) => { const { stops, key, field, text } = logic.checkStops(rows); assert.equal(stops, undefined); return [key, field, text]; };
  assert.deepEqual(wrong([row(1, "06:10", "Centro"), row(2, "", "Jurica")]), [2, "time", "Falta la hora. Escríbela así: 06:10."]);
  assert.deepEqual(wrong([row(1, "25:10", "Centro")]), [1, "time", "25:10 no es una hora. Escríbela así: 06:10."]);
  assert.deepEqual(wrong([row(1, "06:10", "")]), [1, "name", "Falta el nombre de la parada."]);
  assert.match(logic.checkStops(Array.from({ length: 81 }, (_, i) => row(i, "06:10", "Centro"))).text, /hasta 80 paradas/);
});

test("orden de viaje: una ruta de noche que pasa de medianoche no se parte", () => {
  const order = (...times) => logic.inTravelOrder(times.map((time, i) => ({ time, name: String(i) }))).map(({ time, name }) => `${time}${name}`);
  assert.deepEqual(order("06:20", "05:50", "07:15"), ["05:501", "06:200", "07:152"]);
  assert.deepEqual(order("00:10", "23:30", "00:30", "23:50"), ["23:301", "23:503", "00:100", "00:302"]);
  assert.deepEqual(order("06:10", "06:10", "06:00"), ["06:002", "06:100", "06:101"], "a la misma hora se respeta el orden escrito");
  assert.deepEqual(order("06:10"), ["06:100"]);
  assert.deepEqual(order(), []);
});

test("buscar ruta por parada, sin importar acentos", () => {
  const posts = [{ title: "Ruta 1", shift: "Turno 1", text: "", stops: [{ name: "Juriquilla" }] }, { title: "Ruta 2", shift: "", text: "", stops: [{ name: "Estación Centro" }] }];
  assert.deepEqual(logic.findRoutes(posts, "estacion").map(({ title }) => title), ["Ruta 2"]);
  assert.equal(logic.findRoutes(posts, "").length, 2);
});

test("portal: un dato mal formado no rompe la página", () => {
  const post = { id: "a", kind: "menu", title: "Menú", from: "2026-12-21", to: "2026-12-27", at: 5, pages: [{ id: "f", w: 10, h: 20 }, null, { id: 3 }], pdf: { ids: [] }, stops: "x" };
  const portal = logic.cleanPortal({ settings: { areas: { comedor: { name: "Cafetería" }, nomina: { on: true }, limpieza: { on: false } } }, comedor: { posts: [null, 3, {}, { id: "b", from: "ayer", to: "hoy" }, post], wall: [{ text: 5 }, { id: "c", text: "¡Gracias!" }] }, transporte: "roto" });
  assert.equal(portal.comedor.posts.length, 1);
  assert.deepEqual(portal.comedor.posts[0].pages, [{ id: "f", w: 10, h: 20 }]);
  assert.equal(portal.comedor.posts[0].pdf, null);
  assert.deepEqual([portal.comedor.name, portal.nomina.on, portal.limpieza.on, portal.transporte.on, portal.comedor.wall.length], ["Cafetería", true, false, true, 1]);
  for (const broken of [null, undefined, {}, { settings: 3 }]) assert.equal(logic.cleanPortal(broken).nomina.on, false);
});

test("portal: tablero, platillos y teléfono mal formados se ignoran", () => {
  const { comedor, vigilancia } = logic.cleanPortal({
    settings: { areas: { vigilancia: { phone: "442 555 0100" } } },
    comedor: { board: [null, { id: 3 }, { id: "a", name: "Barra 1", state: "libre", at: "x" }], dishes: [{ day: "hoy" }, { id: "p", day: "2026-12-25", name: "Pozole", meal: "comida", tags: ["cerdo", "<b>"], kcal: "x" }] },
  });
  assert.deepEqual(comedor.board, [{ id: "a", name: "Barra 1", state: "libre", note: "", minutes: 0, at: 0 }]);
  assert.deepEqual(comedor.dishes, [{ id: "p", day: "2026-12-25", meal: "comida", menu: "", name: "Pozole", kcal: 0, tags: ["cerdo"] }]);
  assert.deepEqual([vigilancia.phone, comedor.phone], ["442 555 0100", ""]);
});

test("estado en vivo: lo que cambia a diario vence a medianoche; lo demás se queda", () => {
  const now = Date.parse("2026-12-25T18:00:00Z"); // 12:00 en la planta
  const row = (state, back = 0, minutes = 0) => ({ state, minutes, at: now - back * 3600e3 });
  assert.deepEqual(logic.rowState("comedor", row("larga"), now), { label: "Fila larga", tone: "bad" });
  assert.equal(logic.rowState("comedor", row("larga", 13), now), null, "la fila de ayer no se muestra");
  assert.equal(logic.rowState("mantenimiento", row("reparacion", 72), now).label, "En reparación");
  assert.equal(logic.rowState("transporte", row("retraso", 0, 15), now).label, "15 min de retraso");
  for (const none of [undefined, row(""), row("inventado")]) assert.equal(logic.rowState("comedor", none, now), null);
  assert.deepEqual([0.5, 12, 90, 60 * 24].map((minutes) => logic.sinceTitle(now - minutes * 60e3, now)), ["hace un momento", "hace 12 min", "hoy, 10:30", "ayer, 12:00"]);
});

test("mi camión: cuánto falta, con retraso, cancelado y de noche", () => {
  const now = Date.parse("2026-12-25T12:00:00Z"); // 06:00 en la planta
  const left = (time, row, ms = now) => logic.arrivalOf(time, row && { minutes: 0, at: now, ...row }, ms);
  assert.deepEqual(left("06:12"), { isCancelled: false, late: 0, left: 12, time: "06:12" });
  assert.deepEqual(left("05:55", { state: "retraso", minutes: 15 }), { isCancelled: false, late: 15, left: 10, time: "06:10" });
  assert.equal(left("06:12", { state: "cancelada" }).isCancelled, true);
  assert.equal(left("06:12", { state: "retraso", minutes: 15, at: now - 86400e3 }).late, 0, "el retraso de ayer no cuenta");
  assert.equal(left("00:10", null, Date.parse("2026-12-26T05:50:00Z")).left, 20, "a las 23:50 falta poco para las 00:10");
  assert.equal(left("23:55", { state: "retraso", minutes: 10 }).time, "00:05");
  assert.deepEqual([-3, 0, 12, 75].map(logic.leftTitle), ["Ya pasó", "Pasa ahora", "En 12 min", "En 1 h 15 min"]);
});

test("materiales: se pegan de Excel, no se guardan cantidades y se buscan sin acentos", () => {
  const { rows, wrong } = logic.readCatalog("Código\tMaterial\tExistencia\nG-01\tGuante de nitrilo\t1,200\nT-02\tBroca 1/4\"\t0\n\nX-03\tSin cantidad\nG-01\tGuante de nitrilo azul\t5");
  assert.deepEqual(rows, [{ code: "G-01", name: "Guante de nitrilo azul", ok: true }, { code: "T-02", name: "Broca 1/4\"", ok: false }]);
  assert.deepEqual(wrong, [{ line: 5, text: "X-03" }]);
  assert.deepEqual(logic.openCatalog(logic.packCatalog(rows)), rows);
  assert.deepEqual(logic.openCatalog(undefined), []);
  assert.deepEqual(logic.findMaterials(rows, "nitriló guan").map(({ code }) => code), ["G-01"]);
  assert.deepEqual(logic.findMaterials(rows, "  "), []);
});

test("encuesta: necesita de 2 a 6 opciones; lo demás de la publicación no cambia", () => {
  const base = { id: "a", kind: "poll", title: "¿Qué postre quieres?", from: "2026-12-28", to: "2026-12-31", at: 1 };
  assert.deepEqual(logic.cleanPost({ ...base, options: ["Flan", " ", "Arroz con leche", 7] }).options, ["Flan", "Arroz con leche"]);
  assert.equal(logic.cleanPost({ ...base, options: ["Flan"] }), null);
  assert.equal(logic.cleanPost({ ...base, options: Array(9).fill("x") }).options.length, 6);
  assert.deepEqual(logic.cleanPost({ ...base, kind: "notice", ack: true, options: ["Flan", "Gelatina"] }).options, []);
  assert.equal(logic.cleanPost({ ...base, kind: "notice", ack: true }).ack, true);
  assert.deepEqual(logic.readOptions("Flan\n\n flan \nArroz con leche\n"), ["Flan", "Arroz con leche"]);
});

test("voy a comer: se pregunta por la siguiente comida del día que tenga platillos, hasta que termina", () => {
  const dish = (day, meal, menu, name) => ({ id: name, day, meal, menu, name, kcal: 0, tags: [] });
  const dishes = [dish("2026-12-28", "comida", "coreano", "Bibimbap"), dish("2026-12-28", "comida", "mexicano", "Enchiladas"), dish("2026-12-28", "cena", "", "Sopa"), dish("2026-12-29", "comida", "", "Pozole")];
  const at = (clock) => Date.parse(`2026-12-28T${clock}:00-06:00`);
  assert.deepEqual([at("06:00"), at("17:59"), at("18:00"), at("23:59")].map((now) => logic.nextMeal(dishes, now)?.meal), ["comida", "comida", "cena", "cena"]);
  assert.equal(logic.nextMeal(dishes.slice(3), at("06:00")), null, "la de mañana todavía no");
  assert.equal(logic.isMealOpen("2026-12-29", "desayuno", at("23:00")), true);
  assert.equal(logic.isMealOpen("2026-12-27", "cena", at("00:10")), false);
  assert.deepEqual(logic.mealOptions(dishes.slice(0, 2)), [["coreano", "Coreano"], ["mexicano", "Mexicano"], ["no", "No voy a comer aquí"]]);
  assert.deepEqual(logic.mealOptions(dishes.slice(2, 3)), [["si", "Sí"], ["no", "No voy a comer aquí"]]);
});

test("platillos: se archivan sin repetirse y se ordenan por gusto; pocos votos no ganan solos", () => {
  const dish = (id, day, name) => ({ id, day, meal: "comida", menu: "", name });
  const saved = logic.openDishes(logic.packDishes([dish("a", "2026-12-01", "Pozole  rojo"), dish("b", "2026-12-20", "Sopa")]));
  assert.deepEqual(saved[0], dish("a", "2026-12-01", "Pozole rojo"));
  assert.deepEqual(logic.openDishes(""), []);
  assert.deepEqual(logic.keepDishes(saved, [dish("b", "2026-12-20", "Sopa de fideo"), dish("c", "2026-12-27", "Tacos")], "2026-12-10").map(({ name }) => name), ["Sopa de fideo", "Tacos"]);
  const ranking = logic.rankDishes([{ name: "Pozole", up: 40, down: 5 }, { name: "pozole ", up: 35, down: 5 }, { name: "Tacos", up: 1, down: 0 }, { name: "Hígado", up: 2, down: 30 }, { name: "Sin votos", up: 0, down: 0 }]);
  assert.deepEqual(ranking.map(({ name, total, times }) => [name, total, times]), [["Pozole", 85, 2], ["Tacos", 1, 1], ["Hígado", 32, 1]]);
  assert.equal(Math.round(ranking[0].share * 100), 88);
});

test("VOC: la persona confirma o lo reabre, y vuelve a poder decidir cuando el proveedor contesta otra vez", () => {
  const voc = { status: "done", updatedAt: 100, createdAt: 0 };
  assert.equal(logic.needsVerdict(voc), true);
  assert.equal(logic.needsVerdict({ ...voc, verdict: "yes", verdictAt: 120 }), false);
  assert.equal(logic.needsVerdict({ ...voc, status: "progress", verdict: "no", verdictAt: 120 }), false);
  assert.equal(logic.needsVerdict({ ...voc, updatedAt: 200, verdict: "no", verdictAt: 120 }), true);
  assert.equal(logic.isReopened({ ...voc, status: "progress", verdict: "no" }), true);
  assert.equal(logic.isReopened({ ...voc, verdict: "no" }), false, "ya lo volvieron a resolver");
  const stats = logic.vocStats([{ ...voc, verdict: "yes" }, { ...voc, status: "progress", verdict: "no" }, voc], 0);
  assert.deepEqual([stats.confirmed, stats.reopened], [1, 1]);
});

test("recordatorio del camión: el siguiente día elegido, repetido cada semana", () => {
  const now = Date.parse("2026-12-28T06:00:00-06:00"); // lunes
  const { google, ics } = logic.reminderOf({ title: "Camión, Ruta 1 Centro", place: "Alameda Hidalgo", time: "05:50", days: [5, 1], now });
  const url = new URL(google);
  assert.equal(url.origin, "https://calendar.google.com");
  assert.equal(url.searchParams.get("dates"), "20270101T055000/20270101T055500", "hoy ya pasó: el viernes");
  assert.equal(url.searchParams.get("recur"), "RRULE:FREQ=WEEKLY;BYDAY=MO,FR");
  assert.equal(url.searchParams.get("ctz"), "America/Mexico_City");
  assert.match(ics, /\r\nDTSTART:20270101T055000\r\n/);
  assert.match(ics, /SUMMARY:Camión\\, Ruta 1 Centro\r\n/);
  assert.match(ics, /TRIGGER:-PT15M/);
  assert.match(logic.reminderOf({ title: "x", place: "y", time: "23:58", days: [1], now }).google, /dates=20261228T235800%2F20261229T000300/);
});

test("reporte: resumen, áreas, lo que más falló y lo pendiente, en los dos idiomas", async () => {
  const { reportText } = await import("../../web/js/reporte.js");
  const now = at("2026-12-28T18:00:00Z");
  const area = (id) => ({ ...logic.AREAS[id], id });
  const voc = { status: "new", topic: "higiene", day: "2026-12-20", createdAt: now - 200 * 3600e3, text: "Encontré un cabello en el arroz" };
  const rows = [
    { area: area("comedor"), total: 654, average: 4.31, before: 3.9, stats: { total: 4, done: 1, confirmed: 1, reopened: 1, hours: 10 }, vocs: [voc], causes: [["Sabor", 2], ["Temperatura", 12], ["Variedad", 0], ["Atención", 8]] },
    { area: area("dormitorio"), total: 90, average: 3.2, before: 3.7, stats: { total: 0, done: 0, confirmed: 0, reopened: 0, hours: null }, vocs: [], causes: [] },
    { area: area("mro"), total: 0, average: null, before: null, stats: { total: 0, done: 0, confirmed: 0, reopened: 0, hours: null }, vocs: [], causes: [] },
  ];
  const korean = reportText({ period: { kind: "month", start: "2026-12" }, rows, now }).split("\n"); // el diccionario coreano sigue puesto desde la prueba del idioma
  assert.equal(korean[0], "총무 서비스 현황 보고 (2026년 12월)");
  assert.ok(korean.includes(" ○ 평균 별점 4.2점 (5점 만점), 참여 744건"), korean.join("\n"));
  assert.ok(korean.includes(" ○ 식당: 4.3점 (전월 대비 +0.4), 별점 654건, VOC 4건, 첫 회신 10시간"), korean.join("\n"));
  assert.ok(korean.includes("    - 주요 불만: 온도 12건, 응대 8건"), korean.join("\n"));
  assert.ok(korean.includes(" ○ MRO: 별점 없음, VOC 0건"), korean.join("\n"));
  assert.ok(korean.includes(" ○ 식당 지연 VOC, 위생 (12월 20일 접수): Encontré un cabello en el arroz"), korean.join("\n"));
  assert.ok(korean.includes(" ○ 기숙사: 평균 별점 낮음 (3.2점)") && korean.includes(" ○ 기숙사: 전월 대비 -0.5점 하락"), korean.join("\n"));
  const calm = reportText({ period: { kind: "year", start: "2026" }, rows: rows.slice(2).map((row) => ({ ...row, stats: null })), now });
  assert.match(calm, /별점 없음\n/);
  assert.match(calm, /□ 조치 필요\n ○ 해당 없음$/);
});

test("buscador: áreas, temas para reportar, paradas, platillos, avisos y estado en vivo, sin importar acentos", () => {
  const portal = logic.cleanPortal({
    comedor: { dishes: [{ id: "1", day: "2026-12-28", meal: "comida", menu: "coreano", name: "Bibimbap de res" }, { id: "2", day: "2026-12-20", meal: "comida", menu: "", name: "Bibimbap viejo" }], board: [{ id: "b", name: "Barra 1", state: "libre", at: 1 }] },
    transporte: { posts: [{ id: "r", kind: "route", title: "Ruta 1 Centro", shift: "Turno 1", from: "2026-01-01", to: "2026-12-31", stops: [{ time: "05:50", name: "Alameda Hidalgo" }] }, { id: "v", kind: "notice", title: "Aviso vencido de Alameda", from: "2026-01-01", to: "2026-01-02" }] },
  });
  const areas = logic.AREA_IDS.filter((id) => portal[id].on).map((id) => ({ ...logic.AREAS[id], ...portal[id], id }));
  const find = (text) => logic.searchPortal(areas, text, "2026-12-28").map(({ area, title, note, query }) => [area.id, title, note, query]);
  assert.deepEqual(find("bibimbap"), [["comedor", "Bibimbap de res", "Hoy, Comida", ""], ["mro", "Buscar en la lista de MRO", "bibimbap", "q=bibimbap"]]);
  assert.deepEqual(find("ALAMEDA")[0], ["transporte", "Ruta 1 Centro, Turno 1", "05:50 Alameda Hidalgo", "q=Alameda%20Hidalgo"]);
  assert.deepEqual(find("fuga")[0], ["mantenimiento", "Reportar: Agua o fugas", "Mantenimiento", "t=agua"]);
  assert.deepEqual(find("dormitorio")[0], ["dormitorio", "Dormitorio", "Habitaciones y convivencia", ""]);
  assert.deepEqual(find("barra 1")[0], ["comedor", "Barra 1", "Comedor", ""]);
  assert.deepEqual(find(" "), []);
});

test("vigencia de una publicación, incluidos el primer y el último día", () => {
  const post = { from: "2026-12-21", to: "2026-12-24" };
  assert.deepEqual(["2026-12-20", "2026-12-21", "2026-12-24", "2026-12-25"].map((day) => logic.isLive(post, day)), [false, true, true, false]);
});

test("promedio y resumen de VOC", () => {
  assert.deepEqual(logic.summarize([1, 0, 0, 1, 2]), { total: 4, average: 3.75 });
  assert.deepEqual(logic.summarize([0, 0, 0, 0, 0]), { total: 0, average: null });
  assert.deepEqual(logic.addCounts([[1, 0, 0, 0, 2], [0, 3, 0, 0, 1]]), [1, 3, 0, 0, 3]);
  const now = at("2026-12-24T18:00:00Z");
  const hour = 3600e3;
  const stats = logic.vocStats([{ status: "new", createdAt: now - 80 * hour }, { status: "progress", createdAt: now - 5 * hour, repliedAt: now - 3 * hour }, { status: "done", createdAt: now - 10 * hour, repliedAt: now - 6 * hour }], now);
  assert.deepEqual(stats, { total: 3, open: 2, done: 1, late: 1, hours: 3, confirmed: 0, reopened: 0 });
});

test("archivo para Excel: acentos, comillas y textos que parecen fórmulas", () => {
  const csv = logic.toCsv([["Texto"], ['Dijo "hola", y =1+1'], ["=HYPERLINK(1)"], [null], ["línea 1\nlínea 2"]]);
  assert.ok(csv.startsWith("\ufeff"));
  assert.ok(csv.includes('"Dijo ""hola"", y =1+1"') && csv.includes(`"'=HYPERLINK(1)"`));
});

test("servicio propuesto según la hora", () => {
  const hour = (h) => at(`2026-12-24T${String(h).padStart(2, "0")}:30:00-06:00`);
  assert.deepEqual([6, 13, 21, 2].map((h) => logic.likelyOption("comedor", hour(h))), ["desayuno", "comida", "cena", "cena"]);
  assert.deepEqual([7, 18].map((h) => logic.likelyOption("transporte", hour(h))), ["entrada", "salida"]);
  assert.equal(logic.likelyOption("general", hour(7)), "");
});

test("lo guardado en la base de datos vuelve igual", () => {
  const value = { text: "ñ 한국어", n: 5, decimal: 4.5, yes: true, nothing: null, list: ["a", { b: 1 }, []], bytes: new Uint8Array(100_000).map((_, i) => i % 256) };
  assert.deepEqual(decode(encode(value)), value);
  assert.equal(decode({ timestampValue: "2026-12-24T18:00:00.123456Z" }), at("2026-12-24T18:00:00.123Z"));
});
