// Datos de ejemplo: tres meses de calificaciones, VOC, ánimos, menú y rutas. Nada de esto es real.
import { closingOf } from "../web/js/agenda.js";
import { loginOf } from "../web/js/backend.js";
import { addDays, AREA_IDS, AREAS, dayOf, mondayOf, monthOf, newId, OWNER, packCatalog, packDishes, ratingTags, slotOf, stopsOf, tilesOf } from "../web/js/logic.js";
import { createRest, SERVER_TIME } from "../web/js/rest.js";

export const DEMO_PASSWORDS = { [OWNER]: "demo-dueno", ...Object.fromEntries(AREA_IDS.map((id) => [id, `demo-${id}`])) };
export const DEMO_EMPLOYEE = { number: "70001", password: "70001" }; // la contraseña inicial es el número de empleado

// Siempre los mismos números "al azar"
function dice(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const COMMENTS = {
  comedor: [["La sopa llegó fría a la segunda barra.", 2, "temperatura"], ["Muy ricas las enchiladas, repitan ese menú.", 5, "sabor"], ["Falta más verdura en la cena.", 3, "variedad"], ["Las personas de la barra 1 atienden muy bien.", 5, "atencion"], ["Esperé 20 minutos en la fila.", 2, "espera"], ["Buena porción de carne hoy.", 4, "cantidad"], ["Las charolas estaban mojadas.", 3, "limpieza"], ["El pozole estuvo excelente.", 5, "sabor"]],
  transporte: [["Pasó 10 minutos tarde por Juriquilla.", 2, "puntualidad"], ["El operador maneja con mucho cuidado.", 5, "manejo"], ["No sirve el clima de la unidad 14.", 2, "comodidad"], ["Llegamos a tiempo toda la semana.", 5, "puntualidad"], ["Viene muy lleno en el turno 1.", 3, "cupo"]],
  limpieza: [["No había jabón en el baño de planta 2.", 2, "insumos"], ["Los baños de planta 1 siempre están limpios.", 5, "limpieza"]],
  mantenimiento: [["Arreglaron la fuga el mismo día.", 5, "rapidez"]], dormitorio: [["El agua caliente se termina a las 6.", 2, "agua"]], vigilancia: [["Muy amables en la caseta 1.", 5, "trato"]],
  mro: [["Los guantes llegaron dos semanas después de pedirlos.", 2, "entrega"], ["Me surtieron la herramienta el mismo día.", 5, "entrega"]], general: [], nomina: [],
};
const VOCS = [
  ["comedor", "menu", "Barra 2", "Propongo un día a la semana con opción vegetariana para las personas que no comen carne.", 1, "new", "", ""],
  ["comedor", "higiene", "Barra 1", "Encontré un cabello en el arroz de la comida.", 5, "new", "", "Ext. 2214"],
  ["comedor", "sabor", "", "La salsa verde está demasiado salada desde el lunes.", 3, "progress", "Gracias por avisarnos. Ajustamos la receta y la revisará el chef mañana.", ""],
  ["comedor", "instalaciones", "Comedor norte", "Dos ventiladores no funcionan y hace mucho calor.", 12, "done", "Ya se cambiaron los dos ventiladores. Gracias por el reporte.", ""],
  ["transporte", "retraso", "Ruta 3, Juriquilla", "La ruta 3 llegó 15 minutos tarde dos días seguidos.", 2, "new", "", ""],
  ["transporte", "unidad", "Ruta 1", "El asiento 12 tiene el cinturón roto.", 8, "done", "Se reparó el cinturón y se revisaron todos los de la unidad.", ""],
  ["limpieza", "insumos", "Baño planta 2", "No hay papel ni jabón desde la mañana.", 1, "progress", "Ya mandamos material. Revisaremos el surtido dos veces por turno.", "", "banos"],
  ["mantenimiento", "luz", "Pasillo B", "Lámpara parpadeando frente a los lockers.", 4, "new", "", "", "lockers"],
  ["mantenimiento", "riesgo", "Escalera norte", "El barandal está suelto y alguien se puede caer.", 1, "progress", "Ya cerramos el paso. El soldador viene en la fecha indicada.", "", "comunes"],
  ["dormitorio", "agua", "Edificio A, 203", "Sale muy poca agua en la regadera.", 6, "done", "Se limpió la válvula y ya tiene presión normal.", ""],
  ["mantenimiento", "clima", "Oficina de planta 1", "El clima gotea sobre un escritorio.", 5, "done", "Se destapó el drenaje del equipo.", "", "oficinas"],
  ["dormitorio", "internet", "Edificio B, 104", "El wifi se corta todas las noches después de las 9.", 1, "new", "", ""],
  ["dormitorio", "internet", "Edificio A, 210", "No llega la señal al cuarto del fondo.", 3, "progress", "Mañana instalan un repetidor en el piso 2.", ""],
  ["dormitorio", "gas", "Edificio A, 105", "Se terminó el gas de la cocina.", 2, "done", "Se cambió el tanque.", ""],
  ["dormitorio", "llaves", "Edificio C, 301", "La llave entra, pero ya no gira.", 0, "new", "", ""],
  ["mantenimiento", "clima", "Junto a la línea 2", "El manómetro del clima marca más presión de lo normal.", 2, "new", "", "", "cleanroom"],
  ["mantenimiento", "mobiliario", "Andén 3", "La cortina del andén no baja completa.", 3, "done", "Se cambió el resorte.", "", "dock"],
  ["mantenimiento", "agua", "Junto a la recepción", "Hay una gotera en el techo.", 1, "new", "", "", "lobby"],
  ["limpieza", "basura", "", "Los botes están llenos desde ayer.", 1, "new", "", "", "comedor"],
  ["limpieza", "olor", "Vestidor de hombres", "Huele a humedad.", 2, "done", "Se lavó el piso y se abrió la ventilación.", "", "lockers"],
  ["limpieza", "bano", "Baño planta 1", "El segundo sanitario está tapado.", 3, "done", "Quedó destapado el mismo día.", "", "banos"],
];
// Visitas: [quién llega, personas, placas, días desde hoy, hora, empresa o motivo, estado, respuesta]
const GUESTS = [
  ["Juan Pérez Molina", 2, "ABC-123-D", 1, "10:00", "Aire Frío del Bajío, revisión del clima", "new", ""],
  ["Kim Min-jun", 4, "UJX-55-21, UJX-55-22", 2, "09:30", "Auditoría de calidad", "new", ""],
  ["Lucía Herrera", 1, "", 0, "12:00", "Entrevista en Recursos Humanos", "yes", "Que se registre en el acceso 1."],
  ["Transportes Del Valle", 3, "XK-90-871", 0, "15:00", "Entrega de lockers", "yes", ""],
  ["Mario Salas", 6, "", -1, "11:00", "Recorrido escolar", "no", "Ese día hay inventario. Propón otra fecha."],
];
const VERDICTS = { "Edificio A, 203": ["yes", ""], "Oficina de planta 1": ["no", "Dejó de gotear un día y hoy volvió a mojar el escritorio."] }; // lo que contestó la persona cuando se dio por resuelto
const URGENT = "riesgo"; // el VOC con este tema se muestra como urgente y con fecha estimada
const DISHES = [
  ["comida", "coreano", "Bibimbap de res", 640, ["res", "huevo", "soya", "ajonjoli"]], ["comida", "mexicano", "Enchiladas verdes con pollo", 710, ["leche", "picante"]],
  ["comida", "", "Sopa de verduras", 120, []], ["cena", "coreano", "Kimchi jjigae con tofu", 480, ["cerdo", "soya", "picante"]], ["cena", "mexicano", "Pescado a la veracruzana", 520, ["pescado"]],
];
// Días pasados, con la parte de la gente a la que le gustó cada uno
const SERVED = [["Bibimbap de res", "coreano", 0.93], ["Enchiladas verdes con pollo", "mexicano", 0.9], ["Pozole rojo", "mexicano", 0.96], ["Bulgogi con arroz", "coreano", 0.95], ["Hígado encebollado", "mexicano", 0.24], ["Sopa de algas", "coreano", 0.38], ["Tacos de guisado", "mexicano", 0.88], ["Pescado empapelado", "mexicano", 0.52], ["Kimbap de atún", "coreano", 0.71], ["Chiles rellenos", "mexicano", 0.81]];
const VOTES = { // votos de ejemplo por pregunta; {hoy} y {mañana} son fechas
  comedor: { "meal-{hoy}-comida": { coreano: 86, mexicano: 214, no: 17 }, "meal-{hoy}-cena": { coreano: 41, mexicano: 95, no: 22 }, "meal-{mañana}-comida": { coreano: 12, mexicano: 38, no: 3 }, "post-postre": { o1: 64, o2: 41, o3: 88 }, "dish-platillo-0-0": { up: 37, down: 3 }, "dish-platillo-0-1": { up: 52, down: 7 }, "dish-platillo-0-2": { up: 11, down: 9 } },
  transporte: { "post-retraso": { ok: 143 } },
};
const BOARDS = { // [nombre, estado, minutos desde que se reportó, nota]
  comedor: [["Barra 1", "larga", 4], ["Barra 2", "libre", 4]],
  limpieza: [["Baño planta 1", "limpio", 35], ["Baño planta 2", "proceso", 6], ["Vestidores", "limpio", 80]],
  mantenimiento: [["Clima del comedor", "reparacion", 60 * 26, "La refacción llega el lunes."], ["Elevador de carga", "bien", 60 * 50]],
  dormitorio: [["Lavadora 1", "libre", 12], ["Lavadora 2", "ocupado", 25], ["Secadora 1", "fuera", 60 * 20, "Ya está pedida la reparación."]],
  vigilancia: [["Acceso 1", "abierto", 40], ["Estacionamiento norte", "lleno", 18]],
  mro: [["Ventanilla de MRO", "abierta", 90]],
};
const MATERIALS = [["GU-0102", "Guante de nitrilo, talla M", true], ["GU-0103", "Guante de nitrilo, talla G", false], ["LE-0040", "Lentes de seguridad claros", true], ["BR-0114", "Broca para metal 1/4", true], ["CI-0021", "Cinta amarilla de piso 2 pulgadas", false], ["BA-0009", "Batería AA, paquete de 4", true]];
const ROUTES = [
  ["Ruta 1 Centro", [["05:50", "Alameda Hidalgo"], ["06:05", "Av. 5 de Febrero"], ["06:20", "Plaza del Parque"], ["06:40", "Bernardo Quintana"], ["07:15", "Planta, acceso 1"]]],
  ["Ruta 2 El Marqués", [["05:45", "La Cañada"], ["06:00", "Saldarriaga"], ["06:25", "La Pradera"], ["07:10", "Planta, acceso 1"]]],
  ["Ruta 3 Juriquilla", [["05:40", "Juriquilla Santa Fe"], ["05:55", "Jurica"], ["06:15", "Plaza Boulevares"], ["06:35", "San Pedrito Peñuelas"], ["07:15", "Planta, acceso 2"]]],
  ["Ruta 4 Corregidora", [["05:35", "El Pueblito"], ["05:50", "Candiles"], ["06:10", "Constituyentes"], ["07:10", "Planta, acceso 2"]]],
];

// Personas inventadas: 48 cuentas; los celulares terminan en 555 01xx, que no existen
const NAMES = ["Ana López Rangel", "José Luis Mendoza", "María Fernanda Ortiz", "Carlos Hernández Vega", "Daniela Ruiz Soto", "Miguel Ángel Torres", "Laura Jiménez Peña", "Roberto Cruz Díaz", "Karla Morales León", "Jorge Ramírez Luna", "Sofía Castillo Mora", "Luis Enrique Flores", "Paola Guerrero Ríos", "Fernando Aguilar Paz", "Claudia Navarro Gil", "Iván Salazar Cano",
  "Patricia Domínguez", "Óscar Medina Rojas", "Verónica Campos Lara", "Raúl Espinoza Neri", "Gabriela Fuentes Mata", "Héctor Vargas Olvera", "Diana Lozano Trejo", "Arturo Ibarra Solís"];
const DEPTS = ["manufactura", "manufactura", "manufactura", "logistica", "manufactura", "people", "logistica", "calidad"];
const DEPT_LIST = [["manufactura", "Manufactura"], ["calidad", "Calidad"], ["logistica", "Logística"], ["people", "People"]].map(([id, name]) => ({ id, name }));
const STREETS = ["Calle Pino", "Calle Encino", "Av. del Sol", "Calle Luna", "Privada Nogal"];
const SUBURBS = ["Col. Las Palmas", "Col. El Mirador", "Fracc. Los Arcos", "Col. San Pedro"];
// Tiempo extra: [semanas desde el domingo que viene, personas que se necesitan, departamentos que lo abren, inscritos de ahí, apoyo de otros, texto]
const EXTRA_DAYS = [
  [0, 30, ["manufactura"], 17, 3, ["Líneas 1 y 2.", "1·2라인입니다."]], [0, 8, ["calidad"], 4, 0, ["", ""]], [1, 25, ["manufactura", "logistica"], 9, 1, ["Solo línea 2 y embarques.", "2라인과 출하 담당자만 해당합니다."]],
  [1, 0, [], 12, 0, ["Inventario general.", "전체 재고 조사입니다."]], [-1, 20, ["manufactura"], 16, 2, ["", ""]],
];
export async function fillDemo(firebase, { config, now, menus, menuSize, routePage, routeSize }) {
  const db = createRest({ host: "https://firestore.googleapis.com", root: `projects/${config.projectId}/databases/${config.databaseId}/documents`, apiKey: "demo", fetch: null });
  const random = dice(20261224);
  const bytes = (size) => Uint8Array.from({ length: size }, () => Math.floor(random() * 256));
  const today = dayOf(now);
  const at = (day, hour) => Date.parse(`${day}T06:00:00Z`) + hour * 3600e3; // medianoche de Querétaro más [hour]
  const put = (path, data, ms = now) => firebase.commit([db.set(path, data)], new Date(ms).toISOString());

  for (const id of [OWNER, ...AREA_IDS]) {
    firebase.addAccount(`${id}@demo`, DEMO_PASSWORDS[id], `uid-${id}`);
    put(`access/${id}`, { account: `${id}@demo`, uid: `uid-${id}`, changedAt: SERVER_TIME }, at(addDays(today, -20), 10));
    if (id !== OWNER) put(`vault/${id}`, { password: DEMO_PASSWORDS[id] });
  }
  const hexOf = (list) => Array.from(list, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const hex = () => hexOf(bytes(32));
  /** Inscripción al camión con el mismo identificador que calcula la página. [when]: "week" o una fecha. */
  const ride = async ({ key, number, name, phone, dept }, when, route, stop, days = [], skip = []) => put(`bus/${hexOf(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${key}|bus/${when}`))))}`, { list: `${when}|${route}`, when, route, stop, days, skip, free: false, number, name, phone, dept, at: SERVER_TIME });
  const people = await Promise.all(Array.from({ length: 48 }, async (_, n) => {
    const number = String(70001 + n);
    const profile = { name: n < 24 ? NAMES[n] : `${NAMES[n - 24].split(" ")[0]} ${NAMES[(n * 7) % 24].split(" ").slice(1).join(" ")}`, phone: `4425550${100 + n}`, dept: DEPTS[n % 8] };
    const other = String(10_000_000 + Math.floor(random() * 89_999_999));
    const own = n % 5 === 2; // la cambió; los de n % 16 === 9 tienen una de antes, que no eligieron
    const password = own || n % 16 === 9 ? other : number;
    const key = hex();
    const address = n % 3 ? `${STREETS[n % STREETS.length]} ${11 + n * 7}, ${SUBURBS[n % SUBURBS.length]}, Querétaro` : "";
    return { number, password, key, login: await loginOf(number, password), ...profile, address, ...(own && { own }) };
  }));
  for (const [n, { number, password, key, login, own, address, ...profile }] of people.entries()) {
    put(`accounts/${number}`, { password, login, key, ...profile, ...(address && { address }), ...(own && { own }), changedAt: SERVER_TIME }, at(addDays(today, -15 + (n % 4)), 10));
    put(`login/${login}`, { number, key, ...profile });
  }
  for (const [n, name] of ["Ricardo Montes Vela", "Silvia Arroyo Paz", "Tomás Quintero Ley"].entries()) put(`roster/${70101 + n}`, { name, phone: "", dept: DEPTS[n] }); // en la lista, todavía sin registrarse

  const mood = { comedor: 4.05, transporte: 3.85, limpieza: 4.1, mantenimiento: 4.2, dormitorio: 3.7, vigilancia: 4.4, mro: 3.6, general: 4.3 };
  const visitors = { comedor: 26, transporte: 15, limpieza: 7, mantenimiento: 3, dormitorio: 4, vigilancia: 3, mro: 3, general: 2 };
  for (const [area, daily] of Object.entries(visitors)) {
    const { options, aspects, menus: kinds = [] } = AREAS[area];
    for (let back = 84; back >= 0; back--) {
      const day = addDays(today, -back);
      const isSunday = new Date(`${day}T00:00:00Z`).getUTCDay() === 0;
      const drift = mood[area] + 0.35 * Math.sin(back / 9) + (area === "comedor" ? (84 - back) * 0.004 : 0);
      const total = Math.round(daily * (isSunday ? 0.25 : 0.75 + random() * 0.5));
      for (let n = 0; n < total; n++) {
        const which = random() < 0.85 ? Math.floor(random() ** 0.7 * kinds.length) : -1; // algunas personas no eligen menú
        const menu = kinds[which]?.[0] ?? "";
        const stars = Math.max(1, Math.min(5, Math.round(drift + ([0.2, -0.2][which] ?? 0) + (random() + random() + random() - 1.5) * 1.9)));
        const option = options.length ? options[Math.floor(random() ** 0.8 * options.length)][0] : "";
        const note = random() < 0.12 ? COMMENTS[area].filter(([, s]) => (s >= 4) === (stars >= 4))[Math.floor(random() * 4)] : null;
        const aspect = note?.[2] ?? (stars <= 2 || random() < 0.6 ? aspects[Math.floor(random() ** 1.6 * aspects.length)][0] : "");
        const rating = { day, stars: note?.[1] ?? stars, option, menu, aspect, comment: note?.[0] ?? "" };
        const ms = Math.min(at(day, 7 + random() * 13), now - n * 1000);
        put(`areas/${area}/ratings/${newId(ms, bytes(16))}`, { ...rating, tags: ratingTags(rating), receipt: "", createdAt: SERVER_TIME }, ms);
      }
    }
  }
  for (const [i, [area, topic, place, text, back, status, reply, contact, zone]] of VOCS.entries()) {
    const day = addDays(today, -back);
    const ms = Math.min(at(day, 11 + random() * 5), now - 3600e3);
    const id = newId(ms, bytes(16));
    const path = `areas/${area}/voc/${id}`;
    const { number, key, login } = people[[2, 3, 6].includes(i) ? 0 : i + 1]; // tres son de la persona de ejemplo, ya con respuesta
    const receipt = hex();
    const slot = tilesOf(AREAS[area]).length ? slotOf(day, "ask", area, zone ?? topic) : slotOf(day, "voc", area);
    put(`receipts/${receipt}`, { key, login, number, slot, item: id, createdAt: SERVER_TIME }, ms);
    put(`personal/${key}/sent/${slot}`, { area, kind: "voc", item: id, stars: 0, text: text.slice(0, 120), createdAt: SERVER_TIME }, ms);
    put(path, { day, week: mondayOf(day), month: monthOf(day), topic, ...(zone && { zone }), place, text, contact, photo: false, urgent: topic === URGENT, status: "new", reply: "", receipt, createdAt: SERVER_TIME }, ms);
    if (status !== "new") firebase.commit([db.merge(path, { status, reply, due: topic === URGENT ? addDays(today, 2) : "", repliedAt: SERVER_TIME, updatedAt: SERVER_TIME })], new Date(ms + (4 + random() * 20) * 3600e3).toISOString());
    const [verdict, again] = VERDICTS[place] ?? [];
    if (verdict) firebase.commit([db.merge(path, { verdict, again, status: verdict === "no" ? "progress" : "done", verdictAt: SERVER_TIME })], new Date(ms + 30 * 3600e3).toISOString());
  }
  for (const [i, [name, count, plates, ahead, time, reason, status, reply]] of GUESTS.entries()) {
    const ms = now - (26 - i) * 3600e3;
    const id = newId(ms, bytes(16));
    const { number, key, ...host } = people[i === 0 ? 0 : i + 9]; // la primera es de la persona de ejemplo
    put(`visits/${id}`, { name, people: count, plates, day: addDays(today, ahead), time, reason, number, host: host.name, phone: host.phone, dept: host.dept, status: "new", reply: "", receipt: "", createdAt: SERVER_TIME }, ms);
    if (i === 0) put(`personal/${key}/sent/${slotOf(dayOf(ms), "visit", "", "0")}`, { area: "vigilancia", kind: "visit", item: id, stars: 0, text: name, createdAt: SERVER_TIME }, ms);
    if (status !== "new") firebase.commit([db.merge(`visits/${id}`, { status, reply, decidedAt: SERVER_TIME })], new Date(ms + 2 * 3600e3).toISOString());
  }
  const vote = (area, ballot, choices) => { for (const [choice, times] of Object.entries(choices)) for (let n = 0; n < times; n++) put(`areas/${area}/votes/${ballot}-${choice}-${n}`, { tag: `${ballot}|${choice}`, day: today }); };
  for (const [area, ballots] of Object.entries(VOTES)) for (const [ballot, choices] of Object.entries(ballots)) vote(area, ballot.replace("{hoy}", today).replace("{mañana}", addDays(today, 1)), choices);
  const served = Array.from({ length: 24 }, (_, n) => ({ id: `servido-${n}`, day: addDays(today, -1 - Math.floor(n / 2)), meal: "comida", menu: SERVED[n % SERVED.length][1], name: SERVED[n % SERVED.length][0] }));
  put("catalog/platillos", { text: packDishes(served), at: SERVER_TIME });
  for (const [n, { id }] of served.entries()) { const total = 14 + Math.floor(random() * 22); const up = Math.round(total * SERVED[n % SERVED.length][2]); vote("comedor", `dish-${id}`, { up, down: total - up }); }
  const wall = [];
  for (const [i, text] of ["¡Gracias por su trabajo!", "Las señoras de la barra 2 siempre nos reciben con una sonrisa.", "¡La comida de hoy fue excelente!", "Se nota el esfuerzo del equipo."].entries()) {
    const day = addDays(today, -i);
    const ms = at(day, 13) > now ? now - 3600e3 : at(day, 13);
    const id = newId(ms, bytes(16));
    put(`areas/comedor/cheers/${id}`, { day, week: mondayOf(day), month: monthOf(day), text, receipt: "", createdAt: SERVER_TIME }, ms);
    if (i === 1 || i === 2) wall.push({ id, text, day });
  }
  put(`areas/comedor/notices/${newId(now, bytes(16))}`, { title: "Auditoría de higiene", text: "El lunes a las 10:00 visitaremos la cocina y el almacén. Tengan a la mano las bitácoras de temperatura.", createdAt: SERVER_TIME }, now - 5 * 3600e3);

  // Calendario: posada, descanso y tiempo extra de varios departamentos en tres domingos; el que ya pasó tiene la asistencia comparada
  const sunday = addDays(mondayOf(today), today === addDays(mondayOf(today), 6) ? 13 : 6);
  const routeOf = (n) => { const [title, stops] = ROUTES[[0, 0, 0, 1, 1, 2, 2, 3][n % 8]]; return [`ruta${ROUTES.findIndex(([name]) => name === title)}`, stops[n % (stops.length - 1)][1]]; };
  const extra = Object.fromEntries(await Promise.all(EXTRA_DAYS.map(async ([week, need, depts, signed, support, [text, textKo]], n) => {
    const day = addDays(sunday, 7 * week);
    const id = `0domingo${n}`.padEnd(25, "0");
    const event = { day, start: "08:00", end: "16:00", need, depts, text, textKo, closes: closingOf(addDays(day, -1), "15:00"), bus: true, cancelled: false, at: now - 3 * 3600e3 };
    const isOwn = ({ dept }) => !depts.length || depts.includes(dept);
    const team = [...people.slice(1).filter(isOwn).slice(0, signed), ...people.slice(1).filter((person) => !isOwn(person)).slice(0, support)]; // la persona de ejemplo todavía no se inscribe
    const worked = [...team.slice(2).map(({ number }) => ({ number, name: "" })), { number: "70188", name: "Hugo Mora" }]; // faltaron dos y llegó uno sin inscribirse
    put(`extra/${id}`, { ...event, month: day.slice(0, 7), ...(day < today && { worked, workedAt: SERVER_TIME }) }, now - 3 * 3600e3);
    for (const person of team) {
      const vote = `extra-${n}-${person.number}`;
      put(`extra/${id}/people/${person.number}`, { number: person.number, name: person.name, dept: person.dept, state: "yes", vote, at: SERVER_TIME }, now - 2 * 3600e3);
      put(`areas/general/votes/${vote}`, { tag: `extra-${id}|yes`, day: today });
    }
    for (const [i, person] of team.entries()) if (i % 4 === 1) await ride(person, day, ...routeOf(i + n)); // uno de cada cuatro pidió camión para ese día
    return [id, event];
  })));
  // Inscritos al camión: once en la ruta 1, menos en las demás
  for (const [n, person] of people.slice(1, 34).entries()) await ride(person, "week", ...routeOf(n), n % 3 ? [1, 2, 3, 4, 5] : [1, 2, 3, 4, 5, 6, 0], n === 8 ? [today] : []);

  for (const [id, data] of Object.entries(menus)) put(`files/menu-${id}`, { area: "comedor", type: "image/jpeg", data, createdAt: SERVER_TIME });
  put("files/ruta", { area: "transporte", type: "image/jpeg", data: routePage, createdAt: SERVER_TIME });
  const monday = mondayOf(today);
  const post = { text: "", urgent: false, shift: "", stops: [], pages: [], pdf: null, from: today, to: addDays(today, 7) };
  const board = Object.fromEntries(Object.entries(BOARDS).map(([area, rows]) => [area, rows.map(([name, state, minutes, note = ""], i) => ({ id: `vivo-${i}`, name, state, note, at: now - minutes * 60e3 }))]));
  put("catalog/mro", { text: packCatalog(MATERIALS.map(([code, name, ok]) => ({ code, name, ok }))), at: SERVER_TIME }, now - 3 * 3600e3);
  const master = { posts: [
    { ...post, id: "posada", kind: "event", title: "Posada de la planta", titleKo: "POSADA 행사", text: "Cena, música y rifa. Trae tu gafete.", textKo: "저녁 식사, 공연, 경품 추첨이 있습니다. 사원증을 지참하십시오.", day: addDays(today, 2), until: addDays(today, 2), time: "18:00", place: "Comedor norte", popup: true, to: addDays(today, 2), at: now - 4 * 3600e3 },
    { ...post, id: "descanso", kind: "off", title: "", day: addDays(today, 4), until: addDays(today, 4), nobus: true, to: addDays(today, 4), at: now - 5 * 3600e3 },
    { ...post, id: "vales", kind: "notice", title: "Entrega de vales de despensa", titleKo: "식료품 상품권 지급", text: "Del lunes al miércoles, de 12:00 a 15:00, en la oficina de Servicios Generales.", textKo: "월요일부터 수요일까지 12:00~15:00, 총무 사무실에서 지급합니다.", ack: true, at: now - 6 * 3600e3 },
  ] };
  put("public/portal", {
    master, extra,
    ...Object.fromEntries(Object.keys(board).map((area) => [area, { posts: [], wall: [], board: board[area] }])),
    settings: { join: "closed", depts: DEPT_LIST, areas: { vigilancia: { on: true, name: AREAS.vigilancia.name, phone: "442 555 0100" } }, medical: "442 555 0111" }, last: "comedor",
    comedor: { wall, board: board.comedor, dishes: [0, 1].flatMap((next) => DISHES.map(([meal, menu, name, kcal, tags], i) => ({ id: `platillo-${next}-${i}`, day: addDays(today, next), meal, menu, name, kcal, tags }))), posts: [{ ...post, id: "postre", kind: "poll", title: "¿Qué postre quieres el viernes?", options: ["Flan napolitano", "Arroz con leche", "Bingsu de frijol rojo"], to: addDays(today, 4), at: now - 60 }, ...AREAS.comedor.menus.map(([id, name], i) => ({ ...post, id: `menu-${id}`, kind: "menu", title: `Menú ${name.toLowerCase()}`, from: monday, to: addDays(monday, 6), pages: [{ id: `menu-${id}`, ...menuSize }], at: now - i }))] },
    transporte: { wall: [], stops: stopsOf(ROUTES.map(([, stops], i) => ({ id: `ruta${i}`, kind: "route", to: addDays(today, 300), stops: stops.map(([time, name]) => ({ time, name })) }))), posts: [
      { ...post, id: "retraso", kind: "notice", title: "Ruta 3: hoy sale 15 minutos más tarde", text: "Hay obras en Boulevard Universitario. Mañana vuelve a su horario normal.", urgent: true, ack: true, to: today, at: now },
      { ...post, id: "sin-ruta2", kind: "closed", title: "La unidad entra a servicio mecánico", day: addDays(today, 3), until: addDays(today, 3), routes: ["ruta1"], to: addDays(today, 3), at: now - 2 },
      ...ROUTES.map(([title, stops], i) => ({ ...post, id: `ruta${i}`, kind: "route", title, shift: "Turno 1", stops: stops.map(([time, name]) => ({ time, name })), to: addDays(today, 300), at: now - i, ...(i === 0 && { pages: [{ id: "ruta", ...routeSize }] }) })),
    ] },
    vigilancia: { wall: [], board: board.vigilancia, posts: [{ ...post, id: "llaves", kind: "found", title: "Llaves con llavero rojo", text: "Se encontraron en el estacionamiento norte. Recógelas en la caseta 1.", to: addDays(today, 30), at: now - 9 }] },
    mro: { wall: [], board: board.mro, posts: [{ ...post, id: "entrega", kind: "notice", title: "Horario de entrega de materiales", text: "Del lunes al viernes de 12:00 a 15:00 en la ventanilla de MRO. Lleva tu gafete y el código del material.", to: addDays(today, 14), at: now - 5 }] },
  });
}
