import { describe, expect, it } from 'vitest';
import { isoWeek, monthGrid, monthShift } from '../../shared/calendar';

describe('Calendário com semanas ISO', () => {
  it('identifica a semana do exemplo e do dia selecionado', () => {
    expect(monthGrid(2026, 8).map(row => row.week)).toEqual([36, 37, 38, 39, 40, 41]);
    expect(isoWeek('2026-10-14')).toEqual({ week: 42, year: 2026 });
  });
  it('conserva o ano da semana nas transições de janeiro e dezembro', () => {
    expect(isoWeek('2021-01-01')).toEqual({ week: 53, year: 2020 });
    expect(isoWeek('2024-12-30')).toEqual({ week: 1, year: 2025 });
    expect(monthGrid(2021, 0)[0]).toMatchObject({ start: '2020-12-28', week: 53, year: 2020 });
  });
  it('inclui fevereiro bissexto e os dias vizinhos sem duplicação', () => {
    const days = monthGrid(2024, 1).flatMap(row => row.days);
    expect(days.filter(day => day.inMonth)).toHaveLength(29);
    expect(days.find(day => day.date === '2024-02-29')).toEqual({ date: '2024-02-29', day: 29, inMonth: true });
    expect(days[0]).toEqual({ date: '2024-01-29', day: 29, inMonth: false });
    expect(new Set(days.map(day => day.date)).size).toBe(42);
  });
  it('gera seis semanas consecutivas, de segunda a domingo, sem depender do fuso', () => {
    for (let month = 0; month < 12; month++) {
      const rows = monthGrid(2026, month);
      expect(rows).toHaveLength(6);
      for (const row of rows) {
        expect(row.days).toHaveLength(7);
        expect(new Date(`${row.start}T00:00:00Z`).getUTCDay()).toBe(1);
        expect(row.days[0].date).toBe(row.start);
        expect(isoWeek(row.start)).toEqual({ week: row.week, year: row.year });
      }
      const dates = rows.flatMap(row => row.days.map(day => +new Date(`${day.date}T00:00:00Z`)));
      for (let index = 1; index < dates.length; index++) expect(dates[index] - dates[index - 1]).toBe(86_400_000);
    }
  });
  it('rejeita datas incompletas e dias que não existem, sem normalizá-los', () => {
    for (const date of ['', '2026-1-01', '14/10/2026', '2026-02-29', '2024-02-30', '2026-13-01', '0000-01-01']) expect(isoWeek(date)).toBeNull();
    expect(isoWeek('0001-01-01')).toEqual({ week: 1, year: 1 });
    expect(isoWeek('0099-01-01')).toEqual({ week: 1, year: 99 });
  });
  it('navega entre dezembro e janeiro e respeita os limites de ano', () => {
    expect(monthShift(2026, 11, 1)).toEqual({ year: 2027, month: 0 });
    expect(monthShift(2026, 0, -1)).toEqual({ year: 2025, month: 11 });
    expect(monthShift(2026, 0, 24)).toEqual({ year: 2028, month: 0 });
    expect(monthShift(1, 0, -1)).toBeNull();
    expect(monthShift(9999, 11, 1)).toBeNull();
  });
  it('não gera grades nem navega com parâmetros inválidos', () => {
    for (const [year, month] of [[0, 0], [10000, 0], [2026, -1], [2026, 12], [2026.5, 0], [2026, 0.5], [NaN, 0]]) {
      expect(monthGrid(year, month)).toEqual([]);
      expect(monthShift(year, month, 1)).toBeNull();
    }
    expect(monthShift(2026, 0, 0.5)).toBeNull();
    expect(monthShift(2026, 0, Infinity)).toBeNull();
    expect(monthShift(2026, 0, Number.MAX_SAFE_INTEGER)).toBeNull();
  });
});
