// Tercera parte de backend.js: lo que se lee completo para los archivos de Excel. Va aparte porque solo la descarga el panel.
// createLists(backend): usa su conexión con la sesión del panel; lo que cada quien puede leer lo deciden las reglas del servidor.
import { monthOf, movePeriod, Problem } from "./logic.js";

const RECORDS = 10_000; // los que caben en un archivo: el plan gratis da 50,000 lecturas al día para toda la planta
const BATCH = 100;

/** Lo que tiene fecha entre [from] y [to], un mes por petición. [field]: dónde está la fecha. */
function between(path, from, to, field = "day") {
  const queries = [];
  for (let month = monthOf(from); month <= monthOf(to); month = movePeriod({ kind: "month", start: month }, 1).start) queries.push({ path, where: [[field, "GREATER_THAN_OR_EQUAL", from > month ? from : month], [field, "LESS_THAN_OR_EQUAL", to < `${month}-31` ? to : `${month}-31`]] });
  return queries;
}

export function createLists({ panel, sha256, inParallel }) {
  /** Lee varias listas completas: los documentos de cada grupo de [groups]. Primero los cuenta: si no caben lo dice, para que nunca falte algo en silencio. */
  async function readWhole(groups, most = RECORDS) {
    const counts = new Map();
    await inParallel(groups.flat(), 15, async (query) => counts.set(query, await panel.count(query.path, query.where)));
    const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
    if (total > most) throw new Problem("full", `En ese periodo hay ${total} registros y en un archivo caben ${most}. Elige uno más corto.`);
    const rows = new Map();
    await inParallel(groups.flat().filter((query) => counts.get(query)), 15, async (query) => rows.set(query, (await panel.list(query.path, { where: query.where, limit: most })).map(({ id, createTime, data }) => ({ id, since: Date.parse(createTime), ...data }))));
    return groups.map((queries) => queries.flatMap((query) => rows.get(query) ?? []));
  }
  const readDays = async (path, from, to, field) => (await readWhole([between(path, from, to, field)]))[0];

  /** Lo que mandaron los empleados a un área: { comments, vocs, cheers }. [tags]: las etiquetas que cubren esas fechas; con ellas se buscan los comentarios sin leer las calificaciones que no traen. */
  async function listSent(area, { from, to, tags }) {
    const [comments, vocs, cheers] = await readWhole([
      tags.map((tag) => ({ path: `areas/${area}/ratings`, where: ["tags", "ARRAY_CONTAINS_ANY", [`${tag}|comment|good`, `${tag}|comment|bad`]] })), between(`areas/${area}/voc`, from, to), between(`areas/${area}/cheers`, from, to),
    ]);
    return { comments, vocs, cheers };
  }
  const listAllVisits = (from, to) => readDays("visits", from, to);
  /** Las listas de quién subió al camión. */
  const listBoarding = (from, to) => readDays("boarding", from, to);
  /** Quienes pidieron camión para un día suelto. */
  const listSingles = (from, to) => readDays("bus", from, to, "when");
  /** Los días de tiempo extra, y los inscritos de cada uno: una lista por día. */
  const listExtraDays = async (from, to) => (await readDays("extra", from, to)).map((event) => ({ worked: [], ...event }));
  const listSignedOf = (events) => readWhole(events.map((id) => [{ path: `extra/${id}/people` }]), RECORDS / 2);

  /**
   * Para organizar el traslado de los inscritos. [days]: [{ day, numbers }]. Por cada uno, un Map de número a { phone, address, single, week }: el camión que pidió para ese día y el de todas las semanas.
   * Lo que se repite de un día a otro se lee una vez. Solo el propietario.
   */
  async function readTrips(days) {
    const readAll = async (paths) => {
      const [found, all] = [new Map(), [...new Set(paths)]];
      for (let i = 0; i < all.length; i += BATCH) for (const [path, data] of await panel.getMany(all.slice(i, i + BATCH))) found.set(path, data);
      return found;
    };
    const accounts = await readAll(days.flatMap(({ numbers }) => numbers.map((number) => `accounts/${number}`)));
    const people = await Promise.all(days.map(({ day, numbers }) => Promise.all(numbers.filter((number) => accounts.has(`accounts/${number}`)).map(async (number) => {
      const { key, phone = "", address = "" } = accounts.get(`accounts/${number}`);
      const [single, week] = await Promise.all([day, "week"].map(async (when) => `bus/${await sha256(`${key}|bus/${when}`)}`));
      return { number, phone, address, single, week };
    }))));
    const rides = await readAll(people.flat().flatMap(({ single, week }) => [single, week]));
    return people.map((each) => new Map(each.map(({ number, single, week, ...person }) => [number, { ...person, single: rides.get(single) ?? null, week: rides.get(week) ?? null }])));
  }

  return { listSent, listAllVisits, listBoarding, listSingles, listExtraDays, listSignedOf, readTrips };
}
