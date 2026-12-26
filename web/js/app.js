// Estructura de la página: encabezado, inicio y navegación por la dirección (#/a/comedor, #/mis, #/admin).
import { html, render, useEffect, useState } from "./html.js";
import { api } from "./api.js";
import { AreaPage } from "./area.js";
import { MyBus } from "./live.js";
import { Login } from "./identity.js";
import { startLanguage } from "./idioma.js";
import { Emergency, InstallHint, SearchBox, SearchResults, TodayMenu } from "./inicio.js";
import { AREA_IDS, AREAS, isLive, rangeTitle } from "./logic.js";
import { MinePage } from "./mine.js";
import { activeAreas, areaOf, dressAsBefore, loadMine, loadPortal, refreshOnReturn, sentToday, useStore } from "./store.js";
import { Icon, LanguageButton, LoadProblem, Loading, Sign, Title, Toasts, useLoad } from "./ui.js";

const readRoute = (hash = location.hash) => {
  const [path, query = ""] = hash.replace(/^#\/?/, "").split("?");
  return { path: path.split("/").filter(Boolean).map(decodeURIComponent), params: new URLSearchParams(query) };
};
function useRoute() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const update = () => setHash(location.hash);
    addEventListener("hashchange", update);
    update(); // la dirección pudo cambiar antes de suscribirse
    return () => removeEventListener("hashchange", update);
  }, []);
  useEffect(() => { scrollTo(0, 0); }, [hash]);
  return readRoute(hash);
}

// El panel se descarga solo cuando alguien toca Admin: los empleados no cargan ese peso
function AdminLoader(props) {
  const module = useLoad(() => import("./admin.js"), []);
  if (module.loading) return html`<${Loading} />`;
  if (module.error) return html`<${LoadProblem} error=${{ code: "offline" }} onRetry=${() => location.reload()} />`;
  return html`<${module.data.Admin} ...${props} />`;
}

function App() {
  const { path, params } = useRoute();
  const { areas, error } = useStore();
  if (!areas) return html`<div class="center">${error ? html`<${LoadProblem} error=${error} onRetry=${loadPortal} />` : html`<${Loading}>Abriendo SEMEX<//>`}</div>`;
  if (path[0] === "admin") return html`<${AdminLoader} path=${path.slice(1)} /><${Toasts} />`;
  const isMine = path[0] === "mis"; // lo enviado es de una cuenta de empleado
  if (!api.me() && (isMine || !api.admin())) return html`<${Header} /><main><${Login} /></main><${Toasts} />`;
  const id = path[0] === "a" && AREAS[path[1]] && areas[path[1]].on ? path[1] : null;
  return html`<${Header} /><main>
    ${isMine ? html`<${MinePage} />` : id ? html`<${AreaPage} key=${`${id}?${params}`} id=${id} place=${params.get("l") ?? ""} search=${params.get("q") ?? ""} topic=${params.get("t") ?? ""} />` : html`<${Home} />`}
  </main><${Toasts} />`;
}

function Header() {
  const { news } = useStore();
  return html`<header class="top">
    <a class="brand" href="#/" aria-label="SEMEX, inicio"><img src="img/logo.webp" alt="" width="58" height="43" /></a>
    <nav>${api.me() && html`<a class="top-link" href="#/mis"><${Icon} name="history" />Mis envíos${news > 0 && html`<span class="dot">${news}<span class="hidden"> con respuesta nueva</span></span>`}</a>`}
      <${LanguageButton} /><a class="top-link admin" href="#/admin"><${Icon} name="lock" />Admin</a></nav>
  </header>`;
}

function Home() {
  const { today, news } = useStore();
  const [search, setSearch] = useState("");
  const areas = activeAreas();
  // Los avisos generales se muestran aunque el área "Otros servicios" esté oculta
  const notices = AREA_IDS.map(areaOf).filter((area) => area.on || area.id === "general")
    .flatMap((area) => area.posts.map((post) => ({ ...post, area })))
    .filter((post) => ["notice", "poll"].includes(post.kind) && isLive(post, today)).sort((a, b) => b.at - a.at);
  const answered = (post) => api.myVote(post.area.id, `post-${post.id}`) !== "";
  const urgent = notices.filter((post) => post.urgent && !answered(post)); // con "Enterado" deja de ocupar el inicio
  const polls = notices.filter((post) => post.kind === "poll" && !answered(post)).slice(0, 2);
  const others = notices.filter((post) => post.kind === "notice" && !post.urgent).slice(0, 4);
  return html`<div class="home"><${SearchBox} value=${search} onInput=${setSearch} />${search.trim().length > 1 ? html`<${SearchResults} text=${search} />` : html`
    ${news > 0 && html`<a class="alert answered" href="#/mis"><${Icon} name="report" /><span><strong>Respondieron tu VOC</strong><small>Toca para leer la respuesta</small></span><${Icon} name="next" /></a>`}
    ${urgent.map((post) => html`<a class="alert" key=${post.id} href=${`#/a/${post.area.id}`}><${Icon} name="warning" label="Urgente" /><span><strong>${post.title}</strong><small>${post.area.name}</small></span><${Icon} name="next" /></a>`)}
    <${MyBus} />
    ${polls.map((post) => html`<a class="alert answered" key=${post.id} href=${`#/a/${post.area.id}`}><${Icon} name="poll" label="Encuesta" /><span><strong>${post.title}</strong><small>Encuesta de ${post.area.name}</small></span><${Icon} name="next" /></a>`)}
    <${TodayMenu} />
    ${others.length > 0 && html`<section class="news"><h2>Avisos</h2>${others.map((post) => html`<a class="news-item" key=${post.id} href=${`#/a/${post.area.id}`}><${Sign} area=${post.area} size="tiny" /><span><strong>${post.title}</strong><small>${post.area.name}</small></span></a>`)}</section>`}
    <div class="welcome"><${Title} name="">¿Cómo te fue hoy?<//><p>Elige un servicio para calificarlo, reportar algo o ver sus avisos.</p></div>
    <ul class="signs">${areas.map((area) => html`<li key=${area.id}><${Tile} area=${area} today=${today} /></li>`)}</ul>
    <div class="actions"><${Emergency} /><${InstallHint} /></div>
    <footer class="legal"><p>Los proveedores no ven quién envió cada mensaje. Servicios Generales sí ve el número de empleado de cada VOC, pero no el de las calificaciones, los ánimos ni los votos. Servicios Generales también asigna y conoce tu contraseña: no uses una personal.</p></footer>`}
  </div>`;
}

function Tile({ area, today }) {
  const live = area.posts.filter((post) => isLive(post, today));
  const menu = live.find((post) => post.kind === "menu");
  const routes = live.filter((post) => post.kind === "route").length;
  const rated = sentToday("rate", area.id);
  const hint = menu ? `Menú del ${rangeTitle(menu.from, menu.to)}` : routes ? `${routes} ${routes === 1 ? "ruta publicada" : "rutas publicadas"}` : AREAS[area.id].hint;
  return html`<a class="tile" href=${`#/a/${area.id}`} style=${{ "--area": area.color }}>
    <span class="tile-sign"><${Icon} name=${area.icon} />${rated && html`<span class="tile-stars"><${Icon} name="star" />${rated.stars}<span class="hidden"> estrellas hoy</span></span>`}</span>
    <strong>${area.name}</strong><small>${hint}</small></a>`;
}

export async function startApp(root) {
  // Quien administra no tiene número de empleado: el QR lo lleva directo a su panel
  if (!api.me() && api.admin() && ["", "#", "#/"].includes(location.hash)) location.replace(`#/admin/${api.admin().id}`);
  await startLanguage();
  dressAsBefore();
  render(html`<${App} />`, root);
  await loadPortal();
  loadMine();
  refreshOnReturn();
}
