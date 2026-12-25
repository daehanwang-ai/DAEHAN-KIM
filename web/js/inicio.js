// Lo que acompaña a las áreas en el inicio: buscador, comida de hoy, emergencias e icono en la pantalla del teléfono.
import { html, useState } from "./html.js";
import { translate } from "./idioma.js";
import { AREAS, menuTitle, nextMeal, searchPortal } from "./logic.js";
import { useNow } from "./live.js";
import { activeAreas, areaOf, useStore } from "./store.js";
import { Dialog, Empty, Icon, Sign } from "./ui.js";
import { MealAsk } from "./votes.js";

export const SearchBox = ({ value, onInput }) => html`<label class="search"><${Icon} name="search" /><input type="search" placeholder="Busca un platillo, parada o servicio" aria-label="Busca un platillo, parada o servicio" value=${value} onInput=${(event) => onInput(event.target.value)} /></label>`;
export function SearchResults({ text }) {
  const { today } = useStore();
  // También se busca por el nombre en el otro idioma
  const areas = activeAreas().map((area) => ({ ...area, words: translate(area.name), topicWords: Object.fromEntries(AREAS[area.id].topics.map(([id, label]) => [id, translate(label)])) }));
  const found = searchPortal(areas, text, today);
  return html`<section class="news" aria-live="polite">${found.length ? found.map(({ area, title, note, query }, i) => html`<a class="news-item" key=${i} href=${`#/a/${area.id}${query && `?${query}`}`}><${Sign} area=${area} size="tiny" /><span><strong>${title}</strong><small>${note}</small></span><${Icon} name="next" /></a>`)
    : html`<${Empty} title="No encontramos nada">Prueba con otra palabra o elige un servicio.<//>`}</section>`;
}

/** La siguiente comida del día con sus platillos y la pregunta de si uno va a comer. */
export function TodayMenu() {
  useStore();
  const area = areaOf("comedor");
  const next = area.on && nextMeal(area.dishes, useNow());
  if (!next) return null;
  const { day, meal, dishes } = next;
  return html`<section class="post today" style=${{ "--area": area.color }}><div class="section-head"><h2>${{ desayuno: "Desayuno de hoy", comida: "Comida de hoy", cena: "Cena de hoy" }[meal]}</h2><a class="link" href="#/a/comedor">Ver comedor</a></div>
    <ul>${dishes.map((dish) => html`<li key=${dish.id}><strong>${dish.name}</strong>${dish.menu && html`<small>${menuTitle(area, dish.menu)}</small>`}</li>`)}</ul>
    <${MealAsk} area=${area} day=${day} meal=${meal} dishes=${dishes} /></section>`;
}

export function Emergency() {
  const { medical } = useStore();
  const [isOpen, setOpen] = useState(false);
  const guard = areaOf("vigilancia").phone;
  const calls = [["911", "Emergencias 911", "Ambulancia, bomberos o policía"], medical && [medical, "Servicio médico de la planta", medical], guard && [guard, "Vigilancia", guard]].filter(Boolean);
  return html`<button type="button" class="action emergency" onClick=${() => setOpen(true)}><${Icon} name="sos" /><span><strong>Emergencia</strong><small>Teléfonos para pedir ayuda</small></span><${Icon} name="next" /></button>
    ${isOpen && html`<${Dialog} title="Emergencia" onClose=${() => setOpen(false)}><div class="actions">${calls.map(([number, name, note]) => html`<a class="action" key=${name} href=${`tel:${number.replace(/[^\d+]/g, "")}`}><${Icon} name="phone" /><span><strong>${name}</strong><small>${note}</small></span></a>`)}</div><//>`}`;
}

// ---------------------------------------------------------------- Icono en la pantalla del teléfono
const HIDDEN = "semex-icono";
let invitation = null; // Chrome y Edge permiten ofrecerlo; iPhone solo deja explicarlo
let onInvitation = () => {};
globalThis.addEventListener?.("beforeinstallprompt", (event) => { event.preventDefault(); invitation = event; onInvitation(); });
const wasHidden = () => { try { return localStorage.getItem(HIDDEN) !== null; } catch { return false; } };
export function InstallHint() {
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
  return html`<div class="install"><button type="button" class="action" onClick=${add}><${Icon} name="install" /><span><strong>Poner SEMEX en tu pantalla</strong><small>Se abre como una aplicación, sin descargar nada</small></span></button><button type="button" class="icon-button" onClick=${hide}><${Icon} name="close" label="No mostrar más" /></button></div>
    ${showsSteps && html`<${Dialog} title="Poner SEMEX en tu pantalla" onClose=${() => setShowsSteps(false)}><ol class="steps"><li>Toca el botón Compartir del navegador.</li><li>Elige "Agregar a inicio".</li><li>Abre SEMEX desde el icono nuevo. Te pedirá tu número y contraseña una vez más.</li></ol><//>`}`;
}
