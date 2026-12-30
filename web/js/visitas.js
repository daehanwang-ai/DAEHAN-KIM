// Visitas, vistas por el empleado: registrar quién viene y saber si quedó autorizado. Las autoriza Servicios Generales.
import { html, useState } from "./html.js";
import { api } from "./api.js";
import { cleanName, cleanPlates, NAME, peopleTitle, VISIT_STATUS, visitProblem } from "./gente.js";
import { LoginSheet, ProfileSheet } from "./identity.js";
import { translate } from "./idioma.js";
import { addDays, dayTitle, LIMITS } from "./logic.js";
import { leave, loadMine, useStore, visitsToday, watchVisit } from "./store.js";
import { Translate } from "./traducir.js";
import { Dialog, Field, Icon, ProblemText, useAction } from "./ui.js";

export const VisitBadge = ({ status }) => html`<span class=${`badge ${VISIT_STATUS[status][1]}`}>${VISIT_STATUS[status][0]}</span>`;
/** "mar 29 dic, 10:00, 2 personas, ABC-123-D" */
export const VisitFacts = ({ visit }) => {
  const { today } = useStore();
  const { day, time, people, plates } = visit;
  return html`<p class="meta"><span>${[translate(dayTitle(day, today)), time].filter(Boolean).join(", ")}</span><span>${peopleTitle(people)}</span>${plates ? html`<span>Placas: <span class="text">${plates}</span></span>` : html`<span>Sin vehículo</span>`}</p>`;
};

/** En la página de Vigilancia: el botón para registrar y las visitas que vienen. */
export function Visits() {
  const { visits } = useStore();
  const [isOpen, setOpen] = useState(false);
  return html`<section class="block"><h2>Visitas</h2>
    ${visits.length > 0 && html`<ul class="rows">${visits.map((visit) => html`<li key=${visit.id} class="visit"><p class="spaced"><strong class="text">${visit.name}</strong><${VisitBadge} status=${visit.status} /></p><${VisitFacts} visit=${visit} />
      ${visit.reply && html`<p class="text">${visit.reply}</p><${Translate} text=${visit.reply} />`}</li>`)}</ul>`}
    <button type="button" class="button" onClick=${() => setOpen(true)}><${Icon} name="guests" />Registrar visita</button>
    ${isOpen && html`<${VisitSheet} onClose=${() => setOpen(false)} />`}</section>`;
}

function VisitSheet({ onClose }) {
  const { today } = useStore();
  const [, redraw] = useState(0);
  const [visit, setVisit] = useState({ name: "", people: "1", plates: "", day: "", time: "", reason: "" });
  const [wrong, setWrong] = useState(null);
  const [isDone, setDone] = useState(false);
  const { busy, problem, run } = useAction();
  const me = api.me();
  if (!me) return html`<${LoginSheet} onClose=${onClose} />`;
  if (!(me.name && me.phone && me.dept)) return html`<${ProfileSheet} onClose=${onClose} onSaved=${() => redraw((n) => n + 1)} />`;
  const edit = (field) => (value) => { setVisit((old) => ({ ...old, [field]: value })); if (wrong?.field === field) setWrong(null); };
  const send = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const bad = visitProblem(visit, today);
    setWrong(bad);
    if (bad) return form.elements[bad.field].focus();
    const clean = { ...visit, name: cleanName(visit.name), people: Number(visit.people), plates: cleanPlates(visit.plates), reason: visit.reason.trim() };
    const error = await run(async () => watchVisit({ id: await api.sendVisit(clean, visitsToday()), day: clean.day }));
    if (error?.code === "stale") return leave(true);
    if (error) return undefined;
    setDone(true);
    return loadMine();
  };
  if (isDone) return html`<${Dialog} title="Registrar visita" onClose=${onClose}><div class="done" role="status"><${Icon} name="check" /><h3>Visita registrada</h3><p>Falta que Servicios Generales la autorice. Aquí mismo te avisamos lo que decidan.</p><button type="button" class="button" onClick=${onClose}>Listo</button></div><//>`;
  const field = (name) => ({ name, value: visit[name], isWrong: wrong?.field === name, onInput: edit(name) });
  return html`<${Dialog} title="Registrar visita" onClose=${onClose}><form class="stack" onSubmit=${send} novalidate>
      <${Field} label="Nombre del visitante" hint="Si vienen varios, escribe el de quien los representa." ...${field("name")} max=${NAME} autocomplete="off" autocapitalize="words" />
      <${Field} label="¿Cuántas personas vienen?" ...${field("people")} type="number" inputmode="numeric" min="1" />
      <${Field} label="Placas del vehículo (opcional)" hint="Si son varios, sepáralas con una coma." ...${field("plates")} max=${LIMITS.plates} autocomplete="off" autocapitalize="characters" spellcheck=${false} />
      <div><${Field} label="¿Qué día vienen?" ...${field("day")} type="date" min=${today} />
        <div class="chips">${[0, 1].map((days) => { const day = addDays(today, days); return html`<button type="button" key=${days} class="chip" aria-pressed=${visit.day === day ? "true" : "false"} onClick=${() => edit("day")(day)}>${dayTitle(day, today)}</button>`; })}</div></div>
      <${Field} label="Hora de llegada (opcional)" ...${field("time")} type="time" />
      <${Field} label="Empresa o motivo (opcional)" ...${field("reason")} max=${LIMITS.reason} autocomplete="off" />
      <p class="note"><${Icon} name="shield" /><span>Servicios Generales y Vigilancia ven estos datos, tu nombre y tu celular.</span></p>
      <${ProblemText}>${wrong?.text ?? problem}<//>
      <button class="button" disabled=${busy}>${busy ? "Enviando" : "Registrar visita"}</button></form><//>`;
}
