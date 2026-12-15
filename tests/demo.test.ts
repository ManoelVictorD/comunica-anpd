/**
 * Demonstração estática (demo/): o porte em JavaScript puro tem que
 * produzir EXATAMENTE os mesmos resultados que o domínio real em
 * src/domain/ — prazo, checklist e textos. Qualquer divergência aqui
 * é falha: a demo mostraria um prazo ou um texto diferente do que a
 * API calcula.
 */
import { describe, expect, it } from 'vitest';
import { calcularPrazo as calcularPrazoDominio } from '../src/domain/prazo.js';
import { feriadosNacionais as feriadosDominio } from '../src/domain/feriados.js';
import { montarChecklist as montarChecklistDominio } from '../src/domain/incidente.js';
import {
  gerarComunicacaoAnpd as gerarAnpdDominio,
  gerarComunicacaoTitular as gerarTitularDominio,
} from '../src/domain/comunicacao.js';
import type { Incidente } from '../src/domain/incidente.js';
import {
  AUDITORIA_EXEMPLO,
  EVIDENCIAS_EXEMPLO,
  EXEMPLO,
  calcularPrazo,
  feriadosNacionais,
  gerarComunicacaoAnpd,
  gerarComunicacaoTitular,
  hojeEmBrasilia,
  montarChecklist,
} from '../demo/demo.js';

const HOJE_FIXO = '2026-12-10';

/** Datas que exercitam fins de semana, feriados e virada de ano. */
const DATAS_PRAZO = [
  '2026-12-09', // quarta — exemplo (limite 14/12)
  '2026-12-23', // quarta antes do Natal (limite 29/12, Natal no intervalo)
  '2026-12-24', // véspera de Natal
  '2026-12-31', // véspera de Ano Novo
  '2027-01-01', // feriado — conhecimento no feriado
  '2026-04-01', // semana da Páscoa (Sexta Santa 03/04)
  '2026-04-03', // Sexta-feira Santa
  '2026-06-03', // véspera de Corpus Christi (04/06, ponto facultativo)
  '2026-11-19', // véspera do feriado de 20/11
  '2026-02-17', // semana do Carnaval (terça 17/02)
  '2026-12-12', // sábado
  '2026-12-13', // domingo
];

describe('demo: feriados nacionais', () => {
  it('lista os mesmos feriados do domínio, ano a ano', () => {
    for (const ano of [2025, 2026, 2027, 2028]) {
      expect(feriadosNacionais(ano)).toEqual(feriadosDominio(ano));
    }
  });

  it('2026 tem 12 feriados nacionais (9 fixos + 3 móveis)', () => {
    expect(feriadosNacionais(2026)).toHaveLength(12);
    expect(feriadosNacionais(2026).map((f) => f.data)).toContain('2026-12-25');
    expect(feriadosNacionais(2026).find((f) => f.data === '2026-06-04')?.pontoFacultativo).toBe(true);
  });
});

describe('demo: cálculo do prazo', () => {
  it.each(DATAS_PRAZO)('data %s — igual ao domínio (3 e 6 dias úteis)', (data) => {
    for (const pequenoPorte of [false, true]) {
      const esperado = calcularPrazoDominio({ dataConhecimento: data, pequenoPorte, hoje: HOJE_FIXO });
      expect(calcularPrazo({ dataConhecimento: data, pequenoPorte, hoje: HOJE_FIXO })).toEqual(esperado);
    }
  });

  it('exemplo: conhecimento 09/12/2026 → limite 14/12/2026, complementação 08/01/2027', () => {
    const prazo = calcularPrazo({ dataConhecimento: '2026-12-09', hoje: HOJE_FIXO });
    expect(prazo.dataLimite).toBe('2026-12-14');
    expect(prazo.dataLimiteComplementacao).toBe('2027-01-08');
    expect(prazo.status).toBe('dentro_do_prazo');
    expect(prazo.diasRestantes).toBe(2);
    expect(prazo.diasUteis).toBe(3);
  });

  it('exemplo como agente de pequeno porte: limite 17/12/2026', () => {
    const prazo = calcularPrazo({ dataConhecimento: '2026-12-09', pequenoPorte: true, hoje: HOJE_FIXO });
    expect(prazo.dataLimite).toBe('2026-12-17');
    expect(prazo.diasUteis).toBe(6);
  });

  it('Natal no intervalo é listado como feriado', () => {
    const prazo = calcularPrazo({ dataConhecimento: '2026-12-23', hoje: HOJE_FIXO });
    expect(prazo.dataLimite).toBe('2026-12-29');
    expect(prazo.feriadosNoIntervalo).toEqual([
      { data: '2026-12-25', nome: 'Natal', pontoFacultativo: false },
    ]);
  });

  it('rejeita data inválida', () => {
    expect(() => calcularPrazo({ dataConhecimento: '2026-13-40', hoje: HOJE_FIXO })).toThrow();
  });
});

describe('demo: incidente de exemplo', () => {
  it('o prazo do exemplo bate com o domínio', () => {
    const prazo = calcularPrazo({ dataConhecimento: EXEMPLO.dataConhecimento, hoje: HOJE_FIXO });
    expect(prazo.dataLimite).toBe(EXEMPLO.dataLimite);
  });

  it('checklist idêntico ao domínio: 10/10 obrigatórios, completo', () => {
    const esperado = montarChecklistDominio(EXEMPLO as Incidente, false);
    expect(montarChecklist(EXEMPLO, false)).toEqual(esperado);
    expect(esperado.completo).toBe(true);
    expect(esperado.presentes).toBe(10);
    expect(esperado.obrigatorios).toBe(10);
    expect(esperado.itens).toHaveLength(12);
  });

  it('checklist com prazo vencido exige o motivo da demora', () => {
    const esperado = montarChecklistDominio(EXEMPLO as Incidente, true);
    expect(montarChecklist(EXEMPLO, true)).toEqual(esperado);
    expect(esperado.completo).toBe(false);
    expect(esperado.itens.find((i) => i.codigo === 'motivo_demora')?.presente).toBe(false);
  });

  it('comunicação à ANPD idêntica à do domínio, texto a texto', () => {
    expect(gerarComunicacaoAnpd(EXEMPLO, HOJE_FIXO)).toBe(gerarAnpdDominio(EXEMPLO as Incidente, HOJE_FIXO));
  });

  it('modelo ao titular idêntico ao do domínio, texto a texto', () => {
    expect(gerarComunicacaoTitular(EXEMPLO)).toBe(gerarTitularDominio(EXEMPLO as Incidente));
  });

  it('comunicação à ANPD traz o prazo e a base legal', () => {
    const texto = gerarComunicacaoAnpd(EXEMPLO, HOJE_FIXO);
    const prazo = calcularPrazo({ dataConhecimento: EXEMPLO.dataConhecimento, hoje: HOJE_FIXO });
    const formatar = (data: string) => data.split('-').reverse().join('/');
    expect(texto).toContain(formatar(prazo.dataLimite));
    expect(texto).toContain(formatar(prazo.dataLimiteComplementacao));
    expect(texto).toContain('Resolução CD/ANPD nº 15');
    expect(texto).toContain(EXEMPLO.protocolo);
  });

  it('exemplo nunca está vencido: datas relativas a hoje (regressão 15/12/2026)', () => {
    const prazo = calcularPrazo({
      dataConhecimento: EXEMPLO.dataConhecimento,
      hoje: hojeEmBrasilia(),
    });
    expect(prazo.status).not.toBe('vencido');
    expect(montarChecklist(EXEMPLO, prazo.status === 'vencido').completo).toBe(true);
  });
});

describe('demo: dados fictícios de evidências e auditoria', () => {
  it('evidências têm SHA-256 com 64 hexadecimais', () => {
    expect(EVIDENCIAS_EXEMPLO).toHaveLength(2);
    for (const ev of EVIDENCIAS_EXEMPLO) {
      expect(ev.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(ev.tamanhoBytes).toBeGreaterThan(0);
    }
  });

  it('trilha de auditoria tem 4 registros fictícios com hash de 64 hexadecimais', () => {
    expect(AUDITORIA_EXEMPLO).toHaveLength(4);
    for (const reg of AUDITORIA_EXEMPLO) {
      expect(reg.hash).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('o exemplo é marcado como fictício em todos os campos de pessoa/empresa', () => {
    expect(EXEMPLO.controladorNome).toContain('Fictício');
    expect(EXEMPLO.encarregadoNome).toContain('Exemplo');
    expect(EXEMPLO.controladorEmail).toContain('exemplo-ficticio');
  });
});
