/**
 * Regressão 2026-12-21 (AUD-06, varredura semanal): o ajv padrão do
 * Fastify coagia tipo ("10" -> 10) e apagava campo desconhecido antes
 * do Zod strict, e dataConhecimento no futuro era aceita (201) com o
 * prazo legal calculado de uma data que ainda não aconteceu.
 * Contrato: tipo errado, campo extra e conhecimento futuro são 400;
 * querystring continua chegando como texto e validada no Zod.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  TOKENS_TESTE,
  dataRelativa,
  incidenteValido,
  startTestApp,
  type TestContext,
} from './helpers.js';

let ctx: TestContext;
const op = { authorization: `Bearer ${TOKENS_TESTE.operador}`, 'content-type': 'application/json' };
const post = (body: unknown) =>
  fetch(`${ctx.baseUrl}/api/v1/incidentes`, { method: 'POST', headers: op, body: JSON.stringify(body) });

beforeAll(async () => { ctx = await startTestApp(); });
afterAll(async () => { await ctx.cleanup(); });

describe('AUD-06 validação de servidor (21/12/2026)', () => {
  it('número como texto não é coagido em silêncio', async () => {
    const res = await post(incidenteValido({ titularesAfetados: '10' }));
    expect(res.status).toBe(400);
  });
  it('campo desconhecido não é apagado em silêncio', async () => {
    const res = await post(incidenteValido({ campoInventado: 'x' }));
    expect(res.status).toBe(400);
  });
  it('PATCH com mass assignment (status/id) é recusado', async () => {
    const criado = await (await post(incidenteValido())).json() as { id: string };
    const res = await fetch(`${ctx.baseUrl}/api/v1/incidentes/${criado.id}`, {
      method: 'PATCH', headers: op,
      body: JSON.stringify({ status: 'encerrado', id: 'hackeado' }),
    });
    expect(res.status).toBe(400);
  });
  it('dataConhecimento no futuro é recusada', async () => {
    const res = await post(incidenteValido({ dataConhecimento: dataRelativa(30) }));
    expect(res.status).toBe(400);
  });
  it('querystring limit/offset em texto segue válida', async () => {
    const res = await fetch(`${ctx.baseUrl}/api/v1/incidentes?limit=5&offset=0`, { headers: op });
    expect(res.status).toBe(200);
  });
  it('querystring limit fora da faixa segue recusada pelo Zod', async () => {
    const res = await fetch(`${ctx.baseUrl}/api/v1/incidentes?limit=999999`, { headers: op });
    expect(res.status).toBe(400);
  });
});

for (const arquivo of ['demo/styles.css', 'src/panel/styles.css']) {
  describe(`${arquivo} alvos de toque (AUD-03 21/12/2026)`, () => {
    const css = readFileSync(arquivo, 'utf8');
    it('checkbox com alvo mínimo de 24px (WCAG 2.5.8)', () => {
      expect(css).toMatch(/\.check-linha input \{[^}]*width: 24px; height: 24px/);
      expect(css).toMatch(/\.categorias input \{[^}]*width: 24px; height: 24px/);
    });
    it('links do topo com alvo de 44px', () => {
      expect(css).toMatch(/\.topo-links a \{[^}]*min-height: 44px/);
    });
  });
}
