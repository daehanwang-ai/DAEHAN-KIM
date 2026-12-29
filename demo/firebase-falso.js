// Firebase de mentira para la demostración: responde en el propio navegador a las mismas peticiones que hace la página.
// No aplica las reglas de seguridad (eso se prueba contra los emuladores oficiales); sí respeta "crear solo si no existe".
import { decode } from "../web/js/rest.js";

const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });
const problem = (status, name, message = name) => reply(status, { error: { code: status, status: name, message } });

export function createFakeFirebase({ now = Date.now, journal = null, delay = 120 } = {}) {
  const documents = new Map(); // ruta → { fields, updateTime, data }
  const collections = new Map(); // ruta de la colección → rutas de sus documentos
  const accounts = new Map(); // correo → { uid, password }
  let clock = 0;
  const stamp = () => new Date(now()).toISOString().replace("Z", `${String(clock++ % 1000).padStart(3, "0")}Z`);
  const pathOf = (name) => name.slice(name.indexOf("/documents/") + 11);
  const collectionOf = (path) => {
    const key = path.slice(0, path.lastIndexOf("/"));
    if (!collections.has(key)) collections.set(key, new Set());
    return collections.get(key);
  };
  const dataOf = (document) => (document.data ??= Object.fromEntries(Object.entries(document.fields).map(([key, value]) => [key, decode(value)])));

  function write(change, time) {
    if (change.delete) {
      collectionOf(pathOf(change.delete)).delete(pathOf(change.delete));
      documents.delete(pathOf(change.delete));
      return {};
    }
    const { update, updateMask, updateTransforms = [] } = change;
    const path = pathOf(update.name);
    const fields = updateMask ? { ...documents.get(path)?.fields, ...update.fields } : { ...update.fields };
    for (const { fieldPath, increment } of updateTransforms) fields[fieldPath] = increment ? { integerValue: String(Number(fields[fieldPath]?.integerValue ?? 0) + Number(increment.integerValue)) } : { timestampValue: time };
    collectionOf(path).add(path);
    documents.set(path, { fields, updateTime: stamp() });
    return { transformResults: updateTransforms.map(({ fieldPath }) => fields[fieldPath]) };
  }
  function commit(writes, time = new Date(now()).toISOString()) {
    for (const { update, currentDocument: need } of writes) {
      const old = update && documents.get(pathOf(update.name));
      if (need?.exists === false && old) return problem(409, "ALREADY_EXISTS");
      if (need?.exists === true && !old) return problem(404, "NOT_FOUND");
      if (need?.updateTime && old?.updateTime !== need.updateTime) return problem(400, "FAILED_PRECONDITION");
    }
    return reply(200, { writeResults: writes.map((change) => write(change, time)) });
  }

  function select(parent, { from, where, orderBy, limit, startAt }) {
    let rows = [...(collections.get(`${parent ? `${parent}/` : ""}${from[0].collectionId}`) ?? [])].map((path) => [path, documents.get(path)]);
    for (const filter of where ? where.compositeFilter?.filters ?? [where] : []) {
      const { field, op, value } = filter.fieldFilter;
      const wanted = decode(value);
      rows = rows.filter(([, document]) => {
        const own = dataOf(document)[field.fieldPath];
        if (op === "EQUAL") return own === wanted;
        if (op === "GREATER_THAN_OR_EQUAL") return own >= wanted;
        if (op === "LESS_THAN_OR_EQUAL") return own <= wanted;
        if (op === "ARRAY_CONTAINS") return own?.includes(wanted);
        return own?.some((item) => wanted.includes(item));
      });
    }
    const key = orderBy?.[0].field.fieldPath ?? "__name__";
    const valueOf = ([path, document]) => (key === "__name__" ? path : dataOf(document)[key] ?? 0);
    rows.sort((a, b) => (valueOf(a) < valueOf(b) ? -1 : 1) * (orderBy?.[0].direction === "DESCENDING" ? -1 : 1));
    if (startAt) rows = rows.filter(([path]) => path > pathOf(startAt.values[0].referenceValue));
    return rows.slice(0, limit);
  }

  function firestore(url, body) {
    const [, root, parent = "", method] = url.pathname.match(/\/v1\/(projects\/[^/]+\/databases\/[^/]+\/documents)\/?(.*):(\w+)$/);
    const readTime = new Date(now()).toISOString();
    const document = (path) => ({ name: `${root}/${path}`, fields: documents.get(path).fields, updateTime: documents.get(path).updateTime });
    if (method === "batchGet") return reply(200, body.documents.map((name) => (documents.has(pathOf(name)) ? { found: document(pathOf(name)), readTime } : { missing: name, readTime })));
    if (method === "runQuery") return reply(200, select(parent, body.structuredQuery).map(([path]) => ({ document: document(path), readTime })));
    if (method === "runAggregationQuery") return reply(200, [{ result: { aggregateFields: { n: { integerValue: String(select(parent, body.structuredAggregationQuery.structuredQuery).length) } } }, readTime }]);
    const time = new Date(now()).toISOString();
    const result = commit(body.writes, time);
    if (result.ok) journal?.({ time, writes: body.writes });
    return result;
  }

  const session = (account) => reply(200, { localId: account.uid, idToken: `token.${account.uid}`, refreshToken: account.uid, id_token: `token.${account.uid}`, refresh_token: account.uid, expiresIn: "3600", expires_in: "3600" });
  function identity(url, body) {
    if (url.pathname.endsWith("/token")) return session({ uid: new URLSearchParams(body).get("refresh_token") });
    if (url.pathname.endsWith("signInWithPassword")) {
      const account = accounts.get(body.email);
      return account?.password === body.password ? session(account) : problem(400, "INVALID_LOGIN_CREDENTIALS");
    }
    if (url.pathname.endsWith("signUp")) {
      addAccount(body.email, body.password);
      return session(accounts.get(body.email));
    }
    const account = [...accounts.values()].find(({ uid }) => `token.${uid}` === body.idToken);
    account.password = body.password;
    journal?.({ account: [...accounts.entries()].find(([, value]) => value === account) });
    return session(account);
  }
  function addAccount(email, password, uid = `cuenta-${email.split("@")[0].replaceAll(".", "-")}`) {
    accounts.set(email, { uid, password });
    journal?.({ account: [email, { uid, password }] });
  }

  return {
    commit, addAccount,
    // Lo del diario ya se aceptó una vez: se escribe sin volver a comparar versiones, que al reabrir la página son otras
    replay: ({ time, writes, account }) => (account ? accounts.set(account[0], account[1]) : writes.forEach((change) => write(change, time))),
    async fetch(address, { body }) {
      await new Promise((resolve) => setTimeout(resolve, delay));
      const url = new URL(address);
      if (url.hostname.startsWith("firestore")) return firestore(url, JSON.parse(body));
      return identity(url, url.pathname.endsWith("/token") ? body : JSON.parse(body));
    },
  };
}
