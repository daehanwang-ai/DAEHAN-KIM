// Votos de una persona: encuestas, "voy a comer", platillos, avisos leídos y reportes del camión. Uno por pregunta, y se puede cambiar.
import { html, useState } from "./html.js";
import { api } from "./api.js";
import { LoginSheet } from "./identity.js";
import { mealOptions } from "./logic.js";
import { leave } from "./store.js";
import { Await, Choices, Icon, ProblemText, useAction, useLoad } from "./ui.js";

/** Lo que eligió la persona y cómo cambiarlo. [extra]: el problema, o la entrada si todavía no tiene cuenta. */
function useVote(area, ballot) {
  const [choice, setChoice] = useState(() => api.myVote(area, ballot));
  const [asksLogin, setAsksLogin] = useState(false);
  const { busy, problem, run } = useAction();
  const vote = async (next) => {
    if (!api.me()) return setAsksLogin(true);
    if (next === choice) return undefined;
    const error = await run(() => api.vote(area, ballot, next));
    if (!error) setChoice(next);
    if (error?.code === "stale") leave(true);
    return undefined;
  };
  return { choice, vote, busy, extra: html`<${ProblemText}>${problem}<//>${asksLogin && !api.me() && html`<${LoginSheet} onClose=${() => setAsksLogin(false)} />`}` };
}

export function VoteChips({ area, ballot, label, options, hint }) {
  const { choice, vote, extra } = useVote(area.id, ballot);
  return html`<div class="vote"><${Choices} label=${label} options=${options} value=${choice} onChange=${vote} /><p class="hint">${choice ? "Respuesta guardada. Puedes cambiarla." : hint}</p>${extra}</div>`;
}

// ---------------------------------------------------------------- Resultados
/** [counts]: { opción: votos }. [mine]: la que eligió esta persona. */
export function Tally({ options, counts, mine }) {
  const total = options.reduce((sum, [id]) => sum + counts[id], 0);
  const share = (id) => (total ? Math.round((counts[id] / total) * 100) : 0);
  return html`<dl class="bars tally">${options.map(([id, label]) => html`<div key=${id}><dt class="long">${label}${id === mine && html`<${Icon} name="check" label="Tu voto" />`}</dt>
    <dd><span class="track"><span class="bar" style=${{ width: `${share(id)}%` }}></span></span><span class="value">${counts[id]} (${share(id)} %)</span></dd></div>`)}</dl>`;
}
export function Results({ area, ballot, options, mine }) {
  const votes = useLoad(() => api.countVotes(area.id, ballot, options.map(([id]) => id)), [area.id, ballot]);
  return html`<${Await} of=${votes}>${(counts) => html`<${Tally} options=${options} counts=${counts} mine=${mine} />`}<//>`;
}

// ---------------------------------------------------------------- Publicaciones que piden respuesta
export const ballotOf = (post) => `post-${post.id}`;
export const pollOptions = (post) => post.options.map((label, i) => [`o${i + 1}`, label]);
export function Poll({ area, post }) {
  const options = pollOptions(post);
  const { choice, vote, busy, extra } = useVote(area.id, ballotOf(post));
  const [isChanging, setChanging] = useState(false);
  const [showsCount, setShowsCount] = useState(false); // sale al votar; en otra visita, solo si lo pide: contar gasta una lectura por opción
  const choose = async (id) => { await vote(id); setShowsCount(true); setChanging(false); };
  if (choice && !isChanging) return html`${showsCount ? html`<${Results} key=${choice} area=${area} ballot=${ballotOf(post)} options=${options} mine=${choice} />`
    : html`<p class="meta"><span class="badge done">Ya votaste</span><span class="text">${options.find(([id]) => id === choice)?.[1]}</span></p>`}
    <div class="buttons">${!showsCount && html`<button type="button" class="link" onClick=${() => setShowsCount(true)}>Ver resultado</button>`}<button type="button" class="link" onClick=${() => setChanging(true)}>Cambiar mi voto</button></div>`;
  return html`<div class="options" role="group" aria-label=${post.title}>${options.map(([id, label]) => html`<button type="button" key=${id} class="option" disabled=${busy} aria-pressed=${id === choice ? "true" : "false"} onClick=${() => choose(id)}>${label}</button>`)}</div>
    <p class="hint">Un voto por persona. Al votar ves el resultado.</p>${extra}`;
}
/** Aviso que pide confirmar la lectura. */
export function Ack({ area, post }) {
  const { choice, vote, busy, extra } = useVote(area.id, ballotOf(post));
  return choice ? html`<p class="meta"><span class="badge done">Confirmaste que lo leíste</span></p>`
    : html`<button type="button" class="button" disabled=${busy} onClick=${() => vote("ok")}><${Icon} name="check" />Enterado</button>${extra}`;
}

// ---------------------------------------------------------------- Comedor y transporte
const QUESTIONS = { desayuno: "¿Vas a desayunar aquí?", comida: "¿Vas a comer aquí?", cena: "¿Vas a cenar aquí?" };
export const mealBallot = (day, meal) => `meal-${day}-${meal}`;
export const MealAsk = ({ area, day, meal, dishes }) => html`<${VoteChips} key=${mealBallot(day, meal)} area=${area} ballot=${mealBallot(day, meal)} label=${QUESTIONS[meal]} options=${mealOptions(dishes)} hint="Así el comedor prepara la cantidad correcta." />`;

export const LIKES = [["up", "Me gustó"], ["down", "No me gustó"]];
export const dishBallot = (dish) => `dish-${dish.id}`;
export function DishVote({ dish }) {
  const { choice, vote, extra } = useVote("comedor", dishBallot(dish));
  return html`<span class="thumbs" role="group" aria-label=${dish.name}>${LIKES.map(([id, label]) => html`<button type="button" key=${id} class="icon-button" aria-pressed=${id === choice ? "true" : "false"} onClick=${() => vote(id)}><${Icon} name=${id} label=${label} /></button>`)}</span>${extra}`;
}

export const RIDE = [["lugar", "Con lugar"], ["lleno", "Lleno"], ["nopaso", "No pasó"]];
export const rideBallot = (post, today) => `bus-${post.id}-${today}`;
export const RideReport = ({ area, post, today }) => html`<${VoteChips} area=${area} ballot=${rideBallot(post, today)} label="¿Cómo va hoy este camión?" options=${RIDE} hint="Transporte y Servicios Generales ven cuántas personas lo reportan, no quiénes." />`;
