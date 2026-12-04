import type { Locale } from './locale.js';
import type { Plan } from './types.js';
import { CLASSIFICATION_NAMES } from './classification.js';

/** Only generated copy enters this dictionary. Undefined locale preserves legacy output. */
const copy = {
  projectStatus: ['Project status', 'Status do projeto', 'Project status', 'Stato del progetto'],
  projectManagement: ['Project Management', 'Gestão do projeto', 'Project Management', 'Gestione del progetto'],
  schedule: ['Development Schedule', 'Cronograma de desenvolvimento', 'Development Schedule', 'Cronoprogramma di sviluppo'],
  sourcing: ['Sourcing status', 'Status de fornecimento', 'Sourcing status', 'Stato delle forniture'],
  mechanical: ['Mechanical Development', 'Desenvolvimento mecânico', 'Mechanical Development', 'Sviluppo meccanico'],
  software: ['Software Development', 'Desenvolvimento de software', 'Software Development', 'Sviluppo software'],
  hardware: ['Hardware Design', 'Projeto de hardware', 'Hardware Design', 'Progettazione hardware'],
  validation: ['EHE Validation', 'Validação EHE', 'EHE Validation', 'Validazione EHE'],
  requirements: ['Functional requirements', 'Requisitos funcionais', 'Functional requirements', 'Requisiti funzionali'],
  unknown: ['Não informado', 'Não informado', 'Not provided', 'Non indicato'],
  noDate: ['Data não definida', 'Data não definida', 'Date not set', 'Data non definita'],
  milestones: ['Milestones', 'Marcos', 'Milestones', 'Milestone'],
  moreMilestones: ['marcos no cronograma.', 'marcos no cronograma.', 'milestones in the schedule.', 'milestone nel cronoprogramma.'],
  activitiesCount: ['atividade(s) do componente.', 'atividade(s) do componente.', 'component activity/activities.', 'attività del componente.'],
  period: ['Período', 'Período', 'Period', 'Periodo'],
  supplier: ['Fornecedor', 'Fornecedor', 'Supplier', 'Fornitore'],
  weeks: ['sem', 'sem', 'wk', 'sett'],
  day: ['dia', 'dia', 'day', 'giorno'], days: ['dias', 'dias', 'days', 'giorni'],
  delays: ['Atrasos', 'Atrasos', 'Delays', 'Ritardi'],
  activities: ['atividades', 'atividades', 'activities', 'attività'],
  risks: ['riscos', 'riscos', 'risks', 'rischi'], deliverables: ['entregáveis', 'entregáveis', 'deliverables', 'risultati attesi'],
  fullPlan: ['consulte o plano completo.', 'consulte o plano completo.', 'see the full plan.', 'consultare il piano completo.'],
  closed: ['Fechado', 'Fechado', 'Closed', 'Chiuso'], mitigated: ['Mitigado', 'Mitigado', 'Mitigated', 'Mitigato'], open: ['Aberto', 'Aberto', 'Open', 'Aperto'],
  low: ['low', 'Baixa', 'Low', 'Bassa'], medium: ['medium', 'Média', 'Medium', 'Media'], high: ['high', 'Alta', 'High', 'Alta'],
  recovery: ['Recovery', 'Recuperação', 'Recovery', 'Recupero'],
  done: ['Concluído', 'Concluído', 'Completed', 'Completato'], in_progress: ['Em andamento', 'Em andamento', 'In progress', 'In corso'], pending: ['Pendente', 'Pendente', 'Pending', 'In attesa'],
  noData: ['Sem dados vinculados a esta área.', 'Sem dados vinculados a esta área.', 'No data linked to this area.', 'Nessun dato collegato a questa area.'],
  dense: ['conteúdo extenso; revise a legibilidade da página ou reduza os vínculos.', 'conteúdo extenso; revise a legibilidade da página ou reduza os vínculos.', 'extensive content; review page readability or reduce linked items.', 'contenuto esteso; verificare la leggibilità della pagina o ridurre i collegamenti.'],
  unavailable: ['uma atividade vinculada não está disponível neste componente.', 'uma atividade vinculada não está disponível neste componente.', 'a linked activity is unavailable in this component.', 'un’attività collegata non è disponibile in questo componente.'],
  components: ['componente(s)', 'componente(s)', 'component(s)', 'componente/i'],
  overview: ['Cronograma do programa', 'Cronograma do programa', 'Program schedule', 'Cronoprogramma del programma'],
  nextSteps: ['Next Steps', 'Próximos passos', 'Next Steps', 'Prossimi passi'],
  startDate: ['Start Date', 'Data de início', 'Start Date', 'Data di inizio'], closeDate: ['Close Date', 'Data de término', 'Close Date', 'Data di fine'], leadName: ['Lead Name', 'Responsável', 'Lead Name', 'Responsabile'],
  excess: ['atividade(s) não concluída(s) fora da tabela; consulte o cronograma completo.', 'atividade(s) não concluída(s) fora da tabela; consulte o cronograma completo.', 'unfinished activity/activities outside the table; see the full schedule.', 'attività non completate fuori dalla tabella; consultare il cronoprogramma completo.'],
  responsible: ['Responsável', 'Responsável', 'Owner', 'Responsabile'], update: ['Update', 'Atualização', 'Update', 'Aggiornamento'], version: ['Versão', 'Versão', 'Version', 'Versione'],
  risk: ['RISK', 'RISCO', 'RISK', 'RISCHIO'], openPoints: ['Open Points and Risks:', 'Pontos abertos e riscos:', 'Open Points and Risks:', 'Punti aperti e rischi:'],
  noInfo: ['Sem informações.', 'Sem informações.', 'No information.', 'Nessuna informazione.'],
  unsaved: ['Prévia não salva', 'Prévia não salva', 'Unsaved preview', 'Anteprima non salvata'], saved: ['Versão salva', 'Versão salva', 'Saved version', 'Versione salvata'],
  legend: ['Components', 'Componentes', 'Components', 'Componenti'],
  attention: ['Ongoing', 'Em andamento', 'Ongoing', 'In corso'], concluded: ['Concluded', 'Concluído', 'Concluded', 'Concluso'], concluded_delay: ['Concluded w/ Delay', 'Concluído com atraso', 'Concluded w/ Delay', 'Concluso in ritardo'], delayed: ['Delayed', 'Atrasado', 'Delayed', 'In ritardo'], ontime: ['Planned', 'Planejado', 'Planned', 'Pianificato'],
  today: ['Today', 'Hoje', 'Today', 'Oggi'], week: ['Week', 'Sem', 'Week', 'Sett'],
  C1: ['Public', 'Público', 'Public', 'Pubblico'], C2: ['Internal', 'Interno', 'Internal', 'Interno'], C3: ['Confidential', 'Confidencial', 'Confidential', 'Riservato'], C4: ['Secret', 'Secreto', 'Secret', 'Segreto'],
  component: ['Componente', 'Componente', 'Component', 'Componente'], activity: ['Atividade', 'Atividade', 'Activity', 'Attività'], start: ['Início', 'Início', 'Start', 'Inizio'], end: ['Fim', 'Fim', 'End', 'Fine'], status: ['Status', 'Status', 'Status', 'Stato'],
  audit: ['Auditoria', 'Auditoria', 'Audit', 'Audit'],
  auditTitle: ['AUDITORIA', 'AUDITORIA', 'AUDIT', 'AUDIT'],
  programMilestones: ['Marcos do programa', 'Marcos do programa', 'Program milestones', 'Milestone del programma'],
  componentMilestones: ['Marcos individuais por componente', 'Marcos individuais por componente', 'Individual milestones by component', 'Milestone individuali per componente'],
  milestone: ['Marco', 'Marco', 'Milestone', 'Milestone'], type: ['Tipo', 'Tipo', 'Type', 'Tipo'], date: ['Data', 'Data', 'Date', 'Data'],
  weekCount: ['Semanas', 'Semanas', 'Weeks', 'Settimane'], situation: ['Situação', 'Situação', 'Status', 'Stato'],
  crossing: ['Em curso', 'Em curso', 'In progress', 'In corso'], atRisk: ['Em risco', 'Em risco', 'At risk', 'A rischio'],
  mainMilestone: ['Main Milestone', 'Marco principal', 'Main Milestone', 'Milestone principale'],
  past: ['Passado', 'Passado', 'Past', 'Passato'], future: ['Futuro', 'Futuro', 'Future', 'Futuro'], soon: ['Próximo', 'Próximo', 'Upcoming', 'Prossimo'], overdue: ['Vencido', 'Vencido', 'Overdue', 'Scaduto'], fulfilled: ['Cumprido', 'Cumprido', 'Fulfilled', 'Completato'],
  suppliers: ['Fornecedores', 'Fornecedores', 'Suppliers', 'Fornitori'], late: ['Em atraso', 'Em atraso', 'Delayed', 'In ritardo'], nextMilestone: ['Próximo marco', 'Próximo marco', 'Next milestone', 'Prossima milestone'],
  findings: ['Achados', 'Achados', 'Findings', 'Risultati'], code: ['Código', 'Código', 'Code', 'Codice'], level: ['Nível', 'Nível', 'Level', 'Livello'], description: ['Descrição', 'Descrição', 'Description', 'Descrizione'],
  warning: ['Atenção', 'Atenção', 'Attention', 'Attenzione'], information: ['Informação', 'Informação', 'Information', 'Informazione'], noFindings: ['Nenhum achado.', 'Nenhum achado.', 'No findings.', 'Nessun risultato.'],
  missingChart: ['Gráfico indisponível: exporte novamente com o preview carregado.', 'Gráfico indisponível: exporte novamente com a prévia carregada.', 'Chart unavailable: export again with the preview loaded.', 'Grafico non disponibile: esportare nuovamente con l’anteprima caricata.'],
  missingSupplier: ['Componente "{0}" está sem fornecedor informado.', 'Componente "{0}" está sem fornecedor informado.', 'Component "{0}" has no supplier provided.', 'Il componente "{0}" non ha un fornitore indicato.'],
  overdueMarker: ['"{0}" venceu em {1} e "{2}" não está concluída.', '"{0}" venceu em {1} e "{2}" não está concluída.', '"{0}" was due on {1} and "{2}" is not completed.', '"{0}" è scaduto il {1} e "{2}" non è completata.'],
  crossingRisk: ['{0} atividade(s) em atraso atravessam o marco {1} ({2}).', '{0} atividade(s) em atraso atravessam o marco {1} ({2}).', '{0} delayed activity/activities cross milestone {1} ({2}).', '{0} attività in ritardo attraversano la milestone {1} ({2}).'],
  afterLastGate: ['"{0}" termina em {1}, depois do último marco ({2}).', '"{0}" termina em {1}, depois do último marco ({2}).', '"{0}" ends on {1}, after the last milestone ({2}).', '"{0}" termina il {1}, dopo l’ultima milestone ({2}).'],
  supplierDelays: ['Fornecedor "{0}" concentra {1} atividades em atraso.', 'Fornecedor "{0}" concentra {1} atividades em atraso.', 'Supplier "{0}" has {1} delayed activities.', 'Il fornitore "{0}" ha {1} attività in ritardo.'],
} as const;
export type PresentationCopy = keyof typeof copy;
export function presentationText(key: PresentationCopy, locale?: Locale, params: readonly unknown[] = []): string {
  return copy[key][locale === undefined ? 0 : locale === 'pt-BR' ? 1 : locale === 'en' ? 2 : 3].replace(/\{(\d+)\}/g, (token, index: string) => Number(index) < params.length ? String(params[Number(index)] ?? '') : token);
}
export function presentationClassification(plan: Plan, locale?: Locale): string {
  return `${locale ? presentationText(plan.classification, locale) : CLASSIFICATION_NAMES[plan.classification]} (${plan.classification})`;
}
export function presentationFooter(plan: Plan, locale?: Locale): string {
  return `${presentationText('responsible', locale)}: ${plan.document.meta.responsible || presentationText('unknown', locale)} · ${presentationText('update', locale)}: ${plan.document.meta.lastUpdate || plan.updatedAt.slice(0, 10)} · ${presentationText('version', locale)} ${plan.version}`;
}
export const PRESENTATION_MONTHS = {
  'pt-BR': ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'],
  en: ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],
  it: ['Gen','Feb','Mar','Apr','Mag','Giu','Lug','Ago','Set','Ott','Nov','Dic'],
} as const;
