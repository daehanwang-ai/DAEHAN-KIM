// Prueba real contra el servidor publicado: usa la página como un empleado y como el propietario, y borra lo que creó.
// Lo ejecuta deploy/desplegar.sh. Variables: TOKEN, PROJECT, DATABASE, SITE, OWNER_PASSWORD (opcional). CONFIG y FIRESTORE_URL solo para pruebas.
import { createBackend } from "../web/js/backend.js";
import { AREA_IDS, dayOf, slotOf } from "../web/js/logic.js";
import { createRest } from "../web/js/rest.js";

const { TOKEN, PROJECT, DATABASE, SITE, OWNER_PASSWORD, CONFIG, FIRESTORE_URL = "https://firestore.googleapis.com" } = process.env;
const NUMBER = `PRUEBA${Date.now().toString(36).slice(-6).toUpperCase()}`; // no coincide con ningún empleado
const AREA = "general";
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
  const registration = (await server.get("private/registration")).data;
  await check("직원 화면 데이터를 읽습니다", () => phone.openPortal());
  if (registration.rosterOn) console.log("  ! 직원 번호 목록이 켜져 있어 직원 등록 점검은 건너뜁니다");
  else {
    await check("직원 번호로 등록합니다", async () => {
      await phone.register(NUMBER, "482913", registration.code);
      created.push(`registered/${NUMBER}`, `employees/${NUMBER}`, `personal/${phone.me().key}`);
    });
    await check("별점을 저장합니다", async () => {
      const slot = slotOf(dayOf(phone.serverNow()), "rate", AREA);
      const id = await phone.sendRating(AREA, { stars: 5, option: "", aspect: "trato", comment: "" });
      const rating = (await server.get(`areas/${AREA}/ratings/${id}`)).data;
      created.push(`areas/${AREA}/ratings/${id}`, `receipts/${rating.receipt}`, `personal/${phone.me().key}/sent/${slot}`);
    });
    await check("같은 날 두 번째 별점은 막힙니다", () => mustFail(() => phone.sendRating(AREA, { stars: 1, option: "", aspect: "trato", comment: "" }), ["used"]));
    await check("다른 휴대폰에서도 이력이 보입니다", async () => {
      const other = device(config);
      await other.signIn(NUMBER, "482913");
      if ((await other.mySent()).length !== 1) throw new Error("이력이 비어 있습니다");
    });
  }
  await check("외부인은 의견을 볼 수 없습니다", () => mustFail(() => createRest({ host: FIRESTORE_URL, root: `projects/${PROJECT}/databases/${DATABASE}/documents`, apiKey: config.apiKey, fetch }).list(`areas/${AREA}/ratings`, { limit: 1 }), ["denied"]));
  if (OWNER_PASSWORD) await check("1차 관리자로 로그인해 통계를 읽습니다", async () => {
    const owner = device(config);
    await owner.openPortal();
    await owner.signInAdmin("owner", OWNER_PASSWORD);
    await owner.countTags(AREA, [`d${dayOf(owner.serverNow())}|5`]);
    await Promise.all(AREA_IDS.map((area) => owner.listVoc(area, "status", "new")));
    await owner.listAccess();
  });
  if (created.length) await check("점검용 자료를 지웁니다", () => server.commit(created.map((path) => server.remove(path))));
}
process.exit(failures ? 1 : 0);
