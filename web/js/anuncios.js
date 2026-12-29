// Panel principal: avisos para los empleados (calendario y ventana al abrir) y avisos para los proveedores.
import { html, useEffect, useState } from "./html.js";
import { areasWithPanel } from "./admin.js";
import { holidayOf } from "./agenda.js";
import { api } from "./api.js";
import { compressImage, readPdf } from "./files.js";
import { ExtraForm } from "./horas.js";
import { said } from "./idioma.js";
import { addDays, dayTitle, isExpired, isLive, LIMITS, momentTitle, rangeTitle } from "./logic.js";
import { areaOf, loadPortal, useStore } from "./store.js";
import { TranslateInto } from "./traducir.js";
import { Await, Choices, Confirm, Dialog, Empty, Field, Icon, ProblemText, Segments, toast, useAction, useBlobUrl, useLoad } from "./ui.js";
import { Results } from "./votes.js";

export function Announcements() {
  const [who, setWho] = useState("people");
  return html`<${Segments} label="¿Para quién?" options=${[["people", "Para empleados"], ["vendors", "Para proveedores"]]} value=${who} onChange=${setWho} />${who === "people" ? html`<${NoticesToPeople} />` : html`<${NoticesToAreas} />`}`;
}

// ---------------------------------------------------------------- Avisos a empleados
const KINDS = [["notice", "Aviso"], ["event", "Evento"], ["off", "Descanso"], ["extra", "Tiempo extra"]];
const nameOf = (kind) => KINDS.find(([id]) => id === kind)?.[1];
export const titleOf = (post) => said(post.title, post.titleKo) || holidayOf(post.day) || "Día de descanso";
const GENERAL = { id: "general" };

function NoticesToPeople() {
  const { today, master } = useStore();
  const [editing, setEditing] = useState(null); // aviso abierto; {} es uno nuevo
  const [removing, setRemoving] = useState(null);
  const [counted, setCounted] = useState(null);
  const { busy, problem, run } = useAction();
  useEffect(() => { loadPortal(); }, []);
  const remove = async () => { if (!(await run(async () => { await api.removePost("master", removing); await loadPortal(); }))) { setRemoving(null); toast("Aviso retirado"); } };
  // Primero lo que viene, por fecha; después lo que ya pasó
  const isOver = (post) => (post.day ? post.until < today : isExpired(post, today));
  const posts = [...master].sort((a, b) => isOver(a) - isOver(b) || (a.day || "0").localeCompare(b.day || "0") || b.at - a.at);
  return html`<section class="box"><div class="section-head"><h2>Avisos a empleados</h2><button type="button" class="button" onClick=${() => setEditing({})}><${Icon} name="add" />Nuevo aviso</button></div>
    <p class="hint">Los que tienen fecha aparecen en el calendario del inicio; los demás, arriba de la lista.</p>
    ${!posts.length && html`<${Empty} title="Todavía no publicas avisos" />`}
    <ul class="rows publications">${posts.map((post) => html`<li key=${post.id} class="record"><div><p class="meta"><span class="tag">[${nameOf(post.kind)}]</span>${post.day && html`<span>${post.until > post.day ? rangeTitle(post.day, post.until) : dayTitle(post.day, today)}</span>`}<span>${isOver(post) ? "Terminó" : isLive(post, today) ? "Publicado" : `Se publica: ${dayTitle(post.from, today).toLowerCase()}`}</span>${post.popup && html`<span>Se abre solo</span>`}${post.urgent && html`<span>Urgente</span>`}</p>
        <strong class="text">${titleOf(post)}</strong>${counted === post.id && html`<${Results} area=${GENERAL} ballot=${`post-${post.id}`} options=${[["ok", "Confirmaron que lo leyeron"]]} />`}</div>
      <div class="buttons">${post.ack && html`<button type="button" class="button outline small" aria-expanded=${counted === post.id ? "true" : "false"} onClick=${() => setCounted(counted === post.id ? null : post.id)}>Ver confirmaciones</button>`}<button type="button" class="button outline small" aria-label=${`Editar ${titleOf(post)}`} onClick=${() => setEditing(post)}>Editar</button><button type="button" class="link danger" aria-label=${`Retirar ${titleOf(post)}`} onClick=${() => setRemoving(post)}>Retirar</button></div></li>`)}</ul>
    ${editing && html`<${NewNotice} post=${editing.id ? editing : null} onClose=${() => setEditing(null)} />`}
    ${removing && html`<${Confirm} title=${`Retirar "${titleOf(removing)}"`} action="Retirar" busy=${busy} problem=${problem} onConfirm=${remove} onClose=${() => setRemoving(null)}>Los empleados dejarán de verlo.<//>`}
  </section>`;
}
function NewNotice({ post, onClose }) {
  const [kind, setKind] = useState(post?.kind ?? "notice");
  return html`<${Dialog} title=${post ? "Editar aviso" : "Nuevo aviso"} onClose=${onClose}>
    ${!post && html`<${Choices} label="Tipo" options=${KINDS} value=${kind} onChange=${setKind} />`}
    ${kind === "extra" ? html`<${ExtraForm} onDone=${onClose} />` : html`<${NoticeForm} key=${kind} kind=${kind} post=${post} onDone=${onClose} />`}<//>`;
}

/** Título y texto en los dos idiomas. Con uno basta; el botón propone la traducción del otro. */
export function BothLanguages({ value, onChange, isOptional }) {
  const field = (name, label, extra) => html`<${Field} label=${label} value=${value[name]} onInput=${(next) => onChange({ [name]: next })} ...${extra} />`;
  return html`${field("titleKo", `Título en coreano${isOptional ? " (opcional)" : ""}`, { max: LIMITS.title, lang: "ko" })}${field("title", `Título en español${isOptional ? " (opcional)" : ""}`, { max: LIMITS.title, lang: "es", name: "title" })}
    <${TranslateInto} es=${value.title} ko=${value.titleKo} onEs=${(title) => onChange({ title: title.slice(0, LIMITS.title) })} onKo=${(titleKo) => onChange({ titleKo: titleKo.slice(0, LIMITS.title) })} />
    <${TwoTexts} value=${value} onChange=${onChange} />`;
}
export const TwoTexts = ({ value, onChange }) => html`<${Field} label="Texto en coreano (opcional)" multiline rows="2" lang="ko" value=${value.textKo} max=${LIMITS.post} onInput=${(textKo) => onChange({ textKo })} /><${Field} label="Texto en español (opcional)" multiline rows="2" lang="es" value=${value.text} max=${LIMITS.post} onInput=${(text) => onChange({ text })} />
    <${TranslateInto} es=${value.text} ko=${value.textKo} onEs=${(text) => onChange({ text })} onKo=${(textKo) => onChange({ textKo })} />`;

function NoticeForm({ kind, post, onDone }) {
  const { today } = useStore();
  const [data, setData] = useState({ title: "", titleKo: "", text: "", textKo: "", day: "", until: "", time: "", place: "", urgent: false, popup: false, ack: false, nobus: kind === "off", from: today, to: "", ...post, ...(post?.until === post?.day && { until: "" }) });
  const edit = (part) => { setData((old) => ({ ...old, ...part })); setProblem(null); };
  const [file, setFile] = useState(null);
  const [keepsFile, setKeepsFile] = useState(Boolean(post && (post.pages.length || post.pdf)));
  const reading = useAction();
  const { busy, problem, run, setProblem } = useAction();
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.url); }, [file]);
  const choose = (event) => {
    const [chosen] = event.target.files;
    event.target.value = "";
    if (chosen) reading.run(async () => {
      const content = chosen.type === "application/pdf" || /\.pdf$/i.test(chosen.name) ? await readPdf(chosen) : { pages: [await compressImage(chosen, { side: 2000, limit: 600_000 })], pdf: null };
      setFile({ name: chosen.name, ...content, url: URL.createObjectURL(new Blob([content.pages[0].bytes], { type: "image/jpeg" })) });
    });
  };
  const needsDay = kind !== "notice";
  const save = async (event) => {
    event.preventDefault();
    const { title, titleKo, text, textKo, day, until, time, place, urgent, popup, ack, nobus, from } = data;
    if (needsDay && !day) return setProblem("Elige la fecha.");
    if (day && until && until < day) return setProblem("La fecha final no puede ser anterior a la inicial.");
    if (kind !== "off" && !title.trim() && !titleKo.trim()) return setProblem("Escribe el título en español o en coreano.");
    const last = until || day;
    const to = last || data.to || addDays(today, 14);
    if (to < from) return setProblem("Esa fecha ya pasó.");
    const [es, ko] = title.trim() ? [title.trim(), titleKo.trim()] : [titleKo.trim(), ""]; // con un solo idioma, los dos ven el mismo
    const [esText, koText] = text.trim() ? [text.trim(), textKo.trim()] : [textKo.trim(), ""];
    const content = { kind, title: es, titleKo: ko, text: esText, textKo: koText, day, until: last, time: day ? time : "", place: day ? place.trim() : "", urgent, popup, ack, nobus: kind === "off" && nobus, from, to };
    const error = await run(async () => {
      if (post) await api.changePost("master", post, content, file ?? (keepsFile ? undefined : {}));
      else await api.publish("master", content, file ?? {});
      await loadPortal();
    }, "No se pudo publicar. Inténtalo de nuevo.");
    if (!error) { toast(post ? "Cambios guardados" : "Aviso publicado"); onDone(); }
    return undefined;
  };
  return html`<form class="stack" onSubmit=${save} novalidate>
    <div class="pair"><${Field} label=${needsDay ? "Fecha" : "Fecha en el calendario (opcional)"} type="date" min=${post ? undefined : today} value=${data.day} onInput=${(day) => edit({ day })} />${data.day && html`<${Field} label="Hasta (si dura varios días)" type="date" min=${data.day} value=${data.until} onInput=${(until) => edit({ until })} />`}</div>
    ${kind === "event" && html`<div class="pair"><${Field} label="Hora (opcional)" type="time" value=${data.time} onInput=${(time) => edit({ time })} /><${Field} label="Lugar (opcional)" value=${data.place} max=${LIMITS.place} onInput=${(place) => edit({ place })} /></div>`}
    ${kind === "off" && html`<label class="check"><input type="checkbox" checked=${data.nobus} onChange=${() => edit({ nobus: !data.nobus })} />Ese día tampoco hay camiones</label>`}
    <${BothLanguages} value=${data} onChange=${edit} isOptional=${kind === "off"} />
    ${!needsDay && !data.day && html`<${Field} label="Se muestra hasta" type="date" min=${today} value=${data.to || addDays(today, 14)} onInput=${(to) => edit({ to })} />`}
    <div class="field"><span class="label">Imagen o PDF (opcional)</span>
      ${file ? html`<div class="photo-preview"><img src=${file.url} alt="Primera página de lo que vas a publicar" /><button type="button" class="link" onClick=${() => setFile(null)}>Quitar archivo</button></div>`
        : keepsFile ? html`<${SavedFile} post=${post} onRemove=${() => setKeepsFile(false)} />`
        : html`<label class="button outline file-button">${reading.busy ? "Preparando el archivo" : "Elegir archivo"}<input type="file" accept="image/*,application/pdf,.pdf" onChange=${choose} /></label>`}<${ProblemText}>${reading.problem}<//></div>
    <div><label class="check"><input type="checkbox" checked=${data.popup} onChange=${() => edit({ popup: !data.popup })} />Abrir solo al entrar a la página</label>
      <label class="check"><input type="checkbox" checked=${data.urgent} onChange=${() => edit({ urgent: !data.urgent })} />Urgente: en rojo, arriba de todo</label>
      <label class="check"><input type="checkbox" checked=${data.ack} onChange=${() => edit({ ack: !data.ack })} />Pedir que confirmen que lo leyeron</label></div>
    <${ProblemText}>${problem}<//><button class="button" disabled=${busy || reading.busy}>${busy ? "Guardando" : post ? "Guardar" : "Publicar aviso"}</button></form>`;
}
function SavedFile({ post, onRemove }) {
  const { url } = useBlobUrl(() => api.readFile(post.pages[0].id), [post.id]);
  return html`<div class="photo-preview"><div class="frame">${url && html`<img src=${url} alt="Primera página del archivo publicado" />`}</div><p class="hint">${post.pdf?.name ?? "Imagen publicada"}</p><button type="button" class="link" onClick=${onRemove}>Quitar archivo</button></div>`;
}

// ---------------------------------------------------------------- Avisos a proveedores
export function NoticesToAreas() {
  const { today } = useStore();
  const [isNew, setNew] = useState(false);
  const [removing, setRemoving] = useState(null);
  const { busy, problem, run } = useAction();
  const sent = useLoad(async () => {
    const groups = new Map(); // un aviso enviado a varias áreas se guarda una vez por área, con la misma hora
    for (const notice of (await Promise.all(areasWithPanel().map((area) => api.listNotices(area.id)))).flat()) {
      const key = `${notice.createdAt}${notice.title}`;
      groups.set(key, [...(groups.get(key) ?? []), notice]);
    }
    return [...groups.values()].sort((a, b) => b[0].createdAt - a[0].createdAt);
  }, []);
  const remove = async () => { if (!(await run(() => Promise.all(removing.map(api.removeNotice))))) { setRemoving(null); toast("Aviso retirado"); sent.reload(); } };
  return html`<section class="box"><div class="section-head"><h2>Avisos a proveedores</h2><button type="button" class="button" onClick=${() => setNew(true)}><${Icon} name="add" />Nuevo aviso</button></div>
    <p class="hint">Solo los ve el proveedor en su panel.</p>
    <${Await} of=${sent}>${(groups) => (groups.length ? html`<ul class="rows publications">${groups.map((group) => html`<li key=${group[0].id} class="record"><div><h3 class="text">${group[0].title}</h3><p class="text">${group[0].text}</p><p class="hint">${momentTitle(group[0].createdAt, today)}</p>
      <p class="meta">${group.map((notice) => html`<span key=${notice.area} class=${`badge ${notice.readAt ? "done" : ""}`}>${areaOf(notice.area).name}: ${notice.readAt ? "leído" : "sin leer"}</span>`)}</p></div>
      <button type="button" class="link danger" onClick=${() => setRemoving(group)}><${Icon} name="remove" />Retirar</button></li>`)}</ul>` : html`<${Empty} title="Todavía no envías avisos" />`)}<//>
    ${isNew && html`<${NoticeDialog} onSent=${sent.reload} onClose=${() => setNew(false)} />`}
    ${removing && html`<${Confirm} title="Retirar este aviso" action="Retirar" busy=${busy} problem=${problem} onConfirm=${remove} onClose=${() => setRemoving(null)}>Dejará de verse en los paneles.<//>`}</section>`;
}
function NoticeDialog({ onSent, onClose }) {
  const areas = areasWithPanel();
  const [chosen, setChosen] = useState([]);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const { busy, problem, run, setProblem } = useAction();
  const toggle = (id) => setChosen(chosen.includes(id) ? chosen.filter((other) => other !== id) : [...chosen, id]);
  const send = async (event) => {
    event.preventDefault();
    if (!chosen.length) return setProblem("Elige al menos un área.");
    if (title.trim().length < 2) return setProblem("Escribe un título.");
    if (!(await run(() => api.sendNotice(chosen, { title, text })))) { toast("Aviso enviado"); onSent(); onClose(); }
    return undefined;
  };
  return html`<${Dialog} title="Nuevo aviso a proveedores" onClose=${onClose}><form class="stack" onSubmit=${send} novalidate>
    <fieldset class="choices"><legend>¿Para qué áreas?</legend><div class="chips"><button type="button" class="chip" aria-pressed=${chosen.length === areas.length ? "true" : "false"} onClick=${() => setChosen(chosen.length === areas.length ? [] : areas.map(({ id }) => id))}>Todas</button>
      ${areas.map((area) => html`<button type="button" class="chip" key=${area.id} aria-pressed=${chosen.includes(area.id) ? "true" : "false"} onClick=${() => toggle(area.id)}>${area.name}</button>`)}</div></fieldset>
    <${Field} label="Título" value=${title} max=${LIMITS.title} onInput=${setTitle} /><${Field} label="Mensaje" multiline value=${text} max=${LIMITS.notice} onInput=${setText} />
    <${ProblemText}>${problem}<//><button class="button" disabled=${busy}>${busy ? "Enviando" : "Enviar aviso"}</button></form><//>`;
}

