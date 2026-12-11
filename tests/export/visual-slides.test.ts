import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { buildStudioDisplayList, createPresentationBytes, reportTimelineDisplayList } from '../../lib/export';
import { fitPresentationGraphic } from '../../shared/presentation-layout';
import { LOGO_URI } from '../../lib/legacy-engine.mjs';
import template from '../../lib/presentation-template.json';
import { defaultSlideScene, resolveSlideScene, saveSlideScene } from '../../shared/slide-scene';
import { defaultReport } from '../../shared/opr';
import type { Plan, Risk } from '../../shared/types';
import type { SlideEdit, SlideElement } from '../../shared/slide-types';

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3xkAAAAASUVORK5CYII=';
function fixture(): Plan {
  return { id: 'visual', name: 'Plano QA', ownerId: 'qa', type: 'Module', region: 'LATAM', classification: 'C2',
    status: 'on_track', sopDate: '', version: 3, programIds: [], folderIds: [], illustrative: true,
    createdAt: '2026-10-05T12:00:00Z', updatedAt: '2026-10-05T12:00:00Z', document: {
      schemaVersion: 'argus-1', meta: { chartStart: '2026-01-01', chartEnd: '2026-12-31', axisMode: 'month',
        showTodayLine: false, todayDate: '2026-10-05', responsible: 'Responsável QA', lastUpdate: 'CW41' },
      components: [{ id: 'alpha', name: 'Alfa', order: 0 }, { id: 'beta', name: 'Beta', order: 1 }], groups: [], events: [], oprCards: [],
      activities: ['alpha', 'beta'].map((componentId, i) => ({ id: `a${i}`, componentId, name: i ? 'BETA' : 'ALPHA',
        status: 'planned', lane: 0, markers: [], delays: [],
        start: { kind: 'absolute', date: '2026-02-01' }, end: { kind: 'absolute', date: '2026-11-01' } })),
    } };
}
function edit(plan: Plan, slideId: string, patch: Partial<Omit<SlideEdit, 'slideId'>> = {}) {
  plan.document.presentation ??= { reports: [] };
  const edits = plan.document.presentation.slideEdits ??= [];
  edits.push({ slideId, elements: [], removedIds: [], order: [], ...patch });
}
function element(plan: Plan, slideId: string, id: string): SlideElement {
  return structuredClone(defaultSlideScene(plan, slideId).elements.find(e => e.id === id)!);
}
async function unpack(bytes: Uint8Array) {
  const zip = await JSZip.loadAsync(bytes);
  const paths = Object.keys(zip.files).filter(path => /^ppt\/slides\/slide\d+\.xml$/.test(path))
    .sort((a, b) => Number(a.match(/slide(\d+)/)![1]) - Number(b.match(/slide(\d+)/)![1]));
  return { zip, slides: await Promise.all(paths.map(path => zip.file(path)!.async('string'))) };
}
const geometry = (e: { x: number; y: number; w: number; h: number }) =>
  `<a:off x="${Math.round(e.x * 12700)}" y="${Math.round(e.y * 12700)}"/><a:ext cx="${Math.round(e.w * 12700)}" cy="${Math.round(e.h * 12700)}"/>`;
const shapes = (xml: string) => xml.match(/<p:sp>[\s\S]*?<\/p:sp>/g) || [];
const textShape = (xml: string, text: string) => shapes(xml).find(s => s.includes(`<a:t>${text}</a:t>`))!;
const groups = (xml: string) => xml.match(/<p:grpSp>[\s\S]*?<\/p:grpSp>/g) || [];
const bytesOf = (uri: string) => Uint8Array.from(Buffer.from(uri.split(',')[1], 'base64'));
async function media(zip: JSZip) {
  return Promise.all(Object.keys(zip.files).filter(path => /^ppt\/media\/.*\.(png|jpeg)$/.test(path))
    .map(path => zip.file(path)!.async('uint8array')));
}
function freeze(value: object) {
  for (const child of Object.values(value)) if (child && typeof child === 'object') freeze(child);
  Object.freeze(value);
}

describe('cenas visuais compartilhadas para PPTX nativo', () => {
  it('exporta a ordem escolhida e omite camadas ocultas e suas conexões', async () => {
    const plan = fixture();
    const layer = (id: string): SlideElement => ({ id, type: 'text', text: id, x: 20, y: 20, w: 100, h: 30 });
    const connector: SlideElement = {
      id: 'connector', type: 'shape', shape: 'line', stroke: '#123456', x: 0, y: 0, w: 100, h: 10,
      connection: { from: 'Visible front', to: 'Hidden layer' },
    };
    edit(plan, 'cover', {
      elements: [layer('Visible front'), { ...layer('Hidden layer'), x: 220 }, layer('Visible back'), connector],
      order: ['Visible back', 'Hidden layer', 'Visible front', 'connector'],
      hiddenIds: ['Hidden layer', ...defaultSlideScene(plan, 'cover').elements.filter(item => item.locked).map(item => item.id)],
    });
    const slide = (await unpack(createPresentationBytes(plan))).slides[0];
    expect(slide).not.toContain('Hidden layer');
    expect(slide).not.toContain('123456');
    expect(slide.indexOf('Visible back')).toBeGreaterThanOrEqual(0);
    expect(slide.indexOf('Visible front')).toBeGreaterThan(slide.indexOf('Visible back'));
    expect(slide).toContain('C2');
  });

  it('mantém o caminho legado sem edição correspondente e restaura a saída original', async () => {
    const plan = fixture(), original = createPresentationBytes(plan);
    edit(plan, 'component:removed');
    expect(createPresentationBytes(plan)).toEqual(original);
    plan.document.presentation!.slideEdits = [];
    expect(createPresentationBytes(plan)).toEqual(original);
    edit(plan, 'cover', { elements: [{ ...element(plan, 'cover', 'cover-title'), text: 'Personalizado' }] });
    expect((await unpack(createPresentationBytes(plan))).slides[0]).toContain('Personalizado');
    plan.document.presentation!.slideEdits = [];
    expect(createPresentationBytes(plan)).toEqual(original);
  });

  it('personaliza capa com geometria fracionária, texto, estilo e rotação sem modificar demais slides', async () => {
    const plan = fixture(), before = await unpack(createPresentationBytes(plan));
    const title = { ...element(plan, 'cover', 'cover-title'), x: 35.5, y: 200.25, w: 500.75, h: 120.5,
      text: 'Texto <QA> & completo\nSegunda linha', rotation: -22.5, size: 31.25, font: 'Arial',
      bold: true, italic: true, underline: true, align: 'ctr' as const, color: '#123456', fill: '#ABCDEF', stroke: '#456789' };
    edit(plan, 'cover', { background: '#123ABC', elements: [title] });
    const { slides } = await unpack(createPresentationBytes(plan));
    const shape = textShape(slides[0], 'Texto &lt;QA&gt; &amp; completo');
    expect(shape).toContain(geometry(title)); expect(shape).toContain('rot="-1350000"');
    expect(shape).toContain('sz="3125" b="1" i="1" u="sng"'); expect(shape).toContain('typeface="Arial"');
    expect(shape).toContain('algn="ctr"');
    for (const color of ['123456', 'ABCDEF', '456789']) expect(shape).toContain(`val="${color}"`);
    expect(shape).toContain('Segunda linha'); expect(slides[0]).toContain('val="123ABC"');
    expect(slides.slice(1)).toEqual(before.slides.slice(1));
  });

  it.each([-360, 360, 12.345])('serializa rotação %s em formas nativas', async rotation => {
    const plan = fixture(), shape: SlideElement = { id: 'new-shape', type: 'shape', shape: 'ellipse',
      x: 25.25, y: 90.5, w: 102.5, h: 75.25, rotation, fill: '#AABBCC', stroke: '#112233' };
    edit(plan, 'cover', { elements: [shape] });
    const xml = (await unpack(createPresentationBytes(plan))).slides[0];
    const native = shapes(xml).find(s => s.includes('prst="ellipse"'))!;
    expect(native).toContain(geometry(shape)); expect(native).toContain(`rot="${Math.round(rotation * 60000)}"`);
    expect(native).toContain('val="AABBCC"'); expect(native).toContain('val="112233"');
  });

  it('embute assets e imagens locais PNG/JPEG com IDs iguais em slides distintos sem colisão', async () => {
    const plan = fixture();
    const replacement: SlideElement = { id: 'cover-brand', type: 'image', x: 10, y: 10, w: 80, h: 80, src: png, rotation: 30 };
    const image: SlideElement = { id: 'shared-image', type: 'image', x: 100, y: 100, w: 100, h: 100, src: png, rotation: 45 };
    edit(plan, 'cover', { elements: [replacement, image] });
    edit(plan, 'component:alpha', { elements: [{ ...image, src: template.background }] });
    const { zip, slides } = await unpack(createPresentationBytes(plan)), images = await media(zip);
    expect(images.filter(v => Buffer.from(v).equals(Buffer.from(bytesOf(png))))).toHaveLength(2);
    expect(images.filter(v => Buffer.from(v).equals(Buffer.from(bytesOf(template.background))))).toHaveLength(2);
    expect(images.some(v => Buffer.from(v).equals(Buffer.from(bytesOf(template.wordmark))))).toBe(true);
    expect(images.some(v => Buffer.from(v).equals(Buffer.from(bytesOf(LOGO_URI))))).toBe(true);
    const pictures = slides[0].match(/<p:pic>[\s\S]*?<\/p:pic>/g)!;
    expect(pictures.find(pic => pic.includes('rot="1800000"'))).toContain(geometry(replacement));
    expect(pictures.find(pic => pic.includes('rot="2700000"'))).toContain(geometry(image));
    for (let i = 0; i < slides.length; i++) {
      const rels = await zip.file(`ppt/slides/_rels/slide${i + 1}.xml.rels`)!.async('string');
      expect(rels).not.toContain('TargetMode="External"');
      for (const match of slides[i].matchAll(/r:embed="(rId\d+)"/g)) {
        const target = rels.match(new RegExp(`Id="${match[1]}"[^>]*Target="../media/([^"]+)"`))![1];
        expect(zip.file(`ppt/media/${target}`)).not.toBeNull();
      }
    }
  });

  it('personaliza título e conteúdo de componente e conserva os demais dados gerados atuais', async () => {
    const plan = fixture();
    edit(plan, 'component:alpha', { elements: [
      { ...element(plan, 'component:alpha', 'title'), text: 'Título visual', x: 20.5, y: 40, w: 400, h: 60, rotation: 10, size: 25, color: '#456789' },
      { ...element(plan, 'component:alpha', 'section-sourcing-content'), text: 'Editorial completo', italic: true, align: 'r' },
    ] });
    plan.document.components[0].supplier = 'Fornecedor atual';
    plan.name = 'Nome atual';
    plan.document.meta.responsible = 'Nova responsável';
    const xml = (await unpack(createPresentationBytes(plan, 'alpha'))).slides[0];
    expect(textShape(xml, 'Título visual')).toContain('rot="600000"');
    expect(textShape(xml, 'Editorial completo')).toContain('i="1"');
    expect(textShape(xml, 'Editorial completo')).toContain('algn="r"');
    expect(xml).toContain('Nome atual'); expect(xml).toContain('Nova responsável'); expect(xml).not.toContain('BETA');
    expect(xml).not.toContain('Fornecedor atual'); // Only this supplier-bearing object has an editorial override.
  });

  it('preserva ordem e remoções, elevando classificação e metadados protegidos', async () => {
    const plan = fixture(), slideId = 'component:alpha';
    const title = { ...element(plan, slideId, 'title'), text: 'PRIMEIRO' };
    const custom: SlideElement = { id: 'custom', type: 'text', x: 0, y: 0, w: 960, h: 540, text: 'SEGUNDO', size: 12 };
    edit(plan, slideId, { elements: [title, custom, { ...element(plan, slideId, 'classification'), text: 'FALSA C0' },
      { ...element(plan, slideId, 'footer'), text: 'FALSO responsável' }],
      removedIds: ['section-schedule-timeline', 'section-sourcing-title', 'brand', 'classification', 'footer', 'page'],
      order: ['classification', 'footer', 'title', 'custom'] });
    const scene = resolveSlideScene(defaultSlideScene(plan, slideId), plan.document.presentation);
    const xml = (await unpack(createPresentationBytes(plan, 'alpha'))).slides[0];
    expect(xml).not.toContain('FALSA'); expect(xml).not.toContain('FALSO'); expect(xml).not.toContain('ALPHA');
    expect(xml).not.toContain('Sourcing status'); expect(xml).not.toContain('<p:pic>');
    const texts = [...xml.matchAll(/<a:t>(.*?)<\/a:t>/g)].map(m => m[1]);
    expect(texts.slice(0, 2)).toEqual(['PRIMEIRO', 'SEGUNDO']);
    expect(texts.slice(-3)).toEqual(scene.elements.filter(e => e.locked).map(e => e.text));
    expect(xml.indexOf('<a:t>Internal (C2)</a:t>')).toBeGreaterThan(xml.indexOf('<a:t>SEGUNDO</a:t>'));
  });

  it.each(['cover', 'overview', 'component:alpha'])('regenera proveniência protegida de %s acima até de objetos novos marcados locked', async slideId => {
    const plan = fixture(), base = defaultSlideScene(plan, slideId), protectedElements = base.elements.filter(e => e.locked);
    const blocker: SlideElement = { id: 'locked-user-layer', locked: true, type: 'text', x: 0, y: 0, w: 960, h: 540, text: 'Camada do usuário' };
    edit(plan, slideId, { elements: [...protectedElements.map(e => ({ ...e, text: 'Proveniência falsa', x: 0, y: 0 })), blocker],
      removedIds: protectedElements.map(e => e.id), order: [...protectedElements.map(e => e.id), blocker.id] });
    plan.version = 9; plan.classification = 'C3'; plan.document.meta.responsible = 'Responsável atual';
    const current = defaultSlideScene(plan, slideId).elements.filter(e => e.locked);
    const { slides } = await unpack(createPresentationBytes(plan, slideId.startsWith('component:') ? 'alpha' : undefined));
    const xml = slides[slideId === 'overview' ? 1 : 0];
    expect(xml).not.toContain('Proveniência falsa'); expect(xml).toContain('(C3)');
    expect(xml).toContain('Responsável atual'); expect(xml).toContain('Versão 9');
    for (const e of current) {
      const shape = textShape(xml, e.text!);
      expect(shape).toContain(geometry(e));
      expect(xml.indexOf(shape)).toBeGreaterThan(xml.indexOf(textShape(xml, 'Camada do usuário')));
    }
  });

  it('mantém formas sem preenchimento transparentes e imagem retangular proporcional na caixa rotacionada', async () => {
    const plan = fixture(), shape: SlideElement = { id: 'outline', type: 'shape', shape: 'rect', x: 20, y: 20, w: 100, h: 100, stroke: '#123456' };
    const image: SlideElement = { id: 'jpeg', type: 'image', x: 100, y: 100, w: 100, h: 100, src: template.background, rotation: 90 };
    edit(plan, 'cover', { elements: [shape, image] });
    const xml = (await unpack(createPresentationBytes(plan))).slides[0];
    const outline = shapes(xml).find(s => s.includes(geometry(shape)))!;
    expect(outline).toContain('<a:noFill/>');
    const pic = xml.match(/<p:pic>[\s\S]*?<\/p:pic>/g)!.find(p => p.includes('rot="5400000"'))!;
    expect(pic).toContain(geometry({ x: 100, y: 121.875, w: 100, h: 56.25 }));
  });

  it('mantém células e grade nativas na geometria modificada, com fontes e cores da cena', async () => {
    const plan = fixture(), table = { ...element(plan, 'overview', 'overview-next-steps'),
      x: 80.5, y: 330.25, w: 700.5, h: 155.75, rows: [['AÇÃO', 'Líder'], ['Texto <QA>\nLinha 2', 'Maria'], ['Última', 'João']],
      size: 15, font: 'Arial', color: '#112233', fill: '#AABBCC', stroke: '#445566', italic: true, align: 'r' as const };
    edit(plan, 'overview', { elements: [table] });
    const xml = (await unpack(createPresentationBytes(plan))).slides[1];
    const group = groups(xml).find(s => s.includes('<a:tbl>'))!;
    expect(group).toContain(geometry(table)); expect(group.match(/<a:tc>/g)).toHaveLength(6);
    expect(group.match(/<a:tr /g)).toHaveLength(3); expect(group.match(/<a:gridCol /g)).toHaveLength(2);
    expect(group).toContain('Texto &lt;QA&gt;'); expect(group).toContain('Linha 2');
    expect(group).toContain('sz="1500"'); expect(group).toContain('typeface="Arial"');
    for (const color of ['112233', 'AABBCC', '445566']) expect(group).toContain(`val="${color}"`);
    const lines = shapes(group).filter(s => s.includes('prst="line"'));
    expect(lines).toHaveLength(7);
    for (let row = 0; row <= 3; row++) expect(lines[row]).toContain(geometry({ ...table, y: table.y + table.h * row / 3, h: 0 }));
    for (let col = 0; col <= 2; col++) expect(lines[4 + col]).toContain(geometry({ ...table, x: table.x + table.w * col / 2, w: 0 }));
  });

  it.each([-1, 0, 1, 2])('usa nível %s e posição/tamanho personalizados para o semáforo', async level => {
    const plan = fixture(), status = { ...element(plan, 'component:alpha', 'section-schedule-status'), x: 500.5, y: 90, w: 180, h: 50, level };
    edit(plan, 'component:alpha', { elements: [status] });
    const xml = (await unpack(createPresentationBytes(plan, 'alpha'))).slides[0];
    const group = groups(xml).find(s => s.includes(geometry(status)))!, circles = shapes(group).filter(s => s.includes('prst="ellipse"'));
    expect(circles).toHaveLength(3);
    circles.forEach((circle, i) => {
      expect(circle).toContain(`val="${i === level ? ['00B050', 'FFFF00', 'FF0000'][i] : 'FFFFFF'}"`);
      expect(circle).toContain(geometry({ x: 543 + i * 35, y: 116.25, w: 25, h: 25 }));
    });
  });

  it.each(['overview', 'component:alpha'])('exporta DL completo como grupo editável na geometria de %s', async slideId => {
    const plan = fixture(), id = slideId === 'overview' ? 'overview-timeline' : 'section-schedule-timeline';
    const activity = plan.document.activities.find(item => item.componentId === 'alpha')!;
    activity.icons = [{ id: 'alpha-icon', kind: 'star', when: activity.start }];
    const timeline = { ...element(plan, slideId, id), x: 60.5, y: 100.25, w: 800.5, h: 200.75 };
    edit(plan, slideId, { elements: [timeline] });
    const xml = (await unpack(createPresentationBytes(plan, slideId === 'overview' ? undefined : 'alpha'))).slides[slideId === 'overview' ? 1 : 0];
    const dl = slideId === 'overview' ? buildStudioDisplayList(plan) : reportTimelineDisplayList(plan, 'alpha');
    const bounds = slideId === 'overview' ? timeline : fitPresentationGraphic(timeline, dl);
    const group = groups(xml).find(s => s.includes(geometry(bounds)))!;
    expect(group).toContain('<a:chOff'); expect(group).toContain('<a:custGeom>');
    expect(shapes(group)).toHaveLength(dl.prims.filter((p: any) => p.k !== 'img').length);
    for (const p of dl.prims) if (p.k === 'text') expect(group).toContain(`<a:t>${p.s}</a:t>`);
    expect(group).toContain('ALPHA');
    if (slideId === 'overview') expect(group).toContain('BETA');
    else {
      expect(xml).not.toContain('BETA');
      expect(group).toContain('wrap="none" lIns="0" tIns="0" rIns="0" bIns="0"');
      expect(group).not.toContain('<a:normAutofit/>');
    }
    const ids = [...xml.matchAll(/<p:cNvPr id="(\d+)"/g)].map(m => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(['beta', undefined])('rejeita cronograma de componente estrangeiro/ausente (%s)', componentId => {
    const plan = fixture();
    edit(plan, 'component:alpha', { elements: [{ ...element(plan, 'component:alpha', 'section-schedule-timeline'), componentId }] });
    expect(() => createPresentationBytes(plan, 'alpha')).toThrow('componente deste slide');
  });

  it.each(['cover', 'overview'])('rejeita cronograma de componente no slide %s', slideId => {
    const plan = fixture();
    edit(plan, slideId, { elements: [{ id: 'foreign', type: 'timeline', x: 50, y: 50, w: 500, h: 200, componentId: 'beta' }] });
    expect(() => createPresentationBytes(plan)).toThrow('somente no overview');
  });

  it.each(['timeline', 'table', 'status'] as const)('rejeita rotação não suportada em %s', type => {
    const plan = fixture();
    const slideId = type === 'status' ? 'component:alpha' : 'overview';
    const id = type === 'status' ? 'section-schedule-status' : type === 'table' ? 'overview-next-steps' : 'overview-timeline';
    edit(plan, slideId, { elements: [{ ...element(plan, slideId, id), rotation: 10 }] });
    expect(() => createPresentationBytes(plan)).toThrow('não permitem rotação');
  });

  it('usa fontes atuais autorizadas em objetos não sobrescritos', async () => {
    const plan = fixture(), report = defaultReport('alpha'); report.sections[1].riskIds = ['risk'];
    plan.document.presentation = { reports: [report] }; edit(plan, 'component:alpha', { background: '#EEEEEE' });
    const risk: Risk = { id: 'risk', planId: plan.id, title: 'Risco atual', description: 'Evidência', ownerId: 'qa', severity: 'high', status: 'open', dueDate: '', action: '' };
    const xml = (await unpack(createPresentationBytes(plan, 'alpha', { risks: [risk, { ...risk, planId: 'foreign', title: 'SEGREDO' }] }))).slides[0];
    expect(xml).toContain('Risco atual'); expect(xml).not.toContain('SEGREDO');
  });

  it('continua síncrono e sem side effects ao resolver personalização esparsa', async () => {
    const plan = fixture(), base = defaultSlideScene(plan, 'cover');
    plan.document.presentation = saveSlideScene({ reports: [] }, base,
      { ...base, elements: base.elements.map(e => e.id === 'cover-title' ? { ...e, text: 'Título salvo' } : e) });
    expect(plan.document.presentation.slideEdits![0].elements).toHaveLength(1);
    const snapshot = structuredClone(plan); freeze(plan);
    const bytes = createPresentationBytes(plan);
    expect(bytes).toBeInstanceOf(Uint8Array); expect(plan).toEqual(snapshot);
    expect((await unpack(bytes)).slides[0]).toContain('Título salvo');
  });
});
