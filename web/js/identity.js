// Entrada y registro de los empleados. Una sola vez por teléfono.
import { html, useState } from "./html.js";
import { api } from "./api.js";
import { ShareRow } from "./compartir.js";
import { cleanName, cleanPhone, NAME, personProblem } from "./gente.js";
import { InstallStrip } from "./instalar.js";
import { cleanNumber, employeePasswordProblem, isNumber, LIMITS } from "./logic.js";
import { entered, useStore } from "./store.js";
import { Dialog, Field, Icon, ProblemText, Select, Title, toast, useAction } from "./ui.js";

export function Login() {
  const { ended, join } = useStore();
  const canJoin = join !== "closed"; // "관리자만 가입"이면 스스로 가입할 수 없음
  const [isNew, setNew] = useState(false);
  const registering = isNew && canJoin;
  return html`<div class="sheet login"><${Title} isHidden>Entrar a SEMEX<//><${InstallStrip} />
    <section class="block">${canJoin && html`<div class="login-tabs" role="group" aria-label="Entrar o registrarse"><button type="button" aria-pressed=${registering ? "false" : "true"} onClick=${() => setNew(false)}>Entrar</button><button type="button" aria-pressed=${registering ? "true" : "false"} onClick=${() => setNew(true)}>Registrarme</button></div>`}
      ${registering ? html`<${JoinForm} />` : html`<${LoginForm} ended=${ended} />`}</section>
    <section class="block">${!registering && html`<p class="hint">${canJoin ? "¿Olvidaste tu contraseña? Pídela en Servicios Generales." : "Tu cuenta y tu contraseña las crea Servicios Generales; después puedes cambiar la contraseña en Mi cuenta. Si no puedes entrar, pide ayuda ahí."}</p>`}<${ShareRow} /><a class="row-link" href="#/admin"><span>Entrar como administrador</span><${Icon} name="next" /></a></section></div>`;
}

/** Quien solo entró a un panel ve todo, pero para enviar algo hace falta una cuenta de empleado. */
export const LoginSheet = ({ onClose }) => html`<${Dialog} title="Entra como empleado" onClose=${onClose}><p>Para esto se necesita un número de empleado.</p><${LoginForm} /><//>`;

function LoginForm({ ended }) {
  const [number, setNumber] = useState("");
  const [password, setPassword] = useState("");
  const [isVisible, setVisible] = useState(false);
  const { busy, problem, run, setProblem } = useAction();
  const enter = async (event) => {
    event.preventDefault();
    const clean = cleanNumber(number);
    if (!isNumber(clean)) return setProblem("Escribe tu número de empleado, como aparece en tu gafete.");
    if (!password.trim()) return setProblem("Escribe tu contraseña.");
    if (await run(() => api.signIn(clean, password.trim()))) return undefined;
    return stay();
  };
  return html`<form class="stack" onSubmit=${enter} novalidate>
      <${Field} label="Número de empleado" name="username" value=${number} max=${20} autocomplete="username" autocapitalize="characters" spellcheck=${false} onInput=${setNumber} />
      <${Field} label="Contraseña" name="password" type=${isVisible ? "text" : "password"} value=${password} autocomplete="current-password" autocapitalize="none" spellcheck=${false} onInput=${setPassword} />
      <label class="check"><input type="checkbox" checked=${isVisible} onChange=${() => setVisible(!isVisible)} />Mostrar contraseña</label>
      <${ProblemText}>${problem ?? (ended && "Tu acceso cambió. Entra de nuevo o pide ayuda en Servicios Generales.")}<//>
      <button class="button" disabled=${busy}>${busy ? "Entrando" : "Entrar"}</button>
    </form>`;
}
function stay() {
  navigator.storage?.persist?.().catch(() => {}); // pide al navegador que no borre la sesión para liberar espacio
  return entered();
}

export const PRIVACY = ["Usamos tu nombre, número, celular y departamento para tu cuenta, el tiempo extra, el camión y las visitas.", "Los ve Servicios Generales. Recursos Humanos ve tu nombre y departamento si te inscribes a tiempo extra; transporte ve tu nombre y celular si te inscribes al camión, y Vigilancia, si registras una visita.", "Si Servicios Generales anota tu domicilio, es para pedirte un taxi cuando hay tiempo extra. Tú no lo tienes que dar aquí y los proveedores no lo ven en SEMEX.", "Servicios Generales también puede ver tu contraseña: no uses una personal.", "Para corregir o borrar tus datos, acude a Servicios Generales."];

/** Nombre, número, celular, departamento y contraseña. */
function JoinForm() {
  const { depts } = useStore();
  const [person, setPerson] = useState({ name: "", number: "", phone: "", dept: "", password: "" });
  const [wrong, setWrong] = useState(null);
  const { busy, problem, run } = useAction();
  const edit = (field) => (value) => { setPerson({ ...person, [field]: value }); if (wrong?.field === field) setWrong(null); };
  const join = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const bad = personProblem(person, depts);
    setWrong(bad);
    if (bad) return form.elements[bad.field].focus();
    if (await run(() => api.signUp({ number: cleanNumber(person.number), name: cleanName(person.name), phone: cleanPhone(person.phone), dept: person.dept, password: person.password }))) return undefined;
    return stay();
  };
  const field = (name) => ({ name, value: person[name], isWrong: wrong?.field === name, onInput: edit(name) });
  return html`<form class="stack" onSubmit=${join} novalidate>
      <${Field} label="Nombre completo" ...${field("name")} max=${NAME} autocomplete="name" autocapitalize="words" />
      <${Field} label="Número de empleado" ...${field("number")} max=${20} autocomplete="username" autocapitalize="characters" spellcheck=${false} />
      <${Field} label="Celular" ...${field("phone")} type="tel" max=${LIMITS.phone} autocomplete="tel" />
      <${Select} label="Departamento" name="dept" options=${depts.map(({ id, name }) => [id, name])} value=${person.dept} isWrong=${wrong?.field === "dept"} onChange=${edit("dept")} />
      <${Field} label="Contraseña" hint="Al menos 6 caracteres. Servicios Generales la puede ver: no uses una personal." ...${field("password")} max=${LIMITS.password} autocomplete="new-password" autocapitalize="none" spellcheck=${false} />
      <details class="avoid"><summary>Uso de tus datos</summary>${PRIVACY.map((line) => html`<p key=${line} class="hint">${line}</p>`)}</details>
      <${ProblemText}>${wrong?.text ?? problem}<//>
      <button class="button" disabled=${busy}>${busy ? "Registrando" : "Registrarme"}</button>
    </form>`;
}

/** Datos que le faltan a una cuenta que creó Servicios Generales, o cambio de celular. El nombre y el departamento se escriben una sola vez. */
export function ProfileSheet({ onClose, onSaved = onClose }) {
  const { depts } = useStore();
  const me = api.me();
  const [person, setPerson] = useState({ ...(!me.name && { name: "" }), phone: me.phone, ...(!me.dept && { dept: "" }) });
  const [wrong, setWrong] = useState(null);
  const { busy, problem, run } = useAction();
  const edit = (field) => (value) => { setPerson({ ...person, [field]: value }); if (wrong?.field === field) setWrong(null); };
  const save = async (event) => {
    event.preventDefault();
    const bad = personProblem(person, depts);
    setWrong(bad);
    if (bad) return undefined;
    const clean = { ...person, phone: cleanPhone(person.phone), ...("name" in person && { name: cleanName(person.name) }) };
    if (await run(() => api.saveProfile(clean))) return undefined;
    await entered();
    return onSaved();
  };
  return html`<${Dialog} title=${me.name ? "Mi celular" : "Completa tus datos"} onClose=${onClose}><form class="stack" onSubmit=${save} novalidate>
      ${"name" in person && html`<${Field} label="Nombre completo" value=${person.name} max=${NAME} autocomplete="name" autocapitalize="words" isWrong=${wrong?.field === "name"} onInput=${edit("name")} />`}
      <${Field} label="Celular" type="tel" value=${person.phone} max=${LIMITS.phone} autocomplete="tel" isWrong=${wrong?.field === "phone"} onInput=${edit("phone")} />
      ${"dept" in person && html`<${Select} label="Departamento" options=${depts.map(({ id, name }) => [id, name])} value=${person.dept} isWrong=${wrong?.field === "dept"} onChange=${edit("dept")} />`}
      <${ProblemText}>${wrong?.text ?? problem}<//><button class="button" disabled=${busy}>${busy ? "Guardando" : "Guardar"}</button></form><//>`;
}

const KEPT = "semex-misma-clave"; // número de quien prefirió quedarse con la contraseña inicial
const readKept = () => { try { return localStorage.getItem(KEPT); } catch { return null; } };
/** Mientras la contraseña sea su número de empleado, se le sugiere cambiarla. Si no quiere, no se insiste. */
export function NumberHint() {
  const me = api.me();
  const [kept, setKept] = useState(readKept);
  const [isOpen, setOpen] = useState(false);
  if (!me?.usesNumber || kept === me.number) return null;
  const keep = () => { try { localStorage.setItem(KEPT, me.number); } catch { /* se vuelve a sugerir al abrir la página */ } setKept(me.number); };
  return html`<div class="strip tip"><${Icon} name="key" /><span><strong>Tu contraseña es tu número de empleado</strong><small>Quien lo sepa puede entrar en tu lugar. Cámbiala cuando quieras.</small></span><button type="button" class="button small outline" aria-label="Cambiar mi contraseña" onClick=${() => setOpen(true)}>Cambiar</button><button type="button" class="icon-button" onClick=${keep}><${Icon} name="close" label="No mostrar más" /></button></div>
    ${isOpen && html`<${PasswordSheet} onClose=${() => setOpen(false)} />`}`;
}

/** La persona cambia su contraseña. Pide la actual por si alguien más tiene su teléfono en la mano. */
export function PasswordSheet({ onClose }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [isVisible, setVisible] = useState(false);
  const { busy, problem, run, setProblem } = useAction();
  const save = async (event) => {
    event.preventDefault();
    const bad = !current.trim() ? "Escribe tu contraseña actual." : employeePasswordProblem(next, api.me().number) ?? (next === current.trim() ? "La contraseña nueva es igual a la actual." : null);
    if (bad) return setProblem(bad);
    if (await run(() => api.changePassword(current.trim(), next))) return api.me() ? undefined : entered();
    toast("Contraseña cambiada");
    return onClose();
  };
  const field = { type: isVisible ? "text" : "password", max: LIMITS.password, autocapitalize: "none", spellcheck: false };
  return html`<${Dialog} title="Cambiar mi contraseña" onClose=${onClose}><form class="stack" onSubmit=${save} novalidate>
      <${Field} label="Contraseña actual" ...${field} value=${current} autocomplete="current-password" onInput=${setCurrent} />
      <${Field} label="Contraseña nueva" hint="Al menos 6 caracteres. Servicios Generales la puede ver: no uses una personal." ...${field} value=${next} autocomplete="new-password" onInput=${setNext} />
      <label class="check"><input type="checkbox" checked=${isVisible} onChange=${() => setVisible(!isVisible)} />Mostrar contraseñas</label>
      <p class="hint">Si usas SEMEX en otro teléfono, ahí tendrás que entrar otra vez.</p>
      <${ProblemText}>${problem}<//><button class="button" disabled=${busy}>${busy ? "Guardando" : "Guardar"}</button></form><//>`;
}
