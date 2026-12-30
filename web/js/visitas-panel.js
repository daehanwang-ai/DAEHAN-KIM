// Panel de visitas: Servicios Generales las autoriza; Vigilancia ve quién llega cada día, sin poder decidir.
import { html, useEffect, useState } from "./html.js";
import { api } from "./api.js";
import { Download, readVisits } from "./descargar.js";
import { deptName, peopleTitle, phoneTitle, telOf, whatsappOf } from "./gente.js";
import { rangeOf } from "./libros.js";
import { addDays, dayTitle, LIMITS, periodOf } from "./logic.js";
import { useStore } from "./store.js";
import { Translate } from "./traducir.js";
import { Await, Dialog, Empty, Field, Icon, ProblemText, toast, useAction, useLoad, useReturn } from "./ui.js";
import { VisitBadge, VisitFacts } from "./visitas.js";

const RANK = { yes: 0, new: 1, no: 2 };
/** Mensaje para quien la registró: la página avisa sola, pero solo cuando está abierta. */
const decisionText = ({ host, name, people, day, status, reply }, today) => `Hola, ${host}. Tu visita del ${dayTitle(day, today).toLowerCase()} (${name}, ${peopleTitle(people)}) ${status === "yes" ? "quedó autorizada" : "no fue autorizada"}.${reply ? ` ${reply}` : ""}`;

export function VisitsPanel({ isOwner, onChanged }) {
  const { today, depts } = useStore();
  const [day, setDay] = useState(today);
  const [turn, setTurn] = useState(0); // sube al decidir una de las del día: la lista de espera se vuelve a leer
  const list = useLoad(() => api.listVisits(day), [day]);
  useReturn(list.reload);
  const changed = () => { list.reload(); onChanged?.(); };
  return html`${isOwner && html`<${WaitingVisits} turn=${turn} showsEmpty onChanged=${changed} />`}
    <section class="box"><div class="section-head"><h2>Visitas del día</h2><div class="period-nav"><button type="button" class="icon-button" onClick=${() => setDay(addDays(day, -1))}><${Icon} name="previous" label="Día anterior" /></button><strong>${dayTitle(day, today)}</strong><button type="button" class="icon-button" onClick=${() => setDay(addDays(day, 1))}><${Icon} name="next" label="Día siguiente" /></button></div></div>
      <${Await} of=${list}>${(visits) => { const coming = visits.filter(({ status }) => status === "yes"); return visits.length ? html`<p class="hint">Autorizadas: ${coming.length}, ${peopleTitle(coming.reduce((sum, { people }) => sum + people, 0))}</p>
        <ul class="rows">${[...visits].sort((a, b) => RANK[a.status] - RANK[b.status] || (a.time || "99").localeCompare(b.time || "99")).map((visit) => html`<${Visit} key=${visit.id} visit=${visit} isOwner=${isOwner} onChanged=${() => { setTurn(turn + 1); changed(); }} />`)}</ul>` : html`<${Empty} title="Nadie registró visitas para ese día" />`; }}<//>
      <div class="buttons"><${Download} name="visitas" start=${rangeOf(periodOf("month", day))} read=${(from, to) => readVisits(from, to, depts)} hint="Las visitas que llegan en esas fechas y si se autorizaron." /></div></section>`;
}

/** Las que esperan la decisión de Servicios Generales, primero las que llegan antes. También sale en el Resumen. [turn]: cambia cuando hay que volver a leerlas, sin que la lista desaparezca mientras tanto. */
export function WaitingVisits({ turn = 0, showsEmpty, onChanged }) {
  const list = useLoad(() => api.listNewVisits(), []);
  useReturn(list.reload);
  useEffect(() => { if (turn) list.reload(); }, [turn]);
  if (!showsEmpty && !list.data?.length) return null;
  return html`<section class="box"><h2>Visitas por autorizar</h2><${Await} of=${list}>${(visits) => (visits.length
    ? html`<ul class="rows">${[...visits].sort((a, b) => (`${a.day}${a.time}` < `${b.day}${b.time}` ? -1 : 1)).map((visit) => html`<${Visit} key=${visit.id} visit=${visit} isOwner onChanged=${() => { list.reload(); onChanged?.(); }} />`)}</ul>`
    : html`<${Empty} title="Ninguna visita espera respuesta" />`)}<//></section>`;
}

function Visit({ visit, isOwner, onChanged }) {
  const { depts, today } = useStore();
  const [isDenying, setDenying] = useState(false);
  const [reply, setReply] = useState("");
  const { busy, problem, run } = useAction();
  const { name, status, host, dept, phone, reason } = visit;
  const decide = async (next) => {
    if (await run(() => api.decideVisit(visit, next, next === "no" ? reply : ""))) return;
    setDenying(false);
    toast(next === "yes" ? "Visita autorizada. A quien la registró le aparece un aviso." : "Visita no autorizada. A quien la registró le aparece un aviso.");
    onChanged();
  };
  return html`<li class="record"><div><p class="meta"><strong class="text">${name}</strong><${VisitBadge} status=${status} /></p><${VisitFacts} visit=${visit} />
      ${reason && html`<p class="text">${reason}</p><${Translate} text=${reason} />`}
      <p class="meta"><span>Registró: <span class="text">${host}</span></span><span>${deptName(depts, dept)}</span><span>${phoneTitle(phone)}</span></p>
      ${visit.reply && html`<p class="hint"><span>Motivo: <span class="text">${visit.reply}</span></span></p>`}${!isDenying && html`<${ProblemText}>${problem}<//>`}</div>
    <div class="buttons">${isOwner && status !== "yes" && html`<button type="button" class="button small" disabled=${busy} aria-label=${`Autorizar la visita de ${name}`} onClick=${() => decide("yes")}>Autorizar</button>`}
      ${isOwner && status !== "no" && html`<button type="button" class="button outline small" disabled=${busy} aria-label=${`No autorizar la visita de ${name}`} onClick=${() => setDenying(true)}>No autorizar</button>`}
      ${isOwner && status !== "new" && html`<a class="link" href=${whatsappOf(phone, decisionText(visit, today))} target="_blank" rel="noopener noreferrer" aria-label=${`WhatsApp a ${host}`}>WhatsApp</a>`}
      ${!isOwner && html`<a class="button outline small" href=${telOf(phone)} aria-label=${`Llamar a ${host}`}><${Icon} name="phone" />Llamar</a>`}</div>
    ${isDenying && html`<${Dialog} title=${`No autorizar la visita de ${name}`} onClose=${() => setDenying(false)}><form class="stack" onSubmit=${(event) => { event.preventDefault(); decide("no"); }} novalidate>
      <${Field} label="Motivo (opcional)" hint="Le aparece a quien registró la visita." multiline rows="3" value=${reply} max=${LIMITS.again} onInput=${setReply} /><${ProblemText}>${problem}<//>
      <button class="button" disabled=${busy}>${busy ? "Guardando" : "No autorizar"}</button></form><//>`}</li>`;
}
