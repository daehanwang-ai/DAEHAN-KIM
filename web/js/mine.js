// Mi cuenta: datos de la persona y lo que ha enviado, con las respuestas a sus VOC.
import { html, useEffect, useState } from "./html.js";
import { api } from "./api.js";
import { ShareRow } from "./compartir.js";
import { deptName, phoneTitle } from "./gente.js";
import { PasswordSheet, ProfileSheet } from "./identity.js";
import { translate } from "./idioma.js";
import { AREAS, dayTitle, folio, isReopened, labelOf, LIMITS, momentTitle, needsVerdict, tilesOf } from "./logic.js";
import { areaOf, leave, loadMine, useStore, watchVoc } from "./store.js";
import { Translate } from "./traducir.js";
import { Await, Dialog, Empty, Field, Icon, LoadProblem, Loading, ProblemText, StarRow, TitleBar, toast, useAction, useBlobUrl, useLoad } from "./ui.js";
import { VisitBadge, VisitFacts } from "./visitas.js";
import { DueDate, isAsk, VocSteps } from "./voc.js";

const PAGE = 30;
const KINDS = { rate: "Calificación", voc: "VOC", cheer: "Ánimo", visit: "Visita" };

export function AccountPage() {
  const { depts } = useStore();
  const [isEditing, setEditing] = useState(false);
  const [isRenewing, setRenewing] = useState(false); // cambia su contraseña
  const me = api.me();
  const missing = !(me.name && me.phone && me.dept);
  return html`<div class="sheet"><${TitleBar}>Mi cuenta<//>
    <section class="block"><dl class="data">
        <div><dt>Nombre</dt><dd class="text">${me.name || "Falta"}</dd></div><div><dt>Número de empleado</dt><dd>${me.number}</dd></div>
        <div><dt>Departamento</dt><dd>${me.dept ? deptName(depts, me.dept) : "Falta"}</dd></div>
        <div><dt>Celular</dt><dd><span>${me.phone ? phoneTitle(me.phone) : "Falta"}</span>${!missing && html`<button type="button" class="link" aria-label="Cambiar mi celular" onClick=${() => setEditing(true)}>Cambiar</button>`}</dd></div>
        <div><dt>Contraseña</dt><dd><span>${me.usesNumber ? "Es tu número de empleado" : "••••••"}</span><button type="button" class="link" aria-label="Cambiar mi contraseña" onClick=${() => setRenewing(true)}>Cambiar</button></dd></div></dl>
      ${missing ? html`<button type="button" class="button" onClick=${() => setEditing(true)}>Completar mis datos</button>` : html`<p class="hint">Si cambiaste de departamento, avisa a Servicios Generales.</p>`}</section>
    <${Sent} key=${me.number} />
    <section class="block"><${ShareRow} /><button type="button" class="row-link" onClick=${() => leave()}><span>Salir en este teléfono</span><${Icon} name="exit" /></button></section>
    ${isEditing && html`<${ProfileSheet} onClose=${() => setEditing(false)} />`}
    ${isRenewing && html`<${PasswordSheet} onClose=${() => setRenewing(false)} />`}</div>`;
}

function Sent() {
  const [limit, setLimit] = useState(PAGE);
  const sent = useLoad(() => api.mySent(limit), [limit]);
  const { today } = useStore();
  return html`<section class="block"><h2>Lo que he enviado</h2>
    <${Await} of=${sent}>${(items) => html`
      ${items.length === 0 && html`<${Empty} title="Todavía no has enviado nada">Califica un servicio o envía un VOC y lo verás aquí.<//>`}
      <ul class="rows sent">${items.map((item, i) => { const area = areaOf(item.area); return html`<li key=${item.slot} class="post sent-item">
          <h3>${area.name}<small>${item.kind === "voc" && isAsk(item.area) ? "Solicitud" : KINDS[item.kind]}, ${dayTitle(item.slot.slice(0, 10), today).toLowerCase()}</small></h3>
          ${item.kind === "rate" && html`<${StarRow} value=${item.stars} />`}
          ${item.kind === "visit" ? html`<${Visit} id=${item.item} name=${item.text} isRecent=${i < 10} />` : item.kind === "voc" ? html`<${Voc} area=${item.area} id=${item.item} text=${item.text} isRecent=${i < 10} today=${today} />` : item.text && html`<p class="text">${item.text}</p>`}</li>`; })}</ul>
      ${items.length === limit && html`<button type="button" class="button outline" onClick=${() => setLimit(limit + PAGE)}>Ver más antiguos</button>`}`}<//></section>`;
}

/** Una visita y lo que se decidió. */
function Visit({ id, name, isRecent }) {
  const [wanted, setWanted] = useState(isRecent);
  const { visits } = useStore();
  const saved = useLoad(async () => (wanted ? (await api.readVisits([id])).get(id) : null), [wanted]);
  const visit = visits.find((each) => each.id === id) ?? saved.data; // la que viene se mantiene al día sola
  return html`<p class="spaced"><strong class="text">${name}</strong>${visit && html`<${VisitBadge} status=${visit.status} />`}</p>
    ${visit ? html`<${VisitFacts} visit=${visit} />${visit.reply && html`<p class="text">${visit.reply}</p><${Translate} text=${visit.reply} />`}` : !wanted && html`<button type="button" class="link" onClick=${() => setWanted(true)}>Ver respuesta</button>`}`;
}

function Voc({ area, id, text, isRecent, today }) {
  const [wanted, setWanted] = useState(isRecent);
  const [photo, setPhoto] = useState(0); // 1: la que mandé. 2: la del trabajo terminado
  const { vocs } = useStore();
  const voc = useLoad(async () => {
    if (!wanted) return null;
    const data = await api.readVoc(area, id);
    if (data) watchVoc(id, area, data);
    return data ?? { missing: true };
  }, [wanted]);
  const latest = vocs.get(id); // si contestan mientras la página está abierta, llega solo
  const isNewer = Boolean(latest && voc.data && ["updatedAt", "seenAt"].some((time) => (latest[time] ?? 0) > (voc.data[time] ?? 0)));
  useEffect(() => { if (isNewer) { voc.setData(latest); watchVoc(id, area, latest); } }, [isNewer]);
  if (!wanted) return html`<p class="text">${text}</p><button type="button" class="link" onClick=${() => setWanted(true)}>Ver respuesta</button>`;
  if (voc.loading) return html`<p class="text">${text}</p><${Loading}>Buscando la respuesta<//>`;
  if (voc.error) return html`<p class="text">${text}</p><${LoadProblem} error=${voc.error} onRetry=${voc.reload} />`;
  if (voc.data.missing) return html`<p class="text">${text}</p><p class="hint">Servicios Generales lo retiró.</p>`;
  const { status, topic, zone, place, reply, updatedAt, urgent, fixed, verdict } = voc.data;
  return html`
    <p class="meta">${urgent && html`<span class="badge bad">Urgente</span>`}<span>${[zone && translate(labelOf(tilesOf(AREAS[area]), zone)), translate(labelOf(AREAS[area].topics, topic)), place].filter(Boolean).join(", ")}</span><span>Folio ${folio(id)}</span></p>
    <p class="text">${voc.data.text}</p>
    ${voc.data.photo && html`<button type="button" class="link" onClick=${() => setPhoto(1)}>Ver mi foto</button>`}
    <${VocSteps} voc=${voc.data} />
    ${isReopened(voc.data) && html`<p class="note"><${Icon} name="refresh" /><span>Lo reabriste porque no quedó resuelto.</span></p>`}
    <${DueDate} voc=${voc.data} />
    ${reply && html`<div class="reply"><p class="reply-from">Respuesta, ${momentTitle(updatedAt, today).toLowerCase()}</p><p class="text">${reply}</p><${Translate} text=${reply} />${fixed && html`<button type="button" class="link" onClick=${() => setPhoto(2)}><${Icon} name="camera" />Ver foto del trabajo</button>`}</div>`}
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
    loadMine();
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
