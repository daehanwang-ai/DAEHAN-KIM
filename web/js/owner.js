// Panel principal (1차 관리자): comparativo, contraseñas de cada área, código QR y ajustes. Lo demás está en su archivo:
// anuncios.js (avisos), horas.js (tiempo extra), empleados.js y reglas.js (reglamento).
import { html, useEffect, useRef, useState } from "./html.js";
import { announce, countStars, PeriodBar, Shell } from "./admin.js";
import { Announcements } from "./anuncios.js";
import { api } from "./api.js";
import { hours } from "./charts.js";
import { People } from "./empleados.js";
import { DEPT_NAME } from "./gente.js";
import { ExtraPanel } from "./horas.js";
import {
  addCounts, AREA_IDS, AREAS, bucketsOf, dayOf, DESIGNS, isFutureTag, isLate, LIMITS, momentTitle, movePeriod, oneDecimal, passwordProblem, periodOf, periodTag, randomText, summarize, vocStats,
} from "./logic.js";
import { Poster, qrPng, QrPicture } from "./qr.js";
import { RulesPanel } from "./reglas.js";
import { reportText } from "./reporte.js";
import { Categories } from "./tablero.js";
import { translate } from "./idioma.js";
import { activeAreas, areaOf, loadPortal, useStore, useWatch } from "./store.js";
import { Await, Confirm, Dialog, Field, Icon, ProblemText, saveFile, toast, useAction, useLoad } from "./ui.js";
import { VisitsPanel, WaitingVisits } from "./visitas-panel.js";

const TABS = [["resumen", "Resumen"], ["visitas", "Visitas"], ["avisos", "Avisos"], ["extra", "Tiempo extra"], ["empleados", "Empleados"], ["reglas", "Reglamento"], ["accesos", "Proveedores"], ["qr", "Código QR"], ["ajustes", "Ajustes"]];
const FORMER = { areas: "ajustes", diseno: "ajustes" }; // pestañas de antes: el enlace guardado sigue sirviendo
const random = (size) => crypto.getRandomValues(new Uint8Array(size));
const newPassword = () => randomText(random(8)).replace(/(.{4})/, "$1-");
export const siteUrl = () => `${location.origin}${location.pathname}`;

/** VOC sin contestar de todas las áreas, visitas por autorizar y preguntas que el asistente no supo responder. Avisa cuando llega algo, en cualquier pantalla del panel. */
function useWaiting() {
  const [waiting, setWaiting] = useState({ voc: 0, visits: 0, questions: 0 });
  const known = useRef(null);
  const look = useWatch(async (isGone) => {
    const areas = activeAreas();
    const [questions, visits, ...counts] = await Promise.all([api.countQuestions(), api.countNewVisits(), ...areas.map(({ id }) => api.countNewVoc(id))]).catch(() => []);
    if (!counts.length || isGone()) return;
    if (known.current) announce([visits > known.current.visits && "Hay una visita nueva por autorizar", ...areas.map(({ id, name }, i) => counts[i] > (known.current[id] ?? 0) && `Llegó un VOC nuevo de ${translate(name)}`)]);
    known.current = { visits, ...Object.fromEntries(areas.map(({ id }, i) => [id, counts[i]])) };
    setWaiting({ voc: counts.reduce((sum, count) => sum + count, 0), visits, questions });
  }, 3 * 60e3);
  return { ...waiting, look };
}

export function Owner({ tab: asked = "resumen", item, onLeave, onDenied }) {
  const [poster, setPoster] = useState(null);
  const waiting = useWaiting();
  const tab = FORMER[asked] ?? asked;
  const counts = { resumen: waiting.voc, visitas: waiting.visits, reglas: waiting.questions };
  if (poster) return html`<${Poster} ...${poster} onClose=${() => setPoster(null)} />`;
  return html`<${Shell} title="Servicios Generales" tabs=${TABS.map(([id, name]) => [id, name, counts[id]])} tab=${tab} base="#/admin/owner" onLeave=${onLeave}>
    ${tab === "accesos" ? html`<${Passwords} />` : tab === "avisos" ? html`<${Announcements} />` : tab === "qr" ? html`<${QrCodes} onPrint=${setPoster} />` : tab === "extra" ? html`<${ExtraPanel} item=${item} isOwner base="#/admin/owner/extra" />`
      : tab === "visitas" ? html`<${VisitsPanel} isOwner onChanged=${waiting.look} />` : tab === "empleados" ? html`<${People} />` : tab === "reglas" ? html`<${RulesPanel} onQuestions=${waiting.look} />` : tab === "ajustes" ? html`<${Settings} />` : html`<${Comparison} onDenied=${onDenied} onVisits=${waiting.look} />`}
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
    return { area, total, average, before: before && summarize(before[0]).average, stats: vocs && vocStats(vocs, now), all: vocs, vocs: open.flat(), open: open.flat().length, late: open.flat().filter((voc) => isLate(voc, now)).length };
  }));
}
function Comparison({ onDenied, onVisits }) {
  const [turn, setTurn] = useState(0); // sube al decidir una visita: la tarjeta de visitas se vuelve a contar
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
  return html`${access.data && !Object.keys(access.data).length && html`<section class="box first-steps"><h2>Primeros pasos</h2><ol class="steps">
      <li><a href="#/admin/owner/accesos">Crea la contraseña de cada proveedor</a> y mándasela.</li><li><a href="#/admin/owner/ajustes">Revisa los departamentos</a> que aparecen en el registro.</li><li>Publica el menú y las rutas, o pide al proveedor que lo haga.</li><li><a href="#/admin/owner/qr">Imprime el código QR</a>: cada empleado se registra al abrirlo.</li></ol></section>`}
    ${areaOf("vigilancia").on && html`<${WaitingVisits} onChanged=${() => { setTurn(turn + 1); onVisits(); }} />`}
    <${PeriodBar} period=${period} onChange=${setPeriod}><div class="period-tools"><button type="button" class="link" disabled=${!board.data} onClick=${() => setReporting(true)}>Crear reporte</button></div><//>
    ${isReporting && board.data && html`<${ReportDialog} period=${period} rows=${board.data} onClose=${() => setReporting(false)} />`}
    <${Await} of=${board}>${(rows) => html`<${Categories} rows=${rows} period=${period} turn=${turn} /><h2>Comparativo de áreas</h2><div class="table-scroll"><table class="comparison folds"><thead><tr><th>Área</th><th>Promedio</th><th>Cambio</th><th>Calificaciones</th><th>VOC</th><th>Sin resolver</th><th>1ª respuesta</th></tr></thead>
      <tbody>${rows.map((row) => html`<tr key=${row.area.id}><th scope="row"><a href=${`#/admin/${row.area.id}`}>${row.area.name}</a></th>
        <td data-label="Promedio"><strong>${oneDecimal(row.average)}</strong></td><td data-label="Cambio">${change(row)}</td><td data-label="Calificaciones">${row.total}</td><td data-label="VOC">${row.stats ? row.stats.total : "–"}</td>
        <td data-label="Sin resolver">${row.open}${row.late > 0 && html` <span class="badge late">${row.late} con retraso</span>`}</td><td data-label="1ª respuesta">${hours(row.stats?.hours ?? null)}</td></tr>`)}</tbody></table></div>
      <p class="hint">Toca un área para abrir su panel.</p>`}<//>`;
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
  return html`<section class="box"><h2>Contraseña de cada proveedor</h2><p class="hint">Con ella solo se entra a esa área. Al cambiarla, quien usaba la anterior queda fuera.</p>
    <label class="check"><input type="checkbox" checked=${isVisible} onChange=${() => setVisible(!isVisible)} />Mostrar contraseñas</label>
    <${Await} of=${access}>${({ list, secrets }) => html`<ul class="rows settings-list">${AREA_IDS.map(areaOf).filter((area) => area.on || area.id === "nomina" || list[area.id]).map((area) => html`<li key=${area.id} class="record">
      <div><strong>${area.name}</strong><p class="hint">${list[area.id] ? `Activa. Cambió: ${momentTitle(list[area.id].changedAt, today).toLowerCase()}` : "Sin contraseña: nadie puede entrar"}</p>${isVisible && list[area.id] && html`<p class="secret">${secrets[area.id] ?? "No disponible: cámbiala para poder verla"}</p>`}</div>
      <div class="buttons">${list[area.id] && html`<a class="button outline small" href=${`#/admin/${area.id}`} aria-label=${`Abrir panel de ${area.name}`}>Abrir panel</a>`}<button type="button" class=${`button small ${list[area.id] ? "outline" : ""}`} onClick=${() => setChosen(area)}>${list[area.id] ? "Cambiar" : "Dar acceso"}</button>${secrets[area.id] && html`<button type="button" class="link" aria-label=${`Mensaje para ${area.name}`} onClick=${() => setSending({ area, password: secrets[area.id] })}>Mensaje</button>`}${list[area.id] && html`<button type="button" class="link danger" onClick=${() => setRemoving(area)}>Cerrar acceso</button>`}</div></li>`)}</ul>`}<//>
    <div class="record row"><div><strong>Tu contraseña principal</strong><p class="hint">Si la olvidas, se repone con el instalador en Cloud Shell.</p></div><button type="button" class="button outline small" onClick=${() => setMine(true)}>Cambiar</button></div>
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
  if (message) return html`<${Dialog} title="Contraseña guardada" onClose=${onClose}><div class="stack"><p>Manda este mensaje al proveedor.</p><p class="text quoted message">${message}</p>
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
    if (!(await run(() => api.changeOwnerPassword(current, next)))) { toast("Contraseña principal cambiada"); onClose(); }
    return undefined;
  };
  return html`<${Dialog} title="Cambiar mi contraseña" onClose=${onClose}><form class="stack" onSubmit=${save} novalidate>
    <${Field} label="Contraseña actual" type="password" value=${current} autocomplete="current-password" onInput=${setCurrent} /><${Field} label="Contraseña nueva" type="password" hint="Al menos 8 caracteres." value=${next} autocomplete="new-password" onInput=${setNext} />
    <${ProblemText}>${problem}<//><button class="button" disabled=${busy}>${busy ? "Guardando" : "Guardar"}</button></form><//>`;
}

// ---------------------------------------------------------------- Códigos QR
function QrCodes({ onPrint }) {
  const [chosen, setChosen] = useState("");
  const [place, setPlace] = useState("");
  const area = chosen ? areaOf(chosen) : null;
  const url = `${siteUrl()}#/${chosen ? `a/${chosen}` : ""}${place.trim() && chosen ? `?l=${encodeURIComponent(place.trim())}` : ""}`;
  const card = { url, area, place: chosen ? place.trim() : "" };
  return html`<section class="box"><h2>Códigos QR</h2><p class="hint">Uno por área lleva directo a esa área. Si escribes el lugar, el VOC ya lo trae puesto.</p>
      <div class="qr-layout"><div class="stack"><div class="field"><label for="qr-area">¿A dónde lleva?</label><select id="qr-area" value=${chosen} onChange=${(event) => setChosen(event.target.value)}><option value="">Página de inicio</option>${activeAreas().map(({ id, name }) => html`<option key=${id} value=${id}>${name}</option>`)}</select></div>
          ${chosen && html`<${Field} label="Lugar (opcional)" hint="Por ejemplo: Baño planta 1, Ruta 3, Barra 2." value=${place} max=${LIMITS.place} onInput=${setPlace} />`}
          <div class="buttons"><button type="button" class="button" onClick=${() => onPrint(card)}><${Icon} name="print" />Imprimir cartel</button><button type="button" class="button outline" onClick=${async () => saveFile(await qrPng(url), `qr-semex-${chosen || "inicio"}.png`)}><${Icon} name="download" />Descargar imagen</button></div>
          <p class="hint link-text">${url}</p></div>
        <${QrPicture} text=${url} /></div></section>`;
}

// ---------------------------------------------------------------- Ajustes
const COLORS = { azul: "Azul", verde: "Verde", vino: "Vino" };
function Settings() {
  return html`<${AreaSettings} /><${DeptSettings} /><${ColorSettings} />`;
}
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
  return html`<form class="box" onSubmit=${save} novalidate><h2>Áreas que ven los empleados</h2><p class="hint">Ocultar un área no borra sus datos. Con teléfono, el empleado puede llamar desde la página del área.</p>
    <ul class="rows settings-list">${AREA_IDS.map((id) => html`<li key=${id} class="record"><div class="pair"><${Field} label=${`Nombre de ${AREAS[id].name}`} value=${areas[id].name} max=${40} onInput=${(name) => edit(id, { name })} /><${Field} label=${`Teléfono de ${AREAS[id].name}`} type="tel" value=${areas[id].phone} max=${LIMITS.phone} onInput=${(phone) => edit(id, { phone })} /></div>
      <label class="check"><input type="checkbox" checked=${areas[id].on} onChange=${() => edit(id, { on: !areas[id].on })} />Visible</label></li>`)}</ul>
    <${Field} label="Teléfono del servicio médico" hint="Aparece en Vigilancia y cuando alguien pide ayuda en el asistente del reglamento." type="tel" value=${medical} max=${LIMITS.phone} onInput=${setMedical} />
    <${ProblemText}>${problem}<//><button class="button" disabled=${busy}>${busy ? "Guardando" : "Guardar áreas"}</button></form>`;
}
/** Departamentos que se eligen al registrarse. Al renombrar uno, todas sus personas ven el nombre nuevo. */
function DeptSettings() {
  const { depts: saved } = useStore();
  const [depts, setDepts] = useState(saved);
  const [removing, setRemoving] = useState(null);
  const { busy, problem, run, setProblem } = useAction();
  const edit = (id, name) => setDepts(depts.map((dept) => (dept.id === id ? { ...dept, name } : dept)));
  const save = async (event) => {
    event.preventDefault();
    const clean = depts.map(({ id, name }) => ({ id, name: name.trim() })).filter(({ name }) => name);
    if (!clean.length) return setProblem("Deja al menos un departamento.");
    if (new Set(clean.map(({ name }) => name.toLowerCase())).size < clean.length) return setProblem("Hay dos departamentos con el mismo nombre.");
    if (!(await run(async () => { await api.saveDepts(clean); await loadPortal(); }))) { setDepts(clean); toast("Departamentos guardados"); }
    return undefined;
  };
  return html`<form class="box" onSubmit=${save} novalidate><h2>Departamentos</h2><p class="hint">Se eligen al registrarse. Al cambiar un nombre, se cambia para todos los que están en él.</p>
    <ul class="rows">${depts.map(({ id, name }, i) => html`<li key=${id} class="record"><${Field} label=${`Departamento ${i + 1}`} value=${name} max=${DEPT_NAME} onInput=${(next) => edit(id, next)} /><button type="button" class="link danger" aria-label=${`Quitar ${name || `departamento ${i + 1}`}`} onClick=${() => setRemoving(depts[i])}>Quitar</button></li>`)}</ul>
    <div class="buttons"><button type="button" class="button outline" onClick=${() => setDepts([...depts, { id: `d${Array.from(random(6), (byte) => (byte % 36).toString(36)).join("")}`, name: "" }])}><${Icon} name="add" />Agregar departamento</button></div>
    <${ProblemText}>${problem}<//><button class="button" disabled=${busy}>${busy ? "Guardando" : "Guardar departamentos"}</button>
    ${removing && html`<${Confirm} title=${`Quitar ${removing.name || "este departamento"}`} action="Quitar" onConfirm=${() => { setDepts(depts.filter(({ id }) => id !== removing.id)); setRemoving(null); }} onClose=${() => setRemoving(null)}>Quienes estén en él quedarán sin departamento hasta que les asignes otro en Empleados. Se aplica al guardar.<//>`}</form>`;
}
function ColorSettings() {
  const { design } = useStore();
  const { busy, problem, run } = useAction();
  const choose = async (id) => { if (id !== design && !busy && !(await run(async () => { await api.saveDesign(id); await loadPortal(); }))) toast("Color guardado. Los empleados lo verán al abrir la página."); };
  return html`<section class="box"><h2>Color de la página</h2><div class="colors">${DESIGNS.map((id) => html`<button key=${id} type="button" data-color=${id} aria-pressed=${id === design ? "true" : "false"} onClick=${() => choose(id)}><i aria-hidden="true"></i>${COLORS[id]}</button>`)}</div><${ProblemText}>${problem}<//></section>`;
}
