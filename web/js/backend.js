// Único archivo que conoce Firebase. El resto de la página usa las funciones que devuelve createBackend().
// La versión de demostración (demo/backend.js) ofrece las mismas funciones con datos de ejemplo.
import { createPeople } from "./backend-gente.js";
import { addDays, AREA_IDS, AREAS, dayOf, isClosedTag, keepDishes, LIMITS, mondayOf, monthOf, movePeriod, newId, openCatalog, openDishes, OWNER, packCatalog, packDishes, passwordOf, Problem, ratingTags, slotOf, stopsOf, tilesOf } from "./logic.js";
import { createRest, requestJson, SERVER_TIME } from "./rest.js";

const FILE_BYTES = 900_000;
const KEY_ROUNDS = 100_000;
const LATE_MARGIN = 5 * 60e3;
const RECHECK = 10 * 60e3; // cada cuánto se vuelve a preguntar lo que otra persona u otro teléfono pudo cambiar

const hex = (buffer) => Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
const utf8 = (text) => new TextEncoder().encode(text);

/** Clave de 256 bits que sale del número y la contraseña. Se calcula en el equipo: al servidor solo llega el resultado. */
export async function loginOf(number, password, { subtle } = globalThis.crypto) {
  const secret = await subtle.importKey("raw", utf8(passwordOf(number, password)), "PBKDF2", false, ["deriveBits"]);
  return hex(await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: utf8(`semex|${number}`), iterations: KEY_ROUNDS }, secret, 256));
}

/**
 * [config]: apiKey, projectId, authDomain, databaseId y, solo en pruebas, emulators { firestore, auth }.
 * [storage]: memoria del equipo { get, set, remove }. [files]: caché de archivos { get, set }.
 */
export function createBackend({ config, storage, files, fetch, now = () => Date.now(), crypto = globalThis.crypto }) {
  const { apiKey, projectId, authDomain, databaseId, emulators } = config;
  const identity = emulators ? `${emulators.auth}/identitytoolkit.googleapis.com` : "https://identitytoolkit.googleapis.com";
  const secureToken = emulators ? `${emulators.auth}/securetoken.googleapis.com` : "https://securetoken.googleapis.com";
  const shared = { host: emulators?.firestore ?? "https://firestore.googleapis.com", root: `projects/${projectId}/databases/${databaseId}/documents`, apiKey, fetch };
  const open = createRest(shared); // sin sesión: portal y empleados
  const panel = createRest({ ...shared, getToken }); // con la sesión del panel

  const random = (size) => crypto.getRandomValues(new Uint8Array(size));
  const sha256 = async (text) => hex(await crypto.subtle.digest("SHA-256", utf8(text)));

  // ------------------------------------------------------------ Hora del servidor
  // El reloj de un teléfono puede estar mal; cada lectura trae la hora de Google y con ella se decide qué día es.
  let clockGap = 0;
  const serverNow = () => now() + clockGap;

  // ------------------------------------------------------------ Portal
  async function openPortal() {
    const portal = await open.get("public/portal");
    clockGap = portal.readAt - now();
    return portal.data ?? {};
  }
  /** Archivo publicado. Se descarga una sola vez por teléfono. */
  async function readFile(id) {
    const saved = await files.get(id);
    if (saved) return saved;
    const { data } = await open.get(`files/${id}`);
    if (!data) throw new Problem("missing", "Este archivo ya no está disponible.");
    const blob = new Blob([data.data], { type: data.type });
    await files.set(id, blob);
    return blob;
  }

  // ------------------------------------------------------------ Empleados
  const me = () => storage.get("me");
  const today = () => dayOf(serverNow());

  const profileOf = ({ name = "", phone = "", dept = "" }) => ({ name, phone, dept });
  /** Queda guardado en el teléfono: no se vuelve a pedir mientras la cuenta siga igual. */
  async function signIn(number, password) {
    const login = await loginOf(number, password, crypto);
    const account = (await open.get(`login/${login}`)).data;
    if (!account) throw new Problem("login");
    storage.set("me", { number, key: account.key, login, checkedAt: now(), usesNumber: passwordOf(number, password) === number, ...profileOf(account) });
  }
  /** ¿Se preguntó hace poco? [at]: hora de este equipo. */
  const isRecent = (at) => Math.abs(now() - at) < RECHECK;
  /** ¿La cuenta sigue vigente? De paso trae el departamento si el propietario lo cambió; un envío lo comprueba siempre el servidor. */
  async function checkMe(isForced = false) {
    const session = me();
    if (!session) return false;
    if (!isForced && isRecent(session.checkedAt)) return true;
    const account = (await open.get(`login/${session.login}`)).data;
    if (me()?.login !== session.login) return me() !== null; // mientras tanto salió o entró otra persona
    if (account) storage.set("me", { ...session, ...profileOf(account), checkedAt: now() }); else signOut();
    return account !== null;
  }
  const signOut = () => ["me", "votes", "rides", "ridesAt", "extra", "asked"].forEach(storage.remove);

  const sentOf = (rows) => rows.map((row) => ({ slot: row.id, ...row.data }));
  /** Lo que la persona ha enviado, de lo más nuevo a lo más antiguo. */
  async function mySent(limit = 60) {
    const session = me();
    return session ? sentOf(await open.list(`personal/${session.key}/sent`, { orderBy: "createdAt", descending: true, limit })) : [];
  }
  /** Lo enviado desde [day]: los identificadores empiezan con la fecha, así que basta leer de ahí en adelante. */
  async function mySentFrom(day) {
    const session = me();
    if (!session) return [];
    const path = `personal/${session.key}/sent`;
    return sentOf(await open.list(path, { after: open.nameOf(`${path}/${day}`) }));
  }

  /** Guarda un envío y gasta el recibo de hoy. Si ya había uno: Problem("used"). [tile]: la zona, el servicio o el número de visita, si el límite va por eso. */
  async function send(kind, area, { stars = 0, text = "", tile = "", build, more = () => [] }, isRetry = false) {
    const session = me();
    if (!session) throw new Problem("stale");
    const day = dayOf(serverNow());
    const slot = slotOf(day, kind, area, tile);
    const item = newId(serverNow(), random(16));
    const receipt = await sha256(`${session.key}|${slot}`);
    const path = kind === "visit" ? `visits/${item}` : `areas/${area}/${{ rate: "ratings", voc: "voc", ask: "voc", cheer: "cheers" }[kind]}/${item}`;
    const sentPath = `personal/${session.key}/sent/${slot}`;
    try {
      await open.commit([
        open.create(`receipts/${receipt}`, { key: session.key, login: session.login, number: session.number, slot, item, createdAt: SERVER_TIME }),
        open.create(path, { ...build(day), receipt, createdAt: SERVER_TIME }),
        open.create(sentPath, { area, kind: kind === "ask" ? "voc" : kind, item, stars, text: text.slice(0, 120), createdAt: SERVER_TIME }),
        ...more(item),
      ]);
      return item;
    } catch (error) {
      // La respuesta pudo perderse después de guardar, o ya había un envío de hoy desde otro teléfono
      const sent = (await open.get(sentPath).catch(() => null))?.data;
      if (sent) {
        if (sent.item === item) return item;
        throw new Problem("used");
      }
      if (error.code !== "denied") throw error;
      if (isRetry) throw new Problem("stale");
      await openPortal(); // pudo cambiar el día a medianoche
      await checkMe(true); // o el propietario cambió su departamento
      return send(kind, area, { stars, text, tile, build, more }, true);
    }
  }
  const dated = (day) => ({ day, week: mondayOf(day), month: monthOf(day) });

  const sendRating = (area, { stars, option, menu = "", aspect, comment }) => {
    const clean = { stars, option, menu, aspect, comment: comment.trim() };
    return send("rate", area, { stars, text: clean.comment, build: (day) => ({ day, ...clean, tags: ratingTags({ day, ...clean }) }) });
  };
  /** Un VOC o, en las áreas con zonas o servicios, una solicitud: una al día por cada uno. */
  const sendVoc = (area, { topic, zone = "", place, text, contact, photo, urgent = false }) => send(tilesOf(AREAS[area]).length ? "ask" : "voc", area, {
    text: text.trim(), tile: zone || topic,
    build: (day) => ({ ...dated(day), topic, ...(zone && { zone }), place: place.trim(), text: text.trim(), contact: contact.trim(), photo: Boolean(photo), urgent, status: "new", reply: "" }),
    more: (item) => (photo ? [open.create(`areas/${area}/voc/${item}/photo/1`, { data: photo })] : []),
  });
  const sendCheer = (area, text) => send("cheer", area, { text: text.trim(), build: (day) => ({ ...dated(day), text: text.trim() }) });

  async function readVoc(area, id) {
    const { data } = await open.get(`areas/${area}/voc/${id}`);
    return data && { id, area, ...data };
  }
  /** Varios VOC en una sola petición, para vigilar su respuesta: Map de identificador a datos. [items]: { id, area }. */
  async function readVocs(items) {
    const found = await open.getMany(items.map(({ id, area }) => `areas/${area}/voc/${id}`));
    return new Map(items.map(({ id, area }) => [id, found.get(`areas/${area}/voc/${id}`) ?? null]));
  }
  /** [n]: 1, la que envió la persona; 2, la del trabajo terminado. */
  async function readVocPhoto(area, id, n = 1) {
    const { data } = await open.get(`areas/${area}/voc/${id}/photo/${n}`);
    if (!data) throw new Problem("missing", "La foto ya no está disponible.");
    return new Blob([data.data], { type: "image/jpeg" });
  }

  // ------------------------------------------------------------ Votos: uno por persona y pregunta, y se puede cambiar
  /**
   * Escribe con el talón que demuestra quién es la persona. [items]: { about: de qué se trata, write: (talón) => lo que se guarda }.
   * [person] y [rest]: cuando el propietario lo hace en nombre de alguien. Devuelve la respuesta del servidor.
   */
  async function sign(items, { rest = open, person = me() } = {}, isRetry = false) {
    if (!person) throw new Problem("stale");
    const { key, login, number } = person;
    const writes = [];
    for (const { about, write } of items) {
      const id = await sha256(`${key}|${about}`);
      writes.push(rest.set(`stubs/${id}`, { key, login, number, about, at: SERVER_TIME }), ...[await write(id)].flat());
    }
    try {
      return await rest.commit(writes);
    } catch (error) {
      if (error.code !== "denied") throw error;
      if (isRetry) throw new Problem(rest === open && !(await checkMe(true).catch(() => true)) ? "stale" : "refused");
      await openPortal(); // pudo cambiar el día a medianoche
      if (rest === open) await checkMe(true); // o el propietario cambió su departamento
      return sign(items, rest === open ? {} : { rest, person }, true);
    }
  }
  const myVote = (area, ballot) => storage.get("votes")?.[`${area}/${ballot}`] ?? "";
  async function vote(area, ballot, choice) {
    await sign([{ about: `${area}/${ballot}`, write: (id) => open.set(`areas/${area}/votes/${id}`, { tag: `${ballot}|${choice}`, day: today() }) }]);
    const { [`${area}/${ballot}`]: _, ...others } = storage.get("votes") ?? {};
    storage.set("votes", Object.fromEntries([...Object.entries(others).slice(-200), [`${area}/${ballot}`, choice]]));
  }
  /** { opción: votos }. Con [isClosed] la cuenta ya no cambia y se guarda en el equipo; nadie puede borrar un voto. */
  async function countVotes(area, ballot, choices, { isClosed = false } = {}) {
    const saved = isClosed ? storage.get(`votes-${area}`)?.[ballot] : null;
    if (saved) return saved;
    const counts = await Promise.all(choices.map((choice) => open.count(`areas/${area}/votes`, ["tag", "EQUAL", `${ballot}|${choice}`])));
    const result = Object.fromEntries(choices.map((choice, i) => [choice, counts[i]]));
    if (isClosed) storage.set(`votes-${area}`, { ...storage.get(`votes-${area}`), [ballot]: result });
    return result;
  }
  /** Votos de cada platillo ya servido: [{ name, up, down }]. */
  async function countDishes(dishes) {
    const rows = [];
    await inParallel(dishes, 15, async ({ id, name, day }) => rows.push({ name, ...await countVotes("comedor", `dish-${id}`, ["up", "down"], { isClosed: day < today() }) }));
    return rows;
  }
  /** La persona dice si su VOC quedó resuelto. Si no, se vuelve a abrir. */
  const judgeVoc = (area, id, isSolved, again = "") => sign([{ about: `voc/${id}`, write: (proof) =>
    open.merge(`areas/${area}/voc/${id}`, { verdict: isSolved ? "yes" : "no", again: isSolved ? "" : again.trim(), status: isSolved ? "done" : "progress", proof, verdictAt: SERVER_TIME }) }]);

  // ------------------------------------------------------------ Sesión del panel
  const admin = () => storage.get("admin");
  const authCall = (url, body) => requestJson(fetch, url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const authError = ({ status, body }) => {
    const reason = body?.error?.message ?? "";
    if (reason.startsWith("TOO_MANY_ATTEMPTS")) return new Problem("throttled");
    if (/^(INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND)/.test(reason)) return new Problem("password");
    if (reason.startsWith("USER_DISABLED")) return new Problem("closed");
    return new Problem(status >= 500 ? "offline" : "server");
  };
  async function passwordSignIn(account, password) {
    const reply = await authCall(`${identity}/v1/accounts:signInWithPassword?key=${apiKey}`, { email: account, password, returnSecureToken: true });
    if (!reply.ok) throw authError(reply);
    return reply.body;
  }
  const saveAdmin = (id, { localId, idToken, refreshToken, expiresIn }) =>
    storage.set("admin", { id, uid: localId, idToken, refreshToken, expiresAt: now() + Number(expiresIn) * 1000 });

  let renewing = null;
  async function getToken() {
    const session = admin();
    if (!session) throw new Problem("expired");
    if (session.expiresAt - now() > LATE_MARGIN) return session.idToken;
    renewing ??= renew(session).finally(() => { renewing = null; });
    return renewing;
  }
  async function renew(session) {
    const reply = await requestJson(fetch, `${secureToken}/v1/token?key=${apiKey}`, {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: session.refreshToken }).toString(),
    });
    if (!reply.ok) {
      if (reply.status >= 500 || reply.status === 429) throw new Problem("offline");
      storage.remove("admin");
      throw new Problem("expired");
    }
    const { id_token, refresh_token, expires_in } = reply.body;
    storage.set("admin", { ...session, idToken: id_token, refreshToken: refresh_token, expiresAt: now() + Number(expires_in) * 1000 });
    return id_token;
  }

  async function signInAdmin(id, password) {
    const access = (await open.get(`access/${id}`)).data;
    if (!access) throw new Problem("closed");
    const account = await passwordSignIn(access.account, password);
    if (account.localId !== access.uid) throw new Problem("password");
    saveAdmin(id, account);
  }
  const signOutAdmin = () => storage.remove("admin");
  /** ¿Sigue valiendo la contraseña con la que entró este equipo? */
  async function isAdminValid() {
    const session = admin();
    if (!session) return false;
    const valid = (await open.get(`access/${session.id}`)).data?.uid === session.uid;
    if (!valid) signOutAdmin();
    return valid;
  }

  // ------------------------------------------------------------ Tablero
  /** Cuántas calificaciones llevan cada etiqueta. Los periodos terminados se cuentan una sola vez por equipo. */
  async function countTags(area, tags) {
    const day = today();
    const saved = storage.get(`counts-${area}`) ?? {};
    const result = tags.map((tag) => saved[tag]);
    const missing = tags.map((tag, i) => [tag, i]).filter(([, i]) => result[i] === undefined);
    await inParallel(missing, 30, async ([tag, i]) => {
      result[i] = await panel.count(`areas/${area}/ratings`, ["tags", "ARRAY_CONTAINS", tag]);
      if (isClosedTag(tag, day)) saved[tag] = result[i];
    });
    storage.set(`counts-${area}`, saved);
    return result;
  }
  const forgetCounts = () => AREA_IDS.forEach((area) => storage.remove(`counts-${area}`));

  const rowsOf = (area, rows) => rows.map((row) => ({ id: row.id, name: row.name, area, ...row.data }));
  const listRatings = async (area, tags, { limit = 30, after } = {}) =>
    rowsOf(area, await panel.list(`areas/${area}/ratings`, { where: ["tags", "ARRAY_CONTAINS_ANY", tags], limit, after }));
  const listVoc = async (area, field, value) => rowsOf(area, await panel.list(`areas/${area}/voc`, { where: [field, "EQUAL", value], limit: 1000 }));
  const listCheers = async (area, field, value) => rowsOf(area, await panel.list(`areas/${area}/cheers`, { where: [field, "EQUAL", value], limit: 1000 }));

  // ------------------------------------------------------------ Listas completas, para los archivos de Excel
  const RECORDS = 10_000; // los que caben en un archivo: el plan gratis da 50,000 lecturas al día para toda la planta
  /** Lo que tiene fecha entre [from] y [to], un mes por petición. [field]: dónde está la fecha. */
  function between(path, from, to, field = "day") {
    const queries = [];
    for (let month = monthOf(from); month <= monthOf(to); month = movePeriod({ kind: "month", start: month }, 1).start) queries.push({ path, where: [[field, "GREATER_THAN_OR_EQUAL", from > month ? from : month], [field, "LESS_THAN_OR_EQUAL", to < `${month}-31` ? to : `${month}-31`]] });
    return queries;
  }
  /** Lee varias listas completas: los documentos de cada grupo de [groups]. Primero los cuenta: si no caben lo dice, para que nunca falte algo en silencio. */
  async function listWhole(groups, most = RECORDS) {
    const counts = new Map();
    await inParallel(groups.flat(), 15, async (query) => counts.set(query, await panel.count(query.path, query.where)));
    const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
    if (total > most) throw new Problem("full", `En ese periodo hay ${total} registros y en un archivo caben ${most}. Elige uno más corto.`);
    const rows = new Map();
    await inParallel(groups.flat().filter((query) => counts.get(query)), 15, async (query) => rows.set(query, await panel.list(query.path, { where: query.where, limit: most })));
    return groups.map((queries) => queries.flatMap((query) => rows.get(query) ?? []));
  }
  /** Lo que mandaron los empleados entre dos fechas: { comments, vocs, cheers }. [tags]: las etiquetas que cubren esas fechas; los comentarios se buscan con ellas para no leer las calificaciones que no traen. */
  async function listSent(area, { from, to, tags }) {
    const [comments, vocs, cheers] = await listWhole([
      tags.map((tag) => ({ path: `areas/${area}/ratings`, where: ["tags", "ARRAY_CONTAINS_ANY", [`${tag}|comment|good`, `${tag}|comment|bad`]] })), between(`areas/${area}/voc`, from, to), between(`areas/${area}/cheers`, from, to),
    ]);
    return { comments: rowsOf(area, comments), vocs: rowsOf(area, vocs), cheers: rowsOf(area, cheers) };
  }

  /** Cuántos VOC no ha contestado nadie: una sola lectura, para avisar en el panel cuando llega otro. */
  const countNewVoc = (area) => panel.count(`areas/${area}/voc`, ["status", "EQUAL", "new"]);
  /** Lo que el panel de un área revisa solo: VOC sin contestar, VOC que la persona reabrió y el último aviso del propietario. Tres lecturas. */
  async function lookAt(area) {
    const [fresh, reopened, notices] = await Promise.all([
      countNewVoc(area),
      panel.count(`areas/${area}/voc`, [["status", "EQUAL", "progress"], ["verdict", "EQUAL", "no"]]),
      panel.list(`areas/${area}/notices`, { orderBy: "createdAt", descending: true, limit: 1 }),
    ]);
    return { fresh, reopened, notice: notices[0]?.id ?? "" };
  }
  /** El encargado abrió el VOC: quien lo mandó ve que ya lo leyeron. */
  const markSeen = (voc) => panel.commit([panel.merge(`areas/${voc.area}/voc/${voc.id}`, { seenAt: SERVER_TIME })]);
  const replyVoc = (voc, { status, reply, due = "", photo = null }) => panel.commit([
    panel.merge(`areas/${voc.area}/voc/${voc.id}`, { status, reply: reply.trim(), due, ...(photo && { fixed: true }), updatedAt: SERVER_TIME, ...(!voc.repliedAt && { repliedAt: SERVER_TIME }) }),
    ...(photo ? [panel.set(`areas/${voc.area}/voc/${voc.id}/photo/2`, { data: photo })] : []),
  ]);
  async function removeSent(area, collection, item) {
    await panel.commit([panel.remove(`areas/${area}/${collection}/${item.id}`), ...[item.photo === true && 1, item.fixed === true && 2].filter(Boolean).map((n) => panel.remove(`areas/${area}/voc/${item.id}/photo/${n}`))]);
    forgetCounts();
  }

  // ------------------------------------------------------------ Publicaciones
  /** Cambia una parte del portal. Si otro equipo guardó al mismo tiempo, lee de nuevo y repite. [more]: lo que se guarda en la misma operación. */
  async function changePortal(key, change, more = []) {
    for (let attempt = 0; ; attempt++) {
      const portal = await panel.get("public/portal");
      const old = portal.data?.[key] ?? {};
      const data = { [key]: { ...old, ...change(old) }, ...(key !== "settings" && { last: key }) };
      if (key === "transporte") data.transporte.stops = stopsOf(data.transporte.posts ?? []); // el servidor sabe si la parada de cada quien sigue publicada
      try {
        await panel.commit([portal.data ? panel.merge("public/portal", data, portal.updateTime) : panel.create("public/portal", data), ...more]);
        return;
      } catch (error) {
        if (attempt === 15 || !["conflict", "busy", "exists"].includes(error.code)) throw error;
        await new Promise((resolve) => setTimeout(resolve, Math.random() * 250 * (attempt + 1)));
      }
    }
  }
  const filesOf = (post) => [...(post.pages ?? []).map((page) => page.id), ...(post.pdf?.ids ?? [])];
  const removeFiles = async (ids) => { if (ids.length) await panel.commit(ids.map((id) => panel.remove(`files/${id}`))); };

  /** Sube los archivos y guarda la publicación con [save]. Si no se pudo guardar, borra lo que subió. [pages]: JPG { bytes, w, h }. [pdf]: { name, bytes }. */
  async function withFiles(area, { pages = [], pdf = null }, id, save) {
    const at = Math.round(serverNow());
    const uploaded = [];
    const upload = async (type, bytes) => {
      const file = newId(serverNow(), random(16));
      await panel.commit([panel.create(`files/${file}`, { area, type, data: bytes, createdAt: SERVER_TIME })]);
      uploaded.push(file);
      return file;
    };
    try {
      const stored = { pages: [], pdf: null };
      for (const { bytes, w, h } of pages) stored.pages.push({ id: await upload("image/jpeg", bytes), w, h });
      if (pdf) {
        const ids = [];
        for (let i = 0; i < pdf.bytes.length; i += FILE_BYTES) ids.push(await upload("application/pdf", pdf.bytes.subarray(i, i + FILE_BYTES)));
        stored.pdf = { name: pdf.name, ids };
      }
      await save(stored, at);
    } catch (error) {
      if (error.code === "offline") {
        // La respuesta pudo perderse después de guardar. Sin poder comprobarlo no se borra nada: esos archivos quizá ya están en uso
        const portal = await panel.get("public/portal").catch(() => { throw error; });
        if (portal.data?.[area]?.posts?.some((post) => post.id === id && post.at === at)) return;
      }
      await removeFiles(uploaded).catch(() => {});
      throw error;
    }
  }

  function publish(area, post, files = {}) {
    const id = newId(serverNow(), random(16));
    return withFiles(area, files, id, async (stored, at) => {
      // De paso se retira lo que venció hace más de un mes
      const oldest = addDays(dayOf(serverNow()), -31);
      let stale = [];
      await changePortal(area, ({ posts = [], wall = [] }) => {
        stale = posts.filter((old) => old.to < oldest);
        return { posts: [{ ...post, ...stored, id, at }, ...posts.filter((old) => old.to >= oldest)].slice(0, 40), wall };
      });
      await removeFiles(stale.flatMap(filesOf)).catch(() => {});
    });
  }
  /** Corrige [post] con [changes]. Sin [files] conserva los archivos que tiene; con {} los quita. No pisa lo que otra persona guardó mientras tanto. */
  async function changePost(area, post, changes, files) {
    await withFiles(area, files ?? {}, post.id, (stored, at) => changePortal(area, ({ posts = [], wall = [] }) => {
      const current = posts.find((other) => other.id === post.id);
      if (!current) throw new Problem("missing", "Esta publicación ya fue retirada.");
      if (current.at !== post.at) throw new Problem("changed", "Esta publicación cambió mientras la editabas. Cancela y vuelve a abrirla para ver la versión nueva.");
      return { posts: posts.map((other) => (other === current ? { ...current, ...changes, ...(files && stored), at } : other)), wall };
    }));
    if (files) await removeFiles(filesOf(post)).catch(() => {});
  }
  async function removePost(area, post) {
    await changePortal(area, ({ posts = [] }) => ({ posts: posts.filter((other) => other.id !== post.id) }));
    await removeFiles(filesOf(post)).catch(() => {});
  }
  /** Muestra u oculta un mensaje de ánimo en la página del área. */
  const showCheer = (area, cheer, isShown) => changePortal(area, ({ posts = [], wall = [] }) => {
    const others = wall.filter((other) => other.id !== cheer.id);
    return { posts, wall: isShown ? [{ id: cheer.id, text: cheer.text, day: cheer.day }, ...others].slice(0, 12) : others };
  });

  // ------------------------------------------------------------ Estado en vivo, platillos y materiales
  /** Guarda un renglón del tablero en vivo con la hora de ahora. Sin id, lo agrega. */
  const saveRow = (area, row) => changePortal(area, ({ board = [] }) => {
    const next = { note: "", ...row, id: row.id ?? newId(serverNow(), random(16)), at: Math.round(serverNow()) };
    return { board: board.some(({ id }) => id === next.id) ? board.map((old) => (old.id === next.id ? next : old)) : [...board, next].slice(-LIMITS.board) };
  });
  const removeRow = (area, id) => changePortal(area, ({ board = [] }) => ({ board: board.filter((row) => row.id !== id) }));
  /** Platillos que ya se sirvieron: salen del portal, pero hacen falta para saber cuáles gustaron. */
  const readDishes = async () => openDishes((await panel.get("catalog/platillos")).data?.text);
  /** Agrega o corrige un platillo. De paso archiva los de días pasados. */
  async function saveDish(dish) {
    const served = ((await panel.get("public/portal")).data?.comedor?.dishes ?? []).filter(({ day }) => day < today());
    if (served.length) await panel.commit([panel.set("catalog/platillos", { text: packDishes(keepDishes(await readDishes(), served, addDays(today(), -100))), at: SERVER_TIME })]);
    await changePortal("comedor", ({ dishes = [] }) => {
      const next = { ...dish, id: dish.id ?? newId(serverNow(), random(16)) };
      const kept = dishes.filter(({ id, day }) => id !== next.id && day >= today());
      if (kept.length >= LIMITS.dishes) throw new Problem("full", `Hay ${LIMITS.dishes} platillos. Quita alguno antes de agregar otro.`);
      return { dishes: [...kept, next].filter(({ day }) => day >= today()) };
    });
  }
  const removeDish = (id) => changePortal("comedor", ({ dishes = [] }) => ({ dishes: dishes.filter((dish) => dish.id !== id) }));
  async function readCatalog() {
    const { data } = await open.get("catalog/mro");
    return { rows: openCatalog(data?.text), at: data?.at ?? null };
  }
  const saveCatalog = (rows) => panel.commit([panel.set("catalog/mro", { text: packCatalog(rows), at: SERVER_TIME })]);

  // ------------------------------------------------------------ Avisos del propietario a los proveedores
  const listNotices = async (area) => rowsOf(area, await panel.list(`areas/${area}/notices`, { orderBy: "createdAt", descending: true, limit: 20 }));
  const sendNotice = (areas, { title, text }) => panel.commit(areas.map((area) =>
    panel.create(`areas/${area}/notices/${newId(serverNow(), random(16))}`, { title: title.trim(), text: text.trim(), createdAt: SERVER_TIME })));
  const markRead = (notice) => panel.commit([panel.merge(`areas/${notice.area}/notices/${notice.id}`, { readAt: SERVER_TIME })]);
  const removeNotice = (notice) => panel.commit([panel.remove(`areas/${notice.area}/notices/${notice.id}`)]);

  // ------------------------------------------------------------ Propietario
  /** { comedor: { changedAt }, ... } de las áreas que ya tienen contraseña. */
  const listAccess = async () => Object.fromEntries((await panel.list("access")).filter((row) => row.id !== OWNER).map((row) => [row.id, row.data]));

  /** Crea una cuenta nueva con la contraseña y la pone en lugar de la anterior: quien usaba la anterior queda fuera. */
  async function setPassword(area, password) {
    const account = `${area}.${newId(serverNow(), random(16))}@${authDomain}`;
    const reply = await authCall(`${identity}/v1/accounts:signUp?key=${apiKey}`, { email: account, password, returnSecureToken: true });
    if (!reply.ok) throw reply.body?.error?.message?.startsWith("WEAK_PASSWORD") ? new Problem("weak", "Firebase considera débil esa contraseña. Prueba con otra.") : authError(reply);
    await panel.commit([panel.set(`access/${area}`, { account, uid: reply.body.localId, changedAt: SERVER_TIME }), panel.set(`vault/${area}`, { password })]);
  }
  const removePassword = (area) => panel.commit([panel.remove(`access/${area}`), panel.remove(`vault/${area}`)]);
  /** { comedor: "contraseña vigente", ... }. Solo lo puede leer el propietario. */
  const listPasswords = async () => Object.fromEntries((await panel.list("vault")).map(({ id, data }) => [id, data.password]));

  async function changeOwnerPassword(current, next) {
    const { account } = (await open.get(`access/${OWNER}`)).data;
    const { idToken } = await passwordSignIn(account, current);
    const reply = await authCall(`${identity}/v1/accounts:update?key=${apiKey}`, { idToken, password: next, returnSecureToken: true });
    if (!reply.ok) throw authError(reply);
    saveAdmin(OWNER, reply.body);
  }

  /** Número de quien escribió un VOC. Solo lo puede leer el propietario. */
  const readVocAuthor = async (voc) => (await panel.get(`receipts/${voc.receipt}`)).data?.number ?? null;
  const saveAreas = (areas, medical) => changePortal("settings", () => ({ areas, medical }));
  const saveDesign = (design) => changePortal("settings", () => ({ design }));
  const people = createPeople({ open, panel, storage, crypto, sha256, random, loginOf, me, checkMe, send, sign, changePortal, serverNow, now, isRecent, between, listWhole });

  return {
    serverNow, openPortal, readFile,
    me, signIn, checkMe, signOut, mySent, mySentFrom, sendRating, sendVoc, sendCheer, readVoc, readVocs, readVocPhoto, myVote, vote, countVotes, countDishes, judgeVoc,
    admin, signInAdmin, signOutAdmin, isAdminValid,
    countTags, forgetCounts, listRatings, listVoc, listCheers, listSent, countNewVoc, lookAt, markSeen, replyVoc, removeSent,
    publish, changePost, removePost, showCheer, saveRow, removeRow, saveDish, removeDish, readDishes, readCatalog, saveCatalog, listNotices, sendNotice, markRead, removeNotice,
    listAccess, listPasswords, setPassword, removePassword, changeOwnerPassword, saveAreas, saveDesign,
    readVocAuthor, ...people,
  };
}

async function inParallel(items, size, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(size, queue.length) }, async () => {
    while (queue.length) await work(queue.shift());
  }));
}
