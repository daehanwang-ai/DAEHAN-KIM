// Ajustes: cuenta y, para Masters, código de acceso y administradores de área.
import { html, useState } from "../vendor/preact-htm.js";
import * as backend from "./backend.js";
import { AdminDialog } from "./editors.js";
import { isCodeValid, MSG, normalizeCode } from "./logic.js";
import { Await, ConfirmDialog, Field, Icon, Problem, toast, useAction, useLive } from "./ui.js";

export function SettingsScreen({ user, profile, activeChannels }) {
  return html`<div class="page narrow-page"><h1>Ajustes</h1>
    <section class="card account"><div><h2>${user.name || "Colaborador"}</h2><p>${user.email}</p><span class="badge role">${profile.title}</span></div>
      <button type="button" class="button outline" onClick=${backend.leave}><${Icon} name="logout" />Cerrar sesión</button></section>
    ${!user.emailVerified && html`<${VerifyCard} user=${user} />`}
    <${AnonymousCard} user=${user} />
    ${profile.isMaster && html`<${AccessCodeCard} user=${user} /><${AdminsCard} user=${user} channels=${activeChannels} />`}
    <section class="card"><h2>Tener SEMEX en tu teléfono</h2>
      <p><strong>iPhone:</strong> abre esta página en Safari, toca Compartir y elige "Agregar a inicio".</p>
      <p><strong>Android:</strong> abre el menú de Chrome y elige "Agregar a la pantalla principal".</p></section>
  </div>`;
}

/** Sin correo verificado, las reglas no dan permisos de responsable (alguien podría registrar un correo ajeno). */
function VerifyCard({ user }) {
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

function AnonymousCard({ user }) {
  const settings = useLive((data, error) => backend.watchSettings(user.uid, data, error), []);
  const { problem, run } = useAction();
  if (!settings.data) return null;
  return html`<section class="card"><label class="switch"><input type="checkbox" checked=${settings.data.defaultAnonymous}
      onChange=${(event) => run(() => backend.saveDefaultAnonymous(user.uid, event.target.checked))} />
    <span><strong>Enviar VOC como anónimo por defecto</strong><small>Activa el modo anónimo al abrir el formulario Nuevo VOC.</small></span></label>
    <${Problem}>${problem}<//></section>`;
}

function AccessCodeCard({ user }) {
  const current = useLive(backend.watchAccessCode, []);
  const [draft, setDraft] = useState("");
  const [question, setQuestion] = useState(null); // null | "cambiar" | "quitar"
  const { busy, problem, run, setProblem } = useAction();
  const code = normalizeCode(draft);
  const save = async () => {
    if (await run(() => backend.saveAccessCode(user.uid, code))) { setDraft(""); setQuestion(null); toast("Código de acceso actualizado."); }
  };
  const disable = async () => {
    if (await run(() => backend.disableAccessCode(user.uid))) { setQuestion(null); toast("El código de acceso quedó desactivado."); }
  };
  const submit = (event) => {
    event.preventDefault();
    if (!isCodeValid(code)) return setProblem(MSG.codeFormat);
    return current.data ? setQuestion("cambiar") : save();
  };
  return html`<section class="card"><h2>Código de acceso de empleados</h2>
    <${Await} of=${current}>${(active) => html`
      <p>${active ? html`Código actual: <strong>${active}</strong>` : "Sin código: cualquier persona con una cuenta puede entrar. Define uno antes de compartir SEMEX."}</p>
      <form onSubmit=${submit} noValidate><${Field} label=${active ? "Cambiar código" : "Código nuevo"} value=${draft} onInput=${(value) => { setDraft(value); setProblem(null); }} hint=${MSG.codeFormat} autocapitalize="characters" autocomplete="off" maxLength="30" />
        ${!question && html`<${Problem}>${problem}<//>`}
        <div class="actions"><button type="submit" class="button primary" disabled=${busy || code === ""}>${active ? "Cambiar código" : "Activar código"}</button>
          ${active && html`<button type="button" class="button quiet danger" onClick=${() => setQuestion("quitar")}>Quitar código (acceso abierto)</button>`}</div></form>`}<//>
    ${question === "cambiar" && html`<${ConfirmDialog} title="Cambiar código" confirm="Cambiar" busy=${busy} problem=${problem} onConfirm=${save} onClose=${() => setQuestion(null)}>
      Todos los empleados tendrán que escribir ${code} una vez para seguir usando SEMEX. Quien ya no trabaja aquí perderá el acceso.<//>`}
    ${question === "quitar" && html`<${ConfirmDialog} title="Quitar código" confirm="Quitar" busy=${busy} problem=${problem} onConfirm=${disable} onClose=${() => setQuestion(null)}>
      Cualquier persona con una cuenta podrá entrar y enviar VOC, aunque no trabaje en la empresa.<//>`}
  </section>`;
}

function AdminsCard({ user, channels }) {
  const admins = useLive(backend.watchAdmins, []);
  const [dialog, setDialog] = useState(null);
  const { busy, problem, run } = useAction();
  const nameOf = (id) => channels.find((channel) => channel.id === id)?.name ?? id;
  const close = () => setDialog(null);
  const remove = async () => { if (await run(() => backend.deleteAdmin(dialog.target.id), "No se pudo eliminar. Inténtalo de nuevo.")) { toast("Administrador eliminado."); close(); } };
  return html`<section class="card"><div class="section-head"><h2>Administradores de área</h2>
      <button type="button" class="button primary" onClick=${() => setDialog({ kind: "edit" })}><${Icon} name="add" />Agregar</button></div>
    <${Await} of=${admins}>${(rows) => (rows.length === 0
      ? html`<p class="muted">Aún no hay administradores. Agrega el correo del responsable de cada área para que reciba y responda sus VOC.</p>`
      : rows.map((admin) => html`<div key=${admin.id} class="admin"><div><strong>${admin.displayName}</strong>${!admin.active && html` <span class="badge">Desactivado</span>`}
          <p>${admin.email}</p><small>${admin.channelIds.map(nameOf).join(", ")}</small></div>
          <button type="button" class="icon-button" onClick=${() => setDialog({ kind: "edit", target: admin })}><${Icon} name="edit" label=${`Editar a ${admin.displayName}`} /></button>
          <button type="button" class="icon-button danger" onClick=${() => setDialog({ kind: "delete", target: admin })}><${Icon} name="delete" label=${`Eliminar a ${admin.displayName}`} /></button></div>`))}<//>
    ${dialog?.kind === "edit" && html`<${AdminDialog} user=${user} admin=${dialog.target} channels=${channels} onClose=${close} />`}
    ${dialog?.kind === "delete" && html`<${ConfirmDialog} title="Eliminar administrador" confirm="Eliminar" busy=${busy} problem=${problem} onConfirm=${remove} onClose=${close}>
      ¿Seguro que deseas quitar a ${dialog.target.displayName} (${dialog.target.email}) como administrador de área?<//>`}
  </section>`;
}
