import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarIncidente, http, multipartBody, startTestApp, type TestContext } from './helpers.js';

let ctx: TestContext;
let incidenteId: string;
let dataLimite: string;

beforeAll(async () => {
  ctx = await startTestApp();
  const criado = await criarIncidente(ctx, { titulo: 'Comunicação e evidências' });
  incidenteId = criado.id;
  dataLimite = criado.dataLimite;
});

afterAll(async () => {
  await ctx.cleanup();
});

describe('comunicação à ANPD', () => {
  it('o texto contém os 12 itens do art. 6º, § 2º', async () => {
    const res = await http(ctx, 'GET', `/api/v1/incidentes/${incidenteId}/comunicacao-anpd`);
    expect(res.status).toBe(200);
    const corpo = res.json<{ texto: string; completo: boolean }>();
    expect(corpo.completo).toBe(true);
    expect(corpo.texto).toContain('IDENTIFICAÇÃO DO CONTROLADOR');
    expect(corpo.texto).toContain('ENCARREGADO');
    expect(corpo.texto).toContain('DESCRIÇÃO DO INCIDENTE');
    expect(corpo.texto).toContain('NATUREZA E CATEGORIA');
    expect(corpo.texto).toContain('TITULARES AFETADOS');
    expect(corpo.texto).toContain('MEDIDAS TÉCNICAS');
    expect(corpo.texto).toContain('RISCOS E POSSÍVEIS IMPACTOS');
    expect(corpo.texto).toContain('REVERTER OU MITIGAR');
    expect(corpo.texto).toContain('MOTIVOS DA DEMORA');
    expect(corpo.texto).toContain('Resolução CD/ANPD nº 15');
    expect(corpo.texto).toMatch(/INC-\d{4}-/);
    const [ano, mes, dia] = dataLimite.split('-');
    expect(corpo.texto).toContain(`${dia}/${mes}/${ano}`); // prazo de 3 dias úteis
  });
  it('avisa que não substitui o protocolo no SEI', async () => {
    const res = await http(ctx, 'GET', `/api/v1/incidentes/${incidenteId}/comunicacao-anpd`);
    const corpo = res.json<{ texto: string }>();
    expect(corpo.texto).toContain('SEI');
    expect(corpo.texto).toContain('não envia nada');
  });
  it('baixa como .txt quando formato=texto', async () => {
    const res = await http(ctx, 'GET', `/api/v1/incidentes/${incidenteId}/comunicacao-anpd?formato=texto`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/plain');
    expect(res.headers.get('content-disposition')).toMatch(/comunicacao-anpd-INC-\d{4}-/);
    expect(res.text).toContain('COMUNICAÇÃO DE INCIDENTE');
  });
  it('incidente incompleto gera o texto com aviso de itens faltando', async () => {
    const incompleto = await criarIncidente(ctx, {
      titulo: 'Texto incompleto',
      medidasAntes: null,
      medidasDepois: null,
    });
    const res = await http(ctx, 'GET', `/api/v1/incidentes/${incompleto.id}/comunicacao-anpd`);
    const corpo = res.json<{ completo: boolean; itensFaltando: string[] }>();
    expect(corpo.completo).toBe(false);
    expect(corpo.itensFaltando.length).toBeGreaterThan(0);
  });
});

describe('comunicação ao titular', () => {
  it('o modelo é em linguagem simples e traz o que fazer', async () => {
    const res = await http(ctx, 'GET', `/api/v1/incidentes/${incidenteId}/comunicacao-titular`);
    expect(res.status).toBe(200);
    const corpo = res.json<{ texto: string }>();
    expect(corpo.texto).toContain('O QUE ACONTECEU');
    expect(corpo.texto).toContain('O QUE VOCÊ PODE FAZER');
    expect(corpo.texto).toContain('Troque as senhas');
    expect(corpo.texto).toContain('dpo@empresa-exemplo.com.br');
    expect(corpo.texto).toContain('art. 9º');
  });
});

describe('evidências', () => {
  it('registra um PDF e devolve o SHA-256 correto', async () => {
    const conteudo = Buffer.from('%PDF-1.7\nconteudo de teste de evidencia\n', 'utf8');
    const { body, contentType } = multipartBody(
      { descricao: 'Log do firewall' },
      { arquivo: { filename: 'log.pdf', contentType: 'application/pdf', data: conteudo } },
    );
    const res = await http(ctx, 'POST', `/api/v1/incidentes/${incidenteId}/evidencias`, {
      headers: { 'Content-Type': contentType },
      body,
    });
    expect(res.status).toBe(201);
    const meta = res.json<{ sha256: string; tamanhoBytes: number; tipoConteudo: string }>();
    expect(meta.sha256).toBe(createHash('sha256').update(conteudo).digest('hex'));
    expect(meta.tamanhoBytes).toBe(conteudo.length);
    expect(meta.tipoConteudo).toBe('application/pdf');
  });
  it('registra um TXT pelo conteúdo, não pela extensão', async () => {
    const conteudo = Buffer.from('linha 1\nlinha 2\n', 'utf8');
    const { body, contentType } = multipartBody(
      {},
      { arquivo: { filename: 'evidencia.exe', contentType: 'text/plain', data: conteudo } },
    );
    const res = await http(ctx, 'POST', `/api/v1/incidentes/${incidenteId}/evidencias`, {
      headers: { 'Content-Type': contentType },
      body,
    });
    expect(res.status).toBe(201);
    expect(res.json<{ tipoConteudo: string }>().tipoConteudo).toBe('text/plain');
  });
  it('rejeita executável disfarçado (422)', async () => {
    const conteudo = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
    const { body, contentType } = multipartBody(
      {},
      { arquivo: { filename: 'relatorio.pdf', contentType: 'application/pdf', data: conteudo } },
    );
    const res = await http(ctx, 'POST', `/api/v1/incidentes/${incidenteId}/evidencias`, {
      headers: { 'Content-Type': contentType },
      body,
    });
    expect(res.status).toBe(422);
  });
  it('lista as evidências com metadados e baixa o arquivo', async () => {
    const lista = await http(ctx, 'GET', `/api/v1/incidentes/${incidenteId}/evidencias`);
    expect(lista.status).toBe(200);
    const itens = lista.json<{ itens: Array<{ id: string; sha256: string }> }>().itens;
    expect(itens.length).toBeGreaterThanOrEqual(2);
    const download = await http(
      ctx,
      'GET',
      `/api/v1/incidentes/${incidenteId}/evidencias/${itens[0].id}/download`,
    );
    expect(download.status).toBe(200);
    expect(download.bytes.length).toBeGreaterThan(0);
    expect(download.headers.get('content-disposition')).not.toContain('..');
  });
});

describe('auditoria', () => {
  it('registra criação, transição e evidência; a cadeia é íntegra', async () => {
    const lista = await http(ctx, 'GET', '/api/v1/auditoria?limit=100');
    expect(lista.status).toBe(200);
    const corpo = lista.json<{ itens: Array<{ acao: string }>; total: number }>();
    expect(corpo.total).toBeGreaterThanOrEqual(3);
    expect(corpo.itens.some((i) => i.acao === 'incidente_criado')).toBe(true);
    expect(corpo.itens.some((i) => i.acao === 'evidencia_registrada')).toBe(true);
    const verificar = await http(ctx, 'GET', '/api/v1/auditoria/verificar');
    expect(verificar.json<{ integra: boolean }>().integra).toBe(true);
  });
});
