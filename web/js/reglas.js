// Panel de Recursos Humanos: el reglamento con el que contesta el asistente y las preguntas que no supo contestar.
import { html, useState } from "./html.js";
import { api } from "./api.js";
import { Chat } from "./chat.js";
import { readTextFile } from "./files.js";
import { momentTitle, newId, plain } from "./logic.js";
import { readDocx, readPdfText, splitRules } from "./reglas-texto.js";
import { loadPortal, useStore } from "./store.js";
import { TranslateInto } from "./traducir.js";
import { Await, Confirm, Dialog, Empty, Field, Icon, ProblemText, toast, useAction, useLoad, useReturn } from "./ui.js";

const PAGE = 20;
const fresh = () => newId(Date.now(), crypto.getRandomValues(new Uint8Array(16)));

/** [onQuestions]: cambió la lista de preguntas sin respuesta. */
export function RulesPanel({ onQuestions }) {
  const { rulesAt, today } = useStore();
  const rules = useLoad(() => api.openRules(), []);
  const asked = useLoad(() => api.listQuestions(), []);
  useReturn(asked.reload);
  const [editing, setEditing] = useState(null); // { entry, question } abierta
  const [isImporting, setImporting] = useState(false);
  const [isTesting, setTesting] = useState(false);
  const [removing, setRemoving] = useState(null); // { ids, name }
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const { busy, problem, run } = useAction();
  const { busy: isDropping, run: drop } = useAction();
  /** Guarda la lista completa y la vuelve a mostrar. Devuelve si se pudo. */
  const save = async (next, message) => {
    const error = await run(async () => { await api.saveRules(next); await loadPortal(); }, "No se pudo guardar. Inténtalo de nuevo.");
    if (!error) { rules.setData(next); toast(message); }
    return !error;
  };
  return html`<${Await} of=${rules}>${(entries) => {
    const words = plain(search).split(/\s+/).filter(Boolean);
    const found = entries.filter((entry) => words.every((word) => plain([entry.title, entry.titleKo, entry.text, entry.textKo].filter(Boolean).join(" ")).includes(word)));
    const sources = [...new Set(entries.map(({ source }) => source).filter(Boolean))];
    const put = async (entry, question) => { if (await save(entries.some(({ id }) => id === entry.id) ? entries.map((old) => (old.id === entry.id ? entry : old)) : [entry, ...entries], "Guardado. El asistente ya contesta con esto.")) { setEditing(null); if (question) { await api.removeQuestion(question.id); asked.reload(); onQuestions(); } } };
    return html`<section class="box"><div class="section-head"><h2>Reglamento del asistente</h2><div class="buttons"><button type="button" class="button small" onClick=${() => setImporting(true)}>Subir documento</button><button type="button" class="button outline small" onClick=${() => setEditing({ entry: null })}><${Icon} name="add" />Agregar pregunta</button>${entries.length > 0 && html`<button type="button" class="button outline small" onClick=${() => setTesting(true)}>Probar</button>`}</div></div>
        <p class="hint">${entries.length ? `${entries.length} ${entries.length === 1 ? "tema" : "temas"}${rulesAt ? `, actualizado ${momentTitle(rulesAt, today).toLowerCase()}` : ""}` : "El asistente contesta solo con lo que cargues aquí. Solo lo ven los empleados con cuenta."}</p><${ProblemText}>${problem}<//>
        ${sources.length > 0 && html`<ul class="rows">${sources.map((source) => { const ids = entries.filter((entry) => entry.source === source).map(({ id }) => id); return html`<li key=${source} class="record"><div><strong class="text">${source}</strong><p class="hint">${ids.length} ${ids.length === 1 ? "artículo" : "artículos"}</p></div><button type="button" class="link danger" aria-label=${`Quitar documento ${source}`} onClick=${() => setRemoving({ ids, name: source })}>Quitar documento</button></li>`; })}</ul>`}</section>
      <section class="box"><h2>Preguntas sin respuesta</h2><${Await} of=${asked}>${(questions) => (questions.length ? html`<ul class="rows questions">${questions.map((question) => html`<li key=${question.id} class="record"><div><span class="text">${question.text}</span><p class="hint">${momentTitle(question.at, today)}</p></div><div class="buttons"><button type="button" class="button outline small" onClick=${() => setEditing({ entry: null, question })}>Contestar</button><button type="button" class="link danger" disabled=${isDropping} aria-label=${`Descartar: ${question.text}`} onClick=${() => drop(async () => { await api.removeQuestion(question.id); await asked.reload(); onQuestions(); })}>Descartar</button></div></li>`)}</ul>` : html`<p class="hint">Aquí aparece lo que preguntan los empleados y el reglamento no contesta. No dice quién lo preguntó.</p>`)}<//></section>
      ${entries.length > 0 && html`<section class="box"><h2>Temas</h2><${Field} label="Buscar" type="search" value=${search} onInput=${(next) => { setSearch(next); setLimit(PAGE); }} />
        <ul class="rows topics">${found.slice(0, limit).map((entry) => html`<li key=${entry.id} class="record"><div><strong class="text">${entry.title}</strong><p class="text excerpt">${entry.text}</p></div><div class="buttons"><button type="button" class="button outline small" aria-label=${`Editar ${entry.title}`} onClick=${() => setEditing({ entry })}>Editar</button><button type="button" class="link danger" aria-label=${`Quitar ${entry.title}`} onClick=${() => setRemoving({ ids: [entry.id], name: entry.title })}>Quitar</button></div></li>`)}</ul>
        ${!found.length && html`<${Empty} title="Ningún tema coincide" />`}${found.length > limit && html`<div class="buttons"><button type="button" class="button outline" onClick=${() => setLimit(limit + PAGE)}>Ver más (${found.length - limit})</button></div>`}</section>`}
      ${editing && html`<${EntryDialog} entry=${editing.entry} question=${editing.question} busy=${busy} problem=${problem} onSave=${(entry) => put(entry, editing.question)} onClose=${() => setEditing(null)} />`}
      ${isImporting && html`<${ImportDialog} entries=${entries} busy=${busy} problem=${problem} onSave=${async (next, count) => { if (await save(next, `${count} artículos cargados`)) setImporting(false); }} onClose=${() => setImporting(false)} />`}
      ${isTesting && html`<${Dialog} title="Probar el asistente" onClose=${() => setTesting(false)}><${Chat} entries=${entries} isTest /><//>`}
      ${removing && html`<${Confirm} title=${`Quitar "${removing.name}"`} action="Quitar" busy=${busy} problem=${problem} onConfirm=${async () => { if (await save(entries.filter(({ id }) => !removing.ids.includes(id)), "Quitado")) setRemoving(null); }} onClose=${() => setRemoving(null)}>El asistente dejará de contestar con esto.<//>`}`;
  }}<//>`;
}

/** Una pregunta con su respuesta, o la corrección de un artículo. */
function EntryDialog({ entry, question, busy, problem, onSave, onClose }) {
  const isKorean = /[가-힣]/.test(question?.text ?? "");
  const [data, setData] = useState({ title: isKorean ? "" : question?.text ?? "", titleKo: isKorean ? question.text : "", text: "", textKo: "", source: "", ...entry, ask: (entry?.ask ?? []).join("\n") });
  const [wrong, setWrong] = useState(null);
  const edit = (part) => { setData((old) => ({ ...old, ...part })); setWrong(null); };
  const isArticle = Boolean(entry && !entry.ask);
  const save = (event) => {
    event.preventDefault();
    const [title, titleKo, text, textKo] = [data.title, data.titleKo, data.text, data.textKo].map((value) => (value ?? "").trim());
    if (!title && !titleKo) return setWrong("Escribe la pregunta en español o en coreano.");
    if (!text && !textKo) return setWrong("Escribe la respuesta en español o en coreano.");
    const ask = data.ask.split("\n").map((line) => line.trim()).filter(Boolean).slice(0, 12);
    return onSave({ id: entry?.id ?? fresh(), title: title || titleKo, text: text || textKo, ...(title && titleKo && { titleKo }), ...(text && textKo && { textKo }), source: data.source.trim(), ...((!isArticle || ask.length > 0) && { ask }) });
  };
  return html`<${Dialog} title=${isArticle ? "Editar artículo" : entry ? "Editar pregunta" : "Agregar pregunta"} onClose=${onClose}><form class="stack" onSubmit=${save} novalidate>
    <${Field} label=${isArticle ? "Título en español" : "Pregunta en español"} value=${data.title} max=${120} onInput=${(title) => edit({ title })} /><${Field} label=${isArticle ? "Título en coreano (opcional)" : "Pregunta en coreano (opcional)"} lang="ko" value=${data.titleKo} max=${120} onInput=${(titleKo) => edit({ titleKo })} /><${TranslateInto} es=${data.title} ko=${data.titleKo ?? ""} onEs=${(title) => edit({ title })} onKo=${(titleKo) => edit({ titleKo })} />
    <${Field} label=${isArticle ? "Texto en español" : "Respuesta en español"} multiline rows="5" value=${data.text} max=${6000} onInput=${(text) => edit({ text })} /><${Field} label=${isArticle ? "Texto en coreano (opcional)" : "Respuesta en coreano (opcional)"} multiline rows="4" lang="ko" value=${data.textKo} max=${6000} onInput=${(textKo) => edit({ textKo })} /><${TranslateInto} es=${data.text} ko=${data.textKo ?? ""} onEs=${(text) => edit({ text })} onKo=${(textKo) => edit({ textKo })} />
    <${Field} label="Otras formas de preguntarlo, una por renglón (opcional)" multiline rows="3" value=${data.ask} onInput=${(ask) => edit({ ask })} />
    <${Field} label="Fuente (opcional)" hint="Por ejemplo: Reglamento interior, artículo 12." value=${data.source} max=${120} onInput=${(source) => edit({ source })} />
    <${ProblemText}>${wrong ?? problem}<//><button class="button" disabled=${busy}>${busy ? "Guardando" : "Guardar"}</button></form><//>`;
}

/** Word, PDF con texto, TXT o texto pegado: se parte en artículos y se revisa antes de guardar. */
function ImportDialog({ entries, busy, problem, onSave, onClose }) {
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [wrong, setWrong] = useState(null);
  const reading = useAction();
  const parts = splitRules(text, name.trim());
  const isRepeated = entries.some(({ source }) => source === name.trim());
  const choose = async (event) => {
    const [file] = event.target.files;
    event.target.value = "";
    if (!file) return;
    await reading.run(async () => {
      const kind = file.name.toLowerCase().split(".").at(-1);
      if (["doc", "hwp", "hwpx"].includes(kind)) throw Object.assign(new Error("Ese formato no se puede leer. Guárdalo como Word (.docx) o PDF, o pega el texto."), { friendly: true });
      const content = kind === "docx" ? await readDocx(new Uint8Array(await file.arrayBuffer())) : kind === "pdf" ? await readPdfText(new Uint8Array(await file.arrayBuffer())) : await readTextFile(file);
      setText(content);
      setName(file.name.replace(/\.[^.]+$/, "").slice(0, 80));
      setWrong(null);
    });
  };
  const save = (event) => {
    event.preventDefault();
    if (!parts.length) return setWrong("Elige un archivo o pega el texto del reglamento.");
    if (name.trim().length < 2) return setWrong("Escribe el nombre del documento.");
    return onSave([...entries.filter(({ source }) => source !== name.trim()), ...parts], parts.length);
  };
  return html`<${Dialog} title="Subir documento" onClose=${onClose}><form class="stack" onSubmit=${save} novalidate>
    <label class="button outline file-button">${reading.busy ? "Leyendo el archivo" : "Elegir Word, PDF o texto"}<input type="file" accept=".docx,.pdf,.txt,application/pdf,text/plain" disabled=${reading.busy} onChange=${choose} /></label><${ProblemText}>${reading.problem}<//>
    <${Field} label="Nombre del documento" value=${name} max=${80} onInput=${(next) => { setName(next); setWrong(null); }} />
    <${Field} label="O pega aquí el texto" multiline rows="6" value=${text} onInput=${(next) => { setText(next); setWrong(null); }} />
    ${parts.length > 0 && html`<details class="avoid" open><summary>${parts.length} ${parts.length === 1 ? "artículo encontrado" : "artículos encontrados"}</summary><ul class="rows found">${parts.slice(0, 200).map((part) => html`<li key=${part.id}><strong class="text">${part.title}</strong><p class="text excerpt">${part.text}</p></li>`)}</ul></details>`}
    ${isRepeated && html`<p class="note"><${Icon} name="refresh" /><span>Reemplaza lo que ya había de este documento.</span></p>`}
    <${ProblemText}>${wrong ?? problem}<//><button class="button" disabled=${busy || reading.busy}>${busy ? "Guardando" : parts.length ? `Guardar ${parts.length} ${parts.length === 1 ? "artículo" : "artículos"}` : "Guardar"}</button></form><//>`;
}
