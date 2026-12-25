// Une la demostración en un solo archivo HTML. Uso: node demo/construir.mjs salida.html (necesita esbuild)
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";

const here = (path) => new URL(path, import.meta.url).pathname;
const logo = `data:image/webp;base64,${readFileSync(here("../web/img/logo.webp")).toString("base64")}`;
const common = { bundle: true, minify: true, write: false, target: "es2022", loader: { ".jpg": "binary", ".pdf": "binary", ".woff2": "dataurl" } };
const [script] = (await build({ ...common, entryPoints: [here("main.js")], format: "esm", legalComments: "none" })).outputFiles;
const [style] = (await build({ ...common, entryPoints: [here("../web/css/app.css")] })).outputFiles;

writeFileSync(process.argv[2], `<!DOCTYPE html>
<html lang="es-MX"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>SEMEX, demostración</title><style>${style.text}</style></head>
<body><div id="app"><p class="center">Abriendo SEMEX</p></div>
<script type="module">${script.text.replaceAll("img/logo.webp", logo)}</script></body></html>
`);
