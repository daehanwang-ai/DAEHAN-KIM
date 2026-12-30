// Muchas personas al mismo tiempo. Las cuentas del tablero deben coincidir exactamente con lo que se envió.
import { test } from "node:test";
import assert from "node:assert/strict";
import { addCounts, AREA_IDS, AREAS, bucketsOf, dayOf, isFutureTag, periodOf, periodTag, summarize, tilesOf } from "../../web/js/logic.js";
import { device, server, start } from "../apoyo.js";

const PEOPLE = Number(process.env.PERSONAS ?? 300);
const ROUNDS = Number(process.env.VUELTAS ?? 3);

for (let round = 1; round <= ROUNDS; round++) {
  test(`vuelta ${round}: ${PEOPLE} personas entran y califican a la vez`, async () => {
    const site = await start(["comedor"]);
    const expected = [0, 0, 0, 0, 0];
    const mexican = [0, 0, 0, 0, 0];
    let begin = Date.now();
    const people = Array.from({ length: PEOPLE }, (_, i) => ({ number: String(5000 + i), password: `clave-${i}-x` }));
    assert.deepEqual(await site.owner.savePeople(people), { created: PEOPLE, changed: 0, same: 0, waiting: 0 });
    const phones = await Promise.all(people.map(async ({ number, password }) => { const phone = device(); await phone.openPortal(); await phone.signIn(number, password); return phone; }));
    const registering = Date.now() - begin;
    begin = Date.now();
    await Promise.all(phones.map((phone, i) => {
      const stars = 1 + ((i * 7 + round) % 5);
      const menu = ["coreano", "mexicano", ""][(i + round) % 3];
      expected[stars - 1]++;
      if (menu === "mexicano") mexican[stars - 1]++;
      return phone.sendRating("comedor", { stars, option: "comida", menu, aspect: "sabor", comment: i % 3 ? "" : `Comentario ${i}` });
    }));
    const vendor = await site.vendor("comedor");
    const today = dayOf(Date.now());
    const count = async (tag) => vendor.countTags("comedor", [1, 2, 3, 4, 5].map((stars) => `${tag}|${stars}`));
    for (const kind of ["week", "month"]) {
      const period = periodOf(kind, today);
      const days = await Promise.all(bucketsOf(period).filter(({ tag }) => !isFutureTag(tag, today)).map(({ tag }) => count(tag)));
      assert.deepEqual(addCounts(days), expected, `${kind}: suma por día`);
      assert.deepEqual(await count(periodTag(period)), expected, `${kind}: total`);
      assert.deepEqual(await count(`${periodTag(period)}|menu-mexicano`), mexican, `${kind}: menú mexicano`);
    }
    const average = expected.reduce((sum, n, i) => sum + n * (i + 1), 0) / PEOPLE;
    assert.deepEqual(summarize(expected), { total: PEOPLE, average });
    console.log(`  ${PEOPLE} cuentas creadas y abiertas en ${registering} ms, ${PEOPLE} calificaciones y cuentas en ${Date.now() - begin} ms`);
  });

  test(`vuelta ${round}: la misma persona insiste 40 veces a la vez desde 4 teléfonos`, async () => {
    const site = await start(["comedor"]);
    const first = await site.employee("6000", "clave-7391");
    const phones = [first, ...await Promise.all([1, 2, 3].map(async () => { const phone = device(); await phone.signIn("6000", "clave-7391"); return phone; }))];
    const attack = async (send) => {
      const results = await Promise.allSettled(Array.from({ length: 40 }, (_, i) => send(phones[i % 4], i)));
      assert.equal(results.filter(({ status }) => status === "fulfilled").length, 1);
      for (const { reason } of results.filter(({ status }) => status === "rejected")) assert.equal(reason.code, "used");
    };
    await attack((phone) => phone.sendRating("comedor", { stars: 1, option: "comida", aspect: "sabor", comment: "" }));
    const voc = (i) => ({ topic: "otro", place: "A-203", text: `Insisto ${i}`, contact: "", photo: null });
    const plain = AREA_IDS.filter((area) => !tilesOf(AREAS[area]).length); // un VOC al día en total
    await attack((phone, i) => phone.sendVoc(plain[i % plain.length], voc(i)));
    await attack((phone, i) => phone.sendVoc("dormitorio", { ...voc(i), topic: "internet" })); // y una solicitud al día por servicio
    await attack((phone, i) => phone.sendVoc("limpieza", { ...voc(i), zone: "lobby" })); // o por zona
    await attack((phone, i) => phone.sendCheer("comedor", `Ánimo ${i}`));
    const vocs = await Promise.all(AREA_IDS.map((area) => server.list(`areas/${area}/voc`)));
    assert.deepEqual([(await server.list("areas/comedor/ratings")).length, vocs.flat().length, (await server.list("areas/comedor/cheers")).length], [1, 3, 1]);

    // Toca cuarenta paradas a la vez: solo queda una
    const rides = await Promise.allSettled(Array.from({ length: 40 }, (_, i) => phones[i % 4].saveRide("week", { route: "ruta1", stop: `Parada ${i}`, days: [1], skip: [] }).then(() => `Parada ${i}`)));
    const saved = await server.list("bus");
    assert.deepEqual(saved.map(({ data }) => data.stop), rides.filter(({ status }) => status === "fulfilled").map(({ value }) => value));
    assert.equal(saved.length, 1);
  });

  test(`vuelta ${round}: nueve proveedores publican a la vez y no se pierde nada`, async () => {
    const site = await start(AREA_IDS);
    const vendors = await Promise.all(AREA_IDS.map(async (area) => [area, await site.vendor(area)]));
    const post = { kind: "notice", text: "", from: "2026-01-01", to: "2099-12-31", urgent: false, shift: "", stops: [] };
    await Promise.all(vendors.flatMap(([area, panel]) => [1, 2].map((n) => panel.publish(area, { ...post, title: `${area} ${n}` }))));
    const portal = await device().openPortal();
    for (const area of AREA_IDS) assert.deepEqual(portal[area].posts.map(({ title }) => title).sort(), [`${area} 1`, `${area} 2`]);
  });
}
