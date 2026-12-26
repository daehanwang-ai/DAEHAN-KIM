// Tiempo extra, visto por el empleado: inscribirse, arrepentirse y pedir camión para ese día.
import { agendaOf, extraState, onDay } from "./agenda.js";
import { html, useState } from "./html.js";
import { api } from "./api.js";
import { Items, Month } from "./calendario.js";
import { RidePicker } from "./camion.js";
import { LoginSheet, ProfileSheet } from "./identity.js";
import { translate } from "./idioma.js";
import { useNow } from "./live.js";
import { dayTitle } from "./logic.js";
import { countExtra, leave, loadPortal, sawExtra, useStore } from "./store.js";
import { Choices, Dialog, ProblemText, TitleBar, toast, useAction } from "./ui.js";

/** Botón del renglón. Si ese día hay camión, primero pregunta si lo necesita. */
export function JoinExtra({ extra }) {
  const [asks, setAsks] = useState(""); // "login", "profile", "ride" o "leave"
  const { busy, problem, run } = useAction();
  const { today } = useStore();
  const now = useNow();
  const me = api.me();
  const isSigned = api.myExtra(extra.id) === "yes";
  const state = extraState(extra, me?.dept ?? "", now);
  const save = async (answer, ride = null) => {
    const error = await run(() => api.joinExtra(extra, answer, ride));
    if (error?.code === "stale") return leave(true);
    if (error?.code === "refused") return loadPortal(); // cerraron las inscripciones o cambió su departamento: el renglón lo dice
    if (error) return undefined;
    setAsks("");
    sawExtra(extra);
    toast(answer === "yes" ? `Inscripción guardada: ${translate(dayTitle(extra.day, today))}, ${extra.start} a ${extra.end}` : "Inscripción cancelada");
    return countExtra(extra.id, true);
  };
  const join = () => {
    if (!me) return setAsks("login");
    if (!me.name || !me.dept || !me.phone) return setAsks("profile");
    return extra.bus ? setAsks("ride") : save("yes");
  };
  const title = `Tiempo extra, ${dayTitle(extra.day, today).toLowerCase()}`;
  return html`<div class="join">
    ${state === "cancelled" ? html`<span class="badge bad">Cancelado</span>`
      : isSigned ? html`<button type="button" class="button small outline" disabled=${busy} aria-label=${`Inscrito el ${dayTitle(extra.day, today)}. Ver o cancelar`} onClick=${() => setAsks("leave")}>✓ Inscrito</button>`
      : state === "open" || (state === "other" && !me?.dept) ? html`<button type="button" class="button small" disabled=${busy} aria-label=${`Inscribirme el ${dayTitle(extra.day, today)}`} onClick=${join}>${busy ? "Guardando" : "Inscribirme"}</button>`
      : state === "closed" ? html`<span class="badge">Cerrado</span>` : html`<span class="badge">Otro depto.</span>`}
    ${problem && !asks && html`<${ProblemText}>${problem}<//>`}
    ${asks === "login" && html`<${LoginSheet} onClose=${() => setAsks("")} />`}
    ${asks === "profile" && html`<${ProfileSheet} onClose=${() => setAsks("")} onSaved=${() => (extra.bus ? setAsks("ride") : save("yes"))} />`}
    ${asks === "ride" && html`<${RideAsk} title=${title} extra=${extra} busy=${busy} problem=${problem} onSave=${(ride) => save("yes", ride)} onClose=${() => setAsks("")} />`}
    ${asks === "leave" && html`<${Dialog} title=${title} onClose=${() => setAsks("")}><p>${extra.start} a ${extra.end}</p>
      ${state === "open" ? html`<${ProblemText}>${problem}<//><button type="button" class="button outline" disabled=${busy} onClick=${() => save("no")}>${busy ? "Guardando" : "Cancelar mi inscripción"}</button>` : html`<p class="hint">Las inscripciones ya cerraron. Si no puedes ir, avisa a tu supervisor.</p>`}<//>`}
  </div>`;
}
function RideAsk({ title, extra, busy, problem, onSave, onClose }) {
  const [needs, setNeeds] = useState("");
  const [ride, setRide] = useState({ route: "", stop: "" });
  const [wrong, setWrong] = useState(null);
  const send = (event) => {
    event.preventDefault();
    if (!needs) return setWrong("Elige si necesitas camión.");
    if (needs === "si" && !(ride.route && ride.stop)) return setWrong("Elige tu ruta y tu parada.");
    return onSave(needs === "si" ? ride : null);
  };
  return html`<${Dialog} title=${title} onClose=${onClose}><form class="stack" onSubmit=${send} novalidate><p>${extra.start} a ${extra.end}</p>
    <${Choices} label="¿Necesitas camión ese día?" options=${[["si", "Sí"], ["no", "No"]]} value=${needs} onChange=${(next) => { setNeeds(next); setWrong(null); }} />
    ${needs === "si" && html`<${RidePicker} value=${ride} onChange=${(next) => { setRide(next); setWrong(null); }} /><p class="hint">Transporte verá tu nombre y tu celular para llamarte si no subes.</p>`}
    <${ProblemText}>${wrong ?? problem}<//><button class="button" disabled=${busy}>${busy ? "Guardando" : "Inscribirme"}</button></form><//>`;
}

export function ExtraPage() {
  const data = useStore();
  const { today, extra } = data;
  const [month, setMonth] = useState((extra.find(({ day }) => day >= today)?.day ?? today).slice(0, 7));
  const [chosen, setChosen] = useState(null);
  const items = (from, to) => agendaOf({ ...data, master: [], areas: {} }, from, to, today).filter(({ type }) => type === "extra");
  const coming = items(today, "2999-12-31");
  const shown = chosen ? onDay(items(chosen, chosen), chosen) : coming;
  return html`<div class="sheet"><${TitleBar}>Tiempo extra<//>
    <section class="block"><${Month} month=${month} onMonth=${(next) => { setMonth(next); setChosen(null); }} items=${items} chosen=${chosen} onChoose=${(day) => setChosen(day === chosen ? null : day)} /></section>
    <section class="block"><div class="section-head"><h2>${chosen ? dayTitle(chosen, today) : "Días disponibles"}</h2>${chosen && html`<button type="button" class="link" onClick=${() => setChosen(null)}>Ver todo</button>`}</div>
      ${shown.length ? html`<${Items} items=${shown} />` : html`<p class="hint">${chosen ? "Ese día no hay tiempo extra." : "Por ahora no hay tiempo extra."}</p>`}</section></div>`;
}
