// Lógica pura de la versión web: sin DOM ni Firebase, con las mismas reglas que la app Android y firestore.rules.
// Pruebas: tests/web/logic.test.js

export const CAFETERIA = "cafeteria";
export const MIN_PASSWORD_LENGTH = 8;

export const STATUS = {
  SUBMITTED: "Recibido",
  IN_REVIEW: "En revisión",
  HOLD: "En espera",
  RESOLVED: "Resuelto",
};
export const URGENCY = { NORMAL: "Normal", HIGH: "Alta", CRITICAL: "Crítica" };
export const MEAL = { LUNCH: "Comida", LATE_NIGHT: "Turno nocturno" };

export const REPLY_TEMPLATES = [
  ["Recibido", "Gracias por tu VOC. Ya lo recibimos y lo estamos revisando."],
  ["Atendido", "Ya atendimos tu reporte. Si el problema continúa, envía un nuevo VOC con el folio de referencia."],
  ["Más datos", "Para darte una solución necesitamos más datos: ¿podrías indicarnos el lugar exacto y el horario?"],
  ["Programado", "Tu solicitud quedó programada. Te avisaremos aquí cuando esté resuelta."],
];

const area = (sortOrder, code, iconKey, accentHex, name, subtitle, managerName, managerEmail, subCategories) => ({
  code, name, subtitle, iconKey, accentHex, managerName, managerEmail, subCategories, sortOrder,
});

export const DEFAULT_CHANNELS = [
  area(0, "dormitory", "dormitory", "#1428A0", "Dormitorio", "Mantenimiento, limpieza y convivencia en dormitorios",
    "Administración de Dormitorio", "dormitorio-voc@semex.com",
    ["Mantenimiento", "Limpieza", "Clima/Agua", "Ruido/Convivencia", "Seguridad", "Otros"]),
  area(1, CAFETERIA, "cafeteria", "#F47230", "Comedor", "Menú diario, calidad de alimentos y servicio del comedor",
    "Administración de Comedor", "comedor-voc@semex.com",
    ["Sabor/Cocción", "Higiene/Limpieza", "Servicio/Rapidez", "Cantidad/Porción", "Sugerencia de menú", "Instalaciones", "Otros"]),
  area(2, "commuter_bus", "bus", "#0D9488", "Transporte de personal", "Rutas, horarios, unidades y seguridad en traslados",
    "Coordinación de Transporte", "transporte-voc@semex.com",
    ["Rutas/Horarios", "Retraso/Puntualidad", "Seguridad vial", "Clima/Asientos", "Trato del operador", "Otros"]),
  area(3, "labor_payroll", "payroll", "#7C3AED", "Relaciones laborales y nómina", "Consultas de nómina, prestaciones y relaciones laborales",
    "Relaciones Laborales y Nómina", "rh-nomina@semex.com",
    ["Nómina/Pagos", "Tiempo extra", "Vacaciones/Permisos", "Prestaciones", "Ambiente laboral", "Otros"]),
];

// ---------------------------------------------------------------- Mensajes compartidos con la app Android
export const MSG = {
  subCategory: "Selecciona una subcategoría antes de enviar.",
  titleShort: "El título debe tener al menos 2 caracteres.",
  titleLong: "El título no puede exceder 100 caracteres.",
  contentShort: "Escribe al menos 5 caracteres en el detalle.",
  contentLong: "El detalle no puede exceder 2,000 caracteres.",
  location: "El lugar o referencia no puede exceder 80 caracteres.",
  replyEmpty: "Escribe una respuesta antes de enviar.",
  replyLong: "La respuesta no puede exceder 1,000 caracteres.",
  areaTitle: "Escribe un título (2 a 100 caracteres).",
  postBody: "La descripción no puede exceder 1,000 caracteres.",
  postEmpty: "Agrega una imagen, un enlace o una descripción.",
  noticeAreas: "Selecciona al menos un área.",
  noticeBody: "Escribe el mensaje (máximo 2,000 caracteres).",
  link: "El enlace debe empezar con https:// y no llevar espacios.",
  menuMain: "Ingresa el plato principal (1 a 80 caracteres).",
  adminName: "Ingresa un nombre válido (1 a 60 caracteres).",
  adminAreas: "Selecciona al menos 1 área (máximo 20).",
  codeWrong: "Código incorrecto. Revisa el que publicó Servicios Generales.",
  codeFormat: "Usa de 6 a 20 letras, números o guiones.",
  limitUsed: "Ya enviaste tu VOC de hoy. Podrás enviar otro mañana.",
  email: "Escribe un correo válido.",
  credentials: "Correo o contraseña incorrectos.",
  emailInUse: 'Ese correo ya tiene una cuenta. Toca "Ya tengo cuenta" para entrar, o usa el botón de Google.',
  weakPassword: "Usa una contraseña más segura, de al menos 8 caracteres.",
  emailDisabled: "El acceso con correo todavía no está activado. Avisa a Servicios Generales.",
  userDisabled: "Esta cuenta está desactivada. Avisa a Servicios Generales.",
  tooMany: "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.",
  network: "Sin conexión a internet. Revisa tu señal e inténtalo de nuevo.",
  signIn: "No se pudo iniciar sesión. Inténtalo de nuevo en unos minutos.",
};
export const SHARED_MESSAGES = Object.values(MSG);

const AUTH_MESSAGES = {
  "auth/invalid-email": MSG.email,
  "auth/invalid-credential": MSG.credentials,
  "auth/wrong-password": MSG.credentials,
  "auth/user-not-found": MSG.credentials,
  "auth/invalid-login-credentials": MSG.credentials,
  "auth/email-already-in-use": MSG.emailInUse,
  "auth/weak-password": MSG.weakPassword,
  "auth/operation-not-allowed": MSG.emailDisabled,
  "auth/user-disabled": MSG.userDisabled,
  "auth/too-many-requests": MSG.tooMany,
  "auth/network-request-failed": MSG.network,
};
export const authMessage = (code) => AUTH_MESSAGES[code] ?? MSG.signIn;

// ---------------------------------------------------------------- Fechas (Querétaro: UTC-6 todo el año)
const HOUR = 3600e3;
const DAY = 24 * HOUR;
const local = (ms) => new Date(ms - 6 * HOUR);
const two = (n) => String(n).padStart(2, "0");
const WEEKDAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

export const dayKey = (ms) => local(ms).toISOString().slice(0, 10);
export const addDays = (key, days) => new Date(Date.parse(`${key}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const weekday = (key) => new Date(`${key}T00:00:00Z`).getUTCDay();
const dayMonth = (key) => `${key.slice(8, 10)}/${key.slice(5, 7)}`;

export function shortDate(ms) {
  const d = local(ms);
  return `${dayMonth(dayKey(ms))} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
}

export function dayTitle(key, now) {
  const today = dayKey(now);
  const names = { [today]: "Hoy", [addDays(today, 1)]: "Mañana", [addDays(today, -1)]: "Ayer" };
  return `${names[key] ?? WEEKDAYS[weekday(key)]} ${dayMonth(key)}`;
}

export function canRateMenu(key, now) {
  const today = dayKey(now);
  return key <= today && key >= addDays(today, -2);
}

export function currentMeal(now) {
  const hour = local(now).getUTCHours();
  return hour >= 20 || hour < 6 ? "LATE_NIGHT" : "LUNCH";
}

// ---------------------------------------------------------------- Acceso y permisos
export const normalizeEmail = (email) => (email ?? "").trim().toLowerCase();
export const isEmail = (email) => {
  const clean = normalizeEmail(email);
  return clean.length >= 5 && clean.length <= 120 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean);
};

export const isLimitUsed = (limit, now) => Boolean(limit?.lastVocAt) && dayKey(limit.lastVocAt) >= dayKey(now);
export const folio = (id) => (id ?? "").slice(0, 6).toUpperCase();
export const normalizeCode = (raw) => raw.replace(/\s/g, "").toUpperCase();
export const isCodeValid = (code) => /^[A-Z0-9-]{6,20}$/.test(code);
export const isRegistered = ({ required, since, joinedAt }) =>
  !required || (since != null && joinedAt != null && joinedAt >= since);

/**
 * [coMasters]: lista de Masters adjuntos, o null si el servidor no dejó leerla (no es Master).
 * Así la página, que es pública, no necesita llevar escrito el correo del propietario.
 */
export function resolveProfile(user, coMasters, admin) {
  const email = normalizeEmail(user.email);
  const isMaster = coMasters !== null;
  const isOwner = isMaster && !coMasters.map(normalizeEmail).includes(email);
  const isAreaAdmin = !isMaster && user.emailVerified && Boolean(admin?.active)
    && normalizeEmail(admin.email) === email && admin.channelIds.length > 0;
  return {
    isOwner,
    isMaster,
    isAreaAdmin,
    isAdmin: isMaster || isAreaAdmin,
    channelIds: isAreaAdmin ? [...admin.channelIds] : [],
    title: isOwner ? "Master (propietario)" : isMaster ? "Master adjunto" : isAreaAdmin ? "Administrador de área" : "Colaborador",
  };
}

export const administers = (profile, channelId) => profile.isMaster || profile.channelIds.includes(channelId);
export const canChangeStatus = (profile, ticket) =>
  profile.isMaster || (administers(profile, ticket.channelId) && ticket.status !== "RESOLVED");

/** Navegadores dentro de otras apps (WhatsApp, Facebook, KakaoTalk...): Google bloquea ahí su inicio de sesión. */
export function isInAppBrowser(userAgent) {
  if (/FBAN|FBAV|Instagram|KAKAOTALK|Line\/|MicroMessenger|; wv\)/i.test(userAgent)) return true;
  return /iPhone|iPad|iPod/.test(userAgent) && !/Safari\//.test(userAgent);
}

// ---------------------------------------------------------------- Validación (null = correcto)
const HTTPS_URL = /^https:\/\/\S{3,490}$/;
export const safeLink = (url) => (HTTPS_URL.test(url ?? "") ? url : null);
const linkProblem = (url) => (url.trim() !== "" && !HTTPS_URL.test(url.trim()) ? MSG.link : null);
const between = (text, min, max) => text.trim().length >= min && text.trim().length <= max;

export function validateVoc({ subCategory, title, content, location }) {
  if (!between(subCategory, 1, 40)) return MSG.subCategory;
  if (title.trim().length < 2) return MSG.titleShort;
  if (title.trim().length > 100) return MSG.titleLong;
  if (content.trim().length < 5) return MSG.contentShort;
  if (content.trim().length > 2000) return MSG.contentLong;
  if (location.trim().length > 80) return MSG.location;
  return null;
}

export function validateReply(content) {
  if (content.trim() === "") return MSG.replyEmpty;
  return content.trim().length > 1000 ? MSG.replyLong : null;
}

export function validatePost({ title, body, linkUrl, hasImage }) {
  if (!between(title, 2, 100)) return MSG.areaTitle;
  if (body.trim().length > 1000) return MSG.postBody;
  if (linkProblem(linkUrl)) return MSG.link;
  return !hasImage && linkUrl.trim() === "" && body.trim() === "" ? MSG.postEmpty : null;
}

export function validateNotice({ title, body, linkUrl, areaCount }) {
  if (areaCount < 1) return MSG.noticeAreas;
  if (!between(title, 2, 100)) return MSG.areaTitle;
  if (!between(body, 1, 2000)) return MSG.noticeBody;
  return linkProblem(linkUrl);
}

export function validateAdmin({ email, displayName, channelIds }) {
  if (!isEmail(email)) return MSG.email;
  if (!between(displayName, 1, 60)) return MSG.adminName;
  return channelIds.length < 1 || channelIds.length > 20 ? MSG.adminAreas : null;
}

// ---------------------------------------------------------------- Listas y dashboard
export function groupNotices(notices) {
  const groups = new Map();
  for (const notice of notices) {
    const group = groups.get(notice.groupId);
    if (group) {
      group.channelNames.push(notice.channelName);
      group.ids.push(notice.id);
    } else {
      groups.set(notice.groupId, { ...notice, channelNames: [notice.channelName], ids: [notice.id] });
    }
  }
  return [...groups.values()]
    .map((group) => ({ ...group, channelNames: group.channelNames.sort() }))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export const isOpen = (ticket) => ticket.status !== "RESOLVED";
export const isUnanswered = (ticket) => isOpen(ticket) && ticket.commentCount === 0;

const plain = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const STATES = { unanswered: isUnanswered, pending: isOpen, resolved: (ticket) => !isOpen(ticket) };

export function filterTickets(tickets, { query = "", channelId = null, state = "all", criticalOnly = false }) {
  const wanted = plain(query.trim());
  return tickets.filter((ticket) =>
    (!channelId || ticket.channelId === channelId)
    && (!criticalOnly || ticket.urgency === "CRITICAL")
    && (STATES[state]?.(ticket) ?? true)
    && (wanted === "" || plain([ticket.title, ticket.content, folio(ticket.id), ticket.authorName].join("\n")).includes(wanted)));
}

export const unreadTicketIds = (tickets, seen) =>
  new Set(tickets.filter((ticket) => ticket.commentCount > (seen[ticket.id] ?? 0)).map((ticket) => ticket.id));

const average = (values) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null);
const replyHours = (tickets) => average(tickets
  .filter((ticket) => ticket.firstReplyAt && ticket.firstReplyAt >= ticket.createdAt)
  .map((ticket) => (ticket.firstReplyAt - ticket.createdAt) / HOUR));

/** Últimas 8 semanas (de lunes a domingo), con las mismas definiciones que VocAnalyticsEngine en Android. */
export function dashboard({ tickets, menus, channelId, now }) {
  const today = dayKey(now);
  const monday = addDays(today, -((weekday(today) + 6) % 7));
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const start = addDays(monday, (i - 7) * 7);
    return { start, label: i === 7 ? "Esta sem." : dayMonth(start), total: 0, resolved: 0 };
  });
  const inWindow = (key) => key >= weeks[0].start && key < addDays(monday, 7);

  const scoped = tickets.filter((ticket) => !channelId || ticket.channelId === channelId);
  const period = scoped.filter((ticket) => inWindow(dayKey(ticket.createdAt)));
  const resolved = period.filter((ticket) => !isOpen(ticket));
  for (const ticket of period) {
    const week = [...weeks].reverse().find((candidate) => candidate.start <= dayKey(ticket.createdAt));
    week.total += 1;
    if (!isOpen(ticket)) week.resolved += 1;
  }
  const unanswered = scoped.filter(isUnanswered);
  const rated = period.filter((ticket) => ticket.rating > 0 && (channelId || ticket.channelId === CAFETERIA));
  const votes = !channelId || channelId === CAFETERIA
    ? menus.filter((menu) => menu.ratingCount > 0 && inWindow(menu.dateLabel))
    : [];
  const voteCount = votes.reduce((sum, menu) => sum + menu.ratingCount, 0);
  return {
    weeks,
    periodTotal: period.length,
    periodResolved: resolved.length,
    resolvedPercent: period.length ? Math.round((resolved.length * 100) / period.length) : 0,
    unanswered: unanswered.length,
    unansweredOver48h: unanswered.filter((ticket) => now - ticket.createdAt >= 48 * HOUR).length,
    openCritical: scoped.filter((ticket) => isOpen(ticket) && ticket.urgency === "CRITICAL").length,
    avgFirstReplyHours: replyHours(period),
    menuAverage: voteCount ? votes.reduce((sum, menu) => sum + menu.ratingSum, 0) / voteCount : null,
    vocAverage: average(rated.map((ticket) => ticket.rating)),
  };
}

export const areaSummary = (tickets, channels) =>
  channels.map(({ id, name }) => {
    const own = tickets.filter((ticket) => ticket.channelId === id);
    return {
      id, name, total: own.length, open: own.filter(isOpen).length, unanswered: own.filter(isUnanswered).length,
      avgFirstReplyHours: replyHours(own),
    };
  }).sort((a, b) => b.open - a.open);
