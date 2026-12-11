import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { demoSeed } from '../fixtures/demo-seed';
import { ImportStudioPreview } from '../../web/import-studio-preview';

describe('prévia interativa da aba Importações', () => {
  it('renderiza marcos extraídos mesmo quando não há componentes ainda', () => {
    const plan = structuredClone(demoSeed().plans[0]);
    plan.document.components = [];
    plan.document.activities = [];
    plan.document.events = [
      {
        id: 'ev-x1',
        label: 'X1',
        code: 'X1',
        kind: 'milestone',
        when: { kind: 'absolute', date: '2027-01-25' },
        showLine: true,
        lineStyle: 'dashed',
        lineColor: '#2563EB',
        shape: 'circle',
        size: 16,
      },
      {
        id: 'ev-sop',
        label: 'SOPM',
        code: 'SOPM',
        kind: 'milestone',
        when: { kind: 'absolute', date: '2027-06-28' },
        showLine: true,
        lineStyle: 'dashed',
        lineColor: '#152D83',
        shape: 'diamond',
        size: 16,
      },
    ];
    const html = renderToStaticMarkup(
      createElement(ImportStudioPreview, {
        plan,
        editable: true,
        onChange: () => {},
      }),
    );
    expect(html).toContain('X1');
    expect(html).toContain('SOPM');
    expect(html).toContain('Adicionar marco');
    expect(html).toContain('2 marcos · 0 atividades · 0 componentes');
  });

  it('renderiza marcos e atividades com barra de zoom e histórico', () => {
    const plan = structuredClone(demoSeed().plans[0]);
    const html = renderToStaticMarkup(
      createElement(ImportStudioPreview, {
        plan,
        editable: true,
        onChange: () => {},
      }),
    );
    expect(html).toContain('import-studio-frame');
    expect(html).toContain('aria-label="Desfazer"');
    expect(html).toContain('aria-label="Aumentar zoom"');
    expect(html).toContain('aria-label="Ajustar à tela"');
  });
});
