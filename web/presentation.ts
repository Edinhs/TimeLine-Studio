import { t } from './i18n';
/** Rótulos de apresentação: os códigos dos contratos continuam intactos. */
export function typeLabel(value: string): string {
  const labels: Record<string, string> = { vehicle: 'Veículo', platform: 'Plataforma', module: 'Módulo', propulsion: 'Propulsão', functional: 'Funcional', supplier: 'Fornecedor', reskin: 'Renovação visual', launcher: 'Lançamento', custom: 'Personalizado' };
  return labels[value] ? t(labels[value]) : value;
}
export function normalizeSearch(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
}
export function eventLabel(value: string): string {
  const labels: Record<string, string> = { milestone: 'Marco', review: 'Revisão', focus: 'Focus', style_event: 'Evento de estilo', custom: 'Personalizado' };
  return labels[value] ? t(labels[value]) : value;
}
