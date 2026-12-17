/**
 * Helpers dos testes: sobe a app ouvindo de verdade numa porta efêmera
 * e monta requisições HTTP (incluindo multipart) sem dependência externa.
 */
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { loadConfig, type AppConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';

/** Tokens só de teste (nunca usados fora da suíte). */
export const TOKENS_TESTE = {
  admin: 'token-admin-somente-para-testes-0123456789',
  operador: 'token-operador-somente-para-testes-012345',
  leitor: 'token-leitor-somente-para-testes-01234567',
} as const;
export const API_TOKENS_TESTE =
  `admin-teste:${TOKENS_TESTE.admin}:admin,` +
  `operador-teste:${TOKENS_TESTE.operador}:operador,` +
  `leitor-teste:${TOKENS_TESTE.leitor}:leitor`;

export interface TestContext {
  app: FastifyInstance;
  config: AppConfig;
  dataDir: string;
  baseUrl: string;
  cleanup: () => Promise<void>;
}

export async function startTestApp(overrides: Partial<AppConfig> = {}): Promise<TestContext> {
  const dataDir = mkdtempSync(join(tmpdir(), 'comunica-anpd-test-'));
  const config = loadConfig({
    NODE_ENV: 'test',
    DATA_DIR: dataDir,
    HOST: '127.0.0.1',
    PORT: 0,
    API_TOKENS: API_TOKENS_TESTE,
    ...overrides,
  });
  const { app } = await buildApp(config);
  await app.listen({ host: '127.0.0.1', port: 0 });
  const address = app.server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return {
    app,
    config,
    dataDir,
    baseUrl: `http://127.0.0.1:${port}`,
    cleanup: async () => {
      await app.close();
      rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

/** Data civil (YYYY-MM-DD) em Brasília, deslocada de `dias` a partir de hoje. */
export function dataRelativa(dias: number): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const valor = (tipo: string): string => partes.find((p) => p.type === tipo)?.value ?? '';
  const base = new Date(Date.UTC(Number(valor('year')), Number(valor('month')) - 1, Number(valor('day'))));
  base.setUTCDate(base.getUTCDate() + dias);
  return base.toISOString().slice(0, 10);
}

/** Corpo válido mínimo para criar um incidente (art. 6º, § 2º). */
export function incidenteValido(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    titulo: 'Acesso não autorizado ao CRM',
    descricao: 'Credencial de administrador usada a partir de IP desconhecido; 1.240 registros de clientes acessados.',
    causaPrincipal: 'Credencial vazada em phishing',
    tipo: 'acesso_nao_autorizado',
    // Datas relativas a hoje: com data fixa, o prazo vence com o tempo e
    // o motivo da demora vira obrigatório, quebrando o checklist completo.
    dataOcorrencia: dataRelativa(-1),
    dataConhecimento: dataRelativa(0),
    categoriasDados: ['cadastral', 'contato', 'financeiro'],
    titularesAfetados: 1240,
    titularesCriancas: 0,
    titularesAdolescentes: 12,
    titularesIdosos: 98,
    totalTitularesAtividades: 8500,
    medidasAntes: 'MFA ativo para administradores; criptografia em repouso; backup diário.',
    medidasDepois: 'Senha resetada; sessão encerrada; IP bloqueado; patch aplicado.',
    riscosImpactos: 'Risco de fraude com os dados financeiros e de contato vazados.',
    medidasMitigacao: 'Notificação aos titulares; monitoramento de fraude; troca de senha orientada.',
    motivoDemora: null,
    controladorNome: 'Empresa Exemplo S.A.',
    controladorCnpj: '11222333000181',
    controladorEmail: 'contato@empresa-exemplo.com.br',
    controladorTelefone: '(31) 3333-3333',
    encarregadoNome: 'Ana DPO',
    encarregadoEmail: 'dpo@empresa-exemplo.com.br',
    encarregadoTelefone: '(31) 99999-9999',
    operadorNome: null,
    operadorCnpj: null,
    pequenoPorte: false,
    riscoRelevante: true,
    ...overrides,
  };
}

/** Monta um multipart/form-data sem dependência externa. */
export function multipartBody(
  fields: Record<string, string>,
  files: Record<string, { filename: string; contentType: string; data: Buffer }>,
): { body: Buffer; contentType: string } {
  const boundary = `----comunica-anpd-test-${randomUUID()}`;
  const chunks: Buffer[] = [];
  const push = (s: string) => chunks.push(Buffer.from(s, 'utf8'));
  for (const [name, value] of Object.entries(fields)) {
    push(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`);
  }
  for (const [name, file] of Object.entries(files)) {
    push(
      `--${boundary}\r\nContent-Disposition: form-data; name="${name}"; filename="${file.filename}"\r\nContent-Type: ${file.contentType}\r\n\r\n`,
    );
    chunks.push(file.data);
    push('\r\n');
  }
  push(`--${boundary}--\r\n`);
  return { body: Buffer.concat(chunks), contentType: `multipart/form-data; boundary=${boundary}` };
}

export interface HttpResult {
  status: number;
  headers: Headers;
  bytes: Buffer;
  text: string;
  json<T>(): T;
}

export async function http(
  ctx: TestContext,
  method: string,
  path: string,
  opts: {
    headers?: Record<string, string>;
    body?: Buffer | string;
    /** Papel do token enviado (padrão admin); null = sem autenticação. */
    papel?: keyof typeof TOKENS_TESTE | null;
  } = {},
): Promise<HttpResult> {
  const headers: Record<string, string> = { ...opts.headers };
  const temAuth = Object.keys(headers).some((h) => h.toLowerCase() === 'authorization');
  if (!temAuth && opts.papel !== null) {
    headers.Authorization = `Bearer ${TOKENS_TESTE[opts.papel ?? 'admin']}`;
  }
  const res = await fetch(`${ctx.baseUrl}${path}`, { method, headers, body: opts.body });
  const bytes = Buffer.from(await res.arrayBuffer());
  const text = bytes.toString('utf8');
  return {
    status: res.status,
    headers: res.headers,
    bytes,
    text,
    json<T>(): T {
      return JSON.parse(text) as T;
    },
  };
}

export async function criarIncidente(ctx: TestContext, overrides: Record<string, unknown> = {}) {
  const res = await http(ctx, 'POST', '/api/v1/incidentes', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(incidenteValido(overrides)),
  });
  if (res.status !== 201) throw new Error(`criar incidente falhou: ${res.status} ${res.text}`);
  return res.json<{ id: string; protocolo: string; dataLimite: string }>();
}
