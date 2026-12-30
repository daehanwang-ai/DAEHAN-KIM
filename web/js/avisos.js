// Avisos de Servicios Generales: la página de cada uno y la ventana pequeña que aparece sola, también cuando contestan un VOC.
import { html } from "./html.js";
import { Attachments } from "./adjuntos.js";
import { said, translate } from "./idioma.js";
import { areaOf, changedExtra, changedRide, closePop, decidedVisit, sawExtra, sawRides, useStore, wasClosed, watchVisit, watchVoc } from "./store.js";
import { dayTitle, isLive, momentTitle, rangeTitle } from "./logic.js";
import { Translate } from "./traducir.js";
import { Empty, Icon, ShareLink, TitleBar } from "./ui.js";
import { VisitFacts } from "./visitas.js";
import { DueDate, newsOf, VocSteps } from "./voc.js";
import { Ack } from "./votes.js";

const GENERAL = { id: "general" }; // los votos de los avisos del propietario se guardan con los de "Otros servicios"
const dateOf = (post, today) => [translate(post.until > post.day ? rangeTitle(post.day, post.until) : dayTitle(post.day, today)), post.time, post.place].filter(Boolean).join(", ");

export function NoticePage({ id }) {
  const { master, today } = useStore();
  const post = master.find((each) => each.id === id && each.from <= today);
  if (!post) return html`<div class="sheet"><${TitleBar}>Aviso<//><section class="block"><${Empty} title="Este aviso ya no está publicado" /></section></div>`;
  const [title, text] = [said(post.title, post.titleKo), said(post.text, post.textKo)];
  return html`<div class="sheet"><${TitleBar} name=${title || "Aviso"}>Aviso<//><section class="block"><h2 class="text">${title}</h2><p class="hint">Servicios Generales, ${momentTitle(post.at, today).toLowerCase()}</p>
    ${post.day && html`<p><strong>${dateOf(post, today)}</strong></p>`}${text && html`<p class="text">${text}</p>`}
    <${Attachments} post=${post} />${post.ack && html`<${Ack} area=${GENERAL} post=${post} />`}<div class="post-tools"><${Translate} text=${[title, text].filter(Boolean).join("\n")} /><${ShareLink} title=${title} hash=${`#/aviso/${post.id}`} /></div></section></div>`;
}

const CHANGES = { cancelled: "Se canceló tu tiempo extra", back: "Sí habrá tiempo extra", hours: "Cambió el horario de tu tiempo extra", out: "Ya no estás en la lista de tiempo extra" };
/** Una ventana a la vez: primero la respuesta de un VOC y la de una visita, después un cambio en el tiempo extra o en el camión de la persona y al final los avisos que piden abrirse solos. */
export function Pops() {
  const { news, master, today } = useStore();
  const [voc] = news;
  if (voc) {
    const close = () => watchVoc(voc.id, voc.area, voc);
    return html`<aside class="pop" role="region" aria-live="polite" aria-label="Respuesta a lo que enviaste"><header><div><strong>${newsOf(voc)}</strong><p class="hint">${areaOf(voc.area).name}</p></div><button type="button" class="icon-button" onClick=${close}><${Icon} name="close" label="Cerrar" /></button></header>
      <${VocSteps} voc=${voc} /><${DueDate} voc=${voc} />${voc.reply && html`<p class="text">${voc.reply}</p><${Translate} text=${voc.reply} />`}
      <div class="buttons wide"><a class="button" href="#/mis" onClick=${close}>${voc.status === "done" ? "Decir si quedó resuelto" : "Ver cómo va"}</a><button type="button" class="button outline" onClick=${close}>Cerrar</button></div></aside>`;
  }
  const visit = decidedVisit();
  if (visit) {
    const close = () => watchVisit(visit);
    return html`<aside class="pop" role="region" aria-live="polite" aria-label="Respuesta a tu visita"><header><div><strong>${visit.status === "yes" ? "Tu visita quedó autorizada" : "Tu visita no fue autorizada"}</strong><p class="hint text">${visit.name}</p></div><button type="button" class="icon-button" onClick=${close}><${Icon} name="close" label="Cerrar" /></button></header>
      <${VisitFacts} visit=${visit} />${visit.reply && html`<p class="text">${visit.reply}</p><${Translate} text=${visit.reply} />`}
      <div class="buttons wide"><a class="button" href="#/a/vigilancia" onClick=${close}>Ver mis visitas</a><button type="button" class="button outline" onClick=${close}>Cerrar</button></div></aside>`;
  }
  const changed = changedExtra();
  if (changed) {
    const { event, what } = changed;
    const close = () => sawExtra(event);
    return html`<aside class="pop" role="region" aria-live="polite" aria-label="Cambio en tu tiempo extra"><header><div><strong>${CHANGES[what]}</strong><p class="hint">${`${dayTitle(event.day, today)}, ${event.start} a ${event.end}`}</p></div><button type="button" class="icon-button" onClick=${close}><${Icon} name="close" label="Cerrar" /></button></header>
      ${what === "out" && html`<p>Si tienes dudas, pregunta en Servicios Generales.</p>`}
      <div class="buttons wide"><a class="button" href="#/extra" onClick=${close}>Ver tiempo extra</a><button type="button" class="button outline" onClick=${close}>Cerrar</button></div></aside>`;
  }
  const ride = changedRide();
  if (ride) {
    const { stop, before, time } = ride;
    return html`<aside class="pop" role="region" aria-live="polite" aria-label="Cambio en tu camión"><header><div><strong>${time ? "Cambió la hora de tu camión" : "Cambió tu parada de camión"}</strong><p class="hint text">${stop}</p></div><button type="button" class="icon-button" onClick=${sawRides}><${Icon} name="close" label="Cerrar" /></button></header>
      <p>${!time ? "La ruta o la parada que elegiste ya no está. Elige otra para que te esperen." : before ? `Ahora pasa a las ${time}. Antes: ${before}.` : `Ahora pasa a las ${time}.`}</p>
      <div class="buttons wide"><a class="button" href="#/a/transporte" onClick=${sawRides}>${time ? "Ver ruta" : "Elegir parada"}</a><button type="button" class="button outline" onClick=${sawRides}>Cerrar</button></div></aside>`;
  }
  const post = master.find((each) => each.popup && isLive(each, today) && !wasClosed(each));
  if (!post) return null;
  const [title, text] = [said(post.title, post.titleKo), said(post.text, post.textKo)];
  return html`<aside class="pop" role="region" aria-live="polite" aria-label="Aviso de Servicios Generales"><header><div><strong class="text">${title}</strong>${post.day && html`<p class="hint">${dateOf(post, today)}</p>`}</div><button type="button" class="icon-button" onClick=${() => closePop(post)}><${Icon} name="close" label="Cerrar" /></button></header>
    ${text && html`<p class="text">${text}</p>`}<div class="buttons wide"><a class="button" href=${`#/aviso/${post.id}`} onClick=${() => closePop(post)}>Ver aviso</a><button type="button" class="button outline" onClick=${() => closePop(post)}>Cerrar</button></div></aside>`;
}
