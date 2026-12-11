import type JSZip from 'jszip';
import type { Activity, Anchor, ImportItem, PlanDocument, TimelineEvent } from '../shared/types.js';
import { blankDocument, resolveAnchor, uid, validDate } from './domain.js';

export interface ParsedShape {
  text: string;
  paragraphs: string[];
  x?: number;
  y?: number;
  cx?: number;
  cy?: number;
  fontSize?: number;
}

export interface ParsedSlideOrPage {
  index: number;
  tables: string[][][];
  shapes: ParsedShape[];
  lines: string[];
}

export interface ParsedScheduleResult {
  document: PlanDocument;
  sopDate: string;
  suggestedName?: string;
  items: ImportItem[];
  warnings: string[];
  extractedText: string;
  requiresModel: boolean;
}

const MONTH_MAP: Record<string, number> = {
  jan: 1, january: 1, janeiro: 1, gennaio: 1, gen: 1,
  feb: 2, february: 2, fev: 2, fevereiro: 2, febbraio: 2,
  mar: 3, march: 3, marco: 3, marzo: 3,
  apr: 4, april: 4, abr: 4, abril: 4, aprile: 4,
  may: 5, mai: 5, maio: 5, mag: 5, maggio: 5,
  jun: 6, june: 6, junho: 6, giu: 6, giugno: 6,
  jul: 7, july: 7, julho: 7, lug: 7, luglio: 7,
  aug: 8, august: 8, ago: 8, agosto: 8,
  sep: 9, sept: 9, september: 9, set: 9, setembro: 9, settembre: 9,
  oct: 10, october: 10, out: 10, outubro: 10, ott: 10, ottobre: 10,
  nov: 11, november: 11, novembro: 11, novembre: 11,
  dec: 12, december: 12, dez: 12, dezembro: 12, dic: 12, dicembre: 12,
};

const pad2 = (value: number) => String(value).padStart(2, '0');
const expandYear = (value: number): number => (value >= 100 ? value : value <= 69 ? 2000 + value : 1900 + value);

function isoFromParts(year: number, month: number, day: number): string {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return '';
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return '';
  const iso = `${year}-${pad2(month)}-${pad2(day)}`;
  return validDate(iso) ? iso : '';
}

function isoWeekMonday(year: number, week: number): string {
  if (week < 1 || week > 53 || year < 1900 || year > 2100) return '';
  const jan4 = new Date(Date.UTC(year, 0, 4, 12));
  const monday = new Date(jan4.getTime() - ((jan4.getUTCDay() + 6) % 7) * 86400000 + (week - 1) * 7 * 86400000);
  const iso = monday.toISOString().slice(0, 10);
  return validDate(iso) ? iso : '';
}

export function normalizeKey(input: unknown): string {
  return String(input ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[\s_-]/g, '');
}

export function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function cleanDateToken(raw: string): string {
  return raw
    .trim()
    .replace(/[✓✔☑*]+/g, '')
    .replace(/\((?:est|prev|tbd|target)\)/gi, '')
    .replace(/(\d)\s*(?:st|nd|rd|th)\b/gi, '$1')
    .replace(/\s+,/g, ',')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseFlexibleDate(input: unknown, contextYear?: number): string {
  if (input instanceof Date && !Number.isNaN(+input)) return input.toISOString().slice(0, 10);
  if (typeof input === 'number' && Number.isFinite(input) && input >= 25569 && input <= 73050) {
    const ms = Date.UTC(1899, 11, 30, 12) + Math.round(input) * 86400000;
    const iso = new Date(ms).toISOString().slice(0, 10);
    return validDate(iso) ? iso : '';
  }
  const raw = cleanDateToken(String(input ?? ''));
  if (!raw || /^(?:tbc|tbd|na|n\/a|none|-+|—+|\.+)$/i.test(raw)) return '';
  if (validDate(raw)) return raw;

  const isoSlash = raw.match(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/);
  if (isoSlash) return isoFromParts(Number(isoSlash[1]), Number(isoSlash[2]), Number(isoSlash[3]));

  const numeric = raw.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})$/);
  if (numeric) {
    const first = Number(numeric[1]);
    const second = Number(numeric[2]);
    const year = expandYear(Number(numeric[3]));
    if (first <= 12 && second > 12) return isoFromParts(year, first, second);
    return isoFromParts(year, second, first);
  }

  const isoWeekMatch = raw.match(/^(?:(?:CW|W|S)\s*(\d{1,2})[\s/-]*(\d{2,4})|(\d{4})-?W(\d{1,2}))$/i);
  if (isoWeekMatch) {
    const week = Number(isoWeekMatch[1] ?? isoWeekMatch[4]);
    const year = expandYear(Number(isoWeekMatch[2] ?? isoWeekMatch[3]));
    return isoWeekMonday(year, week);
  }

  const quarterMatch = raw.match(/^Q([1-4])[\s/-]*(\d{2,4})$/i);
  if (quarterMatch) {
    const month = (Number(quarterMatch[1]) - 1) * 3 + 1;
    const year = expandYear(Number(quarterMatch[2]));
    return isoFromParts(year, month, 1);
  }

  // "Aug 03, 26", "Jan 25, 2027", "Sep 1, 26"
  const monthFirst = raw.match(/^([A-Za-zÀ-ÿ]+)[.,\s-]+(\d{1,2})(?:[.,\s-]+(?:de\s+)?)(\d{2}|\d{4})$/i);
  if (monthFirst) {
    const month = MONTH_MAP[normalizeKey(monthFirst[1])];
    if (month) return isoFromParts(expandYear(Number(monthFirst[3])), month, Number(monthFirst[2]));
  }

  // "03 Aug 2026", "15-Sep-26", "28 de junho de 2027", "31, Aug, 26"
  const dayFirst = raw.match(/^(\d{1,2})(?:[\s./-]+(?:de\s+)?|,\s*)([A-Za-zÀ-ÿ]+)(?:[\s./,-]+(?:de\s+)?)(\d{2}|\d{4})$/i);
  if (dayFirst) {
    const month = MONTH_MAP[normalizeKey(dayFirst[2])];
    if (month) return isoFromParts(expandYear(Number(dayFirst[3])), month, Number(dayFirst[1]));
  }

  // "Jan/2027", "Fev/26", "Jan 2027" (only treat 2-digit trailing number as year if separated by "/" or >= 20 and not preceded by "-")
  const monthYear = raw.match(/^([A-Za-zÀ-ÿ]+)([\s./-]+)(\d{2}|\d{4})$/i);
  if (monthYear) {
    const month = MONTH_MAP[normalizeKey(monthYear[1])];
    const sep = monthYear[2].trim();
    const numStr = monthYear[3];
    const num = Number(numStr);
    const isExplicitYear = numStr.length === 4 || sep === '/' || (sep !== '-' && num >= 20);
    if (month && isExplicitYear) return isoFromParts(expandYear(num), month, 1);
  }

  // Context-year forms: "Dez-10", "Apr-10", "May 17", "Jun-7", "31, Aug"
  if (contextYear && contextYear >= 1900 && contextYear <= 2100) {
    const mDay = raw.match(/^([A-Za-zÀ-ÿ]+)[\s./-]+(\d{1,2})$/i);
    if (mDay) {
      const month = MONTH_MAP[normalizeKey(mDay[1])];
      if (month) return isoFromParts(contextYear, month, Number(mDay[2]));
    }
    const dMonth = raw.match(/^(\d{1,2})(?:[\s./-]+|,\s*)([A-Za-zÀ-ÿ]+)$/i);
    if (dMonth) {
      const month = MONTH_MAP[normalizeKey(dMonth[2])];
      if (month) return isoFromParts(contextYear, month, Number(dMonth[1]));
    }
  }

  return '';
}

export function parseFlexibleAnchor(input: unknown, contextYear?: number): Anchor {
  const value = String(input ?? '').trim();
  const match = value.match(/^SOPM?\s*([+-])?\s*(\d+(?:\.\d+)?)?(?:\s*(?:W|weeks|semanas))?$/i);
  if (match) return { kind: 'sop', weeks: match[1] === '-' ? -Number(match[2] ?? 0) : Number(match[2] ?? 0) };
  return { kind: 'absolute', date: parseFlexibleDate(input, contextYear) };
}

function extractParagraphs(xml: string): string[] {
  const withBreaks = xml.replace(/<a:br\b[^>]*\/>/g, '<a:t> </a:t>');
  const paragraphs = [...withBreaks.matchAll(/<a:p\b[\s\S]*?<\/a:p>/g)];
  if (!paragraphs.length) {
    const text = [...withBreaks.matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g)]
      .map(m => decodeXmlEntities(m[1]))
      .join('')
      .trim();
    return text ? [text] : [];
  }
  return paragraphs
    .map(p =>
      [...p[0].matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g)]
        .map(m => decodeXmlEntities(m[1]))
        .join('')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean);
}

export async function extractPptxStructure(zip: JSZip): Promise<{ slides: ParsedSlideOrPage[]; extractedText: string }> {
  const slidePaths = Object.keys(zip.files)
    .filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => Number(a.match(/slide(\d+)/)?.[1] ?? 0) - Number(b.match(/slide(\d+)/)?.[1] ?? 0));

  const slides: ParsedSlideOrPage[] = [];
  const textParts: string[] = [];

  for (const [idx, path] of slidePaths.entries()) {
    const xml = await zip.file(path)!.async('string');
    const tables: string[][][] = [];
    for (const tableMatch of xml.matchAll(/<a:tbl\b[\s\S]*?<\/a:tbl>/g)) {
      const rows: string[][] = [];
      for (const rowMatch of tableMatch[0].matchAll(/<a:tr\b[\s\S]*?<\/a:tr>/g)) {
        const cells = [...rowMatch[0].matchAll(/<a:tc\b[\s\S]*?<\/a:tc>/g)].map(cell =>
          extractParagraphs(cell[0]).join('\n').trim(),
        );
        if (cells.some(Boolean)) rows.push(cells);
      }
      if (rows.length) tables.push(rows);
    }

    const shapes: ParsedShape[] = [];
    for (const shapeMatch of xml.matchAll(/<p:sp\b[\s\S]*?<\/p:sp>/g)) {
      const paragraphs = extractParagraphs(shapeMatch[0]);
      const text = paragraphs.join(' ').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      const off = shapeMatch[0].match(/<a:off x="(-?\d+)" y="(-?\d+)"\/>/);
      const ext = shapeMatch[0].match(/<a:ext cx="(\d+)" cy="(\d+)"\/>/);
      const sizes = [...shapeMatch[0].matchAll(/\bsz="(\d+)"/g)].map(m => Number(m[1]) / 100);
      shapes.push({
        text,
        paragraphs,
        x: off ? Number(off[1]) : undefined,
        y: off ? Number(off[2]) : undefined,
        cx: ext ? Number(ext[1]) : undefined,
        cy: ext ? Number(ext[2]) : undefined,
        fontSize: sizes.length ? Math.max(...sizes) : undefined,
      });
    }

    const lines = [
      ...tables.flatMap(t => t.map(row => row.filter(Boolean).join(' | '))),
      ...shapes.flatMap(s => s.paragraphs),
    ].filter(Boolean);

    slides.push({ index: idx + 1, tables, shapes, lines });

    const slideLines: string[] = [`[Slide ${idx + 1}]`];
    for (const shape of shapes) {
      if (shape.text) slideLines.push(shape.text);
    }
    for (const table of tables) {
      slideLines.push('---');
      for (const row of table) slideLines.push(row.map(c => c.replace(/\n+/g, ' ')).join('\t'));
    }
    textParts.push(slideLines.join('\n'));
  }

  return { slides, extractedText: textParts.join('\n\n').slice(0, 60000) };
}

interface PdfTextAtom {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export function buildPdfPageStructure(index: number, atoms: PdfTextAtom[]): ParsedSlideOrPage {
  const clean = atoms
    .map(a => ({ ...a, str: a.str.replace(/\s+/g, ' ').trim() }))
    .filter(a => a.str.length > 0);
  clean.sort((a, b) => b.y - a.y || a.x - b.x);

  const rowGroups: PdfTextAtom[][] = [];
  for (const atom of clean) {
    const last = rowGroups[rowGroups.length - 1];
    if (last && Math.abs(last[0].y - atom.y) <= Math.max(4, (last[0].h || 10) * 0.45)) {
      last.push(atom);
    } else {
      rowGroups.push([atom]);
    }
  }

  const lines: string[] = [];
  const shapes: ParsedShape[] = [];
  const multiColRows: { cells: string[]; rowIdx: number }[] = [];

  for (const [rowIdx, group] of rowGroups.entries()) {
    group.sort((a, b) => a.x - b.x);
    const cells: string[] = [];
    let current = group[0].str;
    let prevRight = group[0].x + Math.max(group[0].w, group[0].str.length * 4);
    const maxFont = Math.max(...group.map(g => g.h || 10));

    for (let i = 1; i < group.length; i++) {
      const atom = group[i];
      const gap = atom.x - prevRight;
      if (gap > Math.max(18, maxFont * 1.6)) {
        cells.push(current.trim());
        current = atom.str;
      } else {
        current += (gap > 1.5 ? ' ' : '') + atom.str;
      }
      prevRight = Math.max(prevRight, atom.x + Math.max(atom.w, atom.str.length * 4));
    }
    if (current.trim()) cells.push(current.trim());

    const lineText = cells.join(' ').trim();
    if (lineText) {
      lines.push(lineText);
      shapes.push({
        text: lineText,
        paragraphs: [lineText],
        x: group[0].x,
        y: group[0].y,
        fontSize: maxFont,
      });
    }
    if (cells.length >= 2) {
      multiColRows.push({ cells, rowIdx });
    }
  }

  const tables: string[][][] = [];
  if (multiColRows.length >= 2) {
    let block: string[][] = [multiColRows[0].cells];
    for (let i = 1; i < multiColRows.length; i++) {
      if (multiColRows[i].rowIdx - multiColRows[i - 1].rowIdx <= 2) {
        block.push(multiColRows[i].cells);
      } else {
        if (block.length >= 2) tables.push(block);
        block = [multiColRows[i].cells];
      }
    }
    if (block.length >= 2) tables.push(block);
  }

  return { index, tables, shapes, lines };
}

const NAME_HEADERS = [
  'nome', 'name', 'atividade', 'activity', 'task', 'tarefa', 'description', 'descricao',
  'nextsteps', 'nextstep', 'step', 'etapa', 'action', 'acao', 'deliverable', 'entregavel',
  'item', 'workpackage', 'subject', 'assunto', 'title', 'titulo', 'topic', 'topico',
];
const MILESTONE_COL_HEADERS = ['marco', 'milestone', 'evento', 'event', 'gate'];
const START_HEADERS = [
  'inicio', 'start', 'startdate', 'datainicio', 'initialdate', 'from', 'begin', 'begindate',
  'plannedstart', 'inicioprevisto', 'startwk',
];
const END_HEADERS = [
  'fim', 'end', 'finish', 'enddate', 'datafim', 'finaldate', 'close', 'closedate',
  'due', 'duedate', 'target', 'targetdate', 'prazo', 'termino', 'conclusao',
  'plannedend', 'fimprevisto', 'completion', 'completiondate', 'delivery', 'deliverydate', 'endwk',
];
const DATE_HEADERS = ['data', 'date', 'when', 'quando', 'timing'];
const COMPONENT_HEADERS = [
  'componente', 'component', 'raia', 'lane', 'workstream', 'area', 'frente',
  'grupo', 'group', 'category', 'categoria', 'phase', 'fase', 'subsystem', 'subsistema',
  'module', 'modulo', 'stream', 'discipline', 'disciplina', 'department', 'departamento',
];
const OWNER_HEADERS = [
  'responsavel', 'owner', 'lead', 'leadname', 'leader', 'lider', 'assignee',
  'supplier', 'fornecedor', 'team', 'equipe', 'pic', 'pilot', 'piloto',
];
const STATUS_HEADERS = ['status', 'estado', 'situacao', 'situation', 'progress', 'progresso', 'rag', 'health'];

function matchHeaderColumn(headers: string[], candidates: string[]): number {
  const norm = headers.map(normalizeKey);
  const exact = norm.findIndex(k => candidates.includes(k));
  if (exact >= 0) return exact;
  return norm.findIndex(k => k.length >= 3 && candidates.some(c => c.length >= 4 && k.includes(c)));
}

function inferStatusFromText(rawName: string, rawStatus?: string): { cleanName: string; status: Activity['status'] } {
  const key = normalizeKey(rawStatus);
  const map: Record<string, Activity['status']> = {
    planned: 'planned', planejado: 'planned', ontime: 'planned',
    ongoing: 'ongoing', emandamento: 'ongoing', inprogress: 'ongoing', active: 'ongoing',
    delayed: 'delayed', atrasado: 'delayed', late: 'delayed', overdue: 'delayed',
    concluded: 'concluded', concluido: 'concluded', done: 'concluded', completed: 'concluded', complete: 'concluded', ok: 'concluded', closed: 'concluded',
    concludeddelay: 'concluded_delay', concluidocomatraso: 'concluded_delay',
    attention: 'attention', atencao: 'attention', warning: 'attention', risk: 'attention',
  };
  let status: Activity['status'] = map[key] ?? 'planned';
  if (!rawStatus) {
    if (/[✓✔☑]|\[x\]|\(done\)|\(ok\)/i.test(rawName)) status = 'concluded';
    else if (/[✗❌]|\(delayed\)/i.test(rawName)) status = 'delayed';
    else if (/[⚠]/.test(rawName)) status = 'attention';
  }
  const cleanName = rawName
    .replace(/\s*[✓✔☑✗❌⚠]+\s*/g, ' ')
    .replace(/\s*\[[xX]\]\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return { cleanName: cleanName || rawName.trim(), status };
}

function inferComponentName(activityName: string, owner?: string): string {
  const n = activityName.toLowerCase();
  if (/\b(sw|software|bugfix|firmware|hmi|calibra|flash|code|autosar)\b/i.test(n)) return 'Software';
  if (/\b(hw|hardware|mechanical|serigraph|proto|ilumin|illumin|cad|tooling|pcb|housing|opt|lens)\b/i.test(n)) return 'Hardware / Mechanical';
  if (/\b(industrializ|ppap|plant|production|manufacturing|sop|assembly line|run@rate)\b/i.test(n)) return 'Industrialization';
  if (/\b(cr\s*\d|odm|bulletin|approval|release|validation|val\.|stla|homolog|req)\b/i.test(n)) return 'Engineering & Validation';
  if (owner && owner.trim()) return owner.trim().slice(0, 80);
  return 'Cronograma';
}

function looksLikeMilestoneName(name: string): boolean {
  return /\b(approval|aprovacao|gate|milestone|marco|sop|sopm|kickoff|kick-off|freeze|ppap|launch|homolog|release|review|x[0-4]|m[0-9]|g[0-9]|sfm|shrm|mprm|lrm|fdr|cdr|pdr|ta)\b/i.test(name);
}

const KNOWN_MILESTONE_TOKEN = /^(SOPM|SOP|X[0-4]|M[0-9]|G[0-9]|SFM|SHRM|MPRM|LRM|CM|PM|BM|TA|PPAP|KO|Kickoff|FDR|CDR|PDR|DV|PV|PR|SRR|PTO|VP|Freeze|Launch|Milestone|Marco|Gate)$/i;

function normalizeMilestoneCode(label: string): string {
  const clean = label.trim().replace(/\s+/g, ' ').toUpperCase();
  if (clean === 'SOP' || clean === 'SOPM') return 'SOPM';
  if (/^X[0-4]\b/.test(clean)) return clean.match(/^(X[0-4])/)![1];
  if (/^BM\b/.test(clean)) return 'BM';
  if (clean === 'TECHNICAL APPROVAL' || clean === 'TA') return 'TA';
  return clean;
}

function inferContextYears(pages: ParsedSlideOrPage[]): number[] {
  const counts = new Map<number, number>();
  for (const page of pages) {
    for (const line of page.lines) {
      for (const m of line.matchAll(/\b(202[0-9]|203[0-9])\b/g)) {
        const y = Number(m[1]);
        counts.set(y, (counts.get(y) ?? 0) + 1);
      }
    }
  }
  return [...counts.keys()].sort((a, b) => a - b);
}

function inferSuggestedTitle(pages: ParsedSlideOrPage[], ref: string): string | undefined {
  const ignore = /^(stellantis|status|scope|escopo|risk\/open points|risks|next steps|today|sop|supplier activities|stellantis activities)$/i;
  const candidates: { text: string; score: number }[] = [];

  for (const page of pages.slice(0, 3)) {
    for (const shape of page.shapes) {
      const txt = shape.paragraphs
        .filter(p => !ignore.test(p.trim()) && !/^PC\s+/i.test(p.trim()))
        .join(' — ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!txt || txt.length < 4 || txt.length > 160) continue;
      if (ignore.test(txt)) continue;
      if (/^(?:[A-Z]|\d{4}|W\d{2}|X[0-4]\b|BM\b|CR\s*\d|ODM\b|Bulletin\b|SW\s|HW\b|PPAP\b)/i.test(txt) && txt.length < 22) continue;
      if (parseFlexibleDate(txt)) continue;
      const isTopBanner = shape.y !== undefined && shape.y < 1400000;
      const score = (shape.fontSize ?? 12) + (page.index === 2 && isTopBanner ? 18 : page.index === 2 ? 4 : 2) + (/\d{3,4}/.test(txt) ? 5 : 0) - (shape.y && shape.y > 4500000 ? 10 : 0);
      candidates.push({ text: txt, score });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0]?.text;
  if (best) return best.slice(0, 200);
  const fallback = ref.replace(/\.[^.]+$/, '').trim();
  return fallback || undefined;
}

function inferResponsible(pages: ParsedSlideOrPage[]): string | undefined {
  for (const page of pages) {
    for (const line of page.lines) {
      const m = line.match(/(?:Project Chief(?:\s*\(PC\))?|Respons[aá]vel|Project Manager|Owner)\s*[:\-]\s*([^|\n]{2,100})/i);
      if (m) return m[1].trim();
      const pc = line.match(/^PC\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\s.-]{2,60})$/);
      if (pc) return pc[1].trim();
    }
  }
  return undefined;
}

function extractContextCards(pages: ParsedSlideOrPage[], doc: PlanDocument) {
  for (const page of pages) {
    for (const table of page.tables) {
      const flat = table.flat().map(s => s.trim()).filter(Boolean);
      if (!flat.length) continue;
      if (/^scope$/i.test(flat[0]) && flat.length >= 2) {
        const card = doc.oprCards.find(c => c.title === 'Functional requirements') ?? doc.oprCards[doc.oprCards.length - 1];
        if (card && !card.text) card.text = flat.slice(1).join('\n').slice(0, 15000);
      } else if (/risk|open points/i.test(flat[0]) && flat.length >= 2) {
        const card = doc.oprCards.find(c => c.title === 'Development Schedule') ?? doc.oprCards[0];
        if (card && !card.text) card.text = `Risks / Open Points:\n${flat.slice(1).join('\n')}`.slice(0, 15000);
      }
    }
  }
}

interface AxisSpan {
  xStart: number;
  xEnd: number;
  dateStartMs: number;
  dateEndMs: number;
}

function detectVisualTimelineAxis(shapes: ParsedShape[]): { axis?: AxisSpan; yearMarkers: { year: number; xStart: number; xEnd: number }[] } {
  const yearMarkers = shapes
    .filter(s => /^(202[0-9]|203[0-9])$/.test(s.text.trim()) && s.x !== undefined && s.cx !== undefined)
    .map(s => ({ year: Number(s.text.trim()), xStart: s.x!, xEnd: s.x! + s.cx! }))
    .sort((a, b) => a.xStart - b.xStart);

  if (!yearMarkers.length) return { yearMarkers };

  const minX = Math.min(...yearMarkers.map(y => y.xStart));
  const maxX = Math.max(...yearMarkers.map(y => y.xEnd));
  const minYear = yearMarkers[0].year;
  const maxYear = yearMarkers[yearMarkers.length - 1].year;

  // Approximate month grid inside the year boxes
  const dateStartMs = Date.UTC(minYear, 6, 1, 12); // conservative fallback if partial year
  // Refine start/end month if single-letter month headers sit under the year bar
  const monthCols = shapes
    .filter(s => s.x !== undefined && s.cx !== undefined && s.cx > 150000 && s.cx < 1200000 && /^[JFMASOND]$/.test(s.text.trim()))
    .sort((a, b) => a.x! - b.x!);

  if (monthCols.length >= 6 && yearMarkers.length >= 1) {
    const firstCol = monthCols[0];
    const lastCol = monthCols[monthCols.length - 1];
    // Count columns inside the first year span to estimate the starting month of the first year
    const firstYear = yearMarkers[0];
    const colsInFirstYear = monthCols.filter(c => c.x! >= firstYear.xStart - 100000 && c.x! < firstYear.xEnd - 50000).length;
    const startMonthZeroBased = Math.max(0, Math.min(11, 12 - colsInFirstYear));
    const startMs = Date.UTC(minYear, startMonthZeroBased, 1, 12);
    const endYear = maxYear;
    const lastYear = yearMarkers[yearMarkers.length - 1];
    const colsInLastYear = monthCols.filter(c => c.x! >= lastYear.xStart - 100000 && c.x! <= lastYear.xEnd + 50000).length;
    const endMonthOneBased = Math.max(1, Math.min(12, colsInLastYear));
    const endMs = Date.UTC(endYear, endMonthOneBased, 0, 12);
    return {
      yearMarkers,
      axis: {
        xStart: firstCol.x!,
        xEnd: lastCol.x! + lastCol.cx!,
        dateStartMs: startMs,
        dateEndMs: Math.max(startMs + 30 * 86400000, endMs),
      },
    };
  }

  return {
    yearMarkers,
    axis: {
      xStart: minX,
      xEnd: maxX,
      dateStartMs: Math.min(dateStartMs, Date.UTC(minYear, 0, 1, 12)),
      dateEndMs: Date.UTC(maxYear, 11, 31, 12),
    },
  };
}

function resolveYearForShortMilestone(
  shape: ParsedShape | undefined,
  yearMarkers: { year: number; xStart: number; xEnd: number }[],
  contextYears: number[],
  sopDate: string,
): number | undefined {
  if (shape?.x !== undefined && yearMarkers.length) {
    const cx = shape.x + (shape.cx ?? 0) / 2;
    const containing = yearMarkers.find(y => cx >= y.xStart && cx <= y.xEnd);
    if (containing) return containing.year;
    if (cx < yearMarkers[0].xStart) return yearMarkers[0].year;
    return yearMarkers[yearMarkers.length - 1].year;
  }
  if (sopDate && /^\d{4}/.test(sopDate)) {
    const sopYear = Number(sopDate.slice(0, 4));
    if (contextYears.includes(sopYear)) return sopYear;
  }
  return contextYears[contextYears.length - 1] ?? contextYears[0];
}

function assignNonOverlappingLane(activities: Activity[], componentId: string, startIso: string, endIso: string): number {
  const existing = activities.filter(a => a.componentId === componentId);
  if (!startIso || !endIso) return existing.length;
  for (let lane = 0; lane < 100; lane++) {
    const inLane = existing.filter(a => a.lane === lane);
    const conflict = inLane.some(a => {
      const as = a.start.kind === 'absolute' ? a.start.date : '';
      const ae = a.end.kind === 'absolute' ? a.end.date : '';
      if (!as || !ae) return true;
      return !(endIso < as || startIso > ae);
    });
    if (!conflict) return lane;
  }
  return Math.min(100, existing.length);
}

export function extractStructuredSchedule(pages: ParsedSlideOrPage[], ref: string, extractedText: string): ParsedScheduleResult {
  const doc = blankDocument();
  const warnings: string[] = [];
  const contextYears = inferContextYears(pages);
  const defaultYear = contextYears[0];
  let sopDate = '';

  const suggestedName = inferSuggestedTitle(pages, ref);
  const responsible = inferResponsible(pages);
  if (responsible) doc.meta.responsible = responsible;
  extractContextCards(pages, doc);

  const axisByPage = new Map<number, ReturnType<typeof detectVisualTimelineAxis>>();
  for (const page of pages) {
    axisByPage.set(page.index, detectVisualTimelineAxis(page.shapes));
  }

  interface CandidateMilestone {
    code: string;
    label: string;
    date: string;
    page: number;
    confidence: number;
    explicitYear: boolean;
  }
  const milestoneMap = new Map<string, CandidateMilestone>();

  const registerMilestone = (code: string, label: string, date: string, page: number, confidence: number, explicitYear: boolean) => {
    if (!date || !validDate(date)) return;
    const normCode = normalizeMilestoneCode(code || label);
    const prev = milestoneMap.get(normCode);
    if (!prev || (explicitYear && !prev.explicitYear) || confidence > prev.confidence) {
      milestoneMap.set(normCode, {
        code: normCode,
        label: label.trim().slice(0, 300),
        date,
        page,
        confidence,
        explicitYear,
      });
    }
    if (/^SOPM?$/i.test(normCode)) {
      if (sopDate && sopDate !== date) {
        warnings.push('Foram encontradas datas SOP divergentes no documento; a referência principal foi mantida.');
      } else {
        sopDate = date;
      }
    }
  };

  // Pass 1: Extract explicit header / key-value milestones from tables and shapes
  for (const page of pages) {
    const axisInfo = axisByPage.get(page.index);
    const yearMarkers = axisInfo?.yearMarkers ?? [];

    for (const table of page.tables) {
      for (const row of table) {
        for (const cell of row) {
          for (const segment of cell.split(/\n+/)) {
            const kv = segment.trim().match(/^([A-Za-z][A-Za-z0-9\s()/.-]{0,24}?)\s*[:\-–]\s*(.+)$/);
            if (!kv) continue;
            const label = kv[1].trim();
            const isGate = KNOWN_MILESTONE_TOKEN.test(label) || /^[A-Z][A-Z0-9]{0,5}$/.test(label);
            if (!isGate) continue;
            const fullDate = parseFlexibleDate(kv[2]);
            if (fullDate) {
              registerMilestone(label, label, fullDate, page.index, 0.95, true);
            } else {
              const ctxYear = resolveYearForShortMilestone(undefined, yearMarkers, contextYears, sopDate);
              const inferredDate = parseFlexibleDate(kv[2], ctxYear);
              if (inferredDate) registerMilestone(label, label, inferredDate, page.index, 0.8, false);
            }
          }
        }
      }
    }

    for (const shape of page.shapes) {
      for (const line of shape.paragraphs) {
        const trimmed = line.trim();
        const kv = trimmed.match(/^([A-Za-z][A-Za-z0-9]{0,6})\s*[:\-–]?\s+(.+)$/);
        if (kv) {
          const label = kv[1].trim();
          const isGate = KNOWN_MILESTONE_TOKEN.test(label) || /^[A-Z][0-9]$/.test(label) || /^(?:BM|TA|SOPM?)$/i.test(label);
          if (isGate) {
            const fullDate = parseFlexibleDate(kv[2]);
            if (fullDate) {
              registerMilestone(label, label, fullDate, page.index, 0.92, true);
              continue;
            }
            const ctxYear = resolveYearForShortMilestone(shape, yearMarkers, contextYears, sopDate);
            const inferred = parseFlexibleDate(kv[2], ctxYear);
            if (inferred) {
              registerMilestone(label, label, inferred, page.index, 0.82, false);
              continue;
            }
          }
        }
      }
      // Also handle multi-run shapes where label and date live on separate paragraphs (e.g. "BM\nJun-7")
      if (shape.paragraphs.length >= 2) {
        for (let i = 0; i < shape.paragraphs.length - 1; i++) {
          const label = shape.paragraphs[i].trim();
          const rest = shape.paragraphs[i + 1].trim();
          const isGate = KNOWN_MILESTONE_TOKEN.test(label) || /^[A-Z][0-9]$/.test(label) || /^(?:BM|TA|SOPM?)$/i.test(label);
          if (!isGate) continue;
          const fullDate = parseFlexibleDate(rest);
          if (fullDate) {
            registerMilestone(label, label, fullDate, page.index, 0.92, true);
          } else {
            const ctxYear = resolveYearForShortMilestone(shape, yearMarkers, contextYears, sopDate);
            const inferred = parseFlexibleDate(rest, ctxYear);
            if (inferred) registerMilestone(label, label, inferred, page.index, 0.82, false);
          }
        }
      }
    }
  }

  // Pass 2: Extract schedule & milestone tables
  const items: ImportItem[] = [];
  const itemMeta = new Map<string, { confidence: number; ambiguous?: boolean; issues: string[]; accepted: boolean; itemLabel: string; page: number }>();

  for (const page of pages) {
    for (const table of page.tables) {
      if (table.length < 2) continue;
      const headers = table[0].map(h => h.trim());
      const nameCol = matchHeaderColumn(headers, NAME_HEADERS);
      const milestoneCol = matchHeaderColumn(headers, MILESTONE_COL_HEADERS);
      const startCol = matchHeaderColumn(headers, START_HEADERS);
      const endCol = matchHeaderColumn(headers, END_HEADERS);
      const dateCol = matchHeaderColumn(headers, DATE_HEADERS);
      const compCol = matchHeaderColumn(headers, COMPONENT_HEADERS);
      const ownerCol = matchHeaderColumn(headers, OWNER_HEADERS);
      const statusCol = matchHeaderColumn(headers, STATUS_HEADERS);

      const labelCol = nameCol >= 0 ? nameCol : milestoneCol;
      if (labelCol < 0 || (startCol < 0 && endCol < 0 && dateCol < 0)) continue;

      for (let r = 1; r < table.length; r++) {
        const row = table[r];
        const rawLabel = (row[labelCol] ?? '').trim();
        if (!rawLabel) continue;

        const rawStart = startCol >= 0 ? row[startCol] : dateCol >= 0 ? row[dateCol] : '';
        const rawEnd = endCol >= 0 ? row[endCol] : dateCol >= 0 ? row[dateCol] : '';
        const rawOwner = ownerCol >= 0 ? (row[ownerCol] ?? '').trim() : '';
        const rawComp = compCol >= 0 ? (row[compCol] ?? '').trim() : '';
        const rawStatus = statusCol >= 0 ? (row[statusCol] ?? '').trim() : '';

        const { cleanName, status } = inferStatusFromText(rawLabel, rawStatus);
        const startAnchor = parseFlexibleAnchor(rawStart, defaultYear);
        const endAnchor = parseFlexibleAnchor(rawEnd, defaultYear);

        const startDate = startAnchor.kind === 'absolute' ? startAnchor.date : '';
        const endDate = endAnchor.kind === 'absolute' ? endAnchor.date : '';

        // Explicit milestone column or single-date milestone/gate row (e.g. "Technical Approval | | Jan 22th, 27 | STLA")
        const singleDate = (!startDate && endDate) ? endDate : (startDate && !endDate && dateCol >= 0) ? startDate : '';
        if (milestoneCol >= 0 && labelCol === milestoneCol && (singleDate || startDate)) {
          registerMilestone(cleanName, cleanName, singleDate || startDate, page.index, 0.92, true);
          continue;
        }
        if (!startDate && endDate && looksLikeMilestoneName(cleanName)) {
          registerMilestone(cleanName, cleanName, endDate, page.index, 0.9, true);
          continue;
        }

        const componentName = (rawComp || inferComponentName(cleanName, rawOwner)).slice(0, 300);
        let component = doc.components.find(c => c.name === componentName);
        if (!component) {
          component = { id: uid('component'), name: componentName, order: doc.components.length };
          doc.components.push(component);
        }

        const effectiveStart: Anchor =
          startAnchor.kind !== 'absolute'
            ? startAnchor
            : startDate
              ? { kind: 'absolute', date: startDate }
              : endDate
                ? { kind: 'absolute', date: endDate }
                : { kind: 'absolute', date: '' };
        const effectiveEnd: Anchor =
          endAnchor.kind !== 'absolute'
            ? endAnchor
            : endDate
              ? { kind: 'absolute', date: endDate }
              : startDate
                ? { kind: 'absolute', date: startDate }
                : { kind: 'absolute', date: '' };

        const issues: string[] = [];
        let accepted = true;
        let ambiguous = false;

        if ((effectiveStart.kind === 'absolute' && !effectiveStart.date) || (effectiveEnd.kind === 'absolute' && !effectiveEnd.date)) {
          issues.push('Data ausente ou TBC no documento original.');
          accepted = false;
        } else if (
          effectiveStart.kind === 'absolute' &&
          effectiveEnd.kind === 'absolute' &&
          effectiveStart.date > effectiveEnd.date
        ) {
          issues.push('Data de fim anterior ao início; revise as datas.');
          accepted = false;
          ambiguous = true;
        } else if (!startDate && endDate) {
          issues.push('Somente data final encontrada; início ajustado para a mesma data.');
        }

        const activityId = uid('activity');
        const lane = assignNonOverlappingLane(
          doc.activities,
          component.id,
          effectiveStart.kind === 'absolute' ? effectiveStart.date : '',
          effectiveEnd.kind === 'absolute' ? effectiveEnd.date : '',
        );

        doc.activities.push({
          id: activityId,
          componentId: component.id,
          name: cleanName.slice(0, 300),
          start: effectiveStart,
          end: effectiveEnd,
          status,
          lane,
          owner: rawOwner || undefined,
          markers: [],
          delays: [],
          source: { kind: 'import', ref, page: page.index, item: `Linha ${r + 1}`, confidence: accepted ? 0.92 : 0.6, ambiguous },
        });
        itemMeta.set(activityId, {
          confidence: accepted ? 0.92 : 0.6,
          ambiguous,
          issues,
          accepted,
          itemLabel: `Linha ${r + 1}`,
          page: page.index,
        });
      }
    }
  }

  // Pass 3: Spatial Gantt-bar fallback when no table activities were found
  if (!doc.activities.length) {
    for (const page of pages) {
      const axis = axisByPage.get(page.index)?.axis;
      if (!axis) continue;
      const span = axis.xEnd - axis.xStart;
      if (span <= 0) continue;

      const xToIso = (x: number): string => {
        const clamped = Math.max(0, Math.min(1, (x - axis.xStart) / span));
        const ms = axis.dateStartMs + clamped * (axis.dateEndMs - axis.dateStartMs);
        const iso = new Date(ms).toISOString().slice(0, 10);
        return validDate(iso) ? iso : '';
      };

      const swimlaneHeaders = page.shapes
        .filter(s => s.x !== undefined && s.y !== undefined && s.x < axis.xStart && /^(HW|SW|MECH|ELEC|SYSTEM|VALIDATION|QUALITY|PURCHASING)$/i.test(s.text.trim()))
        .map(s => ({ label: s.text.trim(), y: s.y! + (s.cy ?? 0) / 2 }))
        .sort((a, b) => a.y - b.y);

      const axisBottomY = Math.max(
        0,
        ...page.shapes
          .filter(s => s.y !== undefined && s.cy !== undefined && (/^(202\d|203\d)$/.test(s.text.trim()) || /^[JFMASOND]$/.test(s.text.trim())))
          .map(s => s.y! + s.cy!),
      );

      const candidateBars = page.shapes.filter(s => {
        if (s.x === undefined || s.y === undefined || s.cx === undefined || s.cy === undefined) return false;
        if (s.x + s.cx <= axis.xStart || s.x >= axis.xEnd) return false;
        if (s.y < axisBottomY || s.y > axisBottomY + 3200000) return false;
        if (s.cx < span * 0.035 || s.cx > span * 0.85) return false;
        if (/^(?:202\d|203\d|[JFMASOND]$|TODAY\b|SOPM?\b|X[0-4]\b|BM\b|Supplier\b|Stellantis\b)/i.test(s.text.trim())) return false;
        return s.text.trim().length >= 2;
      });

      if (candidateBars.length) {
        warnings.push('Atividades estimadas pela posição visual no slide; revise datas e raias antes de salvar.');
      }

      for (const bar of candidateBars) {
        const startIso = xToIso(bar.x!);
        const endIso = xToIso(bar.x! + bar.cx!);
        if (!startIso || !endIso || startIso > endIso) continue;

        let compName = inferComponentName(bar.text);
        if (swimlaneHeaders.length) {
          const barMidY = bar.y! + bar.cy! / 2;
          const nearest = swimlaneHeaders.reduce((best, cur) =>
            Math.abs(cur.y - barMidY) < Math.abs(best.y - barMidY) ? cur : best,
          );
          if (Math.abs(nearest.y - barMidY) < 450000) compName = nearest.label;
        }
        let component = doc.components.find(c => c.name === compName);
        if (!component) {
          component = { id: uid('component'), name: compName.slice(0, 300), order: doc.components.length };
          doc.components.push(component);
        }
        const activityId = uid('activity');
        const lane = assignNonOverlappingLane(doc.activities, component.id, startIso, endIso);
        doc.activities.push({
          id: activityId,
          componentId: component.id,
          name: bar.text.trim().slice(0, 300),
          start: { kind: 'absolute', date: startIso },
          end: { kind: 'absolute', date: endIso },
          status: 'planned',
          lane,
          markers: [],
          delays: [],
          source: { kind: 'import', ref, page: page.index, item: 'Barra visual', confidence: 0.65 },
        });
        itemMeta.set(activityId, {
          confidence: 0.65,
          issues: [],
          accepted: true,
          itemLabel: 'Barra visual',
          page: page.index,
        });
      }
    }
  }

  // Pass 4: Free-text schedule line fallback (useful for text PDFs without detected tables)
  if (!doc.activities.length && !milestoneMap.size) {
    for (const page of pages) {
      for (const line of page.lines) {
        const range = line.match(/^(.{3,90}?)\s+(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{2,4}|[A-Za-zÀ-ÿ]{3,9}\s+\d{1,2}(?:st|nd|rd|th)?,?\s*\d{2,4})\s*(?:-|–|to|até|a)\s*(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{2,4}|[A-Za-zÀ-ÿ]{3,9}\s+\d{1,2}(?:st|nd|rd|th)?,?\s*\d{2,4})/i);
        if (range) {
          const sDate = parseFlexibleDate(range[2], defaultYear);
          const eDate = parseFlexibleDate(range[3], defaultYear);
          if (sDate && eDate && sDate <= eDate) {
            const name = range[1].replace(/[:\-–|]+$/, '').trim();
            const compName = inferComponentName(name);
            let component = doc.components.find(c => c.name === compName);
            if (!component) {
              component = { id: uid('component'), name: compName, order: doc.components.length };
              doc.components.push(component);
            }
            const id = uid('activity');
            doc.activities.push({
              id,
              componentId: component.id,
              name: name.slice(0, 300),
              start: { kind: 'absolute', date: sDate },
              end: { kind: 'absolute', date: eDate },
              status: 'planned',
              lane: assignNonOverlappingLane(doc.activities, component.id, sDate, eDate),
              markers: [],
              delays: [],
              source: { kind: 'import', ref, page: page.index, item: 'Linha de texto', confidence: 0.78 },
            });
            itemMeta.set(id, { confidence: 0.78, issues: [], accepted: true, itemLabel: 'Linha de texto', page: page.index });
            continue;
          }
        }
        const single = line.match(/^(.{2,60}?)\s*[:\-–]\s*(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{2,4}|[A-Za-zÀ-ÿ]{3,9}\s+\d{1,2}(?:st|nd|rd|th)?,?\s*\d{2,4})$/i);
        if (single) {
          if (/^(atualizacao|ultimaatualizacao|lastupdate|lastupdated|lastupdateon|today|hoje|geradoem|generatedon)$/.test(normalizeKey(single[1]))) continue;
          const mDate = parseFlexibleDate(single[2], defaultYear);
          if (mDate) registerMilestone(single[1], single[1], mDate, page.index, 0.8, true);
        }
      }
    }
  }

  // Finalize milestones sorted chronologically
  const sortedMilestones = [...milestoneMap.values()].sort((a, b) => a.date.localeCompare(b.date));
  for (const ms of sortedMilestones) {
    const isSop = /^SOPM?$/i.test(ms.code);
    const eventId = uid('event');
    const event: TimelineEvent = {
      id: eventId,
      label: ms.label,
      code: ms.code,
      kind: 'milestone',
      when: { kind: 'absolute', date: ms.date },
      showLine: true,
      lineStyle: 'dashed',
      lineColor: isSop ? '#152D83' : ms.code === 'TA' ? '#0F766E' : '#2563EB',
      shape: isSop ? 'diamond' : 'circle',
      size: 16,
      source: { kind: 'import', ref, page: ms.page, item: `Marco ${ms.label}`, confidence: ms.confidence },
    };
    doc.events.push(event);
  }

  // Check chronological ordering of sequential gates (e.g. X1, X2, X3, SOPM)
  const xGates = ['X0', 'X1', 'X2', 'X3', 'SOPM']
    .map(code => doc.events.find(e => normalizeMilestoneCode(e.code || e.label) === code))
    .filter((e): e is TimelineEvent => !!e && e.when.kind === 'absolute');
  for (let i = 1; i < xGates.length; i++) {
    const prevDate = (xGates[i - 1].when as { kind: 'absolute'; date: string }).date;
    const curDate = (xGates[i].when as { kind: 'absolute'; date: string }).date;
    if (curDate < prevDate) {
      warnings.push(
        `A data de ${xGates[i].label} (${curDate}) está anterior a ${xGates[i - 1].label} (${prevDate}) no documento original; confira no editor visual.`,
      );
    }
  }

  // Compute chart window around all valid resolved dates
  const allDates: string[] = [];
  for (const event of doc.events) {
    try {
      const resolved = resolveAnchor(event.when, doc, sopDate);
      if (validDate(resolved)) allDates.push(resolved);
    } catch { /* ignore */ }
  }
  for (const activity of doc.activities) {
    for (const anchor of [activity.start, activity.end]) {
      try {
        const resolved = resolveAnchor(anchor, doc, sopDate);
        if (validDate(resolved)) allDates.push(resolved);
      } catch { /* ignore */ }
    }
  }
  allDates.sort();
  if (allDates.length) {
    const first = new Date(`${allDates[0]}T12:00:00Z`);
    first.setUTCDate(1);
    first.setUTCMonth(first.getUTCMonth() - 1);
    const last = new Date(`${allDates[allDates.length - 1]}T12:00:00Z`);
    last.setUTCDate(1);
    last.setUTCMonth(last.getUTCMonth() + 2);
    last.setUTCDate(0);
    doc.meta.chartStart = first.toISOString().slice(0, 10);
    doc.meta.chartEnd = last.toISOString().slice(0, 10);
  }

  // Build ImportItem list preserving detailed issues & acceptance
  for (const c of doc.components) {
    items.push({
      id: c.id,
      kind: 'component',
      label: c.name,
      source: { kind: 'import', ref, confidence: 0.9 },
      accepted: true,
      issues: [],
    });
  }
  for (const e of doc.events) {
    const invalid = e.when.kind === 'absolute' && !validDate(e.when.date);
    items.push({
      id: e.id,
      kind: 'event',
      label: e.label,
      source: e.source ?? { kind: 'import', ref, confidence: 0.9 },
      accepted: !invalid,
      issues: invalid ? ['Data do evento ausente ou inválida.'] : [],
    });
  }
  for (const a of doc.activities) {
    const meta = itemMeta.get(a.id);
    const missingDates = [a.start, a.end].some(p => p.kind === 'absolute' && !validDate(p.date));
    const issues = meta?.issues?.length
      ? meta.issues
      : missingDates
        ? ['Início ou fim ausente ou inválido.']
        : [];
    items.push({
      id: a.id,
      kind: 'activity',
      label: a.name,
      source: a.source ?? { kind: 'import', ref, confidence: meta?.confidence ?? 0.9 },
      accepted: meta ? meta.accepted : !missingDates,
      issues,
    });
  }

  const requiresModel = !doc.events.length && !doc.activities.length;
  return {
    document: doc,
    sopDate,
    suggestedName,
    items,
    warnings,
    extractedText,
    requiresModel,
  };
}
