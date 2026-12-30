// Prueba real contra el servidor publicado: usa la página como un empleado y como el propietario, y borra lo que creó.
// Lo ejecuta deploy/desplegar.sh. Variables: TOKEN, PROJECT, DATABASE, SITE, OWNER_PASSWORD (opcional). CONFIG y FIRESTORE_URL solo para pruebas.
import { createBackend, loginOf } from "../web/js/backend.js";
import { createLists } from "../web/js/backend-listas.js";
import { AREA_IDS, dayOf, slotOf } from "../web/js/logic.js";
import { createRest, SERVER_TIME } from "../web/js/rest.js";

const { TOKEN, PROJECT, DATABASE, SITE, OWNER_PASSWORD, CONFIG, FIRESTORE_URL = "https://firestore.googleapis.com" } = process.env;
const NUMBER = `PRUEBA${Date.now().toString(36).slice(-6).toUpperCase()}`; // no coincide con ningún empleado
const AREA = "general";
const TEXT = "설치 점검용 글입니다. 잠시 뒤 자동으로 지워집니다.";
const server = createRest({ host: FIRESTORE_URL, root: `projects/${PROJECT}/databases/${DATABASE}/documents`, fetch, getToken: () => TOKEN, headers: { "X-Goog-User-Project": PROJECT } });
const created = [];
let failures = 0;

async function check(name, work) {
  try {
    await work();
    console.log(`  \x1b[32m✔\x1b[0m ${name}`);
  } catch (error) {
    failures++;
    console.log(`  \x1b[31m✖\x1b[0m ${name}: ${error.detail ?? error.stack?.split("\n")[0] ?? error}`);
  }
}
const sha = async (text) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))), (byte) => byte.toString(16).padStart(2, "0")).join("");
const mustFail = async (work, codes) => {
  const error = await work().then(() => null, (reason) => reason);
  if (!error) throw new Error("서버가 막아야 할 요청을 허용했습니다");
  if (!codes.includes(error.code)) throw error;
};
function device(config) {
  const data = new Map();
  return createBackend({ config, fetch, files: { get: async () => undefined, set: async () => {} }, storage: { get: (key) => data.get(key) ?? null, set: (key, value) => data.set(key, value), remove: (key) => data.delete(key) } });
}

let config;
await check("웹 페이지가 열립니다", async () => {
  if (CONFIG) { config = JSON.parse(CONFIG); return; }
  const [page, settings] = await Promise.all([fetch(`${SITE}/`), fetch(`${SITE}/firebase-config.json`, { cache: "no-store" })]);
  if (!page.ok || !(await page.text()).includes("js/main.js")) throw new Error(`페이지 응답 ${page.status}`);
  config = await settings.json();
});
if (config) {
  const phone = device(config);
  const stranger = createRest({ host: FIRESTORE_URL, root: `projects/${PROJECT}/databases/${DATABASE}/documents`, apiKey: config.apiKey, fetch });
  await check("직원 화면 데이터를 읽습니다", () => phone.openPortal());
  await check("관리자가 만든 계정으로 로그인합니다", async () => {
    const password = Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(36)).join("").slice(0, 16);
    const login = await loginOf(NUMBER, password);
    const key = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const profile = { name: "Prueba de instalación", phone: "4420000000", dept: "otro" };
    created.push(`accounts/${NUMBER}`, `login/${login}`);
    await server.commit([ // 1차 관리자가 계정을 만드는 것과 같은 경로(서버 토큰은 규칙을 우회)
      server.set(`accounts/${NUMBER}`, { password, login, key, ...profile, changedAt: SERVER_TIME }),
      server.set(`login/${login}`, { number: NUMBER, key, ...profile }),
    ]);
    await phone.signIn(NUMBER, password);
  });
  await check("직원이 비밀번호를 직접 바꾸면 이전 비밀번호로는 로그인할 수 없습니다", async () => {
    const [before, next] = [(await server.get(`accounts/${NUMBER}`)).data.password, crypto.randomUUID().slice(0, 18)];
    created.push(`login/${await loginOf(NUMBER, next)}`);
    await phone.changePassword(before, next);
    await mustFail(() => device(config).signIn(NUMBER, before), ["login"]);
    await device(config).signIn(NUMBER, next);
  });
  await check("비밀번호를 사번으로 할 수 있고, 사번으로 로그인됩니다", async () => {
    const before = (await server.get(`accounts/${NUMBER}`)).data.password;
    created.push(`login/${await loginOf(NUMBER, NUMBER)}`);
    await phone.changePassword(before, NUMBER);
    await device(config).signIn(NUMBER, NUMBER.toLowerCase()); // 대소문자나 앞자리 0은 상관없습니다
  });
  const mode = (await server.get("public/portal")).data?.settings?.join ?? "open";
  await check(mode === "closed" ? "직원 스스로 회원가입은 막힙니다 (관리자만 가입)" : "같은 사번으로 두 번 가입할 수 없습니다",
    () => mustFail(() => device(config).signUp({ number: mode === "closed" ? `${NUMBER}X` : NUMBER, name: "Otra persona", phone: "4420000001", dept: "otro", password: "otra-clave-9" }), ["taken", "denied"]));
  await check("별점을 저장합니다", async () => {
    const slot = slotOf(dayOf(phone.serverNow()), "rate", AREA);
    const id = await phone.sendRating(AREA, { stars: 5, option: "", aspect: "trato", comment: TEXT });
    const rating = (await server.get(`areas/${AREA}/ratings/${id}`)).data;
    created.push(`areas/${AREA}/ratings/${id}`, `receipts/${rating.receipt}`, `personal/${phone.me().key}/sent/${slot}`);
  });
  await check("같은 날 두 번째 별점은 막힙니다", () => mustFail(() => phone.sendRating(AREA, { stars: 1, option: "", aspect: "trato", comment: "" }), ["used"]));
  await check("담당자의 처리 예정일과 해결 답변이 VOC를 보낸 휴대폰에 도착하고, 재접수는 담당자에게 집계됩니다", async () => {
    const day = dayOf(phone.serverNow());
    const id = await phone.sendVoc(AREA, { topic: "otro", place: "", text: TEXT, contact: "", photo: null });
    const path = `areas/${AREA}/voc/${id}`;
    created.push(path, `personal/${phone.me().key}/sent/${slotOf(day, "voc", AREA)}`, `receipts/${(await server.get(path)).data.receipt}`);
    for (const change of [{ status: "progress", due: day, reply: "처리 중" }, { status: "done", due: day, reply: "해결" }]) {
      await server.commit([server.merge(path, change)]);
      const seen = (await phone.readVocs([{ id, area: AREA }])).get(id); // lo mismo que consulta el teléfono para abrir la ventana de aviso
      if (Object.entries(change).some(([name, value]) => seen[name] !== value)) throw new Error(`휴대폰에는 ${seen.status} 상태로 보입니다`);
    }
    await phone.judgeVoc(AREA, id, false);
    created.push(`stubs/${(await server.get(path)).data.proof}`);
    if (await server.count(`areas/${AREA}/voc`, [["status", "EQUAL", "progress"], ["verdict", "EQUAL", "no"]]) < 1) throw new Error("재접수가 집계되지 않습니다"); // la misma cuenta que hace el panel; con dos condiciones
  });
  await check("엑셀 파일에 넣을 의견, VOC, 응원을 기간으로 찾습니다", async () => { // el servidor de pruebas no avisa si a una búsqueda le falta un índice; este sí
    const day = dayOf(phone.serverNow());
    const cheer = `areas/${AREA}/cheers/${await phone.sendCheer(AREA, TEXT)}`;
    created.push(cheer, `personal/${phone.me().key}/sent/${slotOf(day, "cheer", AREA)}`, `receipts/${(await server.get(cheer)).data.receipt}`);
    const lists = createLists({ ...phone, panel: server });
    const sent = await lists.listSent(AREA, { from: day, to: day, tags: [`d${day}`] });
    const lost = [["의견", "comments", "ratings"], ["VOC", "vocs", "voc"], ["응원", "cheers", "cheers"]].filter(([, kind, folder]) => !sent[kind].some(({ id }) => created.includes(`areas/${AREA}/${folder}/${id}`)));
    if (lost.length) throw new Error(`방금 보낸 ${lost.map(([name]) => name).join(", ")}이(가) 빠졌습니다`);
    await Promise.all([lists.listAllVisits, lists.listBoarding, lists.listSingles, lists.listExtraDays].map((list) => list(day, day)));
  });
  await check("투표는 한 사람당 한 표만 셉니다", async () => {
    const ballot = `prueba-${NUMBER.toLowerCase()}`;
    for (const choice of ["o1", "o2"]) await phone.vote(AREA, ballot, choice); // cambia de opinión
    const { o1, o2 } = await phone.countVotes(AREA, ballot, ["o1", "o2"]);
    for (const { id } of await server.list(`areas/${AREA}/votes`, { where: ["tag", "EQUAL", `${ballot}|o2`] })) created.push(`areas/${AREA}/votes/${id}`, `stubs/${id}`);
    if (o1 !== 0 || o2 !== 1) throw new Error(`${o1 + o2}표로 집계되었습니다`);
  });
  await check("통근버스 정류장은 한 사람이 한 번만 고를 수 있습니다", async () => {
    const { stops } = (await server.get("public/portal")).data?.transporte ?? {}; // "노선|정류장": 게시 마지막 날
    const live = Object.entries(stops ?? {}).find(([, to]) => to >= dayOf(phone.serverNow()))?.[0].split("|");
    const [route, stop] = live ?? ["prueba", "Parada de prueba"];
    const id = await sha(`${phone.me().key}|bus/week`);
    created.push(`bus/${id}`, `stubs/${id}`);
    await phone.saveRide("week", { route, stop, days: [1], skip: [] });
    if (live || !stops) await mustFail(() => phone.saveRide("week", { route, stop: `${stop} (otra)`, days: [1], skip: [] }), ["refused"]); // 게시된 정류장이 없으면 바꿀 수 있는 것이 맞습니다
  });
  const { extra = {} } = (await server.get("public/portal")).data ?? {};
  const [event, about] = Object.entries(extra).find(([, { closes, cancelled }]) => !cancelled && closes > phone.serverNow() + 60e3) ?? [];
  if (event) await check("연장근무는 다른 부서 직원도 지원 신청을 할 수 있고, 명단에 본인 부서로 남습니다", async () => {
    const { key, dept } = phone.me();
    const [row, vote] = [`extra/${event}/people/${await sha(`${key}|extra/${event}`)}`, await sha(`${key}|general/extra-${event}`)];
    created.push(row, `areas/general/votes/${vote}`, `stubs/${vote}`);
    await phone.joinExtra({ ...about, id: event }, "no"); // "신청 안 함"으로 기록하므로 신청 인원은 늘지 않습니다
    if ((await server.get(row)).data?.dept !== dept) throw new Error("명단의 부서가 직원 정보와 다릅니다");
  });
  await check("방문자 등록은 저장되고, 신청자나 외부인은 스스로 허가할 수 없습니다", async () => {
    const day = dayOf(phone.serverNow());
    const id = await phone.sendVisit({ name: "Visita de prueba", people: 1, plates: "", day, time: "", reason: "" });
    created.push(`visits/${id}`, `personal/${phone.me().key}/sent/${slotOf(day, "visit", "", "0")}`, `receipts/${(await server.get(`visits/${id}`)).data.receipt}`);
    await mustFail(() => stranger.commit([stranger.merge(`visits/${id}`, { status: "yes", reply: "", decidedAt: SERVER_TIME })]), ["denied"]);
    await server.commit([server.merge(`visits/${id}`, { status: "yes" })]);
    if ((await phone.readVisits([id])).get(id).status !== "yes") throw new Error("신청자 휴대폰에 결과가 보이지 않습니다");
  });
  await check("직원 비밀번호는 외부에서 볼 수 없습니다", () => mustFail(() => stranger.get(`accounts/${NUMBER}`), ["denied"]));
  await check("업체 비밀번호는 외부에서 볼 수 없습니다", () => mustFail(() => stranger.get("vault/comedor"), ["denied"]));
  await check("외부인은 의견을 볼 수 없습니다", () => mustFail(() => stranger.list(`areas/${AREA}/ratings`, { limit: 1 }), ["denied"]));
  await check("외부인은 직원·방문자 명단, 연장근무·버스 명단을 볼 수 없습니다", async () => {
    // asked와 gate는 삭제한 규정 챗봇이 쓰던 자리입니다
    for (const read of [() => stranger.list("roster", { limit: 1 }), () => stranger.list("extra", { limit: 1 }), () => stranger.list("bus", { limit: 1 }), () => stranger.list("visits", { limit: 1 }), () => stranger.list("boarding", { limit: 1 }), () => stranger.list("asked", { limit: 1 }), () => stranger.get("gate/0")]) await mustFail(read, ["denied"]);
  });
  if (OWNER_PASSWORD) await check("1차 관리자로 로그인해 통계를 읽습니다", async () => {
    const owner = device(config);
    await owner.openPortal();
    await owner.signInAdmin("owner", OWNER_PASSWORD);
    await owner.countTags(AREA, [`d${dayOf(owner.serverNow())}|5`]);
    await Promise.all(AREA_IDS.map((area) => owner.listVoc(area, "status", "new")));
    await owner.listAccess();
    await owner.listPasswords();
    await owner.countAccounts();
    await owner.listLeft();
    await owner.countNewVisits();
    await owner.listVisits(dayOf(owner.serverNow()));
  });
  if (created.length) await check("점검용 자료를 지웁니다", () => server.commit(created.map((path) => server.remove(path))));
}
process.exit(failures ? 1 : 0);
