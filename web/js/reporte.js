// Reporte del periodo para pegar en un correo o una presentación, en el idioma de la página.
import { language, translate } from "./idioma.js";
import { hoursTitle, isLate, labelOf, oneDecimal, periodTitle, shortDay } from "./logic.js";

const LOW = 3.5; // promedio que ya pide atención
const signed = (gap) => `${gap > 0 ? "+" : ""}${gap.toFixed(1)}`;
const gapOf = ({ average, before }) => (average == null || before == null ? null : Number((average - before).toFixed(1)));
const cut = (text) => { const line = text.replace(/\s+/g, " ").trim(); return line.length > 90 ? `${line.slice(0, 90)}...` : line; };

/** [rows]: { area, total, average, before, stats, vocs (sin resolver), causes: [[motivo, veces]] } de cada área. */
export function reportText({ period, rows, now }) {
  const isKorean = language() === "ko";
  const t = (es, ko) => (isKorean ? ko : es);
  const [section, item, detail] = t(["", "- ", "  - "], ["□ ", " ○ ", "    - "]);
  const n = (value) => value.toLocaleString("en-US");
  const sum = (pick) => rows.reduce((total, row) => total + pick(row), 0);
  const total = sum((row) => row.total);
  const average = total ? sum((row) => (row.average ?? 0) * row.total) / total : null;
  const vocs = rows.flatMap((row) => row.vocs.map((voc) => ({ ...voc, areaName: row.area.name, topicName: labelOf(row.area.topics, voc.topic) })));
  const late = vocs.filter((voc) => isLate(voc, now)).sort((a, b) => a.createdAt - b.createdAt);
  const before = { week: t("la semana anterior", "전주 대비"), month: t("el mes anterior", "전월 대비") }[period.kind];
  const stats = (name) => sum((row) => row.stats?.[name] ?? 0);

  const lines = [t(`Reporte de Servicios Generales, ${periodTitle(period)}`, `총무 서비스 현황 보고 (${translate(periodTitle(period))})`), "", section + t("Resumen", "종합")];
  lines.push(item + (total ? t(`Promedio ${oneDecimal(average)} de 5, con ${n(total)} calificaciones`, `평균 별점 ${oneDecimal(average)}점 (5점 만점), 참여 ${n(total)}건`) : t("Sin calificaciones en el periodo", "기간 내 별점 없음")));
  if (period.kind !== "year") lines.push(item + t(`VOC: ${n(stats("total"))} recibidos, ${n(stats("done"))} resueltos, ${n(stats("confirmed"))} confirmados por el empleado, ${n(stats("reopened"))} reabiertos`, `VOC ${n(stats("total"))}건 접수, ${n(stats("done"))}건 해결, 직원 확인 ${n(stats("confirmed"))}건, 재접수 ${n(stats("reopened"))}건`));
  lines.push(item + t(`Sin resolver a hoy: ${n(vocs.length)}, de ellos ${n(late.length)} con más de 3 días`, `현재 미해결 ${n(vocs.length)}건, 이 중 3일 초과 ${n(late.length)}건`));

  lines.push("", section + t("Por área", "영역별"));
  for (const row of rows) {
    const gap = gapOf(row);
    const parts = [
      row.total ? t(`${oneDecimal(row.average)} de 5`, `${oneDecimal(row.average)}점`) + (gap === null ? "" : t(` (${signed(gap)} contra ${before})`, ` (${before} ${signed(gap)})`)) : t("sin calificaciones", "별점 없음"),
      row.total > 0 && t(`${n(row.total)} calificaciones`, `별점 ${n(row.total)}건`),
      row.stats && t(`${n(row.stats.total)} VOC`, `VOC ${n(row.stats.total)}건`),
      row.stats?.hours != null && t(`primera respuesta en ${hoursTitle(row.stats.hours)}`, `첫 회신 ${translate(hoursTitle(row.stats.hours))}`),
    ].filter(Boolean);
    lines.push(`${item}${translate(row.area.name)}: ${parts.join(", ")}`);
    const causes = row.causes.filter(([, times]) => times > 0).sort((a, b) => b[1] - a[1]).slice(0, 2);
    if (causes.length) lines.push(detail + t("Lo que más falló: ", "주요 불만: ") + causes.map(([name, times]) => t(`${name.toLowerCase()} (${n(times)})`, `${translate(name)} ${n(times)}건`)).join(", "));
  }

  const actions = [
    ...late.slice(0, 5).map((voc) => t(`VOC atrasado de ${voc.areaName}, ${voc.topicName.toLowerCase()} (recibido ${shortDay(voc.day)}): ${cut(voc.text)}`, `${translate(voc.areaName)} 지연 VOC, ${translate(voc.topicName)} (${translate(shortDay(voc.day))} 접수): ${cut(voc.text)}`)),
    ...rows.filter((row) => row.total >= 5 && row.average < LOW).map((row) => t(`${row.area.name}: promedio bajo, ${oneDecimal(row.average)}`, `${translate(row.area.name)}: 평균 별점 낮음 (${oneDecimal(row.average)}점)`)),
    ...rows.filter((row) => row.total >= 5 && gapOf(row) !== null && gapOf(row) <= -0.3).map((row) => t(`${row.area.name}: bajó ${Math.abs(gapOf(row)).toFixed(1)} contra ${before}`, `${translate(row.area.name)}: ${before} ${signed(gapOf(row))}점 하락`)),
  ];
  lines.push("", section + t("Por atender", "조치 필요"), ...(actions.length ? actions.map((line) => item + line) : [item + t("Nada pendiente", "해당 없음")]));
  return lines.join("\n");
}
