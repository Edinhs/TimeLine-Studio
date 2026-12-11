import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoSeed } from '../fixtures/demo-seed';
import { buildStudioDisplayList } from '../../lib/export';
import { PdpStudioEditor } from '../../web/studio/PdpStudioEditor';
import { ActivityIconEditorModal, ActivityIconsEditor } from '../../web/studio/StudioActivityAppearance';
import { StudioActivityQuickEdit } from '../../web/studio/StudioActivityQuickEdit';
import { StudioActivityToolbar } from '../../web/studio/StudioActivityToolbar';
import { StudioComponentQuickEdit, StudioComponentToolbar } from '../../web/studio/StudioComponentToolbar';
import { StudioMilestoneQuickEdit, StudioMilestoneToolbar } from '../../web/studio/StudioMilestoneToolbar';
import { canvasDoubleClickAction, StudioCanvas, StudioLegendFloatingActions } from '../../web/studio/StudioCanvas';
import { buildStudioRows } from '../../shared/studio-rows';
import { DEFAULT_ACTIVITY_TOOLS, type ActivityTool } from '../../web/studio/studio-activity-tools';
import { DEFAULT_COMPONENT_TOOLS } from '../../web/studio/studio-component-tools';
import { DEFAULT_MILESTONE_TOOLS } from '../../web/studio/studio-milestone-tools';
import { moveToolbarItem } from '../../web/toolbar-reorder';
import {
  ActivityEditorModal,
  CustomizeWorkspaceModal,
  LegendModal,
  MilestoneEditorModal,
  PlanCatalogModal,
} from '../../web/studio/StudioPopups';
import {
  clampStudioPrefs,
  contrastTextColor,
  DEFAULT_STUDIO_PREFS,
  loadStudioPrefs,
  saveStudioPrefs,
  STUDIO_WORKSPACE_PRESETS,
} from '../../web/studio/studio-prefs';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('interface do editor visual Configurações do PDP', () => {
  it('mantém a ordem de atalhos escolhida e permite uma barra sem atalhos fixados', () => {
    expect(DEFAULT_STUDIO_PREFS.activityToolbarItems).toEqual(DEFAULT_ACTIVITY_TOOLS);
    const { activityToolbarItems } = clampStudioPrefs({
      ...DEFAULT_STUDIO_PREFS, activityToolbarItems: ['markers', 'duration', 'markers'],
    });
    const html = renderToStaticMarkup(createElement(StudioActivityToolbar, {
      items: activityToolbarItems, locked: false, quickEdit: null, onAction: () => {}, onConfigure: () => {},
    }));
    expect(activityToolbarItems).toEqual(['markers', 'duration']);
    expect(html).toContain('aria-label="Mais ações da atividade"');
    expect(html).toContain('aria-label="Personalizar barra da atividade"');
    expect(html).toContain('data-toolbar-draggable=""');
    expect(html).toContain('data-toolbar-zone="bar"');
    expect(html).toContain('data-toolbar-zone="more"');
    expect(html.indexOf('aria-label="Marcadores"')).toBeLessThan(html.indexOf('aria-label="Duração (dias)"'));
    expect(clampStudioPrefs({ ...DEFAULT_STUDIO_PREFS, activityToolbarItems: [] }).activityToolbarItems).toEqual([]);
    expect(clampStudioPrefs({
      ...DEFAULT_STUDIO_PREFS,
      activityToolbarItems: ['edit', 'start', 'end', 'delayDate', 'delete'] as unknown as ActivityTool[],
    }).activityToolbarItems).toEqual(['edit', 'dates', 'delete']);

    const reordered = moveToolbarItem(activityToolbarItems, 'duration', 0);
    expect(reordered).toEqual(['duration', 'markers']);
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    });
    saveStudioPrefs({ ...DEFAULT_STUDIO_PREFS, activityToolbarItems: reordered });
    expect(loadStudioPrefs().activityToolbarItems).toEqual(['duration', 'markers']);

    const canvasPlan = structuredClone(demoSeed().plans[0]);
    const canvasAct = canvasPlan.document.activities[0];
    const canvasHtml = renderToStaticMarkup(createElement(StudioCanvas, {
      plan: canvasPlan,
      editable: true,
      activeTool: 'select',
      zoom: 1,
      selection: [{ kind: 'activity', id: canvasAct.id }],
      connectFromId: null,
      scrollTarget: null,
      onViewportChange: () => {},
      onCanvasSizeChange: () => {},
      onSelect: () => {},
      onPreviewPlan: () => {},
      onCommitPlan: () => {},
      onInsertAt: () => {},
      onConnectComplete: () => {},
      onStartConnectFrom: () => {},
      onDuplicateSelected: () => {},
      onDeleteSelected: () => {},
      onEditSelected: () => {},
      onAddSubordinate: () => {},
      onUpdateTableCell: () => {},
      onLockedLayerNotice: () => {},
      onSetTool: () => {},
      onUpdateActivity: () => {},
      onAddActivityAt: () => {},
    }));
    const barMatch = canvasHtml.match(/<rect[^>]*y="([0-9.]+)"[^>]*height="([0-9.]+)"[^>]*stroke="#2563EB"/);
    const toolbarMatch = canvasHtml.match(/class="studio-floating-actions"[^>]*style="[^"]*top:([0-9.]+)px/);
    expect(barMatch).not.toBeNull();
    expect(toolbarMatch).not.toBeNull();
    expect(Number(toolbarMatch![1])).toBeGreaterThan(Number(barMatch![1]) + Number(barMatch![2]));

    const expandedHtml = renderToStaticMarkup(createElement(StudioActivityToolbar, {
      items: ['markers', 'duration'], locked: false, quickEdit: 'duration', onAction: () => {}, onConfigure: () => {},
    }));
    expect(expandedHtml).toContain('aria-label="Duração (dias)"');
    expect(expandedHtml).toContain('aria-expanded="true"');

    const quickPlan = structuredClone(demoSeed().plans[0]);
    const quickAct = quickPlan.document.activities[0];
    for (const [field, expectedText] of [
      ['name', 'Nome da atividade'],
      ['status', 'Situação'],
      ['duration', 'Duração (dias)'],
      ['dates', 'Datas e atraso'],
      ['alignment', 'Alinhamento'],
      ['opacity', 'Opacidade'],
      ['textColor', 'Cor da fonte'],
      ['markers', 'Marcadores'],
      ['icons', 'Ícones da atividade'],
    ] as const) {
      const quickHtml = renderToStaticMarkup(createElement(StudioActivityQuickEdit, {
        field,
        plan: quickPlan,
        activity: quickAct,
        editable: true,
        onUpdate: () => {},
        onClose: () => {},
      }));
      expect(quickHtml).toContain(expectedText);
    }

    const datesQuickHtml = renderToStaticMarkup(createElement(StudioActivityQuickEdit, {
      field: 'dates',
      plan: quickPlan,
      activity: quickAct,
      editable: true,
      onUpdate: () => {},
      onClose: () => {},
    }));
    expect(datesQuickHtml).toContain('Datas e atraso');
    expect(datesQuickHtml).toContain('Início da atividade');
    expect(datesQuickHtml).toContain('Fim da atividade');
    expect(datesQuickHtml).toContain('Data de atraso');

    expect(DEFAULT_STUDIO_PREFS.componentToolbarItems).toEqual(DEFAULT_COMPONENT_TOOLS);
    const compToolbarHtml = renderToStaticMarkup(createElement(StudioComponentToolbar, {
      items: ['name', 'color'], locked: false, quickEdit: 'color', onAction: () => {}, onConfigure: () => {},
    }));
    expect(compToolbarHtml).toContain('aria-label="Mais ações do componente"');
    expect(compToolbarHtml).toContain('aria-label="Personalizar barra do componente"');
    expect(compToolbarHtml).toContain('aria-label="Cor do componente"');
    expect(compToolbarHtml).toContain('aria-expanded="true"');
    expect(compToolbarHtml).toContain('data-toolbar-draggable=""');
    expect(compToolbarHtml).toContain('data-toolbar-zone="bar"');
    expect(compToolbarHtml).toContain('data-toolbar-zone="more"');

    const compQuickPlan = structuredClone(demoSeed().plans[0]);
    const compQuickItem = compQuickPlan.document.components[0];
    for (const [field, expectedText] of [
      ['name', 'Nome do componente'],
      ['color', 'Cor do componente'],
      ['icon', 'Ícone do componente'],
      ['supplier', 'Fornecedor'],
      ['group', 'Grupo'],
    ] as const) {
      const compQuickHtml = renderToStaticMarkup(createElement(StudioComponentQuickEdit, {
        field,
        plan: compQuickPlan,
        component: compQuickItem,
        editable: true,
        onUpdate: () => {},
        onClose: () => {},
      }));
      expect(compQuickHtml).toContain(expectedText);
    }

    saveStudioPrefs({ ...DEFAULT_STUDIO_PREFS, componentToolbarItems: ['color', 'name'] });
    expect(loadStudioPrefs().componentToolbarItems).toEqual(['color', 'name']);

    const compCanvasHtml = renderToStaticMarkup(createElement(StudioCanvas, {
      plan: compQuickPlan,
      editable: true,
      activeTool: 'select',
      zoom: 1,
      selection: [{ kind: 'component', id: compQuickItem.id }],
      connectFromId: null,
      scrollTarget: null,
      onViewportChange: () => {},
      onCanvasSizeChange: () => {},
      onSelect: () => {},
      onPreviewPlan: () => {},
      onCommitPlan: () => {},
      onInsertAt: () => {},
      onConnectComplete: () => {},
      onStartConnectFrom: () => {},
      onDuplicateSelected: () => {},
      onDeleteSelected: () => {},
      onEditSelected: () => {},
      onAddSubordinate: () => {},
      onUpdateTableCell: () => {},
      onLockedLayerNotice: () => {},
      onSetTool: () => {},
      onUpdateActivity: () => {},
      onAddActivityAt: () => {},
    }));
    expect(compCanvasHtml).toContain('aria-label="Barra do componente"');
    const compBarMatch = compCanvasHtml.match(/<rect x="12" y="([0-9.]+)" width="[0-9.]+" height="([0-9.]+)" rx="3"[^>]*stroke="#2563EB"/);
    const compToolbarMatch = compCanvasHtml.match(/aria-label="Barra do componente" style="[^"]*top:([0-9.]+)px/);
    expect(compBarMatch).not.toBeNull();
    expect(compToolbarMatch).not.toBeNull();
    expect(Number(compToolbarMatch![1])).toBeGreaterThan(Number(compBarMatch![1]) + Number(compBarMatch![2]));

    expect(DEFAULT_STUDIO_PREFS.milestoneToolbarItems).toEqual(DEFAULT_MILESTONE_TOOLS);
    const msToolbarHtml = renderToStaticMarkup(createElement(StudioMilestoneToolbar, {
      items: ['name', 'color'], locked: false, quickEdit: 'color', onAction: () => {}, onConfigure: () => {},
    }));
    expect(msToolbarHtml).toContain('aria-label="Mais ações do marco"');
    expect(msToolbarHtml).toContain('aria-label="Personalizar barra do marco"');
    expect(msToolbarHtml).toContain('aria-label="Cor do milestone"');
    expect(msToolbarHtml).toContain('aria-expanded="true"');
    expect(msToolbarHtml).toContain('data-toolbar-draggable=""');
    expect(msToolbarHtml).toContain('data-toolbar-zone="bar"');
    expect(msToolbarHtml).toContain('data-toolbar-zone="more"');
    expect(msToolbarHtml).not.toContain('Abrir edição detalhada');

    const msQuickEvent = compQuickPlan.document.events[0];
    for (const [field, expectedText] of [
      ['name', 'Nome do milestone'],
      ['date', 'Data do marco'],
      ['shape', 'Formato'],
      ['color', 'Cor do milestone'],
      ['labelPosition', 'Posição do texto'],
      ['size', 'Tamanho'],
      ['line', 'Mostrar linha do milestone'],
      ['lineStyle', 'Estilo da linha'],
      ['kind', 'Tipo do evento'],
      ['typography', 'Tipografia'],
      ['border', 'Borda'],
      ['align', 'Alinhamento'],
      ['opacity', 'Opacidade'],
    ] as const) {
      const msQuickHtml = renderToStaticMarkup(createElement(StudioMilestoneQuickEdit, {
        field,
        plan: compQuickPlan,
        event: msQuickEvent,
        editable: true,
        onUpdate: () => {},
        onClose: () => {},
      }));
      expect(msQuickHtml).toContain(expectedText);
      if (field === 'lineStyle') {
        expect(msQuickHtml).toContain('Linha pontilhada');
        expect(msQuickHtml).toContain('Linha contínua');
      }
    }

    saveStudioPrefs({ ...DEFAULT_STUDIO_PREFS, milestoneToolbarItems: ['color', 'name'] });
    expect(loadStudioPrefs().milestoneToolbarItems).toEqual(['color', 'name']);

    const styledPlan = structuredClone(compQuickPlan);
    styledPlan.document.events[0] = {
      ...msQuickEvent,
      opacity: 0.4,
      lineStyle: 'solid',
      showLine: true,
    };
    const msCanvasHtml = renderToStaticMarkup(createElement(StudioCanvas, {
      plan: styledPlan,
      editable: true,
      activeTool: 'select',
      zoom: 1,
      selection: [{ kind: 'event', id: msQuickEvent.id }],
      connectFromId: null,
      scrollTarget: null,
      onViewportChange: () => {},
      onCanvasSizeChange: () => {},
      onSelect: () => {},
      onPreviewPlan: () => {},
      onCommitPlan: () => {},
      onInsertAt: () => {},
      onConnectComplete: () => {},
      onStartConnectFrom: () => {},
      onDuplicateSelected: () => {},
      onDeleteSelected: () => {},
      onEditSelected: () => {},
      onAddSubordinate: () => {},
      onUpdateTableCell: () => {},
      onLockedLayerNotice: () => {},
      onSetTool: () => {},
      onUpdateActivity: () => {},
      onAddActivityAt: () => {},
    }));
    expect(msCanvasHtml).toContain('aria-label="Barra do marco"');
    expect(msCanvasHtml).not.toContain('Abrir edição detalhada');
    expect(msCanvasHtml).toMatch(/<line[^>]*opacity="0\.4"[^>]*>/);
    const solidGuide = msCanvasHtml.match(/<line[^>]*stroke-width="1\.8"[^>]*>/);
    expect(solidGuide).not.toBeNull();
    expect(solidGuide![0]).not.toContain('stroke-dasharray');
    expect(solidGuide![0]).toContain('opacity="0.4"');
    const msToolbarMatch = msCanvasHtml.match(/aria-label="Barra do marco" style="[^"]*top:([0-9.]+)px/);
    expect(msToolbarMatch).not.toBeNull();
    expect(Number(msToolbarMatch![1])).toBeGreaterThan(100);

    const solidDl = buildStudioDisplayList(styledPlan);
    const solidGuidePrim = solidDl.prims.find(p => p.k === 'line' && p.opacity === 0.4);
    expect(solidGuidePrim).toBeDefined();
    expect(solidGuidePrim!.dash).toBeUndefined();

    styledPlan.document.events[0] = { ...msQuickEvent, opacity: 0.4, lineStyle: 'dashed', showLine: true };
    const dashedDl = buildStudioDisplayList(styledPlan);
    const dashedGuidePrim = dashedDl.prims.find(p => p.k === 'line' && p.opacity === 0.4);
    expect(dashedGuidePrim).toBeDefined();
    expect(dashedGuidePrim!.dash).toBe('4 4');

    const { rows, bottom } = buildStudioRows(styledPlan.document, 180, 44);
    const bounds = { panelW: 245, svgW: 1200, axisBottom: 100, bodyTop: 180, bottom, svgH: bottom + 120 };
    expect(canvasDoubleClickAction({ x: 80, y: bottom + 12 }, bounds, rows)).toEqual({ kind: 'component' });
    expect(canvasDoubleClickAction({ x: 80, y: bottom - 5 }, bounds, rows)).toBeNull();
    expect(canvasDoubleClickAction({ x: 400, y: bottom + 12 }, bounds, rows)).toBeNull();
    expect(canvasDoubleClickAction({ x: 400, y: 140 }, bounds, rows)).toEqual({ kind: 'milestone' });
    expect(canvasDoubleClickAction({ x: 400, y: 60 }, bounds, rows)).toBeNull();
    expect(canvasDoubleClickAction({ x: 80, y: 140 }, bounds, rows)).toBeNull();
  });
  it('renderiza layout profissional com cabeçalho personalizável e painéis em português', () => {
    const seed = demoSeed();
    const plan = structuredClone(seed.plans[0]);
    const html = renderToStaticMarkup(
      createElement(PdpStudioEditor, {
        plan,
        plans: seed.plans,
        programs: seed.programs,
        users: seed.users,
        canEdit: true,
        editing: true,
        dirty: true,
        busy: false,
        exporting: false,
        autosaveState: 'saved',
        autosaveTime: '09:42',
        AnchorField: () => createElement('span', null, 'Âncora'),
        onDraftChange: () => {},
        onStartEdit: async () => {},
        onEndEdit: async () => {},
        onOpenSaveModal: () => {},
        onBack: () => {},
        onSelectPlan: () => {},
        onCreatePlan: () => {},
        onImportFile: () => {},
        onExport: () => {},
        onNavigateTab: () => {},
        onOpenRisks: () => {},
        onNotify: () => {},
      }),
    );

    expect(html).toContain('Configurações do PDP');
    expect(html).toContain('Edite seu plano de desenvolvimento de produto.');
    expect(html).not.toContain('title="Personalizar espaço de trabalho"');
    expect(html).toContain('aria-label="Exportar plano"');
    expect(html).toContain('data-studio-tool="fontColor"');
    expect(html).toContain('data-studio-tool="activityColor"');
    expect(html).toContain('Ajustar à tela');
    expect(html).toContain('Marcos e eventos');
    expect(html).toContain('Atividades');
    expect(html).toContain('Adicionar Marco');
    expect(html).toContain('Propriedades');
    expect(html).not.toContain('>Estilos</button>');
    expect(html).toContain('Mini Mapa');
    expect(html).toContain('Camadas');
    expect(html).toContain('Histórico');
    expect(html).toContain('Salvamento automático realizado em 09:42');
    expect(html).not.toContain('Marco / Atividade');
    expect(html).not.toContain(`${plan.classification} · v${plan.version}`);
    expect(html).toContain('Responsável:');
    expect(html).toContain('Update:');
    expect(html).toContain('studio-canvas-legend');
    expect(html).not.toContain('Marco Principal');
    expect(html).toContain('Legenda');
    expect(html).toContain('Dimensões do gráfico');
    expect(html.indexOf('Dimensões do gráfico')).toBeGreaterThan(html.indexOf('Legenda'));
    expect(html).not.toContain('Legenda e capa');
    expect(html).toContain('studio-panel-inner-splitter');
    expect(html).toContain('studio-dock-toggles');
  });

  it('renderiza pop-ups estruturados para catálogo, marcos, atividades e personalização', () => {
    const seed = demoSeed();
    const plan = structuredClone(seed.plans[0]);

    const catalogHtml = renderToStaticMarkup(
      createElement(PlanCatalogModal, {
        currentPlanId: plan.id,
        plans: seed.plans,
        programs: seed.programs,
        users: seed.users,
        onSelectPlan: () => {},
        onCreatePlan: () => {},
        onImportFile: () => {},
        onClose: () => {},
      }),
    );
    expect(catalogHtml).toContain('Catálogo de planos');
    expect(catalogHtml).toContain('Criar PDP');
    expect(catalogHtml).toContain('Importar arquivo');

    const milestoneHtml = renderToStaticMarkup(
      createElement(MilestoneEditorModal, {
        plan,
        event: plan.document.events[0],
        editable: true,
        AnchorField: () => createElement('span', null, 'Âncora'),
        onUpdate: () => {},
        onDuplicate: () => {},
        onDelete: () => {},
        onClose: () => {},
      }),
    );
    expect(milestoneHtml).toContain('Editar marco');
    expect(milestoneHtml).toContain('Prévia visual');

    const activityHtml = renderToStaticMarkup(
      createElement(ActivityEditorModal, {
        plan,
        activity: plan.document.activities[0],
        editable: true,
        AnchorField: () => createElement('span', null, 'Âncora'),
        onUpdate: () => {},
        onSetDuration: () => {},
        onAddDependency: () => {},
        onDeleteDependency: () => {},
        onAddSubordinate: () => {},
        onDuplicate: () => {},
        onDelete: () => {},
        onClose: () => {},
      }),
    );
    expect(activityHtml).toContain('Editar atividade');
    expect(activityHtml).toContain('Geral e datas');
    expect(activityHtml).toContain('Data de atraso');
    expect(activityHtml).toContain('Visual e estilo');
    expect(activityHtml).toContain('Dependências e progresso');

    const customizeHtml = renderToStaticMarkup(
      createElement(CustomizeWorkspaceModal, {
        prefs: DEFAULT_STUDIO_PREFS,
        onChangePrefs: () => {},
        onClose: () => {},
      }),
    );
    expect(customizeHtml).toContain('Personalizar espaço de trabalho');
    expect(customizeHtml).toContain('Corporativo Stellantis');
    expect(customizeHtml).toContain('Estúdio Escuro');
    expect(customizeHtml).toContain('Alto Contraste');
    expect(customizeHtml).toContain('Largura do painel lateral');
    expect(customizeHtml).toContain('Divisão interna');

    const legendHtml = renderToStaticMarkup(
      createElement(LegendModal, {
        plan,
        editable: true,
        onUpdateMeta: () => {},
        onClose: () => {},
      }),
    );
    expect(legendHtml).toContain('Legenda');
    expect(legendHtml).toContain('Prévia da legenda');
    expect(legendHtml).toContain('Status das atividades');
    expect(legendHtml).toContain('Símbolos do cronograma');

    const iconHtml = renderToStaticMarkup(
      createElement(ActivityIconEditorModal, {
        icon: { id: 'ic-1', kind: 'pin', when: { kind: 'absolute', date: '2026-08-10' }, label: 'Gate' },
        date: '2026-08-10',
        editable: true,
        onUpdate: () => {},
        onDelete: () => {},
        onClose: () => {},
      }),
    );
    expect(iconHtml).toContain('Editar ícone');
    expect(iconHtml).toContain('Tipo do ícone');
    expect(iconHtml).toContain('Rótulo do ícone');
    expect(iconHtml).toContain('Data');
    expect(iconHtml).toContain('Cor do ícone');
    expect(iconHtml).toContain('Excluir ícone');
    expect(iconHtml).toContain('Concluir');

    const iconsListHtml = renderToStaticMarkup(
      createElement(ActivityIconsEditor, {
        activity: {
          ...plan.document.activities[0],
          icons: [{ id: 'ic-1', kind: 'pin', when: { kind: 'absolute', date: '2026-08-10' }, label: 'Gate' }],
        },
        date: '2026-08-10',
        editable: true,
        onUpdate: () => {},
      }),
    );
    expect(iconsListHtml).toContain('aria-label="Editar ícone Gate"');
  });

  it('valida limites de preferências e cálculo automático de contraste', () => {
    const clamped = clampStudioPrefs({ ...DEFAULT_STUDIO_PREFS, rightPanelWidth: 999, rightPanelSplit: 95, dockHeight: 10 });
    expect(clamped.rightPanelWidth).toBe(560);
    expect(clamped.rightPanelSplit).toBe(76);
    expect(clamped.dockHeight).toBe(116);
    expect(STUDIO_WORKSPACE_PRESETS).toHaveLength(3);
    expect(contrastTextColor('#152D83')).toBe('#FFFFFF');
    expect(contrastTextColor('#C5D2F2')).toBe('#0F172A');

    const seed = demoSeed();
    const customLegendPlan = structuredClone(seed.plans[0]);
    customLegendPlan.document.meta.legend = {
      ...customLegendPlan.document.meta.legend,
      box: { x: 999, y: 999, w: 180, fontScale: 1.5 },
    };
    const dl = buildStudioDisplayList(customLegendPlan);
    const legendCard = dl.prims.find(p => p.k === 'rect' && p.rx === 6 && p.fill === '#FFFFFF' && p.stroke === '#CBD5E1');
    expect(legendCard).toBeDefined();
    expect(legendCard!.x).toBeLessThanOrEqual(245 - 180 - 6);
    expect(legendCard!.y).toBeLessThanOrEqual(154);

    customLegendPlan.document.activities[0].delays = [{ start: '2026-08-01', end: '2026-08-25' }];
    const delayDl = buildStudioDisplayList(customLegendPlan);
    expect(delayDl.prims.some(p => p.k === 'line' && p.stroke === '#D83D48' && p.dash === '6 4')).toBe(true);
  });

  it('aplica dimensões do gráfico configuradas em meta.layout no display list', () => {
    const seed = demoSeed();
    const basePlan = structuredClone(seed.plans[0]);
    const baseDl = buildStudioDisplayList(basePlan);

    const sizedPlan = structuredClone(seed.plans[0]);
    sizedPlan.document.meta.layout = {
      month_w: 80,
      row_h: 64,
      bar_h: 44,
      panel_w: 320,
      band_h: 340,
      font_scale: 1.4,
    };
    const sizedDl = buildStudioDisplayList(sizedPlan);

    expect(sizedDl.width).toBeGreaterThan(baseDl.width);
    expect(sizedDl.height).toBeGreaterThan(baseDl.height);

    const baseTitle = baseDl.prims.find(p => p.k === 'text' && p.s === basePlan.name);
    const sizedTitle = sizedDl.prims.find(p => p.k === 'text' && p.s === sizedPlan.name);
    expect(baseTitle && baseTitle.k === 'text' ? baseTitle.size : 0).toBe(17);
    expect(sizedTitle && sizedTitle.k === 'text' ? sizedTitle.size : 0).toBe(Math.round(17 * 1.4 * 10) / 10);

    const actId = sizedPlan.document.activities[0].id;
    const baseBar = baseDl.prims.find(p => p.k === 'rect' && p.id === actId);
    const sizedBar = sizedDl.prims.find(p => p.k === 'rect' && p.id === actId);
    expect(sizedBar && sizedBar.k === 'rect' ? sizedBar.h : 0).toBe(44);
    expect(sizedBar && sizedBar.k === 'rect' ? sizedBar.h : 0).toBeGreaterThan(
      baseBar && baseBar.k === 'rect' ? baseBar.h : 0,
    );
  });

  it('exibe "Today" na linha de hoje, barra da legenda com ocultar e título do programa editável por duplo clique', () => {
    const plan = structuredClone(demoSeed().plans[0]);
    plan.document.meta.showTodayLine = true;
    plan.document.meta.todayDate = plan.document.meta.chartStart;

    const canvasHtml = renderToStaticMarkup(createElement(StudioCanvas, {
      plan,
      locale: 'pt-BR',
      editable: true,
      activeTool: 'select',
      zoom: 1,
      selection: [],
      connectFromId: null,
      scrollTarget: null,
      onViewportChange: () => {},
      onCanvasSizeChange: () => {},
      onSelect: () => {},
      onPreviewPlan: () => {},
      onCommitPlan: () => {},
      onInsertAt: () => {},
      onConnectComplete: () => {},
      onStartConnectFrom: () => {},
      onDuplicateSelected: () => {},
      onDeleteSelected: () => {},
      onEditSelected: () => {},
      onAddSubordinate: () => {},
      onUpdateTableCell: () => {},
      onLockedLayerNotice: () => {},
      onSetTool: () => {},
      onUpdateActivity: () => {},
      onAddActivityAt: () => {},
    }));
    expect(canvasHtml).toContain('>Today</text>');
    expect(canvasHtml).not.toContain('>Hoje</text>');
    expect(canvasHtml).toContain('class="studio-plan-title"');
    expect(canvasHtml).toContain('Duplo clique para editar o nome do programa');

    const dl = buildStudioDisplayList(plan, 'pt-BR');
    expect(dl.prims.some(p => p.k === 'text' && p.s === 'Today' && p.fill === '#FFFFFF')).toBe(true);

    const legendToolbarHtml = renderToStaticMarkup(createElement(StudioLegendFloatingActions, {
      left: 10,
      top: 10,
      hasCustomBox: true,
      onOpenLegend: () => {},
      onResetPosition: () => {},
      onHideLegend: () => {},
    }));
    expect(legendToolbarHtml).toContain('aria-label="Legenda"');
    expect(legendToolbarHtml).toContain('aria-label="Restaurar posição"');
    expect(legendToolbarHtml).toContain('aria-label="Ocultar legenda"');
  });
});
