// Panel principal: personas registradas y por registrarse, su departamento, sus contraseñas y las listas de Excel.
import { html, useState } from "./html.js";
import { api } from "./api.js";
import { readTextFile } from "./files.js";
import { cleanName, cleanPhone, deptName, isPhone, NAME, phoneTitle } from "./gente.js";
import { cleanNumber, employeePasswordProblem, isNumber, LIMITS, plain } from "./logic.js";
import { ADDRESS, cleanAddress, peopleCsv, readPeople } from "./padron.js";
import { ShareButtons, siteUrl } from "./owner.js";
import { loadPortal, useStore } from "./store.js";
import { Await, Dialog, Empty, Field, Icon, ProblemText, saveFile, Segments, Select, toast, useAction, useLoad } from "./ui.js";

const PAGE = 50;
const NONE = "–"; // filtro de quienes no tienen departamento

export function People() {
  const { today, depts, join } = useStore();
  const people = useLoad(() => api.listPeople(), []); // la lista completa se baja una vez; buscar y filtrar ya no gasta lecturas
  const left = useLoad(() => api.listLeft(), []);
  const [search, setSearch] = useState("");
  const [dept, setDept] = useState("");
  const [state, setState] = useState("all"); // all, in, waiting o homeless: con cuenta y sin domicilio
  const [limit, setLimit] = useState(PAGE);
  const [isVisible, setVisible] = useState(false);
  const [editing, setEditing] = useState(null); // persona abierta; {} es una nueva
  const [isPasting, setPasting] = useState(false);
  const [isUnifying, setUnifying] = useState(false);
  const [removing, setRemoving] = useState(null);
  const { busy, problem, run } = useAction();
  const reload = () => { people.reload(); left.reload(); };
  const setJoin = async (next) => { if (!(await run(async () => { await api.saveJoin(next); await loadPortal(); }))) toast({ closed: "Solo tú creas las cuentas", list: "Solo se registran los números de la lista", open: "Cualquier número se puede registrar" }[next]); };
  return html`<${Await} of=${people}>${(all) => {
    const waiting = all.filter(({ isWaiting }) => isWaiting).length;
    const initial = all.filter(({ isWaiting, number, password }) => !isWaiting && password === number).length;
    const pending = join === "closed" ? all.filter(({ isWaiting, number, password, own, self }) => isWaiting || (password !== number && !own && !self)) : []; // ni la inicial ni una que eligió la persona
    const words = plain(search).split(/\s+/).filter(Boolean);
    const isKnown = (person) => depts.some(({ id }) => id === person.dept);
    const found = all.filter((person) => (state === "all" || (state === "homeless" ? !person.isWaiting && !person.address : Boolean(person.isWaiting) === (state === "waiting"))) && (!dept || (dept === NONE ? !isKnown(person) : person.dept === dept)) && words.every((word) => plain(`${person.number} ${person.name} ${person.phone} ${person.address}`).includes(word)))
      .sort((a, b) => (a.name || "~").localeCompare(b.name || "~") || a.number.localeCompare(b.number, "es", { numeric: true }));
    const perDept = [...depts.map(({ id, name }) => [id, name, all.filter((person) => person.dept === id).length]), [NONE, "Sin departamento", all.filter((person) => !isKnown(person)).length]].filter(([, , count]) => count > 0);
    const download = () => { saveFile(new Blob([peopleCsv(all, depts)], { type: "text/csv;charset=utf-8" }), `semex-empleados-${today}.csv`); toast(all.length ? `Lista descargada: ${all.length} personas` : "Formato vacío descargado"); };
    return html`<section class="box"><div class="section-head"><h2>Empleados</h2><div class="buttons"><button type="button" class="button small" onClick=${() => setEditing({})}><${Icon} name="add" />Agregar</button><button type="button" class="button outline small" onClick=${() => setPasting(true)}>Subir lista (CSV)</button><button type="button" class="button outline small" onClick=${download}><${Icon} name="download" />Descargar (CSV)</button></div></div>
        <div class="stats"><div class="stat"><p class="stat-label">Con cuenta</p><p class="stat-value">${all.length - waiting}</p></div><div class="stat"><p class="stat-label">Sin registrarse</p><p class="stat-value">${waiting}</p></div><div class="stat"><p class="stat-label">Con su número como contraseña</p><p class="stat-value">${initial}</p></div>${perDept.map(([id, name, count]) => html`<div key=${id} class="stat"><p class="stat-label">${name}</p><p class="stat-value">${count}</p></div>`)}</div>
        <div class="field"><span class="label">¿Quién se puede registrar?</span><${Segments} label="¿Quién se puede registrar?" options=${[["closed", "Solo el administrador"], ["list", "Solo los de la lista"], ["open", "Cualquier número"]]} value=${join} onChange=${(next) => next !== join && !busy && setJoin(next)} /></div>
        ${join === "closed" ? html`<p class="hint">Los empleados no se registran solos: tú creas cada cuenta aquí. La contraseña inicial es su número de empleado; quien quiera la cambia en Mi cuenta.</p>
          ${pending.length > 0 && html`<div class="record"><div><p>${`Falta poner la contraseña inicial a ${pending.length} ${pending.length === 1 ? "persona" : "personas"}`}</p></div><button type="button" class="button outline small" onClick=${() => setUnifying(true)}>Poner su número como contraseña</button></div>`}` : join === "list" ? html`<p class="hint">Sube la lista de empleados: solo esos números podrán crear su cuenta.</p>` : html`<p class="hint">Cualquiera que abra la página puede crear una cuenta con un número que no exista.</p>`}<${ProblemText}>${problem}<//></section>
      <section class="box"><div class="pair"><${Field} label="Buscar" type="search" placeholder="Nombre, número o celular" value=${search} onInput=${(next) => { setSearch(next); setLimit(PAGE); }} /><${Select} label="Departamento" options=${[["", "Todos"], ...perDept.map(([id, name, count]) => [id, `${name} (${count})`])]} value=${dept} onChange=${(next) => { setDept(next); setLimit(PAGE); }} />
          <${Select} label="Cuenta" options=${[["all", "Todos"], ["in", "Con cuenta"], ["waiting", "Sin registrarse"], ["homeless", "Sin domicilio"]]} value=${state} onChange=${(next) => { setState(next); setLimit(PAGE); }} /></div>
        <label class="check"><input type="checkbox" checked=${isVisible} onChange=${() => setVisible(!isVisible)} />Mostrar contraseñas</label>
        ${found.length ? html`<div class="table-scroll"><table class="people folds brief"><thead><tr><th>Nombre</th><th>Número</th><th>Departamento</th><th>Celular</th><th>Contraseña</th><th></th></tr></thead><tbody>${found.slice(0, limit).map((person) => html`<tr key=${person.number} class="account"><th scope="row"><span class="text">${person.name || "Sin nombre"}</span>${person.address && html`<small class="text">${person.address}</small>`}</th><td data-label="Número">${person.number}</td><td data-label="Departamento">${person.dept ? deptName(depts, person.dept) : "–"}</td><td data-label="Celular">${person.phone ? phoneTitle(person.phone) : "–"}</td>
              <td data-label="Contraseña">${person.isWaiting ? html`<span class="badge warn">Sin registrarse</span>` : person.password === person.number ? html`<span class="badge">Su número</span>` : html`<span class="secret">${isVisible ? person.password : "••••••"}</span>`}</td>
              <td data-label=""><span class="buttons"><button type="button" class="link" aria-label=${`Editar ${person.number}`} onClick=${() => setEditing(person)}>Editar</button><button type="button" class="link danger" aria-label=${`Eliminar ${person.number}`} onClick=${() => setRemoving(person)}>Eliminar</button></span></td></tr>`)}</tbody></table></div>
            ${found.length > limit && html`<div class="buttons"><button type="button" class="button outline" onClick=${() => setLimit(limit + PAGE)}>Ver más (${found.length - limit})</button></div>`}`
          : html`<${Empty} title=${all.length ? "Nadie coincide con la búsqueda" : "Todavía no hay personas"}>${all.length ? null : "Cada quien se registra al abrir la página, o sube tu lista."}<//>`}</section>
      ${left.data?.length > 0 && html`<${Left} numbers=${left.data} onChanged=${left.reload} />`}
      ${editing && html`<${PersonDialog} person=${editing} known=${all} onSaved=${reload} onClose=${() => setEditing(null)} />`}
      ${isPasting && html`<${PasteDialog} onSaved=${reload} onClose=${() => setPasting(false)} />`}
      ${isUnifying && html`<${UnifyDialog} people=${pending} onSaved=${reload} onClose=${() => setUnifying(false)} />`}
      ${removing && html`<${RemoveDialog} person=${removing} onRemoved=${reload} onClose=${() => setRemoving(null)} />`}`;
  }}<//>`;
}

function Left({ numbers, onChanged }) {
  const { busy, run } = useAction();
  return html`<details class="box"><summary>Dados de baja que no se pueden volver a registrar: ${numbers.length}</summary><ul class="rows">${numbers.map((number) => html`<li key=${number} class="record"><div>${number}</div><button type="button" class="link" disabled=${busy} aria-label=${`Permitir que ${number} se registre`} onClick=${() => run(async () => { await api.allowAgain(number); await onChanged(); toast(`${number} ya se puede registrar`); })}>Permitir</button></li>`)}</ul></details>`;
}

/** Pone el número de empleado como contraseña a quien todavía tiene otra que no eligió, y abre la cuenta de quien solo estaba en la lista. */
function UnifyDialog({ people, onSaved, onClose }) {
  const total = people.length;
  const [done, setDone] = useState(0);
  const { busy, problem, run } = useAction();
  const save = async () => {
    const isFailed = await run(() => api.savePeople(people.map(({ number }) => ({ number, password: number })), setDone, true), "Se interrumpió. Vuelve a intentarlo: lo que ya se guardó no se repite.");
    onSaved();
    if (!isFailed) { toast(`${total} ${total === 1 ? "persona ahora entra" : "personas ahora entran"} con su número de empleado`); onClose(); }
  };
  return html`<${Dialog} title="Poner su número como contraseña" onClose=${onClose}><p>${`Se cambia a ${total} ${total === 1 ? "persona" : "personas"}. Quien ya eligió su propia contraseña la conserva. Los demás tendrán que entrar otra vez en su teléfono.`}</p>
    <p class="note"><${Icon} name="warning" /><span>Mientras no la cambien, cualquiera que sepa su número puede entrar en su lugar.</span></p><${ProblemText}>${problem}<//>
    <div class="buttons wide"><button type="button" class="button quiet" onClick=${onClose}>Cancelar</button><button type="button" class="button" disabled=${busy} onClick=${save}>${busy ? `Guardando ${done} de ${total}` : "Poner a todos"}</button></div><//>`;
}

/** Alta de una persona o corrección de sus datos. Sin contraseña, entra con su número de empleado o, si el registro está abierto, se registra sola. */
function PersonDialog({ person, known, onSaved, onClose }) {
  const { depts, join } = useStore();
  const isNew = !person.number;
  const [data, setData] = useState({ number: "", name: "", dept: "", phone: "", password: "", address: "", ...person });
  const [message, setMessage] = useState(null);
  const { busy, problem, run, setProblem } = useAction();
  const hasAccount = (!isNew && !person.isWaiting) || join === "closed" || Boolean(data.password); // el domicilio se guarda en la cuenta
  const edit = (field) => (value) => { setData({ ...data, [field]: value }); setProblem(null); };
  const save = async (event) => {
    event.preventDefault();
    const number = isNew ? cleanNumber(data.number) : person.number;
    const [name, phone] = [cleanName(data.name), data.phone.trim() && cleanPhone(data.phone)];
    if (!isNumber(number)) return setProblem("Escribe el número de empleado.");
    if (isNew && known.some((other) => other.number === number)) return setProblem(`El número ${number} ya está en la lista. Búscalo para corregirlo.`);
    if (phone && !isPhone(phone)) return setProblem("El celular no es válido.");
    const password = data.password || (join === "closed" ? number : "");
    const bad = password && employeePasswordProblem(password, number);
    if (bad) return setProblem(bad);
    if (await run(async () => { await api.savePeople([{ number, name, dept: data.dept, phone, password, address: cleanAddress(data.address) }]); }, "No se pudo guardar. Inténtalo de nuevo.")) return undefined;
    onSaved();
    if (password && password !== person.password) return setMessage(`Tu acceso a SEMEX\n${siteUrl()}\nNúmero de empleado: ${number}\nContraseña: ${password}\nPuedes cambiarla en Mi cuenta.`);
    toast("Datos guardados");
    return onClose();
  };
  if (message) return html`<${Dialog} title="Cuenta guardada" onClose=${onClose}><div class="stack"><p>Entrega estos datos a la persona.</p><p class="text quoted message">${message}</p><${ShareButtons} text=${message} /><button type="button" class="button quiet" onClick=${onClose}>Listo</button></div><//>`;
  return html`<${Dialog} title=${isNew ? "Agregar empleado" : `Empleado ${person.number}`} onClose=${onClose}><form class="stack" onSubmit=${save} novalidate>
    ${isNew && html`<${Field} label="Número de empleado" value=${data.number} max=${20} autocomplete="off" autocapitalize="characters" onInput=${edit("number")} />`}
    <${Field} label="Nombre" value=${data.name} max=${NAME} autocomplete="off" onInput=${edit("name")} />
    <${Select} label="Departamento" options=${depts.map(({ id, name }) => [id, name])} value=${data.dept} empty="Sin departamento" onChange=${edit("dept")} />
    <${Field} label="Celular" type="tel" value=${data.phone} max=${LIMITS.phone} autocomplete="off" onInput=${edit("phone")} />
    ${hasAccount && html`<${Field} label="Domicilio (opcional)" hint="Solo lo ves tú. Sale en la lista de tiempo extra, para pedir los taxis." multiline rows="2" max=${ADDRESS} autocomplete="off" value=${data.address} onInput=${edit("address")} />`}
    <${Field} label="Contraseña" hint=${!(isNew || person.isWaiting) ? "Al cambiarla, su teléfono pide entrar otra vez." : join === "closed" ? "Déjala vacía y será su número de empleado." : "Déjala vacía si la persona se va a registrar sola."} value=${data.password} max=${LIMITS.password} autocomplete="off" autocapitalize="none" spellcheck=${false} onInput=${edit("password")} />
    <div class="buttons"><button type="button" class="link" onClick=${() => edit("password")(isNew ? cleanNumber(data.number) : person.number)}>Usar su número de empleado</button></div>
    <${ProblemText}>${problem}<//><button class="button" disabled=${busy}>${busy ? "Guardando" : "Guardar"}</button></form><//>`;
}

function RemoveDialog({ person, onRemoved, onClose }) {
  const [isLeaving, setLeaving] = useState(true);
  const { busy, problem, run } = useAction();
  const remove = async () => { if (!(await run(() => api.removePerson(person.number, isLeaving)))) { toast(`${person.number} eliminado`); onRemoved(); onClose(); } };
  return html`<${Dialog} title=${`Eliminar a ${person.name || person.number}`} onClose=${onClose}><p>Deja de entrar y de enviar en ese momento, y sale de las listas de tiempo extra y del camión. Sus calificaciones y VOC se conservan.</p>
    <label class="check"><input type="checkbox" checked=${isLeaving} onChange=${() => setLeaving(!isLeaving)} />Ya no trabaja aquí: que no se pueda volver a registrar</label><${ProblemText}>${problem}<//>
    <div class="buttons wide"><button type="button" class="button quiet" onClick=${onClose}>Cancelar</button><button type="button" class="button danger" disabled=${busy} onClick=${remove}>${busy ? "Eliminando" : "Eliminar"}</button></div><//>`;
}

function PasteDialog({ onSaved, onClose }) {
  const { depts, join } = useStore();
  const [text, setText] = useState("");
  const [done, setDone] = useState(0);
  const { busy, problem, run, setProblem } = useAction();
  const { rows, wrong, newDepts, withPassword, waiting, shared } = readPeople(text, depts);
  const choose = async (event) => { const [file] = event.target.files; event.target.value = ""; if (file) await run(async () => { setText((await readTextFile(file)).replace(/^\ufeff/, "")); }); };
  const save = async (event) => {
    event.preventDefault();
    if (!rows.length) return setProblem("Elige el archivo o pega al menos un renglón con el número de empleado.");
    let result;
    if (await run(async () => {
      const added = newDepts.map((name) => ({ id: `d${Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => (byte % 36).toString(36)).join("")}`, name }));
      if (added.length) { await api.saveDepts([...depts, ...added]); await loadPortal(); }
      const idOf = new Map(added.map(({ id, name }) => [name, id]));
      result = await api.savePeople(rows.map((row) => ({ ...row, dept: idOf.get(row.dept) ?? row.dept })), setDone, true);
    }, "Se interrumpió. Vuelve a guardar la misma lista: lo que ya se guardó no se repite.")) return onSaved();
    toast(`${result.created} cuentas nuevas, ${result.waiting} por registrarse, ${result.changed} corregidas, ${result.same} sin cambios`);
    onSaved(); onClose();
    return undefined;
  };
  return html`<${Dialog} title="Subir lista de empleados" onClose=${onClose}><form class="stack" onSubmit=${save} novalidate>
    <p>Columnas: número de empleado, nombre, departamento, celular, contraseña y domicilio. Solo el número es obligatorio.</p><p class="hint">${join === "closed" ? "Sin contraseña, la inicial es su número de empleado; a quien ya tiene cuenta se le corrige lo que traiga la lista. Nadie se borra." : "Sin contraseña, la persona se registra sola. A quien ya tiene cuenta se le corrige lo que traiga la lista. Nadie se borra."} Quien ya cambió su contraseña conserva la suya.</p>
    <label class="button outline file-button">Elegir archivo CSV<input type="file" accept=".csv,.txt,text/csv" disabled=${busy} onChange=${choose} /></label>
    <${Field} label="O pega aquí las columnas de Excel" multiline rows="7" autocomplete="off" autocapitalize="none" spellcheck=${false} value=${text} disabled=${busy} onInput=${setText} />
    ${wrong.length > 0 && html`<div class="problem" role="status"><${Icon} name="warning" /><div><p>${wrong.length === 1 ? "1 renglón no se guardará" : `${wrong.length} renglones no se guardarán`}:</p><ul>${wrong.slice(0, 5).map((item) => html`<li key=${item.line}>Renglón ${item.line} (${item.text}): ${item.problem}</li>`)}${wrong.length > 5 && html`<li>y ${wrong.length - 5} más</li>`}</ul></div></div>`}
    ${rows.length > 0 && html`<p class="hint">${withPassword} con contraseña, ${waiting} sin contraseña</p>`}
    ${newDepts.length > 0 && html`<p class="note"><${Icon} name="add" /><span>Se agregarán estos departamentos: <span class="text">${newDepts.join(", ")}</span></span></p>`}
    ${shared > 0 && html`<p class="note"><${Icon} name="warning" /><span>${shared} personas comparten contraseña con alguien más. Cualquiera de ellas podría entrar con el número de otra.</span></p>`}
    <${ProblemText}>${problem}<//>
    <button class="button" disabled=${busy}>${busy ? `Guardando ${done} de ${rows.length}` : rows.length ? `Guardar ${rows.length} ${rows.length === 1 ? "persona" : "personas"}` : "Guardar lista"}</button></form><//>`;
}
