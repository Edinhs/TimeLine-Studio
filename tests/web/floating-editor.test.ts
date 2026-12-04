import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FloatingEditor, clampEditorPosition } from '../../web/floating-editor';

describe('Floating editor for the live PDP preview', () => {
  it('keeps the full panel and close control inside every viewport edge', () => {
    const size = { width: 500, height: 720 }, viewport = { width: 1864, height: 884 };
    expect(clampEditorPosition({ x: -200, y: -200 }, size, viewport)).toEqual({ x: 12, y: 12 });
    expect(clampEditorPosition({ x: 2000, y: 2000 }, size, viewport)).toEqual({ x: 1352, y: 152 });
    expect(clampEditorPosition({ x: 1200, y: 80 }, size, viewport)).toEqual({ x: 1200, y: 80 });
  });
  it('repositions a desktop panel after a narrower and shorter viewport resize', () => {
    expect(clampEditorPosition({ x: 1348, y: 80 }, { width: 500, height: 560 }, { width: 820, height: 650 })).toEqual({ x: 308, y: 78 });
  });
  it('supports a small sheet and protects against unavailable positions', () => {
    expect(clampEditorPosition({ x: 700, y: 80 }, { width: 366, height: 820 }, { width: 390, height: 844 })).toEqual({ x: 12, y: 12 });
    expect(clampEditorPosition({ x: NaN, y: Infinity }, { width: 500, height: 600 }, { width: 500, height: 600 })).toEqual({ x: 0, y: 0 });
  });
  it('exposes a non-modal labelled dialog with keyboard movement and without a backdrop', () => {
    const markup = renderToStaticMarkup(createElement(FloatingEditor, { title: 'Marcos e eventos', subtitle: 'Acompanhe a prévia.', onClose: () => {}, children: createElement('input', { 'aria-label': 'Rótulo do marco' }) }));
    expect(markup).toContain('role="dialog" aria-modal="false"');
    expect(markup).toContain('aria-labelledby=');
    expect(markup).toContain('aria-describedby=');
    expect(markup).toContain('tabindex="0"');
    expect(markup).toContain('Fechar Marcos e eventos');
    expect(markup).toContain('use as setas para mover');
    expect(markup).not.toContain('modal-backdrop');
    expect(markup).not.toContain('inert=');
  });
});
