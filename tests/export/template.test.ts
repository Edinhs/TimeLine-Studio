import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { buildStudioDisplayList, createPresentationBytes } from '../../lib/export';
import template from '../../lib/presentation-template.json';
import { defaultReport } from '../../shared/opr';
import { PRESENTATION_STYLE, coverTitleFontSize, presentationSettings } from '../../shared/presentation-layout';
import type { Plan } from '../../shared/types';

function fixture(): Plan {
  return {
    id: 'template-qa', name: 'Programa ilustrativo', type: 'Module', region: 'LATAM', ownerId: 'qa',
    classification: 'C2', status: 'on_track', sopDate: '', version: 3, programIds: [], folderIds: [], illustrative: true,
    createdAt: '2026-10-05T12:00:00Z', updatedAt: '2026-10-05T12:00:00Z',
    document: {
      schemaVersion: 'argus-1', meta: {
        chartStart: '2026-01-01', chartEnd: '2027-12-31', axisMode: 'month', showTodayLine: false,
        responsible: 'Responsável ilustrativo', lastUpdate: 'CW41/2026',
      }, groups: [], oprCards: [],
      components: [{ id: 'alpha', name: 'Componente Alfa', order: 2 }, { id: 'beta', name: 'Componente Beta', order: 1 }],
      events: [{ id: 'gate', label: 'Marco QA', kind: 'milestone', when: { kind: 'absolute', date: '2026-07-01' } }],
      activities: Array.from({ length: 8 }, (_, i) => ({
        id: `activity-${i}`, componentId: i % 2 ? 'alpha' : 'beta', name: `Atividade QA ${i}`,
        start: { kind: 'absolute' as const, date: '2026-02-01' },
        end: { kind: 'absolute' as const, date: `2026-${String(9 - i).padStart(2, '0')}-01` },
        status: i === 6 ? 'concluded' as const : i === 7 ? 'concluded_delay' as const : 'planned' as const,
        owner: i === 5 ? undefined : `Responsável ${i}`, lane: Math.floor(i / 2), markers: [], delays: [],
      })),
    },
  };
}

async function unpack(bytes: Uint8Array) {
  const zip = await JSZip.loadAsync(bytes);
  const paths = Object.keys(zip.files).filter(path => /^ppt\/slides\/slide\d+\.xml$/.test(path))
    .sort((a, b) => Number(a.match(/slide(\d+)/)![1]) - Number(b.match(/slide(\d+)/)![1]));
  return { zip, slides: await Promise.all(paths.map(path => zip.file(path)!.async('string'))) };
}

function geometry(box: { x: number; y: number; w: number; h: number }) {
  return `<a:off x="${Math.round(box.x * 12700)}" y="${Math.round(box.y * 12700)}"/><a:ext cx="${Math.round(box.w * 12700)}" cy="${Math.round(box.h * 12700)}"/>`;
}
const textShape = (xml: string, text: string) => xml.match(/<p:sp>[\s\S]*?<\/p:sp>/g)!.find(shape => shape.includes(`<a:t>${text}</a:t>`))!;
const assetBytes = (uri: string) => Buffer.from(uri.split(',')[1], 'base64');

describe('template de apresentação baseado na referência, OOXML nativo', () => {
  it('inclui capa e overview por padrão, depois componentes ordenados, sem alterar dados', async () => {
    const plan = fixture(), snapshot = structuredClone(plan);
    const bytes = createPresentationBytes(plan);
    expect(bytes).toBeInstanceOf(Uint8Array); // Public API stays synchronous.
    const { slides } = await unpack(bytes);
    expect(slides).toHaveLength(4);
    expect(slides[0]).toContain('<a:t>Programa ilustrativo</a:t>');
    expect(slides[0]).not.toContain('Project status');
    expect(slides[1]).toContain('Cronograma do programa');
    expect(slides[2]).toContain('Componente Beta – Project Management');
    expect(slides[3]).toContain('Componente Alfa – Project Management');
    expect(plan).toEqual(snapshot);
  });

  it('usa fundo JPEG e wordmarks PNG locais nas posições da capa, com metadados reais brancos', async () => {
    const { zip, slides: [cover] } = await unpack(createPresentationBytes(fixture()));
    expect(cover).toContain('<p:bgPr><a:solidFill><a:srgbClr val="03428F"/>');
    const images = cover.match(/<p:pic>[\s\S]*?<\/p:pic>/g)!;
    expect(images).toHaveLength(3);
    expect(images[0]).toContain(geometry({ x: 0, y: 0, w: 960, h: 540 }));
    expect(images[1]).toContain(geometry(PRESENTATION_STYLE.cover.brand));
    expect(images[2]).toContain(geometry(PRESENTATION_STYLE.cover.signature));
    const title = textShape(cover, 'Programa ilustrativo');
    expect(title).toContain(geometry(PRESENTATION_STYLE.cover.title));
    expect(title).toContain('sz="4200" b="1"');
    expect(title).toContain('val="FFFFFF"');
    expect(textShape(cover, 'Responsável ilustrativo')).toContain(geometry(PRESENTATION_STYLE.cover.subtitle));
    const footer = textShape(cover, 'Internal (C2) · Responsável: Responsável ilustrativo · Update: CW41/2026 · Versão 3');
    expect(footer).toContain(geometry(PRESENTATION_STYLE.cover.footer));
    expect(footer).toContain('Responsável ilustrativo'); expect(footer).toContain('CW41/2026');
    expect(footer).toContain('Versão 3'); expect(footer).toContain('val="FFFFFF"');
    expect(cover).not.toContain('Highly Confidential'); expect(cover).not.toContain('(C3)');
    expect(Buffer.from(await zip.file('ppt/media/image1.jpeg')!.async('uint8array'))).toEqual(assetBytes(template.background));
    for (const i of [2, 3]) expect(Buffer.from(await zip.file(`ppt/media/image${i}.png`)!.async('uint8array'))).toEqual(assetBytes(template.wordmark));
    const types = await zip.file('[Content_Types].xml')!.async('string');
    expect(types).toContain('Extension="jpeg" ContentType="image/jpeg"');
    const rels = await zip.file('ppt/slides/_rels/slide1.xml.rels')!.async('string');
    expect(rels).toContain('../media/image1.jpeg'); expect(rels).not.toContain('TargetMode="External"');
  });

  it('mantém o DL inteiro e tabela nativa com quatro próximos passos reais por data de término', async () => {
    const plan = fixture();
    // Resolve a relative date in this plan instead of fabricating a table date.
    plan.document.activities[5].end = { kind: 'event', eventId: 'gate', weeks: -14 };
    const { slides } = await unpack(createPresentationBytes(plan)), overview = slides[1];
    expect(textShape(overview, 'Cronograma do programa')).toContain(geometry(PRESENTATION_STYLE.overview.title));
    const table = overview.match(/<p:graphicFrame>[\s\S]*?<\/p:graphicFrame>/)![0];
    expect(table).toContain(geometry(PRESENTATION_STYLE.overview.table));
    expect(table).toContain('<a:tbl>'); expect(table).toContain('<a:tblPr firstRow="1"');
    expect(table.match(/<a:tr /g)).toHaveLength(5); expect(table.match(/<a:tc>/g)).toHaveLength(20);
    expect(table.match(/<a:gridCol /g)).toHaveLength(4);
    const rows = [...table.matchAll(/<a:tr [^>]*>([\s\S]*?)<\/a:tr>/g)]
      .map(row => [...row[1].matchAll(/<a:t>(.*?)<\/a:t>/g)].map(cell => cell[1]));
    expect(rows).toEqual([
      ['Next Steps', 'Start Date', 'Close Date', 'Lead Name'],
      ['Atividade QA 5', '01/02/2026', '25/03/2026', 'Não informado'],
      ['Atividade QA 4', '01/02/2026', '01/05/2026', 'Responsável 4'],
      ['Atividade QA 3', '01/02/2026', '01/06/2026', 'Responsável 3'],
      ['Atividade QA 2', '01/02/2026', '01/07/2026', 'Responsável 2'],
    ]);
    expect(overview).toContain('+ 2 atividade(s) não concluída(s) fora da tabela; consulte o cronograma completo.');
    const dl = buildStudioDisplayList(plan);
    // The engine may abbreviate narrow bars, but every bar and rendered text stays in the full DL.
    const renderedText = [...overview.matchAll(/<a:t>(.*?)<\/a:t>/g)].map(match => match[1]);
    for (const primitive of dl.prims) if (primitive.k === 'text' && 's' in primitive) expect(renderedText).toContain(String(primitive.s));
    expect(overview.match(/<p:sp>/g)).toHaveLength(dl.prims.filter((p: any) => p.k !== 'img').length + 13);
    const box = PRESENTATION_STYLE.overview.timeline, scale = Math.min(box.w / dl.width, box.h / dl.height);
    expect(overview).toContain(geometry({ x: box.x + (box.w - dl.width * scale) / 2,
      y: box.y + (box.h - dl.height * scale) / 2, w: dl.width * scale, h: dl.height * scale }));
    const lines = overview.match(/<p:sp>[\s\S]*?<\/p:sp>/g)!.filter(shape => shape.includes('prst="line"'));
    expect(lines.every(shape => /<a:ext (?:cx="0" cy="\d+"|cx="\d+" cy="0")\/>/.test(shape))).toBe(true);
    expect(overview).toContain('Componente Alfa'); expect(overview).toContain('Componente Beta');
    expect(overview).toContain('Marco QA'); expect(overview).toContain('<a:custGeom>');
    expect(overview.match(/<p:sp>/g)!.length).toBeGreaterThan(50);
    expect(overview.match(/<p:pic>/g)).toHaveLength(1); // Only the timeline wordmark is raster.
    expect(table).not.toContain('Atividade QA 6'); expect(table).not.toContain('Atividade QA 7');
  });

  it('conserva quatro linhas vazias quando todas as atividades estão concluídas', async () => {
    const plan = fixture(); plan.document.activities.forEach(a => { a.status = 'concluded'; });
    const { slides } = await unpack(createPresentationBytes(plan)), overview = slides[1];
    const rows = [...overview.matchAll(/<a:tr [^>]*>([\s\S]*?)<\/a:tr>/g)];
    expect(rows).toHaveLength(5);
    for (const row of rows.slice(1)) expect(row[1].match(/<a:t><\/a:t>/g)).toHaveLength(4);
    expect(overview).not.toContain('fora da tabela');
  });

  it.each([
    [false, false, 2], [true, false, 3], [false, true, 3], [true, true, 4],
    [undefined, false, 3], [false, undefined, 3], [undefined, undefined, 4],
  ] as const)('respeita includeCover=%s e includeOverview=%s independentemente', async (includeCover, includeOverview, count) => {
    const plan = fixture(); plan.document.presentation = { includeCover, includeOverview, reports: [] };
    const { slides } = await unpack(createPresentationBytes(plan));
    expect(slides).toHaveLength(count);
    const coverFill = `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${PRESENTATION_STYLE.coverBackground.slice(1)}"/>`;
    expect(slides.some(slide => slide.includes(coverFill))).toBe(includeCover ?? true);
    expect(slides.some(slide => slide.includes('Cronograma do programa'))).toBe(includeOverview ?? true);
    expect(slides.at(-2)).toContain('Componente Beta – Project Management');
    expect(slides.at(-1)).toContain('Componente Alfa – Project Management');
    for (const componentId of ['alpha', 'beta']) {
      const single = await unpack(createPresentationBytes(plan, componentId));
      expect(single.slides).toHaveLength(1);
      expect(single.slides[0]).not.toContain('Cronograma do programa');
      expect(single.slides[0]).not.toContain(coverFill);
      expect(single.slides[0].match(/<p:pic>/g)).toHaveLength(1);
      const otherId = componentId === 'alpha' ? 0 : 1;
      expect(single.slides[0]).not.toContain(`Atividade QA ${otherId}`);
    }
  });

  it('aplica fonte e accent compartilhados, sete RISK e painéis limpos sem perder o editorial', async () => {
    const plan = fixture(), report = defaultReport('alpha');
    report.sections[1].mode = 'manual';
    report.sections[1].text = 'Conteúdo editorial completo. '.repeat(80) + 'FIM QA';
    plan.document.presentation = { title: 'Status QA', accentColor: '#654321', fontScale: 1.2, reports: [report] };
    const { zip, slides } = await unpack(createPresentationBytes(plan));
    const theme = await zip.file('ppt/theme/theme1.xml')!.async('string');
    expect(theme.match(/<a:latin typeface="Segoe UI"\/>/g)).toHaveLength(2);
    expect(theme).toContain('<a:accent1><a:srgbClr val="654321"/>');
    expect(textShape(slides[0], 'Status QA')).toContain('sz="5000"');
    expect(slides[1]).toContain('<a:latin typeface="Segoe UI"/>');
    const reportXml = slides[3];
    expect(reportXml.match(/<a:t>RISK<\/a:t>/g)).toHaveLength(7);
    expect(reportXml).not.toContain('<a:t>Open Points and Risks:</a:t>');
    expect(reportXml.match(/Conteúdo editorial completo/g)).toHaveLength(80);
    expect(reportXml).toContain('FIM QA'); expect(reportXml).toContain('<a:normAutofit/>');
    expect(reportXml.match(/prst="rect"/g)!.length).toBeGreaterThanOrEqual(14);
    expect(reportXml).toContain(geometry(PRESENTATION_STYLE.report.title));
    expect(reportXml).toContain('Internal (C2)'); expect(reportXml).not.toContain('(C3)');
    expect(textShape(reportXml, 'Componente Alfa – Project Management')).toContain('sz="2400"');
  });

  it.each([.8, 1, 1.2])('ajusta título longo na caixa da capa com escala %s aplicada uma única vez', async fontScale => {
    const plan = fixture();
    plan.name = 'Módulo Infotainment – Integração de sistemas e validação do programa';
    plan.document.presentation = { fontScale, reports: [] };
    const { slides: [cover] } = await unpack(createPresentationBytes(plan));
    const title = textShape(cover, presentationSettings(plan).title);
    const size = Number(title.match(/<a:rPr[^>]* sz="(\d+)"/)![1]) / 100;
    expect(size).toBe(coverTitleFontSize(plan));
    expect(size).toBeLessThanOrEqual(28);
    expect(size).toBeGreaterThanOrEqual(14);
    expect(title).toContain(geometry(PRESENTATION_STYLE.cover.title));
    expect(title).toContain('Módulo Infotainment – Integração de sistemas e validação do programa');
    expect(title).toContain('b="1"'); expect(title).toContain('val="FFFFFF"');
  });
});
