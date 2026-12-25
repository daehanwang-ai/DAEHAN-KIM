// Entrada de los empleados: número y la contraseña que asigna Servicios Generales. Una sola vez por teléfono.
import { html, useState } from "../vendor/preact-htm.js";
import { api } from "./api.js";
import { cleanNumber, isNumber } from "./logic.js";
import { entered, useStore } from "./store.js";
import { Field, ProblemText, useAction } from "./ui.js";

export function Login() {
  const { ended } = useStore();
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
    navigator.storage?.persist?.().catch(() => {}); // pide al navegador que no borre la sesión para liberar espacio
    return entered();
  };
  return html`<div class="page login"><div class="welcome"><h1>Entra a SEMEX</h1><p>Usa tu número de empleado y la contraseña que te dio Servicios Generales. Solo se pide una vez en este teléfono.</p></div>
    <form class="card stack" onSubmit=${enter} novalidate>
      <${Field} label="Número de empleado" name="username" value=${number} max=${20} autocomplete="username" autocapitalize="characters" spellcheck=${false} onInput=${setNumber} />
      <${Field} label="Contraseña" name="password" type=${isVisible ? "text" : "password"} value=${password} autocomplete="current-password" autocapitalize="none" spellcheck=${false} onInput=${setPassword} />
      <label class="check"><input type="checkbox" checked=${isVisible} onChange=${() => setVisible(!isVisible)} />Mostrar contraseña</label>
      <${ProblemText}>${problem ?? (ended && "Tu acceso cambió. Entra de nuevo o pide ayuda en Servicios Generales.")}<//>
      <button class="button" disabled=${busy}>${busy ? "Entrando" : "Entrar"}</button>
    </form>
    <p class="hint">Si olvidaste tu contraseña, pídela en Servicios Generales.</p></div>`;
}
