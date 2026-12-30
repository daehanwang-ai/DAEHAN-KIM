// Abre un .xlsx de los que descarga el panel, sin librerías: { hoja: [[celda]] }. De paso comprueba que cada parte del ZIP llegó completa.
import assert from "node:assert/strict";
import zlib from "node:zlib";

export function unzip(bytes) {
  const file = Buffer.from(bytes);
  const end = file.length - 22;
  assert.equal(file.readUInt32LE(end), 0x06054b50, "termina como un ZIP");
  const parts = {};
  let at = file.readUInt32LE(end + 16);
  for (let left = file.readUInt16LE(end + 10); left > 0; left--) {
    assert.equal(file.readUInt32LE(at), 0x02014b50, "el índice del ZIP no se corta");
    const [method, crc, packed, size, nameSize, start] = [file.readUInt16LE(at + 10), file.readUInt32LE(at + 16), file.readUInt32LE(at + 20), file.readUInt32LE(at + 24), file.readUInt16LE(at + 28), file.readUInt32LE(at + 42)];
    const name = file.toString("utf8", at + 46, at + 46 + nameSize);
    assert.equal(file.readUInt32LE(start), 0x04034b50, name);
    const from = start + 30 + file.readUInt16LE(start + 26) + file.readUInt16LE(start + 28);
    const data = method === 8 ? zlib.inflateRawSync(file.subarray(from, from + packed)) : file.subarray(from, from + size);
    assert.deepEqual([data.length, zlib.crc32(data)], [size, crc], `${name} llega completo`);
    parts[name] = data.toString("utf8");
    at += 46 + nameSize;
  }
  assert.equal(at, end, "no sobra nada entre el índice y el final");
  return parts;
}

const plain = (text) => text.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
const columnOf = (letters) => [...letters].reduce((n, letter) => n * 26 + letter.charCodeAt(0) - 64, 0) - 1;
const DAY = "2"; // el estilo de las fechas
const dayOf = (serial) => new Date((Number(serial) - 25_569) * 86_400_000).toISOString().slice(0, 10);

/** Las celdas vacías salen como "", las fechas como "2026-12-29" y los números como números. */
export function readXlsx(bytes) {
  const parts = unzip(bytes);
  const names = [...parts["xl/workbook.xml"].matchAll(/<sheet name="([^"]*)" /g)].map(([, name]) => plain(name));
  return Object.fromEntries(names.map((name, i) => [name, [...parts[`xl/worksheets/sheet${i + 1}.xml`].matchAll(/<row r="\d+"[^>]*>(.*?)<\/row>/gs)].map(([, row]) => {
    const cells = [];
    for (const [, letters, style, text, number] of row.matchAll(/<c r="([A-Z]+)\d+" s="(\d+)"(?: t="inlineStr"><is><t xml:space="preserve">(.*?)<\/t><\/is>|><v>(.*?)<\/v>)<\/c>/gs)) cells[columnOf(letters)] = text !== undefined ? plain(text) : style === DAY ? dayOf(number) : Number(number);
    return Array.from(cells, (cell) => cell ?? "");
  })]));
}
/** Los renglones de una hoja como objetos: { título de la columna: valor }. Una celda vacía queda como "". */
export const rowsOf = ([titles, ...rows]) => rows.map((row) => Object.fromEntries(titles.map((title, i) => [title, row[i] ?? ""])));
