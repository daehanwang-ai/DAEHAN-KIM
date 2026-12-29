// Tiempo extra, visto por el empleado: inscribirse, arrepentirse y pedir camión para ese día.
import { agendaOf, extraState, isOther, onDay } from "./agenda.js";
import { html, useState } from "./html.js";
import { api } from "./api.js";
import { Items, Month } from "./calendario.js";
import { RidePicker } from "./camion.js";
import { deptName } from "./gente.js";
import { LoginSheet, ProfileSheet } from "./identity.js";
import { translate } from "./idioma.js";
import { useNow } from "./live.js";
import { dayTitle } from "./logic.js";
import { countExtra, leave, loadPortal, openerOf, sawExtra, useStore } from "./store.js";
import { Choices, Dialog, Icon, ProblemText, TitleBar, toast, useAction } from "./ui.js";

/** Botón del renglón. Si el día es de otro departamento o hay camión, primero pregunta. */
export function JoinExtra({ extra }) {
  const [asks, setAsks] = useState(""); // "login", "profile", "join" o "leave"
  const { busy, problem, run } = useAction();
  const { today } = useStore();
  const now = useNow();
  const me = api.me();
  const isSigned = api.myExtra(extra.id) === "yes";
  const isSupport = isOther(extra, me?.dept);
  const state = extraState(extra, now);
  const save = async (answer, ride = null) => {
    const error = await run(() => api.joinExtra(extra, answer, ride));
    if (error?.code === "stale") return leave(true);
    if (error?.code === "refused") return loadPortal(); // cerraron las inscripciones o se canceló: el renglón lo dice
    if (error) return undefined;
    setAsks("");
    sawExtra(extra);
    toast(answer === "yes" ? `Inscripción guardada: ${translate(dayTitle(extra.day, today))}, ${extra.start} a ${extra.end}` : "Inscripción cancelada");
    return countExtra(extra.id, true);
  };
  const ask = () => (extra.bus || isOther(extra, api.me().dept) ? setAsks("join") : save("yes")); // el departamento se lee en este momento: la persona pudo acabar de decirlo
  const join = () => (!me ? setAsks("login") : !me.name || !me.dept || !me.phone ? setAsks("profile") : ask());
  const [day, title] = [dayTitle(extra.day, today), `Tiempo extra, ${dayTitle(extra.day, today).toLowerCase()}`];
  return html`<div class="join">
    ${state === "cancelled" ? html`<span class="badge bad">Cancelado</span>`
      : isSigned ? html`<button type="button" class="button small outline" disabled=${busy} aria-label=${`Inscrito el ${day}. Ver o cancelar`} onClick=${() => setAsks("leave")}>✓ Inscrito</button>`
      : state === "closed" ? html`<span class="badge">Cerrado</span>`
      : isSupport ? html`<button type="button" class="button small outline" disabled=${busy} aria-label=${`Ir como apoyo el ${day}`} onClick=${join}>${busy ? "Guardando" : "Ir como apoyo"}</button>`
      : html`<button type="button" class="button small" disabled=${busy} aria-label=${`Inscribirme el ${day}`} onClick=${join}>${busy ? "Guardando" : "Inscribirme"}</button>`}
    ${problem && !asks && html`<${ProblemText}>${problem}<//>`}
    ${asks === "login" && html`<${LoginSheet} onClose=${() => setAsks("")} />`}
    ${asks === "profile" && html`<${ProfileSheet} onClose=${() => setAsks("")} onSaved=${ask} />`}
    ${asks === "join" && html`<${JoinAsk} title=${title} extra=${extra} isSupport=${isSupport} busy=${busy} problem=${problem} onSave=${(ride) => save("yes", ride)} onClose=${() => setAsks("")} />`}
    ${asks === "leave" && html`<${Dialog} title=${title} onClose=${() => setAsks("")}><p><strong>${openerOf(extra)}</strong></p><p>${extra.start} a ${extra.end}</p>
      ${state === "open" ? html`<${ProblemText}>${problem}<//><button type="button" class="button outline" disabled=${busy} onClick=${() => save("no")}>${busy ? "Guardando" : "Cancelar mi inscripción"}</button>` : html`<p class="hint">Las inscripciones ya cerraron. Si no puedes ir, avisa a tu supervisor.</p>`}<//>`}
  </div>`;
}
/** Antes de inscribirse. [isSupport]: el día lo abrió otro departamento; no se impide, pero la persona lo confirma. */
function JoinAsk({ title, extra, isSupport, busy, problem, onSave, onClose }) {
  const data = useStore();
  const [needs, setNeeds] = useState("");
  const [ride, setRide] = useState({ route: "", stop: "" });
  const [wrong, setWrong] = useState(null);
  const same = data.extra.find((each) => each.id !== extra.id && each.day === extra.day && !each.cancelled && api.myExtra(each.id) === "yes");
  const send = (event) => {
    event.preventDefault();
    if (extra.bus && !needs) return setWrong("Elige si necesitas camión.");
    if (needs === "si" && !(ride.route && ride.stop)) return setWrong("Elige tu ruta y tu parada.");
    return onSave(needs === "si" ? ride : null);
  };
  return html`<${Dialog} title=${title} onClose=${onClose}><form class="stack" onSubmit=${send} novalidate><div><p><strong>${openerOf(extra)}</strong></p><p>${extra.start} a ${extra.end}</p></div>
    ${isSupport && html`<div class="note asks"><${Icon} name="warning" /><div><p>${`No es de tu departamento (${translate(deptName(data.depts, api.me().dept))}). Inscríbete solo si vas a apoyar a ${openerOf(extra)}.`}</p><p>En la lista quedará que vienes de otro departamento.</p></div></div>`}
    ${same && html`<p class="note"><${Icon} name="extra" /><span>${`Ya estás inscrito ese día: ${openerOf(same)}, ${translate(`${same.start} a ${same.end}`)}`}</span></p>`}
    ${extra.bus && html`<${Choices} label="¿Necesitas camión ese día?" options=${[["si", "Sí"], ["no", "No"]]} value=${needs} onChange=${(next) => { setNeeds(next); setWrong(null); }} />
      ${needs === "si" && html`<${RidePicker} value=${ride} onChange=${(next) => { setRide(next); setWrong(null); }} /><p class="hint">Transporte verá tu nombre y tu celular para llamarte si no subes.</p>`}`}
    <${ProblemText}>${wrong ?? problem}<//>
    <div class="buttons wide">${isSupport && html`<button type="button" class="button quiet" onClick=${onClose}>Cancelar</button>`}<button class="button" disabled=${busy}>${busy ? "Guardando" : isSupport ? "Inscribirme como apoyo" : "Inscribirme"}</button></div></form><//>`;
}

export function ExtraPage() {
  const data = useStore();
  const { today, extra } = data;
  const [month, setMonth] = useState((extra.find(({ day }) => day >= today)?.day ?? today).slice(0, 7));
  const [chosen, setChosen] = useState(null);
  const items = (from, to) => agendaOf({ ...data, master: [], areas: {} }, from, to, today).filter(({ type }) => type === "extra");
  const shown = chosen ? onDay(items(chosen, chosen), chosen) : items(today, "2999-12-31");
  const isTheirs = (item) => isOther(item.extra, api.me()?.dept);
  const [mine, theirs] = [shown.filter((item) => !isTheirs(item)), shown.filter(isTheirs)];
  const nothing = theirs.length ? (chosen ? "Ese día tu departamento no tiene tiempo extra." : "Por ahora tu departamento no tiene tiempo extra.") : chosen ? "Ese día no hay tiempo extra." : "Por ahora no hay tiempo extra.";
  return html`<div class="sheet"><${TitleBar}>Tiempo extra<//>
    <section class="block"><${Month} month=${month} onMonth=${(next) => { setMonth(next); setChosen(null); }} items=${items} chosen=${chosen} onChoose=${(day) => setChosen(day === chosen ? null : day)} /></section>
    <section class="block"><div class="section-head"><h2>${chosen ? dayTitle(chosen, today) : "Días disponibles"}</h2>${chosen && html`<button type="button" class="link" onClick=${() => setChosen(null)}>Ver todo</button>`}</div>
      ${mine.length ? html`<${Items} items=${mine} />` : html`<p class="hint">${nothing}</p>`}</section>
    ${theirs.length > 0 && html`<section class="block"><h2>De otros departamentos</h2><p class="hint">Te puedes inscribir si vas a apoyar.</p><${Items} items=${theirs} /></section>`}</div>`;
}
