// Arma un archivo de Excel (.xlsx) en el navegador, sin librerías: un ZIP con una hoja por tabla.
// Pruebas: tests/web/xlsx.test.js
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const [MAIN, OFFICE, PACKAGE] = ["spreadsheetml/2006/main", "officeDocument/2006/relationships", "package/2006"].map((path) => `http://schemas.openxmlformats.org/${path}`);
const KIND = "application/vnd.openxmlformats-officedocument.spreadsheetml";

// ---------------------------------------------------------------- ZIP
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1; return n; });
function crcOf(bytes) {
  let crc = -1;
  for (const byte of bytes) crc = (crc >>> 8) ^ CRC[(crc ^ byte) & 255];
  return ~crc >>> 0;
}
/** [fields]: [valor, bytes que ocupa]. */
function pack(fields) {
  const view = new DataView(new ArrayBuffer(fields.reduce((sum, [, size]) => sum + size, 0)));
  let at = 0;
  for (const [value, size] of fields) { if (size === 2) view.setUint16(at, value, true); else view.setUint32(at, value, true); at += size; }
  return new Uint8Array(view.buffer);
}
/** Un mes de pasajeros pesa veinte veces menos comprimido. null en un navegador que no sabe hacerlo (Safari de antes de 2023). */
async function squeeze(bytes) {
  try { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer()); } catch { return null; }
}
async function zip(files) {
  const encoder = new TextEncoder();
  const [body, index] = [[], []];
  let offset = 0;
  for (const [path, text] of files) {
    const [name, data] = [encoder.encode(path), encoder.encode(text)];
    const small = await squeeze(data);
    const kept = small ?? data;
    const facts = [[20, 2], [0x0800, 2], [small ? 8 : 0, 2], [0, 2], [0x21, 2], [crcOf(data), 4], [kept.length, 4], [data.length, 4], [name.length, 2], [0, 2]]; // nombres en UTF-8, 1 de enero de 1980
    body.push(pack([[0x04034b50, 4], ...facts]), name, kept);
    index.push(pack([[0x02014b50, 4], [20, 2], ...facts, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]]), name);
    offset += 30 + name.length + kept.length;
  }
  const size = index.reduce((sum, part) => sum + part.length, 0);
  return [...body, ...index, pack([[0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [offset, 4], [0, 2]])];
}

// ---------------------------------------------------------------- Hojas
/** Excel no abre un archivo con caracteres de control ni con medias letras; en una celda caben 32,767. */
const safe = (text) => String(text).replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "").slice(0, 32_767).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const letterOf = (n) => (n < 26 ? "" : letterOf(Math.floor(n / 26) - 1)) + String.fromCharCode(65 + (n % 26));
/** Excel cuenta los días desde el 30 de diciembre de 1899. */
const serialOf = (day) => Date.parse(`${day}T00:00:00Z`) / 86_400_000 + 25_569;

const look = (format, alignment, more = 'fontId="0" fillId="0" borderId="0" xfId="0"') => `<xf numFmtId="${format}" ${more} applyNumberFormat="1" applyAlignment="1"><alignment ${alignment}/></xf>`;
const [LEFT, RIGHT] = ['horizontal="left" vertical="top"', 'horizontal="right" vertical="top" indent="1"'];
const LOOKS = [ // el orden es el número de estilo de cada celda
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>', look(0, 'horizontal="center" vertical="center" wrapText="1"', 'fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"'),
  look(164, LEFT), look(2, RIGHT), look(9, RIGHT), look(0, `${LEFT} wrapText="1"`), look(0, LEFT), look(0, RIGHT),
];
const [TITLE, DAY, AVERAGE, SHARE, LONG, PLAIN, NUMBER] = [1, 2, 3, 4, 5, 6, 7];
const font = (isBold) => `<font>${isBold ? "<b/>" : ""}<sz val="10"/><name val="Arial"/><family val="2"/></font>`;
const fill = (pattern) => `<fill>${pattern}</fill>`;
const border = (bottom) => `<border><left/><right/><top/>${bottom}<diagonal/></border>`;
const STYLES = `${HEAD}<styleSheet xmlns="${MAIN}"><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/></numFmts><fonts count="2">${font(false)}${font(true)}</fonts>`
  + `<fills count="3">${fill('<patternFill patternType="none"/>')}${fill('<patternFill patternType="gray125"/>')}${fill('<patternFill patternType="solid"><fgColor rgb="FFE9ECEF"/><bgColor indexed="64"/></patternFill>')}</fills>`
  + `<borders count="2">${border("<bottom/>")}${border('<bottom style="thin"><color rgb="FF868E96"/></bottom>')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>`
  + `<cellXfs count="${LOOKS.length}">${LOOKS.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

const text = (at, look, value) => `<c r="${at}" s="${look}" t="inlineStr"><is><t xml:space="preserve">${safe(value)}</t></is></c>`;
/** Un texto siempre es texto: aunque empiece con =, Excel no lo ejecuta. */
function cellOf(value, at, type) {
  if (value === null || value === undefined || value === "" || Number.isNaN(value)) return "";
  if (typeof value === "number") return `<c r="${at}" s="${{ average: AVERAGE, share: SHARE, left: PLAIN }[type] ?? NUMBER}"><v>${value}</v></c>`;
  if (type === "day" && serialOf(value) > 0) return `<c r="${at}" s="${DAY}"><v>${serialOf(value)}</v></c>`;
  return text(at, type === "long" ? LONG : PLAIN, value);
}
const areaOf = ({ columns, rows }) => `A1:${letterOf(columns.length - 1)}${rows.length + 1}`;
function sheetOf(sheet, isFirst) {
  const { columns, rows } = sheet;
  return `${HEAD}<worksheet xmlns="${MAIN}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView${isFirst ? ' tabSelected="1"' : ""} workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>`
    + `<sheetFormatPr defaultRowHeight="16.5"/><cols>${columns.map(({ width }, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join("")}</cols>`
    + `<sheetData><row r="1" ht="30" customHeight="1">${columns.map(({ title }, i) => text(`${letterOf(i)}1`, TITLE, title)).join("")}</row>${rows.map((row, n) => `<row r="${n + 2}">${row.map((value, i) => cellOf(value, `${letterOf(i)}${n + 2}`, columns[i].type)).join("")}</row>`).join("")}</sheetData>`
    + `${rows.length ? `<autoFilter ref="${areaOf(sheet)}"/>` : ""}<pageSetup orientation="landscape" fitToHeight="0"/><ignoredErrors><ignoredError sqref="${areaOf(sheet)}" numberStoredAsText="1"/></ignoredErrors></worksheet>`;
}

/** Nombres que Excel acepta: hasta 31 letras, sin : \ / ? * [ ] y sin repetirse. */
function namesOf(sheets) {
  const names = [];
  for (const { name } of sheets) {
    const clean = name.replace(/[:\\/?*[\]]/g, " ").trim().slice(0, 31);
    let next = clean;
    for (let n = 2; names.some((other) => other.toLowerCase() === next.toLowerCase()); n++) next = `${clean.slice(0, 27)} (${n})`;
    names.push(next);
  }
  return names;
}

/**
 * [sheets]: [{ name, columns: [{ title, width, type }], rows: [[celda]] }]. Devuelve el archivo listo para guardar.
 * type: "day", la celda trae "2026-12-29"; "average", con dos decimales; "share", de 0 a 1, en porcentaje; "long", un texto que ocupa varios renglones; "left", números junto a textos.
 */
export async function toXlsx(sheets) {
  const names = namesOf(sheets);
  const filters = sheets.map((sheet, i) => (sheet.rows.length ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${safe(names[i].replaceAll("'", "''"))}'!${areaOf(sheet).replace(/([A-Z]+)(\d+)/g, "$$$1$$$2")}</definedName>` : "")).join("");
  const link = (id, type, target) => `<Relationship Id="rId${id}" Type="${OFFICE}/${type}" Target="${target}"/>`;
  const relationships = (links) => `${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${links}</Relationships>`;
  const part = (path, type) => `<Override PartName="/xl/${path}" ContentType="${KIND}.${type}+xml"/>`;
  return new Blob(await zip([
    ["[Content_Types].xml", `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${part("workbook.xml", "sheet.main")}${part("styles.xml", "styles")}${sheets.map((_, i) => part(`worksheets/sheet${i + 1}.xml`, "worksheet")).join("")}</Types>`],
    ["_rels/.rels", relationships(link(1, "officeDocument", "xl/workbook.xml"))],
    ["xl/workbook.xml", `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><bookViews><workbookView/></bookViews><sheets>${names.map((name, i) => `<sheet name="${safe(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>${filters && `<definedNames>${filters}</definedNames>`}</workbook>`],
    ["xl/_rels/workbook.xml.rels", relationships(sheets.map((_, i) => link(i + 1, "worksheet", `worksheets/sheet${i + 1}.xml`)).join("") + link(sheets.length + 1, "styles", "styles.xml"))],
    ["xl/styles.xml", STYLES],
    ...sheets.map((sheet, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetOf(sheet, i === 0)]),
  ]), { type: `${KIND}.sheet` });
}
