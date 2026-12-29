// Lógica pura: sin pantalla ni red. Repite las mismas reglas que exige el servidor (firestore.rules).
// Pruebas: tests/web/logic.test.js

export const OWNER = "owner";

// ---------------------------------------------------------------- Áreas de servicio
const MENU = ["menu", "Menú"];
const ROUTE = ["route", "Ruta"];
const NOTICE = ["notice", "Aviso"];
const DOCUMENT = ["doc", "Documento"];
const FOUND = ["found", "Objeto encontrado"];
const POLL = ["poll", "Encuesta"];
const CLOSED = ["closed", "Sin servicio"]; // un día en que el área no opera: sale en el calendario del inicio
const OTHER = ["otro", "Otro"];
const WINDOW = { title: "Atención ahora", example: "Ventanilla principal", daily: true, states: [["abierta", "Abierta", "good"], ["cerrada", "Cerrada", "bad"]] };

/** Zonas de la planta para reportar en Limpieza y en Mantenimiento: [id, nombre, icono]. Las mismas que acepta firestore.rules. */
const ZONES = [["lobby", "Lobby", "door"], ["comedor", "Comedor", "food"], ["cleanroom", "Cuarto limpio", "lab"], ["lockers", "Lockers", "locker"], ["dock", "Dock de carga", "truck"], ["oficinas", "Oficinas", "desk"], ["almacen", "Almacén", "store"], ["banos", "Baños", "toilet"], ["comunes", "Áreas comunes", "walk"], ["otra", "Otra zona", "more"]];
/** Lo que la empresa atiende en el dormitorio. */
const SERVICES = [["internet", "Internet", "wifi"], ["agua", "Agua", "water"], ["gas", "Gas", "fire"], ["luz", "Luz", "bulb"], ["clima", "Clima", "cold"], ["muebles", "Muebles y aparatos", "chair"], ["limpieza", "Limpieza y blancos", "laundry"], ["llaves", "Llaves y accesos", "key"], ["mantenimiento", "Reparaciones", "tools"], ["convivencia", "Ruido o convivencia", "sound"], ["seguridad", "Seguridad", "shield"], ["otro", "Otro", "more"]];

/** Los identificadores (comedor, sabor...) se guardan en la base de datos: no cambiarlos. */
export const AREAS = {
  comedor: {
    name: "Comedor", hint: "Menú, sabor y servicio", color: "#C2410C", icon: "food", kinds: [MENU, NOTICE, CLOSED, POLL],
    question: "¿Cómo estuvo tu comida hoy?", place: "Comedor o barra",
    options: [["desayuno", "Desayuno"], ["comida", "Comida"], ["cena", "Cena"]],
    menus: [["coreano", "Coreano"], ["mexicano", "Mexicano"]],
    aspects: [["sabor", "Sabor"], ["temperatura", "Temperatura"], ["variedad", "Variedad"], ["cantidad", "Cantidad"], ["limpieza", "Limpieza"], ["atencion", "Atención"], ["espera", "Tiempo de espera"]],
    board: { title: "Fila ahora", example: "Barra 1", daily: true, states: [["libre", "Sin fila", "good"], ["media", "Fila corta", "warn"], ["larga", "Fila larga", "bad"], ["cerrada", "Cerrada", ""]] },
    topics: [["sabor", "Sabor o cocción"], ["higiene", "Higiene"], ["atencion", "Atención"], ["cantidad", "Cantidad"], ["menu", "Sugerencia de menú"], ["instalaciones", "Instalaciones"], OTHER],
  },
  transporte: {
    name: "Transporte", hint: "Rutas, paradas y horarios", color: "#0F766E", icon: "bus", kinds: [ROUTE, NOTICE, CLOSED, POLL, FOUND],
    question: "¿Cómo estuvo tu viaje hoy?", place: "Ruta o parada",
    options: [["entrada", "Ida al trabajo"], ["salida", "Regreso a casa"]],
    aspects: [["puntualidad", "Puntualidad"], ["operador", "Trato del operador"], ["manejo", "Forma de manejar"], ["comodidad", "Asientos y clima"], ["limpieza", "Limpieza"], ["cupo", "Cupo"]],
    board: { title: "Rutas de hoy", daily: true, states: [["bien", "A tiempo", "good"], ["retraso", "Con retraso", "warn"], ["cancelada", "No pasa hoy", "bad"]] },
    topics: [["retraso", "Retraso"], ["ruta", "Ruta u horario"], ["manejo", "Forma de manejar"], ["unidad", "Estado del camión"], ["perdido", "Objeto perdido"], OTHER],
  },
  limpieza: {
    name: "Limpieza y baños", hint: "Baños, pasillos y áreas comunes", color: "#2F7D32", icon: "clean", kinds: [NOTICE, CLOSED, POLL, DOCUMENT],
    question: "¿Qué tan limpio estuvo hoy?", place: "Lugar exacto", zones: ZONES,
    options: ZONES,
    aspects: [["limpieza", "Limpieza"], ["insumos", "Papel y jabón"], ["olor", "Olor"], ["frecuencia", "Frecuencia"]],
    board: { title: "Estado de baños y áreas", example: "Baño planta 1", states: [["limpio", "Limpio", "good"], ["proceso", "En limpieza", "warn"], ["cerrado", "Fuera de servicio", "bad"]] },
    topics: [["bano", "Baño sucio"], ["insumos", "Falta papel o jabón"], ["basura", "Basura"], ["olor", "Mal olor"], ["plagas", "Plagas"], OTHER],
  },
  mantenimiento: {
    name: "Mantenimiento", hint: "Luz, agua, clima y reparaciones", color: "#92580C", icon: "tools", hasUrgent: true, kinds: [NOTICE, CLOSED, POLL, DOCUMENT],
    question: "¿Cómo te atendió mantenimiento?", place: "Lugar exacto", zones: ZONES,
    options: [],
    aspects: [["rapidez", "Rapidez"], ["calidad", "Calidad del trabajo"], ["trato", "Trato"]],
    board: { title: "Equipos e instalaciones", example: "Clima del comedor", states: [["bien", "Funciona", "good"], ["reparacion", "En reparación", "warn"], ["fuera", "Fuera de servicio", "bad"]] },
    topics: [["luz", "Luz o electricidad"], ["agua", "Agua o fugas"], ["clima", "Clima"], ["mobiliario", "Puertas y muebles"], ["riesgo", "Riesgo de accidente"], OTHER],
  },
  dormitorio: {
    name: "Dormitorio", hint: "Internet, agua, gas y reparaciones", color: "#4F46E5", icon: "bed", hasUrgent: true, kinds: [NOTICE, CLOSED, POLL, DOCUMENT],
    question: "¿Cómo estuvo tu estancia hoy?", place: "Edificio y habitación", services: SERVICES,
    options: [],
    aspects: [["limpieza", "Limpieza"], ["ruido", "Ruido"], ["agua", "Agua y clima"], ["seguridad", "Seguridad"], ["muebles", "Muebles"]],
    board: { title: "Servicios del dormitorio", example: "Lavadora 1", states: [["libre", "Disponible", "good"], ["ocupado", "Ocupado", "warn"], ["fuera", "Fuera de servicio", "bad"]] },
    topics: SERVICES,
  },
  vigilancia: {
    name: "Vigilancia y accesos", hint: "Visitas, gafetes, accesos y estacionamiento", color: "#334155", icon: "shield", hasUrgent: true, kinds: [NOTICE, CLOSED, POLL, FOUND, DOCUMENT],
    question: "¿Cómo te atendió vigilancia hoy?", place: "Acceso o caseta",
    options: [],
    aspects: [["trato", "Trato"], ["rapidez", "Rapidez"], ["orden", "Orden"]],
    board: { title: "Accesos y estacionamiento", example: "Acceso 1", daily: true, states: [["abierto", "Abierto", "good"], ["lleno", "Con fila o lleno", "warn"], ["cerrado", "Cerrado", "bad"]] },
    topics: [["gafete", "Gafete o acceso"], ["trato", "Trato"], ["estacionamiento", "Estacionamiento"], ["perdido", "Objeto perdido"], ["seguridad", "Seguridad"], OTHER],
  },
  mro: {
    name: "MRO", hint: "Materiales, herramientas y consumibles", color: "#BE185D", icon: "box", kinds: [NOTICE, CLOSED, POLL, DOCUMENT],
    question: "¿Cómo te atendió MRO?", place: "Planta o código de material",
    options: [],
    aspects: [["entrega", "Tiempo de entrega"], ["existencia", "Existencia"], ["calidad", "Calidad"], ["atencion", "Atención"]],
    board: WINDOW,
    topics: [["solicitud", "Solicitud de material"], ["retraso", "Entrega atrasada"], ["agotado", "Material agotado"], ["equivocado", "Material equivocado"], ["calidad", "Calidad"], OTHER],
  },
  nomina: {
    name: "Recursos Humanos", hint: "Pagos, prestaciones y permisos", color: "#7E22CE", icon: "payroll", kinds: [NOTICE, CLOSED, POLL, DOCUMENT], off: true,
    question: "¿Cómo te atendieron hoy?", place: "Área o turno",
    options: [],
    aspects: [["claridad", "Claridad"], ["rapidez", "Rapidez"], ["trato", "Trato"]],
    board: WINDOW,
    topics: [["pagos", "Nómina o pagos"], ["extra", "Tiempo extra"], ["permisos", "Vacaciones o permisos"], ["prestaciones", "Prestaciones"], ["ambiente", "Ambiente laboral"], OTHER],
  },
  general: {
    name: "Otros servicios", hint: "Lo que no encuentres arriba", color: "#1428A0", icon: "help", kinds: [NOTICE, CLOSED, POLL, DOCUMENT],
    question: "¿Cómo te atendió Servicios Generales?", place: "Lugar",
    options: [],
    aspects: [["rapidez", "Rapidez"], ["trato", "Trato"], ["calidad", "Calidad"]],
    board: WINDOW,
    topics: [["sugerencia", "Sugerencia"], ["queja", "Queja"], ["solicitud", "Solicitud"], OTHER],
  },
};
export const AREA_IDS = Object.keys(AREAS);
/** Lo que se elige con un botón al reportar en un área: su zona o el servicio del dormitorio. Vacío en las demás. */
export const tilesOf = ({ zones, services }) => zones ?? services ?? [];

export const STAR_WORDS = ["", "Muy malo", "Malo", "Regular", "Bueno", "Excelente"];
export const STATUS = { new: "Recibido", progress: "En proceso", done: "Resuelto" };
export const CHEERS = ["¡Gracias por su trabajo!", "¡La atención de hoy fue excelente!", "Se nota el esfuerzo del equipo.", "¡Sigan así!"];
export const REPLIES = [
  ["En revisión", "Gracias por avisarnos. Ya lo estamos revisando.", "progress"],
  ["Más datos", "Para resolverlo necesitamos un poco más de información: ¿en qué lugar y a qué hora ocurrió?", "progress"],
  ["Atendido", "Ya quedó atendido. Si vuelve a ocurrir, envíanos otro VOC.", "done"],
  ["Sugerencia", "Gracias por tu sugerencia. La tomaremos en cuenta en la planeación de este mes.", "done"],
];
export const LIMITS = { comment: 300, voc: 1000, place: 80, contact: 80, plates: 60, reason: 120, people: 50, cheer: 200, reply: 1000, title: 80, post: 1000, notice: 1000, posts: 40, wall: 12, password: 40, stops: 80, stop: 80, board: 40, row: 40, note: 80, dish: 80, dishes: 200, catalog: 4000, phone: 20, again: 300, options: 6, option: 60 };
export const LATE_HOURS = 72;

// ---------------------------------------------------------------- Fechas (Querétaro: UTC-6 todo el año)
const HOUR = 3600e3;
const DAY = 24 * HOUR;
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const WEEKDAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const utc = (day) => new Date(`${day}T00:00:00Z`);
const plant = (ms) => new Date(ms - 6 * HOUR);
const capital = (text) => text[0].toUpperCase() + text.slice(1);

export const dayOf = (ms) => plant(ms).toISOString().slice(0, 10);
export const addDays = (day, days) => new Date(utc(day).getTime() + days * DAY).toISOString().slice(0, 10);
export const mondayOf = (day) => addDays(day, -((utc(day).getUTCDay() + 6) % 7));
export const monthOf = (day) => day.slice(0, 7);
export const clockOf = (ms) => plant(ms).toISOString().slice(11, 16);
/** De 0 (domingo) a 6 (sábado). */
export const weekdayOf = (day) => utc(day).getUTCDay();
/** "24 dic" */
export const shortDay = (day) => `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1].slice(0, 3)}`;

export function dayTitle(day, today) {
  if (day === today) return "Hoy";
  if (day === addDays(today, -1)) return "Ayer";
  if (day === addDays(today, 1)) return "Mañana";
  return `${WEEKDAYS[utc(day).getUTCDay()]} ${shortDay(day)}`;
}
export const momentTitle = (ms, today) => `${dayTitle(dayOf(ms), today)}, ${clockOf(ms)}`;
export function rangeTitle(from, to) {
  if (from === to) return shortDay(from);
  const year = (day) => (from.slice(0, 4) === to.slice(0, 4) ? "" : ` ${day.slice(0, 4)}`);
  return `${shortDay(from)}${year(from)} al ${shortDay(to)}${year(to)}`;
}

/** Servicio que se propone según la hora: la gente califica poco después de usarlo. */
export function likelyOption(areaId, ms) {
  const hour = Number(clockOf(ms).slice(0, 2));
  if (areaId === "comedor") return hour >= 4 && hour < 11 ? "desayuno" : hour >= 11 && hour < 18 ? "comida" : "cena";
  if (areaId === "transporte") return hour >= 4 && hour < 13 ? "entrada" : "salida";
  return ""; // la zona la elige la persona
}

// ---------------------------------------------------------------- Periodos del tablero
export const PERIODS = { week: "Semana", month: "Mes", year: "Año" };
export const periodOf = (kind, day) => ({ kind, start: kind === "week" ? mondayOf(day) : day.slice(0, kind === "month" ? 7 : 4) });

export function movePeriod({ kind, start }, step) {
  if (kind === "week") return { kind, start: addDays(start, 7 * step) };
  if (kind === "year") return { kind, start: String(Number(start) + step) };
  const [year, month] = start.split("-").map(Number);
  return { kind, start: new Date(Date.UTC(year, month - 1 + step, 1)).toISOString().slice(0, 7) };
}
export const isPast = (period, today) => periodOf(period.kind, today).start > period.start;
export const isCurrentPeriod = (period, today) => periodOf(period.kind, today).start === period.start;

export function periodTitle({ kind, start }) {
  if (kind === "year") return start;
  if (kind === "month") return `${capital(MONTHS[Number(start.slice(5)) - 1])} ${start.slice(0, 4)}`;
  return `${shortDay(start)} al ${shortDay(addDays(start, 6))} ${addDays(start, 6).slice(0, 4)}`;
}
/** Etiqueta con la que el servidor cuenta el periodo completo; el año se suma por meses. */
export const periodTag = ({ kind, start }) => (kind === "week" ? `s${start}` : kind === "month" ? `m${start}` : null);

export function bucketsOf({ kind, start }) {
  if (kind === "year") return MONTHS.map((name, i) => ({ tag: `m${start}-${String(i + 1).padStart(2, "0")}`, short: name.slice(0, 3), title: `${capital(name)} ${start}` }));
  const first = kind === "week" ? start : `${start}-01`;
  const total = kind === "week" ? 7 : new Date(Date.UTC(Number(start.slice(0, 4)), Number(start.slice(5)), 0)).getUTCDate();
  return Array.from({ length: total }, (_, i) => {
    const day = addDays(first, i);
    const weekday = WEEKDAYS[utc(day).getUTCDay()];
    return { tag: `d${day}`, short: kind === "week" ? weekday : String(i + 1), title: `${weekday} ${shortDay(day)}` };
  });
}
/** ¿Todavía no empieza? Compara d2026-12-24 o m2026-12 con el día de hoy. */
export const isFutureTag = (tag, today) => tag.slice(1) > today.slice(0, tag.length - 1);
/** ¿Ya terminó? Sus cuentas no cambian y se pueden guardar en el equipo. */
export const isClosedTag = (tag, today) => {
  const start = tag.slice(1).split("|")[0];
  if (tag[0] === "s") return addDays(start, 6) < today;
  return start < today.slice(0, start.length);
};

// ---------------------------------------------------------------- Envíos de los empleados
/**
 * Espacio que ocupa un envío: solo cabe uno por persona. VOC: uno al día en total; estrellas y ánimos: uno al día por área;
 * solicitudes: una al día por zona o servicio ([item]); visitas: de la 0 a la 9.
 */
export const slotOf = (day, kind, areaId, item = "") => ({ voc: `${day}_voc`, ask: `${day}_ask_${areaId}_${item}`, visit: `${day}_visit_${item}` })[kind] ?? `${day}_${kind}_${areaId}`;

/** Identificador imposible de adivinar que ordena lo más nuevo primero. */
export function newId(ms, random) {
  const order = (9999999999999 - ms).toString(36).padStart(9, "0");
  return order + Array.from(random, (byte) => (byte % 36).toString(36)).join("");
}

/** Etiquetas con las que el tablero cuenta. El servidor calcula las mismas y rechaza las que no coincidan. */
export function ratingTags({ day, stars, option, menu = "", aspect, comment }) {
  const sign = stars >= 4 ? "good" : "bad";
  return [`d${day}`, `s${mondayOf(day)}`, `m${monthOf(day)}`].flatMap((period) => [
    `${period}|${stars}`,
    `${period}|${option}|${stars}`,
    `${period}|${sign}|${aspect}`,
    `${period}|${comment === "" ? "silent" : "comment"}|${sign}`,
    ...(menu ? [`${period}|menu-${menu}|${stars}`] : []),
  ]);
}

export function ratingProblem(areaId, { stars, option, aspect, comment }) {
  const { options } = AREAS[areaId];
  if (!(stars >= 1 && stars <= 5)) return "Toca las estrellas para calificar.";
  if (options.length && !options.some(([id]) => id === option)) return "Elige qué calificas.";
  if (stars <= 2 && !aspect) return "Elige qué falló. Así el proveedor sabe qué corregir.";
  if (comment.trim().length > LIMITS.comment) return `El comentario no puede pasar de ${LIMITS.comment} caracteres.`;
  return null;
}
export function vocProblem({ topic, text, zone, place = "" }, areaId = "general") {
  const { zones, services } = AREAS[areaId];
  if (zones && !zone) return "Elige la zona.";
  if (!topic) return services ? "Elige qué necesitas." : "Elige de qué se trata.";
  if (services && place.trim().length < 2) return "Escribe tu edificio y habitación.";
  if (text.trim().length < 5) return "Cuéntanos un poco más: al menos 5 caracteres.";
  return null;
}

// ---------------------------------------------------------------- Cuentas y contraseñas
/** 00123, 123 y " 0123 " son la misma persona: una sola forma, un solo voto. */
export const cleanNumber = (raw) => raw.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^0+(?=.)/, "");
export const isNumber = (number) => /^[A-Z1-9][A-Z0-9]{1,11}$/.test(number);
const SAFE_LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // sin 0, O, 1, I ni L, que se confunden al dictarlas
export const randomText = (random) => Array.from(random, (byte) => SAFE_LETTERS[byte % SAFE_LETTERS.length]).join("");
export const MIN_PASSWORD = 8;
export function passwordProblem(password) {
  if (password.length < MIN_PASSWORD) return `Usa al menos ${MIN_PASSWORD} caracteres.`;
  if (password !== password.trim() || /\s/.test(password)) return "No uses espacios.";
  if (/^(.)\1+$/.test(password) || /^(12345678|password|contraseña|contrasena)/i.test(password)) return "Es demasiado fácil de adivinar. Prueba con otra.";
  return null;
}

/** Contraseña de un empleado: la asigna el propietario. Más corta que la de un panel porque se escribe en el teléfono. */
export const MIN_EMPLOYEE_PASSWORD = 6;
export function employeePasswordProblem(password, number) {
  if (!password) return "Falta la contraseña.";
  if (/\s/.test(password)) return "No uses espacios.";
  if (password.length < MIN_EMPLOYEE_PASSWORD) return `Usa al menos ${MIN_EMPLOYEE_PASSWORD} caracteres.`;
  if (password.length > LIMITS.password) return `Usa ${LIMITS.password} caracteres como máximo.`;
  if (cleanNumber(password) === number) return "La contraseña no puede ser el número de empleado.";
  if (/^(.)\1+$/.test(password) || "01234567890".includes(password) || "09876543210".includes(password)) return "Es demasiado fácil de adivinar.";
  return null;
}
/** Ocho cifras al azar: fáciles de dictar y de escribir. No empieza con 0 porque Excel lo quitaría. */
export const randomDigits = (random) => Array.from(random, (byte, i) => (i ? byte % 10 : 1 + (byte % 9))).join("");

// ---------------------------------------------------------------- Publicaciones
const text = (value, max) => (typeof value === "string" ? value.slice(0, max) : "");
const list = (value) => (Array.isArray(value) ? value : []);
export const isDay = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

/** Lo publicado lo escriben los proveedores: aquí se descarta lo que no tenga la forma esperada. */
export function cleanPost(raw) {
  if (!raw || typeof raw !== "object" || typeof raw.id !== "string") return null;
  const kind = ["menu", "route", "notice", "doc", "found", "poll", "closed", "event", "off"].includes(raw.kind) ? raw.kind : "notice";
  const day = isDay(raw.day) ? raw.day : ""; // fecha en el calendario: el día de la posada, no el día en que se publicó
  const options = kind === "poll" ? list(raw.options).map((option) => text(option, LIMITS.option).trim()).filter(Boolean).slice(0, LIMITS.options) : [];
  if (!isDay(raw.from) || !isDay(raw.to) || (kind === "poll" && options.length < 2) || (["closed", "event", "off"].includes(kind) && !day)) return null;
  return {
    day, until: day && isDay(raw.until) && raw.until > day ? raw.until : day, time: cleanTime(text(raw.time, 5)), place: text(raw.place, LIMITS.place), titleKo: text(raw.titleKo, LIMITS.title), textKo: text(raw.textKo, LIMITS.post),
    popup: raw.popup === true, nobus: raw.nobus === true, routes: list(raw.routes).filter((id) => typeof id === "string"),
    id: raw.id, kind, title: text(raw.title, LIMITS.title), text: text(raw.text, LIMITS.post), from: raw.from, to: raw.to,
    urgent: raw.urgent === true, ack: raw.ack === true, options, shift: text(raw.shift, 40), at: Number(raw.at) || 0,
    stops: list(raw.stops).filter((stop) => typeof stop?.time === "string" && typeof stop?.name === "string").slice(0, LIMITS.stops),
    pages: list(raw.pages).filter((page) => typeof page?.id === "string").map(({ id, w, h }) => ({ id, w: Number(w) || 1, h: Number(h) || 1 })),
    pdf: raw.pdf && list(raw.pdf.ids).length ? { name: text(raw.pdf.name, 120) || "documento.pdf", ids: raw.pdf.ids.filter((id) => typeof id === "string") } : null,
  };
}
const FORMER = { nomina: "Nómina y relaciones laborales" }; // nombre de fábrica que ya cambió: quien no lo editó ve el nuevo
const areaName = (id, saved) => (saved && saved !== FORMER[id] ? saved : AREAS[id].name);
export function cleanPortal(raw) {
  const settings = raw?.settings?.areas ?? {};
  const areas = {};
  for (const id of AREA_IDS) {
    areas[id] = {
      on: typeof settings[id]?.on === "boolean" ? settings[id].on : !AREAS[id].off,
      name: areaName(id, text(settings[id]?.name, 40)),
      phone: text(settings[id]?.phone, LIMITS.phone),
      posts: list(raw?.[id]?.posts).map(cleanPost).filter(Boolean).sort((a, b) => b.at - a.at),
      board: list(raw?.[id]?.board).filter((row) => typeof row?.id === "string" && typeof row?.name === "string").slice(0, LIMITS.board)
        .map((row) => ({ id: row.id, name: text(row.name, LIMITS.title + 42), state: text(row.state, 20), note: text(row.note, LIMITS.note), minutes: Number(row.minutes) || 0, at: Number(row.at) || 0 })),
      dishes: list(raw?.[id]?.dishes).filter((dish) => typeof dish?.id === "string" && isDay(dish.day) && typeof dish.name === "string")
        .map((dish) => ({ id: dish.id, day: dish.day, meal: text(dish.meal, 20), menu: text(dish.menu, 20), name: text(dish.name, LIMITS.dish), kcal: Number(dish.kcal) || 0, tags: list(dish.tags).filter((tag) => labelOf(CONTAINS, tag)) })),
      wall: list(raw?.[id]?.wall).filter((cheer) => typeof cheer?.text === "string" && typeof cheer?.id === "string").slice(0, LIMITS.wall),
    };
  }
  return areas;
}
/** Teléfono del servicio médico, que el propietario escribe junto a los de las áreas. */
export const medicalOf = (raw) => text(raw?.settings?.medical, LIMITS.phone);
/** Color de marca que el propietario puede elegir (css/app.css). El primero es el que se ve mientras no elija. */
export const DESIGNS = ["azul", "verde", "vino"];
export const designOf = (raw) => (DESIGNS.includes(raw?.settings?.design) ? raw.settings.design : DESIGNS[0]);
/** Opciones de una encuesta, una por renglón y sin repetir. */
export const readOptions = (raw) => raw.split(/\r?\n/).map((line) => line.trim().slice(0, LIMITS.option)).filter((line, i, all) => line && all.findIndex((other) => plain(other) === plain(line)) === i);
export const isLive = (post, today) => post.from <= today && today <= post.to;
export const isExpired = (post, today) => post.to < today;
/** "Ruta 1 Centro, Turno 2": dos turnos de la misma ruta llevan el mismo título. */
export const routeName = ({ title, shift }) => [title, shift].filter(Boolean).join(", ");
/** "Turno 1, 05:50 a 07:15" */
export const routeTimes = ({ shift, stops }) => [shift, stops.length > 0 && `${stops[0].time} a ${stops.at(-1).time}`].filter(Boolean).join(", ");

/** "ruta|parada" → último día en que se publica. Con esto el servidor sabe si la parada que alguien eligió sigue existiendo. */
export const stopsOf = (posts) => Object.fromEntries(posts.filter(({ kind }) => kind === "route").flatMap(({ id, stops = [], to }) => stops.map(({ name }) => [`${id}|${name}`, to])));

// ---------------------------------------------------------------- Estado en vivo, platillos y materiales
export const CONTAINS = [["gluten", "Gluten"], ["leche", "Leche"], ["huevo", "Huevo"], ["soya", "Soya"], ["cacahuate", "Cacahuate"], ["nueces", "Nueces"], ["pescado", "Pescado"], ["mariscos", "Mariscos"], ["ajonjoli", "Ajonjolí"], ["cerdo", "Cerdo"], ["res", "Res"], ["picante", "Picante"]];
/** Estado que se muestra a los empleados, o null si ya no vale: lo que cambia cada día solo cuenta el día en que se reportó. */
export function rowState(areaId, row, now) {
  const { states, daily } = AREAS[areaId].board;
  const [, label, tone] = states.find(([id]) => id === row?.state) ?? [];
  return label && (!daily || dayOf(row.at) === dayOf(now)) ? { label: row.state === "retraso" && row.minutes ? `${row.minutes} min de retraso` : label, tone } : null;
}
export function sinceTitle(ms, now) {
  const minutes = Math.max(0, Math.floor((now - ms) / 60e3));
  if (minutes < 1) return "hace un momento";
  if (minutes < 60) return `hace ${minutes} min`;
  if (dayOf(ms) === dayOf(now)) return `hoy, ${clockOf(ms)}`;
  return momentTitle(ms, dayOf(now)).toLowerCase();
}
/** Cuánto falta para que pase el camión por una parada, con el retraso reportado. */
export function arrivalOf(time, row, now) {
  const minutesOf = (clock) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
  const isToday = Boolean(row) && dayOf(row.at) === dayOf(now);
  if (isToday && row.state === "cancelada") return { isCancelled: true, late: 0, left: null, time };
  const late = isToday && row.state === "retraso" ? row.minutes : 0;
  const due = (minutesOf(time) + late) % 1440;
  let left = due - minutesOf(clockOf(now));
  if (left < -720) left += 1440; // una ruta de noche que pasa después de las doce
  return { isCancelled: false, late, left, time: `${String(Math.floor(due / 60)).padStart(2, "0")}:${String(due % 60).padStart(2, "0")}` };
}
export function leftTitle(left) {
  if (left < 0) return "Ya pasó";
  if (left === 0) return "Pasa ahora";
  return left < 60 ? `En ${left} min` : `En ${Math.floor(left / 60)} h ${left % 60} min`;
}
const WEEKDAY_CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
/** Aviso semanal en el calendario del teléfono: enlace de Google Calendar y archivo .ics para iPhone y Outlook. [days]: de 0 (domingo) a 6. */
export function reminderOf({ title, place, time, days, now }) {
  let day = dayOf(now);
  while (!days.includes(utc(day).getUTCDay()) || (day === dayOf(now) && time <= clockOf(now))) day = addDays(day, 1);
  const stamp = (iso) => iso.slice(0, 19).replace(/[-:]/g, "");
  const start = `${day}T${time}:00`;
  const rule = `RRULE:FREQ=WEEKLY;BYDAY=${[...days].sort().map((n) => WEEKDAY_CODES[n]).join(",")}`;
  const end = new Date(Date.parse(`${start}Z`) + 5 * 60e3).toISOString();
  const safe = (value) => value.replace(/[\\;,]/g, "\\$&").replace(/\s+/g, " ");
  return {
    google: `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: "TEMPLATE", text: title, location: place, dates: `${stamp(start)}/${stamp(end)}`, ctz: "America/Mexico_City", recur: rule })}`,
    // Hora sin zona: es la del reloj del teléfono, que está en la planta
    ics: ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SEMEX//ES", "BEGIN:VEVENT", `UID:${stamp(start)}-${time.replace(":", "")}@semex`, `DTSTAMP:${stamp(new Date(now).toISOString())}Z`, `DTSTART:${stamp(start)}`, "DURATION:PT5M", rule,
      `SUMMARY:${safe(title)}`, `LOCATION:${safe(place)}`, "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${safe(title)}`, "TRIGGER:-PT15M", "END:VALARM", "END:VEVENT", "END:VCALENDAR", ""].join("\r\n"),
  };
}

// ¿Voy a comer? y platillos favoritos
const MEAL_ENDS = { desayuno: 11, comida: 18, cena: 24 }; // hora en que termina cada servicio, como en likelyOption
/** ¿Todavía sirve avisar que uno va a comer ese día? */
export const isMealOpen = (day, meal, now) => day > dayOf(now) || (day === dayOf(now) && Number(clockOf(now).slice(0, 2)) < MEAL_ENDS[meal]);
/** La siguiente comida de hoy que tiene platillos: { day, meal, dishes } o null. */
export function nextMeal(dishes, now) {
  const day = dayOf(now);
  const served = dishes.filter((dish) => dish.day === day);
  const meal = Object.keys(MEAL_ENDS).find((id) => isMealOpen(day, id, now) && served.some((dish) => dish.meal === id));
  return meal ? { day, meal, dishes: served.filter((dish) => dish.meal === meal) } : null;
}
/** Respuestas a "¿vas a comer?": un menú, si hay para elegir, o solo sí. */
export function mealOptions(dishes) {
  const menus = AREAS.comedor.menus.filter(([id]) => dishes.some((dish) => dish.menu === id));
  return [...(menus.length > 1 ? menus : [["si", "Sí"]]), ["no", "No voy a comer aquí"]];
}
/** Platillos servidos, uno por renglón, para saber después cuáles gustaron. */
export const packDishes = (dishes) => dishes.map(({ day, meal, menu, id, name }) => [day, meal, menu, id, name.replace(/\s+/g, " ")].join("\t")).join("\n");
export const openDishes = (packed) => (packed ? packed.split("\n").map((line) => { const [day, meal, menu, id, name] = line.split("\t"); return { id, day, meal, menu, name }; }) : []);
export const keepDishes = (old, served, oldest) => [...new Map([...old, ...served].map((dish) => [dish.id, dish])).values()].filter(({ day }) => day >= oldest).sort((a, b) => (a.day < b.day ? -1 : 1));
/** Junta los votos de un platillo servido varios días y pone primero los que más gustaron. [rows]: { name, up, down }. */
export function rankDishes(rows) {
  const dishes = new Map();
  for (const { name, up, down } of rows) {
    const old = dishes.get(plain(name).trim()) ?? { name: name.trim(), up: 0, down: 0, total: 0, times: 0 };
    dishes.set(plain(name).trim(), { ...old, up: old.up + up, down: old.down + down, total: old.total + up + down, times: old.times + 1 });
  }
  const score = ({ up, total }) => (up + 2) / (total + 4); // con un solo voto no se gana a un platillo con cincuenta
  return [...dishes.values()].filter(({ total }) => total > 0).map((dish) => ({ ...dish, share: dish.up / dish.total })).sort((a, b) => score(b) - score(a));
}

/** Tres columnas de Excel: código, material y existencia. Solo se guarda si hay o no: las cantidades no se publican. */
export function readCatalog(raw) {
  const rows = new Map();
  const wrong = [];
  raw.split(/\r?\n/).forEach((source, i) => {
    if (!source.trim()) return;
    const [code = "", name = "", stock = ""] = source.split(source.includes("\t") ? "\t" : ";").map((cell) => cell.trim());
    const amount = Number(stock.replace(/,/g, ""));
    if (i === 0 && stock && Number.isNaN(amount)) return; // encabezado
    if (!code || !name || !stock || Number.isNaN(amount)) wrong.push({ line: i + 1, text: code || source.trim().slice(0, 20) });
    else rows.set(code, { code: code.slice(0, 30), name: name.slice(0, 80), ok: amount > 0 });
  });
  return { rows: [...rows.values()], wrong };
}
/** Un texto con un renglón por material pesa la quinta parte que una lista de objetos. */
export const packCatalog = (rows) => rows.map(({ code, name, ok }) => `${code}\t${name}\t${ok ? 1 : 0}`).join("\n");
export const openCatalog = (packed) => (packed ? packed.split("\n").map((line) => { const [code, name, ok] = line.split("\t"); return { code, name, ok: ok === "1" }; }) : []);
export function findMaterials(rows, search) {
  const words = plain(search).split(/\s+/).filter(Boolean);
  return words.length ? rows.filter(({ code, name }) => words.every((word) => plain(`${code} ${name}`).includes(word))) : [];
}

// Paradas de una ruta: se escriben una por una o se pegan de Excel
/** "615", "6.15", "06:15:00" o "6:15 p. m." quedan como "06:15" y "18:15". Vacío si no es una hora. */
export function cleanTime(raw) {
  const [, digits, minute, half] = raw.trim().match(/^(\d{1,2})[:.\s]?(\d{2})(?::\d{2})?\s*(?:h(?:rs?)?\.?|([ap])\.?\s?m\.?)?$/i) ?? [];
  const hour = half && Number(digits) <= 12 ? (Number(digits) % 12) + (half.toLowerCase() === "p" ? 12 : 0) : Number(digits);
  return hour <= 23 && Number(minute) <= 59 ? `${String(hour).padStart(2, "0")}:${minute}` : "";
}
// La unidad (hrs, a. m.) solo cuenta si no sigue otra letra: "06:10 Hércules" y "06:30 Amazcala" son nombres completos
const TIME = "\\d{1,2}[:.]\\d{2}(?::\\d{2})?(?:\\s*(?:h(?:rs?)?|[ap]\\.?\\s?m)(?!\\p{L})\\.?)?";
const TIME_FIRST = new RegExp(`^(${TIME})[\\s\\-–—|,;:]*(.*)$`, "iu");
const TIME_LAST = new RegExp(`^(.*?)[\\s\\-–—|,;:]+(${TIME})$`, "iu");
const HEADING = /^\W*(hora|parada|llegada|salida|horario|punto)\D*$/i;

/** Una parada por línea: "06:10 Plaza Boulevares", "Plaza Boulevares 6:10" o dos columnas de Excel. Lo que no se entiende se conserva para corregirlo. */
export function readStops(raw) {
  const lines = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length > 1 && HEADING.test(lines[0])) lines.shift();
  return lines.map((line) => {
    const first = line.match(TIME_FIRST);
    const last = first ? null : line.match(TIME_LAST);
    const [time, name] = first ? [first[1], first[2]] : last ? [last[2], last[1]] : ["", line];
    return { time: cleanTime(time) || time, name: name.replace(/\s+/g, " ").trim().slice(0, LIMITS.stop) };
  });
}

/** Orden de viaje. Una ruta de noche puede pasar de 23:50 a 00:10: empieza después del hueco más largo sin paradas. */
export function inTravelOrder(stops) {
  const minutes = ({ time }) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const sorted = [...stops].sort((a, b) => minutes(a) - minutes(b));
  const gaps = sorted.map((stop, i) => (minutes(stop) - minutes(sorted.at(i - 1)) + 1440) % 1440);
  const start = Math.max(0, gaps.indexOf(Math.max(...gaps)));
  return [...sorted.slice(start), ...sorted.slice(0, start)];
}

/** Revisa los renglones del editor: { stops } en orden de viaje, o { text, key, field } de lo primero que falta corregir. */
export function checkStops(rows) {
  const stops = [];
  for (const { key, ...row } of rows) {
    const [time, name] = [row.time.trim(), row.name.trim()];
    if (!time && !name) continue; // un renglón vacío no estorba
    if (!cleanTime(time)) return { key, field: "time", text: `${time ? `${time} no es una hora` : "Falta la hora"}. Escríbela así: 06:10.` };
    if (!name) return { key, field: "name", text: "Falta el nombre de la parada." };
    stops.push({ time: cleanTime(time), name });
  }
  if (stops.length > LIMITS.stops) return { text: `Una ruta admite hasta ${LIMITS.stops} paradas.` };
  return { stops: inTravelOrder(stops) };
}

export const plain = (value) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").toLowerCase();
export function findRoutes(posts, search) {
  const words = plain(search).split(/\s+/).filter(Boolean);
  return posts.filter((post) => {
    const content = plain([post.title, post.shift, post.text, ...post.stops.map((stop) => stop.name)].join(" "));
    return words.every((word) => content.includes(word));
  });
}

/**
 * Buscador del inicio, sobre lo que ya se descargó: áreas, temas para reportar, rutas, platillos, avisos y estado en vivo.
 * [areas]: las visibles, con su id y, si hace falta, [words] en otro idioma. Devuelve { area, title, note, query } para abrir la página del área.
 */
export function searchPortal(areas, search, today) {
  const words = plain(search).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const matches = (...texts) => { const content = plain(texts.filter(Boolean).join(" ")); return words.every((word) => content.includes(word)); };
  const found = [];
  for (const area of areas) {
    const add = (title, note, query = "") => found.push({ area, title, note, query });
    const { name, hint, topics, options, zones = [] } = AREAS[area.id];
    if (matches(area.name, name, hint, area.words)) add(area.name, hint);
    for (const post of area.posts.filter((each) => isLive(each, today))) {
      const stop = post.stops.find((each) => matches(each.name));
      if (stop) add(routeName(post), `${stop.time} ${stop.name}`, `q=${encodeURIComponent(stop.name)}`);
      else if (matches(post.title, post.shift, post.text)) add(routeName(post), area.name, post.kind === "route" ? `q=${encodeURIComponent(post.title)}` : "");
    }
    for (const dish of area.dishes.filter(({ day }) => day >= today)) if (matches(dish.name)) add(dish.name, `${dayTitle(dish.day, today)}, ${labelOf(options, dish.meal)}`);
    for (const row of area.board) if (matches(row.name)) add(row.name, area.name);
    for (const [id, label] of topics) if (id !== OTHER[0] && matches(label, area.topicWords?.[id])) add(`Reportar: ${label}`, area.name, `t=${id}`);
    for (const [id, label] of zones) if (matches(label, area.topicWords?.[id])) add(`Reportar: ${label}`, area.name, `z=${id}`);
  }
  const mro = areas.find(({ id }) => id === "mro");
  if (mro) found.push({ area: mro, title: "Buscar en la lista de MRO", note: search.trim(), query: `q=${encodeURIComponent(search.trim())}` });
  return found.slice(0, 20);
}

// ---------------------------------------------------------------- Cuentas del tablero
/** [counts]: cuántas calificaciones hay de 1 a 5 estrellas. */
export function summarize(counts) {
  const total = counts.reduce((sum, count) => sum + count, 0);
  return { total, average: total ? counts.reduce((sum, count, i) => sum + count * (i + 1), 0) / total : null };
}
export const addCounts = (rows) => [0, 1, 2, 3, 4].map((i) => rows.reduce((sum, row) => sum + row[i], 0));
export const oneDecimal = (value) => (value == null ? "–" : value.toFixed(1));

export function vocStats(vocs, now) {
  const open = vocs.filter((voc) => voc.status !== "done");
  const answered = vocs.filter((voc) => voc.repliedAt);
  return {
    total: vocs.length,
    open: open.length,
    done: vocs.length - open.length,
    late: open.filter((voc) => isLate(voc, now)).length,
    confirmed: vocs.filter((voc) => voc.status === "done" && voc.verdict === "yes").length,
    reopened: open.filter(isReopened).length,
    hours: answered.length ? answered.reduce((sum, voc) => sum + (voc.repliedAt - voc.createdAt), 0) / answered.length / HOUR : null,
  };
}
/** Cuántas solicitudes hay por zona o servicio, de más a menos: [{ id, label, count, open }]. Las de antes de elegir zona van al final. */
export function countTiles(area, vocs) {
  const tiles = tilesOf(area);
  const tileOf = (voc) => (area.zones ? voc.zone ?? "" : voc.topic);
  const rows = tiles.map(([id, label]) => ({ id, label, own: vocs.filter((voc) => tileOf(voc) === id) })).sort((a, b) => b.own.length - a.own.length);
  const others = vocs.filter((voc) => !tiles.some(([id]) => id === tileOf(voc)));
  return [...rows, { id: "", label: area.zones ? "Sin zona" : "Otro", own: others }].filter(({ own }) => own.length)
    .map(({ id, label, own }) => ({ id, label, count: own.length, open: own.filter(({ status }) => status !== "done").length }));
}
/** El proveedor lo dio por resuelto y la persona todavía no dice si quedó. */
export const needsVerdict = (voc) => voc.status === "done" && !(voc.verdictAt >= voc.updatedAt);
export const isReopened = (voc) => voc.status !== "done" && voc.verdict === "no";
export const isLate = (voc, now) => voc.status !== "done" && now - voc.createdAt > LATE_HOURS * HOUR;
export const hoursTitle = (hours) => (hours == null ? "–" : hours < 1 ? "< 1 h" : hours < 48 ? `${Math.round(hours)} h` : `${Math.round(hours / 24)} días`);

/** Archivo para Excel. El apóstrofo evita que un texto que empieza con = se ejecute como fórmula. */
export function toCsv(rows) {
  const cell = (value) => {
    const raw = String(value ?? "");
    return `"${(/^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw).replaceAll('"', '""')}"`;
  };
  return `\ufeff${rows.map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;
}

export const labelOf = (pairs, id) => pairs.find(([key]) => key === id)?.[1] ?? "";
/** "Menú coreano"; vacío si la persona no lo eligió. */
export const menuTitle = (area, id) => (labelOf(area.menus, id) ? `Menú ${labelOf(area.menus, id).toLowerCase()}` : "");
export const folio = (id) => id.slice(-6).toUpperCase();

// ---------------------------------------------------------------- Mensajes de error
const MESSAGES = {
  offline: "Sin conexión. Revisa tu señal e inténtalo de nuevo.",
  used: "Ya participaste hoy. Podrás hacerlo de nuevo mañana.",
  login: "El número o la contraseña no coinciden.",
  stale: "Tu acceso cambió. Entra de nuevo o pide ayuda en Servicios Generales.",
  password: "Contraseña incorrecta.",
  closed: "Esta área todavía no tiene contraseña. Pídela a Servicios Generales.",
  throttled: "Demasiados intentos. Espera unos minutos y vuelve a intentar.",
  expired: "Tu acceso terminó o la contraseña cambió. Vuelve a entrar.",
  quota: "El servicio llegó a su límite de hoy. Avisa a Servicios Generales.",
  conflict: "Alguien más guardó cambios al mismo tiempo. Inténtalo de nuevo.",
  refused: "No se pudo guardar porque algo cambió mientras tanto. Revisa e inténtalo de nuevo.",
  taken: "Este número ya tiene cuenta o todavía no está en la lista de Servicios Generales. Si ya te registraste, entra con tu contraseña.",
};
export const messageOf = (error, fallback = "No se pudo completar. Inténtalo de nuevo.") => MESSAGES[error?.code] ?? (error?.friendly ? error.message : fallback);
export class Problem extends Error {
  constructor(code, message) {
    super(message ?? MESSAGES[code] ?? code);
    this.code = code;
    this.friendly = Boolean(message);
  }
}
