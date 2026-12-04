import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { demoSeed } from '../fixtures/demo-seed';
import { defaultReport, presentationPages } from '../../shared/opr';
import { PresentationCover, PresentationOverview, PresentationComponent } from '../../web/presentation-slides';

describe('prévia do modelo Stellantis', () => {
  it('usa recursos da capa e classificação do plano, sem copiar os textos da referência', () => {
    const plan = structuredClone(demoSeed().plans[0]); plan.classification = 'C2';
    const html = renderToStaticMarkup(createElement(PresentationCover, { plan }));
    expect(html).toContain('cover-background.jpeg'); expect(html).toContain('stellantis-white.png');
    expect(html).toContain(`${plan.name} – Project status`); expect(html).toContain('Internal (C2)');
    expect(html).not.toContain('Highly Confidential'); expect(html).not.toContain('Novo projeto');
  });
  it('prévia do cronograma tem tabela Next Steps e células vazias quando não há dados', () => {
    const plan = structuredClone(demoSeed().plans[0]); plan.document.activities = [];
    const html = renderToStaticMarkup(createElement(PresentationOverview, { plan }));
    expect(html).toContain('Cronograma do programa'); expect(html).toContain('Next Steps');
    expect(html.match(/<td><\/td>/g)).toHaveLength(16);
  });
  it('mantém sete painéis independentes, cronograma acima deles e indicadores RISK', () => {
    const plan = structuredClone(demoSeed().plans[0]), component = plan.document.components[0];
    const page = presentationPages(plan)[0], report = defaultReport(component.id);
    const html = renderToStaticMarkup(createElement(PresentationComponent, { plan, page, report }));
    expect(html.match(/class="report-page-card/g)).toHaveLength(7);
    expect(html).not.toContain('Open Points and Risks:');
    expect(html.indexOf('report-top-timeline')).toBeLessThan(html.indexOf('class="report-page-card'));
    expect(html.match(/<b>RISK<\/b>/g)).toHaveLength(7);
    const foreign = plan.document.activities.find(activity => activity.componentId !== component.id);
    if (foreign) expect(html).not.toContain(foreign.name);
  });
});
