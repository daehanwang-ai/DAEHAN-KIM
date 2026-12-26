// Convierte un documento (Word, PDF o texto) en artículos para el asistente. Solo lo descarga el panel. Pruebas: tests/web/guia.test.js
const failure = (message) => Object.assign(new Error(message), { friendly: true });

// ---------------------------------------------------------------- Word
/** Texto de un .docx, un renglón por párrafo. Es un zip con el texto en word/document.xml. */
export async function readDocx(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw failure("No se pudo abrir el archivo de Word. Guárdalo como .docx o pega el texto.");
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    const [method, size, name, extra, comment, start] = [view.getUint16(at + 10, true), view.getUint32(at + 20, true), view.getUint16(at + 28, true), view.getUint16(at + 30, true), view.getUint16(at + 32, true), view.getUint32(at + 42, true)];
    if (new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name)) === "word/document.xml") {
      const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true);
      const packed = bytes.subarray(from, from + size);
      const xml = method === 0 ? new TextDecoder().decode(packed) : await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
      return textOf(xml);
    }
    at += 46 + name + extra + comment;
  }
  throw failure("El archivo no parece un documento de Word. Guárdalo como .docx o pega el texto.");
}
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const textOf = (xml) => [...xml.matchAll(/<w:p[ >].*?<\/w:p>/gs)].map(([paragraph]) => paragraph.replace(/<w:tab\/>/g, "\t").replace(/<w:br[^>]*\/>/g, "\n").replace(/<[^>]+>/g, "").replace(/&(#x?[\da-f]+|\w+);/gi, (whole, name) => (name[0] === "#" ? String.fromCodePoint(name[1] === "x" ? parseInt(name.slice(2), 16) : Number(name.slice(1))) : ENTITIES[name] ?? whole)).trimEnd()).join("\n").trim();

// ---------------------------------------------------------------- PDF
/** Texto de un PDF con letras. Una hoja escaneada es una foto y no se puede leer. */
export async function readPdfText(bytes) {
  const folder = globalThis.semexPdfjs ?? new URL("../vendor/pdfjs/", import.meta.url).href;
  const pdfjs = await import(`${folder}pdf.min.mjs`).catch(() => { throw failure("Sin conexión. Revisa tu señal e inténtalo de nuevo."); });
  pdfjs.GlobalWorkerOptions.workerSrc = `${folder}pdf.worker.min.mjs`;
  const task = pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false });
  try {
    const pdf = await task.promise;
    const pages = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const { items } = await (await pdf.getPage(n)).getTextContent();
      pages.push(items.map(({ str, hasEOL }) => str + (hasEOL ? "\n" : "")).join(""));
    }
    const text = pages.join("\n");
    if (text.replace(/\s/g, "").length < 40) throw failure("Este PDF es una imagen escaneada y no tiene texto. Usa el archivo de Word o pega el texto.");
    return text;
  } catch (error) {
    if (error.friendly) throw error;
    throw failure(error.name === "PasswordException" ? "El PDF tiene contraseña. Guárdalo sin contraseña y vuelve a subirlo." : "No se pudo abrir el PDF. Usa el archivo de Word o pega el texto.");
  } finally {
    task.destroy();
  }
}

// ---------------------------------------------------------------- Artículos
const ORDINAL = "(?:(?:primer|segund|tercer|cuart|quint|sext|s[eé]ptim|octav|noven|d[eé]cim|und[eé]cim|duod[eé]cim|vig[eé]sim|trig[eé]sim|cuadrag[eé]sim|quincuag[eé]sim|[uú]nic)[oa]?\\s*)+";
const ARTICLE = new RegExp(`^\\s*(?:(?:art[ií]culo|art\\.|cl[aá]usula)\\s*(?:\\d+(?:\\s*(?:bis|º|°|o\\.))?|${ORDINAL}(?=[\\s.\\-–:]|$))|제\\s*\\d+\\s*조(?:의\\s*\\d+)?\\s*(?:[(（][^)）]*[)）])?)`, "i");
/** "1. Horario de trabajo": apartado numerado con un nombre corto. "1.1 ..." y "1. Se permite el uso de..." son incisos. */
const SECTION = /^\s*\d{1,2}[.)]\s+(?=\S)(?!\d)[^.;:]{3,70}$/;
const CHAPTER = /^\s*(cap[ií]tulo|t[ií]tulo|secci[oó]n|제\s*\d+\s*[장절편])/i;
const ITEM = /^\s*([a-zñ]\)|\d+(?:\.\d+)*[.)]?\s|[IVX]+[.)]|[-•·*]|[①-⑳]|[가-하]\.)\s*/;
const clean = (line) => line.replace(/\s+/g, " ").trim();
/** Un renglón cortado a la mitad se une con el siguiente; un inciso empieza en su propio renglón. */
function joinLines(lines) {
  const joined = [];
  for (const line of lines.map(clean).filter(Boolean)) {
    if (joined.length && !ITEM.test(line) && !/[.:;。]$/.test(joined.at(-1))) joined[joined.length - 1] = `${joined.at(-1).replace(/(\p{Ll})-$/u, "$1")} ${line}`;
    else joined.push(line);
  }
  return joined.join("\n");
}
const idOf = (source, n) => `${[...source].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)) % 2_147_483_647, 7).toString(36)}-${n}`;

/** [{ id, title, text, source }]. Con artículos se parte por artículo; sin ellos, por apartados separados con un renglón vacío. */
export function splitRules(raw, source) {
  // Al pegar, a veces todo queda en un renglón: un artículo nuevo empieza después de un punto. "Conforme al artículo 5" y "제5조에 따라" son menciones
  const lines = raw.replace(/\r/g, "").replace(/(?<=[.;。]\s+)(?=(?:art[ií]culo|art\.|cl[aá]usula)\s+[^\s.]+[\s.º°-]*[.\-–:])/gi, "\n").replace(/(?<=[.;。다]\s+)(?=제\s*\d+\s*조(?:의\s*\d+)?\s*[(（])/g, "\n").split("\n");
  const parts = [];
  if (lines.some((line) => ARTICLE.test(line))) {
    let current = null;
    for (const line of lines) {
      const [head] = ARTICLE.exec(line) ?? [];
      if (head) {
        current = { title: clean(head).replace(/[.\-–:]+$/, ""), lines: [] };
        parts.push(current);
        const rest = line.slice(head.length).replace(/^[\s.\-–:]+/, "");
        // "Artículo 1. Objeto. Este reglamento..." o "Art. 3 Horarios": una frase corta es el nombre del artículo
        const [, name, body = ""] = /^([^.:]{2,70}?)(?:[.:]\s+(.*))?$/.exec(rest) ?? [];
        const isName = name && !/[)）]\s*$/.test(head) && !/다$/.test(name) && (body || (!/[,;]/.test(name) && name.split(" ").length <= 8 && !/^(el|la|los|las|se|es|todo|toda|todos|queda|son)\b/i.test(name)));
        if (isName) current.title = `${current.title}${/^\s*[.\-–]/.test(line.slice(head.length)) ? ". " : " "}${clean(name)}`;
        current.lines.push(isName ? body : rest);
      } else if (CHAPTER.test(line)) current = null; else current?.lines.push(line);
    }
  } else if (lines.filter((line) => SECTION.test(line)).length > 1) {
    let current = null;
    for (const line of lines) {
      if (SECTION.test(line)) parts.push(current = { title: clean(line), lines: [] });
      else current?.lines.push(line);
    }
  } else {
    for (const block of raw.replace(/\r/g, "").split(/\n\s*\n/)) {
      const [first = "", ...rest] = block.split("\n").map(clean).filter(Boolean);
      if (!first) continue;
      const isHeading = rest.length > 0 && first.length <= 90 && !/[.;]$/.test(first);
      parts.push({ title: isHeading ? first.replace(/:$/, "") : `${first.slice(0, 70).replace(/\s\S*$/, "")}${first.length > 70 ? "..." : ""}`, lines: isHeading ? rest : [first, ...rest] });
    }
  }
  return parts.map(({ title, lines: body }) => ({ title, text: joinLines(body) })).filter(({ text }) => text).map(({ title, text }, n) => ({ id: idOf(source, n), title: title.slice(0, 120), text: text.slice(0, 6000), source }));
}
