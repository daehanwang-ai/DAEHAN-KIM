// Panel: una contraseña por área. Resumen, VOC, opiniones y publicaciones del proveedor.
import { html, useEffect, useRef, useState } from "./html.js";
import { api } from "./api.js";
import { AverageChart, Change, CountBars, Distribution, hours, OptionBars, Opposites, Tile } from "./charts.js";
import {
  addCounts, addDays, AREAS, bucketsOf, dayOf, folio, isCurrentPeriod, isFutureTag, isLate, isReopened, labelOf, LIMITS, menuTitle, messageOf, momentTitle, movePeriod, oneDecimal, OWNER, PERIODS,
  periodOf, periodTag, periodTitle, REPLIES, STATUS, summarize, tilesOf, toCsv, vocStats,
} from "./logic.js";
import { DishesPanel, LivePanel, MaterialsPanel } from "./board.js";
import { compressImage } from "./files.js";
import { translate } from "./idioma.js";
import { ExtraPanel } from "./horas.js";
import { PhotoDialog } from "./mine.js";
import { Owner } from "./owner.js";
import { Passengers } from "./pasajeros.js";
import { Publications } from "./publish.js";
import { RulesPanel } from "./reglas.js";
import { activeAreas, areaOf, loadPortal, useStore, useWatch } from "./store.js";
import { askRows, BusBoard } from "./tablero.js";
import { Translate, TranslateDraft } from "./traducir.js";
import { Await, Choices, Confirm, Dialog, Empty, Field, Icon, LanguageButton, ProblemText, saveFile, Segments, StarRow, StatusBadge, Title, toast, useAction, useLoad } from "./ui.js";
import { VisitsPanel } from "./visitas-panel.js";

const STARS = [1, 2, 3, 4, 5];
const go = (hash) => { location.hash = hash; };
/** Áreas con panel: las visibles y RH, que lleva la asistencia y el reglamento aunque los empleados no la vean. */
export const areasWithPanel = () => [...activeAreas(), ...(areaOf("nomina").on ? [] : [areaOf("nomina")])];

// ---------------------------------------------------------------- Entrada
export function Admin({ path }) {
  const [, redraw] = useState(0);
  const [notice, setNotice] = useState(null);
  const session = api.admin();
  const [id, tab, item] = path;
  useEffect(() => { // al abrir el panel se comprueba que la contraseña no haya cambiado
    if (session) api.isAdminValid().then((valid) => { if (!valid) { setNotice(messageOf({ code: "expired" })); redraw((n) => n + 1); } }, () => {});
  }, [session?.uid]);
  const leave = (message = null) => { api.signOutAdmin(); setNotice(message); redraw((n) => n + 1); if (!message) go("#/"); };

  if (!session) return html`<${Gate} key=${id} first=${id} notice=${notice} onEnter=${(entered) => { setNotice(null); go(`#/admin/${entered}`); redraw((n) => n + 1); }} />`;
  const isOwner = session.id === OWNER;
  const place = id === OWNER || (AREAS[id] && (isOwner || id === session.id)) ? id : session.id;
  if (place !== id) { queueMicrotask(() => location.replace(`#/admin/${place}`)); return null; }
  const onDenied = async () => { if (!(await api.isAdminValid().catch(() => true))) leave(messageOf({ code: "expired" })); };
  return place === OWNER ? html`<${Owner} tab=${tab} item=${item} onLeave=${() => leave()} onDenied=${onDenied} />`
    : html`<${AreaPanel} key=${place} id=${place} tab=${tab} item=${item} isOwner=${isOwner} onLeave=${() => leave()} onDenied=${onDenied} />`;
}

function Gate({ first, notice, onEnter }) {
  const [chosen, setChosen] = useState(first === OWNER || AREAS[first] ? first : null);
  return html`<header class="top"><a class="brand" href="#/" aria-label="SEMEX, inicio"><img src="img/logo.webp" alt="" width="54" height="40" /></a><nav aria-label="Cuenta"><${LanguageButton} /><a class="top-link" href="#/">Página de empleados</a></nav></header>
    <main><div class="sheet gate"><section class="block"><${Title}>Administración<//>
      ${notice ? html`<p class="problem" role="alert"><${Icon} name="warning" /><span>${notice}</span></p>` : html`<p class="hint">Elige tu área y escribe su contraseña.</p>`}
      <ul class="rows doors"><li><button type="button" class="door owner-door" onClick=${() => setChosen(OWNER)}><strong>Servicios Generales (principal)</strong><${Icon} name="next" /></button></li>
        ${areasWithPanel().map((area) => html`<li key=${area.id}><button type="button" class="door" onClick=${() => setChosen(area.id)}><strong>${area.name}</strong><${Icon} name="next" /></button></li>`)}</ul>
      ${chosen && html`<${PasswordDialog} key=${chosen} id=${chosen} onEnter=${() => onEnter(chosen)} onClose=${() => setChosen(null)} />`}
    </section></div></main>`;
}

function PasswordDialog({ id, onEnter, onClose }) {
  const [password, setPassword] = useState("");
  const [isVisible, setVisible] = useState(false);
  const { busy, problem, run, setProblem } = useAction();
  const enter = async (event) => {
    event.preventDefault();
    if (!password) return setProblem("Escribe la contraseña.");
    if (!(await run(() => api.signInAdmin(id, password.trim())))) onEnter();
    return undefined;
  };
  const name = id === OWNER ? "Servicios Generales (principal)" : areaOf(id).name;
  return html`<${Dialog} title=${`Entrar a ${name}`} onClose=${onClose}><form class="stack" onSubmit=${enter} novalidate>
    <${Field} label="Contraseña" type=${isVisible ? "text" : "password"} value=${password} autocomplete="current-password" autocapitalize="none" spellcheck=${false} autofocus onInput=${setPassword} />
    <label class="check"><input type="checkbox" checked=${isVisible} onChange=${() => setVisible(!isVisible)} />Mostrar contraseña</label>
    <${ProblemText}>${problem}<//>
    <button class="button" disabled=${busy}>${busy ? "Entrando" : "Entrar"}</button>
  </form><//>`;
}

// ---------------------------------------------------------------- Marco del panel
export function Shell({ title, tabs, tab, base, back, onLeave, children }) {
  const current = useRef(null);
  useEffect(() => { current.current?.scrollIntoView({ inline: "center", block: "nearest" }); }, [tab]); // en el teléfono no caben todas
  return html`<header class="panel-top">
      <div class="panel-title">${back && html`<a class="icon-button" href=${back}><${Icon} name="back" label="Volver al panel principal" /></a>`}<${Title} name=${[tabs.find(([id]) => id === tab)?.[1], title]}>${title}<//><small>Administración</small></div>
      <nav class="panel-exits" aria-label="Salidas"><${LanguageButton} /><a class="top-link" href="#/">Página de empleados</a><button type="button" class="top-link" onClick=${onLeave}>Salir</button></nav>
    </header>
    <div class="panel-frame"><nav class="tabs" aria-label="Secciones del panel">${tabs.map(([id, text, count]) => html`<a key=${id} ref=${id === tab ? current : null} href=${`${base}/${id}`} aria-current=${id === tab ? "page" : undefined}>${text}${count > 0 && html`<span class="dot">${count}</span>`}</a>`)}</nav>
    <main><div class="panel">${children}</div></main></div>`;
}

const WATCH = 60e3;
/** Una sola notificación con todo lo que llegó desde la última vez. */
export function announce(lines) {
  const news = lines.filter(Boolean);
  if (news.length) toast(news.map((line) => translate(line)).join(". "));
}
/** Avisa sin que haya que recargar: llegó un VOC, la persona reabrió uno o Servicios Generales mandó un aviso. */
function useNews(area, { onVoc, onNotice }) {
  const known = useRef(null);
  useWatch(async (isGone) => {
    const now = await api.lookAt(area.id).catch(() => null);
    if (!now || isGone()) return;
    const old = known.current ?? now;
    known.current = now;
    announce([
      now.fresh > old.fresh && `Llegó un VOC nuevo de ${translate(area.name)}`,
      now.reopened > old.reopened && `Reabrieron un VOC de ${translate(area.name)}`,
      now.notice > old.notice && "Nuevo aviso de Servicios Generales",
    ]);
    if (now.fresh !== old.fresh || now.reopened !== old.reopened) onVoc();
    if (now.notice !== old.notice) onNotice();
  }, WATCH);
}

function AreaPanel({ id, tab, item, isOwner, onLeave, onDenied }) {
  useStore();
  const area = areaOf(id);
  const pending = useLoad(async () => (await Promise.all(["new", "progress"].map((status) => api.listVoc(id, "status", status)))).flat(), []);
  useEffect(() => { if (["denied", "expired"].includes(pending.error?.code)) onDenied(); }, [pending.error]);
  const notices = useLoad(() => api.listNotices(id), []);
  const [questions, setQuestions] = useState(0); // las que el reglamento no contestó
  const countQuestions = () => (id === "nomina" ? api.countQuestions().then(setQuestions, () => {}) : undefined);
  useEffect(() => { countQuestions(); }, []);
  useNews(area, { onVoc: () => pending.reload(), onNotice: () => notices.reload() });
  const own = { transporte: [["pasajeros", "Pasajeros"]], vigilancia: [["visitas", "Visitas"]], nomina: [["extra", "Tiempo extra"], ["reglas", "Reglamento", questions]], comedor: [["platillos", "Platillos"]], mro: [["materiales", "Materiales"]] }[id] ?? [];
  const service = area.on || id !== "nomina" ? [["resumen", "Resumen"], ["voc", "VOC", pending.data?.length], ["publicar", "Publicar"], ["vivo", "En vivo"], ["opiniones", "Opiniones"]] : [];
  const tabs = id === "nomina" ? [...own, ...service] : [...service.slice(0, 3), ...own, ...service.slice(3)];
  if (!isOwner) tabs[0] = [tabs[0][0], tabs[0][1], notices.data?.filter(({ readAt }) => !readAt).length]; // los avisos sin leer están en la primera pestaña
  const now = tabs.some(([each]) => each === tab) ? tab : tabs[0][0];
  return html`<${Shell} title=${area.name} tabs=${tabs} tab=${now} base=${`#/admin/${id}`} back=${isOwner ? "#/admin/owner" : null} onLeave=${onLeave}>
    ${now === tabs[0][0] && html`<${Notices} notices=${notices} isOwner=${isOwner} />`}
    ${now === "voc" ? html`<${VocInbox} area=${area} pending=${pending} isOwner=${isOwner} />`
      : now === "opiniones" ? html`<${Opinions} area=${area} isOwner=${isOwner} />`
      : now === "vivo" ? html`<${LivePanel} area=${area} />`
      : now === "platillos" ? html`<${DishesPanel} area=${area} />`
      : now === "materiales" ? html`<${MaterialsPanel} />`
      : now === "pasajeros" ? html`<${Passengers} />`
      : now === "visitas" ? html`<${VisitsPanel} isOwner=${isOwner} />`
      : now === "extra" ? html`<${ExtraPanel} item=${item} base="#/admin/nomina/extra" />`
      : now === "reglas" ? html`<${RulesPanel} onQuestions=${countQuestions} />`
      : now === "publicar" ? html`<${Publications} area=${area} />`
      : html`<${Dashboard} area=${area} pending=${pending} />`}
  <//>`;
}

// ---------------------------------------------------------------- Avisos del propietario
function Notices({ notices, isOwner }) {
  const [showsAll, setShowsAll] = useState(false);
  const { today } = useStore();
  const { busy, run } = useAction();
  if (!notices.data?.length) return null;
  const fresh = notices.data.filter((notice) => !notice.readAt);
  const shown = showsAll ? notices.data : fresh;
  const read = (notice) => run(async () => { await api.markRead(notice); await notices.reload(); });
  return html`<section class="box owner-notices"><div class="section-head"><h2>Avisos de Servicios Generales</h2>
      ${notices.data.length > fresh.length && html`<button type="button" class="link" onClick=${() => setShowsAll(!showsAll)}>${showsAll ? "Ver solo los nuevos" : `Ver leídos (${notices.data.length - fresh.length})`}</button>`}</div>
    ${!shown.length && html`<p class="hint">No tienes avisos nuevos.</p>`}
    ${shown.map((notice) => html`<article key=${notice.id} class="post"><h3 class="text">${notice.title}</h3><p class="text">${notice.text}</p><${Translate} text=${notice.text} />
      <p class="hint">${momentTitle(notice.createdAt, today)}${notice.readAt ? `. Leído ${momentTitle(notice.readAt, today).toLowerCase()}` : ""}</p>
      ${!notice.readAt && !isOwner && html`<div class="buttons"><button type="button" class="button outline small" disabled=${busy} onClick=${() => read(notice)}>Marcar como leído</button></div>`}</article>`)}
  </section>`;
}

// ---------------------------------------------------------------- Resumen
export function PeriodBar({ period, onChange, kinds = Object.keys(PERIODS), children }) {
  const today = dayOf(api.serverNow());
  return html`<div class="period-bar">
    <${Segments} label="Periodo" options=${kinds.map((kind) => [kind, PERIODS[kind]])} value=${period.kind} onChange=${(kind) => onChange(periodOf(kind, today))} />
    <div class="period-nav"><button type="button" class="icon-button" onClick=${() => onChange(movePeriod(period, -1))}><${Icon} name="previous" label="Periodo anterior" /></button><strong>${periodTitle(period)}</strong>
      <button type="button" class="icon-button" disabled=${isCurrentPeriod(period, today)} onClick=${() => onChange(movePeriod(period, 1))}><${Icon} name="next" label="Periodo siguiente" /></button></div>${children}</div>`;
}
/** Un renglón de cinco cuentas (1 a 5 estrellas) por cada etiqueta. */
export async function countStars(areaId, tags) {
  const counts = await api.countTags(areaId, tags.flatMap((tag) => STARS.map((star) => `${tag}|${star}`)));
  return tags.map((_, i) => counts.slice(i * 5, i * 5 + 5));
}

async function loadDashboard(area, period) {
  const today = dayOf(api.serverNow());
  const buckets = bucketsOf(period);
  const reached = buckets.filter(({ tag }) => !isFutureTag(tag, today));
  const tag = periodTag(period);
  const [days, before, options, menus, aspects, vocs] = await Promise.all([
    countStars(area.id, reached.map((bucket) => bucket.tag)),
    tag ? countStars(area.id, [periodTag(movePeriod(period, -1))]) : null,
    tag ? countStars(area.id, area.options.map(([id]) => `${tag}|${id}`)) : [],
    tag ? countStars(area.id, area.menus.map(([id]) => `${tag}|menu-${id}`)) : [],
    tag ? api.countTags(area.id, area.aspects.flatMap(([id]) => [`${tag}|bad|${id}`, `${tag}|good|${id}`])) : [],
    tag ? api.listVoc(area.id, period.kind, period.start) : null,
  ]);
  const rows = buckets.map((bucket) => ({ ...bucket, counts: days[reached.indexOf(bucket)] ?? null }));
  return {
    rows, vocs, counts: addCounts(days), before: before && summarize(before[0]).average,
    options: area.options.map(([, label], i) => ({ label, counts: options[i] })),
    menus: area.menus.map(([, label], i) => ({ label, counts: menus[i] })),
    aspects: area.aspects.map(([, label], i) => ({ label, bad: aspects[i * 2], good: aspects[i * 2 + 1] })),
  };
}

function Dashboard({ area, pending }) {
  const [period, setPeriod] = useState(() => periodOf("week", dayOf(api.serverNow())));
  const board = useLoad(() => loadDashboard(area, period), [period.kind, period.start]);
  const exporting = useAction();
  const refresh = () => { api.forgetCounts(); board.reload(); pending.reload(); toast("Tablero actualizado"); };
  return html`<section class="dashboard"><${PeriodBar} period=${period} onChange=${setPeriod}>
      <div class="period-tools"><button type="button" class="link" onClick=${refresh}><${Icon} name="refresh" />Actualizar</button>
        ${period.kind !== "year" && html`<button type="button" class="link" disabled=${exporting.busy || !board.data} onClick=${() => exporting.run(() => exportPeriod(area, period, board.data), "No se pudo preparar el archivo.")}><${Icon} name="download" />${exporting.busy ? "Preparando" : "Descargar para Excel"}</button>`}</div><//>
    <${ProblemText}>${exporting.problem}<//>
    ${area.id === "transporte" && html`<${BusBoard} />`}
    <${Await} of=${board}>${({ rows, counts, before, options, menus, aspects, vocs }) => {
      const { total, average } = summarize(counts);
      const stats = vocs && vocStats(vocs, api.serverNow());
      const late = (pending.data ?? []).filter((voc) => isLate(voc, api.serverNow())).length;
      return html`<div class="stats">
          <${Tile} label="Promedio" value=${oneDecimal(average)} note=${period.kind === "year" ? null : Change({ now: average, before })}><${Icon} name="star" /><//>
          <${Tile} label="Calificaciones" value=${total} />
          ${stats && html`<${Tile} label="VOC recibidos" value=${stats.total} note=${stats.total ? `${stats.done} ${stats.done === 1 ? "resuelto" : "resueltos"}` : null} />
          <${Tile} label="Confirmados" value=${stats.confirmed} note=${stats.reopened ? `${stats.reopened} ${stats.reopened === 1 ? "reabierto" : "reabiertos"}` : "Resueltos según el empleado"} />
          <${Tile} label="Primera respuesta" value=${hours(stats.hours)} note="Tiempo promedio" />`}
          <${Tile} label="VOC sin resolver" value=${pending.data?.length ?? "–"} tone=${late ? "late" : ""} note=${late ? `${late} con más de 3 días` : "De cualquier fecha"} />
        </div>
        ${vocs?.length > 0 && tilesOf(area).length > 0 && html`<div class="charts"><section class="chart"><h2>${area.zones ? "Solicitudes por zona" : "Solicitudes por servicio"}</h2><${CountBars} rows=${askRows(area, vocs)} /></section></div>`}
        ${total === 0 && html`<${Empty} title="Sin calificaciones en este periodo" />`}
        ${total > 0 && html`<div class="charts"><${AverageChart} key=${period.start} title=${period.kind === "year" ? "Promedio por mes" : "Promedio por día"} rows=${rows} />
          <${Distribution} counts=${counts} />
          ${options.length > 0 && period.kind !== "year" && html`<${OptionBars} title=${area.zones ? "Por zona" : "Por servicio"} rows=${options.filter(({ counts: each }) => !area.zones || summarize(each).total > 0)} />`}
          ${menus.length > 0 && period.kind !== "year" && html`<${OptionBars} title="Por menú" rows=${menus} />`}
          ${period.kind !== "year" && html`<${Opposites} rows=${aspects} />`}</div>`}`;
    }}<//></section>`;
}

/** Una sola tabla con todo el periodo; en Excel se filtra por la columna Tipo. */
async function exportPeriod(area, period, { rows, vocs }) {
  const tag = periodTag(period);
  const [comments, cheers] = await Promise.all([api.listRatings(area.id, [`${tag}|comment|good`, `${tag}|comment|bad`], { limit: 2000 }), api.listCheers(area.id, period.kind, period.start)]);
  const table = [["Fecha", "Tipo", "Cantidad", "Estrellas", "Servicio", "Menú", "Motivo o tema", "Texto", "Lugar", "Contacto", "Estado", "Respuesta", "Horas a la primera respuesta", "Urgente", "Confirmación del empleado", "Zona"]];
  for (const row of rows.filter(({ counts }) => counts)) {
    const { total, average } = summarize(row.counts);
    table.push([row.tag.slice(1), "Resumen del día", total, average === null ? "" : average.toFixed(2)]);
  }
  for (const item of comments) table.push([item.day, "Comentario", 1, item.stars, labelOf(area.options, item.option), menuTitle(area, item.menu), labelOf(area.aspects, item.aspect), item.comment]);
  for (const voc of vocs) table.push([voc.day, "VOC", 1, "", "", "", labelOf(area.topics, voc.topic), voc.text, voc.place, voc.contact, STATUS[voc.status], voc.reply, voc.repliedAt ? ((voc.repliedAt - voc.createdAt) / 3600e3).toFixed(1) : "", voc.urgent ? "Sí" : "", { yes: "Quedó resuelto", no: "No quedó resuelto" }[voc.verdict] ?? "", labelOf(tilesOf(area), voc.zone)]);
  for (const cheer of cheers) table.push([cheer.day, "Ánimo", 1, "", "", "", "", cheer.text]);
  const written = ["Texto", "Lugar", "Contacto", "Respuesta"].map((name) => table[0].indexOf(name)); // lo que escribieron las personas no se traduce
  const cells = table.map((row, line) => row.map((cell, i) => (line && (written.includes(i) || row[1] !== "VOC" && i === 7) ? cell : translate(cell))));
  saveFile(new Blob([toCsv(cells.map((row) => [...row, ...Array(table[0].length - row.length).fill("")]))], { type: "text/csv;charset=utf-8" }), `semex-${area.id}-${period.start}.csv`);
}

// ---------------------------------------------------------------- VOC
/** "Lobby, Luz o electricidad, junto a la recepción" */
const subjectOf = (area, { zone, topic, place }) => [labelOf(tilesOf(area), zone), labelOf(area.topics, topic)].filter(Boolean).map((part) => translate(part)).concat(place || []).join(", ");
function VocInbox({ area, pending, isOwner }) {
  const [filter, setFilter] = useState("open");
  const [chosen, setChosen] = useState(null);
  const [period, setPeriod] = useState(() => periodOf("month", dayOf(api.serverNow())));
  const history = useLoad(() => (filter === "all" ? api.listVoc(area.id, period.kind, period.start) : null), [filter, period.kind, period.start]);
  const { today } = useStore();
  const source = filter === "open" ? pending : history;
  const changed = () => { pending.reload(); if (filter === "all") history.reload(); };
  return html`<section class="box"><${Segments} label="Qué VOC mostrar" options=${[["open", "Sin resolver"], ["all", "Todos por periodo"]]} value=${filter} onChange=${setFilter} />
    ${filter === "all" && html`<${PeriodBar} period=${period} kinds=${["week", "month"]} onChange=${setPeriod} />`}
    <${Await} of=${source}>${(vocs) => {
      const sorted = [...(vocs ?? [])].sort((a, b) => (filter === "open" ? (Boolean(b.urgent) || isReopened(b)) - (Boolean(a.urgent) || isReopened(a)) || a.createdAt - b.createdAt : b.createdAt - a.createdAt)); // primero lo urgente, lo reabierto y lo que lleva más tiempo esperando
      return sorted.length ? html`<ul class="rows inbox">${sorted.map((voc) => html`<li key=${voc.id}><button type="button" class="inbox-item" onClick=${() => setChosen(voc)}>
          <span class="meta"><${StatusBadge} status=${voc.status} />${voc.urgent && html`<span class="badge bad">Urgente</span>`}${isReopened(voc) && html`<span class="badge bad">Reabierto</span>`}${isLate(voc, api.serverNow()) && html`<span class="badge late">Más de 3 días</span>`}<span>${momentTitle(voc.createdAt, today)}</span></span>
          <strong>${subjectOf(area, voc)}</strong><span class="excerpt">${voc.text}</span>${voc.photo && html`<span class="hint"><${Icon} name="camera" />Con foto</span>`}</button></li>`)}</ul>`
        : html`<${Empty} title=${filter === "open" ? "No hay VOC pendientes" : "Sin VOC en este periodo"} />`;
    }}<//>
    ${chosen && html`<${VocDialog} key=${chosen.id} area=${area} voc=${chosen} isOwner=${isOwner} onChanged=${changed} onClose=${() => setChosen(null)} />`}
  </section>`;
}

const SOON = [[1, "Mañana"], [3, "En 3 días"], [7, "En una semana"]];
function VocDialog({ area, voc, isOwner, onChanged, onClose }) {
  const [reply, setReply] = useState(voc.reply);
  const [status, setStatus] = useState(voc.status === "new" ? "progress" : voc.status);
  const [due, setDue] = useState(voc.due ?? "");
  const [shown, setShown] = useState(0); // foto a la vista: 1, la del empleado; 2, la del trabajo terminado
  const [proof, setProof] = useState(null); // foto nueva del trabajo terminado: { bytes, url }
  const reading = useAction();
  useEffect(() => () => { if (proof) URL.revokeObjectURL(proof.url); }, [proof]);
  const chooseProof = (event) => {
    const [file] = event.target.files;
    event.target.value = "";
    if (file) reading.run(async () => { const { bytes } = await compressImage(file, { side: 1280, limit: 600_000 }); setProof({ bytes, url: URL.createObjectURL(new Blob([bytes], { type: "image/jpeg" })) }); });
  };
  useEffect(() => { if (!voc.seenAt && voc.status === "new") api.markSeen(voc).then(onChanged, () => {}); }, []); // quien lo mandó ve que ya lo leyeron
  const author = useLoad(() => (isOwner ? api.readVocAuthor(voc) : null), []);
  const { today } = useStore();
  const { busy, problem, run, setProblem } = useAction();
  const save = async (event) => {
    event.preventDefault();
    if (status === "progress" && !due) return setProblem("Elige para cuándo quedará. Esa fecha le aparece al empleado.");
    if (status === "done" && reply.trim().length < 2) return setProblem("Escribe una respuesta antes de marcarlo como resuelto.");
    if (!(await run(() => api.replyVoc(voc, { status, reply, due: status === "progress" ? due : "", photo: proof?.bytes ?? null })))) { toast("Respuesta guardada. Al empleado le aparece un aviso."); onChanged(); onClose(); }
    return undefined;
  };
  return html`<${Dialog} title=${`VOC ${folio(voc.id)}`} onClose=${onClose}><form class="stack" onSubmit=${save} novalidate>
    <p class="meta"><${StatusBadge} status=${voc.status} />${voc.urgent && html`<span class="badge bad">Urgente</span>`}${isReopened(voc) && html`<span class="badge bad">Reabierto</span>`}${voc.status === "done" && voc.verdict === "yes" && html`<span class="badge good">Confirmado por el empleado</span>`}<span>${momentTitle(voc.createdAt, today)}</span></p>
    <p><strong>${subjectOf(area, voc)}</strong></p><p class="text quoted">${voc.text}</p><${Translate} text=${voc.text} />
    ${isReopened(voc) && html`<div class="quoted again"><p><strong>El empleado dice que no quedó resuelto</strong></p>${voc.again && html`<p class="text">${voc.again}</p><${Translate} text=${voc.again} />`}</div>`}
    ${isOwner ? html`<p>Número de empleado: <strong>${author.loading ? "buscando" : author.data ?? "no disponible"}</strong></p>${voc.contact && html`<p class="hint">Contacto: ${voc.contact}</p>`}`
      : html`<p class="hint">${voc.contact ? `Contacto: ${voc.contact}` : "La persona no dejó sus datos de contacto."}</p>`}
    ${voc.photo && html`<button type="button" class="button outline" onClick=${() => setShown(1)}><${Icon} name="camera" />Ver foto</button>`}
    <${Choices} label="Respuestas rápidas" options=${REPLIES.map(([name]) => [name, name])} value="" onChange=${(name) => { const [, text, next] = REPLIES.find(([id]) => id === name); setReply(text); setStatus(next); }} />
    <${Field} label="Respuesta" multiline value=${reply} max=${LIMITS.reply} onInput=${setReply} /><${TranslateDraft} text=${reply} onChange=${setReply} />
    <${Choices} label="Estado" options=${[["progress", STATUS.progress], ["done", STATUS.done]]} value=${status} onChange=${setStatus} />
    ${status === "progress" && html`<div><${Field} label="¿Para cuándo quedará?" type="date" min=${today} value=${due} onInput=${(day) => { setDue(day); setProblem(null); }} />
      <div class="chips">${SOON.map(([days, name]) => html`<button type="button" key=${days} class="chip" aria-pressed=${due === addDays(today, days) ? "true" : "false"} onClick=${() => { setDue(addDays(today, days)); setProblem(null); }}>${name}</button>`)}</div></div>`}
    <div class="field"><span class="label">Foto del trabajo terminado (opcional)</span>
      ${proof ? html`<div class="photo-preview"><img src=${proof.url} alt="Foto del trabajo que vas a guardar" /><button type="button" class="link" onClick=${() => setProof(null)}>Quitar foto</button></div>`
        : html`<div class="buttons"><label class="button outline file-button"><${Icon} name="camera" />${reading.busy ? "Preparando la foto" : voc.fixed ? "Cambiar foto" : "Agregar foto"}<input type="file" accept="image/*" onChange=${chooseProof} /></label>${voc.fixed && html`<button type="button" class="link" onClick=${() => setShown(2)}>Ver la actual</button>`}</div>`}
      <${ProblemText}>${reading.problem}<//></div>
    <${ProblemText}>${problem}<//>
    <button class="button" disabled=${busy || reading.busy}>${busy ? "Guardando" : "Guardar respuesta"}</button>
    ${isOwner && html`<${RemoveButton} area=${area.id} collection="voc" item=${voc} onRemoved=${() => { onChanged(); onClose(); }} />`}
  </form>${shown > 0 && html`<${PhotoDialog} area=${area.id} id=${voc.id} n=${shown} onClose=${() => setShown(0)} />`}<//>`;
}

/** Solo el propietario: retira un envío de prueba u ofensivo. */
function RemoveButton({ area, collection, item, onRemoved }) {
  const [asks, setAsks] = useState(false);
  const { busy, problem, run } = useAction();
  const remove = async () => { if (!(await run(() => api.removeSent(area, collection, item)))) { setAsks(false); toast("Envío eliminado"); onRemoved(); } };
  return html`<button type="button" class="link danger" onClick=${() => setAsks(true)}><${Icon} name="remove" />Eliminar</button>
    ${asks && html`<${Confirm} title="Eliminar este envío" action="Eliminar" busy=${busy} problem=${problem} onConfirm=${remove} onClose=${() => setAsks(false)}>Se borrará del tablero y del historial del empleado. No se puede deshacer.<//>`}`;
}

// ---------------------------------------------------------------- Opiniones y ánimos
const FILTERS = [["any", "Todas"], ["bad", "1 a 3 estrellas"], ["good", "4 y 5 estrellas"]];
const PAGE = 30;
function Opinions({ area, isOwner }) {
  const [kind, setKind] = useState("comments");
  const [filter, setFilter] = useState("any");
  const [period, setPeriod] = useState(() => periodOf("month", dayOf(api.serverNow())));
  return html`<section class="box"><${Segments} label="Tipo de opinión" options=${[["comments", "Comentarios"], ["cheers", "Ánimos"]]} value=${kind} onChange=${setKind} />
    <${PeriodBar} period=${period} kinds=${["week", "month"]} onChange=${setPeriod} />
    ${kind === "comments" ? html`<${Segments} label="Estrellas" options=${FILTERS} value=${filter} onChange=${setFilter} /><${Comments} key=${`${period.start}${filter}`} area=${area} period=${period} filter=${filter} isOwner=${isOwner} />`
      : html`<${Cheers} key=${period.start} area=${area} period=${period} isOwner=${isOwner} />`}
  </section>`;
}
function Comments({ area, period, filter, isOwner }) {
  const tags = (filter === "any" ? ["good", "bad"] : [filter]).map((sign) => `${periodTag(period)}|comment|${sign}`);
  const first = useLoad(() => api.listRatings(area.id, tags, { limit: PAGE }), []);
  const { busy, problem, run } = useAction();
  const { today } = useStore();
  const more = (items) => run(async () => first.setData([...items, ...await api.listRatings(area.id, tags, { limit: PAGE, after: items.at(-1).name })]));
  return html`<${Await} of=${first}>${(items) => (items.length ? html`<ul class="rows opinions">${items.map((item) => html`<li key=${item.id} class="post">
      <p class="meta"><${StarRow} value=${item.stars} /><span>${[labelOf(area.options, item.option), menuTitle(area, item.menu), labelOf(area.aspects, item.aspect)].filter(Boolean).join(", ")}</span><span>${momentTitle(item.createdAt, today)}</span></p><p class="text">${item.comment}</p><${Translate} text=${item.comment} />
      ${isOwner && html`<${RemoveButton} area=${area.id} collection="ratings" item=${item} onRemoved=${first.reload} />`}</li>`)}</ul>
      <${ProblemText}>${problem}<//>${items.length % PAGE === 0 && html`<button type="button" class="button outline" disabled=${busy} onClick=${() => more(items)}>${busy ? "Cargando" : "Ver más"}</button>`}`
    : html`<${Empty} title="Sin comentarios en este periodo" />`)}<//>`;
}
function Cheers({ area, period, isOwner }) {
  const cheers = useLoad(() => api.listCheers(area.id, period.kind, period.start), []);
  const { busy, problem, run } = useAction();
  const { today } = useStore();
  const shown = new Set(area.wall.map(({ id }) => id));
  const toggle = (cheer) => run(async () => { await api.showCheer(area.id, cheer, !shown.has(cheer.id)); await loadPortal(); });
  return html`<p class="hint">Los mensajes que elijas aparecen en la página de tu área para todos los empleados. Máximo ${LIMITS.wall}.</p><${ProblemText}>${problem}<//>
    <${Await} of=${cheers}>${(items) => (items.length ? html`<ul class="rows opinions">${items.map((cheer) => html`<li key=${cheer.id} class="post"><p class="text">${cheer.text}</p><${Translate} text=${cheer.text} /><p class="hint">${momentTitle(cheer.createdAt, today)}</p>
      <div class="buttons"><button type="button" class="button outline small" aria-pressed=${shown.has(cheer.id) ? "true" : "false"} disabled=${busy} onClick=${() => toggle(cheer)}>${shown.has(cheer.id) ? "Dejar de mostrar" : "Mostrar a los empleados"}</button>
      ${isOwner && html`<${RemoveButton} area=${area.id} collection="cheers" item=${cheer} onRemoved=${cheers.reload} />`}</div></li>`)}</ul>` : html`<${Empty} title="Sin mensajes en este periodo" />`)}<//>`;
}
