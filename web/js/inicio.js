// Primera pantalla: la semana de la planta, los servicios y lo que le toca hoy a la persona.
import { html, useState } from "./html.js";
import { api } from "./api.js";
import { Week } from "./calendario.js";
import { PRIVACY, ProfileSheet } from "./identity.js";
import { said, translate } from "./idioma.js";
import { AREA_IDS, AREAS, isLive, menuTitle, nextMeal, searchPortal } from "./logic.js";
import { MyBus, useNow } from "./live.js";
import { activeAreas, areaOf, useStore } from "./store.js";
import { Dialog, Empty, Icon, Title } from "./ui.js";
import { MealAsk } from "./votes.js";

const SHORT = { limpieza: "Limpieza", vigilancia: "Vigilancia", nomina: "RH", general: "Otros" }; // caben en una columna de la pantalla más angosta
const shortName = (area) => (area.name === AREAS[area.id].name ? SHORT[area.id] ?? area.name : area.name);

export function Home() {
  const data = useStore();
  const { today, news, master } = data;
  const [search, setSearch] = useState("");
  const [asks, setAsks] = useState(false);
  const me = api.me();
  const answered = (area, post) => api.myVote(area, `post-${post.id}`) !== "";
  // Los avisos generales se muestran aunque el área "Otros servicios" esté oculta
  const posts = AREA_IDS.map(areaOf).filter((area) => area.on || area.id === "general").flatMap((area) => area.posts.map((post) => ({ ...post, area }))).filter((post) => isLive(post, today)).sort((a, b) => b.at - a.at);
  const urgent = [...master.filter((post) => post.urgent && isLive(post, today) && !answered("general", post)).map((post) => [`#/aviso/${post.id}`, said(post.title, post.titleKo), post]), ...posts.filter((post) => post.kind === "notice" && post.urgent && !answered(post.area.id, post)).map((post) => [`#/a/${post.area.id}`, post.title, post])];
  const polls = posts.filter((post) => post.kind === "poll" && !answered(post.area.id, post)).slice(0, 2);
  const others = posts.filter((post) => post.kind === "notice" && !post.day && !post.urgent).slice(0, 4);
  return html`<div class="sheet home"><${Title} name="" isHidden>SEMEX<//>
    <div class="wide"><${SearchBox} value=${search} onInput=${setSearch} /></div>
    ${search.trim().length > 1 ? html`<${SearchResults} text=${search} />` : html`
      ${me && !(me.name && me.phone && me.dept) && html`<button type="button" class="strip notice" onClick=${() => setAsks(true)}><${Icon} name="person" /><span><strong>Completa tus datos: nombre, celular y departamento</strong></span><${Icon} name="next" /></button>`}
      ${urgent.map(([href, title, post]) => html`<a class="strip" key=${post.id} href=${href}><${Icon} name="warning" label="Urgente" /><span><strong class="text">${title}</strong></span><${Icon} name="next" /></a>`)}
      <${Week} />
      <div class="side"><nav class="menu" aria-label="Servicios">
          ${activeAreas().map((area) => html`<a key=${area.id} href=${`#/a/${area.id}`}><${Icon} name=${area.icon} />${shortName(area)}${news.some((voc) => voc.area === area.id) && html`<span class="dot">1<span class="hidden"> respuesta nueva</span></span>`}</a>`)}
          <a href="#/extra"><${Icon} name="extra" />Tiempo extra</a><a href="#/reglas"><${Icon} name="rules" />Reglamento</a><${Emergency} /></nav>
        <${MyBus} /><${TodayMenu} /></div>
      ${(polls.length > 0 || others.length > 0) && html`<section class="block"><h2>De los servicios</h2><ul class="rows">${[...polls, ...others].map((post) => html`<li key=${post.id}><a class="row-link" href=${`#/a/${post.area.id}`}><span><span><span class="tag">${post.kind === "poll" ? "[Encuesta]" : `[${translate(shortName(post.area))}]`}</span> <strong class="text">${post.title}</strong></span></span><${Icon} name="next" /></a></li>`)}</ul></section>`}
      <${InstallHint} /><${Foot} />`}
    ${asks && html`<${ProfileSheet} onClose=${() => setAsks(false)} />`}
  </div>`;
}

const SearchBox = ({ value, onInput }) => html`<label class="search"><${Icon} name="search" /><input type="search" placeholder="Platillo, parada o servicio" aria-label="Busca un platillo, parada o servicio" value=${value} onInput=${(event) => onInput(event.target.value)} /></label>`;
function SearchResults({ text }) {
  const { today } = useStore();
  // También se busca por el nombre en el otro idioma
  const areas = activeAreas().map((area) => ({ ...area, words: translate(area.name), topicWords: Object.fromEntries(AREAS[area.id].topics.map(([id, label]) => [id, translate(label)])) }));
  const found = searchPortal(areas, text, today);
  return html`<section class="block wide" aria-live="polite">${found.length ? html`<ul class="rows">${found.map(({ area, title, note, query }, i) => html`<li key=${i}><a class="row-link" href=${`#/a/${area.id}${query && `?${query}`}`}><${Icon} name=${area.icon} /><span><strong>${title}</strong><small>${note}</small></span><${Icon} name="next" /></a></li>`)}</ul>`
    : html`<${Empty} title="No encontramos nada">Prueba con otra palabra o elige un servicio.<//>`}</section>`;
}

/** La siguiente comida del día con sus platillos y la pregunta de si uno va a comer. */
function TodayMenu() {
  useStore();
  const area = areaOf("comedor");
  const next = area.on && nextMeal(area.dishes, useNow());
  if (!next) return null;
  const { day, meal, dishes } = next;
  return html`<section class="block today"><div class="section-head"><h2>${{ desayuno: "Desayuno de hoy", comida: "Comida de hoy", cena: "Cena de hoy" }[meal]}</h2><a class="link" href="#/a/comedor">Ver comedor</a></div>
    <dl>${dishes.map((dish) => html`<div class="meal" key=${dish.id}><dt>${dish.menu ? menuTitle(area, dish.menu).replace("Menú ", "").replace(/^./, (letter) => letter.toUpperCase()) : "Los dos"}</dt><dd>${dish.name}</dd></div>`)}</dl>
    <${MealAsk} area=${area} day=${day} meal=${meal} dishes=${dishes} /></section>`;
}

function Emergency() {
  const { medical } = useStore();
  const [isOpen, setOpen] = useState(false);
  const guard = areaOf("vigilancia").phone;
  const calls = [["911", "Emergencias 911", "Ambulancia, bomberos o policía"], medical && [medical, "Servicio médico de la planta", medical], guard && [guard, "Vigilancia", guard]].filter(Boolean);
  return html`<button type="button" onClick=${() => setOpen(true)}><${Icon} name="sos" />Emergencia</button>
    ${isOpen && html`<${Dialog} title="Emergencia" onClose=${() => setOpen(false)}><ul class="rows">${calls.map(([number, name, note]) => html`<li key=${name}><a class="row-link" href=${`tel:${number.replace(/[^\d+]/g, "")}`}><${Icon} name="phone" /><span><strong>${name}</strong><small>${note}</small></span></a></li>`)}</ul><//>`}`;
}
function Foot() {
  const [isOpen, setOpen] = useState(false);
  return html`<footer class="foot wide"><span>SEMEX, Servicios Generales</span><button type="button" onClick=${() => setOpen(true)}>Uso de tus datos</button><a href="#/admin">Administración</a>
    ${isOpen && html`<${Dialog} title="Uso de tus datos" onClose=${() => setOpen(false)}>${[...PRIVACY, "Los proveedores no ven quién envió cada mensaje. Servicios Generales ve el número de empleado de cada VOC, pero no el de las calificaciones, los ánimos ni los votos."].map((line) => html`<p key=${line}>${line}</p>`)}<//>`}</footer>`;
}

// ---------------------------------------------------------------- Icono en la pantalla del teléfono
const HIDDEN = "semex-icono";
let invitation = null; // Chrome y Edge permiten ofrecerlo; iPhone solo deja explicarlo
let onInvitation = () => {};
globalThis.addEventListener?.("beforeinstallprompt", (event) => { event.preventDefault(); invitation = event; onInvitation(); });
const wasHidden = () => { try { return localStorage.getItem(HIDDEN) !== null; } catch { return false; } };
function InstallHint() {
  const [, redraw] = useState(0);
  const [showsSteps, setShowsSteps] = useState(false);
  onInvitation = () => redraw((n) => n + 1);
  const hide = () => { try { localStorage.setItem(HIDDEN, "no"); } catch { /* se vuelve a ofrecer otro día */ } invitation = null; redraw((n) => n + 1); };
  if (wasHidden() || !(invitation || navigator.standalone === false)) return null;
  const add = async () => {
    if (!invitation) return setShowsSteps(true);
    invitation.prompt();
    await invitation.userChoice;
    return hide();
  };
  return html`<section class="block install"><div class="row-link"><span><strong>Poner SEMEX en tu pantalla</strong><small>Se abre como una aplicación</small></span><button type="button" class="button small outline" onClick=${add}>Agregar</button><button type="button" class="icon-button" onClick=${hide}><${Icon} name="close" label="No mostrar más" /></button></div>
    ${showsSteps && html`<${Dialog} title="Poner SEMEX en tu pantalla" onClose=${() => setShowsSteps(false)}><ol class="steps"><li>Toca el botón Compartir del navegador.</li><li>Elige "Agregar a inicio".</li><li>Abre SEMEX desde el icono nuevo. Te pedirá tu número y contraseña una vez más.</li></ol><//>`}</section>`;
}
