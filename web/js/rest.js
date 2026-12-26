// Cliente mínimo de Firestore por HTTP: solo lo que usa esta aplicación, para que la página pese poco.
// Es la misma API pública que usan las bibliotecas de Google: https://firebase.google.com/docs/firestore/reference/rest
import { Problem } from "./logic.js";

/** Valor que el servidor sustituye por su propia hora. */
export const SERVER_TIME = Symbol("SERVER_TIME");

export const toBase64 = (bytes) => {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
};
export const fromBase64 = (text) => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (letter) => letter.charCodeAt(0));

export function encode(value) {
  if (value === null) return { nullValue: null };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (value instanceof Uint8Array) return { bytesValue: toBase64(value) };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };
  return { mapValue: { fields: encodeFields(value) } };
}
const encodeFields = (data) => Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined).map(([key, value]) => [key, encode(value)]));

/** Las fechas llegan como milisegundos y los archivos como bytes. */
export function decode(value) {
  if ("stringValue" in value) return value.stringValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("booleanValue" in value) return value.booleanValue;
  if ("timestampValue" in value) return Date.parse(value.timestampValue);
  if ("bytesValue" in value) return fromBase64(value.bytesValue);
  if ("arrayValue" in value) return (value.arrayValue.values ?? []).map(decode);
  if ("mapValue" in value) return decodeFields(value.mapValue.fields);
  return null;
}
const decodeFields = (fields = {}) => Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, decode(value)]));
const decodeDocument = ({ name, fields, updateTime }) => ({ id: name.slice(name.lastIndexOf("/") + 1), name, updateTime, data: decodeFields(fields) });

/** Los números que contestó el servidor a la última escritura hecha con signFor(). */
export const numbersIn = ({ writeResults }) => writeResults.at(-1).transformResults.map(decode);

const CODES = {
  PERMISSION_DENIED: "denied", ALREADY_EXISTS: "exists", FAILED_PRECONDITION: "conflict", NOT_FOUND: "missing", ABORTED: "busy",
  RESOURCE_EXHAUSTED: "quota", UNAUTHENTICATED: "expired", UNAVAILABLE: "offline", DEADLINE_EXCEEDED: "offline",
};
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Pide JSON con límite de tiempo. Sin red o sin respuesta: Problem("offline"). */
export async function requestJson(fetch, url, options, timeout = 20000) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeout);
  try {
    const response = await fetch(url, { ...options, signal: abort.signal });
    return { ok: response.ok, status: response.status, body: await response.json().catch(() => ({})) };
  } catch {
    throw new Problem("offline");
  } finally {
    clearTimeout(timer);
  }
}

/**
 * [host]: https://firestore.googleapis.com; [root]: projects/…/databases/…/documents.
 * [getToken] devuelve la sesión del panel, o null para actuar como público.
 */
export function createRest({ host, root, apiKey, fetch, getToken = () => null, headers: extra = {} }) {
  const nameOf = (path) => `${root}/${path}`;

  async function post(path, method, body) {
    const token = await getToken();
    const url = `${host}/v1/${path ? nameOf(path) : root}:${method}${apiKey ? `?key=${encodeURIComponent(apiKey)}` : ""}`;
    // text/plain evita una consulta previa del navegador (CORS) en cada petición, igual que la biblioteca oficial
    const headers = { "Content-Type": "text/plain", ...(token && { Authorization: `Bearer ${token}` }), ...extra };
    const { ok, status, body: result } = await requestJson(fetch, url, { method: "POST", headers, body: JSON.stringify(body) });
    if (ok) return result;
    const error = (Array.isArray(result) ? result[0] : result)?.error ?? {};
    const problem = new Problem(CODES[error.status] ?? (status >= 500 ? "offline" : "server"));
    problem.detail = `${method} ${status} ${error.status ?? ""}: ${error.message ?? "sin detalle"}`; // para la consola y las pruebas
    throw problem;
  }
  /** Leer se puede repetir sin riesgo: dos intentos más si la red falla. */
  async function read(path, method, body) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await post(path, method, body);
      } catch (error) {
        if (attempt === 2 || !["offline", "busy"].includes(error.code)) throw error;
        await wait(300 * 2 ** attempt);
      }
    }
  }

  const filterOf = (where) => {
    if (Array.isArray(where[0])) return { compositeFilter: { op: "AND", filters: where.map(filterOf) } };
    const [field, op, value] = where;
    return { fieldFilter: { field: { fieldPath: field }, op, value: encode(value) } };
  };
  const queryOf = (collection, { where, orderBy, descending, limit, after }) => ({
    from: [{ collectionId: collection }],
    ...(where && { where: filterOf(where) }),
    ...((orderBy || after) && { orderBy: [{ field: { fieldPath: orderBy ?? "__name__" }, direction: descending ? "DESCENDING" : "ASCENDING" }] }),
    ...(limit && { limit }),
    ...(after && { startAt: { values: [{ referenceValue: after }], before: false } }),
  });
  const split = (path) => (path.includes("/") ? [path.slice(0, path.lastIndexOf("/")), path.slice(path.lastIndexOf("/") + 1)] : ["", path]);

  return {
    nameOf,
    /** { data, updateTime, readAt } o { data: null, readAt } si no existe. readAt es la hora del servidor. */
    async get(path) {
      const [result] = await read("", "batchGet", { documents: [nameOf(path)] });
      const readAt = Date.parse(result.readTime);
      return result.found ? { ...decodeDocument(result.found), readAt } : { data: null, readAt };
    },
    /** Varios documentos en una sola petición: Map de ruta a datos; no trae los que no existen. */
    async getMany(paths) {
      const results = await read("", "batchGet", { documents: paths.map(nameOf) });
      return new Map(results.filter(({ found }) => found).map(({ found }) => [found.name.slice(root.length + 1), decodeDocument(found).data]));
    },
    /** [where]: una condición, o varias de igualdad. Así nunca hace falta crear índices en Firebase. Sin orden, sale por identificador. */
    async list(path, options = {}) {
      const [parent, collection] = split(path);
      const rows = await read(parent, "runQuery", { structuredQuery: queryOf(collection, options) });
      return rows.filter((row) => row.document).map((row) => decodeDocument(row.document));
    },
    async count(path, where) {
      const [parent, collection] = split(path);
      const [row] = await read(parent, "runAggregationQuery", { structuredAggregationQuery: { structuredQuery: queryOf(collection, { where }), aggregations: [{ alias: "n", count: {} }] } });
      return Number(row.result.aggregateFields.n.integerValue);
    },
    /** Todas las escrituras o ninguna. */
    commit: (writes) => post("", "commit", { writes }),
    create: (path, data) => ({ ...update(path, data), currentDocument: { exists: false } }),
    set: (path, data) => update(path, data),
    /** Cambia solo los campos indicados. [updateTime]: falla si alguien más guardó después de esa lectura. */
    merge: (path, data, updateTime) => ({
      ...update(path, data),
      updateMask: { fieldPaths: Object.keys(data).filter((key) => data[key] !== SERVER_TIME) },
      currentDocument: updateTime ? { updateTime } : { exists: true },
    }),
    remove: (path) => ({ delete: nameOf(path) }),
    /** Suma 0 a cada número de [fields]: no lo cambia, pero la respuesta de commit() trae cuánto vale (numbersIn). Sirve para entregar un dato solo a quien firma. */
    signFor: (path, data, fields) => ({
      update: { name: nameOf(path), fields: encodeFields(data) }, updateMask: { fieldPaths: Object.keys(data) }, currentDocument: { exists: true },
      updateTransforms: fields.map((fieldPath) => ({ fieldPath, increment: { integerValue: "0" } })),
    }),
  };

  function update(path, data) {
    const times = Object.keys(data).filter((key) => data[key] === SERVER_TIME);
    const fields = encodeFields(Object.fromEntries(Object.entries(data).filter(([key]) => !times.includes(key))));
    return {
      update: { name: nameOf(path), fields },
      ...(times.length && { updateTransforms: times.map((fieldPath) => ({ fieldPath, setToServerValue: "REQUEST_TIME" })) }),
    };
  }
}
