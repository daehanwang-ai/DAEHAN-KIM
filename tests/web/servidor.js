// Sirve la página como en producción (Hosting, con su política de seguridad intacta) y pone los emuladores en la misma dirección.
// HTTPS porque el cifrado del navegador solo funciona en páginas seguras. Para probar a mano: npm run local
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SITE = "https://127.0.0.1:5001";
const TARGETS = [["/emulador/firestore", 8085], ["/emulador/auth", 9099], ["", 5000]];

export function serve(port = 5001) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "semex-"));
  const [key, cert] = ["llave.pem", "certificado.pem"].map((name) => path.join(folder, name));
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=127.0.0.1", "-keyout", key, "-out", cert], { stdio: "ignore" });
  const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (request, response) => {
    const [prefix, target] = TARGETS.find(([start]) => request.url.startsWith(start));
    const relay = http.request({ agent: false, host: "127.0.0.1", port: target, method: request.method, path: request.url.slice(prefix.length) || "/", headers: { ...request.headers, host: `127.0.0.1:${target}` } }, (reply) => {
      response.writeHead(reply.statusCode, reply.headers);
      reply.pipe(response);
    });
    relay.on("error", () => { if (!response.headersSent) response.writeHead(502); response.end(); });
    response.on("close", () => { if (!response.writableFinished) relay.destroy(); }); // al recargar, el navegador abandona peticiones
    request.pipe(relay);
  });
  server.keepAliveTimeout = 120_000; // no cerrar conexiones que el navegador va a reutilizar
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await serve();
  console.log(`SEMEX con los emuladores: ${SITE}`);
}
