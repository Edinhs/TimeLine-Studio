import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { demoSeed } from '../fixtures/demo-seed';
import { defaultSlideScene, resolveSlideScene, saveSlideScene } from '../../shared/slide-scene';
import { slideEditsSchema, validSlideImage } from '../../shared/slide-validation';
import type { SlideElement, SlideScene } from '../../shared/slide-types';
import { slideBoxLayer } from '../../shared/opr';
import {
  SlideCanvas, SlideEditor, changeSlideElement, deleteSlideElement, duplicateSlideBox, duplicateSlideElement,
  layerSlideElement, alignSlideElement, changeSlideCell, slideGeometry, slideBoxPointerGeometry, slidePointerGeometry,
  slideHistory, slideImageError, SLIDE_IMAGE_MAX_BYTES, type SlideHistory,
  replaceSlideImage, reorderSlideLayers, setSlideLayerVisibility, slideKeyMovement, slideUploadIsCurrent,
} from '../../web/slide-editor';

const plan = () => structuredClone(demoSeed().plans.find(item => item.document.components.length > 1)!);
const text = (patch: Partial<SlideElement> = {}): SlideElement => ({ id: 'text', type: 'text', x: 100, y: 80, w: 200, h: 60, text: 'Texto inicial', ...patch });
const fixture = (): SlideScene => ({ id: 'overview', background: '#FFFFFF', elements: [
  text(), { id: 'table', type: 'table', x: 40, y: 240, w: 400, h: 100, rows: [['Etapa', 'Responsável'], ['Validação', 'Ana']] },
  { id: 'status', type: 'status', x: 450, y: 240, w: 90, h: 30, level: -1, label: 'RISK' },
  text({ id: 'classification', x: 600, y: 500, w: 300, h: 20, text: 'Internal (C2)', locked: true }),
] });
const history = (scene = fixture()): SlideHistory => ({ present: scene, past: [], future: [] });
const schemaAccepts = (scene: SlideScene) => slideEditsSchema.safeParse([{ slideId: scene.id, elements: scene.elements, removedIds: [], order: scene.elements.map(item => item.id) }]).success;

describe('geometria e operações locais do editor visual', () => {
  it('duplica as camadas da caixa com novos identificadores e conserva o grupo ao reabrir', () => {
    const source = plan();
    const base = defaultSlideScene(source, 'component:' + source.document.components[0].id);
    const members = base.elements.filter(item => slideBoxLayer(item.id)?.id === 'schedule');
    const copy = duplicateSlideBox(base, 'section-schedule-box', 'test')!;
    const contents = copy.scene.elements.filter(item => slideBoxLayer(item.id)?.id === 'user-group-test');
    expect(contents).toHaveLength(members.length);
    expect(contents.find(item => item.type === 'status')).toMatchObject({ level: members.find(item => item.type === 'status')?.level });
    const dx = contents[0].x - members[0].x, dy = contents[0].y - members[0].y;
    contents.forEach((item, index) => expect(item).toEqual({
      ...members[index], id: 'user-group-test-' + slideBoxLayer(members[index].id)?.part,
      x: members[index].x + dx, y: members[index].y + dy,
    }));
    const saved = saveSlideScene({ reports: [] }, base, copy.scene);
    expect(slideEditsSchema.safeParse(saved.slideEdits).success).toBe(true);
    const reopened = resolveSlideScene(base, saved);
    expect(reopened.elements.filter(item => slideBoxLayer(item.id)?.id === 'user-group-test')).toEqual(contents);
    expect(duplicateSlideBox(reopened, copy.frameId, 'again')?.frameId).toBe('user-group-again-box');
    expect(duplicateSlideBox(reopened, copy.frameId, 'test')).toBeUndefined();
  });
  it('move e redimensiona o fundo, o texto e o semáforo com a mesma transformação', () => {
    const members: SlideElement[] = [
      { id: 'section-box-box', type: 'shape', shape: 'rect', x: 100, y: 80, w: 200, h: 100 },
      text({ id: 'section-box-title', x: 110, y: 90, w: 100, h: 20, size: 12 }),
      { id: 'section-box-status', type: 'status', x: 220, y: 90, w: 70, h: 20, level: 1 },
    ];
    const rect = { width: 480, height: 270 };
    expect(slideBoxPointerGeometry(members, 10, -5, rect)).toEqual(members.map(item => ({ ...item, x: item.x + 20, y: item.y - 10 })));
    const scaled = slideBoxPointerGeometry(members, 50, 25, rect, 'se');
    expect(scaled[0]).toMatchObject({ x: 100, y: 80, w: 300, h: 150 });
    expect(scaled[1]).toMatchObject({ x: 115, y: 95, w: 150, h: 30, size: 18 });
    expect(scaled[2]).toMatchObject({ x: 280, y: 95, w: 105, h: 30, level: 1 });
    const clipped = slideBoxPointerGeometry(members, -1000, -1000, rect, 'nw');
    expect(clipped[0].x + clipped[0].w).toBe(300);
    expect(clipped[0].y + clipped[0].h).toBe(180);
    expect(schemaAccepts({ ...fixture(), elements: clipped })).toBe(true);
  });
  it('salva a ordem e a visibilidade sem copiar o conteúdo automático do objeto', () => {
    const base = fixture();
    const ordered = reorderSlideLayers(base, ['text', 'status', 'table']);
    const hidden = setSlideLayerVisibility(ordered, 'text', false);
    expect(reorderSlideLayers(hidden, ['text', 'text', 'table'])).toBe(hidden);
    expect(setSlideLayerVisibility(hidden, 'classification', false)).toBe(hidden);
    const saved = saveSlideScene({ reports: [] }, base, hidden);
    expect(saved.slideEdits?.[0]).toMatchObject({
      order: ['table', 'status', 'text', 'classification'], hiddenIds: ['text'], elements: [],
    });
    expect(slideEditsSchema.safeParse(saved.slideEdits).success).toBe(true);
    const reloaded = resolveSlideScene(base, saved);
    const html = renderToStaticMarkup(createElement(SlideCanvas, { plan: plan(), scene: reloaded, editing: false }));
    expect(html).not.toContain('data-slide-object="text"');
    expect(html).toContain('data-slide-object="classification"');
    const shown = setSlideLayerVisibility(reloaded, 'text', true);
    expect(saveSlideScene(saved, base, shown).slideEdits?.[0]?.hiddenIds).toBeUndefined();
    expect(shown.elements.map(item => item.id)).toEqual(['table', 'status', 'text', 'classification']);
  });

  it('escala movimento pelo retângulo efetivo em 50%, 100%, 150% e escala desigual', () => {
    for (const scale of [.5, 1, 1.5]) expect(slidePointerGeometry(text(), 12 * scale, -6 * scale, { width: 960 * scale, height: 540 * scale })).toMatchObject({ x: 112, y: 74, w: 200, h: 60 });
    expect(slidePointerGeometry(text(), 10, 10, { width: 480, height: 180 })).toMatchObject({ x: 120, y: 110 });
  });

  it('redimensiona os quatro cantos mantendo o canto oposto fixo', () => {
    const rect = { width: 480, height: 270 };
    expect(slidePointerGeometry(text(), 10, 5, rect, 'se')).toMatchObject({ x: 100, y: 80, w: 220, h: 70 });
    expect(slidePointerGeometry(text(), 10, 5, rect, 'nw')).toMatchObject({ x: 120, y: 90, w: 180, h: 50 });
    expect(slidePointerGeometry(text(), 10, 5, rect, 'ne')).toMatchObject({ x: 100, y: 90, w: 220, h: 50 });
    expect(slidePointerGeometry(text(), 10, 5, rect, 'sw')).toMatchObject({ x: 120, y: 80, w: 180, h: 70 });
  });

  it('converte resize de objeto rotacionado para eixos locais', () => {
    const element = text({ x: 200, y: 200, w: 200, h: 100, rotation: 90 });
    const result = slidePointerGeometry(element, 0, 40, { width: 960, height: 540 }, 'se');
    expect(result.w).toBeCloseTo(240); expect(result.h).toBeCloseTo(100);
    expect(result.x).toBeCloseTo(180); expect(result.y).toBeCloseTo(220);
    expect(result.rotation).toBe(90);
  });

  it('mantém os limites do documento mesmo com movimento/resize extremo', () => {
    expect(slidePointerGeometry(text(), -10000, 10000, { width: 960, height: 540 })).toMatchObject({ x: 0, y: 480, w: 200, h: 60 });
    const grown = slidePointerGeometry(text(), 10000, 10000, { width: 960, height: 540 }, 'se');
    expect(grown).toMatchObject({ x: 0, y: 0, w: 960, h: 540 });
    const small = slidePointerGeometry(text(), -10000, -10000, { width: 960, height: 540 }, 'se');
    expect(small.w).toBe(1); expect(small.h).toBe(1);
    expect(schemaAccepts({ ...fixture(), elements: [grown, { ...small, id: 'small' }] })).toBe(true);
  });

  it('setas movem um pixel lógico ou dez com Shift, sem acionar teclas de texto', () => {
    expect(slideKeyMovement('ArrowLeft')).toEqual({ dx: -1, dy: 0 });
    expect(slideKeyMovement('ArrowRight', true)).toEqual({ dx: 10, dy: 0 });
    expect(slideKeyMovement('ArrowUp')).toEqual({ dx: 0, dy: -1 });
    expect(slideKeyMovement('ArrowDown', true)).toEqual({ dx: 0, dy: 10 });
    expect(slideKeyMovement('z')).toBeUndefined(); expect(slideKeyMovement('Enter')).toBeUndefined();
  });

  it('ignora valores não finitos e retângulos inválidos sem contaminar o objeto', () => {
    const original = text();
    for (const rect of [{ width: 0, height: 540 }, { width: NaN, height: 540 }, { width: 960, height: -1 }]) expect(slidePointerGeometry(original, 10, 10, rect)).toBe(original);
    expect(slideGeometry(original, { x: NaN, y: Infinity, w: -Infinity, rotation: NaN })).toMatchObject({ x: 100, y: 80, w: 200, h: 60, rotation: 0 });
  });

  it('não registra clique sem movimento como operação de geometria', () => {
    const scene = fixture(), state = history(scene);
    const moved = slidePointerGeometry(scene.elements[0], 0, 0, { width: 960, height: 540 });
    expect(slideHistory(state, { type: 'commit', scene: changeSlideElement(scene, 'text', moved) })).toBe(state);
    expect(scene.elements[0].rotation).toBeUndefined();
  });

  it('aplica limites tipográficos normativos e bloqueia rotação dos grupos', () => {
    const scene = fixture();
    expect(changeSlideElement(scene, 'text', { size: 1 }).elements[0].size).toBe(6);
    expect(changeSlideElement(scene, 'text', { size: 300 }).elements[0].size).toBe(160);
    expect(changeSlideElement(scene, 'text', { size: NaN, font: 'Fonte<script>' }).elements[0]).toMatchObject({ text: 'Texto inicial' });
    expect(changeSlideElement(scene, 'text', { font: 'A'.repeat(41) }).elements[0].font).toBeUndefined();
    expect(changeSlideElement(scene, 'text', { font: 'Segoe UI', rotation: 999 }).elements[0]).toMatchObject({ font: 'Segoe UI', rotation: 360 });
    for (const type of ['table', 'timeline', 'status'] as const) expect(slideGeometry({ ...scene.elements[1], type }, { rotation: 30 }).rotation).toBeUndefined();
    expect(schemaAccepts(changeSlideElement(scene, 'table', { rotation: 100 }))).toBe(true);
    expect(changeSlideElement(scene, 'text', { text: 'a'.repeat(16000) }).elements[0].text).toHaveLength(15000);
  });

  it('protege metadados em todas as operações e ignora IDs inexistentes', () => {
    const scene = fixture(), before = structuredClone(scene);
    for (const id of ['classification', 'missing']) {
      expect(changeSlideElement(scene, id, { x: 1, locked: false, text: 'Alterado' })).toBe(scene);
      expect(deleteSlideElement(scene, id)).toBe(scene);
      expect(duplicateSlideElement(scene, id, 'copy')).toBe(scene);
      expect(layerSlideElement(scene, id, 'front')).toBe(scene);
      expect(alignSlideElement(scene, id, 'center')).toBe(scene);
    }
    expect(scene).toEqual(before);
  });

  it('altera somente o objeto selecionado mantendo identificadores e tipos', () => {
    const scene = fixture(), before = structuredClone(scene);
    const result = changeSlideElement(scene, 'text', { id: 'forged', type: 'image', x: 950, y: 535 });
    expect(result.elements[0]).toMatchObject({ id: 'text', type: 'text', x: 760, y: 480 });
    expect(result.elements[1]).toBe(scene.elements[1]); expect(scene).toEqual(before);
  });

  it('duplica com ID único, offset, cópia profunda e limite de 200 objetos', () => {
    const scene = fixture(), result = duplicateSlideElement(scene, 'table', 'copy');
    const copy = result.elements.find(item => item.id === 'copy')!;
    expect(copy).toMatchObject({ x: 56, y: 256, type: 'table' });
    copy.rows![1][0] = 'Outra etapa'; expect(scene.elements[1].rows![1][0]).toBe('Validação');
    expect(result.elements.at(-1)?.id).toBe('classification');
    expect(duplicateSlideElement(scene, 'text', 'text')).toBe(scene);
    const full = { ...scene, elements: Array.from({ length: 200 }, (_, i) => text({ id: String(i) })) };
    expect(duplicateSlideElement(full, '0', 'copy')).toBe(full);
    expect(deleteSlideElement(scene, 'text').elements.map(item => item.id)).toEqual(['table', 'status', 'classification']);
  });

  it('organiza camadas mantendo classificação acima dos objetos livres', () => {
    const scene = fixture();
    expect(layerSlideElement(scene, 'text', 'front').elements.map(item => item.id)).toEqual(['table', 'status', 'text', 'classification']);
    expect(layerSlideElement(scene, 'status', 'back').elements.map(item => item.id)).toEqual(['status', 'text', 'table', 'classification']);
    expect(scene.elements.map(item => item.id)).toEqual(['text', 'table', 'status', 'classification']);
  });

  it('alinha às seis referências da página sem modificar tamanho ou texto', () => {
    const scene = fixture();
    const expected = { left: { x: 0 }, center: { x: 380 }, right: { x: 760 }, top: { y: 0 }, middle: { y: 240 }, bottom: { y: 480 } };
    for (const alignment of Object.keys(expected) as (keyof typeof expected)[]) expect(alignSlideElement(scene, 'text', alignment).elements[0]).toMatchObject({ ...expected[alignment], text: 'Texto inicial', w: 200, h: 60 });
  });

  it('edita células isoladas até 3000 caracteres e preserva o esquema da tabela', () => {
    const scene = fixture(), result = changeSlideCell(scene, 'table', 1, 0, 'x'.repeat(3500));
    expect(result.elements[1].rows![1][0]).toHaveLength(3000);
    expect(result.elements[1].rows![1][1]).toBe('Ana'); expect(result.elements[1].rows![0]).toEqual(['Etapa', 'Responsável']);
    expect(scene.elements[1].rows![1][0]).toBe('Validação'); expect(schemaAccepts(result)).toBe(true);
    expect(changeSlideCell(scene, 'text', 0, 0, 'Outro')).toBe(scene);
    expect(changeSlideCell(scene, 'table', 99, 0, 'Outro')).toBe(scene);
    const locked = { ...scene, elements: scene.elements.map(item => item.id === 'table' ? { ...item, locked: true } : item) };
    expect(changeSlideCell(locked, 'table', 1, 0, 'Outro')).toBe(locked);
  });

  it('envia uma cena completa e permite ao main persistir apenas objetos alterados', () => {
    const p = plan(), before = structuredClone(p), base = defaultSlideScene(p, 'cover');
    const result = changeSlideElement(base, 'cover-title', { text: 'Título personalizado' });
    const saved = saveSlideScene({ reports: [] }, base, result);
    expect(result.elements).toHaveLength(base.elements.length);
    expect(saved.slideEdits![0].elements.map(item => item.id)).toEqual(['cover-title']);
    p.document.components.push({ id: 'added', name: 'Novo componente', order: 50 });
    const refreshed = resolveSlideScene(defaultSlideScene(p, 'cover'), saved);
    expect(refreshed.elements.find(item => item.id === 'cover-title')?.text).toBe('Título personalizado');
    expect(refreshed.elements.find(item => item.id === 'cover-subtitle')?.text).toBe(p.document.meta.responsible);
    expect(before.document.presentation).toEqual(p.document.presentation);
  });
});

describe('histórico de operações comprometidas', () => {
  it('mantém 50 passos, descarta redo após novo commit e ignora cenas idênticas', () => {
    let state = history();
    for (let i = 1; i <= 75; i++) state = slideHistory(state, { type: 'commit', scene: changeSlideElement(state.present, 'text', { text: `Versão ${i}` }) });
    expect(state.past).toHaveLength(50);
    const latest = state.present;
    state = slideHistory(state, { type: 'undo' }); expect(state.present.elements[0].text).toBe('Versão 74');
    state = slideHistory(state, { type: 'redo' }); expect(state.present).toBe(latest);
    expect(slideHistory(state, { type: 'commit', scene: structuredClone(latest) })).toBe(state);
    state = slideHistory(state, { type: 'undo' });
    state = slideHistory(state, { type: 'commit', scene: changeSlideElement(state.present, 'text', { text: 'Nova direção' }) });
    expect(state.future).toHaveLength(0); expect(slideHistory(state, { type: 'redo' })).toBe(state);
  });

  it('os previews de um gesto não entram no histórico; somente o fim conta', () => {
    const scene = fixture(), state = history(scene);
    for (let i = 1; i < 100; i++) slidePointerGeometry(scene.elements[0], i, i, { width: 480, height: 270 });
    expect(state.past).toHaveLength(0);
    const final = changeSlideElement(scene, 'text', slidePointerGeometry(scene.elements[0], 100, 100, { width: 480, height: 270 }));
    const committed = slideHistory(state, { type: 'commit', scene: final });
    expect(committed.past).toHaveLength(1); expect(slideHistory(committed, { type: 'undo' }).present).toBe(scene);
  });

  it('restaurar a cena recebida do main mantém a personalização recuperável', () => {
    const p = plan(), base = defaultSlideScene(p, 'cover'), modified = changeSlideElement(base, 'cover-title', { text: 'Minha capa' });
    const reset = slideHistory(history(modified), { type: 'commit', scene: base });
    expect(reset.present).toBe(base); expect(slideHistory(reset, { type: 'undo' }).present).toBe(modified);
    expect(slideHistory(slideHistory(reset, { type: 'undo' }), { type: 'redo' }).present).toBe(base);
    expect(slideHistory(history(), { type: 'undo' }).past).toEqual([]);
  });
});

describe('mídia e renderização SSR sem DOM', () => {
  it('substitui imagem de marca ou local preservando geometria, ID e rotação', () => {
    const scene: SlideScene = { id: 'cover', background: '#FFFFFF', elements: [{ id: 'image', type: 'image', asset: 'wordmark', x: 10, y: 20, w: 150, h: 40, rotation: 10 }] };
    const source = 'data:image/png;base64,iVBORw0KGgo=';
    const result = replaceSlideImage(scene, 'image', source, 'Novo logo');
    expect(result.elements[0]).toMatchObject({ id: 'image', type: 'image', src: source, label: 'Novo logo', x: 10, y: 20, w: 150, h: 40, rotation: 10 });
    expect(result.elements[0].asset).toBeUndefined(); expect(scene.elements[0].asset).toBe('wordmark'); expect(schemaAccepts(result)).toBe(true);
    expect(replaceSlideImage(result, 'image', source, 'Local atualizado').elements[0].label).toBe('Local atualizado');
    expect(replaceSlideImage(scene, 'image', 'https://example.com/logo.png', 'Remoto')).toBe(scene);
    expect(replaceSlideImage(fixture(), 'text', source, 'Texto')).toEqual(fixture());
    const locked = { ...scene, elements: [{ ...scene.elements[0], locked: true }] };
    expect(replaceSlideImage(locked, 'image', source, 'Outra')).toBe(locked);
  });

  it('descarta uploads após navegação, perda de reserva, novo upload ou outra operação', () => {
    const original = { key: 'plan-a:cover:1', editing: true, generation: 5, request: 1 };
    expect(slideUploadIsCurrent(original, { ...original })).toBe(true);
    for (const patch of [{ key: 'plan-b:cover:1' }, { key: 'plan-a:overview:1' }, { key: 'plan-a:cover:2' }, { editing: false }, { generation: 6 }, { request: 2 }]) expect(slideUploadIsCurrent(original, { ...original, ...patch })).toBe(false);
    const reReserved = { ...original, generation: 7 };
    expect(slideUploadIsCurrent(original, reReserved)).toBe(false);
  });

  it('valida tamanho, MIME e assinatura real da imagem antes da decodificação', () => {
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), jpeg = new Uint8Array([255, 216, 255, 1]);
    expect(slideImageError({ type: 'image/png', size: SLIDE_IMAGE_MAX_BYTES }, png)).toBeUndefined();
    expect(slideImageError({ type: 'image/jpeg', size: 10 }, jpeg)).toBeUndefined();
    for (const file of [{ type: 'image/svg+xml', size: 10 }, { type: 'image/png', size: 0 }, { type: 'image/jpeg', size: SLIDE_IMAGE_MAX_BYTES + 1 }]) expect(slideImageError(file)).toBeTruthy();
    expect(slideImageError({ type: 'image/png', size: 10 }, jpeg)).toBeTruthy();
    expect(slideImageError({ type: 'image/jpeg', size: 10 }, png)).toBeTruthy();
    expect(validSlideImage('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(validSlideImage('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
  });

  it('renderiza os recursos e metadados da cena padrão sem callbacks ou mutação', () => {
    const p = plan(), before = structuredClone(p), scene = defaultSlideScene(p, 'cover'), callback = vi.fn();
    const html = renderToStaticMarkup(createElement(SlideCanvas, { plan: p, scene, editing: false, onChange: callback }));
    expect(html).toContain('cover-background.jpeg'); expect(html).toContain('stellantis-white.png');
    expect(html).toContain('width:960px;height:540px'); expect(html).toContain('data-locked="true"');
    expect(html).not.toContain('is-selectable'); expect(html).not.toContain('<textarea');
    expect(callback).not.toHaveBeenCalled(); expect(p).toEqual(before);
  });

  it('renderiza posição, rotação e formatação do texto personalizado', () => {
    const scene: SlideScene = { id: 'cover', background: '#ABCDEF', elements: [text({ x: 23, y: 47, rotation: 15, size: 35, font: 'Georgia', color: '#123456', bold: true, italic: true, underline: true, align: 'ctr' })] };
    const html = renderToStaticMarkup(createElement(SlideCanvas, { plan: plan(), scene, editing: false }));
    for (const style of ['left:23px', 'top:47px', 'rotate(15deg)', 'font-family:Georgia', 'font-size:35px', 'font-weight:700', 'font-style:italic', 'text-decoration:underline', 'text-align:center', 'background:#ABCDEF']) expect(html).toContain(style);
  });

  it('escapa texto e células, sem HTML editável ou conteúdo colado executável', () => {
    const scene = fixture(); scene.elements[0].text = '<script>alert("x")</script>'; scene.elements[1].rows![1][0] = '<img src=x onerror=alert(1)>';
    const html = renderToStaticMarkup(createElement(SlideCanvas, { plan: plan(), scene, editing: true, onChange: vi.fn() }));
    expect(html).toContain('&lt;script&gt;'); expect(html).toContain('&lt;img src=x');
    expect(html).not.toContain('<script>'); expect(html).not.toContain('contenteditable'); expect(html).not.toContain('contentEditable');
  });

  it('mantém objetos protegidos fora da seleção/foco enquanto textos livres são acessíveis', () => {
    const html = renderToStaticMarkup(createElement(SlideCanvas, { plan: plan(), scene: fixture(), editing: true, onChange: vi.fn() }));
    const protectedTag = html.match(/<div[^>]*data-slide-object="classification"[^>]*>/)![0];
    expect(protectedTag).toContain('data-locked="true"'); expect(protectedTag).not.toContain('tabindex'); expect(protectedTag).not.toContain('role="button"');
    expect(html).toContain('aria-label="Texto: Texto inicial"'); expect(html).toContain('aria-pressed="false"');
  });

  it('renderiza tabela e os quatro níveis do semáforo com as cores da exportação', () => {
    for (const level of [-1, 0, 1, 2]) {
      const scene = fixture(); scene.elements[2].level = level;
      const html = renderToStaticMarkup(createElement(SlideCanvas, { plan: plan(), scene, editing: false }));
      expect(html).toContain('<table'); expect(html).toContain('Validação'); expect(html).toContain('Ana');
      const status = html.slice(html.indexOf('class="slide-object-status"'));
      if (level < 0) { expect(status).not.toContain('#00B050'); expect(status).not.toContain('#FFFF00'); expect(status).not.toContain('#FF0000'); }
      else expect(status).toContain(['#00B050', '#FFFF00', '#FF0000'][level]);
      expect(status).toContain('#FFFFFF');
    }
  });

  it('renderiza as quatro formas como objetos nativos e mídia pela fonte local', () => {
    const scene: SlideScene = { id: 'cover', background: '#FFFFFF', elements: [
      ...(['rect', 'roundRect', 'ellipse', 'line'] as const).map((shape, index): SlideElement => ({ id: shape, type: 'shape', shape, x: 10 + index * 100, y: 100, w: 90, h: 90, fill: '#DDE6FA', stroke: '#243782' })),
      { id: 'image', type: 'image', x: 10, y: 200, w: 100, h: 100, src: 'data:image/png;base64,iVBORw0KGgo=', label: 'Imagem local' },
    ] };
    const html = renderToStaticMarkup(createElement(SlideCanvas, { plan: plan(), scene, editing: false }));
    expect(html).toContain('<ellipse'); expect(html).toContain('<line'); expect(html).toContain('rx="10"'); expect(html).toContain('alt="Imagem local"');
    expect(html).toContain('src="data:image/png;base64,iVBORw0KGgo="');
  });

  it('renderiza cronograma de um componente sem vazar atividades de outro', () => {
    const p = plan(), [own, foreign] = p.document.components;
    const scene: SlideScene = { id: `component:${own.id}`, background: '#FFFFFF', elements: [{ id: 'schedule', type: 'timeline', componentId: own.id, x: 20, y: 20, w: 900, h: 450 }] };
    const ownActivity = p.document.activities.find(item => item.componentId === own.id)!;
    const foreignActivity = p.document.activities.find(item => item.componentId === foreign.id)!;
    ownActivity.name = 'Own QA'; foreignActivity.name = 'Foreign QA';
    const html = renderToStaticMarkup(createElement(SlideCanvas, { plan: p, scene, editing: false }));
    expect(html).toContain('<svg'); expect(html).toContain('Own QA'); expect(html).not.toContain('Foreign QA');
  });

  it('expõe ferramentas nomeadas e não chama ações durante SSR', () => {
    const change = vi.fn(), reset = vi.fn();
    const html = renderToStaticMarkup(createElement(SlideEditor, { plan: plan(), scene: fixture(), editing: true, onChange: change, onReset: reset }));
    for (const name of ['Editor visual de slides', 'Desfazer', 'Refazer', 'Inserir imagem local PNG ou JPEG', 'Inserir linha', 'Inserir retângulo', 'Inserir elipse', 'Inserir tabela', 'Nível de zoom', 'Seleção por área', 'Conectar dependências', 'Painel lateral']) expect(html).toContain(`aria-label="${name}"`);
    expect(html).toContain('aria-label="Ocultar painel lateral"');
    expect(html).not.toContain('Cor de fundo do slide');
    expect(html).not.toContain('role="tab"');
    expect(html).toContain('Linha pontilhada'); expect(html).toContain('Linha com seta'); expect(html).toContain('Restaurar slide');
    expect(html.match(/<button[^>]*aria-label="Protegido: Texto classification"[^>]*>/)?.[0]).toContain('disabled=""');
    expect(change).not.toHaveBeenCalled(); expect(reset).not.toHaveBeenCalled();
  });

  it('modo leitura desabilita mutações e omite seleção e edição inline', () => {
    const html = renderToStaticMarkup(createElement(SlideEditor, { plan: plan(), scene: fixture(), editing: false, onChange: vi.fn(), onReset: vi.fn() }));
    expect(html).toContain('Modo leitura');
    expect(html.match(/<button[^>]*aria-label="Selecionar: Texto text"[^>]*>/)?.[0]).toContain('disabled=""');
    expect(html.match(/<button[^>]*aria-label="Inserir retângulo"[^>]*>/)?.[0]).toContain('disabled=""');
    expect(html).not.toContain('is-selectable');
    const optional = renderToStaticMarkup(createElement(SlideCanvas, { plan: plan(), scene: fixture(), editing: true }));
    expect(optional).not.toContain('is-selectable');
  });
});
