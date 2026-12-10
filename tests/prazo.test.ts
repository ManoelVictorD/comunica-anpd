import { describe, expect, it } from 'vitest';
import { calcularPrazo } from '../src/domain/prazo.js';

describe('prazo de 3 dias úteis (Res. CD/ANPD nº 15/2024, art. 6º)', () => {
  it('conhecimento numa segunda: limite na quinta', () => {
    const r = calcularPrazo({ dataConhecimento: '2026-12-07', hoje: '2026-12-07' });
    expect(r.diasUteis).toBe(3);
    expect(r.dataLimite).toBe('2026-12-10');
    expect(r.status).toBe('dentro_do_prazo');
    expect(r.diasRestantes).toBe(3);
  });
  it('conhecimento numa sexta: pula o fim de semana', () => {
    const r = calcularPrazo({ dataConhecimento: '2026-12-04', hoje: '2026-12-04' });
    expect(r.dataLimite).toBe('2026-12-09');
    expect(r.finsDeSemanaPulados).toBe(2);
  });
  it('conhecimento antes do Natal: pula o feriado de 25/12', () => {
    const r = calcularPrazo({ dataConhecimento: '2026-12-23', hoje: '2026-12-23' });
    // 24/12 (qui), 25/12 feriado, 28/12 (seg), 29/12 (ter)
    expect(r.dataLimite).toBe('2026-12-29');
    expect(r.feriadosNoIntervalo.map((f) => f.data)).toContain('2026-12-25');
  });
  it('conhecimento na véspera do Natal: limite em 30/12', () => {
    const r = calcularPrazo({ dataConhecimento: '2026-12-24', hoje: '2026-12-24' });
    expect(r.dataLimite).toBe('2026-12-30');
  });
  it('conhecimento no próprio feriado: conta a partir do dia seguinte', () => {
    const r = calcularPrazo({ dataConhecimento: '2026-12-25', hoje: '2026-12-25' });
    expect(r.dataLimite).toBe('2026-12-30');
  });
  it('agente de pequeno porte: 6 dias úteis', () => {
    const r = calcularPrazo({ dataConhecimento: '2026-12-07', pequenoPorte: true, hoje: '2026-12-07' });
    expect(r.diasUteis).toBe(6);
    expect(r.dataLimite).toBe('2026-12-15');
  });
  it('complementação: 20 dias úteis', () => {
    const r = calcularPrazo({ dataConhecimento: '2026-12-07', hoje: '2026-12-07' });
    expect(r.dataLimiteComplementacao).toBe('2027-01-06');
  });
  it('status vence_hoje no dia do limite', () => {
    const r = calcularPrazo({ dataConhecimento: '2026-12-07', hoje: '2026-12-10' });
    expect(r.status).toBe('vence_hoje');
    expect(r.diasRestantes).toBe(0);
  });
  it('status vencido depois do limite, com dias negativos', () => {
    const r = calcularPrazo({ dataConhecimento: '2026-12-07', hoje: '2026-12-14' });
    expect(r.status).toBe('vencido');
    // 11/12 (sex) e 14/12 (seg) já passaram do limite 10/12
    expect(r.diasRestantes).toBe(-2);
  });
  it('feriado extra (municipal) empurra o prazo', () => {
    const r = calcularPrazo({
      dataConhecimento: '2026-12-07',
      feriadosExtras: ['2026-12-08'],
      hoje: '2026-12-07',
    });
    expect(r.dataLimite).toBe('2026-12-11');
  });
  it('excluir o Corpus Christi (ponto facultativo) conta o dia como útil', () => {
    const comCorpus = calcularPrazo({ dataConhecimento: '2026-06-01', hoje: '2026-06-01' });
    expect(comCorpus.dataLimite).toBe('2026-06-05');
    const semCorpus = calcularPrazo({
      dataConhecimento: '2026-06-01',
      feriadosExcluidos: ['2026-06-04'],
      hoje: '2026-06-01',
    });
    expect(semCorpus.dataLimite).toBe('2026-06-04');
  });
  it('data inválida rejeita', () => {
    expect(() => calcularPrazo({ dataConhecimento: '2026-13-40' })).toThrow();
    expect(() => calcularPrazo({ dataConhecimento: '09/12/2026' })).toThrow();
  });
});
