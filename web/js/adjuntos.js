// Imágenes y PDF de una publicación.
import { html, useEffect, useState } from "./html.js";
import { api } from "./api.js";
import { Icon, ProblemText, saveFile, useAction, useBlobUrl, Viewer } from "./ui.js";

export function Attachments({ post }) {
  const { busy, problem, run } = useAction();
  const [isOpen, setOpen] = useState(false);
  const [urls, setUrls] = useState({});
  if (!post.pages.length && !post.pdf) return null;
  const download = () => run(async () => {
    const parts = await Promise.all(post.pdf.ids.map((id) => api.readFile(id)));
    saveFile(new Blob(parts, { type: "application/pdf" }), post.pdf.name);
  }, "No se pudo descargar el PDF.");
  return html`<div class="attachments">
    ${post.pages.map((page, i) => html`<${PageImage} key=${page.id} page=${page} alt=${`${post.title}, página ${i + 1}`} onReady=${(url) => setUrls((old) => ({ ...old, [page.id]: url }))} onOpen=${() => setOpen(true)} />`)}
    ${post.pdf && html`<button type="button" class="button outline" disabled=${busy} onClick=${download}><${Icon} name="pdf" />${busy ? "Descargando" : "Descargar PDF"}</button>`}
    <${ProblemText}>${problem}<//>
    ${isOpen && html`<${Viewer} title=${post.title} urls=${post.pages.map((page) => urls[page.id]).filter(Boolean)} onClose=${() => setOpen(false)} />`}
  </div>`;
}
function PageImage({ page, alt, onReady, onOpen }) {
  const { url, error } = useBlobUrl(() => api.readFile(page.id), [page.id]);
  useEffect(() => { if (url) onReady(url); }, [url]);
  if (error) return html`<p class="hint">No se pudo cargar la imagen. Revisa tu conexión y vuelve a abrir la página.</p>`;
  return html`<button type="button" class="page-image" aria-label=${alt} style=${{ aspectRatio: `${page.w} / ${page.h}` }} disabled=${!url} onClick=${onOpen}>${url && html`<img src=${url} alt=${alt} />`}</button>`;
}
