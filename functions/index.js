// Notificaciones push de SEMEX. Se despliegan con deploy/desplegar.sh (requiere el plan Blaze de Firebase).

const { initializeApp } = require("firebase-admin/app");
const { getMessaging } = require("firebase-admin/messaging");
const { logger, setGlobalOptions } = require("firebase-functions/v2");
const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { newVocMessage, replyMessage, noticeMessage, postMessage } = require("./messages");

// La base que AI Studio creó para la app; igual que app/src/main/res/values/firebase_applet_config.xml
const DATABASE = "ai-studio-android-bluefact-7518fa92-3779-43b5-a740-109c0b9300d2";

initializeApp();
// Tope bajo a propósito: limita el gasto si algo se dispara
setGlobalOptions({ maxInstances: 5, memory: "256MiB" });

const notifyOnCreate = (document, buildMessage) =>
  onDocumentCreated({ document, database: DATABASE }, async (event) => {
    const data = event.data?.data();
    if (!data) return;
    const message = buildMessage(event.params.id, data);
    await getMessaging().send(message);
    logger.info("Notificación enviada", { topic: message.topic });
  });

exports.avisarNuevoVoc = notifyOnCreate("voc_tickets/{id}", newVocMessage);
exports.avisarRespuesta = notifyOnCreate("voc_tickets/{id}/comments/{commentId}", replyMessage);
exports.avisarAviso = notifyOnCreate("notices/{id}", (_id, notice) => noticeMessage(notice));
exports.avisarPublicacion = notifyOnCreate("area_posts/{id}", (_id, post) => postMessage(post));
