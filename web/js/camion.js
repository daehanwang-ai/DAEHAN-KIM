// Inscripción al camión: ruta, parada y días. Transporte recibe la lista y llama a quien no subió.
import { isRunning } from "./agenda.js";
import { html, useState } from "./html.js";
import { api } from "./api.js";
import { phoneTitle, rideDays } from "./gente.js";
import { LoginSheet, ProfileSheet } from "./identity.js";
import { writeStop } from "./live.js";
import { dayTitle, isLive, routeName } from "./logic.js";
import { areaOf, leave, loadRides, useStore } from "./store.js";
import { Await, Confirm, Dialog, Icon, ProblemText, Select, toast, useAction, useLoad } from "./ui.js";

const WEEK = [[1, "Lun"], [2, "Mar"], [3, "Mié"], [4, "Jue"], [5, "Vie"], [6, "Sáb"], [0, "Dom"]];
export const liveRoutes = (today) => areaOf("transporte").posts.filter((post) => post.kind === "route" && post.stops.length && isLive(post, today)).sort((a, b) => routeName(a).localeCompare(routeName(b), "es", { numeric: true }));
export const DayChips = ({ label, value, onChange }) => html`<fieldset class="choices"><legend>${label}</legend><div class="chips">${WEEK.map(([day, name]) => html`<button type="button" key=${day} class="chip" aria-pressed=${value.includes(day) ? "true" : "false"} onClick=${() => onChange(value.includes(day) ? value.filter((other) => other !== day) : [...value, day])}>${name}</button>`)}</div></fieldset>`;

export function RidePicker({ value, onChange }) {
  const { today } = useStore();
  const routes = liveRoutes(today);
  const route = routes.find(({ id }) => id === value.route);
  if (!routes.length) return html`<p class="hint">Transporte todavía no publica las rutas.</p>`;
  return html`<${Select} label="Ruta" options=${routes.map((post) => [post.id, routeName(post)])} value=${value.route} onChange=${(id) => onChange({ route: id, stop: "" })} />
    ${route && html`<${Select} label="Parada" options=${route.stops.map(({ time, name }) => [name, `${time} ${name}`])} value=${value.stop} onChange=${(stop) => onChange({ ...value, stop })} />`}`;
}

/** Inscripción de todas las semanas. Antes pide lo que falte: entrar o completar los datos. [first]: { route, stop } que ya eligió en la lista de rutas. */
export function RideDialog({ first = null, onClose }) {
  const { rides } = useStore();
  const [, redraw] = useState(0);
  const loading = useLoad(loadRides, [api.me()?.number]);
  const { busy, problem, run } = useAction();
  const me = api.me();
  if (!me) return html`<${LoginSheet} onClose=${onClose} />`;
  if (!(me.name && me.phone && me.dept)) return html`<${ProfileSheet} onClose=${onClose} onSaved=${() => redraw((n) => n + 1)} />`;
  if (!rides) return loading.error && html`<${Dialog} title="Inscribirme al camión" onClose=${onClose}><${ProblemText}>Sin conexión. Revisa tu señal e inténtalo de nuevo.<//><//>`;
  const save = async (ride) => {
    const error = await run(() => api.saveRide("week", ride));
    if (error?.code === "stale") return leave(true);
    if (error) return undefined;
    toast("Inscripción guardada");
    await loadRides();
    return onClose();
  };
  return html`<${RideForm} ride=${{ ...rides.week, ...first }} skip=${rides.week?.skip ?? []} busy=${busy} problem=${problem} onSave=${save} onClose=${onClose} />`;
}

/** Lo que la persona tiene inscrito: su ruta, los días que no sube y los días sueltos de tiempo extra. */
export function MyRide() {
  const data = useStore();
  const { today, extra, rides } = data;
  const [asks, setAsks] = useState(""); // "form" o "leave"
  const loading = useLoad(loadRides, [api.me()?.number]);
  const { busy, problem, run } = useAction();
  const save = async (when, ride, message) => {
    const error = await run(() => (ride ? api.saveRide(when, ride) : api.leaveRide(when)));
    if (error?.code === "stale") return leave(true);
    if (!error) { toast(message); setAsks(""); await loadRides(); }
    return undefined;
  };
  const routes = liveRoutes(today);
  const stopOf = ({ route, stop }) => { const post = routes.find(({ id }) => id === route); return { post, time: post?.stops.find(({ name }) => name === stop)?.time }; };
  const { week, ...days } = rides ?? {};
  const { post, time } = week ? stopOf(week) : {};
  const single = Object.entries(days).filter(([day]) => day >= today).sort();
  const skip = (day) => save("week", { ...week, skip: week.skip.includes(day) ? week.skip.filter((other) => other !== day) : [...week.skip, day] }, week.skip.includes(day) ? "Listo, te esperan ese día" : "Avisado: ese día no subes");
  if (!routes.length && !week) return null; // todavía no hay a qué inscribirse
  return html`<section class="block"><h2>Mi camión</h2>
    ${!rides && api.me() ? html`<${Await} of=${loading}>${() => null}<//>` : week ? html`<div><strong>${post ? routeName(post) : "Tu ruta ya no está publicada"}</strong><p class="text">${[time, week.stop].filter(Boolean).join(" ")}</p>${post && !time && html`<p class="hint">Esa parada ya no está en la ruta. Elige otra.</p>`}</div>
        ${post && html`<fieldset class="choices"><legend>Toca el día que no vas a subir</legend><div class="chips">${rideDays(week, today, 5).map((day) => {
          const runs = isRunning(data, week.route, day, today);
          return html`<button type="button" key=${day} class="chip" disabled=${busy || !runs} aria-pressed=${runs && !week.skip.includes(day) ? "true" : "false"} onClick=${() => skip(day)}>${dayTitle(day, today)}${!runs ? ": sin camión" : week.skip.includes(day) ? ": no subo" : ""}</button>`;
        })}</div></fieldset>`}
        <${ProblemText}>${problem}<//><div class="buttons"><button type="button" class="button outline small" onClick=${() => setAsks("form")}>Cambiar ruta o días</button><button type="button" class="link danger" onClick=${() => setAsks("leave")}>Darme de baja</button></div>`
      : html`<p>Inscríbete para apartar tu lugar. Si un día no subes, transporte te llama para saber si todo está bien.</p><button type="button" class="button" onClick=${() => setAsks("form")}>Inscribirme al camión</button>`}
    ${single.length > 0 && html`<ul class="rows">${single.map(([day, ride]) => html`<li key=${day}><div class="row-link"><span><strong>${dayTitle(day, today)}${extra.some((each) => each.day === day) ? ", tiempo extra" : ""}</strong><small class="text">${[stopOf(ride).post && routeName(stopOf(ride).post), stopOf(ride).time, ride.stop].filter(Boolean).join(", ")}</small></span><button type="button" class="link danger" disabled=${busy} aria-label=${`Quitar mi lugar del ${dayTitle(day, today)}`} onClick=${() => save(day, null, "Lugar cancelado")}>Quitar</button></div></li>`)}</ul>`}
    ${asks === "form" && html`<${RideDialog} onClose=${() => setAsks("")} />`}
    ${asks === "leave" && html`<${Confirm} title="Darme de baja del camión" action="Darme de baja" busy=${busy} problem=${problem} onConfirm=${() => save("week", null, "Ya no estás inscrito al camión")} onClose=${() => setAsks("")}>Tu lugar queda libre. Puedes volver a inscribirte cuando quieras.<//>`}
  </section>`;
}

function RideForm({ ride, skip, busy, problem, onSave, onClose }) {
  const [place, setPlace] = useState({ route: ride?.route ?? "", stop: ride?.stop ?? "" });
  const [days, setDays] = useState(ride?.days ?? [1, 2, 3, 4, 5]);
  const [wrong, setWrong] = useState(null);
  const { today } = useStore();
  const send = (event) => {
    event.preventDefault();
    if (!(place.route && place.stop)) return setWrong("Elige tu ruta y tu parada.");
    if (!days.length) return setWrong("Elige al menos un día.");
    writeStop({ route: routeName(liveRoutes(today).find(({ id }) => id === place.route)), stop: place.stop }); // el inicio dice cuánto falta para que pase
    return onSave({ ...place, days, skip });
  };
  return html`<${Dialog} title="Inscribirme al camión" onClose=${onClose}><form class="stack" onSubmit=${send} novalidate>
    <${RidePicker} value=${place} onChange=${(next) => { setPlace(next); setWrong(null); }} />
    <${DayChips} label="Días que lo tomas" value=${days} onChange=${(next) => { setDays(next); setWrong(null); }} />
    <p class="note"><${Icon} name="phone" /><span>Transporte verá tu nombre y tu celular (${phoneTitle(api.me().phone)}) para llamarte si no subes.</span></p>
    <${ProblemText}>${wrong ?? problem}<//><button class="button" disabled=${busy}>${busy ? "Guardando" : "Guardar"}</button></form><//>`;
}
