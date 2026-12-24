// Textos de las notificaciones push.
//
// Cualquier teléfono puede suscribirse a un tema de FCM, así que ninguna notificación lleva datos
// confidenciales: ni autor, ni título, ni contenido de un VOC, de una respuesta o de un aviso interno.
// Los temas coinciden con push/PushTopics.kt y las categorías con push/SemexNotifications.kt.

const folio = (ticketId) => ticketId.slice(0, 6).toUpperCase();

const push = (topic, channelId, title, body, priority = "high") => ({
  topic,
  notification: { title, body },
  android: { priority, notification: { channelId } },
});

const newVocMessage = (ticketId, ticket) =>
  push(
    `voc_${ticket.channelId}`,
    "voc",
    `${ticket.urgency === "CRITICAL" ? "VOC crítico" : "Nuevo VOC"} · ${ticket.channelName}`,
    `${ticket.subCategory} · Folio ${folio(ticketId)}`
  );

const replyMessage = (ticketId, comment) =>
  push(
    `respuestas_${comment.ticketAuthorId}`,
    "voc",
    "Respondieron tu VOC",
    `Folio ${folio(ticketId)}. Abre la app para leer la respuesta.`
  );

const noticeMessage = (notice) =>
  push(
    `avisos_${notice.channelId}`,
    "avisos",
    `Aviso de Administración · ${notice.channelName}`,
    "Tienes un aviso nuevo en tu Dashboard."
  );

const postMessage = (post) => push("todos", "publicaciones", post.channelName, post.title, "normal");

module.exports = { newVocMessage, replyMessage, noticeMessage, postMessage };
