// Quién participa: número de empleado y NIP, una sola vez por teléfono.
import { html, useState } from "../vendor/preact-htm.js";
import { api } from "./api.js";
import { cleanCode, cleanNumber, isCode, isEasyNip, isNip, isNumber } from "./logic.js";
import { loadMine } from "./store.js";
import { Field, Icon, ProblemText, useAction } from "./ui.js";

export function Identity({ onReady }) {
  const [step, setStep] = useState("number"); // number, new (elige NIP) o known (escribe su NIP)
  const [number, setNumber] = useState("");
  const [nip, setNip] = useState("");
  const [code, setCode] = useState(api.savedCode());
  const [needsCode, setNeedsCode] = useState(!api.savedCode());
  const { busy, problem, run, setProblem } = useAction();
  const clean = cleanNumber(number);

  const findNumber = (event) => {
    event.preventDefault();
    if (!isNumber(clean)) return setProblem("Escribe tu número de empleado, como aparece en tu gafete.");
    return run(async () => setStep((await api.isRegistered(clean)) ? "known" : "new"));
  };
  const enter = async (event) => {
    event.preventDefault();
    if (!isNip(nip)) return setProblem("El NIP tiene 6 dígitos.");
    if (step === "new" && isEasyNip(nip)) return setProblem("Ese NIP es fácil de adivinar. Elige otro.");
    if (step === "new" && !isCode(cleanCode(code))) return setProblem("Escribe el código que viene debajo del QR de la planta.");
    const error = await run(() => (step === "known" ? api.signIn(clean, nip) : api.register(clean, nip, cleanCode(code))));
    if (!error) {
      if (step === "new") api.saveCode(cleanCode(code));
      await loadMine();
      return onReady();
    }
    if (error.code === "code") setNeedsCode(true);
    if (error.code === "taken") setStep("known");
    return undefined;
  };

  if (step === "number") return html`<form class="stack" onSubmit=${findNumber} novalidate>
    <p>Para que cada persona opine una sola vez al día, identifícate con tu número de empleado. Solo se pide una vez en este teléfono.</p>
    <${Field} label="Número de empleado" value=${number} max=${20} autocomplete="username" autocapitalize="characters" autofocus onInput=${setNumber} />
    <p class="note"><${Icon} name="lock" /><span>El proveedor no ve tu número en ningún envío.</span></p>
    <${ProblemText}>${problem}<//>
    <button class="button" disabled=${busy}>${busy ? "Buscando" : "Continuar"}</button>
  </form>`;

  return html`<form class="stack" onSubmit=${enter} novalidate>
    <p>${step === "known" ? html`Ya conocemos el número <strong>${clean}</strong>. Escribe tu NIP para continuar.` : html`Es la primera vez del número <strong>${clean}</strong>. Elige un NIP de 6 dígitos que solo tú conozcas.`}</p>
    <${Field} label=${step === "known" ? "Tu NIP" : "NIP nuevo"} value=${nip} inputmode="numeric" pattern="[0-9]*" maxlength="6" autofocus
      autocomplete=${step === "known" ? "current-password" : "new-password"} type=${step === "known" ? "password" : "text"}
      hint=${step === "known" ? "Si lo olvidaste, pide en Servicios Generales que liberen tu número." : "Recuérdalo: con tu número y tu NIP recuperas tu historial en otro teléfono."}
      onInput=${(text) => setNip(text.replace(/\D/g, "").slice(0, 6))} />
    ${step === "new" && needsCode && html`<${Field} label="Código de la planta" hint="Viene escrito debajo del código QR." value=${code} max=${12} autocapitalize="characters" autocomplete="off" onInput=${setCode} />`}
    <${ProblemText}>${problem}<//>
    <button class="button" disabled=${busy}>${busy ? "Comprobando" : step === "known" ? "Entrar" : "Guardar y continuar"}</button>
    <button type="button" class="link" onClick=${() => { setStep("number"); setNip(""); setProblem(null); }}>Usar otro número</button>
  </form>`;
}
