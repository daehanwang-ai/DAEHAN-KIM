// Publicar y corregir menús, rutas y avisos: imagen, PDF, texto o paradas.
import { html, useEffect, useRef, useState } from "../vendor/preact-htm.js";
import { api } from "./api.js";
import { compressImage, PDF_PAGES, readPdf } from "./files.js";
import { addDays, checkStops, isExpired, isLive, labelOf, LIMITS, menuTitle, Problem, rangeTitle, routeName, routeTimes } from "./logic.js";
import { newRow, StopsEditor } from "./stops.js";
import { loadPortal, useStore } from "./store.js";
import { Choices, Confirm, Dialog, Empty, Field, Icon, ProblemText, toast, useAction, useBlobUrl } from "./ui.js";

const DAYS = { menu: 6, route: 364, notice: 7, doc: 90, found: 30 };
const NAMES = { menu: "menú", route: "ruta", notice: "aviso", doc: "documento", found: "objeto" };
const hasFile = (post) => post.pages.length > 0 || post.pdf !== null;
const written = (stops) => JSON.stringify(stops.filter(({ time, name }) => time || name).map(({ time, name }) => [time, name]));

export function Publications({ area }) {
  const { today } = useStore();
  const [isNew, setNew] = useState(false);
  const [editing, setEditing] = useState(null); // identificador de la publicación abierta para corregir
  const [copying, setCopying] = useState(null);
  const [removing, setRemoving] = useState(null);
  const back = useRef(null); // al cerrar la corrección, el cursor vuelve al botón de esa publicación
  const { busy, problem, run } = useAction();
  // Otra persona pudo publicar o corregir algo: se pide lo más nuevo al entrar y al cancelar una corrección
  useEffect(() => { loadPortal(); }, [area.id]);
  const remove = async () => { if (!(await run(async () => { await api.removePost(area.id, removing); await loadPortal(); }))) { setRemoving(null); toast("Publicación retirada"); } };
  const close = () => { back.current = editing; setEditing(null); };
  // Las rutas van por nombre: al corregir una no cambia de lugar
  const posts = [...area.posts].sort((a, b) => (a.kind === "route") - (b.kind === "route") || (a.kind === "route" ? routeName(a).localeCompare(routeName(b), "es", { numeric: true }) : 0));
  const state = (post) => (isLive(post, today) ? "Publicado" : isExpired(post, today) ? "Vencido" : "Programado");
  return html`<section class="stack"><div class="section-head"><h2>Lo que ven los empleados</h2><button type="button" class="button" onClick=${() => setNew(true)}><${Icon} name="add" />Nueva publicación</button></div>
    ${!area.posts.length && html`<${Empty} title="Todavía no publicas nada">${area.id === "comedor" ? "Sube la foto o el PDF del menú de la semana." : area.id === "transporte" ? "Sube cada ruta con sus paradas y horarios. Después puedes corregirlos aquí mismo." : "Publica avisos para los empleados."}<//>`}
    <ul class="publications">${posts.map((post) => (post.id === editing
      ? html`<li key=${post.id} class="card editing"><${PostForm} area=${area} today=${today} post=${post} onDone=${close} onCancel=${() => { close(); loadPortal(); }} /></li>`
      : html`<li key=${post.id} class="card"><div><p class="meta"><span class=${`badge ${isLive(post, today) ? "done" : ""}`}>${state(post)}</span><span>${labelOf(area.kinds, post.kind) || "Aviso"}</span><span>${rangeTitle(post.from, post.to)}</span></p>
        <h3>${post.title}</h3>${routeTimes(post) && html`<p>${routeTimes(post)}</p>`}
        <p class="hint">${[post.stops.length && `${post.stops.length} paradas`, post.pages.length && `${post.pages.length} ${post.pages.length === 1 ? "imagen" : "imágenes"}`, post.pdf && "PDF"].filter(Boolean).join(", ")}</p></div>
        <div class="buttons"><button type="button" class="button outline" aria-label=${`Editar ${routeName(post)}`} onClick=${() => setEditing(post.id)}
            ref=${(button) => { if (button && back.current === post.id) { back.current = null; button.focus(); } }}><${Icon} name="edit" />Editar</button>
          ${post.kind === "route" && html`<button type="button" class="link" aria-label=${`Copiar ${routeName(post)} a otro turno`} onClick=${() => setCopying(post)}><${Icon} name="copy" />Copiar</button>`}
          <button type="button" class="link danger" aria-label=${`Retirar ${routeName(post)}`} onClick=${() => setRemoving(post)}><${Icon} name="remove" />Retirar</button></div></li>`))}</ul>
    ${isNew && html`<${Dialog} title="Nueva publicación" onClose=${() => setNew(false)}><${PostForm} area=${area} today=${today} onDone=${() => setNew(false)} /><//>`}
    ${copying && html`<${Dialog} title="Copiar ruta a otro turno" onClose=${() => setCopying(null)}><${PostForm} area=${area} today=${today} base=${copying} onDone=${() => setCopying(null)} /><//>`}
    ${removing && html`<${Confirm} title=${`Retirar "${routeName(removing)}"`} action="Retirar" busy=${busy} problem=${problem} onConfirm=${remove} onClose=${() => setRemoving(null)}>Los empleados dejarán de verla y sus archivos se borrarán.<//>`}
  </section>`;
}

/** Formulario único. Con [post] corrige esa publicación; con [base] parte de una ruta para otro turno; sin nada, publica desde cero. */
function PostForm({ area, today, post, base, onDone, onCancel }) {
  const [first] = useState(post ?? base ?? null); // si alguien más la cambia mientras tanto, se compara con esta versión
  const [kind, setKind] = useState(first?.kind ?? area.kinds[0][0]);
  const [title, setTitle] = useState(first?.title ?? "");
  const [shift, setShift] = useState(post?.shift ?? "");
  const [text, setText] = useState(first?.text ?? "");
  const [rows, setRows] = useState(() => (first?.stops.length ? first.stops : [{}, {}]).map(newRow));
  const [wrong, setWrong] = useState(null);
  const [from, setFrom] = useState(post?.from ?? today);
  const [to, setTo] = useState(post?.to ?? addDays(today, DAYS[kind]));
  const [urgent, setUrgent] = useState(first?.urgent ?? false);
  const [keepsFile, setKeepsFile] = useState(Boolean(post && hasFile(post)));
  const [file, setFile] = useState(null); // archivo nuevo: { name, pages, pdf, total, url }
  const reading = useAction();
  const { busy, problem, run, setProblem } = useAction();
  const form = useRef(null);
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.url); }, [file]);
  useEffect(() => { if (post) { form.current.focus({ preventScroll: true }); form.current.scrollIntoView(); } }, []);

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
  const isRoute = kind === "route";
  const changedStops = keepsFile && isRoute && written(rows) !== written(first.stops);

  const ask = (name, message) => { form.current.elements[name].focus(); setProblem(message); };
  const save = async (event) => {
    event.preventDefault();
    if (title.trim().length < 2) return ask("title", isRoute ? "Escribe el nombre de la ruta." : "Escribe un título.");
    if (base && title.trim() === base.title && ["", base.shift].includes(shift.trim())) return ask("shift", "Escribe el turno para distinguirla de la original.");
    const { stops, ...missing } = isRoute ? checkStops(rows) : { stops: [] };
    setWrong(missing.key ? missing : null);
    if (!stops) return setProblem(missing.key ? null : missing.text);
    if (!from || !to || to < from) return setProblem("La fecha final no puede ser anterior a la inicial.");
    if (!file && !keepsFile && !text.trim() && !stops.length) return setProblem(kind === "menu" ? "Agrega la imagen o el PDF del menú." : isRoute ? "Agrega las paradas o un archivo." : "Agrega un archivo o escribe el contenido.");
    const content = { title: title.trim(), text: text.trim(), shift: isRoute ? shift.trim() : "", stops, from, to, urgent: kind === "notice" && urgent };
    const error = await run(async () => {
      if (post) await api.changePost(area.id, first, content, file ?? (keepsFile ? undefined : {}));
      else {
        if (area.posts.length >= LIMITS.posts) throw new Problem("full", `Hay ${LIMITS.posts} publicaciones. Retira alguna antes de agregar otra.`);
        await api.publish(area.id, { kind, ...content }, file ?? {});
      }
      await loadPortal();
    }, "No se pudo publicar. Inténtalo de nuevo.");
    if (!error) { toast(`${post ? "Cambios guardados" : "Publicado"}. ${isLive(content, today) ? "Los empleados ya lo pueden ver." : `Fechas en que se muestra: ${rangeTitle(from, to)}.`}`); onDone(); }
    return undefined;
  };

  return html`<form class="stack" ref=${form} tabindex="-1" aria-label=${post ? `Editar ${routeName(post)}` : undefined} onSubmit=${save} novalidate style=${{ "--area": area.color }}>
    ${!first && html`<${Choices} label="¿Qué vas a publicar?" options=${area.kinds} value=${kind} onChange=${chooseKind} />`}
    ${kind === "menu" && html`<${Choices} label="¿Cuál menú?" options=${area.menus} value=${area.menus.find(([id]) => menuTitle(area, id) === title)?.[0]} onChange=${(id) => setTitle(menuTitle(area, id))} />`}
    <${Field} label=${isRoute ? "Nombre de la ruta" : "Título"} name="title" value=${title} max=${LIMITS.title} onInput=${setTitle} />
    ${isRoute && html`<${Field} label=${base ? "Turno" : "Turno (opcional)"} name="shift" hint=${base && (base.shift ? `La original es ${base.shift}. Escribe otro.` : "La original no tiene turno. Escribe uno.")} value=${shift} max=${40} onInput=${setShift} />
      <${StopsEditor} rows=${rows} wrong=${wrong} onChange=${(next) => { setWrong(null); setRows(next); }} />`}
    <div class="field"><span class="label">${kind === "menu" ? "Imagen o PDF del menú" : "Imagen o PDF (opcional)"}</span>
      ${file && html`<div class="photo-preview"><img src=${file.url} alt="Primera página de lo que vas a publicar" /><p class="hint">${file.name}${file.total > 1 ? `, ${file.total} páginas` : ""}${file.total > PDF_PAGES ? `. En pantalla se verán las primeras ${PDF_PAGES}; el PDF completo se puede descargar.` : ""}</p><button type="button" class="link" onClick=${() => setFile(null)}>Quitar archivo</button></div>`}
      ${!file && keepsFile && html`<${CurrentFile} post=${first} onRemove=${() => setKeepsFile(false)} />`}
      ${changedStops && html`<p class="note"><${Icon} name="warning" /><span>El archivo no cambia solo. Si todavía muestra el horario anterior, quítalo o sube el nuevo.</span></p>`}
      ${!file && !keepsFile && html`<label class="button outline file-button"><${Icon} name="document" />${reading.busy ? "Preparando el archivo" : "Elegir archivo"}<input type="file" accept="image/*,application/pdf,.pdf" onChange=${chooseFile} /></label>`}
      <${ProblemText}>${reading.problem}<//></div>
    <${Field} label="Texto (opcional)" multiline rows="3" value=${text} max=${LIMITS.post} onInput=${setText} />
    <div class="pair"><${Field} label="Se muestra desde" type="date" value=${from} onInput=${setFrom} /><${Field} label="Hasta" type="date" value=${to} min=${from} onInput=${setTo} /></div>
    ${kind === "found" && html`<p class="hint">Escribe dónde se recoge. No publiques nombres ni fotos de identificaciones.</p>`}
    ${kind === "notice" && html`<label class="check"><input type="checkbox" checked=${urgent} onChange=${() => setUrgent(!urgent)} />Urgente: mostrar arriba en la página de inicio</label>`}
    ${post ? html`<div class="save-bar"><${ProblemText}>${problem}<//><div class="buttons"><button class="button" disabled=${busy || reading.busy}>${busy ? "Guardando" : "Guardar"}</button><button type="button" class="button quiet" onClick=${onCancel}>Cancelar</button></div></div>`
      : html`<${ProblemText}>${problem}<//><button class="button" disabled=${busy || reading.busy}>${busy ? "Publicando" : `Publicar ${NAMES[kind]}`}</button>`}
  </form>`;
}

function CurrentFile({ post, onRemove }) {
  const { url } = useBlobUrl(async () => api.readFile(post.pages[0].id), [post.id]);
  return html`<div class="photo-preview">${url && html`<img src=${url} alt="Primera página del archivo publicado" />`}<p class="hint">${post.pdf?.name ?? "Imagen publicada"}</p><button type="button" class="link" onClick=${onRemove}>Quitar archivo</button></div>`;
}
