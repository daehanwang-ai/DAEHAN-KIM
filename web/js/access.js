// Inicio de sesión (Google o correo) y código de acceso de empleados.
import { html, useEffect, useState } from "../vendor/preact-htm.js";
import * as backend from "./backend.js";
import { authMessage, isCodeValid, isEmail, isInAppBrowser, MIN_PASSWORD_LENGTH, MSG, normalizeCode } from "./logic.js";
import { Field, Icon, Problem, useAction } from "./ui.js";

export function AuthScreen() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const [info, setInfo] = useState(null);
  const [mode, setMode] = useState(null); // null | "entrar" | "crear"
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [isPasswordVisible, setPasswordVisible] = useState(false);
  const inApp = isInAppBrowser(navigator.userAgent);
  const set = (key) => (value) => setForm({ ...form, [key]: value });

  const attempt = async (action) => {
    setBusy(true);
    setProblem(null);
    setInfo(null);
    try {
      await action();
    } catch (error) {
      console.error(error);
      setProblem(authMessage(error.code));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => { backend.finishRedirect().catch((error) => setProblem(authMessage(error.code))); }, []);

  const submit = (event) => {
    event.preventDefault();
    if (mode === "crear" && form.name.trim().length < 2) return setProblem("Escribe tu nombre.");
    if (!isEmail(form.email)) return setProblem(MSG.email);
    if (form.password === "") return setProblem("Escribe tu contraseña.");
    if (mode === "crear" && form.password.length < MIN_PASSWORD_LENGTH) {
      return setProblem(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
    }
    return attempt(() => (mode === "crear"
      ? backend.register(form.name, form.email, form.password)
      : backend.signInWithEmail(form.email, form.password)));
  };
  const forgot = () => {
    if (!isEmail(form.email)) return setProblem('Escribe tu correo arriba y vuelve a tocar "Olvidé mi contraseña".');
    return attempt(async () => {
      await backend.resetPassword(form.email);
      setInfo(`Si ${form.email.trim()} tiene cuenta, te enviamos un correo para crear una contraseña nueva. Revisa también el correo no deseado.`);
    });
  };

  return html`<main class="access">
    <section class="access-photo"><div><img src="img/logo.webp" alt="" width="146" height="108" /><h1>SEMEX</h1><p>Voz del Colaborador</p></div></section>
    <section class="access-form">
      <p class="lead">Envía tus comentarios sobre dormitorio, comedor, transporte y relaciones laborales. El área responsable te responde aquí mismo.</p>
      ${inApp && html`<p class="note"><${Icon} name="warning" />Abriste SEMEX dentro de otra aplicación, donde Google no permite iniciar sesión. Abre esta dirección en Safari o Chrome, o entra con tu correo.</p>`}
      <button type="button" class="button primary big" disabled=${busy || inApp} onClick=${() => attempt(backend.signInWithGoogle)}>Entrar con Google</button>
      ${mode === null && html`
        <${Problem}>${problem}<//>
        <button type="button" class="button outline big" onClick=${() => { setMode("entrar"); setProblem(null); }}>Entrar con correo y contraseña</button>`}
      ${mode !== null && html`<form class="card" onSubmit=${submit} noValidate>
        <h2>${mode === "crear" ? "Crear cuenta con correo" : "Entrar con correo"}</h2>
        ${mode === "crear" && html`<${Field} label="Nombre y apellido" value=${form.name} onInput=${set("name")} autocomplete="name" maxLength="80" />`}
        <${Field} label="Correo" type="email" value=${form.email} onInput=${set("email")} autocomplete="email" autocapitalize="none" maxLength="120" />
        <div class="password">
          <${Field} label=${mode === "crear" ? `Contraseña (mínimo ${MIN_PASSWORD_LENGTH} caracteres)` : "Contraseña"} type=${isPasswordVisible ? "text" : "password"}
            value=${form.password} onInput=${set("password")} autocomplete=${mode === "crear" ? "new-password" : "current-password"} maxLength="100" />
          <button type="button" class="icon-button" onClick=${() => setPasswordVisible(!isPasswordVisible)}>
            <${Icon} name=${isPasswordVisible ? "hide" : "show"} label=${isPasswordVisible ? "Ocultar contraseña" : "Mostrar contraseña"} />
          </button>
        </div>
        <${Problem}>${problem}<//>
        ${info && html`<p class="info" role="status">${info}</p>`}
        <button type="submit" class="button primary big" disabled=${busy}>${busy ? "Un momento..." : mode === "crear" ? "Crear cuenta" : "Entrar"}</button>
        <button type="button" class="button quiet" disabled=${busy} onClick=${() => { setMode(mode === "crear" ? "entrar" : "crear"); setProblem(null); setInfo(null); }}>
          ${mode === "crear" ? "Ya tengo cuenta" : "No tengo cuenta: crear una"}
        </button>
        ${mode === "entrar" && html`<button type="button" class="button quiet" disabled=${busy} onClick=${forgot}>Olvidé mi contraseña</button>`}
      </form>`}
      <p class="small"><strong>¿Por qué iniciar sesión?</strong> Tu cuenta sirve para que solo tú recibas las respuestas a tus VOC. Si eliges enviar como anónimo, tu nombre y correo no se guardan en el reporte.</p>
    </section>
  </main>`;
}

export function CodeScreen({ user }) {
  const [code, setCode] = useState("");
  const { busy, problem, run, setProblem } = useAction();
  const submit = (event) => {
    event.preventDefault();
    const clean = normalizeCode(code);
    if (!isCodeValid(clean)) return setProblem(MSG.codeFormat);
    return run(() => backend.join(user.uid, clean), MSG.codeWrong);
  };
  return html`<main class="center"><div class="narrow">
    <img class="center-logo" src="img/logo.webp" alt="SEMEX" width="122" height="90" />
    <form class="card" onSubmit=${submit} noValidate>
      <h1>Código de acceso</h1>
      <p>Escribe el código publicado en tu planta. Solo se pide una vez y confirma que trabajas aquí.</p>
      <${Field} label="Código" value=${code} onInput=${setCode} autocapitalize="characters" autocomplete="off" spellcheck="false" maxLength="30" />
      <${Problem}>${problem}<//>
      <button type="submit" class="button primary big" disabled=${busy}>${busy ? "Verificando..." : "Continuar"}</button>
    </form>
    ${!user.emailVerified && html`<${VerifyCard} user=${user} />`}
    <p class="small centered">Entraste como ${user.email}</p>
    <button type="button" class="button quiet" onClick=${backend.leave}>Usar otra cuenta</button>
  </div></main>`;
}

/** Sin correo verificado, las reglas no dan permisos de responsable (alguien podría registrar un correo ajeno). */
export function VerifyCard({ user }) {
  const [isSent, setSent] = useState(false);
  const { busy, problem, run, setProblem } = useAction();
  const send = async () => { if (await run(backend.sendVerification, "No se pudo enviar el correo. Espera unos minutos e inténtalo de nuevo.")) setSent(true); };
  const check = () => run(async () => {
    if (await backend.refreshSession()) location.reload();
    else setTimeout(() => setProblem("Aún no aparece verificado. Abre el enlace del correo y vuelve a tocar aquí."));
  });
  return html`<section class="card"><h2>¿Eres responsable de un área?</h2>
    <p>${isSent ? `Enviamos un enlace a ${user.email}. Ábrelo y después toca "Ya lo verifiqué". Revisa también el correo no deseado.` : "Verifica tu correo para administrar tu área. Si solo envías VOC, no hace falta."}</p>
    <${Problem}>${problem}<//>
    <div class="actions"><button type="button" class="button outline" disabled=${busy} onClick=${send}>${isSent ? "Enviar otra vez" : "Verificar mi correo"}</button>
      ${isSent && html`<button type="button" class="button primary" disabled=${busy} onClick=${check}>Ya lo verifiqué</button>`}</div></section>`;
}
