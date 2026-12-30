// El archivo de Excel que arma el navegador. Ejecutar: npm run logica
import { test } from "node:test";
import assert from "node:assert/strict";
import { toXlsx } from "../../web/js/xlsx.js";
import { readXlsx, unzip } from "./leer-xlsx.js";

const bytesOf = async (sheets) => new Uint8Array(await (await toXlsx(sheets)).arrayBuffer());

test("xlsx: cada tabla queda en su hoja, con su encabezado, y las celdas conservan su tipo", async () => {
  const file = await bytesOf([
    { name: "Comentarios", columns: [{ title: "Fecha", type: "day", width: 12 }, { title: "Estrellas", width: 9 }, { title: "Comentario", type: "long", width: 60 }], rows: [["2026-12-29", 5, "Muy rico"], ["2027-01-01", 2, ""]] },
    { name: "Ánimos", columns: [{ title: "Texto", width: 60 }], rows: [] },
  ]);
  assert.deepEqual(readXlsx(file), { Comentarios: [["Fecha", "Estrellas", "Comentario"], ["2026-12-29", 5, "Muy rico"], ["2027-01-01", 2]], "Ánimos": [["Texto"]] });
  const parts = unzip(file);
  assert.deepEqual(Object.keys(parts), ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"]);
  for (const [name] of Object.entries(parts).filter(([name]) => name.startsWith("xl/worksheets"))) assert.ok(parts["[Content_Types].xml"].includes(`PartName="/${name}"`), name);
  assert.match(parts["xl/worksheets/sheet1.xml"], /state="frozen".*<autoFilter ref="A1:C3"\/>/s, "el encabezado se queda fijo y se puede filtrar");
  assert.doesNotMatch(parts["xl/worksheets/sheet2.xml"], /autoFilter/, "sin renglones no hay qué filtrar");
});

test("xlsx: lo que escriben las personas llega igual y nunca se ejecuta ni rompe el archivo", async () => {
  const texts = ['=HYPERLINK("http://malo")', "+52 442", "-1", "@todos", 'Dijo <b>"hola"</b> & se fue', "línea 1\nlínea 2", "맛있어요 👍", "  con espacios  ", "00451"];
  const rows = readXlsx(await bytesOf([{ name: "Hoja", columns: [{ title: "Texto", type: "long", width: 40 }], rows: texts.map((text) => [text]) }])).Hoja.slice(1);
  assert.deepEqual(rows.map(([text]) => text), texts);
  const odd = await bytesOf([{ name: "Hoja", columns: [{ title: "Texto", width: 40 }], rows: [["a\u0000b\u000Bc\uFFFEd\uD800e"], ["x".repeat(40_000)]] }]);
  const [, [control], [long]] = readXlsx(odd).Hoja;
  assert.equal(control, "abcde", "Excel no abre un archivo con caracteres de control");
  assert.equal(long.length, 32_767, "es lo más que cabe en una celda");
  assert.doesNotMatch(unzip(odd)["xl/worksheets/sheet1.xml"], /<f>/);
});

test("xlsx: más de 26 columnas, promedios, porcentajes y números que no lo son", async () => {
  const columns = Array.from({ length: 30 }, (_, i) => ({ title: `C${i}`, width: 8 }));
  const { Ancha } = readXlsx(await bytesOf([{ name: "Ancha", columns, rows: [columns.map((_, i) => i)] }]));
  assert.deepEqual(Ancha[1], columns.map((_, i) => i));
  const { Tipos } = readXlsx(await bytesOf([{ name: "Tipos", columns: [{ title: "Promedio", type: "average", width: 9 }, { title: "Gustó a", type: "share", width: 9 }, { title: "Fecha", type: "day", width: 9 }, { title: "Total", width: 9 }], rows: [[4.25, 0.5, "", 0], [null, undefined, "2026-13", NaN]] }]));
  assert.deepEqual(Tipos.slice(1), [[4.25, 0.5, "", 0], ["", "", "2026-13"]]);
});

test("xlsx: el nombre de la hoja cabe en Excel y no se repite", async () => {
  const sheet = (name) => ({ name, columns: [{ title: "A", width: 8 }], rows: [["1"]] });
  const names = Object.keys(readXlsx(await bytesOf([sheet("Quién va: ruta 1/2 [centro] y todo lo demás que no cabe"), sheet("VOC"), sheet("VOC")])));
  assert.equal(new Set(names).size, 3);
  for (const name of names) assert.ok(name.length <= 31 && !/[:\\/?*[\]]/.test(name), name);
});

test("xlsx: el archivo se comprime para poder mandarlo, y en un navegador que no sabe hacerlo sale igual sin comprimir", async () => {
  const sheets = [{ name: "Pasajeros", columns: [{ title: "Nombre", width: 26 }, { title: "Ruta", width: 26 }], rows: Array.from({ length: 5000 }, (_, i) => [`Ana Ruiz ${i}`, "Ruta 1 Centro, Turno 1"]) }];
  const small = await bytesOf(sheets);
  assert.ok(small.length < 150_000, `${small.length} bytes`);
  const { CompressionStream: original } = globalThis;
  globalThis.CompressionStream = undefined;
  const large = await bytesOf(sheets).finally(() => { globalThis.CompressionStream = original; });
  assert.ok(large.length > 10 * small.length / 2, `${large.length} bytes`);
  assert.deepEqual(readXlsx(large), readXlsx(small));
});
