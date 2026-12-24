// Sesión, navegación y datos compartidos por las pantallas.
import { html, useEffect, useMemo, useState } from "../vendor/preact-htm.js";
import * as backend from "./backend.js";
import { AuthScreen, CodeScreen } from "./access.js";
import { AreaScreen, ComposerScreen, HomeScreen, MyTicketScreen, RepliesScreen } from "./employee.js";
import { DashboardScreen, InboxScreen } from "./manager.js";
import { SettingsScreen } from "./settings.js";
import { addDays, administers, dayKey, isRegistered, isUnanswered, unreadTicketIds } from "./logic.js";
import { Icon, LoadError, Loading, Toasts, useLive } from "./ui.js";

export function App() {
  const [user, setUser] = useState(undefined);
  useEffect(() => backend.watchUser(setUser), []);
  return html`
    ${user === undefined
      ? html`<div class="center"><${Loading} text="Abriendo SEMEX..." /></div>`
      : user === null ? html`<${AuthScreen} />` : html`<${Session} key=${user.uid} user=${user} />`}
    <${Toasts} />`;
}

function Session({ user }) {
  const enrollment = useLive((data, error) => backend.watchEnrollment(user.uid, data, error), [user.uid]);
  const profile = useLive((data) => backend.watchProfile(user, data), [user.uid]);
  if (enrollment.error) return html`<div class="center"><${LoadError} error=${enrollment.error} /></div>`;
  if (enrollment.loading || profile.loading) return html`<div class="center"><${Loading} text="Preparando tu cuenta..." /></div>`;
  if (!profile.data.isAdmin && !isRegistered(enrollment.data)) return html`<${CodeScreen} user=${user} />`;
  return html`<${Portal} user=${user} profile=${profile.data} />`;
}

/** Dirección actual como lista: "#/area/comedor" es ["area", "comedor"]. */
function useRoute() {
  const read = () => location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const update = () => { setRoute(read()); scrollTo(0, 0); };
    addEventListener("hashchange", update);
    return () => removeEventListener("hashchange", update);
  }, []);
  return route;
}

/** Hora actual, renovada cada minuto: el límite diario y "menú de hoy" cambian solos a medianoche. */
function useNow() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(timer); }, []);
  return now;
}

/** Valor recordado en este navegador (si no permite guardar, dura mientras la página esté abierta). */
function useStored(key, initial) {
  const [value, setValue] = useState(() => {
    try { return JSON.parse(localStorage.getItem(key)) ?? initial; } catch { return initial; }
  });
  const save = (next) => {
    setValue(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* sin almacenamiento */ }
  };
  return [value, save];
}

function Portal({ user, profile }) {
  const [screen = "", id] = useRoute();
  const now = useNow();
  const today = dayKey(now);
  const scope = profile.isMaster ? "master" : profile.channelIds.join();

  const channels = useLive((data, error) => backend.watchChannels(profile, data, error), [scope]);
  const tickets = useLive((data, error) => backend.watchTickets(user.uid, profile, data, error), [scope]);
  const posts = useLive(backend.watchPosts, []);
  const limit = useLive((data, error) => backend.watchDailyLimit(user.uid, data, error), []);
  const menus = useLive((data, error) => (profile.isAdmin
    ? backend.watchMenus(addDays(today, -200), addDays(today, 30), true, data, error)
    : backend.watchMenus(addDays(today, -2), addDays(today, 6), false, data, error)), [scope, today]);
  const notices = useLive((data, error) => (profile.isAdmin ? backend.watchNotices(profile, data, error) : data([])), [scope]);

  useEffect(() => {
    if (profile.isMaster && channels.data?.length === 0) backend.seedChannels(user.uid).catch(console.error);
  }, [profile.isMaster, channels.data]);

  const [seenReplies, saveSeenReplies] = useStored(`semex_respuestas_vistas_${user.uid}`, {});
  const [noticesSeenAt, saveNoticesSeenAt] = useStored(`semex_avisos_vistos_${user.uid}`, 0);
  const lists = useMemo(() => {
    const mine = (tickets.data ?? []).filter((ticket) => ticket.userId === user.uid);
    return {
      mine,
      managed: profile.isAdmin ? (tickets.data ?? []).filter((ticket) => administers(profile, ticket.channelId)) : [],
      unread: unreadTicketIds(mine, seenReplies),
    };
  }, [tickets.data, seenReplies, scope]);

  const portal = {
    user, profile, now, channels, tickets, posts, limit, menus, notices, ...lists,
    activeChannels: (channels.data ?? []).filter((channel) => channel.active),
    markSeen: (ticket) => {
      if (ticket.commentCount > (seenReplies[ticket.id] ?? 0)) saveSeenReplies({ ...seenReplies, [ticket.id]: ticket.commentCount });
    },
    noticesSeenAt,
    markNoticesSeen: saveNoticesSeenAt,
  };
  const newNotices = profile.isMaster ? 0 : new Set((notices.data ?? []).filter((n) => n.createdAt > noticesSeenAt).map((n) => n.groupId)).size;
  const tabs = profile.isAdmin
    ? [["", "home", "Inicio"], ["bandeja", "inbox", "Bandeja", lists.managed.filter(isUnanswered).length], ["dashboard", "dashboard", "Dashboard", newNotices], ["ajustes", "settings", "Ajustes"]]
    : [["", "home", "Inicio"], ["respuestas", "replies", "Respuestas", lists.unread.size], ["ajustes", "settings", "Ajustes"]];

  const screens = {
    "": HomeScreen, area: AreaScreen, nuevo: ComposerScreen, respuestas: RepliesScreen, voc: MyTicketScreen, ajustes: SettingsScreen,
    ...(profile.isAdmin && { bandeja: InboxScreen, dashboard: DashboardScreen }),
  };
  const Screen = screens[screen] ?? HomeScreen;
  return html`<div class="shell">
    <nav class="tabs" aria-label="Secciones">
      <img class="brand" src="img/logo.webp" alt="SEMEX" width="96" height="71" />
      ${tabs.map(([path, icon, label, count]) => html`
        <a key=${path} href=${`#/${path}`} aria-current=${path === screen ? "page" : undefined}>
          <span class="tab-icon"><${Icon} name=${icon} />${count > 0 && html`<span class="count" aria-label=${`${count} sin ver`}>${count > 99 ? "99+" : count}</span>`}</span>
          ${label}
        </a>`)}
    </nav>
    <main id="contenido"><${Screen} key=${screen + (screen === "bandeja" ? "" : id ?? "")} id=${id} ...${portal} /></main>
  </div>`;
}
