/**
 * Autenticação/autorização (correção 17/12/2026, ESP-11/12/13):
 * nenhum endpoint com dado responde sem token válido; papel
 * insuficiente é 403; força bruta é 429; boot sem token em produção
 * ou fora de loopback não sobe (fail-closed); negação e leitura
 * sensível entram na trilha sem vazar segredo.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { analisarTokens, autenticar, papelExigido, resolverAuth } from '../src/auth.js';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import {
  TOKENS_TESTE,
  criarIncidente,
  http,
  incidenteValido,
  multipartBody,
  startTestApp,
  type TestContext,
} from './helpers.js';

let ctx: TestContext;
let incidenteId: string;
let evidenciaId: string;

beforeAll(async () => {
  // Freio alto aqui: a tabela de 401 faz 24 negações; o freio em si
  // é provado no teste de força bruta com limite próprio.
  ctx = await startTestApp({ RATE_LIMIT_AUTH_FAILURES_PER_MIN: 1000 });
  const criado = await criarIncidente(ctx);
  incidenteId = criado.id;
  const { body, contentType } = multipartBody(
    {},
    { arquivo: { filename: 'prova.txt', contentType: 'text/plain', data: Buffer.from('prova\n') } },
  );
  const ev = await http(ctx, 'POST', `/api/v1/incidentes/${incidenteId}/evidencias`, {
    headers: { 'Content-Type': contentType },
    body,
  });
  evidenciaId = ev.json<{ id: string }>().id;
});

afterAll(async () => {
  await ctx.cleanup();
});

/** Todos os endpoints com dado (método, caminho, corpo?). */
function endpointsSensíveis(): Array<[string, string, string?]> {
  const id = incidenteId;
  return [
    ['GET', '/api/v1/openapi.json'],
    ['GET', '/docs'],
    ['GET', '/api/v1/feriados?ano=2026'],
    ['POST', '/api/v1/prazo', JSON.stringify({ dataConhecimento: '2026-12-17' })],
    ['POST', '/api/v1/risco/avaliar', JSON.stringify({})],
    ['POST', '/api/v1/incidentes', JSON.stringify(incidenteValido())],
    ['GET', '/api/v1/incidentes'],
    ['GET', `/api/v1/incidentes/${id}`],
    ['PATCH', `/api/v1/incidentes/${id}`, JSON.stringify({ titulo: 'x' })],
    ['POST', `/api/v1/incidentes/${id}/transicao`, JSON.stringify({ status: 'em_analise' })],
    ['GET', `/api/v1/incidentes/${id}/checklist`],
    ['GET', `/api/v1/incidentes/${id}/comunicacao-anpd`],
    ['GET', `/api/v1/incidentes/${id}/comunicacao-titular`],
    ['POST', `/api/v1/incidentes/${id}/evidencias`],
    ['GET', `/api/v1/incidentes/${id}/evidencias`],
    ['GET', `/api/v1/incidentes/${id}/evidencias/${evidenciaId}/download`],
    ['GET', '/api/v1/auditoria'],
    ['GET', '/api/v1/auditoria/verificar'],
    ['GET', '/api/v1/metricas'],
  ];
}

describe('sem autenticação: 401 em todo endpoint sensível', () => {
  it('tabela completa de endpoints recusa sem token', async () => {
    for (const [metodo, caminho, corpo] of endpointsSensíveis()) {
      const res = await http(ctx, metodo, caminho, {
        papel: null,
        headers: corpo ? { 'Content-Type': 'application/json' } : undefined,
        body: corpo,
      });
      expect(res.status, `${metodo} ${caminho}`).toBe(401);
      expect(res.headers.get('www-authenticate')).toContain('Bearer');
      expect(res.text).not.toContain('INC-');
    }
  });

  it('token errado, malformado ou de outro esquema também é 401', async () => {
    for (const cabecalho of [
      'Bearer token-errado-com-mais-de-trinta-caracteres',
      'Bearer',
      'Basic dXNlcjpwYXNz',
      TOKENS_TESTE.admin,
      `Bearer ${TOKENS_TESTE.admin} extra`,
    ]) {
      const res = await http(ctx, 'GET', '/api/v1/incidentes', {
        headers: { Authorization: cabecalho },
      });
      expect(res.status, cabecalho.slice(0, 20)).toBe(401);
    }
  });

  it('rota desconhecida sem token é 401 (sem enumerar rotas); com token é 404', async () => {
    expect((await http(ctx, 'GET', '/api/v1/nao-existe', { papel: null })).status).toBe(401);
    expect((await http(ctx, 'GET', '/api/v1/nao-existe')).status).toBe(404);
  });

  it('caminho codificado/variação não escapa da autenticação nem do papel', async () => {
    for (const caminho of [
      '/api%2Fv1%2Fincidentes',
      '/api/v1/auditoria/',
      '/api/v1/metricas/',
      '/API/V1/INCIDENTES',
      '/api/v1/incidentes?token=qualquer',
    ]) {
      const sem = await http(ctx, 'GET', caminho, { papel: null });
      expect(sem.status, caminho).toBe(401);
      const leitor = await http(ctx, 'GET', caminho, { papel: 'leitor' });
      expect(leitor.text, caminho).not.toContain('acesso_negado');
      if (caminho.includes('auditoria') || caminho.includes('metricas')) {
        expect([403, 404], caminho).toContain(leitor.status);
      }
    }
  });

  it('/health e a casca do painel seguem públicos, sem dado', async () => {
    const health = await http(ctx, 'GET', '/health', { papel: null });
    expect(health.status).toBe(200);
    expect(health.text).not.toContain('INC-');
    const painel = await http(ctx, 'GET', '/', { papel: null });
    expect(painel.status).toBe(200);
    expect(painel.text).toContain('form-acesso');
  });
});

describe('autorização por papel (menor privilégio)', () => {
  it('leitor lê, mas não escreve (403 em POST/PATCH/upload)', async () => {
    expect((await http(ctx, 'GET', '/api/v1/incidentes', { papel: 'leitor' })).status).toBe(200);
    expect((await http(ctx, 'GET', `/api/v1/incidentes/${incidenteId}`, { papel: 'leitor' })).status).toBe(200);
    const criar = await http(ctx, 'POST', '/api/v1/incidentes', {
      papel: 'leitor',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(incidenteValido()),
    });
    expect(criar.status).toBe(403);
    expect(criar.json<{ erro: { codigo: string } }>().erro.codigo).toBe('SEM_PERMISSAO');
    const patch = await http(ctx, 'PATCH', `/api/v1/incidentes/${incidenteId}`, {
      papel: 'leitor',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ titulo: 'tentativa' }),
    });
    expect(patch.status).toBe(403);
    const { body, contentType } = multipartBody(
      {},
      { arquivo: { filename: 'x.txt', contentType: 'text/plain', data: Buffer.from('x\n') } },
    );
    const upload = await http(ctx, 'POST', `/api/v1/incidentes/${incidenteId}/evidencias`, {
      papel: 'leitor',
      headers: { 'Content-Type': contentType },
      body,
    });
    expect(upload.status).toBe(403);
  });

  it('operador escreve, mas não vê auditoria nem métricas (403)', async () => {
    const criado = await http(ctx, 'POST', '/api/v1/incidentes', {
      papel: 'operador',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(incidenteValido({ titulo: 'Do operador' })),
    });
    expect(criado.status).toBe(201);
    expect((await http(ctx, 'GET', '/api/v1/auditoria', { papel: 'operador' })).status).toBe(403);
    expect((await http(ctx, 'GET', '/api/v1/auditoria/verificar', { papel: 'operador' })).status).toBe(403);
    expect((await http(ctx, 'GET', '/api/v1/metricas', { papel: 'operador' })).status).toBe(403);
    expect((await http(ctx, 'GET', '/api/v1/auditoria', { papel: 'leitor' })).status).toBe(403);
  });

  it('admin acessa auditoria e métricas', async () => {
    expect((await http(ctx, 'GET', '/api/v1/auditoria')).status).toBe(200);
    const metricas = await http(ctx, 'GET', '/api/v1/metricas');
    expect(metricas.status).toBe(200);
    expect(metricas.json<{ incidentes: number }>().incidentes).toBeGreaterThan(0);
    expect(metricas.text).not.toContain('INC-');
  });

  it('matriz papelExigido cobre público/leitor/operador/admin', () => {
    expect(papelExigido('GET', '/health')).toBeNull();
    expect(papelExigido('GET', '/')).toBeNull();
    expect(papelExigido('GET', '/api/v1/incidentes')).toBe('leitor');
    expect(papelExigido('POST', '/api/v1/incidentes')).toBe('operador');
    expect(papelExigido('DELETE', '/api/v1/incidentes/x')).toBe('operador');
    expect(papelExigido('GET', '/api/v1/auditoria')).toBe('admin');
    expect(papelExigido('GET', '/api/v1/metricas')).toBe('admin');
    expect(papelExigido('GET', '/docs')).toBe('leitor');
  });
});

describe('auditoria de acesso', () => {
  it('negação e leitura sensível entram na trilha, sem segredo', async () => {
    await http(ctx, 'GET', `/api/v1/incidentes/${incidenteId}/comunicacao-anpd`, { papel: 'leitor' });
    await http(ctx, 'GET', `/api/v1/incidentes/${incidenteId}/evidencias/${evidenciaId}/download`, {
      papel: 'operador',
    });
    const trilha = await http(ctx, 'GET', '/api/v1/auditoria?limit=100');
    const texto = trilha.text;
    expect(texto).toContain('acesso_negado');
    expect(texto).toContain('leitor-teste');
    expect(texto).toContain('operador-teste');
    for (const segredo of Object.values(TOKENS_TESTE)) {
      expect(texto).not.toContain(segredo);
    }
    const verificar = await http(ctx, 'GET', '/api/v1/auditoria/verificar');
    expect(verificar.json<{ integra: boolean }>().integra).toBe(true);
  });
});

describe('força bruta e idempotência', () => {
  it('falhas repetidas de autenticação viram 429', async () => {
    const ctxFreio = await startTestApp({ RATE_LIMIT_AUTH_FAILURES_PER_MIN: 3 });
    try {
      for (let i = 0; i < 3; i += 1) {
        const res = await http(ctxFreio, 'GET', '/api/v1/incidentes', {
          headers: { Authorization: 'Bearer chute-errado-com-mais-de-trinta-chars' },
        });
        expect(res.status).toBe(401);
      }
      const bloqueado = await http(ctxFreio, 'GET', '/api/v1/incidentes', {
        headers: { Authorization: 'Bearer chute-errado-com-mais-de-trinta-chars' },
      });
      expect(bloqueado.status).toBe(429);
      expect(bloqueado.headers.get('retry-after')).toBe('60');
    } finally {
      await ctxFreio.cleanup();
    }
  });

  it('Idempotency-Key: retry do mesmo operador não duplica o incidente', async () => {
    const headers = { 'Content-Type': 'application/json', 'Idempotency-Key': 'chave-retry-teste-123' };
    const corpo = JSON.stringify(incidenteValido({ titulo: 'Idempotente' }));
    const primeiro = await http(ctx, 'POST', '/api/v1/incidentes', { papel: 'operador', headers, body: corpo });
    expect(primeiro.status).toBe(201);
    const segundo = await http(ctx, 'POST', '/api/v1/incidentes', { papel: 'operador', headers, body: corpo });
    expect(segundo.status).toBe(200);
    expect(segundo.json<{ id: string }>().id).toBe(primeiro.json<{ id: string }>().id);
    const invalida = await http(ctx, 'POST', '/api/v1/incidentes', {
      papel: 'operador',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'curta' },
      body: corpo,
    });
    expect(invalida.status).toBe(400);
  });
});

describe('configuração fail-closed', () => {
  const base = { DATA_DIR: '/tmp/comunica-anpd-auth-test', PORT: 0 };

  it('produção sem API_TOKENS não sobe', () => {
    expect(() => resolverAuth(loadConfig({ ...base, NODE_ENV: 'production', HOST: '127.0.0.1' })))
      .toThrow(/API_TOKENS/);
  });

  it('HOST fora de loopback sem API_TOKENS não sobe', () => {
    expect(() => resolverAuth(loadConfig({ ...base, NODE_ENV: 'development', HOST: '0.0.0.0' })))
      .toThrow(/API_TOKENS/);
  });

  it('loopback fora de produção gera token efêmero que autentica como admin', () => {
    const auth = resolverAuth(loadConfig({ ...base, NODE_ENV: 'development', HOST: '127.0.0.1' }));
    expect(auth.tokenEfemero).toBeTruthy();
    expect(auth.tokenEfemero?.length).toBeGreaterThanOrEqual(32);
    const ator = autenticar(auth.credenciais, `Bearer ${auth.tokenEfemero}`);
    expect(ator).toEqual({ identidade: 'local-efemero', papel: 'admin' });
    expect(autenticar(auth.credenciais, 'Bearer outro-token-qualquer-0123456789')).toBeNull();
  });

  it('API_TOKENS inválido derruba: curto, papel errado, duplicado, mesmo segredo', () => {
    expect(() => analisarTokens('ana:curto:admin')).toThrow(/32/);
    expect(() => analisarTokens(`ana:${'x'.repeat(40)}:root`)).toThrow(/papel/);
    expect(() => analisarTokens(`ana:${'x'.repeat(40)}:admin,ana:${'y'.repeat(40)}:leitor`))
      .toThrow(/duplicada/);
    expect(() => analisarTokens(`ana:${'x'.repeat(40)}:admin,bia:${'x'.repeat(40)}:leitor`))
      .toThrow(/mesmo segredo/);
    expect(() => analisarTokens('sem-formato')).toThrow(/identidade:segredo:papel/);
  });

  it('buildApp em produção sem token falha antes de servir', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'comunica-anpd-prod-'));
    try {
      const config = loadConfig({ NODE_ENV: 'production', HOST: '0.0.0.0', PORT: 0, DATA_DIR: dir });
      await expect(buildApp(config)).rejects.toThrow(/API_TOKENS/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('painel exige token (casca pública, dado não)', () => {
  const appJs = readFileSync(join(process.cwd(), 'src', 'panel', 'app.js'), 'utf8');
  const indexHtml = readFileSync(join(process.cwd(), 'src', 'panel', 'index.html'), 'utf8');

  it('gate de acesso presente, token só em memória (nunca storage), Bearer em toda chamada', () => {
    expect(indexHtml).toContain('form-acesso');
    expect(indexHtml).toContain('campo-token');
    expect(appJs).not.toContain('sessionStorage');
    expect(appJs).not.toContain('localStorage');
    expect(appJs).toContain('tokenMemoria');
    expect(appJs).toContain("'Authorization': 'Bearer ' + tokenAtual()");
    expect(appJs).toContain('baixarAutenticado');
  });

  it('nenhum segredo de teste ou padrão no código-fonte', () => {
    for (const segredo of Object.values(TOKENS_TESTE)) {
      expect(appJs).not.toContain(segredo);
      expect(indexHtml).not.toContain(segredo);
    }
  });
});
