import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { createExportBytes, createOPRBytes, createPresentationBytes } from '../../lib/export';
import { defaultReport } from '../../shared/opr';
import { PRESENTATION_STYLE } from '../../shared/presentation-layout';
import type { Plan, Risk } from '../../shared/types';

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3xkAAAAASUVORK5CYII=';
function fixture(): Plan {
  return { id: 'report-plan', name: 'Plano ilustrativo QA', type: 'Module', region: 'LATAM', ownerId: 'owner', classification: 'C2',
    status: 'on_track', sopDate: '', version: 4, programIds: [], folderIds: [], illustrative: true,
    createdAt: '2026-10-02T12:00:00Z', updatedAt: '2026-10-02T12:00:00Z', document: {
      schemaVersion: 'argus-1', meta: { chartStart: '2026-01-01', chartEnd: '2027-12-31', axisMode: 'month', showTodayLine: false,
        responsible: 'Responsável QA', lastUpdate: 'CW40/2026' }, groups: [],
      presentation: { includeCover: false, includeOverview: false, reports: [] },
      components: [{ id: 'alpha', name: 'Componente Alfa', supplier: 'Fornecedor QA', order: 2 }, { id: 'beta', name: 'Componente Beta', order: 1 }],
      events: [{ id: 'gate', label: 'Marco comum', kind: 'milestone', when: { kind: 'absolute', date: '2027-05-01' }, lineColor: '#9C3D10' }],
      activities: [
        { id: 'act-alpha', componentId: 'alpha', name: 'Software exclusivo alfa', start: { kind: 'absolute', date: '2026-03-01' },
          end: { kind: 'absolute', date: '2027-01-01' }, status: 'delayed', lane: 0, markers: [], delays: [] },
        { id: 'act-beta', componentId: 'beta', name: 'Software exclusivo beta', start: { kind: 'absolute', date: '2026-05-01' },
          end: { kind: 'absolute', date: '2027-02-01' }, status: 'concluded', lane: 0, markers: [], delays: [] },
      ],
      oprCards: Array.from({ length: 7 }, (_, index) => ({ id: `legacy-${index}`, title: `Card legado ${index}`, text: 'Conteúdo legado preservado', status: 'green' })),
    } };
}
async function slideXmls(bytes: Uint8Array): Promise<{ zip: JSZip; slides: string[] }> {
  const zip = await JSZip.loadAsync(bytes);
  const paths = Object.keys(zip.files).filter(path => /^ppt\/slides\/slide\d+\.xml$/.test(path)).sort((a, b) => Number(a.match(/slide(\d+)/)![1]) - Number(b.match(/slide(\d+)/)![1]));
  return { zip, slides: await Promise.all(paths.map(path => zip.file(path)!.async('string'))) };
}
describe('One Page Report automatizado e editável por componente', () => {
  it('gera uma página por componente na ordem real, com cronograma e resumo isolados', async () => {
    const plan = fixture(), snapshot = structuredClone(plan);
    const { zip, slides } = await slideXmls(createPresentationBytes(plan));
    expect(slides).toHaveLength(2);
    expect(slides[0]).toContain('Componente Beta – Project Management');
    expect(slides[1]).toContain('Componente Alfa [Fornecedor QA] – Project Management');
    expect(slides[0]).toContain('Software exclusivo beta'); expect(slides[0]).not.toContain('Software exclusivo alfa');
    expect(slides[1]).toContain('Software exclusivo alfa'); expect(slides[1]).not.toContain('Software exclusivo beta');
    for (const slide of slides) {
      expect(slide).toContain('Marco comum'); expect(slide).toContain('Internal (C2)');
      expect(slide.match(/<p:pic>/g)).toHaveLength(1);
      // The title and classification use the same header boxes as the preview.
      for (const box of [PRESENTATION_STYLE.report.title, PRESENTATION_STYLE.report.classification])
        expect(slide).toContain(`<a:off x="${box.x * 12700}" y="${box.y * 12700}"/>`);
      expect(slide).toContain('Responsável QA'); expect(slide).toContain('CW40/2026'); expect(slide).toContain('Versão 4');
      expect(slide).toContain('<a:custGeom>'); expect(slide.match(/<p:sp>/g)!.length).toBeGreaterThan(40);
      expect(slide).not.toContain('Conteúdo legado preservado');
    }
    expect(await zip.file('ppt/presentation.xml')!.async('string')).toContain('cx="12192000" cy="6858000"');
    expect(plan).toEqual(snapshot);
  });
  it('exporta componente selecionado sem capa e mantém notas, título e semáforo personalizados', async () => {
    const plan = fixture(), alpha = defaultReport('alpha');
    alpha.title = 'Página alfa personalizada'; alpha.subtitle = 'Contexto editorial alfa';
    alpha.sections[1] = { ...alpha.sections[1], title: 'Aquisição personalizada', mode: 'manual', text: 'Texto com <tags> & conteúdo completo', notes: 'Nota editorial exclusiva alfa', status: 'orange' };
    plan.document.presentation = { title: 'Relatório consolidado QA', includeCover: true, accentColor: '#654321', fontScale: 1.1, reports: [alpha] };
    const { slides } = await slideXmls(createPresentationBytes(plan, 'alpha'));
    expect(slides).toHaveLength(1); const slide = slides[0];
    expect(slide).toContain('Página alfa personalizada'); expect(slide).toContain('Contexto editorial alfa');
    expect(slide).toContain('Aquisição personalizada'); expect(slide).toContain('Texto com &lt;tags&gt; &amp; conteúdo completo');
    expect(slide.match(/Nota editorial exclusiva alfa/g)).toHaveLength(1); expect(slide).toContain('val="FFFF00"');
    expect(slide).toContain('val="654321"'); expect(slide).toContain('<a:normAutofit/>');
    expect(slide).not.toContain('Software exclusivo beta'); expect(slide).not.toContain('Relatório consolidado QA');
    const json = JSON.parse(new TextDecoder().decode(createExportBytes(plan, 'json')));
    expect(json.argus.document.presentation).toEqual(plan.document.presentation);
  });
  it('inclui capa somente na exportação completa e permite ocultar seções e cronograma', async () => {
    const plan = fixture(), report = defaultReport('alpha'); report.showTimeline = false;
    report.sections[2].visible = false;
    plan.document.presentation = { title: 'Capa ilustrativa', includeCover: true, includeOverview: false, reports: [report] };
    const { slides } = await slideXmls(createPresentationBytes(plan));
    expect(slides).toHaveLength(3); expect(slides[0]).toContain('Capa ilustrativa'); expect(slides[0]).toContain('<a:t>Responsável QA</a:t>'); expect(slides[0]).not.toContain('One Page Report ·');
    for (const [index, slide] of slides.entries()) { expect(slide).toContain('Internal (C2)'); expect(slide.match(/<p:pic>/g)).toHaveLength(index === 0 ? 3 : 1); }
    expect(slides[2]).not.toContain('Mechanical Development');
    expect(slides[2]).not.toContain('<a:custGeom>');
    expect((await slideXmls(createPresentationBytes(plan, 'alpha'))).slides).toHaveLength(1);
  });
  it('preserva ilustrações locais sem substituí-las pela logo e sem colisão entre páginas', async () => {
    const plan = fixture(), alpha = defaultReport('alpha'), beta = defaultReport('beta');
    alpha.sections[1].image = png; beta.sections[1].image = png;
    plan.document.presentation = { includeCover: false, includeOverview: false, reports: [alpha, beta] };
    const { zip, slides } = await slideXmls(createPresentationBytes(plan));
    const media = await Promise.all(Object.keys(zip.files).filter(path => /^ppt\/media\/image\d+\.(png|jpeg)$/.test(path)).map(path => zip.file(path)!.async('uint8array')));
    const expected = Uint8Array.from(Buffer.from(png.split(',')[1], 'base64'));
    expect(media.filter(bytes => Buffer.from(bytes).equals(Buffer.from(expected)))).toHaveLength(2);
    expect(media.filter(bytes => !Buffer.from(bytes).equals(Buffer.from(expected)))).toHaveLength(2);
    expect(slides.every(slide => (slide.match(/<p:pic>/g) || []).length === 2)).toBe(true);
    const rel1 = await zip.file('ppt/slides/_rels/slide1.xml.rels')!.async('string');
    const rel2 = await zip.file('ppt/slides/_rels/slide2.xml.rels')!.async('string');
    expect(rel1).toContain('image1.png'); expect(rel2).not.toContain('image1.png');
  });
  it('vínculos de riscos não trazem conteúdo de outro plano e de outro componente', async () => {
    const plan = fixture(), alpha = defaultReport('alpha'), beta = defaultReport('beta');
    alpha.sections[3].riskIds = ['local-risk', 'foreign-risk']; beta.sections[3].riskIds = [];
    plan.document.presentation = { includeCover: false, includeOverview: false, reports: [alpha, beta] };
    const base: Risk = { id: 'local-risk', planId: plan.id, title: 'Risco selecionado alfa', description: 'Diagnóstico ilustrativo', ownerId: 'owner',
      severity: 'high', status: 'open', dueDate: '2027-01-02', action: 'Revisar evidências' };
    const { slides } = await slideXmls(createPresentationBytes(plan, undefined, { risks: [base, { ...base, id: 'foreign-risk', planId: 'other-plan', title: 'SEGREDO DE OUTRO PLANO' }] }));
    expect(slides[0]).not.toContain('Risco selecionado alfa'); expect(slides[1]).toContain('Risco selecionado alfa');
    expect(slides.join('')).not.toContain('SEGREDO DE OUTRO PLANO');
  });
  it('preserva todo texto manual longo, incluindo o final, em caixas editáveis', async () => {
    const plan = fixture(), report = defaultReport('alpha'); report.sections[1].mode = 'manual';
    report.sections[1].text = 'Conteúdo editorial extenso. '.repeat(80) + 'FIM DO TEXTO'; plan.document.presentation = { reports: [report] };
    const { slides } = await slideXmls(createPresentationBytes(plan, 'alpha'));
    expect(slides[0]).toContain('FIM DO TEXTO'); expect(slides[0].match(/Conteúdo editorial extenso/g)).toHaveLength(80);
  });
  it('aplica a mesma faixa de escala de fonte do contrato de gravação', async () => {
    for (const [fontScale, titleSize] of [[0.5, 1600], [0.8, 1600], [1.2, 2400], [2, 2400]]) {
      const plan = fixture(); plan.document.presentation = { fontScale, reports: [] };
      const { slides } = await slideXmls(createPresentationBytes(plan, 'alpha'));
      const title = slides[0].match(/<p:sp>[\s\S]*?<\/p:sp>/g)!.find(shape => shape.includes('Componente Alfa [Fornecedor QA]'))!;
      expect(title).toContain(`sz="${titleSize}"`);
    }
  });
  it('rejeita componente ausente, plano sem componentes e mídia remota/assinatura divergente', () => {
    const plan = fixture(); expect(() => createPresentationBytes(plan, 'unknown')).toThrow('Componente não encontrado');
    expect(() => createPresentationBytes({ ...plan, document: { ...plan.document, components: [], activities: [] } })).toThrow('Adicione um componente');
    const report = defaultReport('alpha'); plan.document.presentation = { reports: [report] };
    for (const image of ['https://example.invalid/photo.png', 'data:image/png;base64,YWJj', png.replace('image/png', 'image/jpeg')]) {
      report.sections[1].image = image; expect(() => createPresentationBytes(plan)).toThrow(/imagem|conteúdo/i);
    }
  });
  it('mantém a API legado e os sete cards existentes sem convertê-los silenciosamente', async () => {
    const plan = fixture(), { slides } = await slideXmls(createOPRBytes(plan));
    expect(slides).toHaveLength(1);
    for (const card of plan.document.oprCards) expect(slides[0]).toContain(card.title);
    expect(slides[0].match(/Conteúdo legado preservado/g)).toHaveLength(7);
  });
});
