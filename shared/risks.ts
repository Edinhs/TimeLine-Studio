import type { Risk, RiskLevel, RiskHistory } from './types';
export const riskLabels: Record<RiskLevel, string> = { low: 'Baixo', medium: 'Médio', high: 'Alto', critical: 'Crítico', unassessed: 'Não avaliado' };
export function riskScore(probability?: number, impact?: number): number | null {
  return Number.isInteger(probability) && Number.isInteger(impact) && probability! >= 1 && probability! <= 5 && impact! >= 1 && impact! <= 5 ? probability! * impact! : null;
}
export function riskLevel(score: number | null): RiskLevel { return score === null ? 'unassessed' : score >= 18 ? 'critical' : score >= 11 ? 'high' : score >= 6 ? 'medium' : 'low'; }
export function topRisks(risks: Risk[]): Risk[] { return risks.filter(r => r.status !== 'closed' && riskScore(r.probability, r.impact) !== null).sort((a,b) => riskScore(b.probability,b.impact)! - riskScore(a.probability,a.impact)! || a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id)).slice(0,5); }
const civilMonth = (instant: string | Date) => new Date(instant).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0,7);
export function riskEvolution(history: RiskHistory[], through = civilMonth(new Date())) {
  const ordered = [...history].sort((a,b) => a.at.localeCompare(b.at) || a.revision-b.revision);
  if (!ordered.length) return [];
  const start = civilMonth(ordered[0].at), months: string[] = [];
  for (let month = start; month <= through; ) { months.push(month); const [y,m] = month.split('-').map(Number); month = m === 12 ? `${y+1}-01` : `${y}-${String(m+1).padStart(2,'0')}`; }
  return months.map(month => { const latest = new Map<string, RiskHistory>(); for (const event of ordered) if (civilMonth(event.at) <= month) latest.set(event.riskId,event); const counts: Record<RiskLevel,number> = {low:0,medium:0,high:0,critical:0,unassessed:0}; let mitigated=0,closed=0; for(const risk of latest.values()) { if(risk.status==='closed') closed++; else {counts[riskLevel(riskScore(risk.probability,risk.impact))]++; if(risk.status==='mitigated') mitigated++;} } return {month, ...counts, total:Object.values(counts).reduce((a,b)=>a+b,0),mitigated,closed}; });
}
