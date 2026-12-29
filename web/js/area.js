// Página de un área para el empleado: lo que puede pedir, avisos, menú o rutas, estrellas, VOC y ánimo.
import { html, useEffect, useState } from "./html.js";
import { api } from "./api.js";
import { Attachments } from "./adjuntos.js";
import { isRunning } from "./agenda.js";
import { MyRide, RideDialog } from "./camion.js";
import { compressImage } from "./files.js";
import { canMove } from "./gente.js";
import {
  CHEERS, dayTitle, findRoutes, folio, isLive, likelyOption, LIMITS, rangeTitle, ratingProblem, routeName, routeTimes, STAR_WORDS, tilesOf, vocProblem,
} from "./logic.js";
import { Arrival, Dishes, LiveBoard, Materials, Remind, routeState, StateBadge, useNow } from "./live.js";
import { LoginSheet } from "./identity.js";
import { areaOf, leave, loadMine, sentToday, useStore, watchVoc } from "./store.js";
import { Translate } from "./traducir.js";
import { Choices, Dialog, Empty, Field, Icon, ProblemText, Select, ShareLink, Stars, StarRow, TitleBar, useAction } from "./ui.js";
import { Visits } from "./visitas.js";
import { DueDate, VocSteps } from "./voc.js";
import { Ack, Poll, RideReport } from "./votes.js";

/** [place]: lugar que trae el QR. [search], [topic] y [zone]: lo que se eligió en el buscador del inicio. */
export function AreaPage({ id, place = "", search = "", topic = "", zone = "" }) {
  const { today, vocs, medical } = useStore();
  const area = areaOf(id);
  const [sheet, setSheet] = useState((topic || zone) && { kind: "voc", topic, zone }); // { kind: "rate" | "voc" | "cheer", stars, topic, zone, text }
  const rated = sentToday("rate", id);
  // Un aviso con fecha sigue a la vista hasta que pasa ese día
  const live = area.posts.filter((post) => isLive(post, today) || (post.day && post.from <= today && post.until >= today));
  const open = [...vocs.values()].filter((voc) => voc.area === id && voc.status !== "done");
  const close = () => setSheet(null);
  const hasTiles = tilesOf(area).length > 0; // se pide por zona o por servicio, con un botón para cada uno
  const waiting = open.map((voc) => html`<div key=${voc.id} class="stack"><p class="text excerpt">${voc.text}</p><${VocSteps} voc=${voc} /><${DueDate} voc=${voc} />${voc.reply && html`<div class="reply"><p class="text">${voc.reply}</p><${Translate} text=${voc.reply} /></div>`}</div>`);
  const contact = html`<div class="buttons wide">${!hasTiles && html`<button type="button" class="button outline" onClick=${() => setSheet({ kind: "voc" })}><${Icon} name="report" />Escribir un VOC</button>`}<button type="button" class="button outline" onClick=${() => setSheet({ kind: "cheer" })}><${Icon} name="heart" />Mandar ánimo</button>
        ${area.phone && html`<a class="button outline" href=${`tel:${area.phone.replace(/[^\d+]/g, "")}`}><${Icon} name="phone" />Llamar</a>`}
        ${id === "vigilancia" && medical && html`<a class="button outline" href=${`tel:${medical.replace(/[^\d+]/g, "")}`}><${Icon} name="phone" />Servicio médico</a>`}</div>
      ${area.phone && html`<p class="hint">Teléfono: ${area.phone}</p>`}`;

  return html`<div class="sheet area-page"><${TitleBar} area=${area}>${area.name}<//>
    ${hasTiles && html`<section class="block"><h2>${area.zones ? "¿En qué zona está el problema?" : "¿Qué necesitas en tu habitación?"}</h2>
      <div class="tiles">${tilesOf(area).map(([tile, name, icon]) => html`<button type="button" key=${tile} onClick=${() => setSheet({ kind: "voc", [area.zones ? "zone" : "topic"]: tile })}><${Icon} name=${icon} />${name}</button>`)}</div>${waiting}${contact}</section>`}
    ${id === "vigilancia" && html`<${Visits} />`}
    <${PostList} area=${area} title="Avisos" posts=${live.filter((post) => ["notice", "closed"].includes(post.kind))} />
    <${PostList} area=${area} title="Encuestas" posts=${live.filter((post) => post.kind === "poll")} />
    ${id === "comedor" && html`<${Dishes} area=${area} />`}
    <${LiveBoard} area=${area} place=${place} />
    ${id === "mro" && html`<${Materials} first=${search} onAsk=${(item) => setSheet({ kind: "voc", topic: "solicitud", text: `Solicito ${item.name} (${item.code}). Cantidad: ` })} />`}
    ${id === "transporte" && html`<${MyRide} />`}
    <${Posts} area=${area} posts=${live} search=${search} />

    <section class="block rate-box" aria-label="Calificar">
      ${rated
        ? html`<h2>Hoy calificaste ${rated.stars} de 5</h2><${StarRow} value=${rated.stars} />`
        : html`<h2>${area.question}</h2><${Stars} value=${0} onChange=${(stars) => setSheet({ kind: "rate", stars })} />`}
    </section>

    ${!hasTiles && html`<section class="block"><h2>Reportar o sugerir (VOC)</h2>${waiting}${contact}</section>`}
    ${area.wall.length > 0 && html`<section class="block wall"><h2>Mensajes para el equipo</h2><ul>${area.wall.map((cheer) => html`<li key=${cheer.id} class="text">${cheer.text}</li>`)}</ul></section>`}

    ${sheet && !api.me() ? html`<${LoginSheet} onClose=${close} />` : html`<${Sheet} area=${area} place=${place} sheet=${sheet} setSheet=${setSheet} onClose=${close} />`}
  </div>`;
}
const Sheet = ({ area, place, sheet, setSheet, onClose: close }) => html`
    ${sheet?.kind === "rate" && html`<${RateSheet} area=${area} stars=${sheet.stars} onVoc=${(zone) => setSheet({ kind: "voc", zone: area.zones ? zone : "" })} onClose=${close} />`}
    ${sheet?.kind === "voc" && html`<${VocSheet} area=${area} place=${place} first=${sheet} onClose=${close} />`}
    ${sheet?.kind === "cheer" && html`<${CheerSheet} area=${area} onClose=${close} />`}`;

// ---------------------------------------------------------------- Lo que publica el proveedor
const PostList = ({ area, title, posts }) => (posts.length ? html`<section class="block posts"><h2>${title}</h2>${posts.map((post) => html`<${Post} key=${post.id} area=${area} post=${post} />`)}</section>` : null);
function Posts({ area, posts, search }) {
  const menus = posts.filter((post) => post.kind === "menu").sort((a, b) => (a.from < b.from ? -1 : 1));
  const routes = posts.filter((post) => post.kind === "route");
  return html`
    ${area.id === "comedor" && html`<section class="block posts"><h2>Menú</h2>${menus.length ? menus.map((post) => html`<${Post} key=${post.id} area=${area} post=${post} />`) : html`<${Empty} title="Todavía no hay menú publicado" />`}</section>`}
    ${area.id === "transporte" && html`<${Routes} area=${area} posts=${routes} first=${search} />`}
    <${PostList} area=${area} title="Objetos encontrados" posts=${posts.filter((post) => post.kind === "found")} />
    <${PostList} area=${area} title="Documentos" posts=${posts.filter((post) => post.kind === "doc")} />`;
}

function Post({ area, post }) {
  const { today } = useStore();
  const routes = area.posts.filter(({ id }) => post.routes.includes(id)).map(routeName);
  return html`<article class=${`post ${post.urgent ? "urgent" : ""}`}>
    <h3>${post.urgent && html`<${Icon} name="warning" label="Urgente" />`}<span class="text">${post.title}</span></h3>
    ${post.kind === "menu" && html`<p class="hint">${rangeTitle(post.from, post.to)}</p>`}
    ${post.day && html`<p class="hint">${post.until > post.day ? rangeTitle(post.day, post.until) : dayTitle(post.day, today)}</p>`}${routes.length > 0 && html`<p class="hint">${routes.join(", ")}</p>`}
    ${post.text && html`<p class="text">${post.text}</p>`}
    <${Attachments} post=${post} />
    ${post.kind === "poll" && html`<${Poll} area=${area} post=${post} />`}${post.kind === "notice" && post.ack && html`<${Ack} area=${area} post=${post} />`}
    <div class="post-tools"><${Translate} text=${[post.title, post.text, ...post.options].filter(Boolean).join("\n")} /><${ShareLink} title=${post.title} hash=${`#/a/${area.id}`} /></div>
  </article>`;
}

/** Cada persona toca la parada donde sube, una sola vez. Su ruta sale primero y abierta. */
function Routes({ area, posts, first }) {
  const { rides } = useStore();
  const [search, setSearch] = useState(first);
  const { week } = rides ?? api.knownRides();
  const isMine = (post) => post.id === week?.route;
  const hasChosen = Boolean(week) && !canMove(week, posts);
  const found = findRoutes(posts, search).sort((a, b) => isMine(b) - isMine(a) || routeName(a).localeCompare(routeName(b), "es", { numeric: true }));
  return html`<section class="block posts"><h2>Rutas y horarios</h2>
    ${(posts.length > 3 || first) && html`<label class="search"><${Icon} name="search" /><input type="search" placeholder="Busca tu parada o colonia" aria-label="Busca tu parada o colonia" value=${search} onInput=${(event) => setSearch(event.target.value)} /></label>`}
    ${!posts.length && html`<${Empty} title="Todavía no hay rutas publicadas" />`}
    ${posts.length > 0 && !found.length && html`<${Empty} title="Ninguna ruta pasa por ahí">Prueba con otra colonia o avenida.<//>`}
    ${found.map((post) => html`<${Route} key=${post.id} area=${area} post=${post} mine=${isMine(post) ? week.stop : null} hasChosen=${hasChosen} isOpen=${isMine(post) || (search !== "" && found.length === 1)} />`)}
  </section>`;
}
function Route({ area, post, mine, hasChosen, isOpen }) {
  const data = useStore();
  const { today } = data;
  const [open, setOpen] = useState(isOpen);
  const [chosen, setChosen] = useState(null); // parada que tocó
  const runs = isRunning(data, post.id, today, today);
  const state = runs ? routeState(area, post, useNow()) : { label: "Hoy no pasa", tone: "bad" };
  useEffect(() => { if (isOpen) setOpen(true); }, [isOpen]);
  return html`<article class="post route">
    <h3><button type="button" class="route-head" aria-expanded=${open ? "true" : "false"} onClick=${() => setOpen(!open)}>
      <span><strong class="text">${post.title}</strong><small>${routeTimes(post) || "Ver detalles"}</small>${(state || mine) && html`<span class="meta">${state && html`<${StateBadge} state=${state} />`}${mine && html`<span class="badge">Mi ruta</span>`}</span>`}</span><${Icon} name="next" /></button></h3>
    ${open && html`<div class="route-body">
      ${post.text && html`<p class="text">${post.text}</p>`}
      ${post.stops.length > 0 && html`${mine && hasChosen ? html`<${Arrival} area=${area} post=${post} stop=${mine} /><p class="hint">Según el horario y lo que reporta transporte; no es GPS.</p><div class="buttons"><${Remind} post=${post} stop=${mine} /></div>` : html`<p class="hint">${hasChosen ? "Ya elegiste tu parada en otra ruta." : "Toca la parada donde subes. Se elige una sola vez."}</p>`}
        <ol class="line">${post.stops.map((stop, i) => html`<li key=${i}><time>${stop.time}</time><button type="button" class="stop" aria-pressed=${stop.name === mine ? "true" : "false"} onClick=${() => setChosen(stop.name)}><span class="text">${stop.name}</span>${stop.name === mine && html`<span class="badge open">Mi parada</span>`}</button></li>`)}</ol>`}
      ${runs && html`<${RideReport} area=${area} post=${post} today=${today} />`}
      <${Attachments} post=${post} />
      <div class="buttons"><${ShareLink} title=${routeName(post)} hash=${`#/a/${area.id}?q=${encodeURIComponent(post.title)}`} /></div>
    </div>`}
    ${chosen && html`<${RideDialog} place=${{ route: post.id, stop: chosen }} onClose=${() => setChosen(null)} />`}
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
      ${stars <= 2 && (tilesOf(area).length || !sentToday("voc")) ? html`<p>Si quieres una respuesta, cuéntanos qué pasó en un VOC.</p><button type="button" class="button outline" onClick=${() => onVoc(option)}>Enviar un VOC</button>` : html`<p>Gracias por tomarte el tiempo.</p>`}<//>`}
    ${step === "form" && html`<form class="stack" onSubmit=${send} novalidate>
      <div class="stars-field"><${Stars} value=${stars} onChange=${setStars} /><p class="star-word" aria-live="polite">${STAR_WORDS[stars]}</p></div>
      ${area.options.length > 0 && html`<${Choices} label=${area.zones ? "¿Qué zona calificas?" : "¿Qué calificas?"} options=${area.options} value=${option} onChange=${setOption} />`}
      ${area.menus.length > 0 && html`<${Choices} label="¿Qué menú? (opcional)" options=${area.menus} value=${menu} optional onChange=${setMenu} />`}
      <${Choices} label=${stars <= 3 ? `¿Qué falló?${stars === 3 ? " (opcional)" : ""}` : "¿Qué te gustó más? (opcional)"} options=${area.aspects} value=${aspect} optional onChange=${setAspect} />
      <${Field} label="Comentario (opcional)" multiline rows="2" value=${comment} max=${LIMITS.comment} onInput=${setComment} />
      <${ProblemText}>${problem}<//>
      <button class="button" disabled=${busy}>${busy ? "Enviando" : "Enviar calificación"}</button>
    </form>`}
  <//>`;
}

const ROOM = "semex-habitacion"; // edificio y habitación: se escriben una vez por teléfono
const readRoom = () => { try { return localStorage.getItem(ROOM) ?? ""; } catch { return ""; } };

/** Un VOC o, en las áreas con zonas o servicios, una solicitud. [first]: { topic, zone, text } que ya eligió. */
function VocSheet({ area, place: firstPlace, first, onClose }) {
  const { zones, services } = area;
  const [topic, setTopic] = useState(first.topic ?? "");
  const [zone, setZone] = useState(first.zone ?? "");
  const [place, setPlace] = useState((firstPlace || (services ? readRoom() : "")).slice(0, LIMITS.place));
  const [text, setText] = useState(first.text ?? "");
  const [urgent, setUrgent] = useState(false);
  const [contact, setContact] = useState("");
  const [photo, setPhoto] = useState(null);
  const [item, setItem] = useState(null);
  const photoAction = useAction();
  const { step, submit, busy, problem, setProblem } = useSend(async () => {
    const id = await api.sendVoc(area.id, { topic, zone, place, text, contact, urgent, photo: photo?.bytes ?? null });
    if (services) try { localStorage.setItem(ROOM, place.trim()); } catch { /* la próxima vez se escribe otra vez */ }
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
    const missing = vocProblem({ topic, zone, place, text }, area.id);
    if (missing) setProblem(missing); else submit();
  };
  const isAsk = Boolean(zones || services);
  const isUsed = step !== "done" && Boolean(isAsk ? sentToday("ask", area.id, zone || (services && topic)) : sentToday("voc"));
  if (isUsed && !isAsk) return html`<${Dialog} title="Ya enviaste tu VOC de hoy" onClose=${onClose}>
    <p>Se puede enviar un VOC al día. Mañana puedes mandar otro.</p><a class="button" href="#/mis" onClick=${onClose}>Ver cómo va mi VOC</a><//>`;
  return html`<${Dialog} title=${`${services ? "Solicitud" : zones ? "Reporte" : "VOC"} de ${area.name}`} onClose=${onClose}>
    ${step === "done" && html`<${Done} title=${services ? "Solicitud recibida" : zones ? "Reporte recibido" : "VOC recibido"} onClose=${onClose}><p>Folio ${folio(item)}</p><p>Aquí mismo te avisamos cuando lo lean, para cuándo quedará y qué contestaron.</p><//>`}
    ${step === "form" && html`<form class="stack" onSubmit=${send} novalidate>
      ${zones && html`<${Select} label="Zona" options=${zones} value=${zone} onChange=${setZone} />`}
      ${services ? html`<${Select} label="¿Qué necesitas?" options=${services} value=${topic} onChange=${setTopic} />` : html`<${Choices} label="¿De qué se trata?" options=${area.topics} value=${topic} onChange=${setTopic} />`}
      ${isUsed && html`<p class="note" role="status"><${Icon} name="warning" /><span>${`Hoy ya enviaste ${services ? "esa solicitud" : "un reporte de esa zona"}. Elige otra o vuelve mañana.`}</span></p>`}
      ${services && html`<${Field} label=${area.place} value=${place} max=${LIMITS.place} onInput=${setPlace} />`}
      <${Field} label=${services ? "¿Qué pasa o qué te hace falta?" : "Cuéntanos qué pasó o qué propones"} multiline value=${text} max=${LIMITS.voc} onInput=${setText} />
      ${!services && html`<${Field} label=${`${area.place} (opcional)`} value=${place} max=${LIMITS.place} onInput=${setPlace} />`}
      ${area.hasUrgent && html`<div><label class="check"><input type="checkbox" checked=${urgent} onChange=${() => setUrgent(!urgent)} />Es urgente</label>
        ${urgent && html`<p class="note"><${Icon} name="warning" /><span>Si hay peligro o alguien está herido, no esperes la respuesta: avisa de inmediato a vigilancia${areaOf("vigilancia").phone ? ` (${areaOf("vigilancia").phone})` : ""} o llama al 911.</span></p>`}</div>`}
      <div class="field"><span class="label">Foto (opcional)</span>
        ${photo ? html`<div class="photo-preview"><img src=${photo.url} alt="Foto que vas a enviar" /><button type="button" class="link" onClick=${() => setPhoto(null)}>Quitar foto</button></div>`
          : html`<label class="button outline file-button"><${Icon} name="camera" />${photoAction.busy ? "Preparando la foto" : "Agregar foto"}<input type="file" accept="image/*" onChange=${choosePhoto} /></label>`}
        <${ProblemText}>${photoAction.problem}<//></div>
      <${Field} label="Tu nombre o extensión (opcional)" hint="El proveedor no ve quién eres. Servicios Generales ve tu número." value=${contact} max=${LIMITS.contact} autocomplete="off" onInput=${setContact} />
      <${ProblemText}>${problem}<//>
      <button class="button" disabled=${busy || photoAction.busy || isUsed}>${busy ? "Enviando" : services ? "Enviar solicitud" : zones ? "Enviar reporte" : "Enviar VOC"}</button>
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
    ${step === "form" && html`<form class="stack" onSubmit=${send} novalidate>
      <${Choices} label="Elige una frase" options=${CHEERS.map((phrase) => [phrase, phrase])} value=${text} onChange=${setText} />
      <${Field} label="O escribe tu mensaje" multiline rows="3" value=${text} max=${LIMITS.cheer} onInput=${setText} />
      <${ProblemText}>${problem}<//>
      <button class="button" disabled=${busy}>${busy ? "Enviando" : "Mandar ánimo"}</button>
    </form>`}
  <//>`;
}
