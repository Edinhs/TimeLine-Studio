import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { demoSeed } from '../fixtures/demo-seed';
import type { Bootstrap } from '../../shared/types';
import { AppContext, type AppContextValue } from '../../web/context';
import { PresentationsHub, presentationPlans } from '../../web/presentations-hub';

function fixture(): Bootstrap {
  const seed = demoSeed();
  const plan = structuredClone(seed.plans[0]);
  plan.name = 'Módulo autorizado';
  plan.document.components = [{ id: 'alpha', name: 'Direção elétrica', supplier: 'Fornecedor exemplo', order: 0 }, { id: 'beta', name: 'Painel', order: 1 }];
  return { ...seed, user: seed.users[0], plans: [plan], capabilities: { demo: true, storage: 'sqlite', ai: { enabled: false, mode: 'rules-only' }, visualImport: false, leaseSeconds: 120, maxUploadBytes: 1000000, warnings: [] }, incompleteCoverage: true };
}
function render(data: Bootstrap) {
  const context: AppContextValue = { data, refresh: vi.fn(), navigate: vi.fn(), notify: vi.fn(), createPlan: vi.fn(), importFile: vi.fn(), ask: vi.fn() };
  return { html: renderToStaticMarkup(createElement(AppContext.Provider, { value: context }, createElement(PresentationsHub))), context };
}

describe('hub de apresentações autorizadas', () => {
  it('lista somente o bootstrap, conta componentes e aponta para a rota de apresentação', () => {
    const data = fixture(), before = structuredClone(data), { html, context } = render(data);
    expect(html).toContain('Módulo autorizado');
    expect(html).toContain('2 componentes');
    expect(html).toContain('1 de 1 planos');
    expect(html).toContain(`href="#/presentation/${data.plans[0].id}"`);
    expect(html).toContain('Abrir apresentação de Módulo autorizado');
    expect(html).toContain('Por padrão, a apresentação inclui capa, visão geral do cronograma e relatórios por componente.');
    expect(html).toContain('apenas os planos que você está autorizado');
    for (const plan of demoSeed().plans.slice(1)) expect(html).not.toContain(`href="#/presentation/${plan.id}"`);
    expect(data).toEqual(before);
    expect(context.refresh).not.toHaveBeenCalled();
    expect(context.navigate).not.toHaveBeenCalled();
  });
  it('busca sem acentos/maiúsculas por plano, componente, fornecedor e responsável', () => {
    const data = fixture();
    for (const query of ['MODULO', 'direcao', 'FORNECEDOR EXEMPLO', data.users.find(user => user.id === data.plans[0].ownerId)!.name]) {
      expect(presentationPlans(data, query).map(plan => plan.id)).toEqual([data.plans[0].id]);
    }
    expect(presentationPlans(data, 'não existe')).toEqual([]);
  });
  it('ordena uma projeção sem reordenar ou alterar os planos originais', () => {
    const data = fixture(), first = data.plans[0];
    data.plans.push({ ...structuredClone(first), id: 'second', name: 'Alfa' });
    const before = structuredClone(data);
    expect(presentationPlans(data, '').map(plan => plan.name)).toEqual(['Alfa', 'Módulo autorizado']);
    expect(data).toEqual(before);
  });
  it('mantém acesso a plano sem componentes e orienta a preparar os relatórios', () => {
    const data = fixture(); data.plans[0].document.components = [];
    const { html } = render(data);
    expect(html).toContain('0 componentes');
    expect(html).toContain('Adicione componentes em Atividades');
    expect(html).toContain('Abrir apresentação');
  });
  it('orienta quando nenhum plano está disponível sem expor planos de fora do bootstrap', () => {
    const data = fixture(); data.plans = [];
    const { html } = render(data);
    expect(html).toContain('Nenhum plano disponível');
    expect(html).toContain('0 de 0 planos');
    expect(html).not.toContain('href="#/presentation/');
  });
});
