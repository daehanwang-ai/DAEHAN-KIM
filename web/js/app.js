// Estructura de la página: encabezado, inicio y navegación por la dirección (#/a/comedor, #/mis, #/admin).
import { html, render, useEffect, useState } from "../vendor/preact-htm.js";
import { api } from "./api.js";
import { AreaPage } from "./area.js";
import { AREA_IDS, AREAS, cleanCode, isLive, rangeTitle } from "./logic.js";
import { MinePage } from "./mine.js";
import { activeAreas, areaOf, loadMine, loadPortal, refreshOnReturn, sentToday, useStore } from "./store.js";
import { Icon, LoadProblem, Loading, Sign, Toasts, useLoad } from "./ui.js";

const readRoute = (hash = location.hash) => {
  const [path, query = ""] = hash.replace(/^#\/?/, "").split("?");
  return { path: path.split("/").filter(Boolean).map(decodeURIComponent), params: new URLSearchParams(query) };
};
/** El QR trae el código de la planta (?c=...): se guarda en el teléfono y se quita de la dirección. */
function keepCode() {
  const { path, params } = readRoute();
  if (!params.has("c")) return;
  const code = cleanCode(params.get("c"));
  if (code) api.saveCode(code);
  params.delete("c");
  const rest = params.toString();
  history.replaceState(null, "", `#/${path.map(encodeURIComponent).join("/")}${rest ? `?${rest}` : ""}`);
}

function useRoute() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const update = () => { keepCode(); setHash(location.hash); };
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
  const id = path[0] === "a" && AREAS[path[1]] && areas[path[1]].on ? path[1] : null;
  return html`<${Header} /><main>
    ${path[0] === "mis" ? html`<${MinePage} />` : id ? html`<${AreaPage} key=${id} id=${id} place=${params.get("l") ?? ""} />` : html`<${Home} />`}
  </main><${Toasts} />`;
}

function Header() {
  const { news } = useStore();
  return html`<header class="top">
    <a class="brand" href="#/" aria-label="SEMEX, inicio"><img src="img/logo.webp" alt="" width="58" height="43" /></a>
    <nav><a class="top-link" href="#/mis"><${Icon} name="history" />Mis envíos${news > 0 && html`<span class="dot">${news}<span class="hidden"> con respuesta nueva</span></span>`}</a>
      <a class="top-link admin" href="#/admin"><${Icon} name="lock" />Admin</a></nav>
  </header>`;
}

function Home() {
  const { today } = useStore();
  const areas = activeAreas();
  // Los avisos generales se muestran aunque el área "Otros servicios" esté oculta
  const notices = AREA_IDS.map(areaOf).filter((area) => area.on || area.id === "general")
    .flatMap((area) => area.posts.map((post) => ({ ...post, area })))
    .filter((post) => post.kind === "notice" && isLive(post, today)).sort((a, b) => b.at - a.at);
  const urgent = notices.filter((post) => post.urgent);
  const others = notices.filter((post) => !post.urgent).slice(0, 4);
  return html`<div class="home">
    ${urgent.map((post) => html`<a class="alert" key=${post.id} href=${`#/a/${post.area.id}`}><${Icon} name="warning" label="Urgente" /><span><strong>${post.title}</strong><small>${post.area.name}</small></span><${Icon} name="next" /></a>`)}
    <div class="welcome"><h1>¿Cómo te fue hoy?</h1><p>Elige un servicio para calificarlo, reportar algo o ver sus avisos.</p></div>
    <ul class="signs">${areas.map((area) => html`<li key=${area.id}><${Tile} area=${area} today=${today} /></li>`)}</ul>
    ${others.length > 0 && html`<section class="news"><h2>Avisos</h2>${others.map((post) => html`<a class="news-item" key=${post.id} href=${`#/a/${post.area.id}`}><${Sign} area=${post.area} size="tiny" /><span><strong>${post.title}</strong><small>${post.area.name}</small></span></a>`)}</section>`}
    <footer class="legal"><p>Tus envíos son anónimos para los proveedores y para el panel. Tu número de empleado solo sirve para que cada persona participe una vez al día. Quien administra la base de datos podría identificar un envío solo en caso de una falta grave.</p></footer>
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
  keepCode();
  render(html`<${App} />`, root);
  await loadPortal();
  loadMine();
  refreshOnReturn();
}
