// Editor de paradas: la misma línea que ve el empleado, con la hora y el nombre editables.
import { html, useEffect, useRef } from "../vendor/preact-htm.js";
import { cleanTime, LIMITS, readStops } from "./logic.js";
import { Icon } from "./ui.js";

let lastKey = 0;
export const newRow = ({ time = "", name = "" } = {}) => ({ key: ++lastKey, time, name });
const isEmpty = ({ time, name }) => !time.trim() && !name.trim();

/** [rows]: { key, time, name }. [wrong]: { key, field, text } del renglón que falta corregir. */
export function StopsEditor({ rows, wrong, onChange }) {
  const list = useRef(null);
  const next = useRef(null); // renglón nuevo que recibe el cursor en cuanto se dibuja
  const inputOf = ({ key, field }) => list.current.querySelector(`[data-stop="${key}-${field}"]`);
  useEffect(() => {
    if (!wrong?.key) return;
    inputOf(wrong).scrollIntoView({ block: "center" });
    inputOf(wrong).focus({ preventScroll: true });
  }, [wrong]);

  const edit = (key, part) => onChange(rows.map((row) => (row.key === key ? { ...row, ...part } : row)));
  const add = () => {
    const row = newRow();
    next.current = row.key;
    onChange([...rows, row]);
  };
  const remove = (event, key) => { // el cursor pasa al mismo botón de la parada de junto, para no perder el lugar
    const row = event.currentTarget.closest("li");
    (row.nextElementSibling ?? row.previousElementSibling)?.querySelector("button").focus();
    onChange(rows.filter((other) => other.key !== key));
  };
  /** Dos columnas o varias líneas entran como paradas a partir de este renglón; una sola palabra se pega normal. */
  const paste = (event, i) => {
    const text = event.clipboardData?.getData("text") ?? "";
    if (!/[\t\n]/.test(text.trim())) return;
    event.preventDefault();
    const added = readStops(text).map(newRow);
    onChange([...rows.slice(0, isEmpty(rows[i]) ? i : i + 1), ...added, ...rows.slice(i + 1).filter((row) => !isEmpty(row))]);
  };
  /** Enter pasa a la siguiente parada, o agrega una al final: así se capturan rutas completas sin soltar el teclado. */
  const advance = (event, i) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (i === rows.length - 1) add(); else inputOf({ key: rows[i + 1].key, field: "time" }).focus();
  };

  return html`<fieldset class="choices stops"><legend>Paradas y hora de llegada</legend>
    <ol class="line editable" ref=${list}>${rows.map((row, i) => {
      const field = (name, label, extra) => {
        const isWrong = wrong?.key === row.key && wrong.field === name;
        return html`<input type="text" class=${`stop-${name}`} data-stop=${`${row.key}-${name}`} aria-label=${`${label} ${i + 1}`} value=${row[name]} autocomplete="off"
          aria-invalid=${isWrong ? "true" : undefined} aria-describedby=${isWrong ? `parada-${row.key}` : undefined}
          onInput=${(event) => edit(row.key, { [name]: event.target.value })} onPaste=${(event) => paste(event, i)} onKeyDown=${(event) => advance(event, i)} ...${extra} />`;
      };
      return html`<li key=${row.key}>
        ${field("time", "Hora de la parada", {
          inputmode: "numeric", placeholder: "06:10", maxLength: 12, onFocus: (event) => event.target.select(),
          onBlur: () => { const time = cleanTime(row.time); if (time && time !== row.time) edit(row.key, { time }); },
          ref: (input) => { if (input && next.current === row.key) { next.current = null; input.focus(); } },
        })}
        ${field("name", "Nombre de la parada", { placeholder: "Nombre de la parada", maxLength: LIMITS.stop })}
        <button type="button" class="icon-button" onClick=${(event) => remove(event, row.key)}><${Icon} name="close" label=${`Quitar la parada ${i + 1}`} /></button>
        ${wrong?.key === row.key && html`<p class="stop-wrong" role="alert" id=${`parada-${row.key}`}>${wrong.text}</p>`}</li>`;
    })}</ol>
    <button type="button" class="button outline" onClick=${add}><${Icon} name="add" />Agregar parada</button>
    <p class="hint">Se ordenan por hora al guardar. También puedes pegar las dos columnas de Excel en cualquier renglón.</p></fieldset>`;
}
