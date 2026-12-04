import { t, localeTag } from './i18n';
import { useState } from 'react';
import type { Bootstrap, Plan } from '../shared/types';
import { useApp } from './context';
import { ClassificationBadge } from './confidentiality';
import { Icon, Empty, Status } from './ui';
import { normalizeSearch, typeLabel } from './presentation';
import './presentations-hub.css';

export function presentationPlans(data: Pick<Bootstrap, 'plans' | 'users'>, query: string): Plan[] {
  const search = normalizeSearch(query);
  return data.plans.filter(plan => normalizeSearch([
    plan.name, typeLabel(plan.type), data.users.find(user => user.id === plan.ownerId)?.name || '',
    ...plan.document.components.map(component => `${component.name} ${component.supplier || ''}`),
  ].join(' ')).includes(search)).sort((a, b) => a.name.localeCompare(b.name, localeTag()));
}

export function PresentationsHub() {
  const { data, navigate } = useApp();
  const [query, setQuery] = useState('');
  const plans = presentationPlans(data, query);
  return <div className="presentations-hub">
    <div className="page-heading"><div><span className="eyebrow">{t("ESTÚDIO DE SLIDES")}</span><h1>{t("Apresentação")}</h1><p>{t("Selecione a apresentação de um plano para consultar e editar seus slides nesta área.")}</p><p>{t("Por padrão, a apresentação inclui capa, visão geral do cronograma e relatórios por componente. Ajuste a composição ao abrir a apresentação.")}</p></div></div>
    <section className="panel catalogue-toolbar" aria-label={t("Selecionar plano para apresentação")}>
      <div className="list-toolbar"><div className="filter-search"><Icon name="search" size={18}/><input aria-label={t("Buscar planos para apresentação")} placeholder={t("Plano, componente, fornecedor ou responsável…")} value={query} onChange={event => setQuery(event.target.value)}/></div>
        {query && <button className="small-button" onClick={() => setQuery('')}>{t("Limpar busca")}</button>}
        <span role="status">{plans.length}{t(" de ")}{data.plans.length}{t(" planos")}</span>
      </div>
    </section>
    <div className="presentations-hub-grid">{plans.map(plan => <article key={plan.id} className="panel presentations-hub-card">
      <div className="presentations-hub-card-heading"><h2>{plan.name}</h2><ClassificationBadge value={plan.classification}/></div>
      <p>{typeLabel(plan.type)}{t(" · Versão ")}{plan.version}</p>
      <p className="muted">{data.users.find(user => user.id === plan.ownerId)?.name || (t("Equipe responsável"))}</p>
      <div className="presentations-hub-summary"><span>{plan.document.components.length} {plan.document.components.length === 1 ? t("componente") : t("componentes")}</span><Status value={plan.status}/></div>
      {!plan.document.components.length && <p className="muted">{t("Adicione componentes em Atividades para gerar os relatórios.")}</p>}
      <a className="secondary-button" href={`#/presentation/${plan.id}`} aria-label={t("Abrir apresentação de {0}", [plan.name])} onClick={event => {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault(); navigate({ page: 'presentation', id: plan.id });
      }}>{t("Abrir apresentação ")}<Icon name="arrow" size={16}/></a>
    </article>)}</div>
    {!plans.length && <Empty title={data.plans.length ? t("Nenhum plano encontrado") : t("Nenhum plano disponível")} text={data.plans.length ? t("Ajuste a busca para selecionar um plano.") : t("Os planos que você está autorizado a consultar aparecerão aqui.")}/>}
    {data.incompleteCoverage && <p className="coverage-note"><Icon name="shield" size={16}/>{t("A apresentação inclui apenas os planos que você está autorizado a consultar.")}</p>}
  </div>;
}
