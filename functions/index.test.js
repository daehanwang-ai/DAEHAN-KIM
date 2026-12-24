const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

process.env.GCLOUD_PROJECT = "semex-pruebas";
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: "semex-pruebas" });

const { Messaging } = require("firebase-admin/messaging");
const sent = [];
Messaging.prototype.send = async (message) => {
  sent.push(message);
  return "projects/semex-pruebas/messages/1";
};

const functions = require("./index");
const root = path.join(__dirname, "..");

const watched = (fn) => {
  const { eventFilters, eventFilterPathPatterns } = fn.__endpoint.eventTrigger;
  return { database: eventFilters.database, document: eventFilterPathPatterns?.document ?? eventFilters.document };
};

test("todas las funciones escuchan la misma base de datos que usa la app", () => {
  const appConfig = fs.readFileSync(path.join(root, "app/src/main/res/values/firebase_applet_config.xml"), "utf8");
  const appDatabase = appConfig.match(/name="firestore_database_id"[^>]*>([^<]+)</)[1];
  const rulesDatabase = JSON.parse(fs.readFileSync(path.join(root, "firebase.json"), "utf8")).firestore[0].database;
  assert.equal(rulesDatabase, appDatabase);
  for (const fn of Object.values(functions)) assert.equal(watched(fn).database, appDatabase);
});

test("hay una función por cada evento que debe avisar", () => {
  assert.deepEqual(Object.values(functions).map((fn) => watched(fn).document).sort(), [
    "area_posts/{id}",
    "notices/{id}",
    "voc_tickets/{id}",
    "voc_tickets/{id}/comments/{commentId}",
  ]);
});

test("al crearse una respuesta se notifica al autor con el folio de su VOC", async () => {
  sent.length = 0;
  await functions.avisarRespuesta.run({
    params: { id: "abcdef123456", commentId: "c1" },
    data: { data: () => ({ ticketAuthorId: "uidAna", content: "Listo" }) },
  });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].topic, "respuestas_uidAna");
  assert.ok(sent[0].notification.body.includes("ABCDEF"));
});

test("un evento sin documento no envía nada", async () => {
  sent.length = 0;
  await functions.avisarNuevoVoc.run({ params: { id: "x" }, data: undefined });
  assert.equal(sent.length, 0);
});
