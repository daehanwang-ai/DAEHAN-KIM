// ¿Las pruebas de seguridad sirven? Quita una protección a la vez y comprueba que alguna prueba falla. Ejecutar: npm run sabotaje
import { spawnSync } from "node:child_process";
import fs from "node:fs";

const file = new URL("../../firestore.rules", import.meta.url);
const original = fs.readFileSync(file, "utf8");
const SABOTAGE = [
  ["un envío sin recibo", "return isHex(d.receipt) && receipt(d.receipt).slot == slot && receipt(d.receipt).item == id;", "return true;"],
  ["un recibo que sirve para otro envío", " && receipt(d.receipt).item == id;", ";"],
  ["un recibo que sirve para otra área", "receipt(d.receipt).slot == slot && ", ""],
  ["recibos de otro día", "&& d.slot[0:10] == today()", ""],
  ["recibos sin cuenta", "&& isPerson(d);", ";"],
  ["recibos con la llave de otra persona", "person.key == d.key && ", ""],
  ["recibos a nombre de otra persona", " && person.number == d.number;", ";"],
  ["proveedores que ven quién escribió un VOC", "allow get: if isOwner() && resource.data.slot", "allow get: if request.auth != null && resource.data.slot"],
  ["propietario que ve quién calificó", " && resource.data.slot.matches('^.{10}_voc$')", ""],
  ["etiquetas del tablero infladas", /&& d\.tags == tagsOf.*;/, ";"],
  ["malas calificaciones sin motivo", "&& (d.stars > 2 || d.aspect != '')", ""],
  ["un menú con cualquier texto", "&& d.menu.matches('^[a-z]{0,20}$')", ""],
  ["proveedores que borran calificaciones", "allow delete: if isOwner();", "allow delete: if manages(area);"],
  ["proveedores que entran a otra área", "(isOwner() || holds(area))", "request.auth != null"],
  ["contraseñas anteriores que siguen sirviendo", "&& get(/databases/$(database)/documents/access/$(id)).data.uid == request.auth.uid;", ";"],
  ["proveedores que cambian el texto de un VOC", "hasOnly(['status', 'reply', 'due', 'repliedAt', 'updatedAt', 'fixed'])", "hasOnly(['status', 'reply', 'due', 'repliedAt', 'updatedAt', 'fixed', 'text'])"],
  ["mejorar la hora de la primera respuesta", /&& d\.repliedAt == \(.*\);/, ";"],
  ["fotos agregadas al VOC de otra persona", "return !exists(voc) && getAfter(voc).data.photo == true", "return true"],
  ["proveedores que cambian la página de otra área", "&& d.diff(resource.data).affectedKeys().hasOnly([d.last, 'last'])", ""],
  ["archivos en otra área", "allow create: if manages(request.resource.data.area) && isNewId(id)", "allow create: if request.auth != null && isNewId(id)"],
  ["el mismo número escrito de dos formas", "number.matches('^[A-Z1-9][A-Z0-9]{1,11}$')", "true"],
  ["contraseñas de empleados a la vista de proveedores", "allow read, delete: if isOwner();", "allow delete: if isOwner();\n      allow read: if request.auth != null;"],
  ["proveedores que eliminan cuentas", "allow read, delete: if isOwner();", "allow read: if isOwner();\n      allow delete: if request.auth != null;"],
  ["proveedores que crean cuentas", "allow create, update: if isOwner() && isAccount", "allow create, update: if request.auth != null && isAccount"],
  ["proveedores que abren entradas", "allow create, update: if isOwner() && isHex(id)", "allow create, update: if request.auth != null && isHex(id)"],
  ["proveedores que cierran entradas", "allow delete: if isOwner() && isHex(id);", "allow delete: if request.auth != null && isHex(id);"],
  ["lista de entradas a la vista", "match /login/{id} {\n      allow get: if isHex(id);", "match /login/{id} {\n      allow read: if true;"],
  ["contraseñas de paneles a la vista de proveedores", "allow read: if isOwner();\n      allow write", "allow read: if request.auth != null;\n      allow write"],
  ["materiales cambiados por otra área", "return (name == 'mro' && manages('mro'))", "return (name == 'mro' && request.auth != null)"],
  ["votos sin talón", "&& stub.at == request.time\n        && stub.about == area + '/'", "&& stub.about == area + '/'"],
  ["votos con el talón de otra pregunta", "\n        && stub.about == area + '/' + d.tag.split('[|]')[0];", ";"],
  ["talones con la llave de otra persona", "&& id == receiptOf(d.key, d.about)", ""],
  ["talones sin cuenta", "&& id == receiptOf(d.key, d.about)\n        && isPerson(d);", "&& id == receiptOf(d.key, d.about);"],
  ["proveedores que confirman su propio trabajo", "&& receiptOf(stub.key, resource.data.day + '_voc') == resource.data.receipt;", ";"],
  ["VOC que se reabren sin haberse resuelto", "&& resource.data.status == 'done'\n", "\n"],
  ["fotos del trabajo subidas por cualquiera", "return manages(area)\n        && getAfter", "return getAfter"],
  ["tableros en vivo sin límite", "fits(d[d.last], 'board', 40)", "true"],
  ["contraseñas de empleado muy cortas", "d.password.size() >= 6 && ", ""],
  ["proveedores que se hacen propietarios", "allow create, update: if isOwner() && isArea(id) && isAccess", "allow create, update: if request.auth != null && isAccess"],
];

const run = () => spawnSync("npm", ["run", "reglas"], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
let missed = 0;
try {
  if (run().status !== 0) throw new Error("Las pruebas ya fallaban sin sabotaje");
  for (const [name, part, change] of SABOTAGE) {
    const broken = original.replace(part, change);
    if (broken === original) throw new Error(`No se encontró en las reglas: ${name}`);
    fs.writeFileSync(file, broken);
    const { status, stdout } = run();
    const caught = status !== 0 && /✖/.test(stdout) && !/Error compiling rules/.test(stdout);
    if (!caught) missed++;
    console.log(`${caught ? "✔ detectado" : "✖ NO DETECTADO"}: ${name}`);
  }
} finally {
  fs.writeFileSync(file, original);
}
console.log(`${SABOTAGE.length - missed} de ${SABOTAGE.length} protecciones vigiladas por las pruebas`);
process.exit(missed ? 1 : 0);
