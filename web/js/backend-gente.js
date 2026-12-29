// Segunda parte de backend.js: registro, datos de las personas, tiempo extra, camión y visitas.
// [core]: lo que presta backend.js: open y panel (sin sesión y con la del panel), send, sign, changePortal y lo demás
import { VISITS_A_DAY } from "./gente.js";
import { addDays, dayOf, newId, passwordOf, Problem } from "./logic.js";
import { SERVER_TIME } from "./rest.js";

const ACCOUNT_BATCH = 50;
const PAGE = 1000;

export function createPeople(core) {
  const { open, panel, storage, crypto, sha256, random, loginOf, me, send, sign, changePortal, serverNow, now, isRecent } = core;
  const today = () => dayOf(serverNow());
  const hex = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const profileOf = ({ name = "", phone = "", dept = "" }) => ({ name, phone, dept });

  // ------------------------------------------------------------ Registro y datos de la persona
  /** Crea la cuenta y deja la sesión abierta en este teléfono. */
  async function signUp({ number, name, phone, dept, password: written }) {
    const password = passwordOf(number, written);
    const login = await loginOf(number, password, crypto);
    const key = hex(random(32));
    const profile = { name, phone, dept };
    try {
      await open.commit([
        open.create(`accounts/${number}`, { password, login, key, self: true, ...profile, changedAt: SERVER_TIME }), open.create(`login/${login}`, { number, key, ...profile }),
        open.remove(`roster/${number}`),
      ]);
    } catch (error) {
      const saved = error.code === "offline" && (await open.get(`login/${login}`).catch(() => null))?.data; // la respuesta pudo perderse después de guardar
      if (saved?.key !== key) throw ["denied", "exists", "conflict"].includes(error.code) ? new Problem("taken") : error;
    }
    storage.set("me", { number, key, login, checkedAt: now(), usesNumber: password === number, ...profile });
  }
  /** Completa los datos de una cuenta que creó el propietario, o cambia el celular. */
  async function saveProfile(change) {
    const { login, number, ...old } = me();
    const next = { ...profileOf(old), ...change };
    try {
      await open.commit([open.merge(`login/${login}`, next), open.merge(`accounts/${number}`, next)]);
    } catch (error) {
      if (error.code !== "denied" && error.code !== "missing") throw error;
      await core.checkMe(true); // el propietario los cambió mientras tanto, o la cuenta ya no existe
      throw new Problem(me() ? "conflict" : "stale");
    }
    storage.set("me", { ...me(), ...next });
    for (const [when, ride] of Object.entries(await readRides())) await saveRide(when, ride); // transporte ve el celular nuevo
  }
  /** La persona cambia su contraseña: conserva su historial y en sus otros teléfonos se vuelve a pedir la entrada. */
  async function changePassword(current, written) {
    const { login: old, number, key, ...profile } = me();
    const password = passwordOf(number, written);
    if (await loginOf(number, current, crypto) !== old) throw new Problem("password");
    const login = await loginOf(number, password, crypto);
    try {
      await open.commit([
        open.merge(`accounts/${number}`, { password, login, own: true, changedAt: SERVER_TIME }),
        open.create(`login/${login}`, { number, key, ...profileOf(profile) }), open.remove(`login/${old}`),
      ]);
    } catch (error) {
      const saved = (await open.get(`login/${login}`).catch(() => null))?.data; // la respuesta pudo perderse después de guardar
      if (saved?.key !== key) {
        if (!["denied", "missing", "exists", "conflict"].includes(error.code)) throw error;
        await core.checkMe(true); // el propietario cambió algo mientras tanto, o la cuenta ya no existe
        throw new Problem(me() ? "conflict" : "stale");
      }
    }
    storage.set("me", { ...me(), login, checkedAt: now(), usesNumber: password === number });
  }

  // ------------------------------------------------------------ Tiempo extra
  const extraVote = (event) => `general/extra-${event}`;
  const remember = (event, state) => storage.set("votes", { ...storage.get("votes"), [extraVote(event)]: state });
  /** "yes", "no" o "" si la persona no ha contestado. */
  const myExtra = (event) => storage.get("votes")?.[extraVote(event)] ?? "";
  let changes = 0; // sube cada vez que la persona cambia algo: lo que se preguntó antes de eso ya no vale
  /** Lee [paths] si pasó un rato desde la última vez o si ahora se pregunta por otras cosas. null: no hizo falta, o la respuesta ya no vale. */
  async function readMine(name, whats, pathOf) {
    const { key } = me();
    const asked = storage.get(name);
    const about = `${key}${whats}`;
    if (asked?.about === about && isRecent(asked.at)) return null;
    const before = changes;
    const paths = await Promise.all(whats.map(async (what) => pathOf(what, await sha256(`${key}|${what}`))));
    const found = await open.getMany(paths);
    if (before !== changes || me()?.key !== key) return null;
    storage.set(name, { about, at: now() });
    return paths.map((path) => found.get(path) ?? null);
  }
  /** A qué días está inscrita la persona: pudo hacerlo en otro teléfono, o el propietario pudo corregir la lista. */
  async function loadExtra(events) {
    if (!me() || !events.length) return;
    const rows = await readMine("extra", events.map(({ id }) => `extra/${id}`), (what, id) => `${what}/people/${id}`);
    rows?.forEach((row, i) => remember(events[i].id, row?.state ?? ""));
  }
  /** Lo que se escribe para inscribir a [person]: su renglón en la lista de RH y el voto que cuenta en el total. */
  const extraWrites = (rest, { key, number, name, dept }, event, state) => async (vote) => [
    rest.set(`extra/${event}/people/${await sha256(`${key}|extra/${event}`)}`, { number, name, dept, state, vote, at: SERVER_TIME }), rest.set(`areas/general/votes/${vote}`, { tag: `extra-${event}|${state}`, day: today() }),
  ];
  /** [state]: "yes" o "no". [ride]: { route, stop } si ese día necesita camión. */
  async function joinExtra({ id, day }, state, ride = null) {
    const rides = ride || (await readRides([day]))[day] ? [{ about: `bus/${day}`, write: (bus) => (ride ? rideWrite(bus, day, { ...ride, days: [], skip: [] }) : open.remove(`bus/${bus}`)) }] : [];
    await sign([{ about: extraVote(id), write: (vote) => extraWrites(open, me(), id, state)(vote) }, ...rides]); // me() se lee al escribir: al reintentar ya trae el departamento nuevo
    changes++;
    remember(id, state);
    if (rides.length) rememberRide(day, ride);
  }

  // ------------------------------------------------------------ Camión
  /** Quien ya no sube conserva su parada, sin días: sale de la cuenta, pero no puede elegir otra por su lado. */
  const listOf = (when, { route, days }) => `${when === "week" && !days.length ? "off" : when}|${route}`;
  const rideWrite = (id, when, { route, stop, days, skip, free = false }) => { const { number, name, phone, dept } = me(); return open.set(`bus/${id}`, { list: listOf(when, { route, days }), when, route, stop, days, skip, free, number, name, phone, dept, at: SERVER_TIME }); };
  const rememberRide = (when, ride) => { changes++; const { [when]: _, ...others } = storage.get("rides") ?? {}; storage.set("rides", ride ? { ...others, [when]: ride } : others); };
  /** Lo que este teléfono ya sabe de sus inscripciones, sin preguntar. */
  const knownRides = () => (me() ? storage.get("rides") ?? {} : {});
  /** Inscripciones de la persona: { week: { route, stop, days, skip, free }, "2027-01-10": {...} }. [days]: fechas sueltas en que pudo pedir camión desde otro teléfono. [isForced]: pregunta aunque lo haya hecho hace poco. */
  async function readRides(days = [], isForced = false) {
    if (isForced) storage.remove("ridesAt");
    const known = storage.get("rides");
    if (!me()) return known ?? {};
    const whens = [...new Set(["week", ...days, ...Object.keys(known ?? {}).filter((when) => when >= today())])];
    try {
      const rows = await readMine("ridesAt", whens.map((when) => `bus/${when}`), (_, id) => `bus/${id}`);
      if (rows) storage.set("rides", Object.fromEntries(rows.flatMap((row, i) => (row ? [[whens[i], { route: row.route, stop: row.stop, days: row.days, skip: row.skip, free: row.free === true }]] : []))));
    } catch (error) {
      if (!known) throw error; // sin red se muestra lo último que se supo
    }
    return storage.get("rides") ?? {};
  }
  /** [when]: "week" o una fecha. La parada de todas las semanas se elige una vez; después solo cambian los días. */
  async function saveRide(when, { route, stop, days, skip, free = false }) {
    const ride = { route, stop, days, skip: skip.filter((day) => day >= today()), free };
    await sign([{ about: `bus/${when}`, write: (id) => rideWrite(id, when, ride) }]);
    rememberRide(when, ride);
  }
  /** Deja su lugar de un día suelto. Para no subir ninguna semana, saveRide("week") sin días. */
  async function leaveRide(day) {
    await sign([{ about: `bus/${day}`, write: (id) => open.remove(`bus/${id}`) }]);
    rememberRide(day, null);
  }

  // ------------------------------------------------------------ Visitas
  /** Registra una visita para que el propietario la autorice. [visit]: { name, people, plates, day, time, reason }. [sent]: cuántas registró hoy. */
  async function sendVisit(visit, sent = 0) {
    for (let n = sent; n < VISITS_A_DAY; n++) {
      try {
        return await send("visit", "vigilancia", { tile: String(n), text: visit.name, build: () => { const { number, name: host, phone, dept } = me(); return { ...visit, number, host, phone, dept, status: "new", reply: "" }; } });
      } catch (error) {
        if (error.code !== "used") throw error; // ese lugar ya lo usó desde otro teléfono
      }
    }
    throw new Problem("full", `Hoy ya registraste ${VISITS_A_DAY} visitas. Mañana puedes registrar más.`);
  }
  /** Visitas de la persona, con lo que decidió el propietario: Map de identificador a datos. */
  async function readVisits(ids) {
    const found = await open.getMany(ids.map((id) => `visits/${id}`));
    return new Map(ids.map((id) => [id, found.has(`visits/${id}`) ? { id, ...found.get(`visits/${id}`) } : null]));
  }

  // ------------------------------------------------------------ Panel: tiempo extra
  /** Guarda uno o varios días. Los que pasaron hace más de un mes salen de la página; su lista se conserva. Devuelve los identificadores. */
  async function saveExtra(events) {
    const at = Math.round(serverNow());
    const rows = events.map(({ id = newId(serverNow(), random(16)), ...event }) => [id, { cancelled: false, ...event, at }]);
    const known = new Set((await panel.getMany(rows.map(([id]) => `extra/${id}`))).keys());
    await changePortal("extra", (old) => Object.fromEntries([...Object.entries(old).filter(([, { day }]) => day < addDays(today(), -31)).map(([id]) => [id, undefined]), ...rows]),
      rows.map(([id, event]) => (known.has(`extra/${id}`) ? panel.merge : panel.create)(`extra/${id}`, { ...event, month: event.day.slice(0, 7) })));
    return rows.map(([id]) => id);
  }
  const listExtra = async (month) => (await panel.list("extra", { where: ["month", "EQUAL", month], limit: 100 })).map(({ id, data }) => ({ id, worked: [], ...data }));
  const readExtra = async (id) => { const { data } = await panel.get(`extra/${id}`); return data && { id, worked: [], ...data }; };
  const listSigned = async (event) => (await panel.list(`extra/${event}/people`, { limit: 5000 })).map(({ id, data }) => ({ id, ...data }));
  /** Cuántos se inscribieron de cada departamento, sin bajar la lista: { departamento: personas }. En "" quedan los de un departamento que ya no existe. */
  async function countSigned(event, depts) {
    const count = (...where) => panel.count(`extra/${event}/people`, [["state", "EQUAL", "yes"], ...where]);
    const [total, ...counts] = await Promise.all([count(), ...depts.map((dept) => count(["dept", "EQUAL", dept]))]);
    return { ...Object.fromEntries(depts.map((dept, i) => [dept, counts[i]])), "": total - counts.reduce((sum, n) => sum + n, 0) };
  }
  /** Borra el día y su lista. Si ya hay inscritos conviene cancelarlo: así se enteran. */
  async function removeExtra(event) {
    const people = await listSigned(event);
    for (let i = 0; i < people.length; i += 200) await panel.commit(people.slice(i, i + 200).map(({ id }) => panel.remove(`extra/${event}/people/${id}`)));
    await changePortal("extra", () => ({ [event]: undefined }), [panel.remove(`extra/${event}`)]);
  }
  const saveWorked = (event, worked) => panel.commit([panel.merge(`extra/${event}`, { worked, workedAt: SERVER_TIME })]);
  /** El propietario inscribe o quita a alguien, también después del cierre. */
  async function joinExtraFor(number, event, state) {
    const person = { number, ...await readAccount(number) };
    if (!person.key) throw new Problem("missing", `El número ${number} no tiene cuenta.`);
    if (!person.name || !person.dept) throw new Problem("missing", `Falta el nombre o el departamento de ${number}. Complétalo en Empleados.`);
    await sign([{ about: extraVote(event), write: extraWrites(panel, person, event, state) }], { rest: panel, person });
    if (state === "no") await panel.commit([panel.remove(`bus/${await sha256(`${person.key}|bus/${(await readExtra(event)).day}`)}`)]); // transporte ya no lo espera ese día
  }

  /** Para organizar el traslado de los inscritos: Map de número a { phone, address, single, week }: el camión que pidió para ese día y el de todas las semanas. Solo el propietario. */
  async function readTrips(day, numbers) {
    const trips = new Map();
    for (let i = 0; i < numbers.length; i += ACCOUNT_BATCH) {
      const accounts = await panel.getMany(numbers.slice(i, i + ACCOUNT_BATCH).map((number) => `accounts/${number}`));
      const people = [...accounts].map(([path, account]) => ({ number: path.slice("accounts/".length), ...account }));
      if (!people.length) continue;
      const paths = await Promise.all(people.map(({ key }) => Promise.all([day, "week"].map(async (when) => `bus/${await sha256(`${key}|bus/${when}`)}`))));
      const rides = await panel.getMany(paths.flat());
      people.forEach(({ number, phone = "", address = "" }, n) => { const [single, week] = paths[n].map((path) => rides.get(path) ?? null); trips.set(number, { phone, address, single, week }); });
    }
    return new Map(numbers.filter((number) => trips.has(number)).map((number) => [number, trips.get(number)]));
  }

  // ------------------------------------------------------------ Panel: pasajeros
  const listRiders = async (route, whens) => (await Promise.all(whens.map((when) => panel.list("bus", { where: ["list", "EQUAL", `${when}|${route}`], limit: 500 })))).flat().map(({ id, data }) => ({ id, ...data }));
  const countRiders = (route, when) => panel.count("bus", ["list", "EQUAL", `${when}|${route}`]);
  /** Inscritos de todas las semanas por ruta y parada: { ruta: { total, stops: { parada: personas } } }. Una lectura por parada. */
  async function countStops(routes) {
    return Object.fromEntries(await Promise.all(routes.map(async ({ id, stops }) => {
      const names = [...new Set(stops.map(({ name }) => name))];
      const [total, ...counts] = await Promise.all([countRiders(id, "week"), ...names.map((stop) => panel.count("bus", [["list", "EQUAL", `week|${id}`], ["stop", "EQUAL", stop]]))]);
      return [id, { total, stops: Object.fromEntries(names.map((name, i) => [name, counts[i]])) }];
    })));
  }
  /** Transporte permite que la persona elija otra parada, una vez. */
  const freeRider = ({ id }) => panel.commit([panel.merge(`bus/${id}`, { free: true })]);
  const readBoarding = async (day, route) => (await panel.get(`boarding/${day}_${route}`)).data;
  const saveBoarding = ({ day, route, name, aboard, missing }) => panel.commit([panel.set(`boarding/${day}_${route}`, { day, month: day.slice(0, 7), route, name, aboard, missing, at: SERVER_TIME })]);
  const listBoarding = async (month) => (await panel.list("boarding", { where: ["month", "EQUAL", month], limit: 1000 })).map(({ data }) => data);

  // ------------------------------------------------------------ Panel: visitas
  const visitsOf = (rows) => rows.map(({ id, data }) => ({ id, ...data }));
  const listNewVisits = async () => visitsOf(await panel.list("visits", { where: ["status", "EQUAL", "new"], limit: 200 }));
  const countNewVisits = () => panel.count("visits", ["status", "EQUAL", "new"]);
  /** Visitas que llegan entre dos fechas, incluidas las dos. */
  const listVisits = async (from, to = from) => visitsOf(await panel.list("visits", { where: [["day", "GREATER_THAN_OR_EQUAL", from], ["day", "LESS_THAN_OR_EQUAL", to]], limit: 1000 }));
  /** [status]: "yes" o "no". Solo el propietario; la persona lo ve en su teléfono. */
  const decideVisit = ({ id }, status, reply = "") => panel.commit([panel.merge(`visits/${id}`, { status, reply: reply.trim(), decidedAt: SERVER_TIME })]);

  // ------------------------------------------------------------ Panel: empleados
  /** { password, login, key, name, phone, dept, changedAt } o null. */
  const readAccount = async (number) => (await panel.get(`accounts/${number}`)).data;
  const countAccounts = () => panel.count("accounts");
  async function listAll(collection) {
    const rows = [];
    for (let page = null; !page || page.length === PAGE;) { page = await panel.list(collection, { limit: PAGE, after: rows.at(-1)?.name }); rows.push(...page); }
    return rows;
  }
  /** Todas las personas: con cuenta y las de la lista que todavía no se registran (isWaiting). */
  async function listPeople() {
    const [accounts, waiting] = await Promise.all([listAll("accounts"), listAll("roster")]);
    const blank = { name: "", phone: "", dept: "", password: "", address: "" };
    return [...accounts.map(({ id, data }) => ({ ...blank, ...data, number: id })), ...waiting.map(({ id, data }) => ({ ...blank, ...data, number: id, isWaiting: true }))];
  }
  const listLeft = async () => (await listAll("left")).map(({ id }) => id);
  const allowAgain = (number) => panel.commit([panel.remove(`left/${number}`)]);

  /** Donde también está escrito el departamento, el nombre o el celular: su inscripción al camión y los días de tiempo extra que vienen. */
  async function copiesOf(key, { name, phone, dept }) {
    const { data } = await panel.get("public/portal");
    const events = Object.entries(data?.extra ?? {}).filter(([, { day }]) => day >= today());
    const people = await Promise.all(events.map(async ([id]) => `extra/${id}/people/${await sha256(`${key}|extra/${id}`)}`));
    const rides = await Promise.all(["week", ...events.map(([, { day }]) => day)].map(async (when) => `bus/${await sha256(`${key}|bus/${when}`)}`));
    const found = await panel.getMany([...people, ...new Set(rides)]);
    return [...found.keys()].map((path) => panel.merge(path, path.startsWith("bus/") ? { name, phone, dept } : { name, dept }));
  }
  /**
   * Da de alta o corrige personas. [rows]: { number, name, phone, dept, password, address }; lo que venga vacío conserva lo que había.
   * El domicilio solo se guarda en las cuentas, y vacío ("") se borra; si no viene, se conserva.
   * Sin cuenta y sin contraseña: si solo el propietario crea las cuentas, la contraseña inicial es el número de empleado; si no, la persona
   * queda en la lista de quienes pueden registrarse. Repetir la misma lista no cambia nada.
   * [keepsOwn]: respeta la contraseña de quien ya la cambió (una lista de Excel suele traer la anterior).
   * Devuelve { created, changed, same, waiting }.
   */
  async function savePeople(rows, onProgress = () => {}, keepsOwn = false) {
    const result = { created: 0, changed: 0, same: 0, waiting: 0 };
    const selfJoin = ["open", "list"].includes((await panel.get("public/portal")).data?.settings?.join ?? "open");
    for (let i = 0; i < rows.length; i += ACCOUNT_BATCH) {
      const batch = rows.slice(i, i + ACCOUNT_BATCH);
      const saved = await panel.getMany(batch.flatMap(({ number }) => [`accounts/${number}`, `roster/${number}`, `left/${number}`]));
      const writes = await Promise.all(batch.map(async (row) => {
        const { number } = row;
        const [old, waiting] = [saved.get(`accounts/${number}`), saved.get(`roster/${number}`)];
        const before = old ?? waiting ?? {};
        const profile = { name: row.name || before.name || "", phone: row.phone || before.phone || "", dept: row.dept || before.dept || "" };
        const isSame = JSON.stringify(profileOf(before)) === JSON.stringify(profile);
        const address = row.address ?? before.address ?? "";
        const back = saved.has(`left/${number}`) ? [panel.remove(`left/${number}`)] : [];
        const password = passwordOf(number, (keepsOwn && old?.own && old.password) || row.password || old?.password || (selfJoin ? "" : number));
        if (!password) { // se registra sola
          if (waiting && isSame) { result.same++; return []; }
          result.waiting++;
          return [panel.set(`roster/${number}`, profile), ...back];
        }
        if (old?.password === password && isSame && address === (old.address ?? "")) { result.same++; return []; }
        result[old ? "changed" : "created"]++;
        const login = old?.password === password ? old.login : await loginOf(number, password, crypto);
        const key = old?.key ?? hex(random(32)); // conserva el historial de la persona
        return [
          panel.set(`accounts/${number}`, { password, login, key, ...profile, ...(old?.self && { self: true }), ...(old?.own && old.password === password && { own: true }), ...(address && { address }), changedAt: SERVER_TIME }), panel.set(`login/${login}`, { number, key, ...profile }), ...back,
          ...(old && old.login !== login ? [panel.remove(`login/${old.login}`)] : []), ...(waiting ? [panel.remove(`roster/${number}`)] : []), ...(old && !isSame ? await copiesOf(key, profile) : []),
        ];
      }));
      const all = writes.flat();
      for (let n = 0; n < all.length; n += 400) await panel.commit(all.slice(n, n + 400));
      onProgress(Math.min(i + batch.length, rows.length));
    }
    return result;
  }
  const saveAddress = (number, address) => panel.commit([panel.merge(`accounts/${number}`, { address, changedAt: SERVER_TIME })]);
  /** La persona deja de entrar y de enviar en ese momento. Lo que ya envió se conserva en los paneles. [isLeaving]: tampoco se puede volver a registrar. */
  async function removePerson(number, isLeaving) {
    const account = await readAccount(number);
    const { data } = await panel.get("public/portal");
    if (account?.name && account.dept) { // sale de los días de tiempo extra que vienen y del camión
      const coming = Object.entries(data?.extra ?? {}).filter(([, { day }]) => day >= today()).map(([id]) => id);
      const paths = await Promise.all(coming.map(async (id) => `extra/${id}/people/${await sha256(`${account.key}|extra/${id}`)}`));
      const signed = await panel.getMany(paths);
      for (const [i, id] of coming.entries()) if (signed.get(paths[i])?.state === "yes") await joinExtraFor(number, id, "no");
      await panel.commit([panel.remove(`bus/${await sha256(`${account.key}|bus/week`)}`)]);
    }
    await panel.commit([...(account ? [panel.remove(`login/${account.login}`), panel.remove(`accounts/${number}`)] : []), panel.remove(`roster/${number}`), ...(isLeaving ? [panel.set(`left/${number}`, { at: SERVER_TIME })] : [])]);
  }
  const saveJoin = (join) => changePortal("settings", () => ({ join }));
  const saveDepts = (depts) => changePortal("settings", () => ({ depts }));

  return {
    signUp, saveProfile, changePassword, myExtra, loadExtra, joinExtra, knownRides, readRides, saveRide, leaveRide, sendVisit, readVisits,
    saveExtra, listExtra, readExtra, listSigned, countSigned, removeExtra, saveWorked, joinExtraFor, readTrips,
    listRiders, countRiders, countStops, freeRider, listNewVisits, countNewVisits, listVisits, decideVisit, readBoarding, saveBoarding, listBoarding,
    readAccount, countAccounts, listPeople, listLeft, allowAgain, savePeople, saveAddress, removePerson, saveJoin, saveDepts,
  };
}
