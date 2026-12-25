// Mis envíos: lo que la persona ha enviado, con las respuestas a sus VOC.
import { html, useState } from "./html.js";
import { api } from "./api.js";
import { translate } from "./idioma.js";
import { AREAS, dayTitle, folio, isReopened, labelOf, LIMITS, momentTitle, needsVerdict } from "./logic.js";
import { areaOf, leave, loadMine, useStore, watchVoc } from "./store.js";
import { Translate } from "./traducir.js";
import { Await, Dialog, Empty, Field, Icon, LoadProblem, Loading, ProblemText, Sign, StarRow, StatusBadge, Title, toast, useAction, useBlobUrl, useLoad } from "./ui.js";

const PAGE = 30;
const KINDS = { rate: "Calificación", voc: "VOC", cheer: "Ánimo" };

export function MinePage() {
  const me = api.me();
  return html`<div class="page">
    <header class="page-head"><a class="icon-button" href="#/"><${Icon} name="back" label="Volver al inicio" /></a><${Title}>Mis envíos<//></header>
    <${List} key=${me.number} number=${me.number} onLeave=${() => leave()} />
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
    <footer class="session"><p>Número de empleado <strong>${number}</strong>. Tu historial está guardado en el servidor: con tu número y tu contraseña lo ves en cualquier teléfono.</p>
      <button type="button" class="link" onClick=${onLeave}>Salir en este teléfono</button></footer>`;
}

function Voc({ area, id, text, isRecent, today }) {
  const [wanted, setWanted] = useState(isRecent);
  const [photo, setPhoto] = useState(0); // 1: la que mandé. 2: la del trabajo terminado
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
  const { status, topic, place, reply, updatedAt, due, urgent, fixed, verdict } = voc.data;
  return html`
    <p class="meta"><${StatusBadge} status=${status} />${urgent && html`<span class="badge bad">Urgente</span>`}<span>${translate(labelOf(AREAS[area].topics, topic))}${place && `, ${place}`}</span><span>Folio ${folio(id)}</span></p>
    <p class="text">${voc.data.text}</p>
    ${voc.data.photo && html`<button type="button" class="link" onClick=${() => setPhoto(1)}>Ver mi foto</button>`}
    ${isReopened(voc.data) && html`<p class="note"><${Icon} name="refresh" /><span>Lo reabriste porque no quedó resuelto.</span></p>`}
    ${status === "progress" && due && html`<p><strong>Fecha estimada: ${dayTitle(due, today).toLowerCase()}</strong></p>`}
    ${reply ? html`<div class="reply"><p class="reply-from">Respuesta, ${momentTitle(updatedAt, today)}</p><p class="text">${reply}</p><${Translate} text=${reply} />${fixed && html`<button type="button" class="link" onClick=${() => setPhoto(2)}><${Icon} name="camera" />Ver foto del trabajo</button>`}</div>`
      : html`<p class="hint">${status === "new" ? "El equipo todavía no responde." : "El equipo ya lo está atendiendo."}</p>`}
    ${needsVerdict(voc.data) && html`<${Verdict} area=${area} id=${id} onDone=${voc.reload} />`}
    ${status === "done" && verdict === "yes" && html`<p class="hint">Confirmaste que quedó resuelto.</p>`}
    ${photo > 0 && html`<${PhotoDialog} area=${area} id=${id} n=${photo} onClose=${() => setPhoto(0)} />`}`;
}

/** Quien reportó tiene la última palabra: si no quedó, el VOC vuelve a la lista del proveedor. */
function Verdict({ area, id, onDone }) {
  const [isOpen, setOpen] = useState(false); // explica qué sigue pasando
  const [again, setAgain] = useState("");
  const { busy, problem, run } = useAction();
  const send = async (isSolved) => {
    if (await run(() => api.judgeVoc(area, id, isSolved, again))) return;
    toast(isSolved ? "Gracias por confirmarlo" : "VOC reabierto. El equipo lo verá de nuevo.");
    onDone();
  };
  return html`<div class="verdict"><p><strong>¿Quedó resuelto?</strong></p>
    ${isOpen ? html`<${Field} label="¿Qué sigue pasando? (opcional)" multiline rows="2" value=${again} max=${LIMITS.again} onInput=${setAgain} />
      <div class="buttons"><button type="button" class="button" disabled=${busy} onClick=${() => send(false)}>${busy ? "Enviando" : "Reabrir VOC"}</button><button type="button" class="button quiet" onClick=${() => setOpen(false)}>Cancelar</button></div>`
      : html`<div class="buttons"><button type="button" class="button" disabled=${busy} onClick=${() => send(true)}>Sí, gracias</button><button type="button" class="button outline" onClick=${() => setOpen(true)}>No, sigue igual</button></div>`}
    <${ProblemText}>${problem}<//></div>`;
}

export function PhotoDialog({ area, id, n = 1, onClose }) {
  const { url, error } = useBlobUrl(() => api.readVocPhoto(area, id, n), [id, n]);
  return html`<${Dialog} title=${n === 2 ? "Foto del trabajo terminado" : "Foto del VOC"} wide onClose=${onClose}>
    ${error ? html`<${ProblemText}>No se pudo cargar la foto. Inténtalo de nuevo.<//>` : url ? html`<img class="photo" src=${url} alt=${n === 2 ? "Trabajo terminado" : "Foto que acompaña al VOC"} />` : html`<${Loading} />`}
  <//>`;
}
