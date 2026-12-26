// Estructura de la página: encabezado, menú y navegación por la dirección (#/a/comedor, #/extra, #/mis, #/admin).
import { html, render, useEffect, useState } from "./html.js";
import { api } from "./api.js";
import { AreaPage } from "./area.js";
import { NoticePage, Pops } from "./avisos.js";
import { CalendarPage } from "./calendario.js";
import { ExtraPage } from "./extra.js";
import { Login } from "./identity.js";
import { startLanguage } from "./idioma.js";
import { Home } from "./inicio.js";
import { AREAS } from "./logic.js";
import { AccountPage } from "./mine.js";
import { areaOf, dressAsBefore, keepFresh, loadMine, loadPortal, useStore } from "./store.js";
import { Icon, LanguageButton, LoadProblem, Loading, Toasts, useLoad } from "./ui.js";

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

/** Pantalla que se descarga solo cuando alguien la abre: los empleados no cargan el panel. */
function Later({ load, name, ...props }) {
  const module = useLoad(load, [name]);
  if (module.loading) return html`<${Loading} />`;
  if (module.error) return html`<${LoadProblem} error=${{ code: "offline" }} onRetry=${() => location.reload()} />`;
  return html`<${module.data[name]} ...${props} />`;
}
const loadAdmin = () => import("./admin.js");
const loadChat = () => import("./chat.js");

function App() {
  const { path, params } = useRoute();
  const { areas, error } = useStore();
  const [page, id] = path;
  if (!areas) return html`<div class="center">${error ? html`<${LoadProblem} error=${error} onRetry=${loadPortal} />` : html`<${Loading}>Abriendo SEMEX<//>`}</div>`;
  if (page === "admin") return html`<${Later} load=${loadAdmin} name="Admin" path=${path.slice(1)} /><${Toasts} />`;
  // Quien administra ve la página sin número de empleado; su cuenta y el reglamento sí lo piden
  if (!api.me() && (["mis", "reglas"].includes(page) || !api.admin())) return html`<${Header} /><main><${Login} /></main><${Toasts} />`;
  const isArea = page === "a" && AREAS[id] && areas[id].on;
  return html`<${Header} page=${page} id=${id} /><main>
    ${page === "mis" ? html`<${AccountPage} />` : page === "extra" ? html`<${ExtraPage} />` : page === "calendario" ? html`<${CalendarPage} />` : page === "aviso" ? html`<${NoticePage} key=${id} id=${id} />`
      : page === "reglas" ? html`<${Later} load=${loadChat} name="ChatPage" />`
      : isArea ? html`<${AreaPage} key=${`${id}?${params}`} id=${id} place=${params.get("l") ?? ""} search=${params.get("q") ?? ""} topic=${params.get("t") ?? ""} />` : html`<${Home} />`}
  </main><${TabBar} page=${page} id=${id} /><${Pops} /><${Toasts} />`;
}

const sections = () => [["", "home", "Inicio"], ...[["comedor", "Comedor"], ["transporte", "Camión"]].filter(([id]) => areaOf(id).on).map(([id, name]) => [`a/${id}`, AREAS[id].icon, name]), ["extra", "extra", "Tiempo extra"], ["reglas", "rules", "Reglamento"]];
const isCurrent = (path, page, id) => (path === "" ? !page : path === [page, id].filter(Boolean).join("/"));

function Header({ page, id }) {
  const { news } = useStore();
  const isInside = Boolean(api.me() || api.admin());
  return html`<header class="top">
    <a class="brand" href="#/" aria-label="SEMEX, inicio"><img src="img/logo.webp" alt="" width="54" height="40" /></a>
    ${isInside && html`<nav class="sections" aria-label="Secciones">${sections().map(([path, , name]) => html`<a key=${path} href=${`#/${path}`} aria-current=${isCurrent(path, page, id) ? "page" : undefined}>${name}</a>`)}</nav>`}
    <nav aria-label="Cuenta"><${LanguageButton} />${api.admin() && html`<a class="top-link" href="#/admin">Admin</a>`}${api.me() && html`<a class="top-link" href="#/mis"><${Icon} name="person" />Mi cuenta${news.length > 0 && html`<span class="dot">${news.length}<span class="hidden"> con respuesta nueva</span></span>`}</a>`}</nav>
  </header>`;
}
const TabBar = ({ page, id }) => html`<nav class="tabbar" aria-label="Menú">${sections().map(([path, icon, name]) => html`<a key=${path} href=${`#/${path}`} aria-current=${isCurrent(path, page, id) ? "page" : undefined}><${Icon} name=${icon} />${name}</a>`)}</nav>`;

export async function startApp(root) {
  // Quien administra no tiene número de empleado: el QR lo lleva directo a su panel
  if (!api.me() && api.admin() && ["", "#", "#/"].includes(location.hash)) location.replace(`#/admin/${api.admin().id}`);
  await startLanguage();
  dressAsBefore();
  render(html`<${App} />`, root);
  await loadPortal();
  loadMine();
  keepFresh();
}
