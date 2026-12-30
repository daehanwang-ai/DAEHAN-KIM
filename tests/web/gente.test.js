// Registro, departamentos, camión y listas de personas. Ejecutar: npm run logica
import { test } from "node:test";
import assert from "node:assert/strict";
import * as gente from "../../web/js/gente.js";
import * as padron from "../../web/js/padron.js";

const depts = gente.deptsOf(undefined);

test("celular: distintas formas de escribirlo son el mismo; el de Corea también vale", () => {
  for (const [raw, clean] of [["442 123 4567", "4421234567"], ["(442) 123-4567", "4421234567"], ["+52 442 123 4567", "4421234567"], ["+52 1 442 123 4567", "4421234567"], ["044 442 123 4567", "4421234567"], ["010-1234-5678", "+821012345678"], ["+82 10 1234 5678", "+821012345678"], ["+1 210 555 0100", "+12105550100"]]) assert.equal(gente.cleanPhone(raw), clean, raw);
  for (const bad of ["", "123", "442 123 456", "teléfono", "442 123 45678"]) assert.equal(gente.isPhone(gente.cleanPhone(bad)), false, bad);
  assert.equal(gente.phoneTitle("4421234567"), "442 123 4567");
  assert.equal(gente.phoneTitle("+821012345678"), "+821012345678");
  assert.deepEqual([gente.telOf("4421234567"), gente.telOf("+821012345678")], ["tel:+524421234567", "tel:+821012345678"]);
  assert.equal(gente.whatsappOf("4421234567", "Hola, ¿todo bien?"), "https://wa.me/524421234567?text=Hola%2C%20%C2%BFtodo%20bien%3F");
});

test("registro: dice qué dato falta y en qué campo", () => {
  const person = { name: "Ana López", number: "7001", phone: "4421234567", dept: "manufactura", password: "clave-7001" };
  assert.equal(gente.personProblem(person, depts), null);
  const field = (change) => gente.personProblem({ ...person, ...change }, depts)?.field;
  assert.deepEqual([{ name: " " }, { name: "7001" }, { number: "" }, { phone: "442" }, { dept: "" }, { dept: "ventas" }, { password: "123" }].map(field), ["name", "name", "number", "phone", "dept", "dept", "password"]);
  assert.equal(field({ password: "7001" }), undefined, "puede ser su número de empleado");
  assert.equal(gente.personProblem({ ...person, name: "김대한" }, depts), null);
  assert.equal(gente.cleanName("  ana   lópez "), "ana lópez");
});

test("departamentos: los de fábrica, los que edita el propietario y uno que ya no existe", () => {
  assert.deepEqual(depts.map(({ id }) => id), ["manufactura", "hr", "logistica", "otro"]);
  const saved = gente.deptsOf({ settings: { depts: [{ id: "calidad", name: "Calidad" }, { id: "hr", name: "RH" }, { id: "Mal id", name: "x" }, { id: "vacio", name: " " }] } });
  assert.deepEqual(saved, [{ id: "calidad", name: "Calidad" }, { id: "hr", name: "RH" }]);
  assert.equal(gente.deptName(saved, "hr"), "RH");
  assert.equal(gente.deptName(saved, "manufactura"), "Sin departamento");
  assert.equal(gente.joinOf({ settings: { join: "list" } }), "list");
  assert.equal(gente.joinOf({}), "open");
});

test("camión: quién se espera ese día", () => {
  const rider = { days: [1, 2, 3, 4, 5], skip: ["2027-01-06"] };
  assert.deepEqual(["2027-01-04", "2027-01-06", "2027-01-10"].map((day) => gente.isRiding(rider, day)), [true, false, false]);
  assert.deepEqual(gente.rideDays(rider, "2027-01-07", 4), ["2027-01-07", "2027-01-08", "2027-01-11", "2027-01-12"], "los siguientes días que le toca");
});

test("camión: la parada se elige una vez; se puede mover si transporte lo permite o si ya no está publicada", () => {
  const routes = [{ id: "ruta1", stops: [{ name: "Alameda" }, { name: "Centro" }] }];
  const ride = { route: "ruta1", stop: "Alameda", free: false };
  assert.equal(gente.canMove(ride, routes), false);
  assert.equal(gente.canMove({ ...ride, free: true }, routes), true);
  assert.equal(gente.canMove({ ...ride, stop: "La que quitaron" }, routes), true);
  assert.equal(gente.canMove({ ...ride, route: "ruta9" }, routes), true);
});

test("visitas: revisa los datos y limpia las placas", () => {
  const today = "2026-12-28";
  const visit = { name: "Juan Pérez", people: "2", plates: "", day: "2026-12-29", time: "", reason: "" };
  const wrong = (change) => gente.visitProblem({ ...visit, ...change }, today)?.field ?? null;
  assert.equal(wrong({}), null);
  assert.deepEqual([wrong({ name: "J" }), wrong({ people: "0" }), wrong({ people: "2.5" }), wrong({ people: "51" }), wrong({ people: "" }), wrong({ day: "" }), wrong({ day: "2026-12-27" }), wrong({ day: "2027-02-01" })], ["name", "people", "people", "people", "people", "day", "day", "day"]);
  assert.equal(gente.cleanPlates(" abc-123-d,  xyz.987 "), "ABC-123-D, XYZ 987");
  assert.deepEqual([gente.peopleTitle(1), gente.peopleTitle(3)], ["1 persona", "3 personas"]);
});

test("lista de personas: columnas en cualquier orden, encabezados en español o coreano, y departamentos nuevos", () => {
  const read = (raw) => padron.readPeople(raw, depts);
  const own = read("No. empleado\tNombre\tDepartamento\tCelular\tContraseña\n00451\tAna López\tManufactura\t442 123 4567\tclave-1a\n452\tJuan Pérez\tlogistica\t\t\n453\tKim\tCalidad\t\t\n454\tEva\tCALIDAD\t123\t\n");
  assert.deepEqual(own.rows, [
    { number: "451", name: "Ana López", dept: "manufactura", phone: "4421234567", password: "clave-1a" }, { number: "452", name: "Juan Pérez", dept: "logistica", phone: "", password: "" }, { number: "453", name: "Kim", dept: "Calidad", phone: "", password: "" },
  ]);
  assert.deepEqual(own.newDepts, ["Calidad"]);
  assert.deepEqual(own.wrong.map(({ line, problem }) => [line, problem]), [[5, "El celular no es válido."]]);
  assert.deepEqual([own.withPassword, own.waiting], [1, 2], "sin contraseña: la persona se registra sola");
  const korean = read("부서,이름,사번\r\n제조,김대한,7001\r\n");
  assert.deepEqual(korean.rows, [{ number: "7001", name: "김대한", dept: "manufactura", phone: "", password: "" }]);
  assert.deepEqual(read("451\tclave-1a\n452\tclave-2b").rows.map(({ number, password }) => [number, password]), [["451", "clave-1a"], ["452", "clave-2b"]], "la lista de antes, con dos columnas, sigue sirviendo");
  assert.deepEqual(read("Número de empleado,Contraseña\r\n7098,\r\n").rows, [{ number: "7098", name: "", dept: "", phone: "", password: "" }]);
  assert.deepEqual(read("451\n452").rows.length, 2, "una sola columna de números");
  assert.deepEqual(read("Nombre\tDepartamento\nAna\tHR").wrong[0].problem, "Falta la columna del número de empleado.");
});

test("lista de personas: separadores, renglones malos y contraseñas repetidas", () => {
  const { rows, wrong, shared } = padron.readPeople("Número\tContraseña\r\n00451\tclave-1a\r\n\r\n452;clave-2b\n453, clave-1a\n454 clave-4d\n456\t123\n0451\tclave-9z\n\u00f1\tclave-0k", depts);
  assert.deepEqual(rows.map(({ number, password }) => [number, password]), [["451", "clave-1a"], ["452", "clave-2b"], ["453", "clave-1a"], ["454", "clave-4d"]]);
  assert.deepEqual(wrong.map(({ line, text }) => [line, text]), [[7, "456"], [8, "0451"], [9, "\u00f1"]]);
  assert.match(wrong[1].problem, /repetido/);
  assert.equal(shared, 2);
  assert.deepEqual(padron.readPeople("", depts).rows, []);
  assert.deepEqual(padron.readPeople(padron.peopleCsv([], depts), depts), { rows: [], wrong: [], newDepts: [], withPassword: 0, waiting: 0, shared: 0 }, "sin personas sirve de formato vacío");
});

test("lista de personas: lo que se descarga se vuelve a subir igual, también después de pasar por Excel", () => {
  const people = [
    { number: "451", name: "Ana \"La jefa\" López", dept: "manufactura", phone: "4421234567", password: "004821", address: "Av. Zaragoza 12, int. 3; Col. \"Centro\"" }, { number: "A77", name: "=SUMA(1)", dept: "hr", phone: "+821012345678", password: "=clave1" }, { number: "460", name: "", dept: "", phone: "", password: "" },
  ];
  const file = padron.peopleCsv(people, depts);
  assert.ok(file.startsWith("\ufeff\"Número de empleado\",\"Nombre\",\"Departamento\",\"Celular\",\"Contraseña\",\"Domicilio\"\r\n"));
  assert.ok(file.includes('"=""004821"""') && file.includes('"=""4421234567"""'), "Excel no le quita los ceros ni pone el celular en notación científica");
  const { rows, wrong } = padron.readPeople(file, depts);
  assert.deepEqual(wrong, []);
  assert.deepEqual(rows, people);
});

test("lista de personas: el domicilio es opcional, se reconoce en español o coreano y puede traer saltos de línea", () => {
  const read = (raw) => padron.readPeople(raw, depts).rows.map(({ number, address }) => [number, address]);
  assert.deepEqual(read("Número\tDomicilio\n451\tCalle 5 #12, Col. Centro\n452\t\n"), [["451", "Calle 5 #12, Col. Centro"], ["452", undefined]], "sin domicilio no se toca el que ya tenía");
  assert.deepEqual(read('사번,이름,실거주지 주소\r\n451,Ana,"Calle 5 #12,\r\nCol. Centro\nQuerétaro"\r\n452,Eva,"Av. ""5 de Febrero"" 8"\r\n'), [["451", "Calle 5 #12, Col. Centro Querétaro"], ["452", 'Av. "5 de Febrero" 8']]);
  assert.deepEqual(read('Número\tDirección\n451\tTubo de 5" y 6\n452\tCasa "B"\n'), [["451", 'Tubo de 5" y 6'], ["452", 'Casa "B"']], "unas comillas sueltas no juntan renglones");
  assert.equal(padron.readPeople(`Número\tDomicilio\n451\t${"a".repeat(300)}\n`, depts).rows[0].address.length, 200);
});

test("traslado: qué camión toma cada inscrito ese día, y cuántos suben en cada parada", () => {
  const routes = [{ id: "r1", title: "Ruta 1", shift: "Turno 1", stops: [{ time: "05:50", name: "Alameda" }, { time: "06:10", name: "Centro" }] }, { id: "r2", title: "Ruta 2", shift: "", stops: [{ time: "06:00", name: "Norte" }] }];
  const day = "2027-01-06"; // miércoles
  const week = { route: "r1", stop: "Alameda", days: [1, 2, 3, 4, 5], skip: [] };
  const single = { route: "r2", stop: "Norte", days: [], skip: [] };
  const of = (trip) => padron.tripOf(trip, day, routes);
  assert.deepEqual(of({ single, week }), { kind: "day", route: "Ruta 2", stop: "Norte", time: "06:00" }, "lo que pidió para ese día va primero");
  assert.deepEqual(of({ single: null, week }), { kind: "week", route: "Ruta 1, Turno 1", stop: "Alameda", time: "05:50" }, "ese día le toca su camión de todas las semanas");
  const none = { kind: "", route: "", stop: "", time: "" };
  assert.deepEqual([of({ single: null, week: { ...week, days: [6] } }), of({ single: null, week: { ...week, skip: [day] } }), of({ single: null, week: null }), of(undefined)], [none, none, none, none]);
  assert.deepEqual(of({ single: { ...single, route: "retirada" }, week: null }), { kind: "day", route: "", stop: "Norte", time: "" }, "la ruta ya no está publicada, pero la parada que pidió no se pierde");
  const trips = [{ single }, { single: { ...week, stop: "Centro" } }, { week }, { week }, {}].map(of);
  assert.deepEqual(padron.stopRows(trips), [
    { route: "Ruta 1, Turno 1", time: "05:50", stop: "Alameda", count: 2 }, { route: "Ruta 1, Turno 1", time: "06:10", stop: "Centro", count: 1 }, { route: "Ruta 2", time: "06:00", stop: "Norte", count: 1 },
  ], "en el orden de la ruta");
});

test("pasajeros de un día: en el orden de las paradas, nadie sale dos veces y quien ya no sube cada semana sí sale si pidió ese día", () => {
  const day = "2027-01-06"; // miércoles
  const stops = [{ name: "Alameda" }, { name: "Centro" }, { name: "Zaragoza" }];
  const week = (number, name, stop, days = [1, 2, 3, 4, 5], skip = []) => ({ number, name, stop, days, skip, when: "week" });
  const single = (number, name, stop) => ({ number, name, stop, days: [], skip: [], when: day });
  const riders = [week("1", "Beto", "Centro"), week("2", "Ana", "Centro"), week("3", "Lola", "Alameda", [1]), week("4", "Nora", "Alameda", [3], [day]), week("5", "Hugo", "La que quitaron"), single("2", "Ana", "Alameda"), single("6", "Eva", "Zaragoza"), week("6", "Eva", "Alameda", [])];
  assert.deepEqual(padron.ridersOn(riders, day, stops).map(({ name, stop }) => `${name}: ${stop}`), ["Ana: Alameda", "Beto: Centro", "Eva: Zaragoza", "Hugo: La que quitaron"]);
  assert.deepEqual(padron.ridersOn([...riders].reverse(), day, stops).map(({ name }) => name), ["Ana", "Beto", "Eva", "Hugo"], "no depende del orden en que lleguen");
});

test("tiempo extra: cuenta por departamento y compara inscritos con quienes trabajaron", () => {
  const people = [["1001", "Ana", "manufactura", "yes"], ["1002", "Beto", "manufactura", "yes"], ["1003", "Caro", "logistica", "yes"], ["1004", "Dan", "hr", "no"], ["1005", "Eva", "borrado", "yes"]].map(([number, name, dept, state]) => ({ number, name, dept, state }));
  const counts = padron.countByDept(people);
  assert.deepEqual(counts, { manufactura: 2, logistica: 1, borrado: 1 });
  const rows = (event, found = counts) => padron.deptRows(found, event, depts).map(({ name, count, isSupport }) => [name, count, isSupport]);
  assert.deepEqual(rows({ depts: [] }), [["Manufactura", 2, false], ["Logística", 1, false], ["Sin departamento", 1, false]], "si es de toda la planta nadie va de apoyo");
  assert.deepEqual(rows({ depts: ["logistica", "hr"] }), [["Recursos Humanos", 0, false], ["Logística", 1, false], ["Manufactura", 2, true], ["Sin departamento", 1, true]], "primero quienes lo abrieron, aunque nadie se haya inscrito; después el apoyo");
  assert.deepEqual(rows({ depts: ["hr"] }, {}), [["Recursos Humanos", 0, false]]);
  const worked = padron.readWorked("Número\tNombre\n1001\tAna\n01002\n1009\tZoe\n1009\nno\n");
  assert.deepEqual(worked, { rows: [{ number: "1001", name: "Ana" }, { number: "1002", name: "" }, { number: "1009", name: "Zoe" }], wrong: [{ line: 6, text: "no" }] });
  const result = padron.compareWork(people, worked.rows);
  assert.deepEqual(result.map(({ number, name, result: each }) => [number, name, each]), [["1001", "Ana", "both"], ["1002", "Beto", "both"], ["1003", "Caro", "absent"], ["1005", "Eva", "absent"], ["1009", "Zoe", "extra"]]);
});
