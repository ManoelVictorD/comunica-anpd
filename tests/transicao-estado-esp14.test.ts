import { describe, expect, it } from 'vitest';
import { transicaoPermitida } from '../src/domain/incidente.js';
import type { StatusIncidente } from '../src/domain/incidente.js';

// ESP-14 (ISTQB 4.2.4), 2026-12-26: máquina de estados do incidente.
// Estados: rascunho, em_analise, comunicado_anpd,
// comunicado_titulares, encerrado. Transições válidas do modelo:
// rascunho para em_analise e encerrado; em_analise para
// comunicado_anpd, rascunho e encerrado; comunicado_anpd para
// comunicado_titulares e encerrado; comunicado_titulares para
// encerrado. São 8 transições válidas de 25 pares possíveis.
// Cobertura: 8 de 8 válidas conferidas e 6 inválidas tentadas,
// incluindo pular a ANPD, voltar depois de comunicado e sair do
// estado final encerrado.
const VALIDAS: Array<[StatusIncidente, StatusIncidente]> = [
  ['rascunho', 'em_analise'],
  ['rascunho', 'encerrado'],
  ['em_analise', 'comunicado_anpd'],
  ['em_analise', 'rascunho'],
  ['em_analise', 'encerrado'],
  ['comunicado_anpd', 'comunicado_titulares'],
  ['comunicado_anpd', 'encerrado'],
  ['comunicado_titulares', 'encerrado'],
];

const INVALIDAS: Array<[StatusIncidente, StatusIncidente]> = [
  ['rascunho', 'comunicado_anpd'],
  ['rascunho', 'comunicado_titulares'],
  ['comunicado_anpd', 'em_analise'],
  ['comunicado_titulares', 'comunicado_anpd'],
  ['encerrado', 'rascunho'],
  ['encerrado', 'em_analise'],
];

describe('transição de estado do incidente (ESP-14)', () => {
  it('todas as transições válidas do modelo são permitidas', () => {
    for (const [de, para] of VALIDAS) {
      expect(transicaoPermitida(de, para), `${de} para ${para}`).toBe(true);
    }
  });

  it('transições inválidas são recusadas, inclusive sair de encerrado', () => {
    for (const [de, para] of INVALIDAS) {
      expect(transicaoPermitida(de, para), `${de} para ${para}`).toBe(false);
    }
  });

  it('caminho feliz completo anda estado a estado até encerrar', () => {
    const caminho: StatusIncidente[] = [
      'rascunho',
      'em_analise',
      'comunicado_anpd',
      'comunicado_titulares',
      'encerrado',
    ];
    for (let i = 0; i + 1 < caminho.length; i += 1) {
      expect(transicaoPermitida(caminho[i], caminho[i + 1])).toBe(true);
    }
  });
});
