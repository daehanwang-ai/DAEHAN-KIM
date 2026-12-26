// Preguntas sobre el reglamento, en forma de conversación. Se descarga al abrirla.
import { agendaOf } from "./agenda.js";
import { html, useEffect, useRef, useState } from "./html.js";
import { api } from "./api.js";
import { wordsOf } from "./calendario.js";
import { liveRoutes } from "./camion.js";
import { phoneTitle } from "./gente.js";
import { createGuide, topicsOf } from "./guia.js";
import { said } from "./idioma.js";
import { readStop } from "./live.js";
import { addDays, dayTitle, routeName, routeTimes } from "./logic.js";
import { areaOf, useStore } from "./store.js";
import { Translate } from "./traducir.js";
import { Await, Icon, TitleBar, useLoad } from "./ui.js";

const titleOf = (entry) => said(entry.title, entry.titleKo);
const textOf = (entry) => said(entry.text, entry.textKo);

export function ChatPage() {
  const { rulesAt } = useStore();
  const rules = useLoad(() => api.readRules(rulesAt), [rulesAt]);
  return html`<div class="sheet"><${TitleBar}>Reglamento<//><${Await} of=${rules}>${(entries) => html`<${Chat} key=${rulesAt} entries=${entries} />`}<//></div>`;
}

/** [entries]: lo que cargó Recursos Humanos. [isTest]: desde el panel, sin guardar las preguntas que no se contestan. */
export function Chat({ entries, isTest = false }) {
  const data = useStore();
  const [guide] = useState(() => createGuide(entries));
  const [log, setLog] = useState([]); // [{ question } | { reply }]
  const [text, setText] = useState("");
  const list = useRef(null);
  // La última pregunta sube y debajo queda la respuesta desde su principio, aunque sea larga
  useEffect(() => { if (log.length) [...list.current.querySelectorAll(".mine")].at(-1).scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }, [log.length]);
  const ask = (question) => {
    const reply = replyTo(question, guide, data);
    if (reply.kind === "none" && !isTest) api.leaveQuestion(question);
    setLog((old) => [...old, { question }, { reply }]);
    setText("");
  };
  const open = (entry) => setLog((old) => [...old, { question: titleOf(entry) }, { reply: { kind: "answer", entry, excerpt: "", others: [] } }]);
  const send = (event) => { event.preventDefault(); if (text.trim().length > 1) ask(text.trim().slice(0, 200)); };
  const examples = [...entries.filter(({ ask: isQuestion }) => isQuestion), ...entries].filter((entry, i, all) => all.indexOf(entry) === i).slice(0, 5);
  return html`<div class="chat"><div class="chat-log" ref=${list} role="log" aria-live="polite" aria-label="Conversación">
      <div class="bubble"><p>${entries.length ? "Pregunta lo que quieras saber del reglamento. Contesto con lo que cargó Recursos Humanos." : "Recursos Humanos todavía no carga el reglamento. Mientras tanto puedo decirte el menú, los días de tiempo extra y los avisos."}</p>
        ${examples.length > 0 && html`<div class="chips">${examples.map((entry) => html`<button type="button" key=${entry.id} class="chip text" onClick=${() => open(entry)}>${titleOf(entry)}</button>`)}</div>`}</div>
      ${log.map(({ question, reply }, i) => (question ? html`<p key=${i} class="bubble mine text">${question}</p>` : html`<${Reply} key=${i} reply=${reply} onOpen=${open} />`))}</div>
    <form class="chat-form" onSubmit=${send}><input type="text" aria-label="Escribe tu pregunta" placeholder="Escribe tu pregunta" maxlength="200" enterkeyhint="send" value=${text} onInput=${(event) => setText(event.target.value)} /><button class="button" aria-label="Enviar pregunta"><${Icon} name="send" /></button></form></div>`;
}

/** Primero lo que ya está publicado (emergencias, menú, camión, tiempo extra, avisos); después, el reglamento. */
function replyTo(question, guide, data) {
  const topic = topicsOf(question);
  const { today } = data;
  if (topic.isEmergency) return { kind: "emergency" };
  if (topic.isGreeting) return { kind: "hello" };
  if (topic.isThanks) return { kind: "thanks" };
  const comedor = areaOf("comedor");
  if (topic.menu && comedor.on) {
    const day = topic.isTomorrow ? addDays(today, 1) : today;
    const dishes = comedor.dishes.filter((dish) => dish.day === day);
    return { kind: "live", title: `Menú de ${dayTitle(day, today).toLowerCase()}`, href: "#/a/comedor", link: "Ver comedor", lines: dishes.length ? comedor.options.map(([meal, name]) => [name, dishes.filter((dish) => dish.meal === meal).map(({ name: dish }) => dish).join(", ")]).filter(([, list]) => list) : [["", "Todavía no se publica."]] };
  }
  if (topic.bus && areaOf("transporte").on) {
    const routes = liveRoutes(today);
    const mine = readStop();
    const post = routes.find((each) => routeName(each) === mine?.route);
    const stop = post?.stops.find(({ name }) => name === mine.stop);
    return { kind: "live", title: "Camión", href: "#/a/transporte", link: "Ver rutas", lines: stop ? [[stop.time, stop.name], ["", routeName(post)]] : routes.length ? routes.map((each) => [each.title, routeTimes(each)]) : [["", "Transporte todavía no publica las rutas."]] };
  }
  if (topic.extra) {
    const days = data.extra.filter(({ day, cancelled }) => day >= today && !cancelled);
    return { kind: "live", title: "Tiempo extra", href: "#/extra", link: "Ver e inscribirme", isRule: true, lines: days.length ? days.slice(0, 6).map(({ day, start, end }) => [dayTitle(day, today), `${start} a ${end}`]) : [["", "Por ahora no hay tiempo extra."]] };
  }
  const reply = guide.answer(question);
  if (topic.agenda && reply.kind !== "answer") {
    const items = agendaOf(data, today, addDays(today, 45), today).slice(0, 6);
    return { kind: "live", title: "Calendario", href: "#/calendario", link: "Ver calendario", isRule: true, lines: items.length ? items.map((item) => [dayTitle(item.day, today), wordsOf(item).filter(Boolean)[0]]) : [["", "Sin avisos en estas fechas."]] };
  }
  return reply;
}

const Disclaimer = () => html`<p class="disclaimer">Confírmalo siempre con Recursos Humanos. Este asistente no se hace responsable de la respuesta.</p>`;
function Contact() {
  const { phone } = areaOf("nomina");
  return phone ? html`<a class="link" href=${`tel:${phone.replace(/[^\d+]/g, "")}`}><${Icon} name="phone" />Recursos Humanos, ${phoneTitle(phone)}</a>` : null;
}
function Reply({ reply, onOpen }) {
  const [isWhole, setWhole] = useState(false);
  const { medical } = useStore();
  const { kind, entry, excerpt, others = [], options = [] } = reply;
  if (kind === "hello") return html`<div class="bubble"><p>Hola. Escribe tu pregunta, por ejemplo: ¿cuántos días de vacaciones tengo?</p></div>`;
  if (kind === "thanks") return html`<div class="bubble"><p>De nada.</p></div>`;
  if (kind === "emergency") return html`<div class="bubble"><p><strong>Si hay peligro o alguien está herido, llama ahora:</strong></p><div class="buttons"><a class="button danger" href="tel:911">911</a>${medical && html`<a class="button outline" href=${`tel:${medical.replace(/[^\d+]/g, "")}`}>Servicio médico</a>`}${areaOf("vigilancia").phone && html`<a class="button outline" href=${`tel:${areaOf("vigilancia").phone.replace(/[^\d+]/g, "")}`}>Vigilancia</a>`}</div></div>`;
  if (kind === "live") return html`<div class="bubble"><p><strong>${reply.title}</strong></p><dl>${reply.lines.map(([name, value], i) => html`<div class=${name ? "meal" : ""} key=${i}>${name && html`<dt>${name}</dt>`}<dd>${value}</dd></div>`)}</dl><a class="link" href=${reply.href}>${reply.link}</a>${reply.isRule && html`<${Disclaimer} />`}</div>`;
  if (kind === "maybe") return html`<div class="bubble"><p>¿Cuál de estos buscas?</p><div class="chips">${options.map((option) => html`<button type="button" key=${option.id} class="chip text" onClick=${() => onOpen(option)}>${titleOf(option)}</button>`)}</div></div>`;
  if (kind === "none") return html`<div class="bubble"><p>No encontré eso en el reglamento. Prueba con otras palabras o pregunta en Recursos Humanos.</p><${Contact} /></div>`;
  const text = isWhole || !excerpt ? textOf(entry) : excerpt;
  return html`<div class="bubble"><p><strong class="text">${titleOf(entry)}</strong></p><p class="text">${text}</p><${Translate} text=${text} />
    ${excerpt && html`<button type="button" class="link" onClick=${() => setWhole(!isWhole)}>${isWhole ? "Ver solo la parte que contesta" : "Ver el artículo completo"}</button>`}${entry.source && html`<p class="hint"><span>Fuente: <span class="text">${entry.source}</span></span></p>`}
    ${others.length > 0 && html`<div class="chips">${others.map((other) => html`<button type="button" key=${other.id} class="chip text" onClick=${() => onOpen(other)}>${titleOf(other)}</button>`)}</div>`}
    <${Disclaimer} /><${Contact} /></div>`;
}
