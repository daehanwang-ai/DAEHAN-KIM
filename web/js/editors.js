// Formularios de los responsables: publicación, menú, aviso y administrador de área.
import { html, useState } from "../vendor/preact-htm.js";
import * as backend from "./backend.js";
import { currentMeal, dayKey, MEAL, validateAdmin, validateNotice, validatePost, MSG } from "./logic.js";
import { compress, POST_IMAGE_PX } from "./photo.js";
import { CheckChips, Chips, Dialog, Field, Icon, Photo, Problem, toast, useAction } from "./ui.js";

/** Estado de un formulario en un diálogo: valida, guarda, avisa y se cierra. */
function useEditor(initial, { validate, save, done, fallback, onClose }) {
  const [form, setForm] = useState(initial);
  const action = useAction();
  const set = (key) => (value) => { setForm({ ...form, [key]: value }); if (action.problem) action.setProblem(null); };
  const submit = async (event) => {
    event.preventDefault();
    const invalid = validate(form);
    if (invalid) return action.setProblem(invalid);
    if (await action.run(() => save(form), fallback)) { toast(done); onClose(); }
    return undefined;
  };
  return { form, set, submit, ...action };
}

const Footer = ({ busy, submit, working, onClose }) => html`<footer>
  <button type="button" class="button quiet" onClick=${onClose}>Cancelar</button>
  <button type="submit" class="button primary" disabled=${busy}>${busy ? working : submit}</button>
</footer>`;

const LinkField = ({ value, onInput }) => html`<${Field} label="Enlace a PDF o carpeta (opcional)" type="url" inputmode="url" value=${value} onInput=${onInput}
  maxLength="500" placeholder="https://drive.google.com/..." hint="En Drive: Compartir, Cualquier persona con el enlace, Copiar enlace." />`;

export function PostDialog({ user, channel, onClose }) {
  const [image, setImage] = useState(null);
  const [isPreparing, setPreparing] = useState(false);
  const { form, set, submit, busy, problem, setProblem } = useEditor({ title: "", body: "", linkUrl: "" }, {
    validate: (draft) => validatePost({ ...draft, hasImage: Boolean(image) }),
    save: (draft) => backend.publishPost(user, channel, draft, image),
    done: "Publicado para todos los colaboradores.",
    fallback: "No se pudo publicar. Inténtalo de nuevo.",
    onClose,
  });
  const chooseImage = async (event) => {
    const [file] = event.target.files;
    event.target.value = "";
    if (!file) return;
    setPreparing(true);
    setProblem(null);
    try { setImage(await compress(file, POST_IMAGE_PX)); } catch (error) { setProblem(error.message); }
    setPreparing(false);
  };
  return html`<${Dialog} title=${`Publicar en ${channel.name}`} onClose=${onClose}><form onSubmit=${submit} noValidate>
    <${Field} label="Título" value=${form.title} onInput=${set("title")} maxLength="100" placeholder="Ej. Menú de la semana" />
    ${image
      ? html`<div class="preview"><${Photo} image=${image} alt="Vista previa" /><button type="button" class="button outline" onClick=${() => setImage(null)}>Quitar imagen</button></div>`
      : html`<label class="button outline file"><${Icon} name="photo" />${isPreparing ? "Preparando imagen..." : "Agregar imagen (JPG o PNG)"}<input type="file" accept="image/*" disabled=${isPreparing} onChange=${chooseImage} /></label>`}
    <${LinkField} value=${form.linkUrl} onInput=${set("linkUrl")} />
    <${Field} label="Descripción (opcional)" multiline value=${form.body} onInput=${set("body")} maxLength="1000" />
    <${Problem}>${problem}<//>
    <${Footer} busy=${busy || isPreparing} submit="Publicar" working=${isPreparing ? "Preparando imagen..." : "Publicando..."} onClose=${onClose} />
  </form><//>`;
}

export function MenuDialog({ user, menu, now, onClose }) {
  const { form, set, submit, busy, problem } = useEditor({
    dateLabel: menu?.dateLabel ?? dayKey(now), mealType: menu?.mealType ?? currentMeal(now), mainDish: menu?.mainDish ?? "",
    subMenu1: menu?.subMenu1 ?? "", subMenu2: menu?.subMenu2 ?? "", sideDishes: menu?.sideDishes ?? "",
  }, {
    validate: (draft) => (draft.dateLabel === "" ? "Elige la fecha." : draft.mainDish.trim() === "" ? MSG.menuMain : null),
    save: (draft) => backend.saveMenu(user.uid, menu?.id, draft),
    done: "Menú guardado.",
    onClose,
  });
  return html`<${Dialog} title=${menu ? "Editar menú" : "Agregar menú"} onClose=${onClose}><form onSubmit=${submit} noValidate>
    <${Field} label="Fecha" type="date" value=${form.dateLabel} onInput=${set("dateLabel")} />
    <${Chips} label="Turno" options=${Object.entries(MEAL)} value=${form.mealType} onChange=${set("mealType")} />
    <${Field} label="Plato principal" value=${form.mainDish} onInput=${set("mainDish")} maxLength="80" />
    <${Field} label="Submenú 1 (opcional)" value=${form.subMenu1} onInput=${set("subMenu1")} maxLength="80" />
    <${Field} label="Submenú 2 (opcional)" value=${form.subMenu2} onInput=${set("subMenu2")} maxLength="80" />
    <${Field} label="Acompañamientos (opcional)" value=${form.sideDishes} onInput=${set("sideDishes")} maxLength="250" />
    <${Problem}>${problem}<//>
    <${Footer} busy=${busy} submit="Guardar" working="Guardando..." onClose=${onClose} />
  </form><//>`;
}

const toggle = (list, item) => (list.includes(item) ? list.filter((other) => other !== item) : [...list, item]);
const names = (channels) => channels.map((channel) => [channel.id, channel.name]);

export function NoticeDialog({ user, channels, onClose }) {
  const { form, set, submit, busy, problem } = useEditor({ areas: [], title: "", body: "", linkUrl: "" }, {
    validate: (draft) => validateNotice({ ...draft, areaCount: draft.areas.length }),
    save: (draft) => backend.publishNotice(user, channels.filter((channel) => draft.areas.includes(channel.id)), draft),
    done: "Aviso enviado a los responsables.",
    fallback: "No se pudo enviar el aviso completo. Revisa en la lista qué áreas lo recibieron.",
    onClose,
  });
  const isAll = form.areas.length === channels.length;
  return html`<${Dialog} title="Nuevo aviso" onClose=${onClose}><form onSubmit=${submit} noValidate>
    <p class="label">¿Para qué áreas?</p>
    <${CheckChips} label="Áreas" options=${[["*", "Todas"], ...names(channels)]} selected=${isAll ? ["*", ...form.areas] : form.areas}
      onToggle=${(id) => set("areas")(id !== "*" ? toggle(form.areas, id) : isAll ? [] : channels.map((channel) => channel.id))} />
    <${Field} label="Título" value=${form.title} onInput=${set("title")} maxLength="100" />
    <${Field} label="Mensaje" multiline value=${form.body} onInput=${set("body")} maxLength="2000" />
    <${LinkField} value=${form.linkUrl} onInput=${set("linkUrl")} />
    <${Problem}>${problem}<//>
    <${Footer} busy=${busy} submit="Enviar aviso" working="Enviando..." onClose=${onClose} />
  </form><//>`;
}

export function AdminDialog({ user, admin, channels, onClose }) {
  const { form, set, submit, busy, problem } = useEditor({
    email: admin?.email ?? "", displayName: admin?.displayName ?? "", channelIds: admin?.channelIds ?? [], active: admin?.active ?? true,
  }, {
    validate: validateAdmin,
    save: (draft) => backend.saveAdmin(user.uid, draft, !admin),
    done: "Administrador guardado.",
    fallback: "No se pudo guardar. Comprueba que ese correo no sea de un Master.",
    onClose,
  });
  return html`<${Dialog} title=${admin ? "Editar administrador de área" : "Agregar administrador de área"} onClose=${onClose}><form onSubmit=${submit} noValidate>
    <${Field} label="Correo con el que inicia sesión" type="email" value=${form.email} onInput=${set("email")} disabled=${Boolean(admin)} maxLength="120" autocapitalize="none" />
    <${Field} label="Nombre" value=${form.displayName} onInput=${set("displayName")} maxLength="60" />
    <p class="label">Áreas a su cargo</p>
    <${CheckChips} label="Áreas a su cargo" options=${names(channels)} selected=${form.channelIds} onToggle=${(id) => set("channelIds")(toggle(form.channelIds, id))} />
    <label class="switch"><input type="checkbox" checked=${form.active} onChange=${(event) => set("active")(event.target.checked)} /><span><strong>Acceso activo</strong></span></label>
    <${Problem}>${problem}<//>
    <${Footer} busy=${busy} submit="Guardar" working="Guardando..." onClose=${onClose} />
  </form><//>`;
}
