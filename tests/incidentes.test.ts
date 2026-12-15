import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarIncidente, dataRelativa, http, incidenteValido, startTestApp, type TestContext } from './helpers.js';
import { calcularPrazo } from '../src/domain/prazo.js';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await startTestApp();
});

afterAll(async () => {
  await ctx.cleanup();
});

describe('POST /api/v1/incidentes', () => {
  it('cria com protocolo sequencial do ano e prazo de 3 dias úteis', async () => {
    const res = await http(ctx, 'POST', '/api/v1/incidentes', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(incidenteValido()),
    });
    expect(res.status).toBe(201);
    const criado = res.json<{ protocolo: string; dataLimite: string; status: string }>();
    expect(criado.protocolo).toMatch(/^INC-\d{4}-0001$/);
    // Conhecimento hoje (fixture relativa) → limite de 3 dias úteis.
    expect(criado.dataLimite).toBe(calcularPrazo({ dataConhecimento: dataRelativa(0) }).dataLimite);
    expect(criado.status).toBe('rascunho');
  });
  it('segundo incidente recebe o próximo protocolo', async () => {
    const criado = await criarIncidente(ctx, { titulo: 'Segundo incidente' });
    expect(criado.protocolo).toMatch(/^INC-\d{4}-0002$/);
  });
  it('pequeno porte: prazo de 6 dias úteis', async () => {
    const criado = await criarIncidente(ctx, {
      titulo: 'Pequeno porte',
      pequenoPorte: true,
      dataOcorrencia: '2026-12-06',
      dataConhecimento: '2026-12-07',
    });
    expect(criado.dataLimite).toBe('2026-12-15');
  });
  it('rejeita sem título (400)', async () => {
    const corpo = incidenteValido({ titulo: '' });
    const res = await http(ctx, 'POST', '/api/v1/incidentes', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
    });
    expect(res.status).toBe(400);
    expect(res.json<{ erro: { codigo: string } }>().erro.codigo).toBe('ENTRADA_INVALIDA');
  });
  it('rejeita CNPJ inválido (400)', async () => {
    const res = await http(ctx, 'POST', '/api/v1/incidentes', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(incidenteValido({ controladorCnpj: '11.222.333/0001-99' })),
    });
    expect(res.status).toBe(400);
  });
  it('rejeita ocorrência posterior ao conhecimento (400)', async () => {
    const res = await http(ctx, 'POST', '/api/v1/incidentes', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(incidenteValido({ dataOcorrencia: dataRelativa(1) })),
    });
    expect(res.status).toBe(400);
  });
  it('rejeita categoria de dado inválida (400)', async () => {
    const res = await http(ctx, 'POST', '/api/v1/incidentes', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(incidenteValido({ categoriasDados: ['dado_inventado'] })),
    });
    expect(res.status).toBe(400);
  });
  it('rejeita caracteres de controle (400)', async () => {
    const res = await http(ctx, 'POST', '/api/v1/incidentes', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(incidenteValido({ titulo: 'Incidente\u0000malicioso' })),
    });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/v1/incidentes', () => {
  it('lista com prazo atualizado e total', async () => {
    const res = await http(ctx, 'GET', '/api/v1/incidentes?limit=10');
    expect(res.status).toBe(200);
    const lista = res.json<{ itens: Array<{ prazo: { status: string } }>; total: number }>();
    expect(lista.total).toBeGreaterThanOrEqual(3);
    expect(lista.itens[0].prazo.status).toMatch(/dentro_do_prazo|vence_hoje|vencido/);
  });
  it('filtra por status', async () => {
    const res = await http(ctx, 'GET', '/api/v1/incidentes?status=encerrado');
    expect(res.status).toBe(200);
    expect(res.json<{ total: number }>().total).toBe(0);
  });
  it('404 para id inexistente, sem vazar detalhe', async () => {
    const res = await http(ctx, 'GET', '/api/v1/incidentes/00000000-0000-4000-8000-000000000000');
    expect(res.status).toBe(404);
    expect(res.text).not.toContain('node_modules');
    expect(res.text).not.toContain('better-sqlite3');
  });
});

describe('PATCH /api/v1/incidentes/:id', () => {
  it('recalcula o prazo quando a data do conhecimento muda', async () => {
    const criado = await criarIncidente(ctx, { titulo: 'Para atualizar' });
    const res = await http(ctx, 'PATCH', `/api/v1/incidentes/${criado.id}`, {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataOcorrencia: '2026-12-03', dataConhecimento: '2026-12-04' }),
    });
    expect(res.status).toBe(200);
    expect(res.json<{ dataLimite: string }>().dataLimite).toBe('2026-12-09');
  });
});

describe('máquina de estados', () => {
  it('rejeita transição inválida (rascunho → comunicado_anpd, 409)', async () => {
    const criado = await criarIncidente(ctx, { titulo: 'Transição inválida' });
    const res = await http(ctx, 'POST', `/api/v1/incidentes/${criado.id}/transicao`, {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'comunicado_anpd' }),
    });
    expect(res.status).toBe(409);
  });
  it('bloqueia comunicado_anpd com checklist incompleto (409)', async () => {
    const criado = await criarIncidente(ctx, {
      titulo: 'Incompleto',
      medidasAntes: null,
      medidasDepois: null,
      riscosImpactos: null,
      medidasMitigacao: null,
      totalTitularesAtividades: null,
    });
    const paraAnalise = await http(ctx, 'POST', `/api/v1/incidentes/${criado.id}/transicao`, {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'em_analise' }),
    });
    expect(paraAnalise.status).toBe(200);
    const res = await http(ctx, 'POST', `/api/v1/incidentes/${criado.id}/transicao`, {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'comunicado_anpd' }),
    });
    expect(res.status).toBe(409);
    expect(res.json<{ erro: { codigo: string } }>().erro.codigo).toBe('CHECKLIST_INCOMPLETO');
  });
  it('percorre o fluxo completo quando o checklist está completo', async () => {
    const criado = await criarIncidente(ctx, { titulo: 'Fluxo completo' });
    for (const status of ['em_analise', 'comunicado_anpd', 'comunicado_titulares', 'encerrado']) {
      const res = await http(ctx, 'POST', `/api/v1/incidentes/${criado.id}/transicao`, {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, protocoloAnpd: status === 'comunicado_anpd' ? 'ANPD-2026-000123' : undefined }),
      });
      expect(res.status).toBe(200);
      expect(res.json<{ status: string }>().status).toBe(status);
    }
    const final = await http(ctx, 'GET', `/api/v1/incidentes/${criado.id}`);
    expect(final.json<{ protocoloAnpd: string | null }>().protocoloAnpd).toBe('ANPD-2026-000123');
  });
  it('incidente encerrado não aceita PATCH (409)', async () => {
    const criado = await criarIncidente(ctx, { titulo: 'Vai encerrar' });
    await http(ctx, 'POST', `/api/v1/incidentes/${criado.id}/transicao`, {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'encerrado' }),
    });
    const res = await http(ctx, 'PATCH', `/api/v1/incidentes/${criado.id}`, {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ titulo: 'Tentativa' }),
    });
    expect(res.status).toBe(409);
  });
});

describe('GET /api/v1/incidentes/:id/checklist', () => {
  it('incidente completo tem checklist completo', async () => {
    const criado = await criarIncidente(ctx, { titulo: 'Checklist ok' });
    const res = await http(ctx, 'GET', `/api/v1/incidentes/${criado.id}/checklist`);
    expect(res.status).toBe(200);
    const checklist = res.json<{ completo: boolean; itens: Array<{ codigo: string }> }>();
    expect(checklist.completo).toBe(true);
    expect(checklist.itens).toHaveLength(12);
    expect(checklist.itens.map((i) => i.codigo)).toContain('motivo_demora');
  });
  it('incidente incompleto aponta o que falta', async () => {
    const criado = await criarIncidente(ctx, {
      titulo: 'Checklist falta',
      medidasAntes: null,
      medidasDepois: null,
      totalTitularesAtividades: null,
    });
    const res = await http(ctx, 'GET', `/api/v1/incidentes/${criado.id}/checklist`);
    const checklist = res.json<{
      completo: boolean;
      itens: Array<{ codigo: string; presente: boolean }>;
    }>();
    expect(checklist.completo).toBe(false);
    const medidas = checklist.itens.find((i) => i.codigo === 'medidas_antes_depois');
    expect(medidas?.presente).toBe(false);
  });
});

describe('GET /api/v1/prazo e /api/v1/feriados', () => {
  it('calcula o prazo pela API', async () => {
    const res = await http(ctx, 'POST', '/api/v1/prazo', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataConhecimento: '2026-12-07' }),
    });
    expect(res.status).toBe(200);
    expect(res.json<{ dataLimite: string }>().dataLimite).toBe('2026-12-10');
  });
  it('lista os feriados de 2026', async () => {
    const res = await http(ctx, 'GET', '/api/v1/feriados?ano=2026');
    expect(res.status).toBe(200);
    const corpo = res.json<{ feriados: Array<{ data: string; nome: string }> }>();
    expect(corpo.feriados.some((f) => f.data === '2026-12-25')).toBe(true);
    expect(corpo.feriados.some((f) => f.data === '2026-11-20')).toBe(true);
  });
  it('avalia o risco pela API', async () => {
    const res = await http(ctx, 'POST', '/api/v1/risco/avaliar', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        afetaSignificativamente: true,
        categoriasDados: ['financeiro'],
        titularesAfetados: 50,
        titularesVulneraveis: 0,
        largaEscala: false,
        dadoSobSigilo: false,
      }),
    });
    expect(res.status).toBe(200);
    expect(res.json<{ riscoRelevante: boolean }>().riscoRelevante).toBe(true);
  });
});

describe('GET /health e OpenAPI', () => {
  it('health responde ok', async () => {
    const res = await http(ctx, 'GET', '/health');
    expect(res.status).toBe(200);
    expect(res.json<{ status: string }>().status).toBe('ok');
  });
  it('openapi.json existe e lista os caminhos', async () => {
    const res = await http(ctx, 'GET', '/api/v1/openapi.json');
    expect(res.status).toBe(200);
    const spec = res.json<{ paths: Record<string, unknown>; openapi: string }>();
    expect(spec.openapi).toMatch(/^3\./);
    expect(spec.paths['/api/v1/incidentes']).toBeDefined();
    expect(spec.paths['/api/v1/prazo']).toBeDefined();
  });
  it('o painel é servido na raiz', async () => {
    const res = await http(ctx, 'GET', '/');
    expect(res.status).toBe(200);
    expect(res.text).toContain('comunica-anpd');
    expect(res.text).not.toContain('frame-ancestors');
  });
  it('headers de segurança presentes', async () => {
    const res = await http(ctx, 'GET', '/health');
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });
});
