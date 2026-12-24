// Acceso a Firebase (sesión y Firestore). Es el único archivo que conoce Firebase: las pantallas solo usan
// estas funciones. Quien decide los permisos es firestore.rules; aquí no hay nada que proteger ni ocultar.
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  connectAuthEmulator, createUserWithEmailAndPassword, getAuth, getRedirectResult, GoogleAuthProvider, onAuthStateChanged,
  sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signInWithRedirect, signOut,
  updateProfile,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  collection, connectFirestoreEmulator, doc, getDoc, getDocs, getFirestore, increment, limit, onSnapshot, orderBy, query,
  runTransaction, serverTimestamp, Timestamp, where,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { DEFAULT_CHANNELS, normalizeEmail, resolveProfile } from "./logic.js";

// La base que AI Studio creó para la app; igual que app/src/main/res/values/firebase_applet_config.xml
const DATABASE = "ai-studio-android-bluefact-7518fa92-3779-43b5-a740-109c0b9300d2";
const POSTS_KEPT_PER_AREA = 10;
const TICKET_HISTORY_DAYS = 400;

// En una computadora de desarrollo siempre se usan los emuladores, nunca los datos reales
const isLocal = ["localhost", "127.0.0.1"].includes(location.hostname);

async function loadConfig() {
  if (isLocal) return { apiKey: "demo", projectId: "demo-semex", authDomain: location.host };
  // deploy/desplegar.sh genera este archivo con los datos públicos del proyecto
  const response = await fetch("/firebase-config.json");
  if (!response.ok) throw new Error(`firebase-config.json: ${response.status}`);
  return response.json();
}

const firebase = initializeApp(await loadConfig());
const auth = getAuth(firebase);
const db = getFirestore(firebase, DATABASE);
auth.languageCode = "es";
if (isLocal) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8085);
}

// ---------------------------------------------------------------- Utilidades
/** Documento con su id y las fechas como milisegundos. */
function plain(snapshot) {
  const data = snapshot.data({ serverTimestamps: "estimate" });
  for (const [key, value] of Object.entries(data)) if (value instanceof Timestamp) data[key] = value.toMillis();
  return { id: snapshot.id, ...data };
}

const newestFirst = (a, b) => b.createdAt - a.createdAt;

/** Escritura atómica que exige conexión: si no hay internet falla, en lugar de quedar en cola. */
const write = (steps) => runTransaction(db, async (tx) => steps(tx));

const watchList = (source, onData, onError) =>
  onSnapshot(source, (snapshot) => onData(snapshot.docs.map(plain)), onError);

/** Une varias consultas en una sola lista; avisa cuando todas respondieron. */
function watchMerged(sources, onData, onError) {
  const parts = sources.map(() => null);
  const stops = sources.map((source, index) => watchList(source, (rows) => {
    parts[index] = rows;
    if (parts.every(Boolean)) onData([...new Map(parts.flat().map((row) => [row.id, row])).values()]);
  }, onError));
  return () => stops.forEach((stop) => stop());
}

// ---------------------------------------------------------------- Sesión
let isRegistering = false;
let announceUser = () => {};

const toUser = (user) => user && {
  uid: user.uid,
  email: user.email ?? "",
  name: user.displayName ?? "",
  emailVerified: user.emailVerified,
};

export function watchUser(onChange) {
  announceUser = () => onChange(toUser(auth.currentUser));
  return onAuthStateChanged(auth, () => { if (!isRegistering) announceUser(); });
}

export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  // Instalada en la pantalla de inicio (iPhone) no hay ventanas emergentes
  if (navigator.standalone || matchMedia("(display-mode: standalone)").matches) return signInWithRedirect(auth, provider);
  try {
    await signInWithPopup(auth, provider);
  } catch (error) {
    if (["auth/popup-closed-by-user", "auth/cancelled-popup-request"].includes(error.code)) return;
    if (["auth/popup-blocked", "auth/operation-not-supported-in-this-environment"].includes(error.code)) {
      return signInWithRedirect(auth, provider);
    }
    throw error;
  }
}

/** Falla con el error de Google si la persona vuelve de un inicio de sesión rechazado. */
export const finishRedirect = () => getRedirectResult(auth);

export const signInWithEmail = (email, password) => signInWithEmailAndPassword(auth, email.trim(), password);

/** El nombre se guarda antes de mostrar la app; si no, el primer VOC saldría sin él. */
export async function register(name, email, password) {
  isRegistering = true;
  try {
    const { user } = await createUserWithEmailAndPassword(auth, email.trim(), password);
    await updateProfile(user, { displayName: name.trim().slice(0, 80) }).catch(() => {});
  } finally {
    isRegistering = false;
    announceUser();
  }
}

export const resetPassword = (email) => sendPasswordResetEmail(auth, email.trim());
export const sendVerification = () => sendEmailVerification(auth.currentUser);

/** Vuelve a leer la cuenta (correo ya verificado) y renueva el permiso que revisan las reglas. */
export async function refreshSession() {
  await auth.currentUser.reload();
  await auth.currentUser.getIdToken(true);
  return auth.currentUser.emailVerified;
}

export const leave = () => signOut(auth);

// ---------------------------------------------------------------- Código de acceso y permisos
export function watchEnrollment(uid, onData, onError) {
  let config = null;
  let member = null;
  const emit = () => {
    if (config && member) onData({ required: config.enrollmentRequired === true, since: config.enrollmentSince, joinedAt: member.joinedAt });
  };
  const watch = (reference, assign) =>
    onSnapshot(reference, (snapshot) => { assign(snapshot.exists() ? plain(snapshot) : {}); emit(); }, onError);
  const stops = [
    watch(doc(db, "config/public"), (data) => { config = data; }),
    watch(doc(db, "members", uid), (data) => { member = data; }),
  ];
  return () => stops.forEach((stop) => stop());
}

export const join = (uid, code) =>
  write((tx) => tx.set(doc(db, "members", uid), { userId: uid, code, joinedAt: serverTimestamp() }));

export function watchProfile(user, onData) {
  let coMasters;
  let admin;
  const emit = () => { if (coMasters !== undefined && admin !== undefined) onData(resolveProfile(user, coMasters, admin)); };
  const stops = [
    // Solo un Master puede leer esta lista: si el servidor la niega, no lo es
    onSnapshot(doc(db, "config/access"), (snapshot) => { coMasters = snapshot.data()?.masterEmails ?? []; emit(); }, () => { coMasters = null; emit(); }),
    onSnapshot(doc(db, "admins", normalizeEmail(user.email) || "-"), (snapshot) => { admin = snapshot.data() ?? null; emit(); }, () => { admin = null; emit(); }),
  ];
  return () => stops.forEach((stop) => stop());
}

export const watchAccessCode = (onData, onError) =>
  onSnapshot(doc(db, "config/enrollment"), (snapshot) => onData(snapshot.data()?.code ?? null), onError);

const publicConfig = (uid, enrollmentRequired) =>
  ({ enrollmentRequired, enrollmentSince: serverTimestamp(), updatedBy: uid });

export const saveAccessCode = (uid, code) => write((tx) => {
  tx.set(doc(db, "config/enrollment"), { code, updatedBy: uid, updatedAt: serverTimestamp() });
  tx.set(doc(db, "config/public"), publicConfig(uid, true));
});

export const disableAccessCode = (uid) => write((tx) => {
  tx.delete(doc(db, "config/enrollment"));
  tx.set(doc(db, "config/public"), publicConfig(uid, false));
});

export const watchAdmins = (onData, onError) =>
  watchList(collection(db, "admins"), (rows) => onData(rows.sort((a, b) => a.email.localeCompare(b.email))), onError);

export function saveAdmin(uid, { email, displayName, channelIds, active }, isNew) {
  const reference = doc(db, "admins", normalizeEmail(email));
  const fields = { displayName: displayName.trim(), channelIds, active, updatedAt: serverTimestamp() };
  return write((tx) => (isNew
    ? tx.set(reference, { ...fields, email: normalizeEmail(email), createdBy: uid, createdAt: serverTimestamp() })
    : tx.update(reference, fields)));
}

export const deleteAdmin = (email) => write((tx) => tx.delete(doc(db, "admins", email)));

// ---------------------------------------------------------------- Áreas
export function watchChannels(profile, onData, onError) {
  const channels = collection(db, "channels");
  return watchList(profile.isMaster ? channels : query(channels, where("active", "==", true)),
    (rows) => onData(rows.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))), onError);
}

/** Primera vez: crea las áreas base, igual que la app Android. */
export async function seedChannels(uid) {
  const marker = doc(db, "system_meta/bootstrap");
  if ((await getDoc(marker)).data()?.channelsSeeded) return;
  const stamps = { createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
  await write((tx) => {
    for (const channel of DEFAULT_CHANNELS) {
      tx.set(doc(db, "channels", channel.code), { ...channel, createdBy: uid, builtIn: true, active: true, ...stamps });
    }
    tx.set(marker, { channelsSeeded: true, updatedBy: uid, updatedAt: serverTimestamp() });
  });
}

// ---------------------------------------------------------------- VOC
export const watchDailyLimit = (uid, onData, onError) =>
  onSnapshot(doc(db, "voc_limits", uid), (snapshot) => onData(snapshot.exists() ? plain(snapshot) : null), onError);

export async function submitVoc(user, channel, form, photo) {
  const ticket = doc(collection(db, "voc_tickets"));
  const stamps = { createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
  await write((tx) => {
    tx.set(ticket, {
      userId: user.uid,
      channelId: channel.id,
      channelName: channel.name.trim().slice(0, 40),
      subCategory: form.subCategory,
      title: form.title.trim(),
      content: form.content.trim(),
      locationOrMeta: form.location.trim(),
      mealType: form.mealType,
      rating: form.rating,
      urgency: form.urgency,
      status: "SUBMITTED",
      anonymousRequested: form.anonymous,
      authorName: form.anonymous ? "Anónimo" : user.name.trim().slice(0, 80) || "Colaborador",
      authorEmail: form.anonymous ? "" : normalizeEmail(user.email),
      managerName: channel.managerName.trim().slice(0, 60),
      managerEmail: normalizeEmail(channel.managerEmail),
      emailNotified: false,
      commentCount: 0,
      hasPhoto: Boolean(photo),
      ...stamps,
    });
    // El registro del límite diario va en la misma operación: lo exige firestore.rules
    tx.set(doc(db, "voc_limits", user.uid), { userId: user.uid, lastTicketId: ticket.id, lastVocAt: serverTimestamp() });
    if (photo) tx.set(doc(ticket, "attachments/photo"), { userId: user.uid, ...photo, createdAt: serverTimestamp() });
  });
  return ticket.id;
}

export function watchTickets(uid, profile, onData, onError) {
  const tickets = collection(db, "voc_tickets");
  const own = query(tickets, where("userId", "==", uid));
  const sources = profile.isMaster
    ? [query(tickets, where("createdAt", ">=", Timestamp.fromMillis(Date.now() - TICKET_HISTORY_DAYS * 86400e3)))]
    : [own, ...profile.channelIds.map((id) => query(tickets, where("channelId", "==", id)))];
  return watchMerged(sources, (rows) => onData(rows.sort(newestFirst)), onError);
}

export const watchComments = (ticketId, onData, onError) =>
  watchList(collection(db, "voc_tickets", ticketId, "comments"), (rows) => onData(rows.sort((a, b) => a.createdAt - b.createdAt)), onError);

export async function loadTicketPhoto(ticketId) {
  return (await getDoc(doc(db, "voc_tickets", ticketId, "attachments/photo"))).data() ?? null;
}

export const setStatus = (ticketId, status) =>
  write((tx) => tx.update(doc(db, "voc_tickets", ticketId), { status, updatedAt: serverTimestamp() }));

export async function reply(user, profile, ticket, content, resolveAfter) {
  const reference = doc(db, "voc_tickets", ticket.id);
  await runTransaction(db, async (tx) => {
    const current = (await tx.get(reference)).data();
    tx.set(doc(collection(reference, "comments")), {
      userId: user.uid,
      ticketId: ticket.id,
      ticketAuthorId: current.userId,
      channelId: current.channelId,
      authorName: user.name.trim().slice(0, 80) || profile.title,
      authorRole: profile.isMaster ? "MASTER" : "MANAGER",
      content: content.trim(),
      managerEmail: current.managerEmail,
      emailNotified: false,
      createdAt: serverTimestamp(),
    });
    tx.update(reference, {
      commentCount: current.commentCount + 1,
      updatedAt: serverTimestamp(),
      ...(current.firstReplyAt ? {} : { firstReplyAt: serverTimestamp() }),
    });
  });
  // Aparte: las reglas no permiten cambiar el contador y el estado en la misma escritura
  if (resolveAfter && ticket.status !== "RESOLVED") await setStatus(ticket.id, "RESOLVED");
}

export function deleteReply(ticketId, commentId) {
  const reference = doc(db, "voc_tickets", ticketId);
  return runTransaction(db, async (tx) => {
    const { commentCount } = (await tx.get(reference)).data();
    tx.delete(doc(reference, "comments", commentId));
    if (commentCount > 0) tx.update(reference, { commentCount: commentCount - 1, updatedAt: serverTimestamp() });
  });
}

const settingsOf = (uid) => doc(db, "users", uid, "settings/workspace");
export const watchSettings = (uid, onData, onError) =>
  onSnapshot(settingsOf(uid), (snapshot) => onData({ defaultAnonymous: snapshot.data()?.defaultAnonymous === true }), onError);
export const saveDefaultAnonymous = (uid, defaultAnonymous) => runTransaction(db, async (tx) => {
  const current = await tx.get(settingsOf(uid));
  const fields = { defaultAnonymous, updatedAt: serverTimestamp() };
  if (current.exists()) tx.update(settingsOf(uid), fields);
  else tx.set(settingsOf(uid), { userId: uid, autoOpenEmailOnSubmit: false, ...fields });
});

// ---------------------------------------------------------------- Menú del comedor
/** [live] = false para empleados: con escucha en vivo, cada calificación volvería a descargar el menú a todos. */
export function watchMenus(from, to, live, onData, onError) {
  const source = query(collection(db, "cafeteria_menus"), where("dateLabel", ">=", from), where("dateLabel", "<=", to));
  const publish = (rows) => onData(rows.sort((a, b) => a.dateLabel.localeCompare(b.dateLabel) || b.mealType.localeCompare(a.mealType)));
  if (live) return watchList(source, publish, onError);
  let isActive = true;
  getDocs(source).then((snapshot) => isActive && publish(snapshot.docs.map(plain)), (error) => isActive && onError(error));
  return () => { isActive = false; };
}

export function saveMenu(uid, id, { dateLabel, mealType, mainDish, subMenu1, subMenu2, sideDishes }) {
  const fields = {
    dateLabel, mealType, mainDish: mainDish.trim(), subMenu1: subMenu1.trim(), subMenu2: subMenu2.trim(),
    sideDishes: sideDishes.trim(), updatedAt: serverTimestamp(),
  };
  return write((tx) => (id
    ? tx.update(doc(db, "cafeteria_menus", id), fields)
    : tx.set(doc(collection(db, "cafeteria_menus")), {
      ...fields, userId: uid, visibility: "company", ratingSum: 0, ratingCount: 0, createdAt: serverTimestamp(),
    })));
}

export const deleteMenu = (id) => write((tx) => tx.delete(doc(db, "cafeteria_menus", id)));

export async function loadMyRating(uid, menuId) {
  return (await getDoc(doc(db, "cafeteria_menus", menuId, "ratings", uid))).data()?.stars ?? 0;
}

export const rateMenu = (uid, menuId, stars) => write((tx) => {
  const menu = doc(db, "cafeteria_menus", menuId);
  tx.set(doc(menu, "ratings", uid), { userId: uid, stars, createdAt: serverTimestamp() });
  tx.update(menu, { ratingSum: increment(stars), ratingCount: increment(1), updatedAt: serverTimestamp() });
});

// ---------------------------------------------------------------- Publicaciones de las áreas
const posts = () => collection(db, "area_posts");

export const watchPosts = (onData, onError) =>
  watchList(query(posts(), orderBy("createdAt", "desc"), limit(100)), onData, onError);

export async function loadPostImage(postId) {
  return (await getDoc(doc(posts(), postId, "attachments/image"))).data() ?? null;
}

export const deletePost = (post) => write((tx) => {
  if (post.hasImage) tx.delete(doc(posts(), post.id, "attachments/image"));
  tx.delete(doc(posts(), post.id));
});

export async function publishPost(user, channel, { title, body, linkUrl }, image) {
  const post = doc(posts());
  await write((tx) => {
    tx.set(post, {
      channelId: channel.id,
      channelName: channel.name.trim().slice(0, 40),
      title: title.trim(),
      body: body.trim(),
      linkUrl: linkUrl.trim(),
      hasImage: Boolean(image),
      createdBy: user.uid,
      authorName: user.name.trim().slice(0, 80) || channel.name,
      createdAt: serverTimestamp(),
    });
    if (image) tx.set(doc(post, "attachments/image"), { ...image, createdBy: user.uid, createdAt: serverTimestamp() });
  });
  // La publicación ya quedó hecha; si la limpieza falla, se repite en la siguiente
  await removeOldPosts(channel.id).catch(() => {});
}

async function removeOldPosts(channelId) {
  const { docs } = await getDocs(query(posts(), where("channelId", "==", channelId)));
  for (const old of docs.map(plain).sort(newestFirst).slice(POSTS_KEPT_PER_AREA)) await deletePost(old);
}

// ---------------------------------------------------------------- Avisos a responsables
export function watchNotices(profile, onData, onError) {
  const notices = collection(db, "notices");
  // Una consulta por área: así las reglas pueden comprobar que cada área es suya
  return watchMerged(profile.isMaster ? [notices] : profile.channelIds.map((id) => query(notices, where("channelId", "==", id))), onData, onError);
}

export async function publishNotice(user, channels, { title, body, linkUrl }) {
  const groupId = doc(collection(db, "notices")).id;
  // Un documento por área y por operación: las reglas limitan las consultas de permisos por operación
  for (const channel of channels) {
    await write((tx) => tx.set(doc(collection(db, "notices")), {
      groupId,
      channelId: channel.id,
      channelName: channel.name.trim().slice(0, 40),
      title: title.trim(),
      body: body.trim(),
      linkUrl: linkUrl.trim(),
      createdBy: user.uid,
      authorName: user.name.trim().slice(0, 80) || "Administración",
      createdAt: serverTimestamp(),
    }));
  }
}

export async function deleteNotices(ids) {
  for (const id of ids) await write((tx) => tx.delete(doc(db, "notices", id)));
}
