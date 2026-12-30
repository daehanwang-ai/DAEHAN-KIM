// Cómo va un VOC: enviado, leído, en proceso y resuelto. Lo usan la página del área, Mi cuenta y la ventana de aviso.
import { html } from "./html.js";
import { dayTitle, tilesOf } from "./logic.js";
import { areaOf, useStore } from "./store.js";

const STEPS = ["Enviado", "Leído", "En proceso", "Resuelto"];
const stageOf = ({ status, seenAt }) => (status === "done" ? 3 : status === "progress" ? 2 : seenAt ? 1 : 0);
export const VocSteps = ({ voc }) => { const stage = stageOf(voc); return html`<ol class="steps-line">${STEPS.map((step, i) => html`<li key=${step} class=${i <= stage ? "on" : ""} aria-current=${i === stage ? "step" : undefined}>${step}</li>`)}</ol>`; };
export const DueDate = ({ voc }) => { const { today } = useStore(); return voc.status === "progress" && voc.due ? html`<p><strong>Fecha estimada: ${dayTitle(voc.due, today).toLowerCase()}</strong></p>` : null; };
const NEWS = ["VOC enviado", "Ya leyeron tu VOC", "Tu VOC está en proceso", "Tu VOC quedó resuelto"];
const ASKED = ["Solicitud enviada", "Ya leyeron tu solicitud", "Tu solicitud está en proceso", "Tu solicitud quedó resuelta"];
/** Lo que se pide por zona o por servicio es una solicitud; lo demás, un VOC. */
export const isAsk = (area) => tilesOf(areaOf(area)).length > 0;
export const newsOf = (voc) => (isAsk(voc.area) ? ASKED : NEWS)[stageOf(voc)];
