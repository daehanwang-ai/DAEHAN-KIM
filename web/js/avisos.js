// Avisos de Servicios Generales: la página de cada uno y la ventana pequeña que aparece sola, también cuando contestan un VOC.
import { html } from "./html.js";
import { Attachments } from "./adjuntos.js";
import { said, translate } from "./idioma.js";
import { areaOf, closePop, useStore, wasClosed, watchVoc } from "./store.js";
import { dayTitle, isLive, momentTitle, rangeTitle } from "./logic.js";
import { Translate } from "./traducir.js";
import { Empty, Icon, ShareLink, TitleBar } from "./ui.js";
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

/** Una ventana a la vez: primero la respuesta de un VOC, después los avisos que piden abrirse solos. */
export function Pops() {
  const { news, master, today } = useStore();
  const [voc] = news;
  if (voc) {
    const close = () => watchVoc(voc.id, voc.area, voc);
    return html`<aside class="pop" role="region" aria-live="polite" aria-label="Respuesta a tu VOC"><header><div><strong>${newsOf(voc)}</strong><p class="hint">${areaOf(voc.area).name}</p></div><button type="button" class="icon-button" onClick=${close}><${Icon} name="close" label="Cerrar" /></button></header>
      <${VocSteps} voc=${voc} /><${DueDate} voc=${voc} />${voc.reply && html`<p class="text">${voc.reply}</p><${Translate} text=${voc.reply} />`}
      <div class="buttons wide"><a class="button" href="#/mis" onClick=${close}>${voc.status === "done" ? "Decir si quedó resuelto" : "Ver mi VOC"}</a><button type="button" class="button outline" onClick=${close}>Cerrar</button></div></aside>`;
  }
  const post = master.find((each) => each.popup && isLive(each, today) && !wasClosed(each));
  if (!post) return null;
  const [title, text] = [said(post.title, post.titleKo), said(post.text, post.textKo)];
  return html`<aside class="pop" role="region" aria-live="polite" aria-label="Aviso de Servicios Generales"><header><div><strong class="text">${title}</strong>${post.day && html`<p class="hint">${dateOf(post, today)}</p>`}</div><button type="button" class="icon-button" onClick=${() => closePop(post)}><${Icon} name="close" label="Cerrar" /></button></header>
    ${text && html`<p class="text">${text}</p>`}<div class="buttons wide"><a class="button" href=${`#/aviso/${post.id}`} onClick=${() => closePop(post)}>Ver aviso</a><button type="button" class="button outline" onClick=${() => closePop(post)}>Cerrar</button></div></aside>`;
}
