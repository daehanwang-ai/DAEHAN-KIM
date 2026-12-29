// Camión: cada persona elige su parada una vez, y sus días cuando quiera. Transporte recibe la lista y llama a quien no subió.
import { isRunning } from "./agenda.js";
import { html, useState } from "./html.js";
import { api } from "./api.js";
import { canMove, phoneTitle, rideDays } from "./gente.js";
import { LoginSheet, ProfileSheet } from "./identity.js";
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

/**
 * La persona elige su parada tocándola en la ruta, una sola vez. Antes pide lo que falte: entrar o completar los datos.
 * [place]: { route, stop } que tocó. Sin él, cambia los días de la parada que ya tiene.
 */
export function RideDialog({ place = null, onClose }) {
  const { today, rides } = useStore();
  const [, redraw] = useState(0);
  const loading = useLoad(() => loadRides(true), [api.me()?.number]); // pudo elegir desde otro teléfono: se pregunta en ese momento
  const { busy, problem, run } = useAction();
  const me = api.me();
  if (!me) return html`<${LoginSheet} onClose=${onClose} />`;
  if (!(me.name && me.phone && me.dept)) return html`<${ProfileSheet} onClose=${onClose} onSaved=${() => redraw((n) => n + 1)} />`;
  if (!loading.data) return html`<${Dialog} title="Mi parada" onClose=${onClose}><${Await} of=${loading}>${() => null}<//><//>`;
  const routes = liveRoutes(today);
  const { week } = rides ?? {};
  const { route, stop } = place ?? week;
  const isMine = week?.route === route && week.stop === stop;
  const post = routes.find(({ id }) => id === route);
  if (week && !isMine && !canMove(week, routes)) return html`<${Taken} week=${week} routes=${routes} onClose=${onClose} />`;
  const save = async (days) => {
    const error = await run(() => api.saveRide("week", { route, stop, days, skip: week?.skip ?? [], free: isMine && week.free }));
    if (error?.code === "stale") return leave(true);
    if (error) return undefined;
    toast(isMine ? "Días guardados" : "Parada guardada");
    await loadRides();
    return onClose();
  };
  return html`<${RideForm} post=${post} stop=${stop} days=${week?.days.length ? week.days : null} isNew=${!isMine} busy=${busy} problem=${problem} onSave=${save} onClose=${onClose} />`;
}
/** Ya eligió otra parada: solo transporte puede permitirle cambiarla. */
function Taken({ week, routes, onClose }) {
  const post = routes.find(({ id }) => id === week.route);
  const { phone } = areaOf("transporte");
  return html`<${Dialog} title="Ya elegiste tu parada" onClose=${onClose}><p><strong>${routeName(post)}</strong><br /><span class="text">${`${post.stops.find(({ name }) => name === week.stop).time} ${week.stop}`}</span></p>
    <p>La parada se elige una sola vez. Si necesitas cambiarla, pide a transporte que te lo permita.</p>
    <div class="buttons wide">${phone && html`<a class="button outline" href=${`tel:${phone.replace(/[^\d+]/g, "")}`}><${Icon} name="phone" />Llamar</a>`}<button type="button" class="button" onClick=${onClose}>Listo</button></div><//>`;
}

/** Lo que la persona tiene inscrito: su parada, los días que no sube y los días sueltos de tiempo extra. */
export function MyRide() {
  const data = useStore();
  const { today, extra } = data;
  const known = api.knownRides();
  const rides = data.rides ?? (known.week ? known : null); // lo que ya sabe este teléfono se ve mientras contesta el servidor
  const [asks, setAsks] = useState(""); // "days" o "leave"
  const loading = useLoad(() => loadRides(true), [api.me()?.number]); // transporte pudo permitirle elegir otra parada
  const { busy, problem, run } = useAction();
  const save = async (work, message) => {
    const error = await run(work);
    if (error?.code === "stale") return leave(true);
    if (!error) { toast(message); setAsks(""); await loadRides(); }
    return undefined;
  };
  const routes = liveRoutes(today);
  const stopOf = ({ route, stop }) => { const post = routes.find(({ id }) => id === route); return { post, time: post?.stops.find(({ name }) => name === stop)?.time }; };
  const { week, ...days } = rides ?? {};
  const { post, time } = week ? stopOf(week) : {};
  const single = Object.entries(days).filter(([day]) => day >= today).sort();
  const skip = (day) => save(() => api.saveRide("week", { ...week, skip: week.skip.includes(day) ? week.skip.filter((other) => other !== day) : [...week.skip, day] }), week.skip.includes(day) ? "Listo, te esperan ese día" : "Avisado: ese día no subes");
  if (!routes.length && !week) return null; // todavía no hay a qué inscribirse
  const isRider = week?.days.length > 0;
  return html`<section class="block"><h2>Mi camión</h2>
    ${!rides && api.me() ? html`<${Await} of=${loading}>${() => null}<//>` : week ? html`<div><strong>${post ? routeName(post) : "Tu ruta ya no está publicada"}</strong><p class="text">${[time, week.stop].filter(Boolean).join(" ")}</p>
          ${canMove(week, routes) ? html`<p class="hint">${week.free && time ? "Transporte te permite elegir otra parada: tócala en tu ruta." : "Esa parada ya no está en la ruta. Toca otra para que te esperen."}</p>` : !isRider && html`<p class="hint">No estás usando el camión. Tu parada sigue siendo la misma.</p>`}</div>
        ${post && isRider && html`<fieldset class="choices"><legend>Toca el día que no vas a subir</legend><div class="chips">${rideDays(week, today, 5).map((day) => {
          const runs = isRunning(data, week.route, day, today);
          return html`<button type="button" key=${day} class="chip" disabled=${busy || !runs} aria-pressed=${runs && !week.skip.includes(day) ? "true" : "false"} onClick=${() => skip(day)}>${dayTitle(day, today)}${!runs ? ": sin camión" : week.skip.includes(day) ? ": no subo" : ""}</button>`;
        })}</div></fieldset>`}
        <${ProblemText}>${problem}<//><div class="buttons">${time && html`<button type="button" class="button outline small" onClick=${() => setAsks("days")}>${isRider ? "Cambiar mis días" : "Volver a subir"}</button>`}${isRider && html`<button type="button" class="link danger" onClick=${() => setAsks("leave")}>Ya no lo necesito</button>`}</div>`
      : html`<p>Abre tu ruta y toca la parada donde subes. Se elige una sola vez. Si un día no subes, transporte te llama para saber si todo está bien.</p>`}
    ${single.length > 0 && html`<ul class="rows">${single.map(([day, ride]) => html`<li key=${day}><div class="row-link"><span><strong>${dayTitle(day, today)}${extra.some((each) => each.day === day) ? ", tiempo extra" : ""}</strong><small class="text">${[stopOf(ride).post && routeName(stopOf(ride).post), stopOf(ride).time, ride.stop].filter(Boolean).join(", ")}</small></span><button type="button" class="link danger" disabled=${busy} aria-label=${`Quitar mi lugar del ${dayTitle(day, today)}`} onClick=${() => save(() => api.leaveRide(day), "Lugar cancelado")}>Quitar</button></div></li>`)}</ul>`}
    ${asks === "days" && html`<${RideDialog} onClose=${() => setAsks("")} />`}
    ${asks === "leave" && html`<${Confirm} title="Dejar mi lugar en el camión" action="Dejar mi lugar" busy=${busy} problem=${problem} onConfirm=${() => save(() => api.saveRide("week", { ...week, days: [], skip: [] }), "Tu lugar quedó libre")} onClose=${() => setAsks("")}>Transporte ya no te espera. Si vuelves a necesitarlo, será en la misma parada.<//>`}
  </section>`;
}

function RideForm({ post, stop, days: saved, isNew, busy, problem, onSave, onClose }) {
  const [days, setDays] = useState(saved ?? [1, 2, 3, 4, 5]);
  const [wrong, setWrong] = useState(null);
  const send = (event) => {
    event.preventDefault();
    if (!days.length) return setWrong("Elige al menos un día.");
    return onSave(days);
  };
  return html`<${Dialog} title=${isNew ? "¿Subes en esta parada?" : "Mis días de camión"} onClose=${onClose}><form class="stack" onSubmit=${send} novalidate>
    <p><strong>${routeName(post)}</strong></p><div class="arrival"><small class="text">${stop}</small><strong>${post.stops.find(({ name }) => name === stop).time}</strong></div>
    <${DayChips} label="Días que lo tomas" value=${days} onChange=${(next) => { setDays(next); setWrong(null); }} />
    ${isNew && html`<p class="note"><${Icon} name="warning" /><span><strong>La parada se elige una sola vez.</strong> Los días sí los puedes cambiar.</span></p>`}
    <p class="note"><${Icon} name="phone" /><span>Transporte verá tu nombre y tu celular (${phoneTitle(api.me().phone)}) para llamarte si no subes.</span></p>
    <${ProblemText}>${wrong ?? problem}<//><button class="button" disabled=${busy}>${busy ? "Guardando" : isNew ? "Elegir esta parada" : "Guardar"}</button></form><//>`;
}
