import { t } from './i18n';

// Exact domain messages only: do not translate arbitrary exceptions or plan content.
const fixedMessages: ReadonlyMap<string, string> = new Map([
  'Informe o nome do plano (até 250 caracteres).',
  'Preencha o início e o fim do cronograma com datas válidas.',
  'O fim do cronograma deve ser igual ou posterior ao início.',
  'Informe uma data válida para Hoje.',
  'Revise a referência SOP legada.',
  'Revise as dimensões de apresentação do cronograma.',
  'A altura da barra deve caber na linha, com pelo menos 2 px de margem.',
  'Informe o nome de cada grupo.',
  'Informe o nome de cada componente (até 300 caracteres).',
  'A ordem do componente deve ser um inteiro maior ou igual a zero.',
  'O grupo do componente não está disponível.',
  'Informe o nome de cada marco (até 300 caracteres).',
  'Informe o nome de cada atividade (até 300 caracteres).',
  'Selecione um componente válido para a atividade.',
  'A sublinha deve ser um inteiro entre 0 e 100.',
  'Informe o nome de cada marcador.',
  'A informação do ícone deve ter até 200 caracteres.',
  'Revise as datas do período de atraso.',
  'Revise o texto e a posição da anotação.',
  'O componente selecionado na OPR não está disponível.',
  'Revise o título, a cor e a escala da apresentação.',
  'Cada componente deve possuir somente um relatório na apresentação.',
  'O componente selecionado na apresentação não está disponível.',
  'Revise a identificação do relatório por componente.',
  'Mantenha o cronograma como primeira seção visível e até oito seções por relatório.',
  'Revise os campos das seções da apresentação.',
  'Revise as referências selecionadas na apresentação.',
  'As atividades da apresentação devem pertencer ao componente do relatório.',
  'Use somente uma imagem PNG ou JPEG local válida na apresentação.',
  'Revise as datas e referências do plano.',
  // slideEditsError returns these summaries; schema internals are not UI messages.
  'Revise os objetos, imagens e posições dos slides.',
  'O slide deve pertencer a um componente disponível.',
  'O cronograma deve usar somente o componente do próprio slide.',
  // Fixed anchor errors can propagate through builderError's catch unchanged.
  'Cadastre o milestone SOP com uma data antes de usar semanas do SOP.',
  'Há mais de um milestone SOP. Use uma referência explícita ao evento.',
  'Data absoluta inválida.',
  'Deslocamento de semanas inválido.',
  'Há um ciclo nas âncoras de eventos.',
].map(source => [source, source] as const));

export function translateBuilderError(message: string): string {
  const source = fixedMessages.get(message);
  if (source !== undefined) return t(source);
  const activity = /^A atividade ([\s\S]+) termina antes de começar\.$/.exec(message);
  return activity ? t('A atividade {0} termina antes de começar.', [activity[1]]) : message;
}
