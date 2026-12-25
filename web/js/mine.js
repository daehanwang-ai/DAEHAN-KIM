// Mis envíos: lo que la persona ha enviado, con las respuestas a sus VOC.
import { html, useState } from "../vendor/preact-htm.js";
import { api } from "./api.js";
import { Identity } from "./identity.js";
import { AREAS, dayTitle, folio, labelOf, momentTitle } from "./logic.js";
import { areaOf, leave, loadMine, useStore, watchVoc } from "./store.js";
import { Await, Dialog, Empty, Icon, LoadProblem, Loading, ProblemText, Sign, StarRow, StatusBadge, useAction, useBlobUrl, useLoad } from "./ui.js";

const PAGE = 30;
const KINDS = { rate: "Calificación", voc: "VOC", cheer: "Ánimo" };

export function MinePage() {
  const [, redraw] = useState(0);
  const me = api.me();
  return html`<div class="page">
    <header class="page-head"><a class="icon-button" href="#/"><${Icon} name="back" label="Volver al inicio" /></a><h1>Mis envíos</h1></header>
    ${me ? html`<${List} key=${me.number} number=${me.number} onLeave=${() => { leave(); redraw((n) => n + 1); }} />`
      : html`<section class="card narrow"><h2>Entra para ver tu historial</h2><${Identity} onReady=${() => redraw((n) => n + 1)} /></section>`}
  </div>`;
}

function List({ number, onLeave }) {
  const [limit, setLimit] = useState(PAGE);
  const sent = useLoad(() => api.mySent(limit), [limit]);
  const { today } = useStore();
  return html`
    <${Await} of=${sent}>${(items) => html`
      ${items.length === 0 && html`<${Empty} title="Todavía no has enviado nada">Califica un servicio o envía un VOC y lo verás aquí.<//>`}
      <ul class="sent">${items.map((item, i) => {
        const day = item.slot.slice(0, 10);
        const area = areaOf(item.area);
        return html`<li key=${item.slot}>
          ${(i === 0 || items[i - 1].slot.slice(0, 10) !== day) && html`<h2 class="day">${dayTitle(day, today)}</h2>`}
          <article class="card sent-item"><${Sign} area=${area} size="small" />
            <div><h3>${area.name}<small>${KINDS[item.kind]}</small></h3>
              ${item.kind === "rate" && html`<${StarRow} value=${item.stars} />`}
              ${item.kind === "voc" ? html`<${Voc} area=${item.area} id=${item.item} text=${item.text} isRecent=${i < 10} today=${today} />` : item.text && html`<p class="text">${item.text}</p>`}
            </div></article>
        </li>`;
      })}</ul>
      ${items.length === limit && html`<button type="button" class="button outline" onClick=${() => setLimit(limit + PAGE)}>Ver más antiguos</button>`}`}<//>
    <footer class="session"><p>Número de empleado <strong>${number}</strong>. Tu historial está guardado en el servidor: con tu número y tu NIP lo ves en cualquier teléfono.</p>
      <button type="button" class="link" onClick=${onLeave}>Salir en este teléfono</button></footer>`;
}

function Voc({ area, id, text, isRecent, today }) {
  const [wanted, setWanted] = useState(isRecent);
  const [showsPhoto, setShowsPhoto] = useState(false);
  const voc = useLoad(async () => {
    if (!wanted) return null;
    const data = await api.readVoc(area, id);
    if (data) { watchVoc(id, area, data); loadMine(); }
    return data ?? { missing: true };
  }, [wanted]);
  if (!wanted) return html`<p class="text">${text}</p><button type="button" class="link" onClick=${() => setWanted(true)}>Ver respuesta</button>`;
  if (voc.loading) return html`<p class="text">${text}</p><${Loading}>Buscando la respuesta<//>`;
  if (voc.error) return html`<p class="text">${text}</p><${LoadProblem} error=${voc.error} onRetry=${voc.reload} />`;
  if (voc.data.missing) return html`<p class="text">${text}</p><p class="hint">Este VOC fue retirado por Servicios Generales.</p>`;
  const { status, topic, place, reply, updatedAt, photo } = voc.data;
  return html`
    <p class="meta"><${StatusBadge} status=${status} /><span>${labelOf(AREAS[area].topics, topic)}${place && `, ${place}`}</span><span>Folio ${folio(id)}</span></p>
    <p class="text">${voc.data.text}</p>
    ${photo && html`<button type="button" class="link" onClick=${() => setShowsPhoto(true)}>Ver mi foto</button>`}
    ${reply ? html`<div class="reply"><p class="reply-from">Respuesta, ${momentTitle(updatedAt, today)}</p><p class="text">${reply}</p></div>`
      : html`<p class="hint">${status === "new" ? "El equipo todavía no responde." : "El equipo ya lo está atendiendo."}</p>`}
    ${showsPhoto && html`<${PhotoDialog} area=${area} id=${id} onClose=${() => setShowsPhoto(false)} />`}`;
}

export function PhotoDialog({ area, id, onClose }) {
  const { url, error } = useBlobUrl(() => api.readVocPhoto(area, id), [id]);
  return html`<${Dialog} title="Foto del VOC" wide onClose=${onClose}>
    ${error ? html`<${ProblemText}>No se pudo cargar la foto. Inténtalo de nuevo.<//>` : url ? html`<img class="photo" src=${url} alt="Foto que acompaña al VOC" />` : html`<${Loading} />`}
  <//>`;
}
