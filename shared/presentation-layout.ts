import type { Plan } from './types.js';
import type { PlanPresentation } from './opr-types.js';
import { resolveAnchor } from './time.js';
import { formatReportDate } from './opr.js';
import type { Locale } from './locale.js';
import { presentationText as copy } from './presentation-language.js';

/** Reference geometry in 960 × 540 units, shared by live slides and OOXML. */
export const PRESENTATION_STYLE = {
  width: 960, height: 540, accent: '#243782', coverBackground: '#03428F',
  font: 'Segoe UI', border: '#D5DDEC',
  cover: {
    brand: { x: 337, y: 54, w: 286, h: 60 },
    title: { x: 62, y: 346, w: 850, h: 70 },
    subtitle: { x: 62, y: 414, w: 650, h: 32 },
    footer: { x: 62, y: 494, w: 660, h: 24 },
    signature: { x: 757, y: 477, w: 155, h: 33 },
  },
  report: {
    title: { x: 36, y: 10, w: 720, h: 28 },
    subtitle: { x: 36, y: 38, w: 720, h: 14 },
    brand: { x: 808, y: 17, w: 128, h: 26 },
    classification: { x: 716, y: 3, w: 220, h: 11 },
    timeline: { x: 36, y: 57, w: 900, h: 145 },
    cards: { x: 36, y: 214, w: 900, mainHeight: 108, bottom: 518, gap: 10 },
  },
  overview: {
    title: { x: 48, y: 24, w: 864, h: 44 },
    timeline: { x: 48, y: 82, w: 864, h: 255 },
    table: { x: 48, y: 365, w: 864, h: 138 },
  },
} as const;

export function fitPresentationGraphic(box: { x: number; y: number; w: number; h: number }, graphic: { width: number; height: number }) {
  const scale = Math.min(box.w / graphic.width, box.h / graphic.height);
  const w = graphic.width * scale, h = graphic.height * scale;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

/** A full-width lead panel and a grid sized to the number of other panels. */
export function reportPanelLayout(count: number, showTimeline: boolean) {
  const cards = PRESENTATION_STYLE.report.cards;
  const top = showTimeline ? cards.y : 62;
  const columns = Math.max(1, Math.min(count > 7 ? 4 : 3, count - 1));
  const rows = Math.max(1, Math.ceil((count - 1) / columns));
  const lowerY = top + cards.mainHeight + cards.gap;
  const height = (cards.bottom - lowerY - (rows - 1) * cards.gap) / rows;
  const width = (cards.w - (columns - 1) * cards.gap) / columns;
  return Array.from({ length: count }, (_, index) => index === 0
    ? { x: cards.x, y: top, w: cards.w, h: count === 1 ? cards.bottom - top : cards.mainHeight }
    : { x: cards.x + (index - 1) % columns * (width + cards.gap),
      y: lowerY + Math.floor((index - 1) / columns) * (height + cards.gap), w: width, h: height });
}

export function presentationSettings(plan: Plan, _locale?: Locale): Required<Omit<PlanPresentation, 'reports' | 'slideEdits'>> {
  const options = plan.document.presentation;
  return {
    title: options?.title?.trim() || plan.name,
    accentColor: /^#[0-9a-f]{6}$/i.test(options?.accentColor || '') ? options!.accentColor! : PRESENTATION_STYLE.accent,
    fontScale: Math.max(.8, Math.min(1.2, options?.fontScale || 1)),
    includeCover: options?.includeCover ?? true,
    includeOverview: options?.includeOverview ?? true,
  };
}

export function presentationResponsible(plan: Plan, locale?: Locale, responsibleName?: string) {
  return plan.document.meta.responsible?.trim() || responsibleName?.trim() || copy('unknown', locale);
}

/** Keep the reference title box while fitting longer real project names. */
export function coverTitleFontSize(plan: Plan, locale?: Locale): number {
  const settings = presentationSettings(plan, locale), words = settings.title.split(/\s+/);
  for (let size = Math.round(42 * settings.fontScale); size >= 14; size--) {
    const lineLimit = Math.max(1, Math.floor(64 / (size * 1.12)));
    let lines = 1, used = 0;
    for (const word of words) {
      const width = [...word].reduce((sum, char) => sum + (/[ilI.,:!'|]/.test(char) ? .27 : /[MWmw@]/.test(char) ? .85 : .55), 0) * size;
      if (used && used + size * .28 + width > 838) { lines++; used = width; }
      else used += (used ? size * .28 : 0) + width;
      if (width > 838) lines += Math.floor(width / 838);
    }
    if (lines <= lineLimit) return size;
  }
  return 14;
}

/** Dates and ownership come from the plan; no fabricated action or start date. */
export function presentationNextSteps(plan: Plan, locale?: Locale) {
  return plan.document.activities
    .filter(activity => !['concluded', 'concluded_delay'].includes(activity.status))
    .map(activity => ({ id: activity.id, name: activity.name,
      startDate: resolveAnchor(activity.start, plan.document, plan.sopDate),
      closeDate: resolveAnchor(activity.end, plan.document, plan.sopDate),
      lead: activity.owner || copy('unknown', locale) }))
    .sort((a, b) => a.closeDate.localeCompare(b.closeDate) || a.name.localeCompare(b.name));
}

export function presentationStepRows(plan: Plan, locale?: Locale): string[][] {
  const steps = presentationNextSteps(plan, locale);
  const rows = steps.slice(0, 4).map(step => [step.name, formatReportDate(step.startDate, locale), formatReportDate(step.closeDate, locale), step.lead]);
  while (rows.length < 4) rows.push(['', '', '', '']);
  return [[copy('nextSteps', locale), copy('startDate', locale), copy('closeDate', locale), copy('leadName', locale)], ...rows];
}
