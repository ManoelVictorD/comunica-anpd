import { describe, expect, it } from 'vitest';
import { feriadosNacionais, pascoa } from '../src/domain/feriados.js';

describe('Páscoa (Computus gregoriano)', () => {
  it('2026: domingo de Páscoa em 05/04/2026', () => {
    expect(pascoa(2026).toISOString().slice(0, 10)).toBe('2026-04-05');
  });
  it('2027: domingo de Páscoa em 28/03/2027', () => {
    expect(pascoa(2027).toISOString().slice(0, 10)).toBe('2027-03-28');
  });
  it('2025: domingo de Páscoa em 20/04/2025', () => {
    expect(pascoa(2025).toISOString().slice(0, 10)).toBe('2025-04-20');
  });
});

describe('feriados nacionais', () => {
  it('2026 tem 12 feriados (9 fixos + 3 móveis)', () => {
    expect(feriadosNacionais(2026)).toHaveLength(12);
  });
  it('Carnaval 2026 é 17/02 (terça-feira)', () => {
    const carnaval = feriadosNacionais(2026).find((f) => f.nome.startsWith('Carnaval'));
    expect(carnaval?.data).toBe('2026-02-17');
    expect(carnaval?.pontoFacultativo).toBe(false);
  });
  it('Sexta-feira Santa 2026 é 03/04', () => {
    const santa = feriadosNacionais(2026).find((f) => f.nome.startsWith('Sexta-feira'));
    expect(santa?.data).toBe('2026-04-03');
  });
  it('Corpus Christi 2026 é 04/06 e é ponto facultativo', () => {
    const corpus = feriadosNacionais(2026).find((f) => f.nome.startsWith('Corpus'));
    expect(corpus?.data).toBe('2026-06-04');
    expect(corpus?.pontoFacultativo).toBe(true);
  });
  it('20/11 é feriado nacional (Lei 14.759/2023)', () => {
    const zumbi = feriadosNacionais(2026).find((f) => f.data === '2026-11-20');
    expect(zumbi?.nome).toContain('Zumbi');
    expect(zumbi?.pontoFacultativo).toBe(false);
  });
  it('Natal 2026 é 25/12 e a lista vem ordenada', () => {
    const lista = feriadosNacionais(2026);
    expect(lista[lista.length - 1].data).toBe('2026-12-25');
    const datas = lista.map((f) => f.data);
    expect([...datas].sort()).toEqual(datas);
  });
  it('Carnaval 2027 é 09/02', () => {
    const carnaval = feriadosNacionais(2027).find((f) => f.nome.startsWith('Carnaval'));
    expect(carnaval?.data).toBe('2027-02-09');
  });
});
