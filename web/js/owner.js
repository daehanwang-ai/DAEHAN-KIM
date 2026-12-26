// Propietario (1차 관리자): comparativo, contraseñas de cada área, avisos a proveedores, códigos QR, empleados y áreas.
import { html, useEffect, useState } from "./html.js";
import { countStars, PeriodBar, Shell } from "./admin.js";
import { api } from "./api.js";
import { hours } from "./charts.js";
import { readTextFile } from "./files.js";
import {
  accountsCsv,
  addCounts, AREA_IDS, AREAS, bucketsOf, cleanNumber, dayOf, DESIGNS, employeePasswordProblem, isFutureTag, isLate, isNumber, LIMITS, momentTitle, movePeriod, oneDecimal, passwordProblem,
  periodOf, periodTag, randomDigits, randomText, readAccounts, summarize, vocStats,
} from "./logic.js";
import { Poster, qrPng, QrPicture } from "./qr.js";
import { reportText } from "./reporte.js";
import { activeAreas, areaOf, loadPortal, useStore } from "./store.js";
import { Await, Confirm, Dialog, Empty, Field, Icon, ProblemText, saveFile, Sign, toast, useAction, useLoad } from "./ui.js";

const TABS = [["resumen", "Comparativo"], ["accesos", "Accesos"], ["empleados", "Empleados"], ["avisos", "Avisos"], ["qr", "Códigos QR"], ["areas", "Áreas"], ["diseno", "Diseño"]];
const random = (size) => crypto.getRandomValues(new Uint8Array(size));
const newPassword = () => randomText(random(8)).replace(/(.{4})/, "$1-");
const siteUrl = () => `${location.origin}${location.pathname}`;

export function Owner({ tab = "resumen", onLeave, onDenied }) {
  const [poster, setPoster] = useState(null);
  if (poster) return html`<${Poster} ...${poster} onClose=${() => setPoster(null)} />`;
  return html`<${Shell} title="Propietario" icon="key" color="#1428A0" tabs=${TABS} tab=${tab} base="#/admin/owner" onLeave=${onLeave}>
    ${tab === "accesos" ? html`<${Passwords} />` : tab === "avisos" ? html`<${NoticesToAreas} />` : tab === "qr" ? html`<${QrCodes} onPrint=${setPoster} />`
      : tab === "empleados" ? html`<${Employees} />` : tab === "areas" ? html`<${AreaSettings} />` : tab === "diseno" ? html`<${DesignSettings} />` : html`<${Comparison} onDenied=${onDenied} />`}
  <//>`;
}

// ---------------------------------------------------------------- Comparativo
async function loadComparison(period) {
  const areas = activeAreas();
  const now = api.serverNow();
  return Promise.all(areas.map(async (area) => {
    const tags = period.kind === "year" ? bucketsOf(period).map(({ tag }) => tag) : [periodTag(period)];
    const [counts, before, vocs, open] = await Promise.all([
      countStars(area.id, tags.filter((tag) => tag.slice(1) <= dayOf(now))),
      period.kind === "year" ? null : countStars(area.id, [periodTag(movePeriod(period, -1))]),
      period.kind === "year" ? null : api.listVoc(area.id, period.kind, period.start),
      Promise.all(["new", "progress"].map((status) => api.listVoc(area.id, "status", status))),
    ]);
    const { total, average } = summarize(addCounts(counts));
    return { area, total, average, before: before && summarize(before[0]).average, stats: vocs && vocStats(vocs, now), vocs: open.flat(), open: open.flat().length, late: open.flat().filter((voc) => isLate(voc, now)).length };
  }));
}
function Comparison({ onDenied }) {
  const [period, setPeriod] = useState(() => periodOf("month", dayOf(api.serverNow())));
  const [isReporting, setReporting] = useState(false);
  const board = useLoad(() => loadComparison(period), [period.kind, period.start]);
  const access = useLoad(() => api.listAccess(), []);
  useEffect(() => { if (["denied", "expired"].includes((board.error ?? access.error)?.code)) onDenied(); }, [board.error, access.error]);
  const change = ({ average, before }) => {
    if (average === null || before === null || before === undefined) return "–";
    const gap = Number((average - before).toFixed(1));
    return gap === 0 ? "=" : `${gap > 0 ? "▲" : "▼"} ${Math.abs(gap).toFixed(1)}`;
  };
  return html`${access.data && !Object.keys(access.data).length && html`<section class="card first-steps"><h2>Primeros pasos</h2><ol>
      <li><a href="#/admin/owner/accesos">Crea la contraseña de cada área</a> y mándala a su proveedor.</li><li><a href="#/admin/owner/empleados">Carga las cuentas de los empleados</a> y entrega a cada quien su contraseña.</li><li>Entra a cada área y publica el menú y las rutas, o pide al proveedor que lo haga.</li><li><a href="#/admin/owner/qr">Imprime los códigos QR</a> y colócalos en la planta.</li></ol></section>`}
    <div class="shortcuts"><a class="action" href="#/admin/owner/accesos"><${Icon} name="key" /><span><strong>Dar acceso a proveedores</strong><small>Contraseña de administrador para cada área</small></span><${Icon} name="next" /></a>
      <a class="action" href="#/admin/owner/empleados"><${Icon} name="add" /><span><strong>Cuentas de empleados</strong><small>Alta, baja y contraseñas</small></span><${Icon} name="next" /></a></div>
    <${PeriodBar} period=${period} onChange=${setPeriod}><div class="period-tools"><button type="button" class="link" disabled=${!board.data} onClick=${() => setReporting(true)}><${Icon} name="summary" />Crear reporte</button></div><//>
    ${isReporting && board.data && html`<${ReportDialog} period=${period} rows=${board.data} onClose=${() => setReporting(false)} />`}
    <${Await} of=${board}>${(rows) => html`<div class="table-scroll"><table class="comparison"><thead><tr><th>Área</th><th>Promedio</th><th>Cambio</th><th>Calificaciones</th><th>VOC</th><th>Sin resolver</th><th>1ª respuesta</th></tr></thead>
      <tbody>${rows.map((row) => html`<tr key=${row.area.id}><th scope="row"><a href=${`#/admin/${row.area.id}`}><${Sign} area=${row.area} size="tiny" />${row.area.name}</a></th>
        <td data-label="Promedio"><strong>${oneDecimal(row.average)}</strong></td><td data-label="Cambio">${change(row)}</td><td data-label="Calificaciones">${row.total}</td><td data-label="VOC">${row.stats ? row.stats.total : "–"}</td>
        <td data-label="Sin resolver">${row.open}${row.late > 0 && html` <span class="badge late">${row.late} con retraso</span>`}</td><td data-label="1ª respuesta">${hours(row.stats?.hours ?? null)}</td></tr>`)}</tbody></table></div>
      <p class="hint">Toca un área para abrir su panel. El cambio compara el promedio con el periodo anterior.</p>`}<//>`;
}

/** Texto listo para pegar en un correo o una presentación. Se puede corregir antes de copiarlo. */
function ReportDialog({ period, rows, onClose }) {
  const [text, setText] = useState("");
  const tags = period.kind === "year" ? bucketsOf(period).map(({ tag }) => tag) : [periodTag(period)];
  const report = useLoad(async () => {
    const today = dayOf(api.serverNow());
    const reached = tags.filter((tag) => !isFutureTag(tag, today));
    const causes = await Promise.all(rows.map(async ({ area }) => {
      const counts = await api.countTags(area.id, area.aspects.flatMap(([id]) => reached.map((tag) => `${tag}|bad|${id}`)));
      return area.aspects.map(([, label], i) => [label, counts.slice(i * reached.length, (i + 1) * reached.length).reduce((sum, count) => sum + count, 0)]);
    }));
    setText(reportText({ period, rows: rows.map((row, i) => ({ ...row, causes: causes[i] })), now: api.serverNow() }));
    return true;
  }, [period.start]);
  return html`<${Dialog} title="Reporte del periodo" wide onClose=${onClose}><${Await} of=${report}>${() => html`<div class="stack"><${Field} label="Puedes corregirlo antes de copiarlo" multiline rows="18" value=${text} spellcheck=${false} onInput=${setText} /><${ShareButtons} text=${text} label="Copiar reporte" /></div>`}<//><//>`;
}

// ---------------------------------------------------------------- Contraseñas
function Passwords() {
  const access = useLoad(async () => { const [list, secrets] = await Promise.all([api.listAccess(), api.listPasswords()]); return { list, secrets }; }, []);
  const [isVisible, setVisible] = useState(false);
  const [sending, setSending] = useState(null); // área cuyo mensaje de acceso se vuelve a mostrar
  const [chosen, setChosen] = useState(null); // área a la que se le cambia la contraseña
  const [removing, setRemoving] = useState(null);
  const [isMine, setMine] = useState(false);
  const { busy, problem, run } = useAction();
  const { today } = useStore();
  const remove = async () => { if (!(await run(() => api.removePassword(removing.id)))) { setRemoving(null); toast("Acceso cerrado"); access.reload(); } };
  return html`<section class="stack"><h2>Una contraseña por área</h2><p>Dale a cada proveedor su contraseña: con ella solo entra a su área. Tú entras a todas sin usarlas. Al cambiar una, quien usaba la anterior queda fuera de inmediato.</p>
    <label class="check"><input type="checkbox" checked=${isVisible} onChange=${() => setVisible(!isVisible)} />Mostrar contraseñas</label>
    <${Await} of=${access}>${({ list, secrets }) => html`<ul class="settings-list">${AREA_IDS.map(areaOf).filter((area) => area.on || list[area.id]).map((area) => html`<li key=${area.id} class="card"><${Sign} area=${area} size="small" />
      <div><strong>${area.name}</strong><p class="hint">${list[area.id] ? `Activa. Cambió: ${momentTitle(list[area.id].changedAt, today).toLowerCase()}` : "Sin contraseña: nadie puede entrar"}</p>${isVisible && list[area.id] && html`<p class="secret">${secrets[area.id] ?? "No disponible: cámbiala para poder verla"}</p>`}</div>
      <div class="buttons">${list[area.id] && html`<a class="button" href=${`#/admin/${area.id}`} aria-label=${`Abrir panel de ${area.name}`}>Abrir panel</a>`}<button type="button" class="button outline" onClick=${() => setChosen(area)}>${list[area.id] ? "Cambiar" : "Dar acceso"}</button>${secrets[area.id] && html`<button type="button" class="link" aria-label=${`Mensaje para ${area.name}`} onClick=${() => setSending({ area, password: secrets[area.id] })}><${Icon} name="copy" />Mensaje</button>`}${list[area.id] && html`<button type="button" class="link danger" onClick=${() => setRemoving(area)}>Cerrar acceso</button>`}</div></li>`)}</ul>`}<//>
    <div class="card row-card"><div><strong>Tu contraseña de propietario</strong><p class="hint">Si la olvidas, se repone con el instalador en Cloud Shell.</p></div><button type="button" class="button outline" onClick=${() => setMine(true)}>Cambiar</button></div>
    ${chosen && html`<${PasswordForArea} key=${chosen.id} area=${chosen} onSaved=${access.reload} onClose=${() => setChosen(null)} />`}
    ${sending && html`<${Dialog} title=${`Acceso de ${sending.area.name}`} onClose=${() => setSending(null)}><div class="stack"><p class="text quoted message">${accessMessage(sending.area, sending.password)}</p><${ShareButtons} text=${accessMessage(sending.area, sending.password)} /></div><//>`}
    ${removing && html`<${Confirm} title=${`Cerrar el acceso de ${removing.name}`} action="Cerrar acceso" busy=${busy} problem=${problem} onConfirm=${remove} onClose=${() => setRemoving(null)}>El proveedor saldrá del panel y no podrá volver a entrar hasta que crees otra contraseña. No se borra ningún dato.<//>`}
    ${isMine && html`<${MyPassword} onClose=${() => setMine(false)} />`}
  </section>`;
}
const accessMessage = (area, password) => `Acceso al panel SEMEX, ${area.name}\n${siteUrl()}#/admin/${area.id}\nContraseña: ${password}\n\nAhí puedes ver las calificaciones, responder los VOC y publicar para los empleados. No compartas la contraseña fuera de tu equipo.`;
function PasswordForArea({ area, onSaved, onClose }) {
  const [password, setPassword] = useState(newPassword);
  const [message, setMessage] = useState(null);
  const { busy, problem, run, setProblem } = useAction();
  const save = async (event) => {
    event.preventDefault();
    const bad = passwordProblem(password);
    if (bad) return setProblem(bad);
    if (await run(() => api.setPassword(area.id, password), "No se pudo guardar la contraseña. Inténtalo de nuevo.")) return undefined;
    setMessage(accessMessage(area, password));
    onSaved();
    return undefined;
  };
  if (message) return html`<${Dialog} title="Contraseña guardada" onClose=${onClose}><div class="stack"><p>Manda este mensaje al proveedor. Lo puedes volver a ver aquí, en Accesos.</p><p class="text quoted message">${message}</p>
    <${ShareButtons} text=${message} /><button type="button" class="button quiet" onClick=${onClose}>Listo</button></div><//>`;
  return html`<${Dialog} title=${`Contraseña de ${area.name}`} onClose=${onClose}><form class="stack" onSubmit=${save} novalidate>
    <${Field} label="Contraseña nueva" hint="Puedes usar la sugerida o escribir otra de al menos 8 caracteres." value=${password} autocomplete="off" autocapitalize="none" spellcheck=${false} onInput=${setPassword} />
    <button type="button" class="link" onClick=${() => setPassword(newPassword())}><${Icon} name="refresh" />Sugerir otra</button><${ProblemText}>${problem}<//>
    <button class="button" disabled=${busy}>${busy ? "Guardando" : "Guardar contraseña"}</button></form><//>`;
}
export function ShareButtons({ text, label = "Copiar mensaje" }) {
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast("Texto copiado"); } catch { toast("No se pudo copiar. Mantén presionado el texto para copiarlo."); }
  };
  return html`<div class="buttons"><button type="button" class="button" onClick=${copy}><${Icon} name="copy" />${label}</button>
    ${navigator.share && html`<button type="button" class="button outline" onClick=${() => navigator.share({ text }).catch(() => {})}>Compartir</button>`}</div>`;
}
function MyPassword({ onClose }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const { busy, problem, run, setProblem } = useAction();
  const save = async (event) => {
    event.preventDefault();
    const bad = !current ? "Escribe tu contraseña actual." : passwordProblem(next);
    if (bad) return setProblem(bad);
    if (!(await run(() => api.changeOwnerPassword(current, next)))) { toast("Contraseña de propietario cambiada"); onClose(); }
    return undefined;
  };
  return html`<${Dialog} title="Cambiar mi contraseña" onClose=${onClose}><form class="stack" onSubmit=${save} novalidate>
    <${Field} label="Contraseña actual" type="password" value=${current} autocomplete="current-password" onInput=${setCurrent} /><${Field} label="Contraseña nueva" type="password" hint="Al menos 8 caracteres." value=${next} autocomplete="new-password" onInput=${setNext} />
    <${ProblemText}>${problem}<//><button class="button" disabled=${busy}>${busy ? "Guardando" : "Guardar"}</button></form><//>`;
}

// ---------------------------------------------------------------- Avisos a proveedores
function NoticesToAreas() {
  const { today } = useStore();
  const [isNew, setNew] = useState(false);
  const [removing, setRemoving] = useState(null);
  const { busy, problem, run } = useAction();
  const sent = useLoad(async () => {
    const groups = new Map(); // un aviso enviado a varias áreas se guarda una vez por área, con la misma hora
    for (const notice of (await Promise.all(activeAreas().map((area) => api.listNotices(area.id)))).flat()) {
      const key = `${notice.createdAt}${notice.title}`;
      groups.set(key, [...(groups.get(key) ?? []), notice]);
    }
    return [...groups.values()].sort((a, b) => b[0].createdAt - a[0].createdAt);
  }, []);
  const remove = async () => { if (!(await run(() => Promise.all(removing.map(api.removeNotice))))) { setRemoving(null); toast("Aviso retirado"); sent.reload(); } };
  return html`<section class="stack"><div class="section-head"><h2>Avisos a proveedores</h2><button type="button" class="button" onClick=${() => setNew(true)}><${Icon} name="add" />Nuevo aviso</button></div>
    <p class="hint">Solo los ve el proveedor en su panel. Para avisar a los empleados, publica desde el área correspondiente.</p>
    <${Await} of=${sent}>${(groups) => (groups.length ? html`<ul class="publications">${groups.map((group) => html`<li key=${group[0].id} class="card"><div><h3>${group[0].title}</h3><p class="text">${group[0].text}</p><p class="hint">${momentTitle(group[0].createdAt, today)}</p>
      <p class="meta">${group.map((notice) => html`<span key=${notice.area} class=${`badge ${notice.readAt ? "done" : ""}`}>${areaOf(notice.area).name}: ${notice.readAt ? "leído" : "sin leer"}</span>`)}</p></div>
      <button type="button" class="link danger" onClick=${() => setRemoving(group)}><${Icon} name="remove" />Retirar</button></li>`)}</ul>` : html`<${Empty} title="Todavía no envías avisos" />`)}<//>
    ${isNew && html`<${NoticeDialog} onSent=${sent.reload} onClose=${() => setNew(false)} />`}
    ${removing && html`<${Confirm} title="Retirar este aviso" action="Retirar" busy=${busy} problem=${problem} onConfirm=${remove} onClose=${() => setRemoving(null)}>Dejará de verse en los paneles.<//>`}</section>`;
}
function NoticeDialog({ onSent, onClose }) {
  const areas = activeAreas();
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

// ---------------------------------------------------------------- Códigos QR
function QrCodes({ onPrint }) {
  const [chosen, setChosen] = useState("");
  const [place, setPlace] = useState("");
  const area = chosen ? areaOf(chosen) : null;
  const url = `${siteUrl()}#/${chosen ? `a/${chosen}` : ""}${place.trim() && chosen ? `?l=${encodeURIComponent(place.trim())}` : ""}`;
  const card = { url, area, place: chosen ? place.trim() : "" };
  return html`<section class="stack"><h2>Códigos QR para la planta</h2><p>Al escanearlo se abre la página sin instalar nada. Un QR por área lleva directo a esa área; si escribes el lugar, el VOC ya lo trae puesto.</p>
      <div class="qr-layout"><div class="stack"><div class="field"><label for="qr-area">¿A dónde lleva?</label><select id="qr-area" value=${chosen} onChange=${(event) => setChosen(event.target.value)}><option value="">Página de inicio</option>${activeAreas().map(({ id, name }) => html`<option key=${id} value=${id}>${name}</option>`)}</select></div>
          ${chosen && html`<${Field} label="Lugar (opcional)" hint="Por ejemplo: Baño planta 1, Ruta 3, Barra 2." value=${place} max=${LIMITS.place} onInput=${setPlace} />`}
          <div class="buttons"><button type="button" class="button" onClick=${() => onPrint(card)}><${Icon} name="print" />Imprimir cartel</button><button type="button" class="button outline" onClick=${async () => saveFile(await qrPng(url), `qr-semex-${chosen || "inicio"}.png`)}><${Icon} name="download" />Descargar imagen</button></div>
          <p class="hint link-text">${url}</p></div>
        <${QrPicture} text=${url} /></div></section>`;
}

// ---------------------------------------------------------------- Empleados
const ACCOUNTS = 50;
const EXPORT = 1000; // cuentas por petición al descargar la lista completa
function Employees() {
  const count = useLoad(() => api.countAccounts(), []);
  const list = useLoad(() => api.listAccounts(ACCOUNTS), []);
  const [search, setSearch] = useState("");
  const [found, setFound] = useState(null); // cuenta buscada
  const [isVisible, setVisible] = useState(false);
  const [editing, setEditing] = useState(null); // { number } para cambiar, {} para dar de alta
  const [isPasting, setPasting] = useState(false);
  const [removing, setRemoving] = useState(null);
  const { today } = useStore();
  const finding = useAction();
  const more = useAction();
  const removal = useAction();
  const exporting = useAction();
  const download = () => exporting.run(async () => {
    const accounts = [];
    for (let page = null; !page || page.length === EXPORT; ) { page = await api.listAccounts(EXPORT, accounts.at(-1)?.name); accounts.push(...page); }
    saveFile(new Blob([accountsCsv(accounts)], { type: "text/csv;charset=utf-8" }), `semex-empleados-${today}.csv`);
    toast(accounts.length ? `Lista descargada: ${accounts.length} cuentas` : "Formato vacío descargado");
  }, "No se pudo preparar el archivo.");
  const find = async (number) => finding.run(async () => {
    const account = await api.readAccount(number);
    setFound(account && { number, ...account });
    if (!account) throw Object.assign(new Error(`El número ${number} no tiene cuenta.`), { friendly: true });
  });
  const submit = (event) => {
    event.preventDefault();
    const number = cleanNumber(search);
    return isNumber(number) ? find(number) : finding.setProblem("Escribe el número de empleado.");
  };
  const showAll = () => { setFound(null); setSearch(""); finding.setProblem(null); };
  const changed = () => { count.reload(); list.reload(); if (found) find(found.number); };
  const remove = async () => {
    if (await removal.run(() => api.removeAccount(removing))) return;
    toast(`Cuenta ${removing} eliminada`);
    setRemoving(null); showAll(); count.reload(); list.reload();
  };
  const row = (account) => html`<li key=${account.number} class="card account"><div><strong>${account.number}</strong>
      <p>Contraseña: <span class="secret">${isVisible ? account.password : "••••••••"}</span></p><p class="hint">Asignada: ${momentTitle(account.changedAt, today).toLowerCase()}</p></div>
    <div class="buttons"><button type="button" class="button outline" aria-label=${`Cambiar contraseña de ${account.number}`} onClick=${() => setEditing({ number: account.number })}>Cambiar</button>
      <button type="button" class="link danger" aria-label=${`Eliminar ${account.number}`} onClick=${() => setRemoving(account.number)}><${Icon} name="remove" />Eliminar</button></div></li>`;
  return html`<section class="stack"><h2>Cuentas de empleados: ${count.data ?? "–"}</h2>
    <p>Cada persona entra con su número y la contraseña que tú asignas; no puede cambiarla. Al eliminar una cuenta, deja de entrar y de enviar.</p>
    <div class="buttons"><button type="button" class="button outline" disabled=${exporting.busy} onClick=${download}><${Icon} name="download" />${exporting.busy ? "Preparando" : "Descargar lista (CSV)"}</button><button type="button" class="button" onClick=${() => setPasting(true)}><${Icon} name="document" />Subir lista (CSV)</button><button type="button" class="button outline" onClick=${() => setEditing({})}><${Icon} name="add" />Agregar empleado</button></div>
    <p class="hint">Descarga la lista, corrígela en Excel, guárdala como CSV y súbela igual. El archivo contiene las contraseñas: no lo compartas.</p><${ProblemText}>${exporting.problem}<//>
    <form class="find" onSubmit=${submit} novalidate><${Field} label="Buscar número de empleado" value=${search} max=${20} autocomplete="off" onInput=${setSearch} /><button class="button outline" disabled=${finding.busy}><${Icon} name="search" />Buscar</button></form>
    <${ProblemText}>${finding.problem}<//>
    <label class="check"><input type="checkbox" checked=${isVisible} onChange=${() => setVisible(!isVisible)} />Mostrar contraseñas</label>
    ${found ? html`<ul class="settings-list">${row(found)}</ul><button type="button" class="link" onClick=${showAll}>Ver todas las cuentas</button>`
      : html`<${Await} of=${list}>${(accounts) => (accounts.length ? html`<ul class="settings-list">${accounts.map(row)}</ul><${ProblemText}>${more.problem}<//>
        ${accounts.length % ACCOUNTS === 0 && html`<button type="button" class="button outline" disabled=${more.busy} onClick=${() => more.run(async () => list.setData([...accounts, ...await api.listAccounts(ACCOUNTS, accounts.at(-1).name)]))}>${more.busy ? "Cargando" : "Ver más"}</button>`}`
        : html`<${Empty} title="Todavía no hay cuentas">Sube la lista con el número y la contraseña de cada persona.<//>`)}<//>`}
    ${editing && html`<${AccountDialog} number=${editing.number} onSaved=${changed} onClose=${() => setEditing(null)} />`}
    ${isPasting && html`<${PasteAccounts} onSaved=${changed} onClose=${() => setPasting(false)} />`}
    ${removing && html`<${Confirm} title=${`Eliminar la cuenta ${removing}`} action="Eliminar cuenta" busy=${removal.busy} problem=${removal.problem} onConfirm=${remove} onClose=${() => setRemoving(null)}>La persona ya no podrá entrar ni enviar desde ningún teléfono. Sus calificaciones y VOC anteriores se conservan en los paneles.<//>`}
  </section>`;
}
/** Con [number] cambia la contraseña de esa cuenta; sin él, da de alta a una persona. */
function AccountDialog({ number, onSaved, onClose }) {
  const [text, setText] = useState(number ?? "");
  const [password, setPassword] = useState(() => randomDigits(random(8)));
  const [message, setMessage] = useState(null);
  const { busy, problem, run, setProblem } = useAction();
  const save = async (event) => {
    event.preventDefault();
    const clean = cleanNumber(text);
    const bad = isNumber(clean) ? employeePasswordProblem(password, clean) : "Escribe el número de empleado.";
    if (bad) return setProblem(bad);
    if (await run(async () => {
      if (!number && await api.readAccount(clean)) throw Object.assign(new Error(`El número ${clean} ya tiene cuenta. Búscalo en la lista para cambiar su contraseña.`), { friendly: true });
      await api.saveAccounts([{ number: clean, password }]);
    }, "No se pudo guardar la cuenta. Inténtalo de nuevo.")) return undefined;
    setMessage(`Tu acceso a SEMEX\n${siteUrl()}\nNúmero de empleado: ${clean}\nContraseña: ${password}`);
    onSaved();
    return undefined;
  };
  if (message) return html`<${Dialog} title="Cuenta guardada" onClose=${onClose}><div class="stack"><p>Entrega estos datos a la persona.</p><p class="text quoted message">${message}</p>
    <${ShareButtons} text=${message} /><button type="button" class="button quiet" onClick=${onClose}>Listo</button></div><//>`;
  return html`<${Dialog} title=${number ? `Contraseña de ${number}` : "Agregar empleado"} onClose=${onClose}><form class="stack" onSubmit=${save} novalidate>
    ${number ? html`<p class="hint">Los teléfonos que usan la contraseña anterior dejarán de enviar. Su historial se conserva.</p>` : html`<${Field} label="Número de empleado" value=${text} max=${20} autocomplete="off" autocapitalize="characters" onInput=${setText} />`}
    <${Field} label="Contraseña" hint="Puedes usar la sugerida o escribir otra de al menos 6 caracteres." value=${password} max=${LIMITS.password} autocomplete="off" autocapitalize="none" spellcheck=${false} onInput=${setPassword} />
    <${ProblemText}>${problem}<//><button class="button" disabled=${busy}>${busy ? "Guardando" : "Guardar cuenta"}</button></form><//>`;
}
function PasteAccounts({ onSaved, onClose }) {
  const [text, setText] = useState("");
  const [done, setDone] = useState(0);
  const { busy, problem, run, setProblem } = useAction();
  const { rows, wrong, blanks, shared } = readAccounts(text);
  const choose = async (event) => {
    const [file] = event.target.files;
    event.target.value = "";
    if (file) await run(async () => { setText((await readTextFile(file)).replace(/^\ufeff/, "")); });
  };
  const save = async (event) => {
    event.preventDefault();
    if (!rows.length) return setProblem("Elige el archivo o pega al menos un renglón con número y contraseña.");
    let result;
    if (await run(async () => { result = await api.saveAccounts(rows, setDone); }, "Se interrumpió. Vuelve a guardar la misma lista: lo que ya se guardó no se repite.")) return onSaved();
    toast(`${result.created} nuevas, ${result.changed} con contraseña nueva, ${result.same} sin cambios${blanks && result.created ? ". Descarga la lista para ver las contraseñas asignadas." : ""}`);
    onSaved(); onClose();
    return undefined;
  };
  return html`<${Dialog} title="Subir lista de empleados" onClose=${onClose}><form class="stack" onSubmit=${save} novalidate>
    <p>Usa el mismo formato de la lista que se descarga: número de empleado y contraseña. A quien ya tiene cuenta se le cambia la contraseña. Quien no esté en la lista conserva su cuenta.</p>
    <p>Si dejas vacía la contraseña de una persona nueva, se le asigna una de 8 números.</p>
    <label class="button outline file-button"><${Icon} name="document" />Elegir archivo CSV<input type="file" accept=".csv,.txt,text/csv" disabled=${busy} onChange=${choose} /></label>
    <${Field} label="O pega aquí las dos columnas de Excel" multiline rows="7" autocomplete="off" autocapitalize="none" spellcheck=${false} value=${text} disabled=${busy} onInput=${setText} />
    ${wrong.length > 0 && html`<div class="problem" role="status"><${Icon} name="warning" /><div><p>${wrong.length === 1 ? "1 renglón no se guardará" : `${wrong.length} renglones no se guardarán`}:</p>
      <ul>${wrong.slice(0, 5).map((item) => html`<li key=${item.line}>Renglón ${item.line} (${item.text}): ${item.problem}</li>`)}${wrong.length > 5 && html`<li>y ${wrong.length - 5} más</li>`}</ul></div></div>`}
    ${blanks > 0 && html`<p class="note"><${Icon} name="key" /><span>${blanks} ${blanks === 1 ? "persona" : "personas"} sin contraseña en la lista: si es nueva se le asigna una; si ya tiene cuenta conserva la suya.</span></p>`}
    ${shared > 0 && html`<p class="note"><${Icon} name="warning" /><span>${shared} personas comparten contraseña con alguien más. Cualquiera de ellas podría entrar con el número de otra.</span></p>`}
    <${ProblemText}>${problem}<//>
    <button class="button" disabled=${busy}>${busy ? `Guardando ${done} de ${rows.length}` : rows.length ? `Guardar ${rows.length} ${rows.length === 1 ? "cuenta" : "cuentas"}` : "Guardar cuentas"}</button></form><//>`;
}

// ---------------------------------------------------------------- Áreas
function AreaSettings() {
  const { medical: savedMedical } = useStore();
  const [medical, setMedical] = useState(savedMedical);
  const [areas, setAreas] = useState(() => Object.fromEntries(AREA_IDS.map((id) => { const { on, name, phone } = areaOf(id); return [id, { on, name, phone }]; })));
  const { busy, problem, run, setProblem } = useAction();
  const edit = (id, part) => setAreas({ ...areas, [id]: { ...areas[id], ...part } });
  const save = async (event) => {
    event.preventDefault();
    if (!Object.values(areas).some(({ on }) => on)) return setProblem("Deja al menos un área visible.");
    if (Object.values(areas).some(({ name }) => name.trim().length < 2)) return setProblem("Cada área necesita un nombre.");
    const clean = Object.fromEntries(Object.entries(areas).map(([id, { on, name, phone }]) => [id, { on, name: name.trim(), phone: phone.trim() }]));
    if (!(await run(async () => { await api.saveAreas(clean, medical.trim()); await loadPortal(); }))) toast("Áreas guardadas");
    return undefined;
  };
  return html`<form class="stack" onSubmit=${save} novalidate><h2>Áreas que ven los empleados</h2><p>Oculta las que no uses o cambia su nombre. Si escribes un teléfono, el empleado puede llamar desde la página del área. Ocultar un área no borra sus datos.</p>
    <ul class="settings-list">${AREA_IDS.map((id) => html`<li key=${id} class="card"><${Sign} area=${AREAS[id]} size="small" /><div class="pair"><${Field} label=${`Nombre de ${AREAS[id].name}`} value=${areas[id].name} max=${40} onInput=${(name) => edit(id, { name })} /><${Field} label=${`Teléfono de ${AREAS[id].name}`} type="tel" value=${areas[id].phone} max=${LIMITS.phone} onInput=${(phone) => edit(id, { phone })} /></div>
      <label class="check"><input type="checkbox" checked=${areas[id].on} onChange=${() => edit(id, { on: !areas[id].on })} />Visible</label></li>`)}</ul>
    <h2>Emergencias</h2><p>En el inicio hay un botón de emergencia con el 911, el teléfono de Vigilancia y, si lo escribes aquí, el del servicio médico.</p>
    <${Field} label="Teléfono del servicio médico" type="tel" value=${medical} max=${LIMITS.phone} onInput=${setMedical} />
    <${ProblemText}>${problem}<//><button class="button" disabled=${busy}>${busy ? "Guardando" : "Guardar áreas"}</button></form>`;
}

// ---------------------------------------------------------------- Diseño
const DESIGN_TEXTS = {
  azulejo: ["Talavera y dancheong", "Azulejo de Puebla y papel picado con las flores de los templos coreanos"],
  clasico: ["Clásico", "Blanco y azul, sin adornos"],
};
function DesignSettings() {
  const { design } = useStore();
  const { busy, problem, run } = useAction();
  const choose = async (id) => { if (id !== design && !busy && !(await run(async () => { await api.saveDesign(id); await loadPortal(); }))) toast("Diseño guardado. Los empleados lo verán al abrir la página."); };
  return html`<section class="stack"><h2>Diseño de la página</h2><p>Toca un diseño para usarlo. Tú lo ves al instante y los empleados, la próxima vez que abran la página. Puedes regresar al otro cuando quieras: el código QR y los datos no cambian.</p>
    <div class="designs">${DESIGNS.map((id) => html`<button key=${id} type="button" class="card design" aria-pressed=${id === design} onClick=${() => choose(id)}>
      <span class="sample ${id}" aria-hidden="true">${["comedor", "transporte", "limpieza", "general"].map((area) => html`<i key=${area} style=${{ "--area": AREAS[area].color }}></i>`)}</span>
      <strong>${DESIGN_TEXTS[id][0]}</strong><small>${DESIGN_TEXTS[id][1]}</small>${id === design && html`<span class="badge good">En uso</span>`}</button>`)}</div>
    <${ProblemText}>${problem}<//></section>`;
}
