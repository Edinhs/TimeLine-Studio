import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { demoSeed } from '../fixtures/demo-seed';
import { defaultReport } from '../../shared/opr';
import type { Plan, Risk } from '../../shared/types';
import { PresentationView, type PresentationViewProps } from '../../web/plan-presentation';
import { LanguageSelector } from '../../web/language-selector';

function fixture(): Plan {
  const plan = structuredClone(demoSeed().plans[0]);
  plan.id = 'report-ui-plan'; plan.name = 'Plano de demonstração de relatório';
  plan.document.components = [{ id: 'a', name: 'Componente Alpha', supplier: 'Fornecedor exemplo', order: 0 }, { id: 'b', name: 'Componente Beta', order: 1 }];
  plan.document.events = [{ id: 'gate', label: 'Marco comum', when: { kind: 'absolute', date: '2026-06-01' }, kind: 'milestone', lineColor: '#9F3F16' }];
  plan.document.activities = [
    { id: 'activity-a', componentId: 'a', name: 'Software exclusivo Alpha', status: 'concluded', lane: 0, start: { kind: 'absolute', date: '2026-01-01' }, end: { kind: 'absolute', date: '2026-02-01' }, markers: [], delays: [] },
    { id: 'activity-b', componentId: 'b', name: 'Software exclusivo Beta', status: 'delayed', lane: 0, start: { kind: 'absolute', date: '2026-01-01' }, end: { kind: 'absolute', date: '2026-03-01' }, markers: [], delays: [] },
  ];
  plan.document.meta.chartStart = '2026-01-01'; plan.document.meta.chartEnd = '2026-12-31';
  plan.document.annotations = []; plan.document.presentation = undefined;
  return plan;
}
const render = (plan: Plan, extra: Partial<PresentationViewProps> = {}) => renderToStaticMarkup(createElement(PresentationView, { plan, editing: false, update: vi.fn(), onExport: vi.fn(), ...extra }));

describe('Apresentação individual por componente', () => {
  it('gera automaticamente página de primeiro componente sem agregar atividades do vizinho', () => {
    const plan = fixture(), before = structuredClone(plan), html = render(plan);
    expect(html).toContain('One Page Report de Componente Alpha');
    expect(html).toContain('Software exclusivo Alpha');
    expect(html).not.toContain('Software exclusivo Beta');
    expect(html).toContain('Marco comum');
    expect(html).not.toContain('Componente da apresentação');
    expect(html).toMatch(/aria-current="step"[^>]*>[\s\S]*?<strong>Componente Alpha<\/strong>/);
    expect(html).toContain('<strong>Componente Beta</strong>');
    expect(html).toContain('Componente Alpha [Fornecedor exemplo] – Gestão do projeto');
    expect(html).toContain('Situação: Em dia');
    expect(plan).toEqual(before);
  });
  it('mostra sete cards como objetos editáveis, com fontes automáticas recolhidas', () => {
    const html = render(fixture(), { editing: true, languageSelector: createElement(LanguageSelector, { label: 'Idioma do plano', onChange: vi.fn() }) });
    for (const title of ['Development Schedule', 'Sourcing status', 'Mechanical Development', 'Software Development', 'Hardware Design', 'EHE Validation', 'Functional requirements']) expect(html).toContain(title);
    expect((html.match(/data-slide-object="section-[^"]+-box"/g) || []).length).toBe(7);
    expect(html).toContain('Editor visual de slides');
    expect(html).toContain('Configurar conteúdo automático');
    expect(html).toContain('Conteúdo gerado');
    expect(html).not.toMatch(/<details class="report-menu"[^>]*\sopen(?:=|\s|>)/);
    expect(html).toContain('Cor dos títulos');
    expect(html).toContain('Semáforo');
    expect(html).toContain('PNG ou JPEG (até 400 KB)');
    const toolbar = html.slice(html.indexOf('role="toolbar"'), html.indexOf('class="slide-report-controls"'));
    expect(toolbar).toContain('class="language-selector-icon"');
    expect(toolbar).toContain('aria-label="Idioma do plano"');
  });
  it('oferece navegação e exportação em consulta mas impede personalização sem reserva', () => {
    const update = vi.fn(), onExport = vi.fn(), html = render(fixture(), { update, onExport });
    expect(html).toContain('<fieldset disabled=""');
    expect(html).toContain('Reserve o plano em Editar');
    expect(html).toContain('Exportar componente');
    expect(html).toContain('Exportar apresentação');
    expect(update).not.toHaveBeenCalled(); expect(onExport).not.toHaveBeenCalled();
  });
  it('bloqueia exportação de rascunho e comunica a versão não salva', () => {
    const html = render(fixture(), { editing: true, dirty: true });
    expect(html).toContain('Salve a nova versão para exportar esta prévia atualizada.');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>[\s\S]*?Exportar componente/);
    expect(html).toMatch(/<button class="primary-button" disabled="">Exportar apresentação/);
    expect(html).toContain('Prévia não salva');
  });
  it('vazio orienta criar componentes sem erro nem página ou datas fictícias', () => {
    const plan = fixture(); plan.document.components = []; plan.document.activities = [];
    const html = render(plan);
    expect(html).toContain('Nenhum componente no plano');
    expect(html).toContain('Adicione um componente para gerar seu slide.');
    expect(html).not.toContain('class="report-page"');
    expect(html).not.toContain('Marco comum');
  });
  it('configurações individuais personalizadas não contaminam a página vizinha nem importam conteúdo global automaticamente', () => {
    const plan = fixture(), a = defaultReport('a'), b = defaultReport('b');
    a.title = 'Página Alpha personalizada'; a.sections[1].mode = 'manual'; a.sections[1].text = 'Informação específica Alpha'; a.sections[1].status = 'orange';
    b.title = 'Página Beta personalizada'; b.sections[1].mode = 'manual'; b.sections[1].text = 'Conteúdo privado Beta';
    plan.document.presentation = { accentColor: '#654321', fontScale: 1.1, includeCover: true, reports: [a, b] };
    plan.document.oprCards[0].text = 'Texto global anterior não selecionado';
    const html = render(plan, { editing: true });
    expect(html).toContain('Página Alpha personalizada');
    expect(html).toContain('Informação específica Alpha');
    expect(html).toContain('Situação: Atenção');
    expect(html).toContain('fill="#654321"');
    expect(html).toContain('<strong>Capa</strong><small>Capa Stellantis</small>');
    expect(html).not.toContain('Conteúdo privado Beta');
    expect(html).not.toContain('Texto global anterior não selecionado');
    expect(html).toContain('Copiar texto de card OPR anterior');
  });
  it('limita fontes editoriais ao plano autorizado e apresenta avisos de legibilidade', () => {
    const plan = fixture(), report = defaultReport('a');
    report.sections[1].mode = 'manual'; report.sections[1].text = 'Texto amplo '.repeat(150);
    plan.document.presentation = { reports: [report] };
    const risk = (id: string, planId: string, title: string): Risk => ({ id, planId, title, description: '', ownerId: 'owner', dueDate: '', status: 'open', severity: 'low', action: '' });
    const html = render(plan, { sources: { risks: [risk('available', plan.id, 'Risco deste plano'), risk('foreign', 'other', 'Risco de plano não autorizado')] } });
    expect(html).toContain('Risco deste plano');
    expect(html).not.toContain('Risco de plano não autorizado');
    expect(html).toContain('conteúdo extenso');
    expect(html).toContain('O texto completo permanece no editor.');
  });
});
