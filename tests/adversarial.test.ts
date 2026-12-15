import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarIncidente, http, incidenteValido, multipartBody, startTestApp, type TestContext } from './helpers.js';

let ctx: TestContext;
let ctxLimite: TestContext;

beforeAll(async () => {
  ctx = await startTestApp();
  // App com limite de criação baixo, para provar o rate limiting (B8).
  ctxLimite = await startTestApp({ RATE_LIMIT_CREATE_PER_MIN: 2, RATE_LIMIT_GLOBAL_PER_MIN: 100 });
});

afterAll(async () => {
  await ctx.cleanup();
  await ctxLimite.cleanup();
});

describe('teste adversário', () => {
  it('payload XSS na descrição é guardado como texto e devolvido como JSON (sem execução)', async () => {
    const payload = '<script>alert("xss")</script><img src=x onerror=alert(1)>';
    const criado = await criarIncidente(ctx, { titulo: 'XSS', descricao: payload });
    const res = await http(ctx, 'GET', `/api/v1/incidentes/${criado.id}`);
    expect(res.status).toBe(200);
    // O valor volta literal no JSON — o painel o exibe com textContent,
    // nunca com innerHTML, então nada executa.
    expect(res.json<{ descricao: string }>().descricao).toBe(payload);
    expect(res.headers.get('content-type')).toContain('application/json');
  });
  it('tentativa de injeção SQL no título vira texto comum', async () => {
    const payload = "'; DROP TABLE incidentes; --";
    const criado = await criarIncidente(ctx, { titulo: payload });
    expect(criado.id).toBeTruthy();
    const lista = await http(ctx, 'GET', '/api/v1/incidentes?limit=100');
    expect(lista.status).toBe(200);
    expect(lista.json<{ total: number }>().total).toBeGreaterThan(0);
  });
  it('nome de arquivo com path traversal não escapa do diretório de evidências', async () => {
    const criado = await criarIncidente(ctx, { titulo: 'Traversal' });
    const conteudo = Buffer.from('%PDF-1.7\nprova\n', 'utf8');
    const { body, contentType } = multipartBody(
      {},
      { arquivo: { filename: '../../etc/passwd.pdf', contentType: 'application/pdf', data: conteudo } },
    );
    const res = await http(ctx, 'POST', `/api/v1/incidentes/${criado.id}/evidencias`, {
      headers: { 'Content-Type': contentType },
      body,
    });
    expect(res.status).toBe(201);
    const meta = res.json<{ nomeOriginal: string }>();
    // O parser multipart (busboy) já descarta os diretórios do nome —
    // o que importa é que nada escapa do diretório de evidências.
    expect(meta.nomeOriginal).toBe('passwd.pdf');
    const download = await http(
      ctx,
      'GET',
      `/api/v1/incidentes/${criado.id}/evidencias/${res.json<{ id: string }>().id}/download`,
    );
    expect(download.status).toBe(200);
    expect(download.headers.get('content-disposition')).not.toContain('..');
    expect(download.headers.get('content-disposition')).toContain('passwd.pdf');
  });
  it('payload gigante é cortado (413), sem travar o servidor', async () => {
    const gigante = 'x'.repeat(2 * 1024 * 1024);
    const res = await http(ctx, 'POST', '/api/v1/incidentes', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(incidenteValido({ descricao: gigante })),
    });
    expect([400, 413]).toContain(res.status);
    const health = await http(ctx, 'GET', '/health');
    expect(health.status).toBe(200);
  });
  it('UUID inválido na rota retorna 400 genérico', async () => {
    const res = await http(ctx, 'GET', '/api/v1/incidentes/nao-e-um-uuid');
    expect(res.status).toBe(400);
    expect(res.json<{ erro: { codigo: string } }>().erro.codigo).toBe('ENTRADA_INVALIDA');
  });
  it('rate limiting: 3ª criação em 1 minuto com limite 2 retorna 429', async () => {
    const corpo = JSON.stringify(incidenteValido({ titulo: 'Limite' }));
    const headers = { 'Content-Type': 'application/json' };
    expect((await http(ctxLimite, 'POST', '/api/v1/incidentes', { headers, body: corpo })).status).toBe(201);
    expect((await http(ctxLimite, 'POST', '/api/v1/incidentes', { headers, body: corpo })).status).toBe(201);
    const terceira = await http(ctxLimite, 'POST', '/api/v1/incidentes', { headers, body: corpo });
    expect(terceira.status).toBe(429);
  });
  it('erro 404 não vaza stack trace nem caminho interno', async () => {
    const res = await http(ctx, 'GET', '/api/v1/rota-que-nao-existe');
    expect(res.status).toBe(404);
    expect(res.text).not.toContain('node_modules');
    expect(res.text).not.toContain('/home/');
    expect(res.text).not.toContain('Error:');
  });
});

describe('trava anti DNS-rebinding (A55, auditoria 15/12/2026)', () => {
  it('Host de domínio atacante (rebinding para 127.0.0.1) é recusado com 403', async () => {
    const res = await ctx.app.inject({
      method: 'GET', url: '/api/v1/incidentes',
      headers: { host: 'atacante.example' },
    });
    expect(res.statusCode).toBe(403);
  });
  it('Origin não local é recusada com 403 mesmo com Host local', async () => {
    const res = await ctx.app.inject({
      method: 'POST', url: '/api/v1/incidentes',
      headers: { host: '127.0.0.1', origin: 'https://atacante.example', 'content-type': 'application/json' },
      payload: JSON.stringify(incidenteValido()),
    });
    expect(res.statusCode).toBe(403);
  });
  it('Host e Origin locais seguem funcionando', async () => {
    const res = await ctx.app.inject({
      method: 'GET', url: '/health',
      headers: { host: '127.0.0.1', origin: 'http://127.0.0.1:3000' },
    });
    expect(res.statusCode).toBe(200);
  });
});
