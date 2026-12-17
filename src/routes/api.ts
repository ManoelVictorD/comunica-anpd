/**
 * Rotas da API v1.
 *
 * GET  /health                                    — saúde do serviço
 * GET  /api/v1/feriados?ano=2026                 — feriados nacionais do ano
 * POST /api/v1/prazo                              — calcula o prazo de 3/6 dias úteis
 * POST /api/v1/risco/avaliar                     — avalia o risco relevante (art. 5º)
 * POST /api/v1/incidentes                        — cria um incidente
 * GET  /api/v1/incidentes                        — lista incidentes
 * GET  /api/v1/incidentes/:id                    — detalhe (com prazo atualizado)
 * PATCH /api/v1/incidentes/:id                   — atualiza campos
 * POST /api/v1/incidentes/:id/transicao          — avança a máquina de estados
 * GET  /api/v1/incidentes/:id/checklist          — checklist dos 12 itens (art. 6º, § 2º)
 * GET  /api/v1/incidentes/:id/comunicacao-anpd   — texto da comunicação à ANPD
 * GET  /api/v1/incidentes/:id/comunicacao-titular — modelo de comunicação ao titular
 * POST /api/v1/incidentes/:id/evidencias         — registra evidência (upload, com hash)
 * GET  /api/v1/incidentes/:id/evidencias         — lista evidências (só metadados)
 * GET  /api/v1/incidentes/:id/evidencias/:evidenciaId/download — baixa a evidência
 * GET  /api/v1/auditoria                         — trilha de auditoria (append-only, admin)
 * GET  /api/v1/auditoria/verificar              — verifica a cadeia de hash da trilha (admin)
 * GET  /api/v1/metricas                          — contagens operacionais (admin)
 *
 * Autenticação obrigatória em toda rota acima exceto /health
 * (src/auth.ts): Bearer de operador, leitor lê, operador escreve,
 * admin vê auditoria/métricas. Acesso a comunicação/download/
 * auditoria e toda negação entram na trilha com a identidade.

 * Segurança aplicada aqui: validação Zod de todo campo (A9), magic bytes
 * da evidência em vez de extensão (B11), limite de tamanho por arquivo,
 * rate limiting por IP (B8), timeout e limite de payload (A20), erros
 * genéricos (A8), nada de dado sensível em log (A11). O nome do arquivo
 * enviado nunca é usado como caminho (B11): a evidência é guardada pelo
 * SHA-256 do conteúdo.
 */
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import { Store } from '../db.js';
import {
  ApiError,
  badRequest,
  conflict,
  notFound,
  tooLarge,
  unprocessable,
} from '../errors.js';
import {
  montarChecklist,
  transicaoPermitida,
  type Incidente,
} from '../domain/incidente.js';
import { gerarComunicacaoAnpd, gerarComunicacaoTitular } from '../domain/comunicacao.js';
import { hojeEmBrasilia } from '../domain/feriados.js';
import { calcularPrazo, listarFeriados } from '../domain/prazo.js';
import { avaliarRisco } from '../domain/risco.js';
import {
  AuditoriaQuerySchema,
  AtualizarIncidenteSchema,
  AvaliarRiscoSchema,
  CriarIncidenteSchema,
  EvidenciaParamsSchema,
  FeriadosQuerySchema,
  IdParamsSchema,
  ListarQuerySchema,
  PrazoSchema,
  TransicaoSchema,
  jsonSchemas,
} from '../schemas.js';

interface RouteContext {
  store: Store;
  config: AppConfig;
}

function validar<T>(schema: z.ZodType<T>, dados: unknown): T {
  const parsed = schema.safeParse(dados);
  if (!parsed.success) {
    const campos = parsed.error.issues
      .map((i) => `${i.path.join('.') || '(corpo)'}: ${i.message}`)
      .join('; ');
    throw badRequest('ENTRADA_INVALIDA', `Entrada inválida — ${campos}`);
  }
  return parsed.data;
}

function exigirIncidente(store: Store, id: string): Incidente {
  const inc = store.buscarIncidente(id);
  if (!inc) throw notFound();
  return inc;
}

function prazoAtual(inc: Incidente): ReturnType<typeof calcularPrazo> {
  return calcularPrazo({
    dataConhecimento: inc.dataConhecimento,
    pequenoPorte: inc.pequenoPorte,
    hoje: hojeEmBrasilia(),
  });
}

/** Magic bytes aceitos para evidência (B11 — tipo por conteúdo). */
const TIPOS_EVIDENCIA: Array<{
  tipo: string;
  extensao: string;
  magico: number[];
}> = [
  { tipo: 'application/pdf', extensao: 'pdf', magico: [0x25, 0x50, 0x44, 0x46, 0x2d] }, // %PDF-
  { tipo: 'image/png', extensao: 'png', magico: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { tipo: 'image/jpeg', extensao: 'jpg', magico: [0xff, 0xd8, 0xff] },
];

function detectarTipoEvidencia(buffer: Buffer): { tipo: string; extensao: string } | null {
  for (const candidato of TIPOS_EVIDENCIA) {
    if (candidato.magico.every((b, i) => buffer[i] === b)) {
      return { tipo: candidato.tipo, extensao: candidato.extensao };
    }
  }
  // Texto (txt/csv/log/json): UTF-8 válido, sem byte NUL, sem controle.
  if (buffer.length === 0) return null;
  if (buffer.includes(0)) return null;
  const texto = buffer.toString('utf8');
  if (Buffer.from(texto, 'utf8').length !== buffer.length) return null;
  const controlChars = [...texto].some(
    (ch) => {
      const codigo = ch.codePointAt(0) ?? 0;
      return codigo < 0x20 && ch !== '\n' && ch !== '\r' && ch !== '\t';
    },
  );
  if (controlChars) return null;
  const aparado = texto.trimStart();
  if (aparado.startsWith('{') || aparado.startsWith('[')) {
    try {
      JSON.parse(texto);
      return { tipo: 'application/json', extensao: 'json' };
    } catch {
      return null;
    }
  }
  return { tipo: 'text/plain', extensao: 'txt' };
}

/** Nome seguro para download: só ASCII alfanumérico, traço e ponto. */
export function nomeDownloadSeguro(nomeOriginal: string, extensao: string): string {
  const base = nomeOriginal
    .replace(/\.[^.]*$/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return `${base.length > 0 ? base : 'evidencia'}.${extensao}`;
}

export async function registerApiRoutes(
  app: FastifyInstance,
  ctx: RouteContext,
): Promise<void> {
  const { store, config } = ctx;

  app.get('/health', { schema: { tags: ['meta'], summary: 'Saúde do serviço (público, sem dado)', security: [] } }, async () => ({
    status: 'ok',
    service: 'comunica-anpd',
    version: '1.0.0',
    uptimeSeconds: Math.round(process.uptime()),
  }));

  app.get(
    '/api/v1/openapi.json',
    {
      schema: {
        tags: ['meta'],
        summary: 'Especificação OpenAPI desta API',
        response: { 200: { description: 'Especificação OpenAPI 3.1' } },
      },
    },
    async (_request, reply) => {
      const spec = app.swagger();
      return reply.header('Content-Type', 'application/json; charset=utf-8').send(spec);
    },
  );

  app.get(
    '/api/v1/feriados',
    {
      schema: {
        tags: ['prazo'],
        summary: 'Feriados nacionais de um ano',
        querystring: {
          type: 'object',
          properties: { ano: { type: 'integer', minimum: 2000, maximum: 2100 } },
        },
        response: { 200: { description: 'Lista de feriados nacionais' } },
      },
    },
    async (request) => {
      const query = validar(FeriadosQuerySchema, request.query);
      return { ano: query.ano, feriados: listarFeriados(query.ano) };
    },
  );

  app.post(
    '/api/v1/prazo',
    {
      schema: {
        tags: ['prazo'],
        summary: 'Calcula o prazo de comunicação (3 ou 6 dias úteis)',
        body: jsonSchemas.PrazoEntrada,
        response: {
          200: {
            description: 'Prazo calculado',
            content: {
              'application/json': { schema: jsonSchemas.PrazoResultado },
            },
          },
        },
      },
    },
    async (request) => {
      const entrada = validar(PrazoSchema, request.body);
      return calcularPrazo({ ...entrada, hoje: hojeEmBrasilia() });
    },
  );

  app.post(
    '/api/v1/risco/avaliar',
    {
      schema: {
        tags: ['risco'],
        summary: 'Avalia o risco relevante (art. 5º da Res. CD/ANPD nº 15/2024)',
        body: jsonSchemas.AvaliarRiscoEntrada,
        response: { 200: { description: 'Avaliação de risco' } },
      },
    },
    async (request) => {
      const entrada = validar(AvaliarRiscoSchema, request.body);
      return avaliarRisco(entrada);
    },
  );

  app.post(
    '/api/v1/incidentes',
    {
      config: {
        rateLimit: {
          max: config.RATE_LIMIT_CREATE_PER_MIN,
          timeWindow: '1 minute',
        },
      },
      schema: {
        tags: ['incidentes'],
        summary: 'Cria um incidente',
        body: jsonSchemas.IncidenteEntrada,
        response: { 201: { description: 'Incidente criado' }, 200: { description: 'Incidente já criado (Idempotency-Key repetida)' } },
      },
    },
    async (request, reply) => {
      // Idempotency-Key opcional: duplo clique/retry do mesmo operador
      // devolve o incidente já criado, sem duplicar prazo (ESP-05/06).
      const chaveBruta = request.headers['idempotency-key'];
      let chaveHash: string | null = null;
      if (chaveBruta !== undefined) {
        if (typeof chaveBruta !== 'string' || chaveBruta.length < 8 || chaveBruta.length > 200) {
          throw badRequest('IDEMPOTENCY_KEY_INVALIDA', 'Idempotency-Key deve ter 8–200 caracteres.');
        }
        chaveHash = createHash('sha256').update(chaveBruta, 'utf8').digest('hex');
        const existente = store.buscarIdempotente(chaveHash, request.ator?.identidade ?? '');
        if (existente) return reply.status(200).send(existente);
      }
      const dados = validar(CriarIncidenteSchema, request.body);
      const prazo = calcularPrazo({
        dataConhecimento: dados.dataConhecimento,
        pequenoPorte: dados.pequenoPorte ?? false,
      });
      const criado = store.criarIncidente({
        titulo: dados.titulo,
        descricao: dados.descricao,
        causaPrincipal: dados.causaPrincipal ?? null,
        tipo: dados.tipo as Incidente['tipo'],
        dataOcorrencia: dados.dataOcorrencia ?? null,
        dataConhecimento: dados.dataConhecimento,
        categoriasDados: dados.categoriasDados,
        titularesAfetados: dados.titularesAfetados ?? null,
        titularesCriancas: dados.titularesCriancas ?? null,
        titularesAdolescentes: dados.titularesAdolescentes ?? null,
        titularesIdosos: dados.titularesIdosos ?? null,
        totalTitularesAtividades: dados.totalTitularesAtividades ?? null,
        medidasAntes: dados.medidasAntes ?? null,
        medidasDepois: dados.medidasDepois ?? null,
        riscosImpactos: dados.riscosImpactos ?? null,
        medidasMitigacao: dados.medidasMitigacao ?? null,
        motivoDemora: dados.motivoDemora ?? null,
        controladorNome: dados.controladorNome,
        controladorCnpj: dados.controladorCnpj ?? null,
        controladorEmail: dados.controladorEmail ?? null,
        controladorTelefone: dados.controladorTelefone ?? null,
        encarregadoNome: dados.encarregadoNome,
        encarregadoEmail: dados.encarregadoEmail,
        encarregadoTelefone: dados.encarregadoTelefone ?? null,
        operadorNome: dados.operadorNome ?? null,
        operadorCnpj: dados.operadorCnpj ?? null,
        pequenoPorte: dados.pequenoPorte ?? false,
        riscoRelevante: dados.riscoRelevante ?? null,
        status: 'rascunho',
        protocoloAnpd: null,
        dataLimite: prazo.dataLimite,
      });
      if (chaveHash) {
        store.registrarIdempotencia(chaveHash, request.ator?.identidade ?? '', criado.id);
      }
      store.registrarAuditoria(criado.id, 'acesso', `Incidente criado por ${request.ator?.identidade} (${request.ator?.papel}).`);
      return reply.status(201).send(criado);
    },
  );

  app.get(
    '/api/v1/incidentes',
    {
      schema: {
        tags: ['incidentes'],
        summary: 'Lista incidentes',
        querystring: {
          type: 'object',
          properties: {
            status: {
              type: 'string',
              enum: ['rascunho', 'em_analise', 'comunicado_anpd', 'comunicado_titulares', 'encerrado'],
            },
            limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
            offset: { type: 'integer', minimum: 0, default: 0 },
          },
        },
        response: { 200: { description: 'Lista paginada' } },
      },
    },
    async (request) => {
      const query = validar(ListarQuerySchema, request.query);
      const { itens, total } = store.listarIncidentes(query);
      return {
        itens: itens.map((inc) => ({ ...inc, prazo: prazoAtual(inc) })),
        total,
        limit: query.limit,
        offset: query.offset,
      };
    },
  );

  app.get(
    '/api/v1/incidentes/:id',
    {
      schema: {
        tags: ['incidentes'],
        summary: 'Detalhe de um incidente, com o prazo atualizado',
        response: { 200: { description: 'Incidente' } },
      },
    },
    async (request) => {
      const params = validar(IdParamsSchema, request.params);
      const inc = exigirIncidente(store, params.id);
      return { ...inc, prazo: prazoAtual(inc) };
    },
  );

  app.patch(
    '/api/v1/incidentes/:id',
    {
      schema: {
        tags: ['incidentes'],
        summary: 'Atualiza campos de um incidente (não muda o status)',
        body: jsonSchemas.IncidenteAtualizacao,
        response: { 200: { description: 'Incidente atualizado' } },
      },
    },
    async (request) => {
      const params = validar(IdParamsSchema, request.params);
      const atual = exigirIncidente(store, params.id);
      if (atual.status === 'encerrado') {
        throw conflict('INCIDENTE_ENCERRADO', 'Incidente encerrado não pode ser alterado.');
      }
      const dados = validar(AtualizarIncidenteSchema, request.body);
      // A checagem de datas do schema só vê o corpo do PATCH; aqui ela
      // é completada com a data do conhecimento já armazenada.
      const dataConhecimentoNova = dados.dataConhecimento ?? atual.dataConhecimento;
      if (
        dados.dataOcorrencia !== undefined &&
        dados.dataOcorrencia !== null &&
        dados.dataOcorrencia > dataConhecimentoNova
      ) {
        throw badRequest(
          'ENTRADA_INVALIDA',
          'Entrada inválida — dataOcorrencia: A data da ocorrência não pode ser posterior à data do conhecimento.',
        );
      }
      const parcial: Partial<Incidente> = {};
      if (dados.titulo !== undefined) parcial.titulo = dados.titulo;
      if (dados.descricao !== undefined) parcial.descricao = dados.descricao;
      if (dados.causaPrincipal !== undefined) parcial.causaPrincipal = dados.causaPrincipal;
      if (dados.tipo !== undefined) parcial.tipo = dados.tipo as Incidente['tipo'];
      if (dados.dataOcorrencia !== undefined) parcial.dataOcorrencia = dados.dataOcorrencia;
      if (dados.dataConhecimento !== undefined) parcial.dataConhecimento = dados.dataConhecimento;
      if (dados.categoriasDados !== undefined) parcial.categoriasDados = dados.categoriasDados;
      if (dados.titularesAfetados !== undefined) parcial.titularesAfetados = dados.titularesAfetados;
      if (dados.titularesCriancas !== undefined) parcial.titularesCriancas = dados.titularesCriancas;
      if (dados.titularesAdolescentes !== undefined) parcial.titularesAdolescentes = dados.titularesAdolescentes;
      if (dados.titularesIdosos !== undefined) parcial.titularesIdosos = dados.titularesIdosos;
      if (dados.totalTitularesAtividades !== undefined) parcial.totalTitularesAtividades = dados.totalTitularesAtividades;
      if (dados.medidasAntes !== undefined) parcial.medidasAntes = dados.medidasAntes;
      if (dados.medidasDepois !== undefined) parcial.medidasDepois = dados.medidasDepois;
      if (dados.riscosImpactos !== undefined) parcial.riscosImpactos = dados.riscosImpactos;
      if (dados.medidasMitigacao !== undefined) parcial.medidasMitigacao = dados.medidasMitigacao;
      if (dados.motivoDemora !== undefined) parcial.motivoDemora = dados.motivoDemora;
      if (dados.controladorNome !== undefined) parcial.controladorNome = dados.controladorNome;
      if (dados.controladorCnpj !== undefined) parcial.controladorCnpj = dados.controladorCnpj;
      if (dados.controladorEmail !== undefined) parcial.controladorEmail = dados.controladorEmail;
      if (dados.controladorTelefone !== undefined) parcial.controladorTelefone = dados.controladorTelefone;
      if (dados.encarregadoNome !== undefined) parcial.encarregadoNome = dados.encarregadoNome;
      if (dados.encarregadoEmail !== undefined) parcial.encarregadoEmail = dados.encarregadoEmail;
      if (dados.encarregadoTelefone !== undefined) parcial.encarregadoTelefone = dados.encarregadoTelefone;
      if (dados.operadorNome !== undefined) parcial.operadorNome = dados.operadorNome;
      if (dados.operadorCnpj !== undefined) parcial.operadorCnpj = dados.operadorCnpj;
      if (dados.pequenoPorte !== undefined) parcial.pequenoPorte = dados.pequenoPorte;
      if (dados.riscoRelevante !== undefined) parcial.riscoRelevante = dados.riscoRelevante;
      // Prazo recalculado quando a data do conhecimento ou o porte muda.
      const dataConhecimento = parcial.dataConhecimento ?? atual.dataConhecimento;
      const pequenoPorte = parcial.pequenoPorte ?? atual.pequenoPorte;
      if (dataConhecimento !== atual.dataConhecimento || pequenoPorte !== atual.pequenoPorte) {
        parcial.dataLimite = calcularPrazo({ dataConhecimento, pequenoPorte }).dataLimite;
      }
      const atualizado = store.atualizarIncidente(atual.id, parcial);
      if (!atualizado) throw notFound();
      return atualizado;
    },
  );

  app.post(
    '/api/v1/incidentes/:id/transicao',
    {
      schema: {
        tags: ['incidentes'],
        summary: 'Avança a máquina de estados do incidente',
        body: {
          type: 'object',
          required: ['status'],
          additionalProperties: false,
          properties: {
            status: {
              type: 'string',
              enum: ['rascunho', 'em_analise', 'comunicado_anpd', 'comunicado_titulares', 'encerrado'],
            },
            protocoloAnpd: { type: 'string', maxLength: 100, nullable: true },
          },
        },
        response: { 200: { description: 'Incidente com o novo status' } },
      },
    },
    async (request) => {
      const params = validar(IdParamsSchema, request.params);
      const atual = exigirIncidente(store, params.id);
      const dados = validar(TransicaoSchema, request.body);
      if (!transicaoPermitida(atual.status, dados.status)) {
        throw conflict(
          'TRANSICAO_INVALIDA',
          `Não é possível ir de "${atual.status}" para "${dados.status}".`,
        );
      }
      if (dados.status === 'comunicado_anpd') {
        const prazo = prazoAtual(atual);
        const checklist = montarChecklist(atual, prazo.status === 'vencido');
        if (!checklist.completo) {
          const faltando = checklist.itens
            .filter((i) => i.obrigatorio && !i.presente)
            .map((i) => i.titulo)
            .join('; ');
          throw conflict(
            'CHECKLIST_INCOMPLETO',
            `A comunicação à ANPD exige os 12 itens do art. 6º, § 2º. Faltando: ${faltando}`,
          );
        }
      }
      const parcial: Partial<Incidente> = { status: dados.status };
      if (dados.protocoloAnpd !== undefined) parcial.protocoloAnpd = dados.protocoloAnpd;
      const atualizado = store.atualizarIncidente(atual.id, parcial);
      if (!atualizado) throw notFound();
      store.registrarAuditoria(
        atual.id,
        'transicao',
        `Status ${atual.status} → ${dados.status} por ${request.ator?.identidade} (${request.ator?.papel}).`,
      );
      return atualizado;
    },
  );

  app.get(
    '/api/v1/incidentes/:id/checklist',
    {
      schema: {
        tags: ['incidentes'],
        summary: 'Checklist dos 12 itens do art. 6º, § 2º',
        response: { 200: { description: 'Checklist' } },
      },
    },
    async (request) => {
      const params = validar(IdParamsSchema, request.params);
      const inc = exigirIncidente(store, params.id);
      const prazo = prazoAtual(inc);
      return { ...montarChecklist(inc, prazo.status === 'vencido'), prazo };
    },
  );

  app.get(
    '/api/v1/incidentes/:id/comunicacao-anpd',
    {
      schema: {
        tags: ['incidentes'],
        summary: 'Texto da comunicação à ANPD (JSON ou texto)',
        querystring: {
          type: 'object',
          properties: { formato: { type: 'string', enum: ['json', 'texto'], default: 'json' } },
        },
        response: { 200: { description: 'Comunicação gerada' } },
      },
    },
    async (request, reply) => {
      const params = validar(IdParamsSchema, request.params);
      const query = request.query as { formato?: string };
      const inc = exigirIncidente(store, params.id);
      const prazo = prazoAtual(inc);
      const checklist = montarChecklist(inc, prazo.status === 'vencido');
      const texto = gerarComunicacaoAnpd(inc, hojeEmBrasilia());
      store.registrarAuditoria(inc.id, 'acesso', `Comunicação à ANPD lida por ${request.ator?.identidade} (${request.ator?.papel}).`);
      if (query.formato === 'texto') {
        return reply
          .header('Content-Type', 'text/plain; charset=utf-8')
          .header(
            'Content-Disposition',
            `attachment; filename="comunicacao-anpd-${inc.protocolo}.txt"`,
          )
          .send(texto);
      }
      return {
        protocolo: inc.protocolo,
        completo: checklist.completo,
        itensFaltando: checklist.itens
          .filter((i) => i.obrigatorio && !i.presente)
          .map((i) => i.titulo),
        prazo,
        texto,
      };
    },
  );

  app.get(
    '/api/v1/incidentes/:id/comunicacao-titular',
    {
      schema: {
        tags: ['incidentes'],
        summary: 'Modelo de comunicação ao titular (linguagem simples, art. 9º)',
        querystring: {
          type: 'object',
          properties: { formato: { type: 'string', enum: ['json', 'texto'], default: 'json' } },
        },
        response: { 200: { description: 'Modelo gerado' } },
      },
    },
    async (request, reply) => {
      const params = validar(IdParamsSchema, request.params);
      const query = request.query as { formato?: string };
      const inc = exigirIncidente(store, params.id);
      const texto = gerarComunicacaoTitular(inc);
      store.registrarAuditoria(inc.id, 'acesso', `Modelo ao titular lido por ${request.ator?.identidade} (${request.ator?.papel}).`);
      if (query.formato === 'texto') {
        return reply
          .header('Content-Type', 'text/plain; charset=utf-8')
          .header(
            'Content-Disposition',
            `attachment; filename="comunicacao-titular-${inc.protocolo}.txt"`,
          )
          .send(texto);
      }
      return { protocolo: inc.protocolo, texto };
    },
  );

  app.post(
    '/api/v1/incidentes/:id/evidencias',
    {
      config: {
        rateLimit: {
          max: config.RATE_LIMIT_UPLOAD_PER_MIN,
          timeWindow: '1 minute',
        },
      },
      schema: {
        tags: ['evidencias'],
        summary: 'Registra uma evidência (upload, com SHA-256)',
        consumes: ['multipart/form-data'],
        response: { 201: { description: 'Evidência registrada' } },
      },
    },
    async (request, reply) => {
      const params = validar(IdParamsSchema, request.params);
      const inc = exigirIncidente(store, params.id);
      if (inc.status === 'encerrado') {
        throw conflict('INCIDENTE_ENCERRADO', 'Incidente encerrado não aceita novas evidências.');
      }
      const parts = request.parts();
      let arquivo: { filename: string; buffer: Buffer } | null = null;
      let descricao: string | null = null;
      for await (const part of parts) {
        if (part.type === 'file') {
          if (part.fieldname !== 'arquivo') {
            throw badRequest('CAMPO_INVALIDO', 'O arquivo deve vir no campo "arquivo".');
          }
          if (arquivo) {
            throw badRequest('UM_ARQUIVO', 'Envie um arquivo por vez.');
          }
          const chunks: Buffer[] = [];
          let tamanho = 0;
          for await (const chunk of part.file) {
            tamanho += chunk.length;
            if (tamanho > config.MAX_EVIDENCIA_BYTES) {
              throw tooLarge(
                'ARQUIVO_MUITO_GRANDE',
                `A evidência excede o tamanho máximo permitido (${Math.round(config.MAX_EVIDENCIA_BYTES / 1024 / 1024)} MB).`,
              );
            }
            chunks.push(chunk as Buffer);
          }
          arquivo = { filename: part.filename ?? 'evidencia', buffer: Buffer.concat(chunks) };
        } else {
          const valor = typeof part.value === 'string' ? part.value : String(part.value ?? '');
          if (part.fieldname === 'descricao') {
            if (valor.length > 500) {
              throw badRequest('CAMPO_MUITO_LONGO', 'A descrição tem no máximo 500 caracteres.');
            }
            descricao = valor;
          }
        }
      }
      if (!arquivo || arquivo.buffer.length === 0) {
        throw badRequest('ARQUIVO_OBRIGATORIO', 'Envie a evidência no campo "arquivo".');
      }
      const detectado = detectarTipoEvidencia(arquivo.buffer);
      if (!detectado) {
        throw unprocessable(
          'TIPO_NAO_PERMITIDO',
          'Tipo de arquivo não permitido. Aceitos: PDF, PNG, JPEG ou texto (TXT/CSV/LOG/JSON).',
        );
      }
      const sha256 = createHash('sha256').update(arquivo.buffer).digest('hex');
      const diretorio = join(config.DATA_DIR, 'evidencias', inc.id);
      await mkdir(diretorio, { recursive: true });
      await writeFile(join(diretorio, sha256), arquivo.buffer);
      const meta = store.registrarEvidencia({
        incidenteId: inc.id,
        nomeOriginal: arquivo.filename.slice(0, 255),
        tipoConteudo: detectado.tipo,
        tamanhoBytes: arquivo.buffer.length,
        sha256,
        descricao,
      });
      return reply.status(201).send(meta);
    },
  );

  app.get(
    '/api/v1/incidentes/:id/evidencias',
    {
      schema: {
        tags: ['evidencias'],
        summary: 'Lista as evidências de um incidente (só metadados)',
        response: { 200: { description: 'Evidências' } },
      },
    },
    async (request) => {
      const params = validar(IdParamsSchema, request.params);
      const inc = exigirIncidente(store, params.id);
      return { itens: store.listarEvidencias(inc.id) };
    },
  );

  app.get(
    '/api/v1/incidentes/:id/evidencias/:evidenciaId/download',
    {
      schema: {
        tags: ['evidencias'],
        summary: 'Baixa uma evidência registrada',
        response: { 200: { description: 'Arquivo da evidência.', type: 'string', format: 'binary' } },
      },
    },
    async (request, reply) => {
      const params = validar(EvidenciaParamsSchema, request.params);
      const inc = exigirIncidente(store, params.id);
      const ev = store.buscarEvidencia(params.evidenciaId);
      if (!ev || ev.incidenteId !== inc.id) throw notFound();
      store.registrarAuditoria(inc.id, 'acesso', `Evidência ${ev.nomeOriginal} baixada por ${request.ator?.identidade} (${request.ator?.papel}).`);
      const caminho = join(config.DATA_DIR, 'evidencias', inc.id, ev.sha256);
      const extensao =
        ev.tipoConteudo === 'application/pdf'
          ? 'pdf'
          : ev.tipoConteudo === 'image/png'
            ? 'png'
            : ev.tipoConteudo === 'image/jpeg'
              ? 'jpg'
              : ev.tipoConteudo === 'application/json'
                ? 'json'
                : 'txt';
      return reply
        .header('Content-Type', ev.tipoConteudo)
        .header(
          'Content-Disposition',
          `attachment; filename="${nomeDownloadSeguro(ev.nomeOriginal, extensao)}"`,
        )
        .send(createReadStream(caminho));
    },
  );

  app.get(
    '/api/v1/auditoria',
    {
      schema: {
        tags: ['auditoria'],
        summary: 'Trilha de auditoria (só de acréscimo, com cadeia de hash)',
        querystring: {
          type: 'object',
          properties: {
            incidenteId: { type: 'string' },
            limit: { type: 'integer', minimum: 1, maximum: 100, default: 50 },
            offset: { type: 'integer', minimum: 0, default: 0 },
          },
        },
        response: { 200: { description: 'Registros de auditoria' } },
      },
    },
    async (request) => {
      store.registrarAuditoria(null, 'acesso', `Trilha de auditoria lida por ${request.ator?.identidade} (${request.ator?.papel}).`);
      const query = validar(AuditoriaQuerySchema, request.query);
      const { itens, total } = store.listarAuditoria(query);
      return { itens, total, limit: query.limit, offset: query.offset };
    },
  );

  app.get(
    '/api/v1/auditoria/verificar',
    {
      schema: {
        tags: ['auditoria'],
        summary: 'Verifica a integridade da cadeia de hash da trilha',
        response: { 200: { description: 'Resultado da verificação' } },
      },
    },
    async () => store.verificarCadeiaAuditoria(),
  );

  app.get('/api/v1/metricas', {
    schema: { tags: ['meta'], summary: 'Métricas operacionais (admin), sem dado de incidente',
      response: { 200: { description: 'Métricas' } } },
  }, async () => ({
    servico: 'comunica-anpd', versao: '1.0.0',
    uptimeSeconds: Math.round(process.uptime()), ...store.metricas(),
    cadeiaAuditoriaIntegra: store.verificarCadeiaAuditoria().integra,
  }));

  app.setErrorHandler((error: Error, request, reply) => {
    if (error instanceof ApiError) {
      request.log.warn({ code: error.code, requestId: request.id }, 'erro da API');
      void reply.status(error.status).send({
        erro: { codigo: error.code, mensagem: error.message, requestId: request.id },
      });
      return;
    }
    // Erro do Fastify (ex.: validação de schema, payload grande).
    const status = (error as { statusCode?: number }).statusCode ?? 500;
    if (status >= 400 && status < 500) {
      void reply.status(status).send({
        erro: {
          codigo: status === 413 ? 'PAYLOAD_MUITO_GRANDE' : 'ENTRADA_INVALIDA',
          mensagem:
            status === 413
              ? 'O corpo da requisição excede o tamanho máximo permitido.'
              : 'Entrada inválida. Verifique os campos e tente novamente.',
          requestId: request.id,
        },
      });
      return;
    }
    request.log.error({ err: error, requestId: request.id }, 'erro interno');
    void reply.status(500).send({
      erro: { codigo: 'ERRO_INTERNO', mensagem: 'Erro interno. Tente novamente.', requestId: request.id },
    });
  });
}
