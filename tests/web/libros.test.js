// Lo que lleva cada archivo de Excel del panel: hojas, columnas y renglones. Ejecutar: npm run logica
import { after, test } from "node:test";
import assert from "node:assert/strict";
import * as books from "../../web/js/libros.js";
import { missing, readDictionary, translate } from "../../web/js/idioma.js";
import { addDays, AREA_IDS, AREAS, cleanPortal, tilesOf } from "../../web/js/logic.js";
import korean from "../../web/js/ko.js";
import { readXlsx, rowsOf } from "./leer-xlsx.js";

const at = (day, clock) => Date.parse(`${day}T${clock}:00Z`) + 6 * 3600e3; // hora de Querétaro
const read = async (sheets) => readXlsx(new Uint8Array(await (await books.toBook(sheets)).arrayBuffer()));
const daysIn = (tag) => (tag[0] === "m" ? books.daysOf(`${tag.slice(1)}-01`, books.lastDayOf(tag.slice(1))) : tag[0] === "s" ? books.daysOf(tag.slice(1), addDays(tag.slice(1), 6)) : [tag.slice(1)]);

test("periodo: las etiquetas cubren cada día una sola vez, con las menos posibles", () => {
  const later = "2030-01-01"; // todo el periodo ya pasó
  assert.deepEqual(books.coverOf("2026-12-01", "2026-12-31", later), ["m2026-12"]);
  assert.deepEqual(books.coverOf("2026-12-28", "2027-01-03", later), ["s2026-12-28"]);
  assert.deepEqual(books.coverOf("2026-12-29", "2026-12-29", later), ["d2026-12-29"]);
  assert.deepEqual(books.coverOf("2026-12-05", "2026-12-20", later), ["d2026-12-05", "d2026-12-06", "s2026-12-07", "s2026-12-14"]);
  assert.deepEqual(books.coverOf("2026-12-30", "2027-02-28", later), ["d2026-12-30", "d2026-12-31", "m2027-01", "m2027-02"]);
  assert.deepEqual(books.coverOf("2026-10-02", "2026-12-06", later).length, 12);
  assert.deepEqual(books.coverOf("2026-12-30", "2026-12-01", later), []);
  for (let i = 0; i < 400; i++) {
    const from = addDays("2026-01-01", (i * 37) % 500);
    const to = addDays(from, (i * 53) % 366);
    const tags = books.coverOf(from, to, later);
    assert.deepEqual(tags.flatMap(daysIn), books.daysOf(from, to), `${from} a ${to}`);
    assert.ok(tags.length <= 37, `${from} a ${to}`);
  }
});

test("periodo: lo que falta por venir no se cuenta aparte: un mes o una semana en curso es una sola etiqueta", () => {
  assert.deepEqual(books.coverOf("2026-12-01", "2026-12-31", "2026-12-29"), ["m2026-12"]);
  assert.deepEqual(books.coverOf("2026-12-01", "2026-12-29", "2026-12-29"), ["m2026-12"]);
  assert.deepEqual(books.coverOf("2026-12-28", "2027-01-03", "2026-12-29"), ["s2026-12-28"]);
  assert.deepEqual(books.coverOf("2026-01-01", "2026-12-31", "2026-02-10"), ["m2026-01", "m2026-02"]);
  assert.deepEqual(books.coverOf("2026-12-29", "2026-12-29", "2026-12-29"), ["d2026-12-29"]);
  assert.deepEqual(books.coverOf("2026-12-21", "2026-12-28", "2026-12-29"), ["s2026-12-21", "d2026-12-28"], "el día 29 ya tiene calificaciones y no se pidió");
  assert.deepEqual(books.coverOf("2027-01-01", "2027-01-31", "2026-12-29"), []);
});

test("periodo: por día si es corto, por mes si es largo, y sin pasar de las fechas elegidas", () => {
  const later = "2030-01-01";
  const short = books.stretchesOf("2026-12-28", "2027-01-02", later);
  assert.deepEqual(short.map(({ label }) => label), ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  assert.deepEqual(short[0].tags, ["d2026-12-28"]);
  assert.deepEqual(books.stretchesOf("2026-12-28", "2027-01-02", "2026-12-29").map(({ label }) => label), ["2026-12-28", "2026-12-29"], "los días que faltan no salen");
  const long = books.stretchesOf("2026-10-15", "2027-01-10", later);
  assert.deepEqual(long.map(({ label }) => label), ["2026-10", "2026-11", "2026-12", "2027-01"]);
  assert.deepEqual(long[1].tags, ["m2026-11"]);
  assert.deepEqual(long.flatMap(({ tags }) => tags.flatMap(daysIn)), books.daysOf("2026-10-15", "2027-01-10"));
  assert.deepEqual(books.stretchesOf("2026-01-01", "2026-12-31", "2026-03-05").map(({ label, tags }) => [label, tags]), [["2026-01", ["m2026-01"]], ["2026-02", ["m2026-02"]], ["2026-03", ["m2026-03"]]]);
});

test("periodo: se piden dos fechas en orden y sin pasar del máximo", () => {
  assert.equal(books.rangeProblem("2026-12-01", "2026-12-31", 366), null);
  assert.equal(books.rangeProblem("", "2026-12-31", 366), "Elige las dos fechas.");
  assert.equal(books.rangeProblem("2026-12-31", "2026-12-01", 366), "La fecha final no puede ser anterior a la inicial.");
  assert.equal(books.rangeProblem("2025-01-01", "2026-12-31", 366), "Elige un periodo de 366 días o menos.");
  assert.equal(books.rangeProblem("2026-01-01", "2026-12-31", 366), null);
  assert.deepEqual([books.rangeProblem("2026-12-01", "2026-12-31", 31), books.rangeProblem("2026-12-01", "2027-01-01", 31)], [null, "Elige un periodo de 31 días o menos."]);
  assert.equal(books.rangeProblem("0202-12-28", "2026-12-31", 366), "Elige un periodo de 366 días o menos.", "un año a medio escribir");
});

/** Un área con algo de cada categoría: un comentario por cada motivo, un VOC por cada tema y zona, y dos ánimos. */
function sample(id) {
  const area = { menus: [], ...AREAS[id], ...cleanPortal({})[id], id }; // como areaOf en store.js
  const day = "2026-12-15";
  const options = area.options.length ? area.options : [[""]];
  const comments = area.aspects.map(([aspect], i) => ({ id: `c${i}`, day: addDays(day, i), createdAt: at(addDays(day, i), "13:05"), stars: (i % 5) + 1, option: options[i % options.length][0], menu: area.menus[i % 2]?.[0] ?? "", aspect, comment: `Comentario ${i}` }));
  const zones = area.zones ?? [[undefined]];
  const vocs = Array.from({ length: Math.max(area.topics.length, zones.length) }, (_, i) => ({
    id: `2wnqbtlj7xohq0jpq3sf4${String(i).padStart(3, "0")}`, day: addDays(day, i % 9), createdAt: at(addDays(day, i % 9), "09:30"), topic: area.topics[i % area.topics.length][0], ...(area.zones && { zone: zones[i % zones.length][0] }), text: `VOC ${i}`, place: `Lugar ${i}`, contact: i ? "" : "Ext. 210", urgent: i === 1,
    status: ["new", "progress", "done"][i % 3], reply: i % 3 ? `Respuesta ${i}` : "", due: i % 3 === 1 ? "2026-12-30" : "", photo: i === 2, ...(i % 3 && { repliedAt: at(addDays(day, i % 9), "15:30") }), ...(i === 2 && { verdict: "yes" }), ...(i === 4 && { verdict: "no", again: "Sigue igual" }),
  }));
  const cheers = [{ id: "a1", day, createdAt: at(day, "07:10"), text: "¡Gracias por su trabajo!" }, { id: "a2", day: "2026-12-16", createdAt: at("2026-12-16", "18:00"), text: "Sigan así" }];
  return { area, data: {
    from: "2026-12-01", to: "2026-12-31", now: at("2026-12-29", "10:05"), comments, vocs, cheers,
    stretches: books.stretchesOf("2026-12-01", "2026-12-31", "2026-12-29").map((each, i) => ({ ...each, counts: i ? [0, 0, 0, 0, 1] : [1, 0, 0, 0, 1] })),
    options: area.options.map((_, i) => [0, 0, 0, i, 1]), menus: area.menus.map(() => [1, 0, 0, 0, 1]), good: area.aspects.map((_, i) => i), bad: area.aspects.map((_, i) => i * 2),
  } };
}

test("servicios: comentarios, VOC y ánimos salen completos, cada cosa en su hoja y con su categoría", async () => {
  for (const id of AREA_IDS) {
    const { area, data } = sample(id);
    const book = await read(books.areaSheets(area, data));
    assert.deepEqual(Object.keys(book).slice(0, 6), ["Resumen", "Por día", "Por categoría", "Comentarios con estrellas", "VOC", "Ánimos"], id);
    const [comments, vocs, cheers] = ["Comentarios con estrellas", "VOC", "Ánimos"].map((name) => rowsOf(book[name]));
    assert.deepEqual([comments.length, vocs.length, cheers.length], [data.comments.length, data.vocs.length, data.cheers.length], id);

    comments.forEach((row, i) => {
      const { day, stars, option, menu, aspect, comment } = data.comments[i];
      assert.deepEqual([row.Fecha, row.Hora, row.Estrellas, row.Motivo, row.Comentario], [day, "13:05", stars, AREAS[id].aspects.find(([each]) => each === aspect)[1], comment], id);
      if (area.options.length) assert.equal(row[area.zones ? "Zona" : "Servicio"], area.options.find(([each]) => each === option)[1], id); else assert.ok(!("Servicio" in row) && !("Zona" in row), `${id} no tiene qué distinguir`);
      if (area.menus.length) assert.equal(row["Menú"], menu === "coreano" ? "Coreano" : "Mexicano"); else assert.ok(!("Menú" in row));
    });
    for (const voc of data.vocs) {
      const row = vocs.find(({ Texto }) => Texto === voc.text);
      const topic = area.topics.find(([each]) => each === voc.topic)[1];
      assert.equal(row[area.services ? "Servicio que se pide" : "Tema"], topic, id);
      if (area.zones) assert.equal(row.Zona, area.zones.find(([each]) => each === voc.zone)[1], id);
      assert.deepEqual([row.Fecha, row.Hora, row.Lugar, row.Contacto, row.Estado, row.Respuesta], [voc.day, "09:30", voc.place, voc.contact, { new: "Recibido", progress: "En proceso", done: "Resuelto" }[voc.status], voc.reply], id);
      assert.deepEqual([row.Folio, row.Urgente, row.Foto, row["Fecha en que quedará"]], [voc.id.slice(-6).toUpperCase(), voc.urgent ? "Sí" : "", voc.photo ? "Sí" : "", voc.due], id);
      assert.deepEqual([row["Horas a la primera respuesta"], row["Confirmación del empleado"], row["Por qué no quedó"]], [voc.repliedAt ? 6 : "", { yes: "Quedó resuelto", no: "No quedó resuelto" }[voc.verdict] ?? "", voc.again ?? ""], id);
    }
    assert.deepEqual(cheers.map((row) => [row.Fecha, row.Hora, row.Texto]), [["2026-12-15", "07:10", "¡Gracias por su trabajo!"], ["2026-12-16", "18:00", "Sigan así"]], id);

    const months = await read(books.areaSheets(area, { ...data, from: "2026-10-01", stretches: books.stretchesOf("2026-10-01", "2026-12-31", "2026-12-29").map((each) => ({ ...each, counts: [0, 0, 0, 0, 1] })) }));
    assert.deepEqual(rowsOf(months["Por mes"]).map((row) => [row.Mes, row.VOC]), [["2026-10", 0], ["2026-11", 0], ["2026-12", vocs.length]], id);

    const facts = Object.fromEntries(book.Resumen);
    assert.deepEqual([facts.Periodo, facts["Archivo preparado"], facts.Calificaciones, facts["Comentarios con estrellas"], facts["VOC recibidos"], facts["Ánimos"]], ["2026-12-01 ~ 2026-12-31", "2026-12-29 10:05", 30, comments.length, vocs.length, 2], id);
    assert.equal(facts.Recibido + facts["En proceso"] + facts.Resuelto, vocs.length, id);
    assert.equal([1, 2, 3, 4, 5].reduce((sum, star) => sum + facts[star === 1 ? "1 estrella" : `${star} estrellas`], 0), 30, id);

    const days = rowsOf(book["Por día"]);
    assert.equal(days.length, 29, "los días que faltan no salen");
    assert.deepEqual([days[0].Fecha, days[0].Promedio, days[0].Calificaciones, days[0]["1 estrella"], days[0]["5 estrellas"]], ["2026-12-01", 3, 2, 1, 1]);
    for (const [name, rows] of [["Comentarios con estrellas", comments], ["VOC", vocs], ["Ánimos", cheers]]) assert.equal(days.reduce((sum, row) => sum + row[name], 0), rows.length, `${id}, ${name} por día`);

    const kinds = rowsOf(book["Por categoría"]);
    const sum = (group) => kinds.filter((row) => row.Grupo === group).reduce((all, row) => all + row.Registros, 0);
    if (!area.services) assert.equal(sum("VOC por tema"), vocs.length, id);
    if (tilesOf(area).length) assert.equal(sum(area.zones ? "Solicitudes por zona" : "Solicitudes por servicio"), vocs.length, id);
    assert.deepEqual(kinds.filter((row) => row.Grupo === "Qué falló (1 a 3 estrellas)").map((row) => [row["Categoría"], row.Registros]), area.aspects.map(([, name], i) => [name, i * 2]), id);
    if (area.options.length > 1) assert.deepEqual(kinds.filter((row) => row.Grupo === (area.zones ? "Por zona" : "Por servicio")).slice(0, 2).map((row) => [row.Registros, row.Promedio]), [[1, 5], [2, 4.5]], id);
  }
});

test("servicios: un periodo sin nada conserva todas las hojas, y lo de cada área sale solo en la suya", async () => {
  const { area, data } = sample("comedor");
  const empty = await read(books.areaSheets(area, { ...data, comments: [], vocs: [], cheers: [] }));
  assert.deepEqual([empty["Comentarios con estrellas"].length, empty.VOC.length, empty["Ánimos"].length], [1, 1, 1], "queda el encabezado: se ve que no hubo nada");
  const dishes = await read(books.areaSheets(area, { ...data, dishes: [{ name: "Bibimbap", up: 3, down: 1, total: 4, share: 0.75, times: 2 }] }));
  assert.deepEqual(rowsOf(dishes.Platillos), [{ Platillo: "Bibimbap", "Me gustó": 3, "No me gustó": 1, "Gustó a": 0.75, "Veces servido": 2 }]);
  const guard = sample("vigilancia");
  const visit = { id: "v1", name: "Juan Pérez", people: 2, plates: "ABC-123-D", day: "2026-12-30", time: "10:00", reason: "Mantenimiento", host: "Ana Ruiz", dept: "manufactura", phone: "4421110451", status: "yes", reply: "" };
  const visits = await read(books.areaSheets(guard.area, { ...guard.data, visits: [visit], depts: [{ id: "manufactura", name: "Manufactura" }] }));
  assert.deepEqual(rowsOf(visits.Visitas), [{ Fecha: "2026-12-30", Hora: "10:00", "Nombre de quien visita": "Juan Pérez", Personas: 2, "Placas del auto": "ABC-123-D", "Motivo de la visita": "Mantenimiento", "La registró": "Ana Ruiz", Departamento: "Manufactura", Celular: "442 111 0451", Estado: "Autorizada", "Motivo de la respuesta": "" }]);
  assert.ok(!("Visitas" in dishes) && !("Platillos" in visits));
});

const depts = [{ id: "manufactura", name: "Manufactura" }, { id: "almacen", name: "Almacén" }];
const routes = [{ id: "r1", kind: "route", title: "Ruta 1 Centro", shift: "Turno 1", stops: [{ time: "05:45", name: "Alameda" }, { time: "06:20", name: "Plaza" }], routes: [] }];
const event = { id: "e1", day: "2026-12-31", start: "08:00", end: "16:00", need: 3, depts: ["manufactura"], bus: true, cancelled: false, closes: 1, worked: [], workedAt: 0 };
const signed = [
  { number: "7002", name: "Eva Paz", dept: "almacen", state: "yes", at: at("2026-12-29", "09:00") }, { number: "451", name: "Ana Ruiz", dept: "manufactura", state: "yes", at: at("2026-12-29", "08:05") }, { number: "7010", name: "Marta Lima", dept: "manufactura", state: "no", at: 1 },
];

test("tiempo extra: cada inscrito con su día, y el camión y el domicilio solo para el propietario", async () => {
  const trips = new Map([["7002", { phone: "4421117002", address: "Calle Pino 14", single: { route: "r1", stop: "Plaza" }, week: null }], ["451", { phone: "4421110451", address: "", single: null, week: null }]]);
  const other = { ...event, id: "e2", day: "2027-01-03", depts: [], cancelled: true, worked: [{ number: "9001", name: "Hugo Mora" }], workedAt: 5 };
  const days = [{ event, opener: "Manufactura", people: signed, trips }, { event: other, opener: "Toda la planta", people: [signed[1]], trips: new Map() }];
  const mine = await read(books.extraSheets(days, { depts, routes, isOwner: true }));
  assert.deepEqual(Object.keys(mine), ["Lista de inscritos", "Totales por día"]);
  const rows = rowsOf(mine["Lista de inscritos"]);
  assert.deepEqual(rows.map((row) => [row.Fecha, row.Nombre, row["Apoyo de otro departamento"]]), [["2026-12-31", "Ana Ruiz", "No"], ["2026-12-31", "Eva Paz", "Sí"], ["2027-01-03", "Ana Ruiz", "No"], ["2027-01-03", "Hugo Mora", "No"]]);
  assert.deepEqual([rows[1]["Se inscribió"], rows[1].Celular, rows[1]["Camión"], rows[1].Ruta, rows[1].Hora, rows[1].Parada, rows[1].Domicilio], ["2026-12-29 09:00", "442 111 7002", "Lo pidió para ese día", "Ruta 1 Centro, Turno 1", "06:20", "Plaza", "Calle Pino 14"]);
  assert.deepEqual(rows.map((row) => row.Resultado), ["", "", "Se inscribió y no llegó", "Trabajó sin inscribirse"]);
  const totals = rowsOf(mine["Totales por día"]);
  assert.deepEqual(totals.map((row) => [row.Fecha, row["Personas que se necesitan"], row.Inscritos, row["Apoyo de otros departamentos"], row.Trabajaron, row["No llegaron"], row["Sin inscribirse"], row.Estado]), [["2026-12-31", 3, 2, 1, "", "", "", ""], ["2027-01-03", 3, 1, 0, 1, 1, 1, "Cancelado"]]);
  const hr = await read(books.extraSheets(days.map((day) => ({ ...day, trips: new Map() })), { depts, routes, isOwner: false }));
  for (const title of ["Celular", "Camión", "Ruta", "Parada", "Domicilio"]) assert.ok(!hr["Lista de inscritos"][0].includes(title), title);
});

test("camión: quién va cada día, si subió y por qué no; el día que la ruta no pasa no se espera a nadie", async () => {
  const [sat, mon, tue, wed] = ["2026-12-26", "2026-12-28", "2026-12-29", "2026-12-30"];
  const rider = (more) => ({ when: "week", route: "r1", stop: "Alameda", days: [1, 2, 3], skip: [], phone: "4421110451", since: at("2026-12-01", "09:00"), ...more });
  const riders = [
    rider({ number: "451", name: "Ana Ruiz", skip: [wed] }), rider({ number: "7001", name: "Luis Soto", stop: "Plaza" }), rider({ number: "7003", name: "Nora Vela", since: at(wed, "07:00") }), rider({ number: "8001", name: "Hugo Mora", days: [] }),
    rider({ number: "7002", name: "Eva Paz", when: tue, days: [], stop: "Plaza" }), rider({ number: "7001", name: "Luis Soto", when: tue, days: [], stop: "Alameda" }),
  ];
  const boarding = [
    { day: tue, route: "r1", name: "Ruta 1 Centro, Turno 1", aboard: ["451", "8001", "9999"], missing: [{ number: "7002", name: "Eva Paz", stop: "Plaza", note: "Enfermedad" }] },
    { day: sat, route: "vieja", name: "Ruta 9", aboard: ["451"], missing: [{ number: "8", name: "Leo", stop: "Sur", note: "" }] },
  ];
  const book = await read(books.riderSheets({ days: [sat, mon, tue, wed], routes, riders, boarding, runs: (_, day) => day !== mon, isCalled: () => true }));
  assert.deepEqual(rowsOf(book.Pasajeros).map((row) => [row.Fecha, row.Ruta, row.Hora, row.Parada, row.Nombre, row["Camión"], row["¿Subió?"], row.Motivo]), [
    [sat, "Ruta 9", "", "", "Ana Ruiz", "", "Sí", ""], [sat, "Ruta 9", "", "Sur", "Leo", "", "No", ""], // esa ruta ya no está publicada: queda lo que se guardó
    [tue, "Ruta 1 Centro, Turno 1", "05:45", "Alameda", "Ana Ruiz", "Todas las semanas", "Sí", ""], [tue, "Ruta 1 Centro, Turno 1", "05:45", "Alameda", "Luis Soto", "Lo pidió para ese día", "", ""], [tue, "Ruta 1 Centro, Turno 1", "06:20", "Plaza", "Eva Paz", "Lo pidió para ese día", "No", "Enfermedad"],
    [tue, "Ruta 1 Centro, Turno 1", "", "", "Hugo Mora", "", "Sí", ""], [tue, "Ruta 1 Centro, Turno 1", "", "", "", "", "Sí", ""], // subieron, aunque después dejaron su lugar o su cuenta ya no existe
    [wed, "Ruta 1 Centro, Turno 1", "05:45", "Alameda", "Nora Vela", "Todas las semanas", "", ""], [wed, "Ruta 1 Centro, Turno 1", "06:20", "Plaza", "Luis Soto", "Todas las semanas", "", ""], // Nora se inscribió ese día: antes no iba
  ]);
  assert.deepEqual(rowsOf(book["No subieron"]).map((row) => [row.Fecha, row.Ruta, row.Nombre, row.Motivo]), [[sat, "Ruta 9", "Leo", ""], [tue, "Ruta 1 Centro, Turno 1", "Eva Paz", "Enfermedad"]]);
  const alone = await read(books.riderSheets({ days: [tue], routes, riders, boarding: [], runs: () => true, isCalled: () => false }));
  assert.deepEqual(rowsOf(alone.Pasajeros).map((row) => [row.Nombre, row.Parada]), [["Ana Ruiz", "Alameda"], ["Luis Soto", "Plaza"]], "si el tiempo extra se canceló, van solo los de siempre");
});

test("en coreano no queda ningún título, categoría ni estado sin traducir, y lo que escriben las personas no se toca", async () => {
  readDictionary(korean);
  after(() => readDictionary(""));
  const halves = []; // títulos, categorías y nombres de hoja: "Motivo de {}" podía dejar la mitad en español
  for (const id of AREA_IDS) {
    const { area, data } = sample(id);
    const own = { visits: id === "vigilancia" ? [{ day: "2026-12-30", time: "", name: "Bueno", people: 1, plates: "", reason: "Calidad", host: "Mar Gas", dept: "manufactura", phone: "4421110451", status: "new", reply: "Sabor" }] : null, dishes: id === "comedor" ? [{ name: "Agua", up: 1, down: 0, share: 1, times: 1 }] : null, depts };
    const book = await read(books.areaSheets(area, { ...data, ...own, comments: [...data.comments, { ...data.comments[0], comment: "Calidad" }], cheers: [{ ...data.cheers[0], text: "Bueno" }] }));
    const all = Object.values(book).flat(2);
    assert.ok(all.includes("Calidad") && all.includes("Bueno"), "lo escrito por las personas queda igual");
    halves.push(...Object.values(book).flatMap(([titles]) => titles), ...Object.keys(book), ...Object.values(book)[2].slice(1).flatMap((row) => row.slice(0, 2)), ...Object.values(book)[0].map(([name]) => name));
    if (id === "comedor") assert.ok(all.includes("Agua"), "el nombre de un platillo queda igual");
  }
  const extras = await read(books.extraSheets([{ event: { ...event, cancelled: true, workedAt: 5, worked: [{ number: "9001", name: "Hugo Mora" }] }, opener: translate("Toda la planta"), people: signed, trips: new Map([["7002", { phone: "", address: "", single: { route: "r1", stop: "Plaza" }, week: null }]]) }], { depts, routes, isOwner: true }));
  const riders = await read(books.riderSheets({ days: ["2026-12-29"], routes, riders: [{ when: "week", route: "r1", stop: "Alameda", days: [2], skip: [], number: "451", name: "Ana", phone: "" }], boarding: [{ day: "2026-12-29", route: "r1", name: "Ruta 1", aboard: [], missing: [{ number: "451", name: "Ana", stop: "Alameda", note: "Enfermedad" }] }], runs: () => true, isCalled: () => true }));
  for (const book of [extras, riders]) halves.push(...Object.keys(book), ...Object.values(book).flatMap(([titles]) => titles));
  assert.deepEqual([...missing], []);
  assert.deepEqual([...new Set(halves)].filter((text) => /[a-záéíóúñ]{2}/i.test(text.replaceAll("VOC", ""))), []);
});
