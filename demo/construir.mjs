// Une la demostración en un solo archivo HTML. Uso: node demo/construir.mjs salida.html (necesita esbuild)
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";

const here = (path) => new URL(path, import.meta.url).pathname;
const logo = `data:image/webp;base64,${readFileSync(here("../web/img/logo.webp")).toString("base64")}`;
// Lo que se comparte desde la demostración (código QR, enlace y cartel) lleva a la página real: la dirección de la demostración solo la abre su dueño
const define = { "location.origin": '"https://gen-lang-client-0968735728.web.app"', "location.pathname": '"/"' };
const common = { bundle: true, minify: true, write: false, target: "es2022", define, loader: { ".jpg": "binary", ".pdf": "binary" } };
const [script] = (await build({ ...common, entryPoints: [here("main.js")], format: "esm", legalComments: "none" })).outputFiles;
const [style] = (await build({ ...common, entryPoints: [here("../web/css/app.css")] })).outputFiles;

const bar = `
#barra { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 4px 14px; padding: 8px 16px; background: #10192E; color: #fff; font-size: 13px; line-height: 1.4; text-align: center; }
#barra button { min-height: 32px; padding: 2px 12px; border-radius: 10px; background: #fff; color: #10192E; font-weight: 500; }
@media print { #barra { display: none; } }`;

writeFileSync(process.argv[2], `<!DOCTYPE html>
<html lang="es-MX"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>SEMEX 웹 체험판</title>
<meta name="claude:search" content="Trial of a plant services web app (SEMEX) with sample data, in Korean and Spanish. The first screen is a weekly company calendar with notices, holidays and overtime days, followed by icons for the cafeteria, buses, cleaning, maintenance, dormitory, security, MRO and others. Employees join overtime by department, reserve the bus, register visitors, share the page by QR code, rate services and follow their VOC. Vendors, HR and the master administrator have their own panels.">
<style>${style.text}${bar}</style></head>
<body><div id="barra" lang="ko"><span>체험판(예시 데이터). <strong data-claves></strong></span><span data-dia></span><button type="button" data-accion="dia">다음 날로 넘기기</button><button type="button" data-accion="borrar">처음부터</button></div>
<div id="app"><p class="center">Abriendo SEMEX</p></div>
<script type="module">${script.text.replaceAll("img/logo.webp", logo)}</script></body></html>
`);
