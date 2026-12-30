// Publicar y corregir menús, rutas y avisos: imagen, PDF, texto o paradas.
import { html, useCallback, useEffect, useRef, useState } from "./html.js";
import { api } from "./api.js";
import { compressImage, PDF_PAGES, readPdf } from "./files.js";
import { addDays, checkStops, isExpired, isLive, labelOf, LIMITS, menuTitle, Problem, rangeTitle, readOptions, routeName, routeTimes } from "./logic.js";
import { newRow, StopsEditor } from "./stops.js";
import { loadPortal, useStore } from "./store.js";
import { TranslateDraft } from "./traducir.js";
import { Choices, Confirm, Dialog, Empty, Field, Icon, ProblemText, toast, useAction, useBlobUrl } from "./ui.js";
import { ballotOf, pollOptions, Results } from "./votes.js";

const DAYS = { menu: 6, route: 364, notice: 7, closed: 7, doc: 90, found: 30, poll: 7 };
const NAMES = { menu: "menú", route: "ruta", notice: "aviso", closed: "día sin servicio", doc: "documento", found: "objeto", poll: "encuesta" };
const hasFile = (post) => post.pages.length > 0 || post.pdf !== null;
const written = (stops) => JSON.stringify(stops.filter(({ time, name }) => time || name).map(({ time, name }) => [time, name]));

export function Publications({ area }) {
  const { today } = useStore();
  const [isNew, setNew] = useState(false);
  const [editing, setEditing] = useState(null); // identificador de la publicación abierta para corregir
  const [copying, setCopying] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [counted, setCounted] = useState(null); // encuesta o aviso con el resultado a la vista
  const back = useRef(null); // al cerrar la corrección, el cursor vuelve al botón de esa publicación
  const { busy, problem, run } = useAction();
  // Otra persona pudo publicar o corregir algo: se pide lo más nuevo al entrar y al cancelar una corrección
  useEffect(() => { loadPortal(); }, [area.id]);
  const remove = async () => { if (!(await run(async () => { await api.removePost(area.id, removing); await loadPortal(); }))) { setRemoving(null); toast("Publicación retirada"); } };
  const close = () => { back.current = editing; setEditing(null); };
  // Las rutas van por nombre: al corregir una no cambia de lugar
  const posts = [...area.posts].sort((a, b) => (a.kind === "route") - (b.kind === "route") || (a.kind === "route" ? routeName(a).localeCompare(routeName(b), "es", { numeric: true }) : 0));
  const state = (post) => (isLive(post, today) ? "Publicado" : isExpired(post, today) ? "Vencido" : "Programado");
  return html`<section class="box"><div class="section-head"><h2>Lo que ven los empleados</h2><button type="button" class="button small" onClick=${() => setNew(true)}><${Icon} name="add" />Nueva publicación</button></div>
    ${!area.posts.length && html`<${Empty} title="Todavía no publicas nada">${area.id === "comedor" ? "Sube la foto o el PDF del menú de la semana." : area.id === "transporte" ? "Sube cada ruta con sus paradas y horarios. Después puedes corregirlos aquí mismo." : "Publica avisos para los empleados."}<//>`}
    <ul class="rows publications">${posts.map((post) => (post.id === editing
      ? html`<li key=${post.id} class="record editing"><${PostForm} area=${area} today=${today} post=${post} onDone=${close} onCancel=${() => { close(); loadPortal(); }} /></li>`
      : html`<li key=${post.id} class="record"><div><p class="meta"><span class=${`badge ${isLive(post, today) ? "done" : ""}`}>${state(post)}</span><span>${labelOf(area.kinds, post.kind) || "Aviso"}</span><span>${post.day ? rangeTitle(post.day, post.until) : rangeTitle(post.from, post.to)}</span></p>
        <h3 class="text">${post.title}</h3>${routeTimes(post) && html`<p>${routeTimes(post)}</p>`}
        <p class="hint">${[post.kind === "closed" && area.id === "transporte" && closedRoutes(area, post), post.stops.length && `${post.stops.length} paradas`, post.pages.length && `${post.pages.length} ${post.pages.length === 1 ? "imagen" : "imágenes"}`, post.pdf && "PDF"].filter(Boolean).join(", ")}</p>
        ${counted === post.id && html`<${Results} area=${area} ballot=${ballotOf(post)} options=${post.kind === "poll" ? pollOptions(post) : [["ok", "Confirmaron que lo leyeron"]]} />`}</div>
        <div class="buttons">${(post.kind === "poll" || post.ack) && html`<button type="button" class="button outline small" aria-label=${`${post.kind === "poll" ? "Ver votos" : "Ver confirmaciones"} de ${post.title}`} aria-expanded=${counted === post.id ? "true" : "false"} onClick=${() => setCounted(counted === post.id ? null : post.id)}>${post.kind === "poll" ? "Ver votos" : "Ver confirmaciones"}</button>`}<button type="button" class="button outline small" aria-label=${`Editar ${routeName(post)}`} onClick=${() => setEditing(post.id)}
            ref=${(button) => { if (button && back.current === post.id) { back.current = null; button.focus(); } }}>Editar</button>
          ${post.kind === "route" && html`<button type="button" class="link" aria-label=${`Copiar ${routeName(post)} a otro turno`} onClick=${() => setCopying(post)}>Copiar</button>`}
          <button type="button" class="link danger" aria-label=${`Retirar ${routeName(post)}`} onClick=${() => setRemoving(post)}>Retirar</button></div></li>`))}</ul>
    ${isNew && html`<${Dialog} title="Nueva publicación" onClose=${() => setNew(false)}><${PostForm} area=${area} today=${today} onDone=${() => setNew(false)} /><//>`}
    ${copying && html`<${Dialog} title="Copiar ruta a otro turno" onClose=${() => setCopying(null)}><${PostForm} area=${area} today=${today} base=${copying} onDone=${() => setCopying(null)} /><//>`}
    ${removing && html`<${Confirm} title=${`Retirar "${routeName(removing)}"`} action="Retirar" busy=${busy} problem=${problem} onConfirm=${remove} onClose=${() => setRemoving(null)}>Los empleados dejarán de verla y sus archivos se borrarán.<//>`}
  </section>`;
}

const closedRoutes = (area, { routes }) => area.posts.filter(({ id }) => routes.includes(id)).map(routeName).join(", ") || "Todas las rutas";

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
  const [day, setDay] = useState(post?.day ?? ""); // fecha en el calendario del inicio
  const [until, setUntil] = useState(post && post.until > post.day ? post.until : "");
  const [routes, setRoutes] = useState(post?.routes ?? []); // las que no salen; vacío son todas
  const [urgent, setUrgent] = useState(first?.urgent ?? false);
  const [ack, setAck] = useState(first?.ack ?? false);
  const [options, setOptions] = useState("");
  const [keepsFile, setKeepsFile] = useState(Boolean(post && hasFile(post)));
  const [file, setFile] = useState(null); // archivo nuevo: { name, pages, pdf, total, url }
  const reading = useAction();
  const { busy, problem, run, setProblem } = useAction();
  const form = useRef(null);
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.url); }, [file]);
  // El cursor pasa a la corrección al dibujarla y no después: así no se pierde lo que alguien ya empezó a escribir
  const start = useCallback((element) => { form.current = element; if (element && post) { element.focus({ preventScroll: true }); element.scrollIntoView(); } }, []);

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
  const isClosed = kind === "closed";
  const hasDay = isClosed || (kind === "notice" && day !== ""); // se muestra hasta que pasa ese día
  const isPoll = kind === "poll"; // las opciones no se cambian después: ya hay votos
  const changedStops = keepsFile && isRoute && written(rows) !== written(first.stops);

  const ask = (name, message) => { form.current.elements[name].focus(); setProblem(message); };
  const save = async (event) => {
    event.preventDefault();
    if (title.trim().length < 2) return ask("title", isRoute ? "Escribe el nombre de la ruta." : isPoll ? "Escribe la pregunta." : isClosed ? "Escribe el motivo." : "Escribe un título.");
    if (isPoll && !post && readOptions(options).length < 2) return ask("options", "Escribe al menos dos opciones, una por renglón.");
    if (isPoll && !post && readOptions(options).length > LIMITS.options) return ask("options", `Escribe ${LIMITS.options} opciones como máximo.`);
    if (base && title.trim() === base.title && ["", base.shift].includes(shift.trim())) return ask("shift", "Escribe el turno para distinguirla de la original.");
    const { stops, ...missing } = isRoute ? checkStops(rows) : { stops: [] };
    setWrong(missing.key ? missing : null);
    if (!stops) return setProblem(missing.key ? null : missing.text);
    if (isClosed && !day) return ask("day", "Elige el día sin servicio.");
    if (hasDay && until && until < day) return setProblem("La fecha final no puede ser anterior a la inicial.");
    if (hasDay && !post && (until || day) < today) return setProblem("Esa fecha ya pasó.");
    if (!hasDay && (!from || !to || to < from)) return setProblem("La fecha final no puede ser anterior a la inicial.");
    if (!isPoll && !hasDay && !file && !keepsFile && !text.trim() && !stops.length) return setProblem(kind === "menu" ? "Agrega la imagen o el PDF del menú." : isRoute ? "Agrega las paradas o un archivo." : "Agrega un archivo o escribe el contenido.");
    const content = { title: title.trim(), text: text.trim(), shift: isRoute ? shift.trim() : "", stops, ...(hasDay ? { from: post?.from ?? today, to: until || day } : { from, to }), day: hasDay ? day : "", until: hasDay ? until || day : "", routes: isClosed ? routes : [], urgent: kind === "notice" && urgent, ack: kind === "notice" && ack, ...(isPoll && !post && { options: readOptions(options) }) };
    const error = await run(async () => {
      if (post) await api.changePost(area.id, first, content, file ?? (keepsFile ? undefined : {}));
      else {
        if (area.posts.length >= LIMITS.posts) throw new Problem("full", `Hay ${LIMITS.posts} publicaciones. Retira alguna antes de agregar otra.`);
        await api.publish(area.id, { kind, ...content }, file ?? {});
      }
      await loadPortal();
    }, "No se pudo publicar. Inténtalo de nuevo.");
    if (!error) { toast(`${post ? "Cambios guardados" : "Publicado"}. ${isLive(content, today) ? "Los empleados ya lo pueden ver." : `Fechas en que se muestra: ${rangeTitle(content.from, content.to)}.`}`); onDone(); }
    return undefined;
  };

  return html`<form class="stack" ref=${start} tabindex="-1" aria-label=${post ? `Editar ${routeName(post)}` : undefined} onSubmit=${save} novalidate>
    ${!first && html`<${Choices} label="¿Qué vas a publicar?" options=${area.kinds} value=${kind} onChange=${chooseKind} />`}
    ${kind === "menu" && html`<${Choices} label="¿Cuál menú?" options=${area.menus} value=${area.menus.find(([id]) => menuTitle(area, id) === title)?.[0]} onChange=${(id) => setTitle(menuTitle(area, id))} />`}
    ${isClosed && html`<${DayFields} label="Día sin servicio" today=${today} isNew=${!post} day=${day} until=${until} onDay=${setDay} onUntil=${setUntil} />
      ${area.id === "transporte" && html`<${RouteChips} area=${area} value=${routes} onChange=${setRoutes} />`}`}
    <${Field} label=${isRoute ? "Nombre de la ruta" : isPoll ? "Pregunta" : isClosed ? "Motivo" : "Título"} name="title" value=${title} max=${LIMITS.title} onInput=${setTitle} /><${TranslateDraft} text=${title} onChange=${(next) => setTitle(next.slice(0, LIMITS.title))} />
    ${isPoll && !post && html`<${Field} label="Opciones, una por renglón" name="options" hint=${`De 2 a ${LIMITS.options}. Después de publicar ya no se pueden cambiar.`} multiline rows="4" value=${options} onInput=${setOptions} /><${TranslateDraft} text=${options} onChange=${setOptions} />`}
    ${isPoll && post && html`<p class="hint">Opciones: ${post.options.join(", ")}</p>`}
    ${isRoute && html`<${Field} label=${base ? "Turno" : "Turno (opcional)"} name="shift" hint=${base && (base.shift ? `La original es ${base.shift}. Escribe otro.` : "La original no tiene turno. Escribe uno.")} value=${shift} max=${40} onInput=${setShift} />
      <${StopsEditor} rows=${rows} wrong=${wrong} onChange=${(next) => { setWrong(null); setRows(next); }} />`}
    <div class="field"><span class="label">${kind === "menu" ? "Imagen o PDF del menú" : "Imagen o PDF (opcional)"}</span>
      ${file && html`<div class="photo-preview"><img src=${file.url} alt="Primera página de lo que vas a publicar" /><p class="hint">${file.name}${file.total > 1 ? `, ${file.total} páginas` : ""}${file.total > PDF_PAGES ? `. En pantalla se verán las primeras ${PDF_PAGES}; el PDF completo se puede descargar.` : ""}</p><button type="button" class="link" onClick=${() => setFile(null)}>Quitar archivo</button></div>`}
      ${!file && keepsFile && html`<${CurrentFile} post=${first} onRemove=${() => setKeepsFile(false)} />`}
      ${changedStops && html`<p class="note"><${Icon} name="warning" /><span>El archivo no cambia solo. Si todavía muestra el horario anterior, quítalo o sube el nuevo.</span></p>`}
      ${!file && !keepsFile && html`<label class="button outline file-button"><${Icon} name="document" />${reading.busy ? "Preparando el archivo" : "Elegir archivo"}<input type="file" accept="image/*,application/pdf,.pdf" onChange=${chooseFile} /></label>`}
      <${ProblemText}>${reading.problem}<//></div>
    <${Field} label="Texto (opcional)" multiline rows="3" value=${text} max=${LIMITS.post} onInput=${setText} /><${TranslateDraft} text=${text} onChange=${setText} />
    ${kind === "notice" && html`<${DayFields} label="Fecha en el calendario (opcional)" today=${today} isNew=${!post} day=${day} until=${until} onDay=${setDay} onUntil=${setUntil} />`}
    ${!hasDay && html`<div class="pair"><${Field} label="Se muestra desde" type="date" value=${from} onInput=${setFrom} /><${Field} label="Hasta" type="date" value=${to} min=${from} onInput=${setTo} /></div>`}
    ${kind === "found" && html`<p class="hint">Escribe dónde se recoge. No publiques nombres ni fotos de identificaciones.</p>`}
    ${kind === "notice" && html`<label class="check"><input type="checkbox" checked=${urgent} onChange=${() => setUrgent(!urgent)} />Urgente: mostrar arriba en la página de inicio</label>
      <label class="check"><input type="checkbox" checked=${ack} onChange=${() => setAck(!ack)} />Pedir que confirmen que lo leyeron</label>`}
    ${post ? html`<div class="save-bar"><${ProblemText}>${problem}<//><div class="buttons"><button class="button" disabled=${busy || reading.busy}>${busy ? "Guardando" : "Guardar"}</button><button type="button" class="button quiet" onClick=${onCancel}>Cancelar</button></div></div>`
      : html`<${ProblemText}>${problem}<//><button class="button" disabled=${busy || reading.busy}>${busy ? "Publicando" : `Publicar ${NAMES[kind]}`}</button>`}
  </form>`;
}

const DayFields = ({ label, today, isNew, day, until, onDay, onUntil }) => html`<div class="pair"><${Field} label=${label} name="day" type="date" min=${isNew ? today : undefined} value=${day} onInput=${onDay} />${day && html`<${Field} label="Hasta (si dura varios días)" type="date" min=${day} value=${until} onInput=${onUntil} />`}</div>`;
function RouteChips({ area, value, onChange }) {
  const all = area.posts.filter((post) => post.kind === "route").sort((a, b) => routeName(a).localeCompare(routeName(b), "es", { numeric: true }));
  if (all.length < 2) return null;
  return html`<fieldset class="choices"><legend>¿Qué rutas no salen?</legend><div class="chips"><button type="button" class="chip" aria-pressed=${value.length ? "false" : "true"} onClick=${() => onChange([])}>Todas</button>
    ${all.map(({ id, ...post }) => html`<button type="button" key=${id} class="chip" aria-pressed=${value.includes(id) ? "true" : "false"} onClick=${() => onChange(value.includes(id) ? value.filter((other) => other !== id) : [...value, id])}>${routeName(post)}</button>`)}</div></fieldset>`;
}
function CurrentFile({ post, onRemove }) {
  const { url } = useBlobUrl(async () => api.readFile(post.pages[0].id), [post.id]);
  return html`<div class="photo-preview"><div class="frame">${url && html`<img src=${url} alt="Primera página del archivo publicado" />`}</div><p class="hint">${post.pdf?.name ?? "Imagen publicada"}</p><button type="button" class="link" onClick=${onRemove}>Quitar archivo</button></div>`;
}
