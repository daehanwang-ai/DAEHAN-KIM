// Gráficas del tablero, hechas con HTML y CSS para que el texto se lea igual en teléfono y computadora.
import { html, useState } from "./html.js";
import { hoursTitle, oneDecimal, STAR_WORDS, summarize } from "./logic.js";
import { Icon } from "./ui.js";

const people = (count) => `${count} ${count === 1 ? "calificación" : "calificaciones"}`;

/** Promedio por día o por mes. [rows]: { title, short, counts (null si aún no llega) }. Tocar una columna muestra su dato. */
export function AverageChart({ rows, title }) {
  const [chosen, setChosen] = useState(null);
  const points = rows.map((row) => ({ ...row, ...(row.counts ? summarize(row.counts) : { total: 0, average: null }) }));
  const isDense = rows.length > 12;
  const point = chosen === null ? null : points[chosen];
  const focused = chosen ?? 0;
  const move = (event) => { // con Tab se llega a la gráfica una sola vez; dentro, se recorre con las flechas
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (step) event.currentTarget.querySelectorAll("button")[focused + step]?.focus();
  };
  return html`<figure class="chart"><figcaption><h2>${title}</h2><p class="readout" aria-hidden="true">${point ? `${point.title}: ${point.average === null ? "sin calificaciones" : `${oneDecimal(point.average)} de 5, ${people(point.total)}`}` : "Toca una columna para ver su detalle."}</p></figcaption>
    <div class=${`columns ${isDense ? "dense" : rows.length === 12 ? "months" : ""}`} role="group" aria-label=${title} onKeyDown=${move}>
      <div class="grid" aria-hidden="true">${[5, 4, 3, 2, 1].map((n) => html`<span key=${n} style=${{ bottom: `${n * 20}%` }}>${n}</span>`)}</div>
      ${points.map((row, i) => html`<button type="button" key=${row.title} class=${`column ${i === chosen ? "chosen" : ""}`} tabindex=${i === focused ? "0" : "-1"}
        onClick=${() => setChosen(i)} onPointerEnter=${() => setChosen(i)} onFocus=${() => setChosen(i)}>
        <span class="hidden">${row.title}: ${row.average === null ? "sin calificaciones" : `${oneDecimal(row.average)} de 5, ${people(row.total)}`}</span>
        <span class="plot" aria-hidden="true"><span class="bar" style=${{ height: `${(row.average ?? 0) * 20}%` }}>${!isDense && row.average !== null && html`<b>${oneDecimal(row.average)}</b>`}</span></span>
        <small aria-hidden="true">${!isDense || i === 0 || (i + 1) % 5 === 0 ? row.short : ""}</small></button>`)}
    </div>
    <details class="table-view"><summary>Ver como tabla</summary><table><thead><tr><th>Periodo</th><th>Promedio</th><th>Calificaciones</th></tr></thead>
      <tbody>${points.filter((row) => row.counts).map((row) => html`<tr key=${row.title}><td>${row.title}</td><td>${oneDecimal(row.average)}</td><td>${row.total}</td></tr>`)}</tbody></table></details>
  </figure>`;
}

export function Distribution({ counts }) {
  const { total } = summarize(counts);
  return html`<figure class="chart"><figcaption><h2>Cuántas estrellas</h2></figcaption><dl class="bars">${[5, 4, 3, 2, 1].map((star) => {
    const count = counts[star - 1];
    const share = total ? count / total : 0;
    return html`<div key=${star}><dt aria-label=${`${star} estrellas, ${STAR_WORDS[star]}`}>${star}<${Icon} name="star" /></dt><dd><span class="track"><span class="bar" style=${{ width: `${share * 100}%` }}></span></span><span class="value">${count} (${Math.round(share * 100)} %)</span></dd></div>`;
  })}</dl></figure>`;
}

/** Promedio por comida, por menú o por viaje. [rows]: { label, counts }. */
export const OptionBars = ({ title, rows }) => html`<figure class="chart"><figcaption><h2>${title}</h2></figcaption><dl class="bars">${rows.map(({ label, counts }) => {
  const { total, average } = summarize(counts);
  return html`<div key=${label}><dt class="long">${label}</dt><dd><span class="track"><span class="bar" style=${{ width: `${(average ?? 0) * 20}%` }}></span></span><span class="value">${oneDecimal(average)} (${total})</span></dd></div>`;
})}</dl></figure>`;

/** Cuántos hay de cada cosa. [rows]: { label, count, note }. [top]: la barra completa, si varias gráficas se comparan entre sí. [isWritten]: los nombres los escribió una persona y no se traducen. */
export function CountBars({ rows, top = Math.max(1, ...rows.map(({ count }) => count)), isWritten, empty = "Sin registros en este periodo" }) {
  if (!rows.length) return html`<p class="hint">${empty}</p>`;
  return html`<dl class="bars wide">${rows.map(({ label, count, note }) => html`<div key=${label}><dt class=${`long ${isWritten ? "text" : ""}`}>${label}</dt><dd><span class="track"><span class="bar" style=${{ width: `${(count / top) * 100}%` }}></span></span><span class="value"><strong>${count}</strong>${note && html` (<span>${note}</span>)`}</span></dd></div>`)}</dl>`;
}

/** Lo que falló contra lo que gustó. [rows]: { label, bad, good }. */
export function Opposites({ rows }) {
  const top = Math.max(1, ...rows.flatMap(({ bad, good }) => [bad, good]));
  const size = (count) => `calc((100% - 3em) * ${count / top})`; // 3em: lugar para el número junto a la barra
  return html`<figure class="chart"><figcaption><h2>Motivos que eligieron</h2><p class="legend"><span><i class="bad"></i>Qué falló (1 a 3 estrellas)</span><span><i class="good"></i>Qué gustó (4 y 5)</span></p></figcaption>
    <dl class="opposites">${rows.map(({ label, bad, good }) => html`<div key=${label}><dt>${label}</dt><dd><span class="half left"><span class="value">${bad}</span><span class="bar bad" style=${{ width: size(bad) }}></span></span><span class="half"><span class="bar good" style=${{ width: size(good) }}></span><span class="value">${good}</span></span></dd></div>`)}</dl></figure>`;
}

export function Tile({ label, value, note, tone = "", children }) {
  return html`<div class=${`stat ${tone}`}><p class="stat-label">${label}</p><p class="stat-value">${value}${children}</p>${note && html`<p class="hint">${note}</p>`}</div>`;
}
export const Change = ({ now, before }) => {
  if (now === null || before === null) return "Sin dato anterior para comparar";
  const gap = Number((now - before).toFixed(1));
  return gap === 0 ? "Igual que el periodo anterior" : `${gap > 0 ? "▲" : "▼"} ${Math.abs(gap).toFixed(1)} contra el periodo anterior`;
};
export const hours = hoursTitle;
