// Publicar menús, rutas y avisos: imagen, PDF o texto.
import { html, useEffect, useState } from "../vendor/preact-htm.js";
import { api } from "./api.js";
import { compressImage, PDF_PAGES, readPdf } from "./files.js";
import { addDays, isExpired, isLive, labelOf, LIMITS, Problem, rangeTitle, readStops } from "./logic.js";
import { loadPortal, useStore } from "./store.js";
import { Choices, Confirm, Dialog, Empty, Field, Icon, ProblemText, toast, useAction } from "./ui.js";

const DAYS = { menu: 6, route: 364, notice: 7, doc: 90 };
const NAMES = { menu: "menú", route: "ruta", notice: "aviso", doc: "documento" };

export function Publications({ area }) {
  const { today } = useStore();
  const [isNew, setNew] = useState(false);
  const [removing, setRemoving] = useState(null);
  const { busy, problem, run } = useAction();
  const remove = async () => { if (!(await run(async () => { await api.removePost(area.id, removing); await loadPortal(); }))) { setRemoving(null); toast("Publicación retirada"); } };
  const state = (post) => (isLive(post, today) ? "Publicado" : isExpired(post, today) ? "Vencido" : "Programado");
  return html`<section class="stack"><div class="section-head"><h2>Lo que ven los empleados</h2><button type="button" class="button" onClick=${() => setNew(true)}><${Icon} name="add" />Nueva publicación</button></div>
    ${!area.posts.length && html`<${Empty} title="Todavía no publicas nada">${area.id === "comedor" ? "Sube la foto o el PDF del menú de la semana." : area.id === "transporte" ? "Sube cada ruta con sus paradas y horarios, en PDF, imagen o texto." : "Publica avisos para los empleados."}<//>`}
    <ul class="publications">${area.posts.map((post) => html`<li key=${post.id} class="card"><div><p class="meta"><span class=${`badge ${isLive(post, today) ? "done" : ""}`}>${state(post)}</span><span>${labelOf(area.kinds, post.kind) || "Aviso"}</span><span>${rangeTitle(post.from, post.to)}</span></p>
      <h3>${post.title}</h3><p class="hint">${[post.stops.length && `${post.stops.length} paradas`, post.pages.length && `${post.pages.length} ${post.pages.length === 1 ? "imagen" : "imágenes"}`, post.pdf && "PDF"].filter(Boolean).join(", ")}</p></div>
      <button type="button" class="link danger" aria-label=${`Retirar ${post.title}`} onClick=${() => setRemoving(post)}><${Icon} name="remove" />Retirar</button></li>`)}</ul>
    ${isNew && html`<${PostDialog} area=${area} today=${today} onClose=${() => setNew(false)} />`}
    ${removing && html`<${Confirm} title=${`Retirar "${removing.title}"`} action="Retirar" busy=${busy} problem=${problem} onConfirm=${remove} onClose=${() => setRemoving(null)}>Los empleados dejarán de verla y sus archivos se borrarán.<//>`}
  </section>`;
}

function PostDialog({ area, today, onClose }) {
  const [kind, setKind] = useState(area.kinds[0][0]);
  const [title, setTitle] = useState("");
  const [shift, setShift] = useState("");
  const [text, setText] = useState("");
  const [stops, setStops] = useState("");
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(addDays(today, DAYS[area.kinds[0][0]]));
  const [urgent, setUrgent] = useState(false);
  const [file, setFile] = useState(null); // { name, pages, pdf, total, url }
  const reading = useAction();
  const { busy, problem, run, setProblem } = useAction();
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.url); }, [file]);

  const chooseKind = (next) => { setKind(next); setTo(addDays(from, DAYS[next])); };
  const chooseFile = (event) => {
    const [chosen] = event.target.files;
    event.target.value = "";
    if (chosen) reading.run(async () => {
      const isPdf = chosen.type === "application/pdf" || /\.pdf$/i.test(chosen.name);
      const content = isPdf ? await readPdf(chosen) : { pages: [await compressImage(chosen, { side: 2000, limit: 600_000 })], pdf: null, total: 1 };
      setFile({ name: chosen.name, ...content, url: URL.createObjectURL(new Blob([content.pages[0].bytes], { type: "image/jpeg" })) });
    });
  };
  const parsed = kind === "route" ? readStops(stops) : { stops: [], problems: [] };
  const publish = async (event) => {
    event.preventDefault();
    if (title.trim().length < 2) return setProblem(kind === "route" ? "Escribe el nombre de la ruta." : "Escribe un título.");
    if (!from || !to || to < from) return setProblem("La fecha final no puede ser anterior a la inicial.");
    if (parsed.problems.length) return setProblem(`No se entiende esta parada: "${parsed.problems[0]}". Escribe la hora y el lugar, por ejemplo 06:10 Plaza Boulevares.`);
    if (!file && !text.trim() && !parsed.stops.length) return setProblem(kind === "menu" ? "Agrega la imagen o el PDF del menú." : "Agrega un archivo o escribe el contenido.");
    const error = await run(async () => {
      if (area.posts.length >= LIMITS.posts) throw new Problem("full", `Hay ${LIMITS.posts} publicaciones. Retira alguna antes de agregar otra.`);
      await api.publish(area.id, { kind, title: title.trim(), text: text.trim(), shift: kind === "route" ? shift.trim() : "", stops: parsed.stops, from, to, urgent: kind === "notice" && urgent }, file ?? {});
      await loadPortal();
    }, "No se pudo publicar. Inténtalo de nuevo.");
    if (!error) { toast("Publicado. Los empleados ya lo pueden ver."); onClose(); }
    return undefined;
  };

  return html`<${Dialog} title="Nueva publicación" onClose=${onClose}><form class="stack" onSubmit=${publish} novalidate>
    <${Choices} label="¿Qué vas a publicar?" options=${area.kinds} value=${kind} onChange=${chooseKind} />
    <${Field} label=${kind === "route" ? "Nombre de la ruta" : "Título"} value=${title} max=${LIMITS.title} onInput=${setTitle} />
    ${kind === "route" && html`<${Field} label="Turno (opcional)" value=${shift} max=${40} onInput=${setShift} />
      <${Field} label="Paradas y hora de llegada (opcional)" hint="Una por línea: 06:10 Plaza Boulevares. También puedes pegar dos columnas de Excel." multiline rows="6" value=${stops} onInput=${setStops} />
      ${parsed.stops.length > 0 && html`<p class="hint">${parsed.stops.length} paradas, de ${parsed.stops[0].time} a ${parsed.stops.at(-1).time}.</p>`}`}
    <div class="field"><span class="label">${kind === "menu" ? "Imagen o PDF del menú" : "Imagen o PDF (opcional)"}</span>
      ${file && html`<div class="photo-preview"><img src=${file.url} alt="Primera página de lo que vas a publicar" /><p class="hint">${file.name}${file.total > 1 ? `, ${file.total} páginas` : ""}${file.total > PDF_PAGES ? `. En pantalla se verán las primeras ${PDF_PAGES}; el PDF completo se puede descargar.` : ""}</p><button type="button" class="link" onClick=${() => setFile(null)}>Quitar archivo</button></div>`}
      ${!file && html`<label class="button outline file-button"><${Icon} name="document" />${reading.busy ? "Preparando el archivo" : "Elegir archivo"}<input type="file" accept="image/*,application/pdf,.pdf" onChange=${chooseFile} /></label>`}
      <${ProblemText}>${reading.problem}<//></div>
    <${Field} label=${`Texto (opcional)`} multiline rows="3" value=${text} max=${LIMITS.post} onInput=${setText} />
    <div class="pair"><${Field} label="Se muestra desde" type="date" value=${from} onInput=${setFrom} /><${Field} label="Hasta" type="date" value=${to} min=${from} onInput=${setTo} /></div>
    ${kind === "notice" && html`<label class="check"><input type="checkbox" checked=${urgent} onChange=${() => setUrgent(!urgent)} />Urgente: mostrar arriba en la página de inicio</label>`}
    <${ProblemText}>${problem}<//>
    <button class="button" disabled=${busy || reading.busy}>${busy ? "Publicando" : `Publicar ${NAMES[kind]}`}</button>
  </form><//>`;
}
