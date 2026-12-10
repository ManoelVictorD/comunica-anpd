import { describe, expect, it } from 'vitest';
import { avaliarRisco } from '../src/domain/risco.js';

const base = {
  afetaSignificativamente: true,
  categoriasDados: ['cadastral'],
  titularesAfetados: 100,
  titularesVulneraveis: 0,
  largaEscala: false,
  dadoSobSigilo: false,
};

describe('risco relevante (art. 5º da Res. CD/ANPD nº 15/2024)', () => {
  it('dado sensível + afetação significativa = risco relevante', () => {
    const r = avaliarRisco({ ...base, categoriasDados: ['sensivel_saude'] });
    expect(r.riscoRelevante).toBe(true);
    expect(r.fatores.find((f) => f.codigo === 'a')?.presente).toBe(true);
  });
  it('dado financeiro + afetação significativa = risco relevante', () => {
    const r = avaliarRisco({ ...base, categoriasDados: ['financeiro'] });
    expect(r.riscoRelevante).toBe(true);
    expect(r.fatores.find((f) => f.codigo === 'c')?.presente).toBe(true);
  });
  it('dado de autenticação = risco relevante', () => {
    const r = avaliarRisco({ ...base, categoriasDados: ['autenticacao'] });
    expect(r.riscoRelevante).toBe(true);
  });
  it('criança/adolescente entre os afetados = risco relevante', () => {
    const r = avaliarRisco({ ...base, titularesVulneraveis: 3 });
    expect(r.riscoRelevante).toBe(true);
    expect(r.fatores.find((f) => f.codigo === 'b')?.presente).toBe(true);
  });
  it('larga escala (10.000+ titulares) = risco relevante', () => {
    const r = avaliarRisco({ ...base, titularesAfetados: 10000 });
    expect(r.riscoRelevante).toBe(true);
    expect(r.fatores.find((f) => f.codigo === 'f')?.presente).toBe(true);
  });
  it('dado sob sigilo = risco relevante', () => {
    const r = avaliarRisco({ ...base, dadoSobSigilo: true });
    expect(r.riscoRelevante).toBe(true);
  });
  it('sem fator do art. 5º = sem risco relevante, mesmo com afetação', () => {
    const r = avaliarRisco(base);
    expect(r.riscoRelevante).toBe(false);
    expect(r.justificativa).toContain('art. 5º');
  });
  it('sem afetação significativa = sem risco relevante, mesmo com dado sensível', () => {
    const r = avaliarRisco({
      ...base,
      afetaSignificativamente: false,
      categoriasDados: ['sensivel_saude'],
    });
    expect(r.riscoRelevante).toBe(false);
  });
  it('a justificativa cita a base legal', () => {
    const r = avaliarRisco({ ...base, categoriasDados: ['financeiro'] });
    expect(r.justificativa).toContain('Res. CD/ANPD nº 15/2024');
    expect(r.justificativa).toContain('3 dias úteis');
  });
});
