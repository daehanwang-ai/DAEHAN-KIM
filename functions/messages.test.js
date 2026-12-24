const { test } = require("node:test");
const assert = require("node:assert/strict");
const { newVocMessage, replyMessage, noticeMessage, postMessage } = require("./messages");

const ticket = {
  channelId: "commuter_bus",
  channelName: "Transporte de personal",
  subCategory: "Rutas/Horarios",
  title: "El operador maneja hablando por teléfono",
  content: "Detalle confidencial",
  urgency: "NORMAL",
  authorName: "Ana López",
  authorEmail: "ana@correo.com",
  userId: "uidAna",
};

test("un VOC nuevo avisa solo a los responsables de su área", () => {
  const message = newVocMessage("abcdef123456", ticket);
  assert.equal(message.topic, "voc_commuter_bus");
  assert.equal(message.notification.title, "Nuevo VOC · Transporte de personal");
  assert.equal(message.notification.body, "Rutas/Horarios · Folio ABCDEF");
  assert.equal(message.android.notification.channelId, "voc");
});

test("un VOC crítico se distingue y llega con prioridad alta", () => {
  const message = newVocMessage("abcdef123456", { ...ticket, urgency: "CRITICAL" });
  assert.equal(message.notification.title, "VOC crítico · Transporte de personal");
  assert.equal(message.android.priority, "high");
});

test("la notificación de un VOC nunca lleva autor, título ni detalle", () => {
  const text = JSON.stringify(newVocMessage("abcdef123456", ticket));
  for (const secret of ["Ana", "ana@correo.com", "uidAna", "teléfono", "confidencial"]) {
    assert.ok(!text.includes(secret), `no debe incluir "${secret}"`);
  }
});

test("la respuesta llega solo al autor del VOC, sin mostrar el contenido", () => {
  const message = replyMessage("abcdef123456", {
    ticketAuthorId: "uidAna",
    content: "Ya hablamos con el operador.",
    authorName: "Coordinación",
  });
  assert.equal(message.topic, "respuestas_uidAna");
  assert.equal(message.notification.title, "Respondieron tu VOC");
  assert.ok(message.notification.body.includes("Folio ABCDEF"));
  assert.ok(!JSON.stringify(message).includes("operador"));
});

test("un aviso llega a los responsables del área sin revelar su contenido", () => {
  const message = noticeMessage({
    channelId: "cafeteria",
    channelName: "Comedor",
    title: "Penalización por retraso",
    body: "Detalle interno",
  });
  assert.equal(message.topic, "avisos_cafeteria");
  assert.equal(message.android.notification.channelId, "avisos");
  assert.ok(!JSON.stringify(message).includes("Penalización"));
});

test("una publicación llega a todos los colaboradores con su título", () => {
  const message = postMessage({ channelName: "Comedor", title: "Menú de la semana", hasImage: true });
  assert.equal(message.topic, "todos");
  assert.equal(message.notification.title, "Comedor");
  assert.equal(message.notification.body, "Menú de la semana");
  assert.equal(message.android.notification.channelId, "publicaciones");
});
