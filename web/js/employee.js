// Pantallas del colaborador: inicio, áreas, nuevo VOC y respuestas.
import { html, useEffect, useState } from "../vendor/preact-htm.js";
import * as backend from "./backend.js";
import {
  addDays, administers, CAFETERIA, canRateMenu, currentMeal, dayKey, dayTitle, folio, isLimitUsed, isOpen, isUnanswered, MEAL, MSG, shortDate,
  URGENCY, validateVoc,
} from "./logic.js";
import { MenuDialog, PostDialog } from "./editors.js";
import { compress, VOC_PHOTO_PX } from "./photo.js";
import {
  Await, Chips, ConfirmDialog, Dialog, DocumentLink, Empty, errorMessage, Field, Icon, Loading, Photo, Problem, Stars, StatusBadge,
  toast, UrgencyBadge, useAction, useLive,
} from "./ui.js";

const accent = (channel) => ({ "--accent": channel.accentHex });
const newest = (tickets) => [...tickets].sort((a, b) => b.updatedAt - a.updatedAt);

export const BackLink = ({ href, children }) => html`<a class="back" href=${href}><${Icon} name="back" />${children}</a>`;

export const Kpis = ({ items }) => html`<dl class="kpis">
  ${items.map(([label, value, note]) => html`<div key=${label}><dt>${label}</dt><dd>${value}${note && html`<small>${note}</small>`}</dd></div>`)}
</dl>`;

// ---------------------------------------------------------------- Inicio
export function HomeScreen({ user, profile, now, channels, posts, menus, mine, managed, unread, activeChannels }) {
  const today = dayKey(now);
  const todayMenus = (menus.data ?? []).filter((menu) => menu.dateLabel === today);
  // Si el comedor solo subió su menú en imagen, se ofrece aquí y no se repite en la lista
  const menuPost = todayMenus.length ? null : (posts.data ?? []).find((post) => post.channelId === CAFETERIA);
  const latest = (posts.data ?? []).filter((post) => post !== menuPost && activeChannels.some((channel) => channel.id === post.channelId)).slice(0, 3);
  const replied = mine.filter((ticket) => ticket.commentCount > 0).length;
  const weekAgo = now - 7 * 86400e3;

  return html`<div class="home">
    <section class="hero">
      <img class="hero-brand" src="img/logo.webp" alt="SEMEX" width="96" height="71" />
      <h1>Hola, ${user.name.trim().split(" ")[0] || "colaborador"}</h1>
      <p>${profile.isAdmin ? "Resumen de tus áreas y acceso rápido para responder VOC." : "¿Qué quieres reportar hoy? El área responsable te responde aquí."}</p>
      ${profile.isAdmin && html`<${Kpis} items=${[
        ["Sin responder", managed.filter(isUnanswered).length],
        ["Críticos", managed.filter((ticket) => isOpen(ticket) && ticket.urgency === "CRITICAL").length],
        ["Resueltos en 7\u00a0días", managed.filter((ticket) => !isOpen(ticket) && ticket.updatedAt >= weekAgo).length],
      ]} />`}
    </section>
    ${replied > 0 && html`<a class="row highlight" href="#/respuestas">
      <${Icon} name="replies" />
      <span><strong>${unread.size === 0 ? `Ver mis respuestas (${replied})` : unread.size === 1 ? "Tienes 1 respuesta nueva" : `Tienes ${unread.size} respuestas nuevas`}</strong>
      <small>Lee la respuesta oficial del área.</small></span><${Icon} name="next" />
    </a>`}
    <section class="home-areas">
      <h2>Elige un área</h2>
      <p class="muted">Envía un VOC (1 por día) o consulta sus publicaciones.</p>
      <${Await} of=${channels}>${() => html`<div class="areas">${activeChannels.map((channel) => html`
        <a key=${channel.id} class="area" style=${accent(channel)} href=${`#/area/${channel.id}`}>
          <span class="area-icon"><${Icon} name=${channel.iconKey} /></span><strong>${channel.name}</strong><small>${channel.subtitle}</small>
          ${administers(profile, channel.id) && html`<span class="area-pending">${managed.filter((ticket) => ticket.channelId === channel.id && isOpen(ticket)).length} pendientes</span>`}
        </a>`)}</div>`}<//>
    </section>
    <div class="home-side">
      <section>
        <div class="section-head"><h2>Menú de hoy</h2><a href=${`#/area/${CAFETERIA}`}>Ver menú de la semana</a></div>
        ${menuPost
          ? html`<a class="row" href=${`#/area/${CAFETERIA}`}><${Icon} name=${menuPost.hasImage ? "image" : "document"} /><span><strong>${menuPost.title}</strong><small>${shortDate(menuPost.createdAt)}</small></span><${Icon} name="next" /></a>`
          : todayMenus.length ? html`<div class="card">${todayMenus.map((menu) => html`<${MenuItem} key=${menu.id} menu=${menu} user=${user} now=${now} />`)}</div>`
          : html`<p class="muted">El comedor aún no publica el menú de hoy.</p>`}
      </section>
      ${latest.length > 0 && html`<section>
        <h2>Publicaciones de las áreas</h2>
        <div class="stack">${latest.map((post) => html`<a key=${post.id} class="row" href=${`#/area/${post.channelId}`}>
          <${Icon} name=${post.hasImage ? "image" : "document"} /><span><strong>${post.title}</strong><small>${post.channelName}, ${shortDate(post.createdAt)}</small></span><${Icon} name="next" />
        </a>`)}</div>
      </section>`}
    </div>
  </div>`;
}

// ---------------------------------------------------------------- Área
export function AreaScreen({ id, user, profile, now, channels, posts, menus, managed, activeChannels }) {
  const [dialog, setDialog] = useState(null);
  const channel = activeChannels.find((candidate) => candidate.id === id);
  if (channels.loading) return html`<${Loading} />`;
  if (!channel) return html`<${BackLink} href="#/">Inicio<//><${Empty} title="Esta área no está disponible." />`;
  const canManage = administers(profile, channel.id);
  const isCafeteria = channel.id === CAFETERIA;
  const tickets = managed.filter((ticket) => ticket.channelId === channel.id);
  const close = () => setDialog(null);

  return html`<div class="page area-page">
    <${BackLink} href="#/">Inicio<//>
    <header class="area-head" style=${accent(channel)}>
      <span class="area-icon"><${Icon} name=${channel.iconKey} /></span>
      <div><h1>${channel.name}</h1><p>${channel.subtitle}</p></div>
    </header>
    ${canManage && html`<section class="card">
      <h2>Área a tu cargo</h2>
      <${Kpis} items=${[
        ["Pendientes", tickets.filter(isOpen).length],
        ["Sin responder", tickets.filter(isUnanswered).length],
        ["Críticos", tickets.filter((ticket) => isOpen(ticket) && ticket.urgency === "CRITICAL").length],
      ]} />
      <a class="button outline" href=${`#/bandeja/area:${channel.id}`}>Ver VOC de esta área en la bandeja</a>
    </section>`}
    <a class="button primary big" href=${`#/nuevo/${channel.id}`}><${Icon} name="voc" />Enviar VOC de esta área</a>
    <section>
      <div class="section-head"><h2>Publicaciones</h2>
        ${canManage && html`<button type="button" class="button primary" onClick=${() => setDialog({ kind: "post" })}><${Icon} name="add" />Publicar</button>`}</div>
      ${canManage && html`<p class="muted">Las ven todos los colaboradores. Se conservan las 10 más recientes.</p>`}
      <${Await} of=${posts}>${(all) => {
        const own = all.filter((post) => post.channelId === channel.id);
        return own.length === 0
          ? html`<p class="muted">${!canManage ? "Esta área todavía no tiene publicaciones."
            : isCafeteria ? "Publica aquí el menú de la semana en imagen (JPG) o un enlace a PDF."
            : "Publica aquí rutas, horarios o comunicados: imagen (JPG) o enlace a PDF."}</p>`
          : html`<div class="stack">${own.map((post) => html`<${PostCard} key=${post.id} post=${post} onDelete=${canManage && (() => setDialog({ kind: "delete", post }))} />`)}</div>`;
      }}<//>
    </section>
    ${isCafeteria && html`<${MenuSection} menus=${menus} user=${user} now=${now} canManage=${canManage} onEdit=${(menu) => setDialog({ kind: "menu", menu })} />`}
    ${dialog?.kind === "post" && html`<${PostDialog} user=${user} channel=${channel} onClose=${close} />`}
    ${dialog?.kind === "menu" && html`<${MenuDialog} user=${user} menu=${dialog.menu} now=${now} onClose=${close} />`}
    ${dialog?.kind === "delete" && html`<${DeletePostDialog} post=${dialog.post} onClose=${close} />`}
  </div>`;
}

function DeletePostDialog({ post, onClose }) {
  const { busy, problem, run } = useAction();
  const remove = async () => { if (await run(() => backend.deletePost(post), "No se pudo eliminar. Inténtalo de nuevo.")) { toast("Publicación eliminada."); onClose(); } };
  return html`<${ConfirmDialog} title="Eliminar publicación" confirm="Eliminar" busy=${busy} problem=${problem} onConfirm=${remove} onClose=${onClose}>
    ¿Eliminar "${post.title}"? Los colaboradores dejarán de verla.<//>`;
}

const images = new Map();

function PostCard({ post, onDelete }) {
  return html`<article class="card post">
    <div class="section-head"><div><h3>${post.title}</h3><small>${shortDate(post.createdAt)}</small></div>
      ${onDelete && html`<button type="button" class="icon-button danger" onClick=${onDelete}><${Icon} name="delete" label="Eliminar publicación" /></button>`}</div>
    ${post.body && html`<p class="text">${post.body}</p>`}
    ${post.hasImage && html`<${PostImage} post=${post} />`}
    <${DocumentLink} url=${post.linkUrl} />
  </article>`;
}

function PostImage({ post }) {
  const [image, setImage] = useState(images.get(post.id) ?? null);
  const [problem, setProblem] = useState(null);
  const [isOpened, setOpened] = useState(false);
  const [isZoomed, setZoomed] = useState(false);
  const load = () => {
    setProblem(null);
    backend.loadPostImage(post.id).then((loaded) => {
      if (!loaded) throw new Error("La imagen ya no está disponible.");
      images.set(post.id, loaded);
      setImage(loaded);
    }).catch((error) => setProblem(errorMessage(error, "No se cargó la imagen.")));
  };
  useEffect(() => { if (!image) load(); }, [post.id]);
  if (problem) return html`<button type="button" class="button outline" onClick=${load}>${problem} Reintentar</button>`;
  if (!image) return html`<${Loading} text="Cargando imagen..." />`;
  return html`
    <button type="button" class="photo-button" onClick=${() => setOpened(true)}><${Photo} image=${image} alt=${post.title} /></button>
    <small>Toca la imagen para ampliarla.</small>
    ${isOpened && html`<${Dialog} title=${post.title} onClose=${() => { setOpened(false); setZoomed(false); }}>
      <button type="button" class=${`viewer ${isZoomed ? "zoomed" : ""}`} aria-label=${isZoomed ? "Ajustar a la pantalla" : "Ver a tamaño completo"} onClick=${() => setZoomed(!isZoomed)}>
        <${Photo} image=${image} alt=${post.title} />
      </button>
    <//>`}`;
}

// ---------------------------------------------------------------- Menú del comedor
function MenuSection({ menus, user, now, canManage, onEdit }) {
  const [target, setTarget] = useState(null);
  const from = addDays(dayKey(now), -2);
  return html`<section>
    <div class="section-head"><h2>Menú</h2>
      ${canManage && html`<button type="button" class="button outline" onClick=${() => onEdit(null)}><${Icon} name="add" />Agregar</button>`}</div>
    <${Await} of=${menus}>${(all) => {
      const visible = all.filter((menu) => menu.dateLabel >= from);
      const days = [...new Set(visible.map((menu) => menu.dateLabel))];
      return days.length === 0
        ? html`<p class="muted">${canManage ? 'Toca "Agregar" para publicar el menú de Comida o Turno nocturno.' : "El equipo del comedor aún no publica menús para estos días."}</p>`
        : days.map((day) => html`<div key=${day} class="card menu-day"><h3>${dayTitle(day, now)}</h3>
          ${visible.filter((menu) => menu.dateLabel === day).map((menu) => html`<${MenuItem} key=${menu.id} menu=${menu} user=${user} now=${now}
            onEdit=${canManage && (() => onEdit(menu))} onDelete=${canManage && (() => setTarget(menu))} />`)}</div>`);
    }}<//>
    ${target && html`<${DeleteMenuDialog} menu=${target} onClose=${() => setTarget(null)} />`}
  </section>`;
}

function DeleteMenuDialog({ menu, onClose }) {
  const { busy, problem, run } = useAction();
  const remove = async () => { if (await run(() => backend.deleteMenu(menu.id), "No se pudo eliminar. Inténtalo de nuevo.")) { toast("Menú eliminado."); onClose(); } };
  return html`<${ConfirmDialog} title="Eliminar menú" confirm="Eliminar" busy=${busy} problem=${problem} onConfirm=${remove} onClose=${onClose}>
    ¿Seguro que deseas eliminar "${menu.mainDish}" (${menu.dateLabel})?<//>`;
}

function MenuItem({ menu, user, now, onEdit, onDelete }) {
  return html`<div class="menu-item">
    <div class="section-head"><small>${MEAL[menu.mealType] ?? MEAL.LUNCH}</small>
      <span class="menu-tools">${menu.ratingCount > 0 && html`<span class="average"><${Icon} name="star" />${(menu.ratingSum / menu.ratingCount).toFixed(1)} (${menu.ratingCount})</span>`}
      ${onEdit && html`<button type="button" class="icon-button" onClick=${onEdit}><${Icon} name="edit" label="Editar menú" /></button>`}
      ${onDelete && html`<button type="button" class="icon-button danger" onClick=${onDelete}><${Icon} name="delete" label="Eliminar menú" /></button>`}</span></div>
    <strong>${menu.mainDish}</strong>
    ${[menu.subMenu1, menu.subMenu2, menu.sideDishes].filter(Boolean).map((dish) => html`<p key=${dish}>${dish}</p>`)}
    <${MenuRating} menu=${menu} user=${user} now=${now} />
  </div>`;
}

function MenuRating({ menu, user, now }) {
  const [given, setGiven] = useState(null); // null: consultando; 0: sin calificar
  const [stars, setStars] = useState(0);
  const { busy, problem, run } = useAction();
  const isRateable = canRateMenu(menu.dateLabel, now);
  useEffect(() => { if (isRateable) backend.loadMyRating(user.uid, menu.id).then(setGiven, () => setGiven(0)); }, [menu.id, isRateable]);
  if (!isRateable) return html`<small>${menu.dateLabel > dayKey(now) ? "Podrás calificarlo el día que se sirva." : "Calificación cerrada (más de 2 días)."}</small>`;
  if (given === null) return null;
  if (given > 0) return html`<small>Calificaste con ${given} de 5.</small>`;
  const send = async () => { if (await run(() => backend.rateMenu(user.uid, menu.id, stars), "Ya habías calificado este menú.")) { setGiven(stars); toast("Gracias por calificar."); } };
  return html`<div class="rating"><small>¿Qué te pareció?</small><${Stars} label="Califica este menú" value=${stars} onChange=${setStars} disabled=${busy} />
    ${stars > 0 && html`<button type="button" class="button outline" disabled=${busy} onClick=${send}>Calificar</button>`}</div>
    <${Problem}>${problem}<//>`;
}

// ---------------------------------------------------------------- Nuevo VOC
const PLACE_EXAMPLES = {
  dormitory: "Ej. Edificio B, piso 2, cuarto 210",
  cafeteria: "Ej. Línea 2, comedor principal",
  commuter_bus: "Ej. Ruta 4, parada Centro 06:30",
};

export function ComposerScreen({ id, user, now, channels, limit, activeChannels }) {
  const [sent, setSent] = useState(null);
  const settings = useLive((data, error) => backend.watchSettings(user.uid, data, error), []);
  const channel = activeChannels.find((candidate) => candidate.id === id);
  if (sent) return html`<${SentPanel} ticketId=${sent} channel=${channel} />`;
  if (channels.loading || limit.loading || settings.loading) return html`<${Loading} />`;
  if (!channel) return html`<${BackLink} href="#/">Inicio<//><${Empty} title="Esta área no está disponible." />`;
  return html`<div class="page narrow-page">
    <${BackLink} href=${`#/area/${channel.id}`}>${channel.name}<//>
    ${isLimitUsed(limit.data, now)
      ? html`<${LimitPanel} limit=${limit.data} />`
      : html`<${ComposerForm} user=${user} channel=${channel} defaultAnonymous=${settings.data?.defaultAnonymous === true} onSent=${setSent} />`}
  </div>`;
}

const LimitPanel = ({ limit }) => html`<div class="card done">
    <${Icon} name="check" /><h1>Ya enviaste tu VOC de hoy</h1>
    <p>Folio ${folio(limit.lastTicketId)}. Puedes enviar 1 VOC por día; mañana podrás enviar otro.</p>
    <a class="button primary" href="#/respuestas">Ir a Mis respuestas</a>
  </div>
  <p class="emergency"><strong>¿Es una emergencia?</strong> No esperes: avisa de inmediato a Seguridad, al Servicio Médico de planta o a tu supervisor.</p>`;

const SentPanel = ({ ticketId, channel }) => html`<div class="page narrow-page"><div class="card done">
    <${Icon} name="check" /><h1>¡VOC enviado!</h1><p class="folio">Folio ${folio(ticketId)}</p>
    <p>Tu comentario fue recibido por ${channel.name}. Cuando el área responda, lo verás en Mis respuestas.</p>
    <a class="button primary" href="#/">Volver al inicio</a><a class="button outline" href="#/respuestas">Ir a Mis respuestas</a>
  </div></div>`;

function ComposerForm({ user, channel, defaultAnonymous, onSent }) {
  const isCafeteria = channel.id === CAFETERIA;
  const [form, setForm] = useState({
    subCategory: "", mealType: isCafeteria ? currentMeal(Date.now()) : "NONE", title: "", content: "", location: "", urgency: "NORMAL", rating: 0, anonymous: defaultAnonymous,
  });
  const [photo, setPhoto] = useState(null);
  const [isPreparing, setPreparing] = useState(false);
  const { busy, problem, run, setProblem } = useAction();
  const set = (key) => (value) => { setForm({ ...form, [key]: value }); if (problem) setProblem(null); };

  const choosePhoto = async (event) => {
    const [file] = event.target.files;
    event.target.value = "";
    if (!file) return;
    setPreparing(true);
    setProblem(null);
    try { setPhoto(await compress(file, VOC_PHOTO_PX)); } catch (error) { setProblem(error.message); }
    setPreparing(false);
  };
  const submit = async (event) => {
    event.preventDefault();
    const invalid = validateVoc(form);
    if (invalid) return setProblem(invalid);
    let ticketId;
    const isSent = await run(async () => { ticketId = await backend.submitVoc(user, channel, form, photo); },
      "No se pudo enviar. Si ya enviaste un VOC hoy, podrás enviar otro mañana.");
    return isSent && onSent(ticketId);
  };

  return html`<form class="composer" onSubmit=${submit} noValidate>
    <h1>Nuevo VOC</h1>
    <p class="muted">${channel.name}. Puedes enviar 1 VOC por día.</p>
    <fieldset><legend>1. ¿Sobre qué es?</legend>
      <${Chips} label="Tema" options=${channel.subCategories.map((name) => [name, name])} value=${form.subCategory} onChange=${set("subCategory")} />
      ${isCafeteria && html`<p class="label">Turno del comedor</p><${Chips} label="Turno del comedor" options=${[...Object.entries(MEAL), ["NONE", "No aplica"]]} value=${form.mealType} onChange=${set("mealType")} />`}
    </fieldset>
    <fieldset><legend>2. Cuéntanos el detalle</legend>
      <${Field} label="Título breve" value=${form.title} onInput=${set("title")} maxLength="100" counter="100" />
      <${Field} label="Detalle" multiline value=${form.content} onInput=${set("content")} maxLength="2000" counter="2000" placeholder="Describe qué ocurrió, cuándo y cómo podemos mejorar" />
      <${Field} label="Lugar o referencia (opcional)" value=${form.location} onInput=${set("location")} maxLength="80" placeholder=${PLACE_EXAMPLES[channel.id] ?? "Ej. Turno matutino, área de producción"} />
    </fieldset>
    <fieldset><legend>3. Urgencia</legend>
      <${Chips} label="Urgencia" options=${Object.entries(URGENCY)} value=${form.urgency} onChange=${set("urgency")} />
      ${form.urgency === "CRITICAL" && html`<p class="emergency">Si hay un riesgo inmediato de seguridad, incendio o emergencia médica, comunícate primero con Seguridad o el Servicio Médico de planta y luego envía este VOC.</p>`}
    </fieldset>
    <fieldset><legend>4. Calificación del servicio (opcional)</legend>
      <${Stars} label="Calificación del servicio" value=${form.rating} onChange=${set("rating")} />
    </fieldset>
    <fieldset><legend>5. Fotografía (opcional)</legend>
      ${photo
        ? html`<div class="preview"><${Photo} image=${photo} alt="Foto adjunta" /><button type="button" class="button outline" onClick=${() => setPhoto(null)}>Quitar foto</button></div>`
        : html`<label class="button outline file"><${Icon} name="photo" />${isPreparing ? "Preparando foto..." : "Adjuntar foto"}<input type="file" accept="image/*" disabled=${isPreparing} onChange=${choosePhoto} /></label>`}
    </fieldset>
    <label class="switch"><input type="checkbox" checked=${form.anonymous} onChange=${(event) => set("anonymous")(event.target.checked)} />
      <span><strong>Enviar como anónimo</strong><small>No guardaremos ni mostraremos tu nombre ni tu correo en el reporte. Aun así podrás ver la respuesta en Mis respuestas.</small></span></label>
    <${Problem}>${problem}<//>
    <button type="submit" class="button primary big" disabled=${busy || isPreparing}>${busy ? "Enviando..." : "Enviar VOC"}</button>
  </form>`;
}

// ---------------------------------------------------------------- Mis respuestas
const MyTicketRow = ({ ticket, isNew }) => html`<a class="row" href=${`#/voc/${ticket.id}`}>
  <span><strong>${ticket.title}</strong><small>${ticket.channelName}, folio ${folio(ticket.id)}, ${shortDate(ticket.createdAt)}</small></span>
  ${isNew && html`<span class="badge new">Nueva</span>`}<${StatusBadge} status=${ticket.status} /></a>`;

export function RepliesScreen({ tickets, mine, unread }) {
  const replied = newest(mine.filter((ticket) => ticket.commentCount > 0));
  const waiting = mine.filter((ticket) => ticket.commentCount === 0);
  return html`<div class="page narrow-page"><h1>Mis respuestas</h1>
    <${Await} of=${tickets}>${() => (mine.length === 0
      ? html`<${Empty} title="Aún no has enviado un VOC">Cuando envíes uno, aquí verás su estado y la respuesta del área.<//>`
      : html`
        <p class="muted">Solo tú puedes ver las respuestas oficiales a tus VOC.</p>
        ${replied.length > 0 && html`<section><h2>Respondidos</h2><div class="stack">${replied.map((ticket) => html`<${MyTicketRow} key=${ticket.id} ticket=${ticket} isNew=${unread.has(ticket.id)} />`)}</div></section>`}
        ${waiting.length > 0 && html`<section><h2>En espera de respuesta</h2><div class="stack">${waiting.map((ticket) => html`<${MyTicketRow} key=${ticket.id} ticket=${ticket} />`)}</div></section>`}`)}<//>
  </div>`;
}

export function TicketSummary({ ticket, showAuthor }) {
  const [photo, setPhoto] = useState(null);
  useEffect(() => { if (ticket.hasPhoto) backend.loadTicketPhoto(ticket.id).then(setPhoto, () => {}); }, [ticket.id]);
  return html`<article class="card ticket">
    <div class="badges"><${StatusBadge} status=${ticket.status} /><${UrgencyBadge} urgency=${ticket.urgency} /></div>
    <h2>${ticket.title}</h2>
    <p class="text">${ticket.content}</p>
    ${photo && html`<${Photo} image=${photo} alt="Foto del VOC" />`}
    <dl class="facts">
      <div><dt>Folio</dt><dd>${folio(ticket.id)}</dd></div>
      <div><dt>Área</dt><dd>${ticket.channelName}, ${ticket.subCategory}</dd></div>
      <div><dt>Enviado</dt><dd>${shortDate(ticket.createdAt)}</dd></div>
      ${showAuthor && html`<div><dt>Autor</dt><dd>${ticket.anonymousRequested ? "Anónimo" : ticket.authorName}</dd></div>`}
      ${ticket.locationOrMeta && html`<div><dt>Lugar</dt><dd>${ticket.locationOrMeta}</dd></div>`}
      ${MEAL[ticket.mealType] && html`<div><dt>Turno</dt><dd>${MEAL[ticket.mealType]}</dd></div>`}
      ${ticket.rating > 0 && html`<div><dt>Calificación</dt><dd>${ticket.rating} de 5</dd></div>`}
    </dl>
  </article>`;
}

export const ReplyCard = ({ comment, onDelete }) => html`<article class="reply">
  <div class="section-head"><strong>${comment.authorName}</strong><small>${shortDate(comment.createdAt)}</small></div>
  <p class="text">${comment.content}</p>
  ${onDelete && html`<button type="button" class="button quiet danger" onClick=${onDelete}>Eliminar respuesta</button>`}
</article>`;

export function MyTicketScreen({ id, tickets, mine, markSeen }) {
  const ticket = mine.find((candidate) => candidate.id === id);
  const comments = useLive((data, error) => (ticket ? backend.watchComments(id, data, error) : undefined), [Boolean(ticket), id]);
  useEffect(() => { if (ticket) markSeen(ticket); }, [ticket?.commentCount]);
  if (tickets.loading) return html`<${Loading} />`;
  if (!ticket) return html`<${BackLink} href="#/respuestas">Mis respuestas<//><${Empty} title="Este VOC ya no está disponible." />`;
  return html`<div class="page narrow-page">
    <${BackLink} href="#/respuestas">Mis respuestas<//>
    <h1>Folio ${folio(ticket.id)}</h1>
    <section><h2>Respuestas del área</h2>
      <${Await} of=${comments}>${(list) => (list.length === 0 ? html`<p class="muted">Aún no hay respuestas. Te aparecerá aquí en cuanto el área conteste.</p>`
        : list.map((comment) => html`<${ReplyCard} key=${comment.id} comment=${comment} />`))}<//>
    </section>
    <section><h2>Tu VOC enviado</h2><${TicketSummary} ticket=${ticket} /></section>
    <p class="note">¿Necesitas agregar algo? Envía un nuevo VOC y menciona el folio ${folio(ticket.id)}.</p>
  </div>`;
}
