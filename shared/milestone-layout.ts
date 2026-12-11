import type { TimelineEvent } from './types';

function estimateTextWidth(text: string, font: number): number {
  let units = 0;
  for (const ch of text) {
    if ("iIl1|!.,;:'()[] ".includes(ch)) units += 0.36;
    else if ('MW@#%&'.includes(ch)) units += 0.84;
    else if (ch >= 'A' && ch <= 'Z') units += 0.66;
    else units += 0.56;
  }
  return units * font * 1.04;
}

export function placeMilestones(
  entries: { event: TimelineEvent; date: string; x: number }[],
  left: number, right: number, top: number, preferredY: number,
  fontSize: (size: number) => number, compact = false,
) {
  const padding = compact ? 2 : 3;
  const rows: { end: number; above: number; below: number; y: number }[] = [];
  const items = entries.map(entry => {
    const { event, x } = entry;
    const size = compact ? Math.min(event.size || 16, 12) : event.size || 16;
    const font = fontSize(event.fontSize || 11);
    const room = Math.max(1, right - left - 12);
    const chars = Array.from(event.label);
    const avgGlyph = font * (compact ? 0.56 : 0.62);
    const limit = Math.max(1, Math.floor(room / avgGlyph));
    const label = chars.length > limit ? chars.slice(0, limit - 1).join('') + '…' : event.label;
    const width = Math.min(room, estimateTextWidth(label, font));
    const gap = size / 2 + (compact ? 3 : 4);
    const fitsRight = x + gap + width <= right - 6;
    const fitsLeft = x - gap - width >= left + 6;
    const onLine = (compact || event.labelPosition === 'on_line') && (fitsRight || fitsLeft);
    const below = !compact && event.labelPosition === 'below';
    const anchor = onLine ? fitsRight ? 'start' : 'end'
      : event.align === 'left' ? 'start' : event.align === 'right' ? 'end' : 'middle';
    const offset = anchor === 'start' ? 0 : anchor === 'end' ? width : width / 2;
    const position = onLine ? x + (fitsRight ? gap : -gap) : x;
    const labelX = Math.max(left + 6 + offset, Math.min(right - 6 - width + offset, position));
    const labelOffset = below ? size / 2 + font + 4 : onLine ? font * .35 : -size / 2 - (compact ? 3 : 8);
    const radius = size / 2 + 2;
    return {
      ...entry, size, font, label, labelX, anchor, labelOffset,
      left: Math.min(x - radius, labelX - offset),
      right: Math.max(x + radius, labelX - offset + width),
      above: Math.max(radius, font * 1.1 - labelOffset),
      below: Math.max(radius, labelOffset + font * .3),
    } as const;
  }).sort((a, b) => a.left - b.left || a.x - b.x);

  const placed = items.map(item => {
    let row = rows.find(row => row.end + padding <= item.left);
    if (!row) {
      row = { y: 0, end: 0, above: 0, below: 0 };
      rows.push(row);
    }
    row.end = item.right;
    row.above = Math.max(row.above, item.above);
    row.below = Math.max(row.below, item.below);
    return { item, row };
  });
  let bottom = top;
  for (const [index, row] of rows.entries()) {
    row.y = Math.max(index === 0 ? preferredY : 0, bottom + row.above + padding);
    bottom = row.y + row.below;
  }
  return {
    bottom: bottom + padding,
    items: placed.map(({ item, row }) => ({ ...item, y: row.y, labelY: row.y + item.labelOffset })),
  };
}
