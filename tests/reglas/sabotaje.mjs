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
  ["propietario que ve quién calificó", " && resource.data.slot.matches('^.{10}_(voc|ask_[a-z]+_[a-z]+)$')", ""],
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
  ["archivos en otra área", "allow create: if controls(request.resource.data.area) && isNewId(id)", "allow create: if request.auth != null && isNewId(id)"],
  ["proveedores que publican como el propietario", "part == 'master' ? isOwner() : manages(part)", "part == 'master' ? request.auth != null : manages(part)"],
  ["el mismo número escrito de dos formas", "number.matches('^[A-Z1-9][A-Z0-9]{1,11}$')", "true"],
  ["contraseñas de empleados a la vista de proveedores", "allow read, delete: if isOwner();", "allow delete: if isOwner();\n      allow read: if request.auth != null;"],
  ["proveedores que eliminan cuentas", "allow read, delete: if isOwner();", "allow read: if isOwner();\n      allow delete: if request.auth != null;"],
  ["proveedores que crean cuentas", "(isOwner() || joins(number, request.resource.data))", "(request.auth != null || joins(number, request.resource.data))"],
  ["proveedores que abren entradas", "(isOwner() || isFirst(id, request.resource.data) ||", "(request.auth != null || isFirst(id, request.resource.data) ||"],
  ["proveedores que cierran entradas", "allow delete: if (isOwner() && isHex(id))", "allow delete: if (request.auth != null && isHex(id))"],
  ["lista de entradas a la vista", "match /login/{id} {\n      allow get: if isHex(id);", "match /login/{id} {\n      allow read: if true;"],
  ["contraseñas de paneles a la vista de proveedores", "allow read: if isOwner();\n      allow write", "allow read: if request.auth != null;\n      allow write"],
  ["materiales cambiados por otra área", "return (name == 'mro' && manages('mro'))", "return (name == 'mro' && request.auth != null)"],
  ["votos sin talón", "&& stub.at == request.time\n        && stub.about == area + '/'", "&& stub.about == area + '/'"],
  ["votos con el talón de otra pregunta", "\n        && stub.about == area + '/' + ballot", ""],
  ["totales de tiempo extra que no están en la lista", "\n        && (!ballot.matches('^extra-.*$') || isListed(ballot[6:ballot.size()], stub.key, d.tag.split('[|]')[1]));", ";"],
  ["talones con la llave de otra persona", "&& id == receiptOf(d.key, d.about)", ""],
  ["talones sin cuenta", "&& id == receiptOf(d.key, d.about)\n        && isPerson(d);", "&& id == receiptOf(d.key, d.about);"],
  ["proveedores que confirman su propio trabajo", /\n {8}&& resource\.data\.receipt in \[.*\];/, ";"],
  ["VOC que se reabren sin haberse resuelto", "&& resource.data.status == 'done'\n", "\n"],
  ["fotos del trabajo subidas por cualquiera", "return manages(area)\n        && getAfter", "return getAfter"],
  ["tableros en vivo sin límite", "fits(d[d.last], 'board', 40)", "true"],
  ["contraseñas de empleado muy cortas", "d.password.size() >= 6 && ", ""],
  // Registro y datos de las personas
  ["registro con datos a medias", "return d.self == true && isComplete(d)", "return d.self == true"],
  ["registro con una entrada que dice otra cosa", " && profileOf(person) == profileOf(d)\n        && !exists", "\n        && !exists"],
  ["números dados de baja que regresan solos", "\n        && !exists(/databases/$(database)/documents/left/$(number))", ""],
  ["registro de quien no está en la lista o con el registro cerrado", "(mode == 'open' || (mode == 'list' && exists(/databases/$(database)/documents/roster/$(number))))", "true"],
  ["cuentas que cambia cualquiera", "return d.diff(resource.data).affectedKeys().hasOnly(['name', 'phone', 'dept'])\n        && ", "return "],
  ["cuentas que no coinciden con su entrada", "\n        && profileOf(getAfter(/databases/$(database)/documents/login/$(resource.data.login)).data) == profileOf(d);", ";"],
  ["personas que se cambian solas de departamento", " && resource.data.get('dept', '') in ['', d.dept]", ""],
  ["lista de empleados que borra cualquiera", "allow delete: if isOwner() || isJoining(number);", "allow delete: if true;"],
  // Contraseña que cambia la propia persona
  ["contraseña que cambia quien no conoce la anterior", "\n        && exists(before) && !existsAfter(before)", ""],
  ["cambio de contraseña que toca otros datos", "\n        && d.diff(resource.data).affectedKeys().hasOnly(['password', 'login', 'changedAt', 'own'])", ""],
  ["contraseña nueva sin su entrada", "\n        && next.number == number && next.key == d.key && profileOf(next) == profileOf(d);", ";"],
  ["segunda entrada para una cuenta que ya existe", "return get(account).data.login != id && getAfter(account).data.login == id && getAfter(account).data.key == d.key;", "return exists(account);"],
  ["entradas que cierra cualquiera", "return get(account).data.login == id && getAfter(account).data.login != id;", "return true;"],
  // Tiempo extra
  ["inscritos a la vista de proveedores", "allow list: if isHr();", "allow list: if request.auth != null;"],
  ["inscripciones después del cierre", "request.time.toMillis() < extra.closes && ", ""],
  ["inscripciones a un día cancelado", " && extra.cancelled == false", ""],
  ["inscripciones de otro departamento", " && (extra.depts.size() == 0 || d.dept in extra.depts)", ""],
  ["inscripciones con otro nombre", "\n        && [d.number, d.name, d.dept] == [person.number, person.name, person.dept]", ""],
  ["inscripciones a nombre de otra persona", "\n        && id == receiptOf(stub.key, 'extra/' + event)", ""],
  ["inscripciones que no se suman al total", "\n        && getAfter(/databases/$(database)/documents/areas/general/votes/$(d.vote)).data.tag == 'extra-' + event + '|' + d.state", ""],
  ["RH que cambia el día de tiempo extra", "return onlyChanges(['worked', 'workedAt']) && ", "return "],
  // Solicitudes por zona o por servicio
  ["solicitudes de zonas que no existen", " && d.get('zone', '') in zones()", ""],
  ["solicitudes de servicios que no existen", "d.topic in services()", "true"],
  ["solicitudes con el recibo de otra zona", "usesReceipt(request.resource.data, askSlot(area, request.resource.data), id)", "receipt(request.resource.data.receipt).item == id"],
  ["solicitudes de más con recibos inventados", "|ask_[a-z]+_[a-z]+|visit_[0-9])$')", "|ask_.*|visit_[0-9])$')"],
  // Camión
  ["pasajeros a la vista de otras áreas", "allow list: if manages('transporte');", "allow list: if request.auth != null;"],
  ["lugares con datos de otra persona", "\n        && [d.number, d.name, d.phone, d.dept] == [person.number, person.name, person.phone, person.dept];", ";"],
  ["lugares apartados con el talón de otra cosa", "\n        && stub.about == 'bus/' + d.when", ""],
  ["lugares que quita cualquiera", "allow delete: if isOwner() || (resource.data.when != 'week' && freshStub(id).at == request.time);", "allow delete: if true;"],
  ["borrar la inscripción para elegir otra parada", "resource.data.when != 'week' && freshStub(id)", "freshStub(id)"],
  ["elegir parada más de una vez", "isRider(id, request.resource.data) && keepsStop(request.resource.data)", "isRider(id, request.resource.data)"],
  ["permiso para elegir otra parada que no se gasta", "(d.free == false && (old.get('free', false) ||", "((old.get('free', false) ||"],
  ["permiso para elegir otra parada que se da la misma persona", "(isSame && (d.free == false || d.free == old.free))", "isSame"],
  ["paradas que ya no están y no se pueden cambiar", " || isGone(old.route + '|' + old.stop)", ""],
  ["rutas vencidas que no se pueden cambiar", " || part.stops[stop] < today()", ""],
  ["permiso que da otra área", "(manages('transporte') && onlyChanges(['free']))", "(request.auth != null && onlyChanges(['free']))"],
  ["transporte que cambia la parada de alguien", "manages('transporte') && onlyChanges(['free'])", "manages('transporte')"],
  ["quien ya no sube y se sigue contando", "(d.when == 'week' && d.days.size() == 0 ? 'off' : d.when)", "d.when"],
  // Visitas
  ["visitas a la vista de otras áreas", "allow list: if manages('vigilancia');", "allow list: if request.auth != null;"],
  ["visitas que autoriza cualquiera", "allow update: if isOwner() && isDecision", "allow update: if isDecision"],
  ["visitas que autoriza vigilancia", "allow update: if isOwner() && isDecision", "allow update: if manages('vigilancia') && isDecision"],
  ["decisiones que cambian quién viene", "return onlyChanges(['status', 'reply', 'decidedAt'])\n        && ", "return "],
  ["visitas a nombre de otra persona", "\n        && [d.number, d.host, d.phone, d.dept] == [paper.number, host.name, host.phone, host.dept] && isComplete(host)", ""],
  ["visitas con el recibo de otra cosa", " && paper.slot.matches('^' + today() + '_visit_[0-9]$')", ""],
  ["más de diez visitas al día", "|visit_[0-9])$')", "|visit_[0-9]+)$')\n        && true"],
  ["visitas que nacen autorizadas", "\n        && d.status == 'new' && d.reply == '';\n    }\n    function isDecision", ";\n    }\n    function isDecision"],
  ["visitas para un día que ya pasó", " && d.day >= today()", ""],

  ["quién no subió, a la vista de otras áreas", "allow read: if manages('transporte');", "allow read: if request.auth != null;"],
  ["listas de abordaje que escribe otra área", "allow create, update: if manages('transporte') && isBoarding", "allow create, update: if request.auth != null && isBoarding"],
  // Reglamento
  ["llave del reglamento a la vista", "match /gate/{n} {\n      allow get: if isHr();", "match /gate/{n} {\n      allow get: if true;"],
  ["llave del reglamento con un talón de otra cosa", " && stub.about == 'gate/reglas'", ""],
  ["llave del reglamento que cambia cualquiera", "return onlyChanges(['by']) && stub.at", "return stub.at"],
  ["preguntas a la vista de proveedores", "allow read, delete: if isHr();", "allow read, delete: if request.auth != null;"],
  ["preguntas sin límite por día", "'/[0-4]$'", "'/[0-9]+$'"],
  ["VOC que cualquiera marca como leídos", "(manages(area) && (isReply(request.resource.data) || isSeen(request.resource.data)))", "(manages(area) && isReply(request.resource.data)) || isSeen(request.resource.data)"],
  ["proveedores que se hacen propietarios", "allow create, update: if isOwner() && isArea(id) && isAccess", "allow create, update: if request.auth != null && isAccess"],
];

// PARTE=2/3 revisa solo el segundo tercio: así caben en el tiempo de GitHub
const [part, parts] = (process.env.PARTE ?? "1/1").split("/").map(Number);
const mine = SABOTAGE.filter((_, i) => i % parts === part - 1);
const run = () => spawnSync("npm", ["run", "reglas"], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
let missed = 0;
try {
  if (run().status !== 0) throw new Error("Las pruebas ya fallaban sin sabotaje");
  for (const [name, rule, change] of mine) {
    const broken = original.replace(rule, () => change);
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
console.log(`${mine.length - missed} de ${mine.length} protecciones vigiladas por las pruebas`);
process.exit(missed ? 1 : 0);
