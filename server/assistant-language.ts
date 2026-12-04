import { userLocale, type Locale } from '../shared/locale.js';

// Only generated text is localized. Values are inserted once and never translated.
const messages = {
  saved: ['Plano salvo {0}', 'Saved plan {0}', 'Piano salvato {0}'],
  demo: ['Dados demonstrativos. ', 'Demonstration data. ', 'Dati dimostrativi. '],
  snapshot: ['Documento na versão salva {0} (V{0}) do plano “{1}” ({2}), atualização {3}. Riscos e entregáveis são registros atuais recuperados nesta consulta, independentes da versão do documento. Não inclui alterações ainda não salvas nem comprova aprovação corporativa.', 'Document at saved version {0} (V{0}) of plan “{1}” ({2}), updated {3}. Risks and deliverables are current records retrieved for this query, independent of the document version. Unsaved changes are excluded; this does not prove corporate approval.', 'Documento alla versione salvata {0} (V{0}) del piano “{1}” ({2}), aggiornamento {3}. Rischi e deliverable sono registrazioni attuali recuperate per questa consultazione, indipendenti dalla versione del documento. Le modifiche non salvate sono escluse; questo non dimostra un’approvazione aziendale.'],
  context: ['Contexto e limites da consulta\nConsulta determinística local — {0}.\nData da consulta: {1} (America/Sao_Paulo).', 'Query context and limits\nLocal deterministic query — {0}.\nQuery date: {1} (America/Sao_Paulo).', 'Contesto e limiti della consultazione\nConsultazione deterministica locale — {0}.\nData della consultazione: {1} (America/Sao_Paulo).'],
  limit: ['Exibindo {0} de {1} itens; {2} omitidos. Consulte a lista completa no plano.', 'Showing {0} of {1} items; {2} omitted. See the complete list in the plan.', 'Visualizzati {0} di {1} elementi; {2} omessi. Consultare l’elenco completo nel piano.'],
  unresolved: ['data não resolvida ({0})', 'unresolved date ({0})', 'data non risolta ({0})'],
  unresolvedSop: ['não resolvido ({0})', 'unresolved ({0})', 'non risolto ({0})'],
  absentReference: ['referência ausente', 'missing reference', 'riferimento mancante'],
  invalidDate: ['data não informada ou inválida', 'date missing or invalid', 'data mancante o non valida'],
  notProvided: ['não informado', 'not provided', 'non indicato'],
  noAction: ['não informada', 'not provided', 'non indicata'],
  open: ['aberto', 'open', 'aperto'], mitigated: ['mitigado', 'mitigated', 'mitigato'], closed: ['encerrado', 'closed', 'chiuso'],
  low: ['baixa', 'low', 'bassa'], medium: ['média', 'medium', 'media'], high: ['alta', 'high', 'alta'],
  pending: ['pendente', 'pending', 'in sospeso'], in_progress: ['em andamento', 'in progress', 'in corso'], done: ['concluído', 'completed', 'completato'],
  planned: ['planejada', 'planned', 'pianificata'], ongoing: ['em andamento', 'in progress', 'in corso'], delayed: ['atrasada', 'delayed', 'in ritardo'], concluded: ['concluída', 'completed', 'completata'], concluded_delay: ['concluída com atraso', 'completed late', 'completata in ritardo'], attention: ['atenção', 'attention', 'attenzione'],
  on_track: ['no prazo', 'on track', 'nei tempi previsti'], risk: ['risco', 'risk', 'rischio'],
  riskLine: ['- {0} [{1}]: {2}, severidade {3}. {4}\n  Ação registrada: {5} Responsável: {6}; prazo: {7}.', '- {0} [{1}]: {2}, severity {3}. {4}\n  Recorded action: {5} Owner: {6}; due date: {7}.', '- {0} [{1}]: {2}, gravità {3}. {4}\n  Azione registrata: {5} Responsabile: {6}; scadenza: {7}.'],
  actions: ['Ações de acompanhamento ({0}):', 'Follow-up actions ({0}):', 'Azioni di follow-up ({0}):'],
  actionLine: ['  {0} ({1}; responsável: {2}; prazo: {3}; {4})', '  {0} ({1}; owner: {2}; due date: {3}; {4})', '  {0} ({1}; responsabile: {2}; scadenza: {3}; {4})'],
  noEvidence: ['sem evidência', 'no evidence', 'senza evidenza'],
  noRecordedEvidence: ['sem evidência registrada', 'no recorded evidence', 'senza evidenza registrata'],
  evidence: ['evidência: {0}', 'evidence: {0}', 'evidenza: {0}'],
  comment: ['; comentário: {0}', '; comment: {0}', '; commento: {0}'],
  deliveryLine: ['- {0} [{1}]: {2}{3}; prazo: {4}; responsável: {5}; {6}{7}.', '- {0} [{1}]: {2}{3}; due date: {4}; owner: {5}; {6}{7}.', '- {0} [{1}]: {2}{3}; scadenza: {4}; responsabile: {5}; {6}{7}.'],
  summary: ['Resumo: status registrado {0}; {1} componentes, {2} atividades e {3} eventos. {4} entregáveis pendentes ({5} P1), {6} vencidos na data da consulta, {7} entregáveis sem evidência e {8} riscos não encerrados.\nSinais das atividades ({9}):\n{10}.', 'Summary: recorded status {0}; {1} components, {2} activities and {3} events. {4} pending deliverables ({5} P1), {6} overdue on the query date, {7} deliverables without evidence and {8} risks not closed.\nActivity signals ({9}):\n{10}.', 'Riepilogo: stato registrato {0}; {1} componenti, {2} attività e {3} eventi. {4} deliverable in sospeso ({5} P1), {6} scaduti alla data della consultazione, {7} deliverable senza evidenza e {8} rischi non chiusi.\nSegnali delle attività ({9}):\n{10}.'],
  noSignals: ['nenhuma atividade registrada como atrasada ou em atenção', 'no activity recorded as delayed or needing attention', 'nessuna attività registrata in ritardo o in attenzione'],
  risks: ['Riscos e mitigação registrados ({0}):\n{1}\nSugestão de revisão humana: conferir ações, responsáveis, prazos e evidências; não há mitigação automática.', 'Recorded risks and mitigation ({0}):\n{1}\nSuggested human review: check actions, owners, due dates and evidence; mitigation is not automatic.', 'Rischi e mitigazione registrati ({0}):\n{1}\nRevisione umana suggerita: verificare azioni, responsabili, scadenze ed evidenze; la mitigazione non è automatica.'],
  noRisks: ['Nenhum risco correspondente registrado no plano; isso não comprova ausência de riscos.', 'No matching risk recorded in the plan; this does not prove the absence of risks.', 'Nessun rischio corrispondente registrato nel piano; questo non dimostra l’assenza di rischi.'],
  deliveries: ['Entregáveis{0}{1} ({2}):\n{3}{4}\nP1 é uma sinalização para avaliação humana, não uma aprovação.', 'Deliverables{0}{1} ({2}):\n{3}{4}\nP1 is a signal for human assessment, not an approval.', 'Deliverable{0}{1} ({2}):\n{3}{4}\nP1 è un segnale per la valutazione umana, non un’approvazione.'],
  overdue: [' vencidos/atrasados', ' overdue/delayed', ' scaduti/in ritardo'], withoutEvidence: [' sem evidência', ' without evidence', ' senza evidenza'],
  noDeliveries: ['Nenhum entregável correspondente registrado; ausência de cadastro não comprova conclusão.', 'No matching deliverable recorded; absence of records does not prove completion.', 'Nessun deliverable corrispondente registrato; l’assenza di registrazioni non dimostra il completamento.'],
  overdueCriterion: ['Critério: prazo válido anterior a {0} (dia atual do servidor em São Paulo) e status diferente de concluído. Prazo de hoje ainda não é vencido; prazo ausente/ inválido não permite avaliar atraso.', 'Criterion: valid due date before {0} (current server day in São Paulo) and status other than completed. A due date of today is not overdue; a missing/invalid due date cannot establish delay.', 'Criterio: scadenza valida precedente a {0} (giorno attuale del server a São Paulo) e stato diverso da completato. Una scadenza di oggi non è scaduta; una scadenza mancante/non valida non permette di valutare il ritardo.'],
  noEvents: ['nenhum marco/evento cadastrado', 'no milestone/event recorded', 'nessun milestone/evento registrato'],
  riskGap: ['risco “{0}” sem ação', 'risk “{0}” without an action', 'rischio “{0}” senza azione'],
  deliveryGap: ['entregável “{0}” sem prazo válido ou responsável', 'deliverable “{0}” without a valid due date or owner', 'deliverable “{0}” senza scadenza valida o responsabile'],
  sopGap: ['referência SOP ausente ou não resolvida', 'SOP reference missing or unresolved', 'riferimento SOP mancante o non risolto'],
  gaps: ['Dados ausentes ({0}):\n{1}. Evidência insuficiente deve ser conferida com o responsável.', 'Missing data ({0}):\n{1}. Insufficient evidence must be checked with the owner.', 'Dati mancanti ({0}):\n{1}. Le evidenze insufficienti devono essere verificate con il responsabile.'],
  noGaps: ['nenhuma outra lacuna identificada nestes campos', 'no other gap identified in these fields', 'nessun’altra lacuna identificata in questi campi'],
  upcoming: ['Próximos marcos/eventos ({0}): datas resolvidas iguais ou posteriores a {1} (data da consulta).\n{2}\nEventos com data não resolvida ({3}):\n{4}\nDatas não resolvidas exigem conferir a referência; não foram consideradas futuras nem passadas.', 'Upcoming milestones/events ({0}): resolved dates on or after {1} (query date).\n{2}\nEvents with unresolved dates ({3}):\n{4}\nUnresolved dates require checking the reference; they were classified as neither future nor past.', 'Prossimi milestone/eventi ({0}): date risolte uguali o successive a {1} (data della consultazione).\n{2}\nEventi con data non risolta ({3}):\n{4}\nLe date non risolte richiedono la verifica del riferimento; non sono state considerate future né passate.'],
  noUpcoming: ['Nenhum próximo evento com data resolvida cadastrado.', 'No upcoming event with a resolved date recorded.', 'Nessun prossimo evento con data risolta registrato.'],
  none: ['Nenhum.', 'None.', 'Nessuno.'],
  dates: ['Datas calculadas pelo motor a partir das âncoras salvas ({0} eventos, {1} atividades). Referência SOP: {2}.\n{3}\nDatas não resolvidas exigem corrigir a referência; nenhuma data ou regra foi estimada.', 'Dates calculated by the engine from saved anchors ({0} events, {1} activities). SOP reference: {2}.\n{3}\nUnresolved dates require correcting the reference; no date or rule was estimated.', 'Date calcolate dal motore a partire dalle ancore salvate ({0} eventi, {1} attività). Riferimento SOP: {2}.\n{3}\nLe date non risolte richiedono la correzione del riferimento; nessuna data o regola è stata stimata.'],
  missingEvent: ['O evento {0} não está cadastrado neste plano.', 'Event {0} is not recorded in this plan.', 'L’evento {0} non è registrato in questo piano.'],
  noDates: ['Nenhum evento ou atividade cadastrado.', 'No event or activity recorded.', 'Nessun evento o attività registrato.'],
  priorityRisk: ['Revisar risco de severidade alta: {0}. Ação registrada: {1}', 'Review high-severity risk: {0}. Recorded action: {1}', 'Rivedere il rischio di gravità alta: {0}. Azione registrata: {1}'],
  priorityOverdue: ['Revisar entregável vencido{0}: {1}; prazo {2} anterior à data da consulta {3}.', 'Review overdue deliverable{0}: {1}; due date {2} before the query date {3}.', 'Rivedere il deliverable scaduto{0}: {1}; scadenza {2} precedente alla data della consultazione {3}.'],
  priorityP1: ['Avaliar P1 pendente: {0}; prazo {1}.', 'Assess pending P1: {0}; due date {1}.', 'Valutare P1 in sospeso: {0}; scadenza {1}.'],
  priorityEvidence: ['Conferir evidência ausente: {0} ({1}).', 'Check missing evidence: {0} ({1}).', 'Verificare l’evidenza mancante: {0} ({1}).'],
  priorityActivity: ['Revisar atividade {0}: {1}.', 'Review {0} activity: {1}.', 'Rivedere l’attività {0}: {1}.'],
  priorities: ['Prioridades sugeridas por triagem determinística ({0} sinais), sujeitas à avaliação humana:\n{1}\nCritérios usados: riscos abertos de severidade alta, entregáveis vencidos (prazo anterior a {2}), demais P1 pendentes, evidência ausente e atividades atrasadas/em atenção. Essa ordem é uma sugestão local, não uma regra corporativa ou avaliação de modelo.', 'Priorities suggested by deterministic triage ({0} signals), subject to human assessment:\n{1}\nCriteria: open high-severity risks, overdue deliverables (due date before {2}), other pending P1, missing evidence and delayed/attention activities. This order is a local suggestion, not a corporate rule or model assessment.', 'Priorità suggerite dal triage deterministico ({0} segnali), soggette alla valutazione umana:\n{1}\nCriteri: rischi aperti di gravità alta, deliverable scaduti (scadenza precedente a {2}), altri P1 in sospeso, evidenze mancanti e attività in ritardo/in attenzione. Questo ordine è un suggerimento locale, non una regola aziendale o una valutazione di un modello.'],
  noPriorities: ['Nenhum desses sinais foi registrado. Confira o cadastro com o responsável antes de concluir que não há pendências.', 'None of these signals was recorded. Check the records with the owner before concluding there are no pending items.', 'Nessuno di questi segnali è stato registrato. Verificare i dati con il responsabile prima di concludere che non vi siano elementi in sospeso.'],
  help: ['Você pode consultar: “Resuma o plano”, “Quais riscos e ações de mitigação?”, “Quais P1 pendentes?”, “Quais entregáveis estão sem evidência?”, “Quais datas dos marcos?” e “Quais prioridades?”. As consultas usam apenas este plano salvo. Para uma proposta revisável, indique um evento existente e uma data explícita, por exemplo: “Mover SOP para 2027-12-20”. Criar a proposta não aplica a edição; a confirmação revalida permissão, reserva e versão.', 'You can ask: “Summarize the plan”, “Risks and mitigation actions”, “Pending P1”, “Deliverables without evidence”, “Milestone dates” and “Priorities”. Queries use only this saved plan. For a reviewable proposal, specify an existing event and an explicit date, for example: “Mover SOP para 2027-12-20”. Creating a proposal does not apply the edit; confirmation rechecks permission, reservation and version.', 'Puoi chiedere: “Riassumi il piano”, “Rischi e azioni di mitigazione”, “P1 in sospeso”, “Deliverable senza evidenza”, “Date dei milestone” e “Priorità”. Le consultazioni usano solo questo piano salvato. Per una proposta da rivedere, indicare un evento esistente e una data esplicita, ad esempio: “Mover SOP para 2027-12-20”. Creare una proposta non applica la modifica; la conferma verifica nuovamente permesso, prenotazione e versione.'],
  unsafe: ['Este pedido envolve autorização, aplicação ou ação externa que o assistente não executa nem propõe. Use o fluxo específico de permissões ou revisão do plano com o responsável autorizado. Para consultar sem alterar, peça um resumo, riscos, pendências ou datas do plano salvo.', 'This request involves authorization, application or an external action that the assistant does not perform or propose. Use the permissions or plan review workflow with the authorized owner. For a read-only query, ask for a summary, risks, pending items or saved plan dates.', 'Questa richiesta riguarda autorizzazione, applicazione o un’azione esterna che l’assistente non esegue né propone. Utilizzare il flusso di permessi o revisione del piano con il responsabile autorizzato. Per consultare senza modificare, chiedere un riepilogo, rischi, elementi in sospeso o date del piano salvato.'],
  singleChange: ['Nenhuma alteração foi feita. Selecione o plano e indique uma única mudança com evento existente e data explícita, por exemplo: “Mover SOP para 2027-12-20”. Para mudanças múltiplas ou ambíguas, detalhe cada alvo no editor e revise os impactos.', 'No change was made. Select the plan and specify a single change with an existing event and explicit date, for example: “Mover SOP para 2027-12-20”. For multiple or ambiguous changes, specify each target in the editor and review the impacts.', 'Nessuna modifica è stata effettuata. Selezionare il piano e indicare una sola modifica con evento esistente e data esplicita, ad esempio: “Mover SOP para 2027-12-20”. Per modifiche multiple o ambigue, specificare ogni obiettivo nell’editor e rivedere gli impatti.'],
  noServing: ['Model Serving não está configurado para interpretar esse comando. Nenhuma alteração foi feita. No modo de regras, indique um único evento existente e uma data explícita, por exemplo: “Mover SOP para 2027-12-20”. Para outras alterações, use o editor do plano e revise antes de salvar.', 'Model Serving is not configured to interpret this command. No change was made. In rules mode, specify one existing event and an explicit date, for example: “Mover SOP para 2027-12-20”. For other changes, use the plan editor and review before saving.', 'Model Serving non è configurato per interpretare questo comando. Nessuna modifica è stata effettuata. In modalità regole, indicare un solo evento esistente e una data esplicita, ad esempio: “Mover SOP para 2027-12-20”. Per altre modifiche, utilizzare l’editor del piano e rivedere prima di salvare.'],
  catalog: ['Consulta determinística ao catálogo local — {0}.\n\n', 'Deterministic local catalog query — {0}.\n\n', 'Consultazione deterministica del catalogo locale — {0}.\n\n'],
  pendingValidation: [' (Referência pendente de validação.)', ' (Reference pending validation.)', ' (Riferimento in attesa di validazione.)'],
  insufficient: ['Não encontrei evidência suficiente no catálogo autorizado. Consulte os referenciais e registre a dúvida para validação humana. ', 'I found insufficient evidence in the authorized catalog. Consult the references and record the question for human validation. ', 'Non ho trovato evidenze sufficienti nel catalogo autorizzato. Consultare i riferimenti e registrare la domanda per la validazione umana. '],
  planQueries: ['Você também pode pedir resumo, riscos, P1 pendentes, evidências ausentes ou datas do plano salvo.', 'You can also ask for a summary, risks, pending P1, missing evidence or saved plan dates.', 'Puoi anche chiedere un riepilogo, rischi, P1 in sospeso, evidenze mancanti o date del piano salvato.'],
  selectPlan: ['Selecione um plano autorizado para consultar resumo, riscos, pendências e datas.', 'Select an authorized plan to query its summary, risks, pending items and dates.', 'Selezionare un piano autorizzato per consultarne riepilogo, rischi, elementi in sospeso e date.'],
  selectPlanEdit: ['Selecione um PDP salvo que você possa editar e descreva a mudança desejada. A IA preparará uma proposta para sua revisão e confirmação.', 'Select a saved PDP you can edit and describe the desired change. AI will prepare a proposal for your review and confirmation.', 'Seleziona un PDP salvato che puoi modificare e descrivi la modifica desiderata. L’IA preparerà una proposta da verificare e confermare.'],
  forbiddenEdit: ['Você pode consultar este plano, mas não propor sua edição.', 'You can query this plan but cannot propose edits.', 'Puoi consultare questo piano, ma non proporne modifiche.'],
  badDate: ['A data indicada não é válida.', 'The specified date is invalid.', 'La data indicata non è valida.'],
  ambiguousEvent: ['O evento solicitado não existe ou é ambíguo neste plano.', 'The requested event does not exist or is ambiguous in this plan.', 'L’evento richiesto non esiste o è ambiguo in questo piano.'],
  updateTitle: ['Atualizar {0}', 'Update {0}', 'Aggiornare {0}'],
  explicit: ['Comando explícito interpretado por regra determinística; revise datas e impactos antes de confirmar.', 'Explicit command interpreted by a deterministic rule; review dates and impacts before confirming.', 'Comando esplicito interpretato da una regola deterministica; rivedere date e impatti prima di confermare.'],
  conflict: ['Plano alterado durante a elaboração da proposta.', 'The plan changed while the proposal was being prepared.', 'Il piano è stato modificato durante la preparazione della proposta.'],
  prepared: ['Preparei uma proposta de alteração. Confira a comparação e confirme para aplicar; o plano ainda não foi modificado.', 'I prepared a change proposal. Review the comparison and confirm to apply it; the plan has not been modified.', 'Ho preparato una proposta di modifica. Rivedere il confronto e confermare per applicarla; il piano non è ancora stato modificato.'],
  modelContract: ['Resposta do assistente incompatível.', 'Incompatible assistant response.', 'Risposta dell’assistente incompatibile.'],
  unauthorizedProposal: ['Proposta recusada por falta de autorização.', 'Proposal rejected due to missing authorization.', 'Proposta rifiutata per mancanza di autorizzazione.'],
  readOnlyProposal: ['Uma consulta de leitura não pode gerar proposta.', 'A read-only query cannot generate a proposal.', 'Una consultazione in sola lettura non può generare una proposta.'],
  proposalTitle: ['Proposta de atualização', 'Update proposal', 'Proposta di aggiornamento'],
  newEvent: ['novo', 'new', 'nuovo'],
  activityChanged: ['Atividade {0}: {1}', 'Activity {0}: {1}', 'Attività {0}: {1}'],
  changed: ['alterada', 'changed', 'modificata'], added: ['adicionada', 'added', 'aggiunta'], removed: ['removida', 'removed', 'rimossa'],
  oprChanged: ['OPR {0}: alterada', 'OPR {0}: changed', 'OPR {0}: modificata'],
  oprRemoved: ['OPR {0}: removida', 'OPR {0}: removed', 'OPR {0}: rimossa'],
  structureChanged: ['Configuração ou estrutura do documento alterada.', 'Document configuration or structure changed.', 'Configurazione o struttura del documento modificata.'],
  eventRemoved: ['Evento {0}: removido', 'Event {0}: removed', 'Evento {0}: rimosso'],
  metaChanged: ['Configuração do cronograma: alterado', 'Schedule configuration: changed', 'Configurazione del cronoprogramma: modificata'],
  groupsChanged: ['Grupos: alterado', 'Groups: changed', 'Gruppi: modificati'],
  componentsChanged: ['Componentes: alterado', 'Components: changed', 'Componenti: modificati'],
  sopMissing: ['Cadastre o milestone SOP com uma data antes de usar semanas do SOP.', 'Record the SOP milestone with a date before using SOP weeks.', 'Registrare il milestone SOP con una data prima di usare le settimane SOP.'],
  sopAmbiguous: ['Há mais de um milestone SOP. Use uma referência explícita ao evento.', 'There is more than one SOP milestone. Use an explicit event reference.', 'Esiste più di un milestone SOP. Usare un riferimento esplicito all’evento.'],
  anchorDate: ['Data absoluta inválida.', 'Invalid absolute date.', 'Data assoluta non valida.'],
  anchorWeeks: ['Deslocamento de semanas inválido.', 'Invalid week offset.', 'Offset di settimane non valido.'],
  anchorCycle: ['Há um ciclo nas âncoras de eventos.', 'There is a cycle in the event anchors.', 'È presente un ciclo nelle ancore degli eventi.'],
  anchorMissing: ['Evento de referência {0} ausente.', 'Reference event {0} is missing.', 'Evento di riferimento {0} mancante.'],
} as const;

export type AssistantTextKey = keyof typeof messages;
export function assistantText(locale: Locale, key: AssistantTextKey, ...values: (string | number)[]): string {
  const template = messages[key][{ 'pt-BR': 0, en: 1, it: 2 }[userLocale({ language: locale })]];
  return template.replace(/\{(\d+)\}/g, (_, index: string) => String(values[Number(index)] ?? ''));
}

/** Locale is selected exclusively from validated identity preferences, never from a query. */
export function modelLanguage(locale: Locale): string {
  return { 'pt-BR': 'português brasileiro (pt-BR)', en: 'English (en)', it: 'Italiano (it)' }[userLocale({ language: locale })];
}

export function anchorError(error: unknown, locale: Locale): string {
  const message = error instanceof Error ? error.message : '';
  if (locale === 'pt-BR') return message || assistantText(locale, 'absentReference');
  for (const key of ['sopMissing', 'sopAmbiguous', 'anchorDate', 'anchorWeeks', 'anchorCycle'] as const) {
    if (message === messages[key][0]) return assistantText(locale, key);
  }
  const missing = message.match(/^Evento de referência (.*) ausente\.$/s);
  return missing ? assistantText(locale, 'anchorMissing', missing[1]) : assistantText(locale, 'absentReference');
}

/** Fixed read-only intent aliases; does not rewrite or translate the user's question. */
export function readIntent(query: string) {
  const test = (pattern: RegExp) => pattern.test(query);
  return {
    summary: test(/\b(summary|summarize|summarise|overview|plan status|riepilogo|riassumi|riassunto|panoramica|stato del piano)\b/),
    risks: test(/\b(risks?|mitigation|rischi|rischio|mitigazione)\b/),
    deliveries: test(/\b(deliverables?|pending|evidence|missing data|consegne|consegna|in sospeso|pendenti|evidenza|evidenze|dati mancanti)\b/),
    missingEvidence: test(/\b(missing evidence|without evidence|no evidence|missing data|senza evidenza|senza evidenze|evidenze mancanti|evidenza mancante|dati mancanti)\b/),
    gaps: test(/\b(missing data|dati mancanti)\b/),
    pending: test(/\b(pending|in sospeso|pendenti)\b/),
    all: test(/\b(all|tutti|tutte)\b/),
    closed: test(/\b(closed|chiusi|chiuso)\b/),
    mitigated: test(/\b(mitigated|mitigati|mitigato)\b/),
    completed: test(/\b(completed|completati|completato|conclusi)\b/),
    evidence: test(/\b(evidence|evidenza|evidenze)\b/),
    overdue: test(/\b(overdue|late|scaduti|scadute|in ritardo)\b/),
    dates: test(/\b(dates?|due dates?|when|milestones?|schedule|date|scadenze|quando|eventi|cronoprogramma)\b/),
    upcoming: test(/\b((upcoming|next) (milestones?|events?|dates?)|prossimi (milestone|eventi)|prossime (date|scadenze))\b/),
    priorities: test(/\b(priorities|priority|prioritize|prioritise|next steps|next actions|recommendations|priorita|prossimi passi|prossime azioni|raccomandazioni)\b/),
    help: test(/\b(help|aiuto|how to use|come usare)\b/),
  };
}
