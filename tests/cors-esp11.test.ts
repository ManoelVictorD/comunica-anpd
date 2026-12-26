import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';
import type { TestContext } from './helpers.js';

// ESP-11 (OWASP WSTG-CLNT-07), 2026-12-26: a API é consumida pelo
// painel da mesma origem e por clientes com token, sem CORS liberado.
// Origem estranha, nula e parecida nunca são refletidas em
// Access-Control-Allow-Origin e credencial nunca é liberada.
let ctx: TestContext;

beforeAll(async () => {
  ctx = await startTestApp();
});

afterAll(async () => {
  await ctx.cleanup();
});

describe('CORS (ESP-11)', () => {
  it.each([
    'https://site-estranho.example',
    'null',
    'http://127.0.0.1.evil.example',
  ])('origem %s não é refletida nem ganha credencial', async (origin) => {
    const resposta = await fetch(`${ctx.baseUrl}/health`, {
      headers: { origin },
    });
    expect(resposta.headers.get('access-control-allow-origin')).not.toBe(
      origin,
    );
    expect(resposta.headers.get('access-control-allow-origin')).not.toBe('*');
    expect(
      resposta.headers.get('access-control-allow-credentials'),
    ).not.toBe('true');
  });
});
