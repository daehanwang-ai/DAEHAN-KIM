// Página de un área para el empleado: menú o rutas, estrellas, VOC y ánimo.
import { html, useEffect, useState } from "./html.js";
import { api } from "./api.js";
import { compressImage } from "./files.js";
import {
  AREAS, CHEERS, findRoutes, folio, isLive, likelyOption, LIMITS, rangeTitle, ratingProblem, routeName, routeTimes, STAR_WORDS, vocProblem,
} from "./logic.js";
import { Arrival, Dishes, LiveBoard, Materials, readStop, Remind, routeState, StateBadge, useNow, writeStop } from "./live.js";
import { LoginSheet } from "./identity.js";
import { areaOf, leave, loadMine, sentToday, useStore, watchVoc } from "./store.js";
import { Translate } from "./traducir.js";
import { Choices, Dialog, Empty, Field, Icon, ProblemText, saveFile, ShareLink, Stars, StarRow, Title, useAction, useBlobUrl, Viewer } from "./ui.js";
import { Ack, Poll, RideReport } from "./votes.js";

/** [place]: lugar que trae el QR. [search] y [topic]: lo que se eligió en el buscador del inicio. */
export function AreaPage({ id, place = "", search = "", topic = "" }) {
  const { today } = useStore();
  const area = areaOf(id);
  const [sheet, setSheet] = useState(topic && { kind: "voc", topic }); // { kind: "rate" | "voc" | "cheer", stars, topic, text }
  const rated = sentToday("rate", id);
  const live = area.posts.filter((post) => isLive(post, today));
  const close = () => setSheet(null);

  return html`<div class="area-page" style=${{ "--area": area.color }}>
    <header class="area-band"><a class="icon-button" href="#/"><${Icon} name="back" label="Volver al inicio" /></a><${Icon} name=${area.icon} /><div><${Title}>${area.name}<//><p>${AREAS[id].hint}</p></div></header>

    <${PostList} area=${area} title="Avisos" posts=${live.filter((post) => post.kind === "notice")} />
    <${PostList} area=${area} title="Encuestas" posts=${live.filter((post) => post.kind === "poll")} />

    <${LiveBoard} area=${area} place=${place} />

    <section class="rate-box" aria-label="Calificar">
      ${rated
        ? html`<h2>Hoy calificaste ${rated.stars} de 5</h2><${StarRow} value=${rated.stars} /><p class="hint">Gracias. Podrás calificar de nuevo mañana.</p>`
        : html`<h2>${area.question}</h2><${Stars} value=${0} onChange=${(stars) => setSheet({ kind: "rate", stars })} /><p class="hint">Una calificación por persona al día.</p>`}
    </section>

    <section class="actions">
      <button type="button" class="action" onClick=${() => setSheet({ kind: "voc" })}><${Icon} name="report" /><span><strong>Reportar o sugerir (VOC)</strong><small>${sentToday("voc") ? "Ya enviaste tu VOC de hoy" : "Te responden en Mis envíos"}</small></span><${Icon} name="next" /></button>
      <button type="button" class="action" onClick=${() => setSheet({ kind: "cheer" })}><${Icon} name="heart" /><span><strong>Mandar ánimo al equipo</strong><small>${sentToday("cheer", id) ? "Ya enviaste tu mensaje de hoy" : "Un mensaje al día"}</small></span><${Icon} name="next" /></button>
      ${area.phone && html`<a class="action" href=${`tel:${area.phone.replace(/[^\d+]/g, "")}`}><${Icon} name="phone" /><span><strong>Llamar</strong><small>${area.phone}</small></span><${Icon} name="next" /></a>`}
    </section>

    ${id === "comedor" && html`<${Dishes} area=${area} />`}
    ${id === "mro" && html`<${Materials} first=${search} onAsk=${(item) => setSheet({ kind: "voc", topic: "solicitud", text: `Solicito ${item.name} (${item.code}). Cantidad: ` })} />`}
    <${Posts} area=${area} posts=${live} search=${search} />
    ${area.wall.length > 0 && html`<section class="wall"><h2>Mensajes para el equipo</h2><ul>${area.wall.map((cheer) => html`<li key=${cheer.id}>${cheer.text}</li>`)}</ul></section>`}

    ${sheet && !api.me() ? html`<${LoginSheet} onClose=${close} />` : html`<${Sheet} area=${area} place=${place} sheet=${sheet} setSheet=${setSheet} onClose=${close} />`}
  </div>`;
}
const Sheet = ({ area, place, sheet, setSheet, onClose: close }) => html`
    ${sheet?.kind === "rate" && html`<${RateSheet} area=${area} stars=${sheet.stars} onVoc=${() => setSheet({ kind: "voc" })} onClose=${close} />`}
    ${sheet?.kind === "voc" && html`<${VocSheet} area=${area} place=${place} first=${sheet} onClose=${close} />`}
    ${sheet?.kind === "cheer" && html`<${CheerSheet} area=${area} onClose=${close} />`}`;

// ---------------------------------------------------------------- Lo que publica el proveedor
const PostList = ({ area, title, posts }) => (posts.length ? html`<section class="posts"><h2>${title}</h2>${posts.map((post) => html`<${Post} key=${post.id} area=${area} post=${post} />`)}</section>` : null);
function Posts({ area, posts, search }) {
  const menus = posts.filter((post) => post.kind === "menu").sort((a, b) => (a.from < b.from ? -1 : 1));
  const routes = posts.filter((post) => post.kind === "route");
  return html`
    <${PostList} area=${area} title="Objetos encontrados" posts=${posts.filter((post) => post.kind === "found")} />
    <${PostList} area=${area} title="Documentos" posts=${posts.filter((post) => post.kind === "doc")} />
    ${area.id === "comedor" && html`<section class="posts"><h2>Menú</h2>${menus.length ? menus.map((post) => html`<${Post} key=${post.id} area=${area} post=${post} />`) : html`<${Empty} title="Todavía no hay menú publicado">Aparecerá aquí en cuanto el comedor lo suba.<//>`}</section>`}
    ${area.id === "transporte" && html`<${Routes} area=${area} posts=${routes} first=${search} />`}`;
}

function Post({ area, post }) {
  return html`<article class=${`post ${post.urgent ? "urgent" : ""}`}>
    <h3>${post.urgent && html`<${Icon} name="warning" label="Urgente" />`}${post.title}</h3>
    ${post.kind === "menu" && html`<p class="hint">${rangeTitle(post.from, post.to)}</p>`}
    ${post.text && html`<p class="text">${post.text}</p>`}<${Translate} text=${[post.title, post.text, ...post.options].filter(Boolean).join("\n")} />
    <${Attachments} post=${post} />
    ${post.kind === "poll" && html`<${Poll} area=${area} post=${post} />`}${post.kind === "notice" && post.ack && html`<${Ack} area=${area} post=${post} />`}
    <${ShareLink} title=${post.title} hash=${`#/a/${area.id}`} />
  </article>`;
}

function Attachments({ post }) {
  const { busy, problem, run } = useAction();
  const [isOpen, setOpen] = useState(false);
  const [urls, setUrls] = useState({});
  if (!post.pages.length && !post.pdf) return null;
  const download = () => run(async () => {
    const parts = await Promise.all(post.pdf.ids.map((id) => api.readFile(id)));
    saveFile(new Blob(parts, { type: "application/pdf" }), post.pdf.name);
  }, "No se pudo descargar el PDF.");
  return html`<div class="attachments">
    ${post.pages.map((page, i) => html`<${PageImage} key=${page.id} page=${page} alt=${`${post.title}, página ${i + 1}`} onReady=${(url) => setUrls((old) => ({ ...old, [page.id]: url }))} onOpen=${() => setOpen(true)} />`)}
    ${post.pdf && html`<button type="button" class="button outline" disabled=${busy} onClick=${download}><${Icon} name="pdf" />${busy ? "Descargando" : "Descargar PDF"}</button>`}
    <${ProblemText}>${problem}<//>
    ${isOpen && html`<${Viewer} title=${post.title} urls=${post.pages.map((page) => urls[page.id]).filter(Boolean)} onClose=${() => setOpen(false)} />`}
  </div>`;
}
function PageImage({ page, alt, onReady, onOpen }) {
  const { url, error } = useBlobUrl(() => api.readFile(page.id), [page.id]);
  useEffect(() => { if (url) onReady(url); }, [url]);
  if (error) return html`<p class="hint">No se pudo cargar la imagen. Revisa tu conexión y vuelve a abrir la página.</p>`;
  return html`<button type="button" class="page-image" style=${{ aspectRatio: `${page.w} / ${page.h}` }} disabled=${!url} onClick=${onOpen}>${url && html`<img src=${url} alt=${alt} />`}</button>`;
}

const PINNED = "semex-ruta";
const readPinned = () => { try { return localStorage.getItem(PINNED); } catch { return null; } };
function Routes({ area, posts, first }) {
  const [search, setSearch] = useState(first);
  const [pinned, setPinned] = useState(readPinned);
  const [mine, setMine] = useState(readStop); // parada de la persona
  const pin = (name) => {
    const next = name === pinned ? null : name;
    try { if (next) localStorage.setItem(PINNED, next); else localStorage.removeItem(PINNED); } catch { /* solo dura mientras la página está abierta */ }
    setPinned(next);
  };
  const chooseStop = (route, stop) => {
    const next = mine?.route === route && mine.stop === stop ? null : { route, stop };
    writeStop(next);
    setMine(next);
    if (next && pinned !== route) pin(route);
  };
  const found = findRoutes(posts, search).sort((a, b) => (routeName(b) === pinned) - (routeName(a) === pinned) || routeName(a).localeCompare(routeName(b), "es", { numeric: true }));
  return html`<section class="posts"><h2>Rutas y horarios</h2>
    ${(posts.length > 3 || first) && html`<label class="search"><${Icon} name="search" /><input type="search" placeholder="Busca tu parada o colonia" aria-label="Busca tu parada o colonia" value=${search} onInput=${(event) => setSearch(event.target.value)} /></label>`}
    ${!posts.length && html`<${Empty} title="Todavía no hay rutas publicadas">Aparecerán aquí en cuanto transporte las suba.<//>`}
    ${posts.length > 0 && !found.length && html`<${Empty} title="Ninguna ruta pasa por ahí">Prueba con otra colonia o avenida.<//>`}
    ${found.map((post) => html`<${Route} key=${post.id} area=${area} post=${post} stop=${mine?.route === routeName(post) ? mine.stop : null} onStop=${(stop) => chooseStop(routeName(post), stop)} isPinned=${routeName(post) === pinned} isOpen=${routeName(post) === pinned || (search !== "" && found.length === 1)} onPin=${() => pin(routeName(post))} />`)}
  </section>`;
}
function Route({ area, post, stop: mine, onStop, isPinned, isOpen, onPin }) {
  const { today } = useStore();
  const [open, setOpen] = useState(isOpen);
  const state = routeState(area, post, useNow());
  useEffect(() => { if (isOpen) setOpen(true); }, [isOpen]);
  return html`<article class="post route">
    <h3><button type="button" class="route-head" aria-expanded=${open ? "true" : "false"} onClick=${() => setOpen(!open)}>
      <span><strong>${post.title}</strong><small>${routeTimes(post) || "Ver detalles"}</small>${(state || isPinned) && html`<span class="meta">${state && html`<${StateBadge} state=${state} />`}${isPinned && html`<span class="badge">Mi ruta</span>`}</span>`}</span><${Icon} name="next" /></button></h3>
    ${open && html`<div class="route-body">
      ${post.text && html`<p class="text">${post.text}</p>`}
      ${post.stops.length > 0 && html`${mine ? html`<${Arrival} area=${area} post=${post} stop=${mine} /><p class="hint">Según el horario y lo que reporta transporte; no es GPS.</p><${Remind} post=${post} stop=${mine} />` : html`<p class="hint">Toca tu parada para ver cuánto falta para tu camión.</p>`}
        <ol class="line">${post.stops.map((stop, i) => html`<li key=${i}><time>${stop.time}</time><button type="button" class="stop" aria-pressed=${stop.name === mine ? "true" : "false"} onClick=${() => onStop(stop.name)}>${stop.name}</button></li>`)}</ol>`}
      <${RideReport} area=${area} post=${post} today=${today} />
      <${Attachments} post=${post} />
      <div class="buttons"><button type="button" class="link" onClick=${onPin}>${isPinned ? "Dejar de mostrar primero" : "Mostrar siempre primero (mi ruta)"}</button><${ShareLink} title=${routeName(post)} hash=${`#/a/${area.id}?q=${encodeURIComponent(post.title)}`} /></div>
    </div>`}
  </article>`;
}

// ---------------------------------------------------------------- Envíos
/** Envía y muestra el resultado. Si la cuenta ya no vale, regresa a la entrada. */
function useSend(send) {
  const action = useAction();
  const [step, setStep] = useState("form"); // form o done
  const submit = async () => {
    const error = await action.run(send);
    if (!error) {
      setStep("done");
      return loadMine();
    }
    if (error.code === "used") loadMine();
    if (error.code === "stale") leave(true);
    return undefined;
  };
  return { ...action, step, submit };
}
const Done = ({ title, children, onClose }) => html`<div class="done" role="status"><${Icon} name="check" /><h3>${title}</h3>${children}<button type="button" class="button" onClick=${onClose}>Listo</button></div>`;

function RateSheet({ area, stars: first, onVoc, onClose }) {
  const [stars, setStars] = useState(first);
  const [option, setOption] = useState(() => likelyOption(area.id, api.serverNow()));
  const [menu, setMenu] = useState("");
  const [aspect, setAspect] = useState("");
  const [comment, setComment] = useState("");
  const { step, submit, busy, problem, setProblem } = useSend(() => api.sendRating(area.id, { stars, option, menu, aspect, comment }));
  const send = (event) => {
    event.preventDefault();
    const missing = ratingProblem(area.id, { stars, option, aspect, comment });
    if (missing) setProblem(missing); else submit();
  };
  return html`<${Dialog} title=${`Calificar ${area.name}`} onClose=${onClose}>
    ${step === "done" && html`<${Done} title="Tu calificación quedó guardada" onClose=${onClose}>
      ${stars <= 2 && !sentToday("voc") ? html`<p>Si quieres una respuesta, cuéntanos qué pasó en un VOC.</p><button type="button" class="button outline" onClick=${onVoc}>Enviar un VOC</button>` : html`<p>Gracias por tomarte el tiempo.</p>`}<//>`}
    ${step === "form" && html`<form class="stack" onSubmit=${send} novalidate style=${{ "--area": area.color }}>
      <div class="stars-field"><${Stars} value=${stars} onChange=${setStars} /><p class="star-word" aria-live="polite">${STAR_WORDS[stars]}</p></div>
      ${area.options.length > 0 && html`<${Choices} label="¿Qué calificas?" options=${area.options} value=${option} onChange=${setOption} />`}
      ${area.menus.length > 0 && html`<${Choices} label="¿Qué menú? (opcional)" options=${area.menus} value=${menu} optional onChange=${setMenu} />`}
      <${Choices} label=${stars <= 3 ? `¿Qué falló?${stars === 3 ? " (opcional)" : ""}` : "¿Qué te gustó más? (opcional)"} options=${area.aspects} value=${aspect} optional onChange=${setAspect} />
      <${Field} label="Comentario (opcional)" multiline rows="2" value=${comment} max=${LIMITS.comment} onInput=${setComment} />
      <${ProblemText}>${problem}<//>
      <button class="button" disabled=${busy}>${busy ? "Enviando" : "Enviar calificación"}</button>
    </form>`}
  <//>`;
}

function VocSheet({ area, place: firstPlace, first, onClose }) {
  const [topic, setTopic] = useState(first.topic ?? "");
  const [place, setPlace] = useState(firstPlace.slice(0, LIMITS.place));
  const [text, setText] = useState(first.text ?? "");
  const [urgent, setUrgent] = useState(false);
  const [contact, setContact] = useState("");
  const [photo, setPhoto] = useState(null);
  const [item, setItem] = useState(null);
  const photoAction = useAction();
  const { step, submit, busy, problem, setProblem } = useSend(async () => {
    const id = await api.sendVoc(area.id, { topic, place, text, contact, urgent, photo: photo?.bytes ?? null });
    setItem(id);
    watchVoc(id, area.id, null);
  });
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);
  const choosePhoto = (event) => {
    const [file] = event.target.files;
    event.target.value = "";
    if (file) photoAction.run(async () => {
      const { bytes } = await compressImage(file, { side: 1280, limit: 600_000 });
      setPhoto({ bytes, url: URL.createObjectURL(new Blob([bytes], { type: "image/jpeg" })) });
    });
  };
  const send = (event) => {
    event.preventDefault();
    const missing = vocProblem({ topic, text });
    if (missing) setProblem(missing); else submit();
  };
  if (sentToday("voc") && step !== "done") return html`<${Dialog} title="Ya enviaste tu VOC de hoy" onClose=${onClose}>
    <p>Cada persona puede enviar un VOC al día. Mañana podrás enviar otro.</p><a class="button" href="#/mis" onClick=${onClose}>Ver mis envíos</a><//>`;
  return html`<${Dialog} title=${`VOC de ${area.name}`} onClose=${onClose}>
    ${step === "done" && html`<${Done} title="Tu VOC quedó registrado" onClose=${onClose}><p>Folio ${folio(item)}. La respuesta aparecerá en <a href="#/mis" onClick=${onClose}>Mis envíos</a>.</p><//>`}
    ${step === "form" && html`<form class="stack" onSubmit=${send} novalidate style=${{ "--area": area.color }}>
      <${Choices} label="¿De qué se trata?" options=${area.topics} value=${topic} onChange=${setTopic} />
      <${Field} label="Cuéntanos qué pasó o qué propones" multiline value=${text} max=${LIMITS.voc} onInput=${setText} />
      <${Field} label=${`${area.place} (opcional)`} value=${place} max=${LIMITS.place} onInput=${setPlace} />
      ${area.hasUrgent && html`<div><label class="check"><input type="checkbox" checked=${urgent} onChange=${() => setUrgent(!urgent)} />Es urgente</label>
        ${urgent && html`<p class="note"><${Icon} name="warning" /><span>Si hay peligro o alguien está herido, no esperes la respuesta: avisa de inmediato a vigilancia${areaOf("vigilancia").phone ? ` (${areaOf("vigilancia").phone})` : ""} o llama al 911.</span></p>`}</div>`}
      <div class="field"><span class="label">Foto (opcional)</span>
        ${photo ? html`<div class="photo-preview"><img src=${photo.url} alt="Foto que vas a enviar" /><button type="button" class="link" onClick=${() => setPhoto(null)}>Quitar foto</button></div>`
          : html`<label class="button outline file-button"><${Icon} name="camera" />${photoAction.busy ? "Preparando la foto" : "Agregar foto"}<input type="file" accept="image/*" onChange=${choosePhoto} /></label>`}
        <${ProblemText}>${photoAction.problem}<//></div>
      <${Field} label="Tu nombre o extensión (opcional)" hint="El proveedor no ve quién eres; Servicios Generales sí ve tu número. Escríbelo si quieres que te contacten." value=${contact} max=${LIMITS.contact} autocomplete="off" onInput=${setContact} />
      <${ProblemText}>${problem}<//>
      <button class="button" disabled=${busy || photoAction.busy}>${busy ? "Enviando" : "Enviar VOC"}</button>
    </form>`}
  <//>`;
}

function CheerSheet({ area, onClose }) {
  const [text, setText] = useState("");
  const { step, submit, busy, problem, setProblem } = useSend(() => api.sendCheer(area.id, text));
  const send = (event) => {
    event.preventDefault();
    if (text.trim().length < 2) setProblem("Escribe un mensaje o elige una frase."); else submit();
  };
  if (sentToday("cheer", area.id) && step !== "done") return html`<${Dialog} title="Ya mandaste ánimo hoy" onClose=${onClose}><p>El equipo recibió tu mensaje. Mañana puedes mandar otro.</p><button type="button" class="button" onClick=${onClose}>Listo</button><//>`;
  return html`<${Dialog} title=${`Ánimo para ${area.name}`} onClose=${onClose}>
    ${step === "done" && html`<${Done} title="El equipo recibirá tu mensaje" onClose=${onClose}><p>Gracias por reconocer su trabajo.</p><//>`}
    ${step === "form" && html`<form class="stack" onSubmit=${send} novalidate style=${{ "--area": area.color }}>
      <${Choices} label="Elige una frase" options=${CHEERS.map((phrase) => [phrase, phrase])} value=${text} onChange=${setText} />
      <${Field} label="O escribe tu mensaje" multiline rows="3" value=${text} max=${LIMITS.cheer} onInput=${setText} />
      <${ProblemText}>${problem}<//>
      <button class="button" disabled=${busy}>${busy ? "Enviando" : "Mandar ánimo"}</button>
    </form>`}
  <//>`;
}
