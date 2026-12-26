// Asistente del reglamento: busca en lo que cargó Recursos Humanos y contesta con ese texto, sin inventar nada.
// Funciona en el teléfono, sin mandar la pregunta a ningún servicio. Pruebas: tests/web/guia.test.js
import { plain } from "./logic.js";

/** Palabras que quieren decir lo mismo, en español y en coreano: así una pregunta en un idioma encuentra una regla escrita en el otro. */
const CONCEPTS = [
  ["vacaciones,descanso anual", "휴가,연차,월차"], ["solicitar,solicito,solicitud,pedir,pido,tramitar,tramite,formato,anticipacion", "신청,요청,양식"], ["falta,faltar,inasistencia,ausencia,ausentarse", "결근,무단"], ["retardo,llegar tarde,llego tarde,impuntual,tolerancia,puntualidad", "지각,늦"],
  ["tiempo extra,hora extra,horas extra,horas extras,jornada extraordinaria", "연장근무,잔업,특근,초과근무,오버타임"], ["pago,pagar,pagan,nomina,salario,sueldo,quincena,cobrar", "급여,월급,임금,수당,지급,명세서"], ["uniforme,ropa,vestimenta,vestir,bata", "유니폼,작업복,복장,옷"], ["calzado,zapato,bota,tenis", "안전화,신발"],
  ["permiso,licencia,autorizacion", "허가,조퇴,외출,승인"], ["aguinaldo", "아기날도,연말상여,연말 보너스"], ["incapacidad,imss,enfermedad,enfermo,enferme,enferma,medico", "병가,아프,아파,병원,질병,진단서"], ["comedor,comida,comer,alimento,desayuno,cena", "식당,식사,점심,저녁,밥"],
  ["camion,transporte,ruta,autobus", "버스,셔틀,통근,노선"], ["gafete,credencial,identificacion", "사원증,출입증,명찰"], ["perder,perdi,pierdo,extraviar,extravio,robo", "분실,잃어,도난"], ["celular,telefono,movil,audifono", "핸드폰,휴대폰,전화기,이어폰"], ["fumar,cigarro,tabaco,vapear", "흡연,담배"],
  ["alcohol,droga,antidoping,ebrio,embriaguez", "음주,술,마약,약물"], ["embarazo,maternidad,lactancia,embarazada,parto", "임신,출산,수유,산전"], ["paternidad,nacimiento", "배우자,육아,아빠"], ["renuncia,renunciar,finiquito,liquidacion", "퇴사,사직,퇴직,그만두"], ["despido,rescision,despedir,corran,correr", "해고,짤리,잘리"],
  ["horario,turno,jornada,entrada,salida", "근무시간,출근,퇴근,교대,근무조"], ["receso,pausa,descanso", "휴게,쉬는,휴식"], ["festivo,feriado,inhabil", "공휴일,휴일,명절"], ["sancion,castigo,amonestacion,acta administrativa,suspension,disciplina", "징계,경고,처벌"], ["accidente,lesion,riesgo", "사고,부상,다치,다쳤,산재"], ["seguridad,proteccion,epp,casco,lentes,guante", "안전,보호구,보안경,장갑"],
  ["capacitacion,curso,entrenamiento,induccion", "교육,연수,훈련"], ["estacionamiento,estacionar,coche,automovil", "주차,자동차"], ["locker,casillero,pertenencia", "락커,라커,사물함,소지품"], ["prestamo,caja de ahorro,fonacot", "대출,저축"], ["vales,despensa", "상품권,식료품"], ["utilidades,ptu,reparto", "이익배분,이익공유"], ["bono,premio,incentivo", "보너스,상여,장려금,만근"],
  ["luto,fallecimiento,defuncion,duelo", "장례,사망,상중,조사"], ["matrimonio,boda,casarse", "결혼"], ["acoso,hostigamiento,discriminacion,denuncia", "괴롭힘,성희롱,고충"], ["dormitorio,habitacion,vivienda", "기숙사,숙소"], ["visita,visitante,invitado", "방문,손님,외부인"], ["foto,fotografia,camara,grabar,video", "사진,촬영,카메라,녹화,찍"], ["confidencial,secreto,informacion", "기밀,보안,비밀"],
  ["computadora,laptop,internet,correo,usb", "컴퓨터,노트북,메일,인터넷"], ["contrato,periodo de prueba", "계약,수습,정규직"], ["constancia,carta laboral,comprobante", "증명서,재직,경력"], ["recursos humanos,rh", "인사과,인사팀"], ["quien,responsable,supervisor,jefe", "담당,상사,반장"],
].map(([es, ko], n) => ({ id: `#${n}`, words: es.split(/[ ,]/), es: es.split(",").map((phrase) => phrase.split(" ").map(stem)), ko: ko.split(",") }));

const CONCEPT_WORDS = CONCEPTS.flatMap(({ words }) => words);
const STOP = new Set("a al algo ante antes aqui asi aun cada como con cual cuales cuando cuanta cuantas cuanto cuantos cuesta da dan de debe debo del desde dia dias donde dos durante e el ella ellos en entre era es esa ese eso esta estan este esto fue ha hace hacer hago han hasta hay haya he hola la las le les lo los mas me mi mis mucho muy necesito ni no nos o otra otro para pasa pero poder podemos por porque pueda puede pueden puedo pues que quiero saber se sea ser si sin sobre son soy su sus tambien tan te tener tengo ti tomar sacar llevar traer entrego entregar tiene tienen toca tocan todo todos tu tus un una uno unos usar va van voy y ya yo favor gracias empresa planta reglamento regla".split(" "));
const STOP_KO = new Set("며칠 몇 몇일 얼마 언제 어디 어디서 어디에 누구 어떻게 무엇 뭐 뭘 왜 수 있어 있어요 있나 있습니까 되나 되나요 됩니까 돼 돼요 하나 하나요 합니까 하면 하는 해도 해야 써도 알려줘 알려 궁금 제가 저 저는 우리 회사 공장 규정 내규 대해 대한 관련 좀 꼭 및 또는 그리고 안녕 안녕하세요 감사합니다 내나 내나요 입어야 입나 어떤 무슨 가능 가능한가요 방법 서류 제출 제출하나요".split(" "));
const ENDINGS = /(이에요|예요|인가요|인가|입니까|습니까|합니까|하나요|되나요|했어요|해요|어요|아요|나요|까요|에서|으로|부터|까지|에게|한테|처럼|보다|마다|하고|하면|되면|은|는|이|가|을|를|에|의|로|와|과|도|만|요)$/;

/** Raíz aproximada: vacación y vacaciones, foto y fotos, pago y pagan. */
function stem(word) {
  const cut = word.replace(/(amientos?|imientos?|aciones|acion|iciones|icion|idades|idad|mente|ando|iendo|aron|ieron|ados?|adas?|idos?|idas?)$/, "");
  const root = cut !== word && cut.length >= 4 ? cut : word.replace(/(?<=\p{L}{3})(?<=[^aeiou])es$|(?<=\p{L}{3})s$/u, "");
  return root.length >= 4 ? root.replace(/(an|en|ar|er|ir|a|e|o)$/, "") : root;
}
const wordsOf = (text) => plain(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const isKorean = (word) => /[가-힣]/.test(word);
const bare = (word) => { let root = word; for (let n = 0; n < 2; n++) { const next = root.replace(ENDINGS, ""); if (next.length >= 2) root = next; } return root; };

/** [{ token, weight, isSoft }]: raíces, ideas (#n) y, en coreano, pares de sílabas. isSoft: ayuda a ordenar, pero no hace falta que aparezca. */
function tokensOf(text) {
  const words = wordsOf(text);
  const stems = words.map((word) => (isKorean(word) ? bare(word) : stem(word)));
  const covered = new Set();
  const tokens = [];
  for (const { id, es, ko } of CONCEPTS) {
    let isFound = false;
    for (const phrase of es) for (let i = 0; i + phrase.length <= stems.length; i++) if (phrase.every((part, n) => stems[i + n] === part) && phrase.some((_, n) => !STOP.has(words[i + n]))) { isFound = true; phrase.forEach((_, n) => covered.add(i + n)); }
    for (const part of ko) words.forEach((word, i) => { if (word.includes(part) || (part.includes(" ") && words.join(" ").includes(part))) { isFound = true; covered.add(i); } });
    if (isFound) tokens.push({ token: id, weight: 1.5 });
  }
  words.forEach((word, i) => {
    if (isKorean(word) ? STOP_KO.has(word) || STOP_KO.has(stems[i]) : STOP.has(word) || word.length < 2) return;
    tokens.push({ token: stems[i], weight: 1, isSoft: covered.has(i) }); // la idea ya cuenta por la palabra
    if (isKorean(word)) for (let n = 0; n + 2 <= stems[i].length; n++) tokens.push({ token: `~${stems[i].slice(n, n + 2)}`, weight: 0.3, isSoft: true });
  });
  return tokens;
}

function isNear(a, b, limit) { // distancia de edición, para faltas de ortografía
  if (Math.abs(a.length - b.length) > limit) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length] <= limit;
}

const [SURE, UNSURE] = [0.6, 0.34]; // qué parte de la pregunta tiene que aparecer en la regla para contestar o para proponerla
const LONG = 420;

/** [entries]: { id, title, text, titleKo, textKo, ask: otras formas de preguntarlo, source }. */
export function createGuide(entries) {
  const docs = entries.map((entry) => {
    const counts = new Map();
    const add = (text, weight) => { if (text) for (const { token } of tokensOf(text)) counts.set(token, (counts.get(token) ?? 0) + weight); };
    add([entry.title, entry.titleKo, ...(entry.ask ?? [])].filter(Boolean).join(" \n "), 3);
    add([entry.text, entry.textKo].filter(Boolean).join(" \n "), 1);
    const name = new Set(tokensOf([entry.title, entry.titleKo].filter(Boolean).join(" ").replace(/^\s*(art[ií]culo|art\.|제)\s*\d+\s*조?/i, "")).filter(({ token }) => token[0] !== "~").map(({ token }) => token));
    return { entry, counts, name, size: [...counts.values()].reduce((sum, count) => sum + count, 0) };
  });
  const average = docs.reduce((sum, { size }) => sum + size, 0) / (docs.length || 1);
  const spread = new Map();
  for (const { counts } of docs) for (const token of counts.keys()) spread.set(token, (spread.get(token) ?? 0) + 1);
  const rarity = (token) => Math.log(1 + (docs.length - (spread.get(token) ?? 0) + 0.5) / ((spread.get(token) ?? 0) + 0.5));
  // Para faltas de ortografía: las palabras del reglamento y las de los sinónimos
  const vocabulary = [...new Set([...entries.flatMap(({ title, text, ask = [] }) => wordsOf([title, text, ...ask].join(" "))), ...CONCEPT_WORDS])].filter((word) => /^[a-z]{5,}$/.test(word));
  const known = new Set(vocabulary);
  const corrected = (question) => wordsOf(question).map((word) => {
    if (!/^[a-z]{5,}$/.test(word) || known.has(word) || STOP.has(word) || spread.has(stem(word))) return word;
    return vocabulary.find((other) => isNear(word, other, 1)) ?? (word.length > 7 ? vocabulary.find((other) => isNear(word, other, 2)) : null) ?? word;
  }).join(" ");

  function answer(question) {
    const asked = new Map();
    for (const { token, weight, isSoft = false } of tokensOf(corrected(question))) if (!asked.has(token)) asked.set(token, { weight, isSoft });
    const needed = [...asked].filter(([, { isSoft }]) => !isSoft);
    const total = needed.reduce((sum, [token, { weight }]) => sum + weight * rarity(token), 0);
    if (!docs.length || !total) return { kind: "none" };
    const ranked = docs.map((doc) => {
      let score = 0;
      for (const [token, { weight }] of asked) { const count = doc.counts.get(token) ?? 0; score += weight * rarity(token) * (count * 2.2) / (count + 1.2 * (0.4 + 0.6 * doc.size / average)); }
      const cover = needed.reduce((sum, [token, { weight }]) => sum + (doc.counts.has(token) ? weight * rarity(token) : 0), 0) / total;
      const extra = [...doc.name].filter((token) => !asked.has(token)).length / (doc.name.size || 1); // el título habla de algo que no se preguntó
      return { entry: doc.entry, score: score * (0.5 + cover / 2) * (1 - extra / 3), cover };
    }).filter(({ cover }) => cover >= UNSURE).sort((a, b) => b.score - a.score);
    const [best, second] = ranked;
    if (!best) return { kind: "none" };
    const near = ranked.slice(0, 4).map(({ entry }) => entry);
    const isOneWord = needed.length === 1 && !/\b(cuant|cuand|dond|como|quien|que pasa)|며칠|몇|얼마|언제|어디|어떻게|누구/.test(plain(question)); // "vacaciones", sin decir qué quiere saber
    if (best.cover < SURE || (second && second.cover >= SURE && (isOneWord || second.score > best.score * 0.9))) return { kind: "maybe", options: near };
    return { kind: "answer", entry: best.entry, excerpt: excerptOf(best.entry.text, asked), others: ranked.slice(1, 3).filter(({ cover }) => cover >= SURE).map(({ entry }) => entry) };
  }
  /** En un artículo largo, el párrafo que contesta. Vacío si el texto cabe completo. */
  function excerptOf(text, asked) {
    if (text.length <= LONG) return "";
    const parts = text.split(/\n+|(?<=[.;])\s+(?=\p{Lu})/u).filter((part) => part.trim());
    const points = parts.map((part) => { const found = new Set(tokensOf(part).map(({ token }) => token)); return [...asked].reduce((sum, [token, { weight }]) => sum + (found.has(token) ? weight * rarity(token) : 0), 0); });
    let from = points.indexOf(Math.max(...points));
    let to = from;
    while (to + 1 < parts.length && parts.slice(from, to + 2).join(" ").length < LONG && points[to + 1] > 0) to++;
    while (from > 0 && parts.slice(from - 1, to + 1).join(" ").length < LONG && points[from - 1] > 0) from--;
    return parts.slice(from, to + 1).join(" ").trim().slice(0, LONG);
  }
  return { answer };
}
/** ¿De qué habla la pregunta? Sirve para contestar con lo que ya está publicado: menú, tiempo extra, avisos. */
export function topicsOf(question) {
  const text = plain(question);
  const has = (pattern) => pattern.test(text);
  return {
    isEmergency: has(/\b(911|emergencia|ambulancia|incendio|bomberos)\b|응급|화재|불이 났|구급차/), isGreeting: has(/^\W*(hola|buen[oa]s? (dias|tardes|noches)|hi|hello|안녕\S*|하이)\W*$/), isThanks: has(/^\W*(muchas )?(gracias|ok|vale|감사\S*|고마\S*|네|넵)\W*$/),
    menu: has(/\b(menu|que hay de comer|que dan de comer|platillos?)\b|메뉴|식단|오늘.*(점심|저녁|밥)|뭐 ?나와/), extra: has(/(tiempo|horas?) extras?\b/) && has(/\b(cuando|que dia|hay|proximo|proximos|fecha|fechas|inscrib\w*|domingo|sabado)\b/) || (has(/연장근무|잔업|특근/) && has(/언제|있|날짜|신청|이번|다음|며칠/)),
    agenda: has(/\b(posada|evento|eventos|cuando descansamos|se trabaja|hay labores|calendario|avisos?)\b|행사|일정|쉬는 날|쉬나|휴무|공지/), isTomorrow: has(/\bmanana\b|내일/),
  };
}
