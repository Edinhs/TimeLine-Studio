// Extracted from the user supplied Timeline Studio Premium schema 1.13.
// Pure engine retained to preserve editable exports and PDP layout.
/* ============================================================================
   ENGINE START — núcleo puro, sem DOM. Espelha SPEC-001 e SPEC-002.
   ========================================================================== */

/* ---- logo ----------------------------------------------------------------
   PNG RGB 8 bits, sem canal alfa e não entrelaçado — de propósito: nesse
   formato o IDAT pode ser copiado direto para o PDF como XObject
   /FlateDecode com /Predictor 15, sem recomprimir nada.                       */
const LOGO_B64 = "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";
const LOGO_URI = "data:image/png;base64," + LOGO_B64;
const LOGO_W = 440, LOGO_H = 93;

/* ---- datas ---------------------------------------------------------------- */
const DAY = 86400000;
const iso = d => new Date(d).toISOString().slice(0, 10);
const parseD = s => { const [y, m, d] = String(s).split("-").map(Number); return Date.UTC(y, m - 1, d); };
const days = (a, b) => Math.round((parseD(b) - parseD(a)) / DAY);
const MONTHS_PT = ["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];

function monthList(start, end) {                     // lista de 1os dias de mês cobrindo a janela
  const a = new Date(parseD(start)), b = new Date(parseD(end));
  let y = a.getUTCFullYear(), m = a.getUTCMonth(); const out = [];
  while (y < b.getUTCFullYear() || (y === b.getUTCFullYear() && m <= b.getUTCMonth())) {
    out.push({ y, m, t: Date.UTC(y, m, 1) });
    if (++m > 11) { m = 0; y++; }
  }
  return out;
}

/* O modo semanal usa a numeração ISO-8601 (segunda a domingo). O mês da
   semana é o mês da quinta-feira, a mesma âncora que define o ano ISO. */
function isoWeekInfo(t) {
  const d = new Date(t);
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const y = d.getUTCFullYear(), y0 = Date.UTC(y, 0, 1);
  return { y, week:Math.ceil(((d.getTime() - y0) / DAY + 1) / 7), m:d.getUTCMonth() };
}
function weekList(start, end) {
  const first = parseD(start), last = parseD(end);
  const dow = new Date(first).getUTCDay() || 7;
  const out = [];
  for (let t = first - (dow - 1) * DAY; t <= last; t += 7 * DAY) {
    const info = isoWeekInfo(t);
    out.push({ t, y:info.y, m:info.m, week:info.week });
  }
  return out;
}
const axisMode = p => ["week", "quarter"].includes(p?.project?.axis_mode) ? p.project.axis_mode : "month";

function quarterBands(months, xAt, chartLeft, chartRight) {
  const boundaries = months.filter((month, index) => index === 0 || month.m % 3 === 0);
  const quarters = boundaries.map((month, index) => ({
    year: month.y,
    label: `Q${Math.floor(month.m / 3) + 1}`,
    left: index ? xAt(month.t) : chartLeft,
    right: index + 1 < boundaries.length ? xAt(boundaries[index + 1].t) : chartRight,
  })).filter(band => band.right > band.left);
  const years = [];
  for (const quarter of quarters) {
    const last = years.at(-1);
    if (last?.label === String(quarter.year)) last.right = quarter.right;
    else years.push({ label: String(quarter.year), left: quarter.left, right: quarter.right });
  }
  return { quarters, years };
}

/* ---- durações (SPEC-001 §3) ---------------------------------------------- */
const weeks  = (s, e) => Math.max(1, Math.round(days(s, e) / 7));
const months = (s, e) => {
  const a = new Date(parseD(s)), b = new Date(parseD(e));
  let m = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
  if (b.getUTCDate() < a.getUTCDate()) m--;
  return Math.max(1, m);
};
function durLabel(act, proj) {
  const u = act.duration_unit_override || proj.project.duration_unit || "W";
  if (act.show_duration === false || u === "none") return "";
  return u === "M" ? months(act.start, act.end) + "M" : weeks(act.start, act.end) + "W";
}

/* Um marcador sem data própria nasce no meio da barra: é a única posição que
   nunca cai fora dela e não sugere um prazo que ninguém informou. */
const midOf = a => iso(parseD(a.start) + Math.round(days(a.start, a.end) / 2) * DAY);

/* ---- histórico de versões (schema 1.8) -----------------------------------
   O histórico guarda diferenças legíveis, não cópias completas. Arrays de
   entidades usam o id na trilha para que reordenação não pareça alteração em
   dezenas de índices. O próprio histórico é excluído da comparação. */
function historySnapshot(doc) {
  const copy = JSON.parse(JSON.stringify(doc));
  delete copy.version_history;
  return copy;
}
function historyValue(v) {
  const raw = typeof v === "string" ? v : JSON.stringify(v);
  if (raw == null) return "—";
  return raw.length > 160 ? raw.slice(0, 157) + "…" : raw;
}
function flattenHistory(value, path = "", out = new Map()) {
  if (Array.isArray(value)) {
    if (!value.length) { out.set(path || "(raiz)", "[]"); return out; }
    const byId = value.every(x => x && typeof x === "object" && !Array.isArray(x) && x.id != null);
    value.forEach((x, i) => flattenHistory(x, `${path}[${byId ? x.id : i}]`, out));
    return out;
  }
  if (value && typeof value === "object") {
    const keys = Object.keys(value).sort();
    if (!keys.length) out.set(path || "(raiz)", "{}");
    keys.forEach(k => flattenHistory(value[k], path ? `${path}.${k}` : k, out));
    return out;
  }
  out.set(path || "(raiz)", historyValue(value));
  return out;
}
function diffProjectVersions(before, after) {
  const a = flattenHistory(before), b = flattenHistory(after);
  return [...new Set([...a.keys(), ...b.keys()])].sort().flatMap(path => {
    const hasA = a.has(path), hasB = b.has(path), av = a.get(path), bv = b.get(path);
    if (hasA && hasB && av === bv) return [];
    return [{ path, action:!hasA ? "added" : !hasB ? "removed" : "changed",
      before:hasA ? av : null, after:hasB ? bv : null }];
  });
}

/* ---- validação (SPEC-001 §4) --------------------------------------------- */
function validate(p) {
  const out = [], seen = new Set();
  const push = (level, code, path, message) => out.push({ level, code, path, message });
  const ids = arr => arr.forEach(x => {
    if (seen.has(x.id)) push("error", "E002", x.id, `ID duplicado: ${x.id}`);
    seen.add(x.id);
  });
  ids(p.milestones); ids(p.components); ids(p.activities);

  if (days(p.project.chart_start, p.project.chart_end) <= 0)
    push("error", "E006", "project", "Fim do eixo deve ser depois do início.");

  const compIds = new Set(p.components.map(c => c.id));
  const groupIds = new Set((p.groups || []).map(g => g.id));
  p.components.forEach(c => {
    if (c.group_id && !groupIds.has(c.group_id)) push("error", "E004", c.id, `Grupo inexistente em "${c.name}".`);
    if (!p.activities.some(a => a.component_id === c.id)) push("warning", "W104", c.id, `Componente "${c.name}" sem atividades.`);
  });

  const lanes = new Map();
  p.activities.forEach(a => {
    const who = `${a.name || "(sem nome)"}`;
    if (!compIds.has(a.component_id)) push("error", "E003", a.id, `Atividade "${who}" aponta para componente inexistente.`);
    if (days(a.start, a.end) <= 0) push("error", "E001", a.id, `"${who}": fim precisa ser depois do início.`);
    if (days(p.project.chart_start, a.start) < 0 || days(a.end, p.project.chart_end) < 0)
      push("warning", "W101", a.id, `"${who}" está fora da janela do eixo e será cortada.`);
    (a.markers || []).forEach(mk => {
      if (days(a.start, mk.date) < 0 || days(mk.date, a.end) < 0)
        push("warning", "W102", a.id, `Marcador "${mk.label}" está fora da barra "${who}".`);
    });
    const k = a.component_id + "|" + (a.lane || 0);
    if (!lanes.has(k)) lanes.set(k, []);
    lanes.get(k).push(a);
  });
  lanes.forEach((list, k) => {
    const s = [...list].sort((x, y) => parseD(x.start) - parseD(y.start));
    for (let i = 1; i < s.length; i++)
      if (days(s[i].start, s[i - 1].end) > 0)
        push("error", "E005", s[i].id,
          `"${s[i - 1].name}" e "${s[i].name}" se sobrepõem na mesma linha (lane ${k.split("|")[1]}).`);
  });

  p.milestones.forEach(m => {
    if (days(p.project.chart_start, m.date) < 0 || days(m.date, p.project.chart_end) < 0)
      push("warning", "W103", m.id, `Marco "${m.label}" está fora da janela do eixo.`);
  });
  return out;
}

/* ---- layout (SPEC-001 §5) ------------------------------------------------- */
function computeLayout(p) {
  const groups = new Map((p.groups || []).map(g => [g.id, g]));
  const comps = p.components.filter(c => !c.hidden).sort((a, b) => {
    const ga = groups.get(a.group_id), gb = groups.get(b.group_id);
    return ((ga && ga.order) || 0) - ((gb && gb.order) || 0) || (a.order || 0) - (b.order || 0)
        || a.name.localeCompare(b.name);
  });
  return comps.map(c => {
    const acts = p.activities.filter(a => !a.hidden && a.component_id === c.id);
    const maxLane = acts.reduce((m, a) => Math.max(m, a.lane || 0), 0);
    return { comp: c, group: groups.get(c.group_id) || null, acts, laneCount: maxLane + 1 };
  });
}

/* ---- tokens visuais (SPEC-002 §2/§3) ------------------------------------- */
const T = {
  NAVY:"#243782", NAVY_DARK:"#1B2A63", GRID:"#D9D9D9", BAND:"#F2F2F2",
  TODAY:"#FF0000", GATE:"#BF8F00", XGATE:"#243782", INK:"#111111",
  PAD:10, GROUP_W:22, PANEL_W:150, MONTH_W:24, WEEK_W:28, TITLE_H:24, YEAR_H:18, MONTH_H:16,
  BAND_H:112, ROW_H:16, BAR_H:11, BOT_PAD:14
};
const STATUS = {
  ontime:          { fill:"#B4C7E7", stroke:"#243782", text:"#000000", label:"Ontime" },
  delayed:         { fill:"#F8CBCB", stroke:"#C00000", text:"#000000", label:"Delayed" },
  concluded:       { fill:"#243782", stroke:"#1B2A63", text:"#FFFFFF", label:"Concluded" },
  concluded_delay: { fill:"#632423", stroke:"#401513", text:"#FFFFFF", label:"Concluded Delay" },
  attention:       { fill:"#FFE699", stroke:"#BF8F00", text:"#000000", label:"Attention Point" }
};
const LEGEND_ORDER = ["attention","concluded","concluded_delay","delayed","ontime"];
const LEGEND_TITLE_DEFAULT = "Components";
const LEGEND_SAMPLES = {
  attention: { label:"Ongoing", fill:"#FFE79A", stroke:"#C79B17" },
  concluded: { label:"Concluded", fill:"#BCE0BE", stroke:"#4E985B" },
  concluded_delay: { label:"Concluded w/ Delay", fill:"#F8D294", stroke:"#D39038" },
  delayed: { label:"Delayed", fill:"#FAC4C6", stroke:"#D83D48" },
  ontime: { label:"Planned", fill:"#C5D2F2", stroke:"#5D76B8" }
};
const isHex = v => typeof v === "string" && /^#[0-9A-Fa-f]{6}$/.test(v);
function activityColors(activity, fallback) {
  return {
    ...fallback,
    fill: isHex(activity.fillColor) ? activity.fillColor : fallback.fill,
    stroke: isHex(activity.borderColor) ? activity.borderColor : fallback.stroke,
    text: isHex(activity.textColor) ? activity.textColor : fallback.text,
  };
}

/* Aparência dos status: chaves fixas, aparência editável (schema 1.3, ADR-005).
   Valor ausente ou inválido cai no padrão em silêncio — é preferência de
   apresentação, não dado de programa. */
function resolveStatuses(p) {
  const ov = ((p.project && p.project.legend) || {}).statuses || {};
  const out = {};
  Object.keys(STATUS).forEach(k => {
    const d = STATUS[k], o = ov[k] || {};
    out[k] = {
      fill:   isHex(o.fill)   ? o.fill   : d.fill,
      stroke: isHex(o.stroke) ? o.stroke : d.stroke,
      text:   isHex(o.text)   ? o.text   : d.text,
      label:  (typeof o.label === "string" && o.label.trim()) ? o.label.trim().slice(0, 40) : d.label,
      hidden: !!o.hidden
    };
  });
  return out;
}
const legendTitle = p => {
  const t = ((p.project && p.project.legend) || {}).title;
  return (typeof t === "string" && t.trim()) ? t.trim().slice(0, 30) : LEGEND_TITLE_DEFAULT;
};
const legendHidden = p => !!((p.project && p.project.legend) || {}).hidden;
function resolveLegendStatuses(p) {
  const statuses = resolveStatuses(p), legend = p.project?.legend || {};
  LEGEND_ORDER.forEach(k => {
    const sample = legend.samples?.[k] || {}, fixed = LEGEND_SAMPLES[k];
    const label = legend.statuses?.[k]?.label;
    statuses[k] = { ...statuses[k],
      fill:isHex(sample.fill) ? sample.fill : fixed.fill,
      stroke:isHex(sample.stroke) ? sample.stroke : fixed.stroke,
      label:typeof label === "string" && label.trim() ? label.trim().slice(0, 40) : fixed.label };
  });
  return statuses;
}

/* Dimensões ajustáveis por projeto (schema 1.1, campo opcional project.layout).
   Fora daqui nada muda: o display list continua sendo a única fonte do desenho. */
const LAYOUT_LIMITS = {
  month_w:   { key:"MONTH_W",    def:24,  min:10, max:120, step:1,   label:"Largura do mês (px)" },
  week_w:    { key:"WEEK_W",     def:28,  min:20, max:80,  step:1,   label:"Largura da semana (px)" },
  row_h:     { key:"ROW_H",      def:16,  min:10, max:100, step:1,   label:"Altura da linha (px)" },
  bar_h:     { key:"BAR_H",      def:11,  min:5,  max:60,  step:1,   label:"Altura da barra (px)" },
  panel_w:   { key:"PANEL_W",    def:150, min:80, max:420, step:5,   label:"Painel de componentes (px)" },
  band_h:    { key:"BAND_H",     def:112, min:60, max:500, step:4,   label:"Faixa de marcos (px)" },
  font_scale:{ key:"FONT_SCALE", def:1,   min:0.7, max:2,  step:0.05, label:"Escala do texto" }
};
const LAYOUT_PRESETS = {
  compacto: { month_w:16, week_w:22, row_h:12, bar_h:8,  panel_w:120, band_h:88,  font_scale:0.85 },
  padrao:   { month_w:24, week_w:28, row_h:16, bar_h:11, panel_w:150, band_h:112, font_scale:1 },
  amplo:    { month_w:38, week_w:38, row_h:24, bar_h:16, panel_w:200, band_h:140, font_scale:1.3 }
};
const clampL = (k, v) => {
  const L = LAYOUT_LIMITS[k];
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(L.min, Math.min(L.max, n)) : L.def;
};
function resolveTokens(p) {
  const t = Object.assign({ FONT_SCALE:1 }, T);
  const l = (p.project && p.project.layout) || {};
  Object.keys(LAYOUT_LIMITS).forEach(k => {
    const L = LAYOUT_LIMITS[k];
    t[L.key] = (l[k] == null) ? L.def : clampL(k, l[k]);
  });
  if (t.BAR_H > t.ROW_H - 2) t.BAR_H = Math.max(3, t.ROW_H - 2);   // barra sempre cabe na linha
  return t;
}
const textW = (s, size) => String(s).length * size * 0.52;   // SPEC-002 §6

/* As barras acompanham as cinco cores da legenda; nomes personalizados não
   alteram as chaves de estado. Overrides legados explícitos são preservados. */
function resolveBarStatuses(p) {
  const resolved = resolveStatuses(p), overrides = p.project?.legend?.statuses || {};
  Object.keys(resolved).forEach(k => {
    const ov = overrides[k] || {}, sample = LEGEND_SAMPLES[k];
    resolved[k] = { ...resolved[k], fill:isHex(ov.fill) ? ov.fill : sample.fill,
      stroke:isHex(ov.stroke) ? ov.stroke : sample.stroke, text:isHex(ov.text) ? ov.text : "#28364A" };
  });
  return resolved;
}

const ACTIVITY_SCALE = 0.9;
/* Allocate marker label rows locally so equal/near dates remain readable.
   Invalid or out-of-window markers do not create a fictitious edge marker. */
function activityMarkers(a, x, left, right, scale) {
  const placed = [];
  (a.markers || []).forEach(m => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(m.date || "")) return;
    const mx = x(m.date);
    if (!Number.isFinite(mx) || mx < left || mx > right) return;
    const width = Math.max(textW(m.label || "", 5.5 * scale), textW(shortDate(m.date), 5 * scale)) + 4;
    let row = 0;
    while (placed.some(p => p.row === row && Math.abs(p.x - mx) < (p.width + width) / 2)) row++;
    placed.push({ m, x:mx, width, row });
  });
  return placed;
}
const markerRoom = (markers, scale) => markers.length ? (Math.max(...markers.map(m => m.row)) + 1) * 25 * scale : 0;
function drawActivityMarkers(G, X, L, markers, barTop, scale) {
  markers.forEach(({ m, x, row }) => {
    const tip = barTop - 0.5 - row * 25 * scale, c = isHex(m.color) ? m.color : T.NAVY;
    G({ pts:[[x - 4.5 * scale, tip - 6.5 * scale], [x + 4.5 * scale, tip - 6.5 * scale], [x, tip]], fill:c, stroke:c, role:"activity-marker" });
    X({ x, y:tip - 17 * scale, s:m.label || "", size:5.5, weight:700, fill:"#28364A", anchor:"middle", role:"activity-marker-name" });
    X({ x, y:tip - 10 * scale, s:shortDate(m.date), size:5, fill:"#28364A", anchor:"middle", role:"activity-marker-date" });
    if (row) L({ x1:x, y1:tip + 1, x2:x, y2:barTop - 0.5, stroke:c, w:0.4, role:"activity-marker-guide" });
  });
}
function drawActivityDelays(L, a, x, left, right, y, height) {
  (a.delays || []).forEach(d => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.start || "") || !/^\d{4}-\d{2}-\d{2}$/.test(d.end || "") || d.end < d.start) return;
    const start = x(d.start), end = x(d.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < left || start > right) return;
    const x0 = Math.max(left, start), x1 = Math.min(right, end);
    if (x1 <= x0) return;
    const style = { stroke:"#D83D48", w:1.1, dash:"6 4", role:"activity-delay", activityId:a.id };
    L({ x1:x0, y1:y, x2:x1, y2:y, ...style });
    L({ x1:x1, y1:y, x2:x1, y2:y + height, ...style });
    L({ x1:x1, y1:y + height, x2:x0, y2:y + height, ...style });
    L({ x1:x0, y1:y + height, x2:x0, y2:y, ...style });
  });
}

function iconRoom(a, scale = 1) {
  // A stable band preserves the visible offset when an icon is dragged.
  return (a.icons || []).some(icon => /^\d{4}-\d{2}-\d{2}$/.test(icon.date || "") && Array.isArray(icon.contours)) ? 48 * scale : 0;
}
function drawActivityIcons(G, X, a, x, left, right, barTop, scale = 1) {
  (a.icons || []).forEach(icon => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(icon.date || "")) return;
    const cx = x(icon.date);
    if (!Number.isFinite(cx) || cx < left || cx > right || !Array.isArray(icon.contours)) return;
    const color = isHex(icon.color) ? icon.color : T.NAVY;
    const offset = Number.isFinite(icon.offsetY) ? icon.offsetY : -18;
    const cy = barTop + offset * scale;
    icon.contours.forEach((contour, index) => {
      if (!Array.isArray(contour) || contour.length < 3 || contour.length > 100) return;
      if (!contour.every(pt => Array.isArray(pt) && pt.length === 2 && pt.every(v => Number.isFinite(v) && v >= 0 && v <= 24))) return;
      G({ pts:contour.map(([px, py]) => [cx + (px - 12) * scale, cy + (py - 12) * scale]),
        fill:icon.kind === "pin" && index === 1 ? "#FFFFFF" : color, stroke:color,
        role:"activity-icon", iconId:icon.id, activityId:a.id, iconKind:icon.kind });
    });
    const label = icon.kind === "pin" ? `Wk ${isoWeekInfo(parseD(icon.date)).week}` : icon.label;
    if (label) X({ x:cx, y:cy - 15 * scale, s:String(label).slice(0, 100), size:7 * scale,
      fill:color, weight:700, anchor:"middle", role:"activity-icon-label", iconId:icon.id });
  });
}
function drawAnnotations(X, p, x, left, right, top, bottom, scale = 1) {
  (p.annotations || []).forEach(note => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(note.date || "") || !Number.isFinite(note.y) || typeof note.text !== "string") return;
    const xx = x(note.date);
    if (!Number.isFinite(xx) || xx < left || xx > right) return;
    X({ x:xx, y:top + Math.max(0, Math.min(1, note.y)) * Math.max(0, bottom - top),
      s:note.text.slice(0, 500), size:Math.max(8, Math.min(30, Number(note.fontSize) || 12)) * scale,
      fill:isHex(note.color) ? note.color : "#28364A", anchor:"start", role:"timeline-annotation", annotationId:note.id });
  });
}

/* Chanfrado e sombra em primitivas vetoriais: nenhum bitmap ou filtro exige
   rasterização das faces no PDF/PPTX. A sombra difusa é aproximada por faixas
   abaixo da barra, e os lados são faces inclinadas como na referência. */
function phaseBar(R, G, box, status) {
  const mix = (hex, target, amount) => "#" + [1, 3, 5].map(i => {
    const channel = parseInt(hex.slice(i, i + 2), 16);
    return Math.round(channel + (target - channel) * amount).toString(16).padStart(2, "0");
  }).join("");
  const shadowDepth = Math.max(3, box.h * 0.85);
  const blur = Math.max(1, box.h * 0.22);
  const shadowColors = ["#BAC0C5", "#C6CBD0", "#D1D5D9", "#DDE0E3", "#E8EAEC", "#F3F4F5"];
  shadowColors.forEach((fill, i) => R({ x:box.x - blur * i / 5,
    y:box.y + box.h + i * shadowDepth / 6, w:box.w + blur * i * 2 / 5,
    h:shadowDepth / 6 + 0.25, fill, role:"activity-shadow" }));
  R({ ...box, fill:status.fill, stroke:status.stroke });
  const bevel = Math.min(box.h * 0.22, box.w * 0.22);
  const edge = Math.min(0.65, box.h / 8, box.w / 8);
  const light = status.fill === "#24649A" ? "#81B5D8" : mix(status.fill, 255, 0.48);
  const dark = status.fill === "#24649A" ? "#124974" : mix(status.fill, 0, 0.35);
  G({ pts:[[box.x, box.y], [box.x + bevel, box.y + bevel],
    [box.x + bevel, box.y + box.h - bevel], [box.x, box.y + box.h]], fill:light, stroke:light, role:"activity-bevel" });
  G({ pts:[[box.x + box.w, box.y], [box.x + box.w - bevel, box.y + bevel],
    [box.x + box.w - bevel, box.y + box.h - bevel], [box.x + box.w, box.y + box.h]], fill:dark, stroke:dark, role:"activity-bevel" });
  G({ pts:[[box.x, box.y], [box.x + box.w, box.y],
    [box.x + box.w - bevel, box.y + bevel], [box.x + bevel, box.y + bevel]],
    fill:mix(status.fill, 255, 0.18), stroke:mix(status.fill, 255, 0.18), role:"activity-bevel" });
  G({ pts:[[box.x, box.y + box.h], [box.x + box.w, box.y + box.h],
    [box.x + box.w - bevel, box.y + box.h - bevel], [box.x + bevel, box.y + box.h - bevel]],
    fill:mix(status.fill, 255, 0.32), stroke:mix(status.fill, 255, 0.32), role:"activity-bevel" });
  R({ x:box.x + edge, y:box.y + edge, w:Math.max(edge, box.w - edge * 2),
    h:edge, fill:light, role:"activity-highlight" });
}

/* ---- indicadores executivos (derivados, nunca armazenados) ---------------- */
function computeKPIs(p) {
  const today = p.project.today || iso(Date.now());
  const acts = p.activities;
  const by = st => acts.filter(a => a.status === st).length;
  const late = acts.filter(a => a.status === "delayed" || a.status === "concluded_delay");
  const done = by("concluded") + by("concluded_delay");
  const future = p.milestones
    .filter(m => days(today, m.date) >= 0)
    .sort((a, b) => parseD(a.date) - parseD(b.date));
  const next = future[0] || null;
  const span = monthList(p.project.chart_start, p.project.chart_end).length;
  return {
    today,
    next: next ? { label:next.label, date:next.date, weeks:Math.round(days(today, next.date) / 7) } : null,
    late:late.length, lateFirst:late[0] ? late[0].id : null,
    done, total:acts.length,
    pct: acts.length ? Math.round(done / acts.length * 100) : 0,
    components:p.components.length, months:span,
    window:`${p.project.chart_start.slice(0, 4)}–${p.project.chart_end.slice(0, 4)}`
  };
}

/* ---- auditoria (SPEC-006 §2) — pura, derivada, nada persistido ----------- */
const SOON_W = 8;                                   // "próximo" = até 8 semanas
function markerState(date, today, actStatus) {
  const d = days(today, date);
  const closed = actStatus === "concluded" || actStatus === "concluded_delay";
  if (d < 0) return closed ? "done" : "overdue";
  return d <= SOON_W * 7 ? "soon" : "future";
}
const STATE_LABEL = { done:"Cumprido", overdue:"Vencido", soon:"Próximo", future:"Futuro", past:"Passado" };

function auditProgram(p) {
  const today = p.project.today || iso(Date.now());
  const compOf = id => p.components.find(c => c.id === id) || null;
  const supOf = id => { const c = compOf(id); return (c && c.supplier) || ""; };
  const w = d => Math.round(days(today, d) / 7);

  /* marcos do programa */
  const gates = [...p.milestones]
    .sort((a, b) => parseD(a.date) - parseD(b.date))
    .map(m => {
      const crossing = p.activities.filter(a => days(a.start, m.date) >= 0 && days(m.date, a.end) >= 0);
      const atRisk = crossing.filter(a => a.status === "delayed" || a.status === "concluded_delay");
      const d = days(today, m.date);
      return { id:m.id, label:m.label, style:m.style, date:m.date, weeks:w(m.date),
               state:d < 0 ? "past" : (d <= SOON_W * 7 ? "soon" : "future"),
               crossing:crossing.length, atRisk:atRisk.map(a => a.id) };
    });

  /* marcos individuais, ancorados em atividade */
  const markers = [];
  p.activities.forEach(a => (a.markers || []).forEach(mk => {
    const c = compOf(a.component_id);
    markers.push({ id:a.id, component:c ? c.name : "?", componentId:a.component_id,
      supplier:supOf(a.component_id), activity:a.name, label:mk.label, date:mk.date,
      weeks:w(mk.date), state:markerState(mk.date, today, a.status), activityStatus:a.status });
  }));
  markers.sort((x, y) => parseD(x.date) - parseD(y.date));

  /* resumo por fornecedor */
  const map = new Map();
  p.components.forEach(c => {
    const key = c.supplier || "";
    if (!map.has(key)) map.set(key, { name:key, components:0, activities:0, late:0, nextDate:null, nextLabel:"", firstComp:c.id });
    const e = map.get(key);
    e.components++;
    p.activities.filter(a => a.component_id === c.id).forEach(a => {
      e.activities++;
      if (a.status === "delayed" || a.status === "concluded_delay") e.late++;
      (a.markers || []).forEach(mk => {
        if (days(today, mk.date) >= 0 && (!e.nextDate || parseD(mk.date) < parseD(e.nextDate)))
          { e.nextDate = mk.date; e.nextLabel = mk.label; }
      });
    });
  });
  const suppliers = [...map.values()].sort((a, b) => b.late - a.late || b.activities - a.activities);

  /* achados A2xx (ADR-004 §2) — nunca bloqueiam nada */
  const findings = [];
  const add = (code, level, message, ref) => findings.push({ code, level, message, ref });
  p.components.forEach(c => {
    if (!c.supplier) add("A201", "info", `Componente "${c.name}" está sem fornecedor informado.`, c.id);
  });
  markers.filter(m => m.state === "overdue").forEach(m =>
    add("A202", "warn", `"${m.label}" venceu em ${brDate(m.date)} e "${m.activity}" não está concluída.`, m.id));
  gates.filter(g => g.state !== "past" && g.atRisk.length).forEach(g =>
    add("A203", "warn", `${g.atRisk.length} atividade(s) em atraso atravessam o marco ${g.label} (${brDate(g.date)}).`, g.atRisk[0]));
  const lastGate = gates.length ? gates[gates.length - 1] : null;
  if (lastGate) p.activities.filter(a => days(lastGate.date, a.end) > 0).forEach(a =>
    add("A204", "warn", `"${a.name}" termina em ${brDate(a.end)}, depois do último marco (${lastGate.label}).`, a.id));
  suppliers.filter(x => x.name && x.late >= 2).forEach(x =>
    add("A205", "warn", `Fornecedor "${x.name}" concentra ${x.late} atividades em atraso.`, x.firstComp));

  return {
    meta:{ name:p.project.name, owner:p.project.owner || "", lastUpdate:p.project.last_update || "", today,
           window:`${p.project.chart_start.slice(0,4)}–${p.project.chart_end.slice(0,4)}`,
           months:monthList(p.project.chart_start, p.project.chart_end).length,
           components:p.components.length, activities:p.activities.length,
           suppliers:new Set(p.components.map(c => c.supplier).filter(Boolean)).size },
    gates, markers, suppliers, findings
  };
}

/* Resumo executivo da Home: sem pontuação artificial. O estado é qualitativo
   e sempre explica qual evidência o determinou. */
function computeOverview(p) {
  const kpis = computeKPIs(p), audit = auditProgram(p), validation = validate(p);
  const errors = validation.filter(x => x.level === "error");
  const warningFindings = audit.findings.filter(x => x.level === "warn");
  const missingSuppliers = p.components.filter(c => !c.supplier).length;
  const assignedSuppliers = p.components.length - missingSuppliers;
  const supplierPct = p.components.length ? Math.round(assignedSuppliers / p.components.length * 100) : 0;
  const hiddenComponents = p.components.filter(c => c.hidden).length;
  const hiddenMilestones = p.milestones.filter(m => m.hidden).length;
  const visibleComponents = p.components.length - hiddenComponents;
  const upcoming = audit.gates.filter(g => g.weeks >= 0 && g.weeks <= 13);
  let status = "Saudável", tone = "good", reason = "Nenhum bloqueio ou atraso identificado.";
  if (errors.length) {
    status = "Crítico"; tone = "critical";
    reason = `${errors.length} erro(s) bloqueiam as exportações.`;
  } else if (kpis.late) {
    status = "Atenção"; tone = "warning";
    reason = `${kpis.late} atividade(s) estão em atraso.`;
  } else if (warningFindings.length) {
    status = "Atenção"; tone = "warning";
    reason = `${warningFindings.length} risco(s) de auditoria precisam de acompanhamento.`;
  } else if (missingSuppliers) {
    status = "Revisar cadastro"; tone = "review";
    reason = `${missingSuppliers} componente(s) ainda não possuem fornecedor.`;
  }
  const priorities = [];
  if (errors.length) priorities.push({ tone:"critical", title:"Corrigir validação",
    detail:`${errors.length} erro(s) bloqueiam a exportação.`, jump:"proj" });
  if (kpis.late) {
    const a = p.activities.find(x => x.id === kpis.lateFirst);
    priorities.push({ tone:"critical", title:`${kpis.late} atividade(s) em atraso`,
      detail:a ? `Primeira ocorrência: ${a.name}` : "Revisar atividades atrasadas.", jump:`late:${kpis.lateFirst || ""}` });
  }
  if (upcoming.length) priorities.push({ tone:"warning", title:`${upcoming.length} milestone(s) nos próximos 90 dias`,
    detail:upcoming.slice(0, 3).map(g => `${g.label} · ${brDate(g.date)}`).join(" · "), jump:"ms" });
  if (missingSuppliers) priorities.push({ tone:"review", title:"Completar responsáveis",
    detail:`${missingSuppliers} de ${p.components.length} componente(s) sem fornecedor.`, jump:"proj" });
  if (hiddenComponents || hiddenMilestones) priorities.push({ tone:"info", title:"Itens ocultos no desenho",
    detail:`${hiddenComponents} componente(s) e ${hiddenMilestones} milestone(s) ocultos.`, jump:"tl" });
  if (!priorities.length) priorities.push({ tone:"good", title:"Programa sem pendências imediatas",
    detail:"Continue acompanhando milestones e atualizando o status das atividades.", jump:"" });
  return { status, tone, reason, kpis, audit, priorities, missingSuppliers, assignedSuppliers,
    supplierPct, hiddenComponents, hiddenMilestones, visibleComponents, upcoming };
}

/* ---- display list (SPEC-002 §1) ------------------------------------------ */
function buildDisplayList(p) {
  const t = resolveTokens(p);           // T + ajustes de dimensão do projeto
  const SS = resolveBarStatuses(p);     // cores da legenda + preferências explícitas
  const FS = t.FONT_SCALE;
  const P = [];
  const R = o => P.push(Object.assign({ k:"rect" }, o));
  const L = o => P.push(Object.assign({ k:"line" }, o));
  const X = o => P.push(Object.assign({ k:"text", size:7, anchor:"start", fill:t.INK }, o));
  const G = o => P.push(Object.assign({ k:"poly" }, o));

  const mode = axisMode(p);
  const ms = monthList(p.project.chart_start, p.project.chart_end);
  const ws = mode === "week" ? weekList(p.project.chart_start, p.project.chart_end) : [];
  const originX = t.PAD + t.GROUP_W + t.PANEL_W;
  const totalW = mode === "week" ? Math.max(t.WEEK_W, ws.length * t.WEEK_W) : ms.length * t.MONTH_W;
  const spanDays = Math.max(1, days(p.project.chart_start, p.project.chart_end));
  const x = d => originX + (days(p.project.chart_start, d) / spanDays) * totalW;
  const clamp = v => Math.max(originX, Math.min(originX + totalW, v));

  const yYear = t.TITLE_H, yMonth = yYear + t.YEAR_H;
  const yBand = yMonth + t.MONTH_H;
  const legendStatuses = resolveLegendStatuses(p);
  const legendShown = legendHidden(p) ? [] : LEGEND_ORDER.filter(k => !legendStatuses[k].hidden);
  const legendScale = Math.max(1, FS);
  const legendY = yBand + 8;
  const legendHeight = (12 + legendShown.length * 11 + 6) * legendScale;
  const legendBottom = legendShown.length ? legendY + legendHeight + 8 * legendScale : 0;
  const todayX = x(p.project.today || iso(Date.now()));
  const showToday = p.project.show_today_line !== false && todayX >= originX && todayX <= originX + totalW;
  const todayHeight = showToday ? 15 * FS : 0;
  const lanesUsed = [];
  const milestones = p.milestones.filter(m => !m.hidden).flatMap(m => {
    const xx = x(m.date);
    if (xx < originX || xx > originX + totalW) return [];
    const width = Math.max(12, textW(m.label, 7.5 * FS)) + 6;
    let row = 0;
    while (lanesUsed.some(u => u.row === row && Math.abs(u.x - xx) < (u.width + width) / 2)) row++;
    lanesUsed.push({ row, x:xx, width });
    const ly = yBand + todayHeight + 16 * FS + row * 30 * FS;
    return [{ m, x:xx, ly, bottom:ly + (m.show_marker ? 22 * FS : 3 * FS) }];
  });
  /* A régua conserva suas bordas; nenhuma guia atravessa o texto ou o
     triângulo de qualquer marco, mesmo em faixas com várias linhas. */
  const guideTop = Math.max(yBand + todayHeight, ...milestones.map(m => m.bottom)) + 4 * FS;
  const yRows = Math.max(yBand + t.BAND_H, guideTop + 30 * FS, legendBottom);

  const layout = computeLayout(p);
  const renderedBarHeight = t.BAR_H * ACTIVITY_SCALE;
  const activityMarkerSets = new Map(p.activities.map(a => [a, activityMarkers(a, x, originX, originX + totalW, FS)]));
  const iconLayers = [];
  const laneGeometry = layout.map(g => {
    const rooms = Array.from({ length:g.laneCount }, (_, lane) => Math.max(0, ...g.acts.filter(a => (a.lane || 0) === lane).map(a => Math.max(markerRoom(activityMarkerSets.get(a), FS), iconRoom(a)))));
    let offset = 0;
    return rooms.map(room => { const result = { offset, room, height:t.ROW_H + room }; offset += result.height; return result; });
  });
  let h = yRows;
  const tops = layout.map((g, i) => { const y0 = h; h += laneGeometry[i].reduce((sum, lane) => sum + lane.height, 0) + 4; return y0; });
  const bottom = h + t.BOT_PAD;
  const W = originX + totalW + t.PAD, H = bottom;

  /* 1. fundo + faixas alternadas de mês */
  R({ x:0, y:0, w:W, h:H, fill:"#FFFFFF" });
  ms.forEach((m, i) => {
    if (i % 2) {
      const x0 = clamp(x(iso(m.t)));
      const x1 = clamp(i + 1 < ms.length ? x(iso(ms[i + 1].t)) : originX + totalW);
      R({ x:x0, y:yBand, w:x1 - x0, h:bottom - yBand, fill:t.BAND });
    }
  });

  /* 2. grid: mensal no modelo clássico, semanal no modelo detalhado */
  const gridPeriods = mode === "quarter" ? ms.filter((month, index) => index === 0 || month.m % 3 === 0)
    : mode === "week" ? ws : ms;
  gridPeriods.forEach((period, i, periods) => {
    const xx = clamp(x(iso(period.t)));
    const strong = mode === "week"
      ? i === 0 || period.y !== periods[i - 1].y || period.m !== periods[i - 1].m
      : period.m === 0;
    const stroke = strong ? "#AEB6C4" : t.GRID, w = strong ? 0.9 : 0.5;
    L({ x1:xx, y1:yYear, x2:xx, y2:yBand, stroke, w });
    L({ x1:xx, y1:guideTop, x2:xx, y2:bottom, stroke, w });
  });
  L({ x1:originX + totalW, y1:yYear, x2:originX + totalW, y2:yBand, stroke:"#AEB6C4", w:0.9 });
  L({ x1:originX + totalW, y1:guideTop, x2:originX + totalW, y2:bottom, stroke:"#AEB6C4", w:0.9 });
  tops.forEach((t, i) => L({ x1:originX, y1:t - 2, x2:originX + totalW, y2:t - 2, stroke:"#C9CFDA", w:0.6 }));
  L({ x1:originX, y1:bottom - t.BOT_PAD, x2:originX + totalW, y2:bottom - t.BOT_PAD, stroke:"#C9CFDA", w:0.6 });

  /* 3. cabeçalho — faixa do título cobre a área do gráfico; o canto superior
        esquerdo fica livre para a logo, como no arquivo de referência */
  R({ x:originX - t.PANEL_W - t.GROUP_W - t.PAD, y:0, w:W, h:t.TITLE_H, fill:"#FFFFFF" });
  R({ x:originX - 8, y:0, w:W - (originX - 8), h:t.TITLE_H, fill:t.NAVY });
  X({ x:(originX - 8 + W) / 2, y:t.TITLE_H / 2 + 4, s:p.project.name || "SEM NOME",
      size:11, weight:700, fill:"#FFFFFF", anchor:"middle" });
  const idLines = [];
  if (p.project.last_update) idLines.push("Update: " + p.project.last_update);
  if (p.project.owner) idLines.push("Responsável: " + p.project.owner);
  idLines.forEach((line, i) => X({ x:t.PAD, y:8 + i * 7.5, s:line, size:6.5, weight:700, fill:t.INK }));

  if (p.project.logo_path !== "none") {
    /* a logo cede espaço ao bloco de identificação, nunca o contrário */
    const logoY = 10 + idLines.length * 7.5;
    let lw = originX - 8 - t.PAD * 2, lh = lw / (LOGO_W / LOGO_H);
    const room = yBand - 6 - logoY;
    if (lh > room) { lh = Math.max(10, room); lw = lh * (LOGO_W / LOGO_H); }
    P.push({ k:"img", x:t.PAD, y:logoY, w:lw, h:lh, src:"logo" });
  }

  R({ x:originX, y:yYear, w:totalW, h:t.YEAR_H, fill:"#EDF0F6" });
  R({ x:originX, y:yMonth, w:totalW, h:t.MONTH_H, fill:"#FFFFFF" });
  if (mode === "quarter") {
    const { years, quarters } = quarterBands(ms, time => clamp(x(iso(time))), originX, originX + totalW);
    for (const band of years) {
      L({ x1:band.left, y1:yYear, x2:band.left, y2:yYear + t.YEAR_H, stroke:t.NAVY, w:0.8 });
      X({ x:(band.left + band.right) / 2, y:yYear + 13, s:band.label, size:9, weight:700, fill:t.NAVY, anchor:"middle" });
    }
    for (const band of quarters) {
      X({ x:(band.left + band.right) / 2, y:yMonth + 11, s:band.label, size:6.5, fill:"#333", anchor:"middle" });
    }
  } else if (mode === "month") {
    const years = {};
    ms.forEach((m, i) => { (years[m.y] = years[m.y] || []).push(i); });
    Object.keys(years).forEach(y => {
      const idx = years[y], x0 = originX + idx[0] * t.MONTH_W, w = idx.length * t.MONTH_W;
      L({ x1:x0, y1:yYear, x2:x0, y2:yYear + t.YEAR_H, stroke:t.NAVY, w:0.8 });
      X({ x:x0 + w / 2, y:yYear + 13, s:y, size:9, weight:700, fill:t.NAVY, anchor:"middle" });
    });
    ms.forEach((m, i) => X({ x:originX + i * t.MONTH_W + t.MONTH_W / 2, y:yMonth + 11,
      s:MONTHS_PT[m.m], size:6.5, fill:"#333", anchor:"middle" }));
  } else {
    const monthGroups = [];
    ws.forEach((w, i) => {
      const last = monthGroups[monthGroups.length - 1];
      if (!last || last.y !== w.y || last.m !== w.m) monthGroups.push({ y:w.y, m:w.m, start:i, end:i + 1 });
      else last.end = i + 1;
    });
    monthGroups.forEach((g, i) => {
      const x0 = i === 0 ? originX : clamp(x(iso(ws[g.start].t)));
      const x1 = i + 1 < monthGroups.length ? clamp(x(iso(ws[monthGroups[i + 1].start].t))) : originX + totalW;
      L({ x1:x0, y1:yYear, x2:x0, y2:yYear + t.YEAR_H, stroke:t.NAVY, w:0.8 });
      X({ x:x0 + (x1 - x0) / 2, y:yYear + 13, s:`${MONTHS_PT[g.m]}/${g.y}`,
        size:8, weight:700, fill:t.NAVY, anchor:"middle" });
    });
    ws.forEach((w, i) => {
      const x0 = i === 0 ? originX : clamp(x(iso(w.t)));
      const x1 = i + 1 < ws.length ? clamp(x(iso(ws[i + 1].t))) : originX + totalW;
      if (i) L({ x1:x0, y1:yMonth, x2:x0, y2:yMonth + t.MONTH_H, stroke:t.GRID, w:0.45 });
      const label = `Week${w.week}`;
      if (x1 - x0 >= textW(label, 5.8 * FS) + 2)
        X({ x:x0 + (x1 - x0) / 2, y:yMonth + 11, s:label, size:5.8, fill:"#333", anchor:"middle" });
    });
  }
  L({ x1:originX, y1:yBand, x2:originX + totalW, y2:yBand, stroke:t.NAVY, w:0.9 });

  /* 4. marcos */
  milestones.forEach(({ m, x:xx, ly }) => {
    const col = m.color_override || (m.style === "xgate" ? t.XGATE : t.GATE);
    const lineColor = /^#[0-9A-Fa-f]{6}$/.test(m.line_color || "") ? m.line_color : "#6C80AA";
    const labelColor = /^#[0-9A-Fa-f]{6}$/.test(m.label_color || "") ? m.label_color : col;
    if (m.show_line !== false) L({ x1:xx, y1:guideTop, x2:xx, y2:bottom, stroke:lineColor, w:0.9, dash:"4 3" });
    X({ x:xx, y:ly, s:m.label, size:7.5, weight:700, fill:labelColor, anchor:"middle" });
    if (m.show_marker) G({ pts:[[xx - 5, ly + 14 * FS], [xx + 5, ly + 14 * FS], [xx, ly + 22 * FS]], fill:labelColor, stroke:labelColor });
  });

  /* 5. linha Today */
  if (showToday) {
    L({ x1:todayX, y1:guideTop, x2:todayX, y2:bottom, stroke:t.TODAY, w:1.1, dash:"5 3" });
    X({ x:todayX, y:yBand + 10 * FS, s:"Today", size:7.5, weight:700, fill:t.TODAY, anchor:"middle" });
  }

  /* 6-8. barras, marcadores e rótulos */
  layout.forEach((g, gi) => {
    const top = tops[gi];
    g.acts.forEach(a => {
      const st = activityColors(a, SS[a.status] || SS.ontime);
      const x0 = clamp(x(a.start)), x1 = clamp(x(a.end));
      const w = Math.max(2, x1 - x0);
      const lane = laneGeometry[gi][a.lane || 0];
      const y = top + lane.offset + lane.room + (t.ROW_H - renderedBarHeight) / 2;
      phaseBar(R, G, { x:x0, y, w, h:renderedBarHeight, sw:0.8, id:a.id }, st);

      const dur = durLabel(a, p);
      const label = (a.name || "") + (dur ? "  " + dur : "");
      const inside = a.label_position !== "above";
      const hasMk = (a.markers || []).length > 0;
      let visibleLabel = label;
      const labelSize = Math.min(6.5 * ACTIVITY_SCALE, renderedBarHeight * 0.7 / FS);
      const maxLabelW = Math.max(0, w - Math.min(renderedBarHeight * 0.44, w * 0.44) - 3);
      if (inside && textW(visibleLabel, labelSize * FS) > maxLabelW) {
        while (visibleLabel.length && textW(visibleLabel + "…", labelSize * FS) > maxLabelW) visibleLabel = visibleLabel.slice(0, -1);
        visibleLabel = visibleLabel ? visibleLabel + "…" : (textW("…", labelSize * FS) <= maxLabelW ? "…" : "");
      }
      if (visibleLabel) X({ x:x0 + w / 2, y:inside ? y + renderedBarHeight / 2 + labelSize * FS * 0.3 : y - (hasMk ? lane.room + 2.5 : 2.5), s:visibleLabel,
        size:labelSize, weight:700, fill:inside ? st.text : t.INK, anchor:"middle" });

      drawActivityMarkers(G, X, L, activityMarkerSets.get(a), y, FS);
      drawActivityDelays(L, a, x, originX, originX + totalW, y, renderedBarHeight);
      iconLayers.push({ a, y });
    });

    /* 9. painel esquerdo */
    const bh = laneGeometry[gi].reduce((sum, lane) => sum + lane.height, 0) - 4, by = top + 2;
    R({ x:t.PAD + t.GROUP_W, y:by, w:t.PANEL_W - 8, h:Math.max(12, bh), fill:t.NAVY, stroke:t.NAVY_DARK, sw:0.8, rx:2 });
    X({ x:t.PAD + t.GROUP_W + (t.PANEL_W - 8) / 2, y:by + Math.max(12, bh) / 2 + 3,
      s:g.comp.name, size:7.5, weight:600, fill:"#FFFFFF", anchor:"middle" });
    if (g.group) X({ x:t.PAD + t.GROUP_W / 2, y:by + Math.max(12, bh) / 2 + 3,
      s:g.group.label, size:7, fill:"#555", anchor:"middle" });
  });

  /* 10. legenda — largura calculada: rótulo personalizado pode ser bem maior
        que os nomes originais em inglês */
  if (!legendHidden(p)) {
    const shown = legendShown;
    const title = legendTitle(p);
    if (shown.length) {
      const lx = t.PAD + 4, ly = legendY;
      const wLabel = Math.max(...shown.map(k => textW(legendStatuses[k].label, 6.5 * FS)));
      const lw = Math.max(118, Math.ceil(Math.max(wLabel + 34, textW(title, 7 * FS) + 20)));
      const lh = legendHeight;
      R({ x:lx, y:ly, w:lw, h:lh, fill:"#FFFFFF", stroke:t.NAVY, sw:0.8, rx:2 });
      X({ x:lx + lw / 2, y:ly + 10 * legendScale, s:title, size:7, weight:700, fill:t.NAVY, anchor:"middle" });
      shown.forEach((k, i) => {
        const yy = ly + (16 + i * 11) * legendScale;
        R({ x:lx + 7, y:yy, w:11, h:8, fill:legendStatuses[k].fill, stroke:legendStatuses[k].stroke, sw:0.7 });
        X({ x:lx + 23, y:yy + 7 * legendScale, s:legendStatuses[k].label, size:6.5, fill:t.INK });
      });
    }
  }

  // Free icons may cross other lanes, so draw them above every activity.
  iconLayers.forEach(({ a, y }) => drawActivityIcons(G, X, a, x, originX, originX + totalW, y));
  drawAnnotations(X, p, x, originX, originX + totalW, yRows, bottom - t.BOT_PAD);
  if (FS !== 1) P.forEach(q => { if (q.k === "text") q.size = Math.round(q.size * FS * 100) / 100; });
  return { prims:P, width:Math.ceil(W), height:Math.ceil(H) };
}

/* ============================================================================
   CRONOGRAMA COMPACTO (SPEC-002 §9)
   Mesmo vocabulário de primitivas do completo e o mesmo serializador — um
   caminho de desenho só (regra 2). O que muda é o que entra: sem painel de
   componentes, sem legenda, sem faixa de título e sem logo. Sobram a régua de
   anos, a régua de meses de uma letra, as bandeirinhas de marco e as fases
   empacotadas em pistas por ocupação, não por componente. A régua respeita o
   mesmo modelo mensal ou semanal escolhido para o projeto.
   ========================================================================== */
const TC = { PAD:4, MONTH_W:12, WEEK_W:20, YEAR_H:11, MONTH_H:11, FLAG_H:20, LANE_H:11, BAR_H:9 };
const MONTH_INITIAL = m => MONTHS_PT[m].charAt(0).toUpperCase();
/* 23/Jun/2025 — a data cabe na bandeirinha sem virar 23/06/2025 ambíguo */
const shortDate = s => {
  const d = String(s).split("-");
  return d.length === 3 ? `${d[2]}/${MONTHS_PT[+d[1] - 1]}/${d[0]}` : "";
};

function buildCompactDisplayList(p, componentId) {
  const t = resolveTokens(p), SS = resolveBarStatuses(p), FS = t.FONT_SCALE;
  const P = [];
  const R = o => P.push(Object.assign({ k:"rect" }, o));
  const L = o => P.push(Object.assign({ k:"line" }, o));
  const X = o => P.push(Object.assign({ k:"text", size:5.5, anchor:"middle", fill:t.INK }, o));
  const G = o => P.push(Object.assign({ k:"poly" }, o));

  const mode = axisMode(p);
  const ms = monthList(p.project.chart_start, p.project.chart_end);
  const ws = mode === "week" ? weekList(p.project.chart_start, p.project.chart_end) : [];
  const originX = TC.PAD;
  const totalW = mode === "week" ? Math.max(TC.WEEK_W, ws.length * TC.WEEK_W)
    : Math.max(TC.MONTH_W, ms.length * TC.MONTH_W);
  const spanDays = Math.max(1, days(p.project.chart_start, p.project.chart_end));
  const x = d => originX + (days(p.project.chart_start, d) / spanDays) * totalW;
  const clamp = v => Math.max(originX, Math.min(originX + totalW, v));
  const inside = v => v >= originX - 2 && v <= originX + totalW + 2;
  const cut = (s, maxW, size) => {                  // trunca visível em vez de sumir com o nome
    let out = String(s);
    if (textW(out, size) <= maxW) return out;
    while (out.length > 1 && textW(out + "…", size) > maxW) out = out.slice(0, -1);
    return out.length > 1 ? out + "…" : "";
  };

  const yYear = 0, yMonth = TC.YEAR_H, yBand = TC.YEAR_H + TC.MONTH_H;
  const todayX = x(p.project.today || iso(Date.now()));
  const showToday = p.project.show_today_line !== false && todayX >= originX && todayX <= originX + totalW;
  const yFlag = yBand + (showToday ? 12 * FS : 0);

  /* 1. fases empacotadas por ocupação: sem painel à esquerda, a pista é dada
        pelo primeiro lugar livre na linha do tempo, não pelo componente */
  const acts = computeLayout(p).flatMap(group => !componentId || group.comp.id === componentId ? group.acts : []);
  acts.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  const laneEnd = [];
  const bars = acts.map(a => {
    const x0 = clamp(x(a.start)), x1 = Math.max(x0 + 2, clamp(x(a.end)));
    let lane = 0;
    while (laneEnd[lane] !== undefined && laneEnd[lane] > x0 - 1) lane++;
    laneEnd[lane] = x1;
    return { a, x0, x1, lane, markers:activityMarkers(a, x, originX, originX + totalW, FS) };
  });
  const laneCount = Math.max(1, laneEnd.length);

  /* 2. Program milestones retain their own band. Activity markers are placed
        directly above their associated bar, with local collision rows. */
  const flags = [];
  p.milestones.filter(m => !m.hidden).forEach(m => {
    const xx = x(m.date);
    if (!inside(xx)) return;
    flags.push({ x:xx, label:m.label, date:m.date, lane:null,
      color:/^#[0-9A-Fa-f]{6}$/.test(m.label_color || "") ? m.label_color :
        m.color_override || (m.style === "xgate" ? t.XGATE : t.GATE) });
  });
  flags.sort((a, b) => a.x - b.x);
  flags.forEach(f => {
    f.w = Math.max(textW(f.label, 5.5 * FS), textW(shortDate(f.date), 5 * FS)) + 3;
    let row = 0;
    while (flags.some(o => o !== f && o.row === row && Math.abs(o.x - f.x) < (o.w + f.w) / 2)) row++;
    f.row = row;
  });
  const flagRows = flags.length ? Math.max(...flags.map(f => f.row)) + 1 : 0;

  const guideTop = yFlag + flagRows * TC.FLAG_H * FS + (flagRows ? 4 * FS : 0);
  const yLanes = guideTop;
  let laneOffset = 0;
  const compactLanes = Array.from({ length:laneCount }, (_, lane) => {
    const room = Math.max(0, ...bars.filter(b => b.lane === lane).map(b => Math.max(markerRoom(b.markers, FS), iconRoom(b.a, 0.65))));
    const out = { offset:laneOffset, room };
    laneOffset += TC.LANE_H + room;
    return out;
  });
  const renderedBarHeight = TC.BAR_H * ACTIVITY_SCALE;
  const H = yLanes + laneOffset + TC.PAD;
  const W = originX + totalW + TC.PAD;

  /* 3. fundo e régua do modelo de eixo selecionado */
  R({ x:0, y:0, w:W, h:H, fill:"#FFFFFF" });
  R({ x:originX, y:yMonth, w:totalW, h:TC.MONTH_H, fill:"#FFFFFF", stroke:t.NAVY, sw:0.5 });
  if (mode === "quarter") {
    const { years, quarters } = quarterBands(ms, time => clamp(x(iso(time))), originX, originX + totalW);
    for (const band of years) {
      R({ x:band.left, y:yYear, w:Math.max(1, band.right - band.left - 0.5), h:TC.YEAR_H, fill:t.NAVY });
      X({ x:(band.left + band.right) / 2, y:yYear + TC.YEAR_H - 3, s:band.label, size:6.5, weight:700, fill:"#FFFFFF" });
    }
    for (const band of quarters) {
      L({ x1:band.left, y1:yMonth, x2:band.left, y2:yMonth + TC.MONTH_H, stroke:t.NAVY, w:0.4 });
      X({ x:(band.left + band.right) / 2, y:yMonth + TC.MONTH_H - 3, s:band.label, size:5.5, fill:t.NAVY });
    }
  } else if (mode === "month") {
    const years = {};
    ms.forEach((m, i) => { (years[m.y] = years[m.y] || []).push(i); });
    Object.keys(years).forEach(y => {
      const idx = years[y], x0 = originX + idx[0] * TC.MONTH_W, w = idx.length * TC.MONTH_W;
      R({ x:x0, y:yYear, w:Math.max(1, w - 1), h:TC.YEAR_H, fill:t.NAVY });
      X({ x:x0 + w / 2, y:yYear + TC.YEAR_H - 3, s:y, size:6.5, weight:700, fill:"#FFFFFF" });
    });
    ms.forEach((m, i) => {
      const x0 = originX + i * TC.MONTH_W;
      if (i) L({ x1:x0, y1:yMonth, x2:x0, y2:yMonth + TC.MONTH_H, stroke:t.NAVY, w:0.4 });
      X({ x:x0 + TC.MONTH_W / 2, y:yMonth + TC.MONTH_H - 3, s:MONTH_INITIAL(m.m), size:5.5, fill:t.NAVY });
    });
  } else {
    const monthGroups = [];
    ws.forEach((w, i) => {
      const last = monthGroups[monthGroups.length - 1];
      if (!last || last.y !== w.y || last.m !== w.m) monthGroups.push({ y:w.y, m:w.m, start:i, end:i + 1 });
      else last.end = i + 1;
    });
    monthGroups.forEach((g, i) => {
      const x0 = i === 0 ? originX : clamp(x(iso(ws[g.start].t)));
      const x1 = i + 1 < monthGroups.length ? clamp(x(iso(ws[monthGroups[i + 1].start].t))) : originX + totalW;
      R({ x:x0, y:yYear, w:Math.max(1, x1 - x0 - 0.5), h:TC.YEAR_H, fill:t.NAVY });
      X({ x:x0 + (x1 - x0) / 2, y:yYear + TC.YEAR_H - 3, s:`${MONTH_INITIAL(g.m)}/${String(g.y).slice(-2)}`,
        size:5.5, weight:700, fill:"#FFFFFF" });
    });
    ws.forEach((w, i) => {
      const x0 = i === 0 ? originX : clamp(x(iso(w.t)));
      const x1 = i + 1 < ws.length ? clamp(x(iso(ws[i + 1].t))) : originX + totalW;
      if (i) L({ x1:x0, y1:yMonth, x2:x0, y2:yMonth + TC.MONTH_H, stroke:t.NAVY, w:0.35 });
      X({ x:x0 + (x1 - x0) / 2, y:yMonth + TC.MONTH_H - 3, s:`Week${w.week}`, size:4.2, fill:t.NAVY });
    });
  }

  /* 4. bandeirinhas — triângulo, nome e data; guia fina até a fase do marcador */
  flags.forEach(f => {
    const top = yFlag + f.row * TC.FLAG_H * FS;
    G({ pts:[[f.x - 3.2, top], [f.x + 3.2, top], [f.x, top + 5 * FS]], fill:f.color, stroke:f.color });
    X({ x:f.x, y:top + 10 * FS, s:f.label, size:5.5, weight:700, fill:f.color });
    X({ x:f.x, y:top + 15 * FS, s:shortDate(f.date), size:5, fill:f.color });
    if (f.lane !== null) {
      const barTop = yLanes + f.lane * TC.LANE_H + (TC.LANE_H - TC.BAR_H) / 2;
      if (barTop > guideTop) L({ x1:f.x, y1:guideTop, x2:f.x, y2:barTop, stroke:f.color, w:0.4 });
    }
  });

  /* 5. barras de fase */
  bars.forEach(b => {
    const st = activityColors(b.a, SS[b.a.status] || SS.ontime);
    const lane = compactLanes[b.lane];
    const y = yLanes + lane.offset + lane.room + (TC.LANE_H - renderedBarHeight) / 2;
    const w = b.x1 - b.x0;
    phaseBar(R, G, { x:b.x0, y, w, h:renderedBarHeight, sw:0.6, id:b.a.id }, st);
    const dur = durLabel(b.a, p);
    const labelSize = Math.min(5.5 * ACTIVITY_SCALE, renderedBarHeight * 0.7 / FS);
    const label = cut((b.a.name || "") + (dur ? " " + dur : ""), w - Math.min(renderedBarHeight * 0.44, w * 0.44) - 3, labelSize * FS);
    if (label) X({ x:b.x0 + w / 2, y:y + renderedBarHeight / 2 + labelSize * FS * 0.3, s:label, size:labelSize, weight:700, fill:st.text });
    drawActivityMarkers(G, X, L, b.markers, y, FS);
    drawActivityDelays(L, b.a, x, originX, originX + totalW, y, renderedBarHeight);
  });

  /* 6. Today — a única guia vertical que sobrevive ao corte: sem linhas de
        componente para alinhar, as guias de marco só sujariam a faixa */
  if (showToday) {
    X({ x:todayX, y:yBand + 8 * FS, s:"Today", size:5.5, weight:700, fill:t.TODAY });
    L({ x1:todayX, y1:guideTop, x2:todayX, y2:H - TC.PAD, stroke:t.TODAY, w:0.8, dash:"3 2" });
  }

  bars.forEach(b => {
    const lane = compactLanes[b.lane];
    const y = yLanes + lane.offset + lane.room + (TC.LANE_H - renderedBarHeight) / 2;
    drawActivityIcons(G, X, b.a, x, originX, originX + totalW, y, 0.65);
  });
  drawAnnotations(X, p, x, originX, originX + totalW, yLanes, H - TC.PAD, 0.65);
  if (FS !== 1) P.forEach(q => { if (q.k === "text") q.size = Math.round(q.size * FS * 100) / 100; });
  return { prims:P, width:Math.ceil(W), height:Math.ceil(H) };
}

const CHART_VARIANTS = new Set(["full", "compact"]);
const chartVariant = el => (CHART_VARIANTS.has(el && el.variant) ? el.variant : "full");

/* ---- serializador SVG ----------------------------------------------------- */
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function toSVG(dl) {
  const o = [`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${dl.width}" height="${dl.height}" viewBox="0 0 ${dl.width} ${dl.height}" font-family="Segoe UI, Arial, Liberation Sans, sans-serif">`];
  for (const p of dl.prims) {
    if (p.k === "rect")
      o.push(`<rect x="${p.x.toFixed(2)}" y="${p.y.toFixed(2)}" width="${p.w.toFixed(2)}" height="${p.h.toFixed(2)}"${p.rx ? ` rx="${p.rx}"` : ""} fill="${p.fill}"${p.stroke ? ` stroke="${p.stroke}" stroke-width="${p.sw || 1}"` : ""}${p.id ? ` data-aid="${esc(p.id)}"` : ""}/>`);
    else if (p.k === "line")
      o.push(`<line x1="${p.x1.toFixed(2)}" y1="${p.y1.toFixed(2)}" x2="${p.x2.toFixed(2)}" y2="${p.y2.toFixed(2)}" stroke="${p.stroke}" stroke-width="${p.w || 1}"${p.dash ? ` stroke-dasharray="${p.dash}"` : ""}/>`);
    else if (p.k === "text")
      o.push(`<text x="${p.x.toFixed(2)}" y="${p.y.toFixed(2)}" font-size="${p.size}"${p.weight ? ` font-weight="${p.weight}"` : ""} fill="${p.fill}" text-anchor="${p.anchor}">${esc(p.s)}</text>`);
    else if (p.k === "poly")
      o.push(`<polygon points="${p.pts.map(q => q[0].toFixed(2) + "," + q[1].toFixed(2)).join(" ")}" fill="${p.fill}" stroke="${p.stroke}" stroke-width="0.6"/>`);
    else if (p.k === "img")
      o.push(`<image x="${p.x.toFixed(2)}" y="${p.y.toFixed(2)}" width="${p.w.toFixed(2)}" height="${p.h.toFixed(2)}" preserveAspectRatio="xMinYMid meet" href="${LOGO_URI}" xlink:href="${LOGO_URI}"/>`);
  }
  o.push("</svg>");
  return o.join("");
}

/* ============================================================================
   INTEROP EXCEL — layout legado do Schedule Generator Tool
   Abas: "Input Timeline", "Input Milestone", "Schedule" (gráfico)
   ========================================================================== */

const TL_COLS = ["Component","Description","Initial Date","Final Date","Status","Status Shape",
                 "Milestone Individual","Milestone","Milestone Status","Month","Weeks","System","SSTL",
                 "Supplier"];   /* anexada ao fim: mover coluna deslocaria o que a macro legada espera */
const MS_COLS = ["Milestone","Type","Initial Date","Final Date","Level","Color Milestone"];
const TL_W = [18,24,12,12,15,11,20,12,14,8,8,9,10,18];
const MS_W = [20,18,12,12,8,16];

const brDate = s => { const d = String(s).split("-"); return d.length === 3 ? `${d[2]}/${d[1]}/${d[0]}` : ""; };
const serial = s => Math.round((parseD(s) - Date.UTC(1899, 11, 30)) / DAY);

/* ---- projeto -> matriz de linhas no layout legado ------------------------- */
function toLegacyTimeline(p) {
  const rows = [], SS = resolveStatuses(p);
  const groups = new Map((p.groups || []).map(g => [g.id, g.label]));
  computeLayout(p).forEach((g, gi) => {
    if (gi) rows.push(null);                              // linha em branco entre componentes
    const sys = groups.get(g.comp.group_id) || "";
    const acts = [...g.acts].sort((a, b) => (a.lane || 0) - (b.lane || 0));
    acts.forEach(a => {
      const mk = (a.markers || [])[0];
      rows.push([g.comp.name, a.name, a.start, a.end, (SS[a.status] || {}).label || "",
                 "", mk ? mk.label : "", mk ? mk.date : "", "",
                 months(a.start, a.end), weeks(a.start, a.end), sys, "", g.comp.supplier || ""]);
      (a.markers || []).slice(1).forEach(m =>                // marcadores extras viram linha "."
        rows.push([g.comp.name, ".", "", "", "", "", m.label, m.date, "", "", "", sys, "", g.comp.supplier || ""]));
    });
  });
  return rows;
}
function toLegacyMilestones(p) {
  return p.milestones.map(m => [m.label, m.style === "xgate" ? "Milestone" : "Main Milestone",
                                m.date, "", 1, m.style === "xgate" ? 2 : 1]);
}
function toTSV(header, rows) {
  const line = r => (r || []).map(c => (c == null ? "" : /^\d{4}-\d{2}-\d{2}$/.test(c) ? brDate(c) : c)).join("\t");
  return [header.join("\t")].concat(rows.map(line)).join("\r\n");
}

/* ---- leitura de bloco colado --------------------------------------------- */
function normDate(v) {
  const s = String(v == null ? "" : v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const br = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  if (br) return `${br[3]}-${br[2].padStart(2, "0")}-${br[1].padStart(2, "0")}`;
  if (/^\d{5}$/.test(s)) return iso(Date.UTC(1899, 11, 30) + Number(s) * DAY);   // serial Excel
  return "";
}
const STATUS_ALIAS = {
  ontime:"ontime", "on time":"ontime", "no prazo":"ontime", "":"ontime",
  delayed:"delayed", atrasado:"delayed", late:"delayed",
  concluded:"concluded", concluido:"concluded", "concluído":"concluded", done:"concluded",
  "concluded delay":"concluded_delay", "concluido com atraso":"concluded_delay", concluded_delay:"concluded_delay",
  attention:"attention", "attention point":"attention", "atencao":"attention", "atenção":"attention"
};
const normStatus = (v, p) => {
  const k = String(v || "").trim().toLowerCase();
  if (p) {                                   // rótulos personalizados vencem os sinônimos
    const SS = resolveStatuses(p);
    const hit = Object.keys(SS).find(x => SS[x].label.toLowerCase() === k);
    if (hit) return hit;
  }
  return STATUS_ALIAS[k] || "ontime";
};

function parseBlock(text, p) {
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  if (!lines.length) return { added:0, skipped:0, kind:"vazio" };
  const head = lines[0].split("\t").map(h => h.trim().toLowerCase().replace(/\s+/g, " "));
  const at = n => head.indexOf(n);
  const get = (c, n) => { const i = at(n); return i < 0 ? "" : (c[i] || "").trim(); };

  /* --- Input Milestone --- */
  if (at("type") >= 0 && at("milestone") >= 0 && at("component") < 0) {
    let added = 0, skipped = 0;
    lines.slice(1).forEach(l => {
      const c = l.split("\t");
      const label = get(c, "milestone"), d = normDate(get(c, "initial date"));
      if (!label || label === "." || !d) { if (label && label !== ".") skipped++; return; }
      const type = get(c, "type").toLowerCase();
      const isMain = type.startsWith("main");
      p.milestones.push({ id:uid("m"), label, date:d,
        style:isMain ? "gate" : "xgate", show_line:true, show_marker:!isMain });
      added++;
    });
    return { added, skipped, kind:"marcos" };
  }

  /* --- Input Timeline --- */
  if (at("component") < 0) return { added:0, skipped:0, kind:"desconhecido" };
  let added = 0, skipped = 0, mk = 0;
  const laneOf = new Map();
  lines.slice(1).forEach(l => {
    const c = l.split("\t");
    const cname = get(c, "component");
    if (!cname) return;
    const sys = get(c, "system");
    const sysOf = x => { const g = (p.groups || []).find(y => y.id === x.group_id); return g ? g.label : ""; };
    let comp = p.components.find(x => x.name === cname && (!sys || sysOf(x) === sys));
    if (!comp) {
      let gid = null;
      if (sys) {
        let g = (p.groups || []).find(x => x.label === sys);
        if (!g) { g = { id:uid("g"), label:sys, order:p.groups.length }; p.groups.push(g); }
        gid = g.id;
      }
      comp = { id:uid("c"), name:cname, group_id:gid, order:p.components.length };
      const sup = get(c, "supplier");
      if (sup) comp.supplier = sup;
      p.components.push(comp);
    }
    const s = normDate(get(c, "initial date")), e = normDate(get(c, "final date"));
    const desc = get(c, "description");
    const mlabel = get(c, "milestone individual"), mdate = normDate(get(c, "milestone"));

    if (s && e && desc && desc !== ".") {
      const lane = laneOf.get(comp.id) || 0;
      laneOf.set(comp.id, lane + 1);
      const act = { id:uid("a"), component_id:comp.id, name:desc, start:s, end:e,
                    status:normStatus(get(c, "status"), p), lane, markers:[] };
      if (mlabel) { act.markers.push({ label:mlabel, date:mdate || midOf(act) }); mk++; }
      p.activities.push(act);
      added++;
    } else if (mlabel) {
      const own = p.activities.filter(a => a.component_id === comp.id);
      const host = mdate
        ? (own.find(a => days(a.start, mdate) >= 0 && days(mdate, a.end) >= 0) || own[own.length - 1])
        : own[own.length - 1];
      if (host) { (host.markers = host.markers || []).push({ label:mlabel, date:mdate || midOf(host) }); mk++; }
      else skipped++;
    } else if (desc && desc !== ".") skipped++;
  });
  return { added, skipped, mk, kind:"atividades" };
}

/* ---- gerador .xlsx (zip OOXML escrito à mão, sem dependências) ----------- */
const CRC_T = (() => { const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t; })();
function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
const enc = s => new TextEncoder().encode(s);

function zipStore(files) {                                  // método 0 (store): Excel aceita
  const parts = [], cdir = []; let off = 0;
  files.forEach(f => {
    const name = enc(f.name), data = f.data, crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true);
    lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true);
    parts.push(new Uint8Array(lh.buffer), name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
    ch.setUint16(28, name.length, true); ch.setUint32(42, off, true);
    cdir.push(new Uint8Array(ch.buffer), name);
    off += 30 + name.length + data.length;
  });
  const cdSize = cdir.reduce((n, x) => n + x.length, 0);
  const eo = new DataView(new ArrayBuffer(22));
  eo.setUint32(0, 0x06054b50, true); eo.setUint16(8, files.length, true); eo.setUint16(10, files.length, true);
  eo.setUint32(12, cdSize, true); eo.setUint32(16, off, true);
  const all = parts.concat(cdir, [new Uint8Array(eo.buffer)]);
  const total = all.reduce((n, x) => n + x.length, 0);
  const out = new Uint8Array(total); let q = 0;
  all.forEach(x => { out.set(x, q); q += x.length; });
  return out;
}

const XE = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const colLetter = i => { let s = "", n = i; do { s = String.fromCharCode(65 + n % 26) + s; n = Math.floor(n / 26) - 1; } while (n >= 0); return s; };

/* s: 0 normal · 1 header · 2 data · 3 número · 4 título · 5 célula cinza */
function cell(ci, ri, v, style) {
  const r = colLetter(ci) + ri;
  if (v == null || v === "") return style ? `<c r="${r}" s="${style}"/>` : "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return `<c r="${r}" s="2"><v>${serial(v)}</v></c>`;
  if (typeof v === "number") return `<c r="${r}" s="3"><v>${v}</v></c>`;   // número nunca herda o formato de data
  return `<c r="${r}" s="${style || 0}" t="inlineStr"><is><t xml:space="preserve">${XE(v)}</t></is></c>`;
}
function sheetXml(rows, widths, opts = {}) {
  const cols = widths ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : "";
  const body = rows.map((r, i) => {
    if (!r) return "";
    const ri = i + 1;
    const cells = r.cells.map((v, ci) => cell(ci, ri, v, r.style)).join("");
    return cells ? `<row r="${ri}"${r.h ? ` ht="${r.h}" customHeight="1"` : ""}>${cells}</row>` : "";
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetViews><sheetView${opts.tab ? ' tabSelected="1"' : ""} workbookViewId="0" showGridLines="${opts.grid === false ? 0 : 1}"/></sheetViews>
${cols}<sheetData>${body}</sheetData>${opts.filter ? `<autoFilter ref="${opts.filter}"/>` : ""}${opts.merges ? `<mergeCells count="${opts.merges.length}">${opts.merges.map(m => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>` : ""}<pageMargins left="0.5" right="0.5" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>${opts.drawing ? `<drawing r:id="rId1"/>` : ""}</worksheet>`;
}

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="3">
<font><sz val="10"/><name val="Calibri"/></font>
<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
<font><b/><sz val="14"/><color rgb="FF243782"/><name val="Calibri"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF243782"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFD9D9D9"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FFBFBFBF"/></left><right style="thin"><color rgb="FFBFBFBF"/></right><top style="thin"><color rgb="FFBFBFBF"/></top><bottom style="thin"><color rgb="FFBFBFBF"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="6">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function buildXlsx(p, png, pngW, pngH) {
  const tl = toLegacyTimeline(p), msr = toLegacyMilestones(p);
  const nCols = TL_COLS.length;

  /* aba 1 — Input Timeline */
  const rows1 = [{ cells:[p.project.name || ""], style:4, h:22 },
                 { cells:TL_COLS, style:1, h:26 }];
  tl.forEach(r => rows1.push(r ? { cells:r, style:2 } : { cells:[] }));
  const s1 = sheetXml(rows1, TL_W, { tab:true, filter:`A2:${colLetter(nCols - 1)}2`, merges:[`A1:${colLetter(nCols - 1)}1`] });

  /* aba 2 — Input Milestone */
  const rows2 = [{ cells:MS_COLS, style:1, h:26 }];
  msr.forEach(r => rows2.push({ cells:r, style:2 }));
  const s2 = sheetXml(rows2, MS_W, { filter:`A1:${colLetter(MS_COLS.length - 1)}1` });

  /* aba 4 — Auditoria (SPEC-006 / ADR-004): a consulta que o legado nunca teve */
  const A = auditProgram(p);
  const rows4 = [{ cells:["AUDITORIA — " + (p.project.name || "")], style:4, h:22 },
    { cells:["Responsável", A.meta.owner || "—", "Atualização", A.meta.lastUpdate || "—", "Hoje", A.meta.today], style:2 },
    { cells:[] },
    { cells:["Marcos do programa"], style:4 },
    { cells:["Marco","Tipo","Data","Semanas","Situação","Em curso","Em risco"], style:1 }];
  A.gates.forEach(g => rows4.push({ cells:[g.label, g.style === "xgate" ? "Milestone" : "Main Milestone",
    g.date, g.weeks, STATE_LABEL[g.state], g.crossing, g.atRisk.length], style:2 }));
  rows4.push({ cells:[] }, { cells:["Marcos individuais por componente"], style:4 },
    { cells:["Componente","Fornecedor","Atividade","Marco","Data","Semanas","Situação"], style:1 });
  A.markers.forEach(m => rows4.push({ cells:[m.component, m.supplier, m.activity, m.label,
    m.date, m.weeks, STATE_LABEL[m.state]], style:2 }));
  rows4.push({ cells:[] }, { cells:["Fornecedores"], style:4 },
    { cells:["Fornecedor","Componentes","Atividades","Em atraso","Próximo marco","Data"], style:1 });
  A.suppliers.forEach(x => rows4.push({ cells:[x.name || "(não informado)", x.components, x.activities,
    x.late, x.nextLabel, x.nextDate || ""], style:2 }));
  rows4.push({ cells:[] }, { cells:["Achados"], style:4 }, { cells:["Código","Nível","Descrição"], style:1 });
  A.findings.forEach(f => rows4.push({ cells:[f.code, f.level === "warn" ? "Atenção" : "Informação", f.message], style:2 }));
  if (!A.findings.length) rows4.push({ cells:["—", "", "Nenhum achado."], style:2 });
  const s4 = sheetXml(rows4, [24,20,26,20,12,10,14], {});

  /* aba 3 — Schedule (imagem do gráfico) */
  const s3 = sheetXml([{ cells:[png ? "" : "Gráfico indisponível: exporte novamente com o preview carregado."] }],
                      null, { grid:false, drawing:!!png });

  const files = [
    { name:"[Content_Types].xml", data:enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Default Extension="png" ContentType="image/png"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/worksheets/sheet4.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${png ? `
<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>` : ""}
</Types>`) },
    { name:"_rels/.rels", data:enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`) },
    { name:"xl/workbook.xml", data:enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>
<sheet name="Input Timeline" sheetId="1" r:id="rId1"/>
<sheet name="Input Milestone" sheetId="2" r:id="rId2"/>
<sheet name="Schedule" sheetId="3" r:id="rId3"/>
<sheet name="Auditoria" sheetId="4" r:id="rId5"/>
</sheets></workbook>`) },
    { name:"xl/_rels/workbook.xml.rels", data:enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>
<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
<Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet4.xml"/>
</Relationships>`) },
    { name:"xl/styles.xml", data:enc(STYLES_XML) },
    { name:"xl/worksheets/sheet1.xml", data:enc(s1) },
    { name:"xl/worksheets/sheet2.xml", data:enc(s2) },
    { name:"xl/worksheets/sheet3.xml", data:enc(s3) },
    { name:"xl/worksheets/sheet4.xml", data:enc(s4) }
  ];

  if (png) {
    const EMU = 9525;
    files.push(
      { name:"xl/worksheets/_rels/sheet3.xml.rels", data:enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>
</Relationships>`) },
      { name:"xl/drawings/_rels/drawing1.xml.rels", data:enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/>
</Relationships>`) },
      { name:"xl/drawings/drawing1.xml", data:enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<xdr:oneCellAnchor>
<xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
<xdr:ext cx="${pngW * EMU}" cy="${pngH * EMU}"/>
<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Schedule"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>
<xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>
<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${pngW * EMU}" cy="${pngH * EMU}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr>
</xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`) },
      { name:"xl/media/image1.png", data:png }
    );
  }
  return zipStore(files);
}


/* ============================================================================
   EXPORT PDF — vetorial, escrito à mão a partir do MESMO display list.
   Sem biblioteca: o PDF é montado como texto latin-1 + tabela xref.
   ========================================================================== */

/* larguras Helvetica (AFM, /1000) para os caracteres 32..126 — centralização fiel */
const HELV_W = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,
556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,
1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,
667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,
333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,
556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
function pdfTextW(s, size, bold) {
  let u = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    u += (c >= 32 && c <= 126) ? HELV_W[c - 32] : 556;
  }
  return u / 1000 * size * (bold ? 1.06 : 1);
}

const PAGES = {                       // pontos (1 pt = 1/72")
  a3l:{ w:1190.55, h:841.89, label:"A3 paisagem" },
  a4l:{ w:841.89,  h:595.28, label:"A4 paisagem" }
};
/* O gráfico é muito largo e baixo (≈3,8:1); em A3 sobra papel em branco em cima
   e embaixo. "fit" gera uma página do tamanho exato do desenho — melhor para
   colar em apresentação. A3/A4 continuam disponíveis para imprimir. */

const hexRGB = h => {
  const n = parseInt(String(h).replace("#", ""), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
    .map(v => v.toFixed(3)).join(" ");
};
const pdfStr = s => String(s).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
const f2 = n => (Math.round(n * 100) / 100).toString();

/* base64 -> bytes, e extração do IHDR/IDAT para embutir o PNG no PDF sem
   recomprimir (PNG RGB8 não entrelaçado == Flate com Predictor 15). */
function b64Bytes(b64) {
  const bin = atob(b64), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
let LOGO_PDF = undefined;
function logoForPdf() {
  if (LOGO_PDF !== undefined) return LOGO_PDF;
  try {
    const d = b64Bytes(LOGO_B64), dv = new DataView(d.buffer);
    let q = 8, w = 0, h = 0, ok = false; const idat = [];
    while (q < d.length) {
      const len = dv.getUint32(q);
      const typ = String.fromCharCode(d[q + 4], d[q + 5], d[q + 6], d[q + 7]);
      if (typ === "IHDR") {
        w = dv.getUint32(q + 8); h = dv.getUint32(q + 12);
        ok = d[q + 16] === 8 && d[q + 17] === 2 && d[q + 20] === 0;   // 8 bits, RGB, sem entrelace
      } else if (typ === "IDAT") idat.push(d.subarray(q + 8, q + 8 + len));
      else if (typ === "IEND") break;
      q += 12 + len;
    }
    if (!ok || !idat.length) return (LOGO_PDF = null);
    const total = idat.reduce((n, a) => n + a.length, 0);
    const all = new Uint8Array(total); let o = 0;
    idat.forEach(a => { all.set(a, o); o += a.length; });
    let str = ""; for (let i = 0; i < all.length; i++) str += String.fromCharCode(all[i]);
    return (LOGO_PDF = { w, h, data:str });
  } catch (e) { return (LOGO_PDF = null); }
}

function buildPDF(p, dl, pageKey) {
  const M = 28.35;                                   // margem de 10 mm
  const FOOT = 16;
  const pg = (pageKey && typeof pageKey === "object") ? pageKey
    : pageKey === "fit" ? { w:dl.width + 2 * M, h:dl.height + 2 * M + FOOT, label:"sob medida" }
    : (PAGES[pageKey] || PAGES.a3l);
  const k = Math.min((pg.w - 2 * M) / dl.width, (pg.h - 2 * M - FOOT) / dl.height);
  const offX = (pg.w - dl.width * k) / 2;
  const offY = M + FOOT + (pg.h - 2 * M - FOOT - dl.height * k) / 2;
  const X = x => f2(offX + x * k);
  const Y = y => f2(pg.h - offY - y * k);             // PDF cresce para cima
  const S = v => f2(Math.max(0.15, v * k));

  const o = [];
  for (const q of dl.prims) {
    if (q.k === "rect") {
      o.push(`${X(q.x)} ${Y(q.y + q.h)} ${f2(q.w * k)} ${f2(q.h * k)} re`);
      if (q.fill) o.push(`${hexRGB(q.fill)} rg`);
      if (q.stroke) o.push(`${hexRGB(q.stroke)} RG ${S(q.sw || 1)} w`);
      o.push(q.fill && q.stroke ? "B" : q.stroke ? "S" : "f");
    } else if (q.k === "line") {
      o.push(`${hexRGB(q.stroke)} RG ${S(q.w || 1)} w`);
      o.push(q.dash ? `[${q.dash.split(/\s+/).map(v => f2(Number(v) * k)).join(" ")}] 0 d` : "[] 0 d");
      o.push(`${X(q.x1)} ${Y(q.y1)} m ${X(q.x2)} ${Y(q.y2)} l S`);
      o.push("[] 0 d");
    } else if (q.k === "poly") {
      o.push(`${hexRGB(q.fill)} rg`);
      q.pts.forEach((pt, i) => o.push(`${X(pt[0])} ${Y(pt[1])} ${i ? "l" : "m"}`));
      o.push("h f");
    } else if (q.k === "img" && logoForPdf()) {
      o.push(`q ${f2(q.w * k)} 0 0 ${f2(q.h * k)} ${X(q.x)} ${Y(q.y + q.h)} cm /Im1 Do Q`);
    } else if (q.k === "text") {
      const bold = (q.weight || 400) >= 600;
      const size = q.size * k;
      let x = q.x;
      if (q.anchor === "middle") x -= pdfTextW(q.s, q.size, bold) / 2;
      else if (q.anchor === "end") x -= pdfTextW(q.s, q.size, bold);
      o.push(`BT /${bold ? "F2" : "F1"} ${f2(size)} Tf ${hexRGB(q.fill)} rg ${X(x)} ${Y(q.y)} Td (${pdfStr(q.s)}) Tj ET`);
    }
  }
  /* rodapé: contexto de quem imprimiu, sem poluir o desenho */
  const productName = p.argus?.name || 'TimeLine Studio';
  const foot = `${p.project.name || "Projeto"}${p.project.last_update ? " · Last update on: " + p.project.last_update : ""} · ${p.project.classification || ""} · gerado em ${brDate(iso(Date.now()))} · ${productName}`;
  o.push(`BT /F1 7 Tf 0.45 0.45 0.45 rg ${f2(M)} ${f2(M)} Td (${pdfStr(foot)}) Tj ET`);

  const content = o.join("\n");
  const lg = logoForPdf();
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f2(pg.w)} ${f2(pg.h)}] ` +
      `/Resources << /Font << /F1 5 0 R /F2 6 0 R >>` +
      `${lg ? " /XObject << /Im1 8 0 R >>" : ""} >> /Contents 4 0 R >>`,
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    `<< /Title (${pdfStr(p.project.name || productName)}) /Producer (${pdfStr(productName)}) >>`
  ];
  if (lg) objs.push(
    `<< /Type /XObject /Subtype /Image /Width ${lg.w} /Height ${lg.h} /ColorSpace /DeviceRGB ` +
    `/BitsPerComponent 8 /Filter /FlateDecode ` +
    `/DecodeParms << /Predictor 15 /Colors 3 /BitsPerComponent 8 /Columns ${lg.w} >> ` +
    `/Length ${lg.data.length} >>\nstream\n${lg.data}\nendstream`);

  let out = "%PDF-1.4\n";
  const xref = [];
  objs.forEach((body, i) => { xref.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const start = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  xref.forEach(off => { out += String(off).padStart(10, "0") + " 00000 n \n"; });
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${start}\n%%EOF\n`;

  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xFF;   // latin-1
  return bytes;
}


/* ============================================================================
   EXPORT PPTX — OOXML montado à mão (ADR-006 §3, SPEC-007 §7)
   Palco de 960×540 px -> 12192000×6858000 EMU, a 12700 EMU/px.
   ========================================================================== */

const STAGE_W = 960, STAGE_H = 540, EMU_PX = 12700;
const DECK_DEFAULT = { accent:"#243782", bg:"#FFFFFF", fg:"#131821", font:"Segoe UI" };

function deckTheme(p) {
  const t = ((p.project.deck || {}).theme) || {};
  const font = typeof t.font === "string" ? t.font.trim().slice(0, 40) : "";
  return {
    accent: isHex(t.accent) ? t.accent : DECK_DEFAULT.accent,
    bg:     isHex(t.bg)     ? t.bg     : DECK_DEFAULT.bg,
    fg:     isHex(t.fg)     ? t.fg     : DECK_DEFAULT.fg,
    font:   /^[A-Za-z0-9 ._-]{1,40}$/.test(font) ? font : DECK_DEFAULT.font
  };
}
const hx = c => String(c || "#000000").replace("#", "").toUpperCase();
const emu = v => Math.round(v * EMU_PX);

/* ---- texto com estilo por trecho (contrato 1.9) ---------------------------
   `runs` espelha a:r do OOXML. Quando ausente, o elemento continua sendo um
   trecho só com os atributos antigos — nenhum documento anterior muda de cara.
   Um \n dentro de um trecho abre parágrafo, mesma regra que `text` já tinha. */
function runsOf(el) {
  const rs = Array.isArray(el.runs) ? el.runs.filter(r => r && typeof r.text === "string") : [];
  if (rs.length) return rs;
  return [{ text:String(el.text == null ? "" : el.text) }];
}
/* Parágrafos: lista de listas de trechos. Trecho vazio depois de quebrar não
   vira <a:r>, senão o PowerPoint desenha um run sem conteúdo. */
function runParas(el) {
  const paras = [[]];
  runsOf(el).forEach(r => {
    const parts = String(r.text).split("\n");
    parts.forEach((piece, i) => {
      if (i) paras.push([]);
      if (piece !== "") paras[paras.length - 1].push(Object.assign({}, r, { text:piece }));
    });
  });
  return paras;
}
const runsPlain = el => runsOf(el).map(r => r.text).join("");

/* ---- semáforo de status (contrato 1.9) ------------------------------------
   Um elemento só: sete badges por slide OPR em primitivas soltas estourariam
   o teto de 40 elementos (SPEC-008 §2). */
const STATUS_COLORS = ["#00B050", "#FFFF00", "#FF0000", "#2F7BF6", "#7F7F7F"];
const STATUS_PILL = "#F7F6F3", STATUS_BOX = "#E7E3D9", STATUS_OFF = "#FFFFFF", STATUS_LABEL = "#6E6E6E";
function statusOf(el) {
  const slots = Math.min(5, Math.max(1, Math.round(Number(el.slots) || 3)));
  const raw = el.level == null ? 0 : Math.round(Number(el.level));
  return {
    label: typeof el.label === "string" ? el.label.slice(0, 12) : "RISK",
    slots,
    level: Number.isFinite(raw) && raw >= 0 && raw < slots ? raw : (raw === -1 ? -1 : 0)
  };
}
/* Geometria em fração da altura: o badge escala junto se o usuário arrastar a alça. */
function statusGeom(el) {
  const st = statusOf(el), h = el.h, w = el.w;
  const pad = h * 0.14, dia = h * 0.5, gap = h * 0.08;
  const boxW = st.slots * dia + (st.slots - 1) * gap + pad * 2;
  const boxH = dia + pad * 2;
  const boxX = Math.max(0, w - boxW - pad);
  return { st, pad, dia, gap, boxW, boxH, boxX, boxY:(h - boxH) / 2,
    labelW:Math.max(0, boxX - pad), fs:Math.max(6, h * 0.42) };
}

/* ---- corpo de texto ------------------------------------------------------- */
function txBody(el, th) {
  const size = Math.round((el.size || 14) * 100);
  const rPr = r => {
    const sz = Math.round((r.size || el.size || 14) * 100);
    const b = (r.bold == null ? el.bold : r.bold) ? ' b="1"' : "";
    const i = (r.italic == null ? el.italic : r.italic) ? ' i="1"' : "";
    const u = (r.underline == null ? el.underline : r.underline) ? ' u="sng"' : "";
    const font = /^[A-Za-z0-9 ._-]{1,40}$/.test(el.font || "") ? el.font : th.font;
    return `<a:rPr lang="pt-BR" sz="${sz}"${b}${i}${u} dirty="0">` +
      `<a:solidFill><a:srgbClr val="${hx(r.color || el.color || th.fg)}"/></a:solidFill>` +
      `<a:latin typeface="${XE(font)}"/></a:rPr>`;
  };
  const body = runParas(el).map(runs => runs.length === 0
    ? `<a:p><a:pPr algn="${el.align || "l"}"/><a:endParaRPr lang="pt-BR" sz="${size}"/></a:p>`
    : `<a:p><a:pPr algn="${el.align || "l"}"/>` +
      runs.map(r => `<a:r>${rPr(r)}<a:t>${XE(r.text)}</a:t></a:r>`).join("") + `</a:p>`).join("");
  const bodyPr = el.timelineText
    ? '<a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0"><a:noAutofit/></a:bodyPr>'
    : el.visual
    ? `<a:bodyPr wrap="square" vertOverflow="clip" horzOverflow="clip" lIns="0" tIns="0" rIns="0" bIns="0">${el.autoFit ? '<a:normAutofit/>' : '<a:noAutofit/>'}</a:bodyPr>`
    : `<a:bodyPr wrap="square" lIns="45720" tIns="45720" rIns="45720" bIns="45720"><a:normAutofit/></a:bodyPr>`;
  return `<p:txBody>${bodyPr}` +
         `<a:lstStyle/>${body}</p:txBody>`;
}

const PRST = { rect:"rect", roundRect:"roundRect", ellipse:"ellipse", line:"line" };

const rotationAttr = el => Number.isFinite(el.rotation) && el.rotation !== 0 ? ` rot="${Math.round(el.rotation * 60000)}"` : "";
// Traverse in drawing order so nested pictures and their relationships agree.
function pictureElements(elements, ordered = true) {
  const items = [...(elements || [])];
  if (ordered) items.sort((a, b) => (a.z || 0) - (b.z || 0));
  return items.flatMap(el => el.type === "group" ? pictureElements(el.elements, ordered) : [el]);
}

function shapeXml(el, id, th, mediaRid, groupContext) {
  const levelLine = el.levelLine === true;
  const x = emu(el.x), y = emu(el.y + (levelLine ? el.h / 2 : 0)), w = emu(el.w), h = levelLine ? 0 : emu(el.h);
  const xfrm = `<a:xfrm${rotationAttr(el)}${el.shape === "line" && el.flipV ? ' flipV="1"' : ''}><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm>`;

  if (el.type === "group" && groupContext) {
    const children = [...(el.elements || [])].sort((a, b) => (a.z || 0) - (b.z || 0));
    return `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${id}" name="${XE(el.id || `Grupo ${id}`)}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
      `<p:grpSpPr><a:xfrm${rotationAttr(el)}><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/>` +
      `<a:chOff x="${x}" y="${y}"/><a:chExt cx="${w}" cy="${h}"/></a:xfrm></p:grpSpPr>` +
      children.map(child => shapeXml(child, groupContext.nextId(), th, groupContext.mediaRids.get(child.id), groupContext)).join("") + `</p:grpSp>`;
  }

  if (el.type === "text") {
    const fill = el.fill ? `<a:solidFill><a:srgbClr val="${hx(el.fill)}"/></a:solidFill>` : `<a:noFill/>`;
    const stroke = el.stroke ? `<a:ln w="12700"><a:solidFill><a:srgbClr val="${hx(el.stroke)}"/></a:solidFill></a:ln>` : "";
    return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Texto ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
      `<p:spPr>${xfrm}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${fill}${stroke}</p:spPr>${txBody(el, th)}</p:sp>`;
  }
  if (el.type === "shape") {
    const prst = PRST[el.shape] || "rect";
    const geometry = el.shape === "poly" && Array.isArray(el.points) && el.points.length > 2
      ? `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="${w}" h="${h}"><a:moveTo><a:pt x="${emu(el.points[0][0])}" y="${emu(el.points[0][1])}"/></a:moveTo>${el.points.slice(1).map(q => `<a:lnTo><a:pt x="${emu(q[0])}" y="${emu(q[1])}"/></a:lnTo>`).join("")}<a:close/></a:path></a:pathLst></a:custGeom>`
      : `<a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom>`;
    const fill = el.shape === "line" || (el.visual && !el.fill)
      ? "<a:noFill/>" : `<a:solidFill><a:srgbClr val="${hx(el.fill || th.accent)}"/></a:solidFill>`;
    const dash = el.lineStyle === "dotted" ? "sysDot" : el.dash ? "dash" : "";
    const arrow = el.shape === "line" && el.arrow ? '<a:tailEnd type="triangle"/>' : '';
    const line = el.stroke ? `<a:ln w="12700"><a:solidFill><a:srgbClr val="${hx(el.stroke)}"/></a:solidFill>${dash ? `<a:prstDash val="${dash}"/>` : ''}${arrow}</a:ln>`
                           : (el.shape === "line" ? `<a:ln w="19050"><a:solidFill><a:srgbClr val="${hx(el.visual ? el.fill || th.accent : th.accent)}"/></a:solidFill>${dash ? `<a:prstDash val="${dash}"/>` : ''}${arrow}</a:ln>` : el.visual ? "<a:ln><a:noFill/></a:ln>" : "");
    return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Forma ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>` +
      `<p:spPr>${xfrm}${geometry}${fill}${line}</p:spPr>` +
      `<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="pt-BR"/></a:p></p:txBody></p:sp>`;
  }
  if (el.type === "status") {
    if (el.visual && groupContext) {
      // The shared scene preview uses a centred label above three 10-unit lights.
      // Keep the old pill geometry/palette below for every legacy export.
      const scale = el.lightScale ?? 1;
      const top = el.y + (el.h - 21 * scale) / 2;
      const label = { ...el, type:"text", x:el.x, y:top, w:el.w, h:8 * scale, text:el.label || "RISK",
        size:8 * scale, bold:true, align:"ctr", fill:undefined, stroke:undefined };
      const colors = ["#00B050", "#FFFF00", "#FF0000"];
      return shapeXml(label, groupContext.nextId(), th, undefined, groupContext) + colors.map((color, i) =>
        shapeXml({ type:"shape", visual:true, shape:"ellipse", x:el.x + (el.w - 38 * scale) / 2 + i * 14 * scale,
          y:top + 11 * scale, w:10 * scale, h:10 * scale, fill:el.level === i ? color : "#FFFFFF", stroke:"#D5DDEC" }, groupContext.nextId(), th, undefined, groupContext)).join("");
    }
    /* Um elemento do palco vira várias formas no .pptx. Os ids saem de uma
       faixa alta para não colidir com os `i + 2` dos demais elementos. */
    const g = statusGeom(el), st = g.st;
    let k = 0;
    const sid = () => groupContext && id >= 1000000 ? groupContext.nextId() : 2000 + id * 10 + (k++);
    const box = (bx, by, bw, bh, prst, fill) =>
      `<p:sp><p:nvSpPr><p:cNvPr id="${sid()}" name="Status ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>` +
      `<p:spPr><a:xfrm><a:off x="${emu(el.x + bx)}" y="${emu(el.y + by)}"/>` +
      `<a:ext cx="${emu(bw)}" cy="${emu(bh)}"/></a:xfrm>` +
      `<a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom>` +
      `<a:solidFill><a:srgbClr val="${hx(fill)}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr>` +
      `<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="pt-BR"/></a:p></p:txBody></p:sp>`;

    let out = box(0, 0, el.w, el.h, "roundRect", el.fill || STATUS_PILL);
    if (st.label) {
      const lbl = { type:"text", x:el.x + g.pad, y:el.y, w:g.labelW, h:el.h,
        text:st.label, size:g.fs * 0.75, bold:true, align:"l", color:el.color || STATUS_LABEL };
      out += `<p:sp><p:nvSpPr><p:cNvPr id="${sid()}" name="Status ${id} rótulo"/>` +
        `<p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>` +
        `<a:xfrm><a:off x="${emu(lbl.x)}" y="${emu(lbl.y)}"/><a:ext cx="${emu(lbl.w)}" cy="${emu(lbl.h)}"/></a:xfrm>` +
        `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>${txBody(lbl, th)}</p:sp>`;
    }
    out += box(g.boxX, g.boxY, g.boxW, g.boxH, "roundRect", STATUS_BOX);
    for (let i = 0; i < st.slots; i++) {
      out += box(g.boxX + g.pad + i * (g.dia + g.gap), g.boxY + g.pad, g.dia, g.dia, "ellipse",
        i === st.level ? (STATUS_COLORS[i] || STATUS_COLORS[STATUS_COLORS.length - 1]) : STATUS_OFF);
    }
    return out;
  }
  if (el.type === "image" || el.type === "chart") {
    if (!mediaRid) return "";                 // imagem sem mídia: não vira shape vazio
    return `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Imagem ${id}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>` +
      `<p:blipFill><a:blip r:embed="rId${mediaRid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
      `<p:spPr>${xfrm}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
  }
  if (el.type === "table") {
    const rows = (el.rows || []).filter(r => Array.isArray(r));
    if (!rows.length) return "";
    const cols = Math.max(...rows.map(r => r.length));
    if (!cols) return "";
    const cw = Math.floor(emu(el.w) / cols);
    const rh = Math.floor(emu(el.h) / rows.length);
    const cell = (v, head) => {
      const c = head ? "FFFFFF" : hx(el.visual ? el.color || th.fg : th.fg);
      const text = el.visual ? txBody({ ...el, text:String(v == null ? "" : v), size:el.size || 10,
        color:`#${c}`, bold:head || el.bold }, th).replace("<p:txBody>", "<a:txBody>").replace("</p:txBody>", "</a:txBody>")
        : `<a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r>` +
          `<a:rPr lang="pt-BR" sz="1000"${head ? ' b="1"' : ""}><a:solidFill><a:srgbClr val="${c}"/></a:solidFill>` +
          `<a:latin typeface="${XE(th.font)}"/></a:rPr><a:t>${XE(v == null ? "" : v)}</a:t></a:r></a:p></a:txBody>`;
      return `<a:tc>${text}` +
        `<a:tcPr marL="45720" marR="45720" marT="27432" marB="27432">` +
        `<a:solidFill><a:srgbClr val="${head ? hx(el.visual ? el.fill || th.accent : th.accent) : "FFFFFF"}"/></a:solidFill></a:tcPr></a:tc>`;
    };
    const trs = rows.map((r, i) => `<a:tr h="${rh}">` +
      Array.from({ length:cols }, (_, j) => cell(r[j], el.header && i === 0)).join("") + "</a:tr>").join("");
    return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Tabela ${id}"/>` +
      `<p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>` +
      `<p:xfrm${rotationAttr(el)}><a:off x="${emu(el.x)}" y="${emu(el.y)}"/><a:ext cx="${emu(el.w)}" cy="${emu(el.h)}"/></p:xfrm>` +
      `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl>` +
      `<a:tblPr firstRow="${el.header ? 1 : 0}" bandRow="1"/><a:tblGrid>` +
      Array.from({ length:cols }, () => `<a:gridCol w="${cw}"/>`).join("") +
      `</a:tblGrid>${trs}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
  }
  return "";
}

function slideXml(slide, th, media) {
  const bg = isHex(slide.bg) ? slide.bg : th.bg;
  const els = [...(slide.elements || [])].sort((a, b) => (a.z || 0) - (b.z || 0));
  let rid = 1; const mediaRids = new Map();
  pictureElements(els).forEach(e => {
    if ((e.type === "image" || e.type === "chart") && media.has(e.id)) mediaRids.set(e.id, ++rid);
  });
  let nestedId = 1000000;
  const groupContext = { nextId: () => nestedId++, mediaRids };
  const shapes = els.map((e, i) => shapeXml(e, i + 2, th, mediaRids.get(e.id), groupContext)).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
<p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="${hx(bg)}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
${shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
}

const THEME_XML = th => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="TimelineStudio">
<a:themeElements><a:clrScheme name="TS"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1>
<a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1B2A63"/></a:dk2>
<a:lt2><a:srgbClr val="EEF2F8"/></a:lt2><a:accent1><a:srgbClr val="${hx(th.accent)}"/></a:accent1>
<a:accent2><a:srgbClr val="B4C7E7"/></a:accent2><a:accent3><a:srgbClr val="C00000"/></a:accent3>
<a:accent4><a:srgbClr val="BF8F00"/></a:accent4><a:accent5><a:srgbClr val="632423"/></a:accent5>
<a:accent6><a:srgbClr val="1B7A4B"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink>
<a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme>
<a:fontScheme name="TS"><a:majorFont><a:latin typeface="${XE(th.font)}"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>
<a:minorFont><a:latin typeface="${XE(th.font)}"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>
<a:fmtScheme name="TS"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
<a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>
<a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>
<a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>
<a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>
<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle>
<a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>
<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
<a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>
</a:fmtScheme></a:themeElements></a:theme>`;

const EMPTY_TREE = `<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree>`;

const MASTER_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
<p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>${EMPTY_TREE}</p:cSld>
<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`;

const LAYOUT_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">
<p:cSld name="Em branco">${EMPTY_TREE}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;

function imageExtension(bytes) {
  if (!bytes || bytes.length < 3) return null;
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47) return "png";
  if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) return "jpeg";
  return null;
}

/* ---- montagem do pacote --------------------------------------------------- */
function buildPPTX(p, images) {
  const th = deckTheme(p);
  const deck = p.project.deck || {};
  let slides = (deck.slides || []).filter(s => s && Array.isArray(s.elements));
  if (!slides.length) slides = [{ id:"s0", layout:"blank", elements:[
    { id:"e0", type:"text", x:80, y:230, w:800, h:80, text:p.project.name || "Sem título",
      size:36, bold:true, align:"ctr", color:th.accent } ] }];

  const media = images || new Map();          // id do elemento -> Uint8Array PNG/JPEG
  const files = [];
  const mediaFiles = [];                       // {slideIdx, elId, name, data}

  const slideXmls = slides.map((sl, i) => {
    const local = new Map();
    pictureElements(sl.elements, false).forEach(e => {
      const data = media.get(e.id), extension = imageExtension(data);
      if ((e.type === "image" || e.type === "chart") && extension) {
        const name = `image${mediaFiles.length + 1}.${extension}`;
        mediaFiles.push({ slide:i, id:e.id, name, data });
        local.set(e.id, name);
      }
    });
    return { xml:slideXml(sl, th, local), local };
  });

  const ctOverrides = slides.map((_, i) =>
    `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join("\n");

  files.push({ name:"[Content_Types].xml", data:enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Default Extension="png" ContentType="image/png"/>
<Default Extension="jpeg" ContentType="image/jpeg"/>
<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
${ctOverrides}
</Types>`) });

  files.push({ name:"_rels/.rels", data:enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`) });

  const sldIds = slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join("");
  files.push({ name:"ppt/presentation.xml", data:enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" saveSubsetFonts="1">
<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
<p:sldIdLst>${sldIds}</p:sldIdLst>
<p:sldSz cx="${STAGE_W * EMU_PX}" cy="${STAGE_H * EMU_PX}"/><p:notesSz cx="${STAGE_H * EMU_PX}" cy="${STAGE_W * EMU_PX}"/>
</p:presentation>`) });

  const presRels = [`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>`]
    .concat(slides.map((_, i) => `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`))
    .concat([`<Relationship Id="rId${slides.length + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>`]);
  files.push({ name:"ppt/_rels/presentation.xml.rels", data:enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${presRels.join("")}</Relationships>`) });

  files.push({ name:"ppt/theme/theme1.xml", data:enc(THEME_XML(th)) });
  files.push({ name:"ppt/slideMasters/slideMaster1.xml", data:enc(MASTER_XML) });
  files.push({ name:"ppt/slideMasters/_rels/slideMaster1.xml.rels", data:enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`) });
  files.push({ name:"ppt/slideLayouts/slideLayout1.xml", data:enc(LAYOUT_XML) });
  files.push({ name:"ppt/slideLayouts/_rels/slideLayout1.xml.rels", data:enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`) });

  slideXmls.forEach((sx, i) => {
    files.push({ name:`ppt/slides/slide${i + 1}.xml`, data:enc(sx.xml) });
    const rels = [`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>`];
    let rid = 1;
    const ordered = pictureElements(slides[i].elements);
    ordered.forEach(e => {
      if (sx.local.has(e.id)) rels.push(
        `<Relationship Id="rId${++rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${sx.local.get(e.id)}"/>`);
    });
    files.push({ name:`ppt/slides/_rels/slide${i + 1}.xml.rels`, data:enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>`) });
  });

  mediaFiles.forEach(m => files.push({ name:`ppt/media/${m.name}`, data:m.data }));
  return zipStore(files);
}


export { monthList, isoWeekInfo, weekList, durLabel, historySnapshot, historyValue, flattenHistory, diffProjectVersions, validate, computeLayout, resolveStatuses, resolveTokens, computeKPIs, markerState, auditProgram, computeOverview, buildDisplayList, buildCompactDisplayList, toSVG, toLegacyTimeline, toLegacyMilestones, toTSV, normDate, parseBlock, crc32, zipStore, cell, sheetXml, buildXlsx, pdfTextW, b64Bytes, logoForPdf, buildPDF, deckTheme, runsOf, runParas, statusOf, statusGeom, txBody, shapeXml, slideXml, imageExtension, buildPPTX };
export { LOGO_URI };
