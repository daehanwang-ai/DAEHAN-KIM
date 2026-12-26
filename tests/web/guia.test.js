// Asistente del reglamento: encuentra la regla correcta en español y en coreano, y se calla cuando no sabe. Ejecutar: npm run logica
import { test } from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { DEMO_RULES } from "../../demo/reglas-ejemplo.js";
import { createGuide, topicsOf } from "../../web/js/guia.js";
import { readDocx, splitRules } from "../../web/js/reglas-texto.js";

const RULES = [
  ["vac", "Artículo 20. Vacaciones", "El personal con un año de servicio disfruta de doce días laborables de vacaciones. Cada año aumentan dos días hasta llegar a veinte."],
  ["pedir", "Artículo 21. Solicitud de vacaciones", "Las vacaciones se solicitan al supervisor con quince días de anticipación, en el formato de Recursos Humanos."],
  ["tarde", "Artículo 12. Retardos", "Hay diez minutos de tolerancia. Tres retardos en un mes equivalen a una falta."],
  ["falta", "Artículo 13. Faltas injustificadas", "Más de tres faltas en treinta días sin permiso o causa justificada son motivo de rescisión."],
  ["extra", "Artículo 30. Pago de tiempo extra", "Las primeras nueve horas extra de la semana se pagan al doble y las siguientes al triple."],
  ["uniforme", "Artículo 40. Uniforme y calzado", "El uniforme completo y el calzado de seguridad son obligatorios dentro de la planta. Se entregan dos juegos al año."],
  ["celular", "Artículo 41. Teléfonos celulares", "No se permite usar el celular en la línea de producción. Se guarda en el casillero."],
  ["agui", "Artículo 50. Aguinaldo", "Se pagan quince días de salario antes del 20 de diciembre."],
  ["baja", "Artículo 60. Incapacidad por enfermedad", "La incapacidad del IMSS se entrega a Recursos Humanos dentro de las primeras veinticuatro horas."],
  ["foto", "Artículo 70. Fotografías", "Está prohibido tomar fotografías o video dentro de la planta sin autorización."],
].map(([id, title, text]) => ({ id, title, text, source: "Reglamento de ejemplo" }));
RULES.push({ id: "qa-gafete", title: "¿Qué hago si pierdo mi gafete?", text: "Repórtalo en Vigilancia. La reposición tarda un día.", titleKo: "사원증을 잃어버리면 어떻게 합니까?", textKo: "경비실에 신고하십시오. 재발급에 하루가 걸립니다.", ask: ["perdí mi credencial", "출입증 분실"], source: "" });
const guide = createGuide(RULES);
const ask = (question) => { const reply = guide.answer(question); return reply.kind === "answer" ? reply.entry.id : reply.kind === "maybe" ? `¿${reply.options.map(({ id }) => id).slice(0, 2).join()}?` : "nada"; };

test("preguntas en español: con otras palabras, sin acentos y con faltas de ortografía", () => {
  for (const [question, id] of [
    ["¿Cuántos días de vacaciones me tocan?", "vac"], ["como pido mis vacaciones", "pedir"], ["¿qué pasa si llego tarde?", "tarde"], ["cuanto pagan las horas extras", "extra"], ["¿puedo usar mi telefono en la linea?", "celular"],
    ["zapatos de seguridad", "uniforme"], ["cuando dan el aguinaldo", "agui"], ["me enfermé, donde entrego mi incapacidad", "baja"], ["se puede tomar fotos", "foto"], ["perdi mi credencial", "qa-gafete"], ["incapasidad del imss", "baja"], ["cuantas faltas para que me corran", "falta"],
  ]) assert.equal(ask(question), id, question);
});

test("preguntas en coreano sobre un reglamento en español", () => {
  for (const [question, id] of [["연차 며칠이에요?", "vac"], ["휴가 신청은 어떻게 하나요", "pedir"], ["지각하면 어떻게 되나요?", "tarde"], ["잔업 수당 얼마예요", "extra"], ["공장에서 핸드폰 써도 되나요?", "celular"], ["작업복 꼭 입어야 합니까", "uniforme"], ["사진 찍어도 되나요", "foto"], ["사원증 분실했어요", "qa-gafete"], ["병가 서류 어디에 내나요", "baja"]]) assert.equal(ask(question), id, question);
});

test("si no sabe, lo dice; si duda, pregunta", () => {
  for (const question of ["¿Quién ganó el partido?", "receta de pozole", "비트코인 가격", "asdfgh", "", "¿?"]) assert.equal(ask(question), "nada", question);
  assert.match(ask("vacaciones"), /^¿.*vac.*\?$/, "una palabra que vale para dos artículos");
  assert.equal(createGuide([]).answer("vacaciones").kind, "none");
});

test("respuesta: solo la parte que contesta cuando el artículo es largo, y el texto completo a la mano", () => {
  const long = { id: "largo", title: "Artículo 5. Horarios", text: `${"El comedor atiende a todo el personal en su horario. ".repeat(12)}\nEl turno de noche empieza a las 22:00 y termina a las 06:00.\n${"Las áreas comunes se limpian cada día. ".repeat(12)}`, source: "" };
  const reply = createGuide([...RULES, long]).answer("¿a qué hora empieza el turno de noche?");
  assert.equal(reply.entry.id, "largo");
  assert.ok(reply.excerpt.includes("22:00") && reply.excerpt.length < 500, reply.excerpt);
  assert.equal(guide.answer("cuanto pagan las horas extras").excerpt, "");
});

test("documento: se parte por artículos, en español o en coreano, y une los renglones cortados del PDF", () => {
  const parts = splitRules("REGLAMENTO INTERIOR\n\nCAPÍTULO I\nDisposiciones generales\nArtículo 1. Objeto. Este reglamento es\nobligatorio para todo el personal.\nArtículo 2.- El personal debe portar su gafete\na) en el acceso\nb) en el comedor\n\nArt. 3 Horarios\nEl turno inicia a las 07:00.", "Reglamento.pdf");
  assert.deepEqual(parts.map(({ title, text }) => [title, text]), [
    ["Artículo 1. Objeto", "Este reglamento es obligatorio para todo el personal."], ["Artículo 2", "El personal debe portar su gafete\na) en el acceso\nb) en el comedor"], ["Art. 3 Horarios", "El turno inicia a las 07:00."],
  ]);
  assert.ok(parts.every(({ source, id }) => source === "Reglamento.pdf" && id));
  assert.equal(new Set(parts.map(({ id }) => id)).size, 3);
  assert.deepEqual(splitRules("제1장 총칙\n제1조(목적) 이 규칙은 근로조건을 정한다.\n제2조 (휴가)\n① 1년 근속 시 12일을 준다.\n② 매년 2일씩 늘어난다.", "내규").map(({ title, text }) => [title, text]), [["제1조(목적)", "이 규칙은 근로조건을 정한다."], ["제2조 (휴가)", "① 1년 근속 시 12일을 준다.\n② 매년 2일씩 늘어난다."]]);
  const plain = splitRules("Vacaciones\nDoce días el primer año.\n\nUniforme\nEs obligatorio en planta.", "Guía");
  assert.deepEqual(plain.map(({ title, text }) => [title, text]), [["Vacaciones", "Doce días el primer año."], ["Uniforme", "Es obligatorio en planta."]], "sin artículos: por apartados");
  assert.deepEqual(splitRules("  \n ", "x"), []);
});

test("preguntas como se escriben de verdad, sobre reglas en los dos idiomas", () => {
  const both = createGuide(DEMO_RULES);
  const got = (question) => { const reply = both.answer(question); return reply.kind === "answer" ? Number(reply.entry.id.split("-")[1]) : reply.kind; };
  for (const [question, id] of [["cuantas vacaciones me tocan", 4], ["cuándo puedo pedir vacaciones", 5], ["me pagan prima vacacional?", 6], ["a que hora entra el turno 2", 9], ["que pasa si falto", 10], ["me dieron incapacidad en el seguro que hago", 11], ["cuanto pagan el tiempo extra", 14], ["pagan mas el domingo?", 15], ["cuando pagan aguinaldo", 17],
    ["que dia depositan la nomina", 18], ["me voy a casar, me dan dias?", 22], ["se murio mi papá cuantos dias me dan", 22], ["se rompieron mis zapatos", 27], ["cuanto cuesta reponer el gafete", 33], ["como renuncio", 36], ["puedo traer a mi perro", "none"], ["quien es el presidente", "none"],
    ["연차 며칠이야?", 4], ["연차 어떻게 신청해?", 5], ["휴가비 나와?", 6], ["2조 출근 시간 몇시야", 9], ["결근하면 월급 깎여?", 10], ["아파서 병원 갔는데 진단서 어디에 내", 11], ["연장근무 하면 얼마 더 줘?", 14], ["일요일에 일하면 수당 더 나와?", 15], ["월급날 언제야", 18], ["결혼하면 며칠 쉬어?", 22], ["아기 낳으면 휴가 있어?", 22],
    ["작업복 몇 벌 줘", 27], ["안전화 찢어졌는데 교환돼?", 27], ["핸드폰 써도 돼?", 30], ["사원증 잃어버렸어", 33], ["퇴사하려면 어떻게 해", 36], ["기숙사에 강아지 키워도 돼?", "none"], ["비트코인 얼마야", "none"]]) assert.equal(got(question), id, question);
});
test("lo que ya está publicado: menú, tiempo extra, camión y calendario", () => {
  const topics = (question) => Object.entries(topicsOf(question)).filter(([, is]) => is).map(([name]) => name).sort().join();
  for (const [question, expected] of [["내일 점심 뭐야", "isTomorrow,menu"], ["오늘 메뉴", "menu"], ["que hay de comer mañana", "isTomorrow,menu"], ["포사다 언제야", "agenda"], ["1월 5일 쉬어?", "agenda"], ["이번주 일요일 연장근무 있어?", "extra"], ["cuando hay tiempo extra", "extra"], ["버스 몇시에 와", "bus"], ["a que hora pasa el camion", "bus"], ["hola", "isGreeting"], ["감사합니다", "isThanks"], ["hay un incendio", "isEmergency"], ["연차 며칠이야", ""], ["como pido vacaciones", ""]]) assert.equal(topics(question), expected, question);
});

test("documento pegado en un solo renglón, por cláusulas o con apartados numerados", () => {
  const titles = (text) => splitRules(text, "x").map(({ title, text: body }) => [title, body]);
  assert.deepEqual(titles("제1조 (연차) 1년 근속 시 12일을 준다. 제2조 (지각) 10분까지 허용한다. 제5조에 따라 처리한다."), [["제1조 (연차)", "1년 근속 시 12일을 준다."], ["제2조 (지각)", "10분까지 허용한다. 제5조에 따라 처리한다."]]);
  assert.deepEqual(titles("Artículo 1. Horario. Se entra a las 07:00. Artículo 2. Faltas. Se avisa conforme al Artículo 1. Siempre."), [["Artículo 1. Horario", "Se entra a las 07:00."], ["Artículo 2. Faltas", "Se avisa conforme al Artículo 1. Siempre."]]);
  assert.deepEqual(titles("CLÁUSULA PRIMERA.- Jornada. Son 48 horas a la semana.\nCLÁUSULA DÉCIMA SEGUNDA.- El pago es quincenal."), [["CLÁUSULA PRIMERA. Jornada", "Son 48 horas a la semana."], ["CLÁUSULA DÉCIMA SEGUNDA", "El pago es quincenal."]]);
  assert.deepEqual(titles("REGLAS GENERALES\n1. Horario de trabajo\nLa entrada es a las 07:00.\n1.1 Hay 10 minutos de tolerancia.\n2. Vacaciones\nSon 12 días.\n3. 휴대폰 사용\n작업 중에는 사물함에 보관한다."), [["1. Horario de trabajo", "La entrada es a las 07:00.\n1.1 Hay 10 minutos de tolerancia."], ["2. Vacaciones", "Son 12 días."], ["3. 휴대폰 사용", "작업 중에는 사물함에 보관한다."]]);
});

/** Un .docx mínimo: un zip con word/document.xml comprimido. */
function docx(xml) {
  const name = Buffer.from("word/document.xml");
  const packed = zlib.deflateRawSync(Buffer.from(xml));
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(Buffer.byteLength(xml), 22); local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10); central.writeUInt32LE(packed.length, 20); central.writeUInt32LE(Buffer.byteLength(xml), 24); central.writeUInt16LE(name.length, 28); central.writeUInt32LE(0, 42);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 10); end.writeUInt32LE(46 + name.length, 12); end.writeUInt32LE(30 + name.length + packed.length, 16);
  return new Uint8Array(Buffer.concat([local, name, packed, central, name, end]));
}
test("Word: lee los párrafos, también con tabuladores y símbolos", async () => {
  const xml = '<w:document><w:body><w:p><w:r><w:t>Artículo 1. Horario</w:t></w:r></w:p><w:p w:rsidR="1"><w:r><w:t xml:space="preserve">Entrada </w:t></w:r><w:r><w:t>07:00 &amp; salida</w:t><w:tab/><w:t>16:00</w:t></w:r></w:p></w:body></w:document>';
  assert.equal(await readDocx(docx(xml)), "Artículo 1. Horario\nEntrada 07:00 & salida\t16:00");
  await assert.rejects(readDocx(new Uint8Array(Buffer.from("no es un zip"))), /Word/);
});
