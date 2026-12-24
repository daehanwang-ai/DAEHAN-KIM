// Pantallas de los responsables: bandeja y dashboard.
import { html, useEffect, useRef, useState } from "../vendor/preact-htm.js";
import * as backend from "./backend.js";
import { BackLink, Kpis, ReplyCard, TicketSummary } from "./employee.js";
import { NoticeDialog } from "./editors.js";
import {
  areaSummary, canChangeStatus, dashboard, filterTickets, folio, groupNotices, isOpen, isUnanswered, REPLY_TEMPLATES, shortDate, STATUS,
  validateReply,
} from "./logic.js";
import {
  Await, Chips, ConfirmDialog, DocumentLink, Empty, Field, Icon, Loading, Problem, StatusBadge, toast, UrgencyBadge, useAction, useLive,
} from "./ui.js";

const ALL = "*";

// ---------------------------------------------------------------- Bandeja
export function InboxScreen({ id, user, profile, tickets, managed, activeChannels }) {
  const areaFromLink = id?.startsWith("area:") ? id.slice(5) : null;
  const [filter, setFilter] = useState({ query: "", channelId: areaFromLink, state: "all", criticalOnly: false });
  const change = (part) => setFilter({ ...filter, ...part });
  const myChannels = activeChannels.filter((channel) => profile.isMaster || profile.channelIds.includes(channel.id));
  const visible = filterTickets(managed, filter);
  const inArea = filterTickets(managed, { channelId: filter.channelId });
  const selected = areaFromLink ? null : managed.find((ticket) => ticket.id === id);

  return html`<div class=${`inbox ${selected ? "has-selection" : ""}`}>
    <section class="inbox-list">
      <h1>Bandeja</h1>
      <${Field} label="Buscar" type="search" value=${filter.query} onInput=${(query) => change({ query })} placeholder="Título, detalle, folio o nombre" />
      ${myChannels.length > 1 && html`<${Chips} label="Área" value=${filter.channelId ?? ALL} onChange=${(key) => change({ channelId: key === ALL ? null : key })}
        options=${[[ALL, "Todas las áreas"], ...myChannels.map((channel) => [channel.id, channel.name])]} />`}
      <${Chips} label="Estado" value=${filter.state} onChange=${(state) => change({ state })} options=${[
        ["all", `Todos (${inArea.length})`],
        ["unanswered", `Sin responder (${inArea.filter(isUnanswered).length})`],
        ["pending", `Pendientes (${inArea.filter(isOpen).length})`],
        ["resolved", `Resueltos (${inArea.filter((ticket) => !isOpen(ticket)).length})`],
      ]} />
      <label class="switch"><input type="checkbox" checked=${filter.criticalOnly} onChange=${(event) => change({ criticalOnly: event.target.checked })} /><span>Solo críticos</span></label>
      <${Await} of=${tickets}>${() => (visible.length === 0
        ? html`<${Empty} title=${managed.length === 0 ? "Todavía no hay VOC en tus áreas." : "No hay VOC que coincidan con los filtros."} />`
        : html`<div class="stack">${visible.slice(0, 200).map((ticket) => html`
          <a key=${ticket.id} class="row ticket-row" href=${`#/bandeja/${ticket.id}`} aria-current=${ticket.id === id ? "true" : undefined}>
            <span><strong>${ticket.title}</strong><small>${ticket.channelName}, ${ticket.subCategory}</small>
              <small>${folio(ticket.id)}, ${shortDate(ticket.createdAt)}, ${ticket.anonymousRequested ? "Anónimo" : ticket.authorName}</small></span>
            <span class="badges">${isUnanswered(ticket) && html`<span class="badge new">Sin responder</span>`}<${UrgencyBadge} urgency=${ticket.urgency} /><${StatusBadge} status=${ticket.status} /></span>
          </a>`)}</div>
          ${visible.length > 200 && html`<p class="muted">Se muestran los 200 más recientes. Usa la búsqueda para ver los anteriores.</p>`}`)}<//>
    </section>
    <section class="inbox-detail">
      ${selected ? html`<${TicketAdmin} key=${selected.id} user=${user} profile=${profile} ticket=${selected} />`
        : id && !areaFromLink && tickets.loading ? html`<${Loading} />`
        : html`<${Empty} title="Elige un VOC de la lista para leerlo y responder." />`}
    </section>
  </div>`;
}

function TicketAdmin({ user, profile, ticket }) {
  const [draft, setDraft] = useState("");
  const [target, setTarget] = useState(null);
  const status = useAction();
  const answer = useAction();
  const removal = useAction();
  const comments = useLive((data, error) => backend.watchComments(ticket.id, data, error), [ticket.id]);
  const canChange = canChangeStatus(profile, ticket);

  const changeStatus = async (next) => {
    if (next !== ticket.status && await status.run(() => backend.setStatus(ticket.id, next), "No se pudo cambiar el estado.")) toast(`Estado: ${STATUS[next]}.`);
  };
  const send = async (resolveAfter) => {
    const invalid = validateReply(draft);
    if (invalid) return answer.setProblem(invalid);
    if (await answer.run(() => backend.reply(user, profile, ticket, draft, resolveAfter), "No se pudo enviar la respuesta. Inténtalo de nuevo.")) {
      setDraft("");
      toast(resolveAfter ? "Respuesta enviada y VOC resuelto." : "Respuesta enviada.");
    }
    return undefined;
  };
  const remove = async () => {
    if (await removal.run(() => backend.deleteReply(ticket.id, target.id), "No se pudo eliminar. Inténtalo de nuevo.")) { toast("Respuesta eliminada."); setTarget(null); }
  };

  return html`<${BackLink} href="#/bandeja">Bandeja<//>
    <${TicketSummary} ticket=${ticket} showAuthor />
    <section class="card"><h2>Estado del VOC</h2>
      ${canChange
        ? html`<${Chips} label="Estado del VOC" options=${Object.entries(STATUS)} value=${ticket.status} onChange=${changeStatus} />`
        : html`<p class="muted">Resuelto. Solo un Master puede reabrirlo.</p>`}
      <${Problem}>${status.problem}<//>
    </section>
    <section><h2>Respuestas al colaborador</h2>
      <${Await} of=${comments}>${(list) => (list.length === 0
        ? html`<p class="muted">Todavía no se ha enviado una respuesta a este VOC.</p>`
        : list.map((comment) => html`<${ReplyCard} key=${comment.id} comment=${comment}
          onDelete=${(profile.isMaster || comment.userId === user.uid) && (() => setTarget(comment))} />`))}<//>
    </section>
    <section class="card"><h2>Responder</h2>
      <div class="chips" role="group" aria-label="Plantillas rápidas">${REPLY_TEMPLATES.map(([label, text]) => html`
        <button type="button" key=${label} class="chip" onClick=${() => { setDraft(text); answer.setProblem(null); }}>${label}</button>`)}</div>
      <${Field} label="Escribe la respuesta" multiline value=${draft} onInput=${setDraft} maxLength="1000" counter="1000" hint="Solo la ve el autor del VOC. " />
      <${Problem}>${answer.problem}<//>
      <div class="actions">
        <button type="button" class="button primary" disabled=${answer.busy} onClick=${() => send(false)}>${answer.busy ? "Enviando..." : "Responder"}</button>
        ${isOpen(ticket) && html`<button type="button" class="button outline" disabled=${answer.busy} onClick=${() => send(true)}>Responder y resolver</button>`}
      </div>
    </section>
    ${target && html`<${ConfirmDialog} title="Eliminar respuesta" confirm="Eliminar" busy=${removal.busy} problem=${removal.problem} onConfirm=${remove} onClose=${() => setTarget(null)}>
      El colaborador dejará de verla.<//>`}`;
}

// ---------------------------------------------------------------- Dashboard
const decimal = (value, unit = "") => (value === null ? "Sin datos" : `${value.toFixed(1)}${unit}`);

export function DashboardScreen({ user, profile, now, tickets, managed, menus, notices, activeChannels, noticesSeenAt, markNoticesSeen }) {
  const [channelId, setChannelId] = useState(null);
  const myChannels = activeChannels.filter((channel) => profile.isMaster || profile.channelIds.includes(channel.id));
  const onlyArea = myChannels.length === 1 ? myChannels[0].id : null;
  const data = dashboard({ tickets: managed, menus: menus.data ?? [], channelId: channelId ?? onlyArea, now });

  return html`<div class="page"><h1>Dashboard</h1>
    <${NoticesCard} user=${user} profile=${profile} notices=${notices} channels=${activeChannels} seenAt=${noticesSeenAt} onSeen=${markNoticesSeen} />
    ${myChannels.length > 1 && html`<${Chips} label="Área" value=${channelId ?? ALL} onChange=${(key) => setChannelId(key === ALL ? null : key)}
      options=${[[ALL, "Todas las áreas"], ...myChannels.map((channel) => [channel.id, channel.name])]} />`}
    <${Await} of=${tickets}>${() => html`
      <section class="card"><h2>Últimas 8 semanas</h2>
        <${Kpis} items=${[
          ["VOC del periodo", data.periodTotal, `${data.periodResolved} resueltos (${data.resolvedPercent}%)`],
          ["Sin responder", data.unanswered, `${data.unansweredOver48h} de más de 48 h`],
          ["1ª respuesta", decimal(data.avgFirstReplyHours, " h"), "promedio"],
          ["Críticos abiertos", data.openCritical],
          ["Menús", decimal(data.menuAverage), "calificación de platillos"],
          ["Servicio", decimal(data.vocAverage), "calificación en VOC"],
        ]} />
        <${WeeklyChart} weeks=${data.weeks} />
      </section>
      ${myChannels.length > 1 && !channelId && html`<section class="card"><h2>Resumen por área</h2>
        <div class="table-scroll"><table><thead><tr><th>Área</th><th>Total</th><th>Pendientes</th><th>Sin responder</th><th>1ª respuesta</th></tr></thead>
          <tbody>${areaSummary(managed, myChannels).map((row) => html`<tr key=${row.id}><th scope="row">${row.name}</th><td>${row.total}</td><td>${row.open}</td><td>${row.unanswered}</td><td>${decimal(row.avgFirstReplyHours, " h")}</td></tr>`)}</tbody></table></div>
      </section>`}`}<//>
  </div>`;
}

function WeeklyChart({ weeks }) {
  const top = Math.max(1, ...weeks.map((week) => week.total));
  const size = (count) => ({ height: `${Math.round((count / top) * 110)}px` });
  return html`<figure class="chart"><figcaption>VOC recibidos por semana
      <span class="legend"><i class="resolved"></i>Resueltos <i class="open"></i>Pendientes</span></figcaption>
    <div class="columns" aria-hidden="true">${weeks.map((week) => html`
      <div key=${week.start} class="column" title=${`${week.label}: ${week.total} recibidos, ${week.resolved} resueltos`}>
        <span class="bar"><b>${week.total || ""}</b>${week.total > week.resolved && html`<i class="open" style=${size(week.total - week.resolved)}></i>`}${week.resolved > 0 && html`<i class="resolved" style=${size(week.resolved)}></i>`}</span>
        <span class="tick">${week.label}</span></div>`)}</div>
    <details><summary>Ver tabla</summary><table><thead><tr><th>Semana del</th><th>Recibidos</th><th>Resueltos</th></tr></thead>
      <tbody>${weeks.map((week) => html`<tr key=${week.start}><th scope="row">${week.label}</th><td>${week.total}</td><td>${week.resolved}</td></tr>`)}</tbody></table></details>
  </figure>`;
}

function NoticesCard({ user, profile, notices, channels, seenAt, onSeen }) {
  const seenOnOpen = useRef(seenAt); // "Nuevo" se mantiene durante esta visita
  const [dialog, setDialog] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const { busy, problem, run } = useAction();
  const latest = Math.max(0, ...(notices.data ?? []).map((notice) => notice.createdAt));
  useEffect(() => { if (latest > seenAt) onSeen(latest); }, [latest]);
  const remove = async () => {
    if (await run(() => backend.deleteNotices(dialog.target.ids), "No se pudo eliminar. Inténtalo de nuevo.")) { toast("Aviso eliminado."); setDialog(null); }
  };

  return html`<section class="card notices">
    <div class="section-head"><h2><${Icon} name="notice" />${profile.isMaster ? "Avisos a las áreas" : "Avisos de Administración"}</h2>
      ${profile.isMaster && html`<button type="button" class="button primary" onClick=${() => setDialog({ kind: "new" })}>Nuevo aviso</button>`}</div>
    <${Await} of=${notices}>${(rows) => {
      const groups = groupNotices(rows);
      return groups.length === 0
        ? html`<p class="muted">${profile.isMaster ? "Envía un aviso a los responsables de una o varias áreas. Lo verán aquí, en su Dashboard." : "No tienes avisos por ahora."}</p>`
        : html`${(showAll ? groups : groups.slice(0, 3)).map((notice) => html`<article key=${notice.groupId} class="notice">
            <div class="section-head"><h3>${notice.title}</h3>
              ${!profile.isMaster && notice.createdAt > seenOnOpen.current && html`<span class="badge new">Nuevo</span>`}
              ${profile.isMaster && html`<button type="button" class="icon-button danger" onClick=${() => setDialog({ kind: "delete", target: notice })}><${Icon} name="delete" label="Eliminar aviso" /></button>`}</div>
            <p class="text">${notice.body}</p>
            <small>${shortDate(notice.createdAt)}, ${notice.authorName}${(profile.isMaster || notice.channelNames.length > 1) && `. Para: ${notice.channelNames.join(", ")}`}</small>
            <${DocumentLink} url=${notice.linkUrl} />
          </article>`)}
          ${groups.length > 3 && html`<button type="button" class="button quiet" onClick=${() => setShowAll(!showAll)}>${showAll ? "Ver menos" : `Ver todos (${groups.length})`}</button>`}`;
    }}<//>
    ${dialog?.kind === "new" && html`<${NoticeDialog} user=${user} channels=${channels} onClose=${() => setDialog(null)} />`}
    ${dialog?.kind === "delete" && html`<${ConfirmDialog} title="Eliminar aviso" confirm="Eliminar" busy=${busy} problem=${problem} onConfirm=${remove} onClose=${() => setDialog(null)}>
      ¿Eliminar "${dialog.target.title}"? Dejará de verse en: ${dialog.target.channelNames.join(", ")}.<//>`}
  </section>`;
}
