/**
 * Aplicação Fastify — montagem.
 *
 * Camadas aplicadas aqui (baseline): autenticação Bearer + autorização
 * por papel em toda rota com dado (src/auth.ts, fail-closed);
 * security headers via @fastify/helmet
 * com CSP restritiva SEM 'unsafe-inline' (A7 — o painel não usa script
 * nem estilo inline); rate limiting global (B8); limite de payload e
 * timeout (A20); multipart com limite por arquivo (B11); request-id em
 * toda resposta; logs sem dado sensível (A11 — o logger nunca recebe
 * body ou campo de formulário).
 */
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import staticPlugin from '@fastify/static';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import {
  FreioFalhasAuth,
  autenticar,
  papelExigido,
  resolverAuth,
  temPapel,
  type Ator,
} from './auth.js';
import type { AppConfig } from './config.js';
import { Store } from './db.js';
import { registerApiRoutes } from './routes/api.js';

export interface BuiltApp {
  app: FastifyInstance;
  store: Store;
  /** Token efêmero do boot local (imprimir uma vez); null se veio do ambiente. */
  tokenEfemero: string | null;
}

declare module 'fastify' {
  interface FastifyRequest {
    /** Operador autenticado (null nas rotas públicas). */
    ator: Ator | null;
  }
}

export async function buildApp(config: AppConfig): Promise<BuiltApp> {
  // Fail-closed antes de abrir banco/porta: produção ou HOST fora de
  // loopback sem API_TOKENS não sobe (src/auth.ts).
  const auth = resolverAuth(config);
  const store = new Store(config.DATA_DIR);
  const app = Fastify({
    logger: config.NODE_ENV === 'test' ? false : { level: 'info' },
    genReqId: () => randomUUID(),
    bodyLimit: 1024 * 1024, // 1 MB para JSON; arquivos vão pelo multipart.
    connectionTimeout: config.REQUEST_TIMEOUT_MS,
    keepAliveTimeout: 5000,
    trustProxy: false,
    // AUD-06 21/12/2026: o padrão do Fastify (ajv coerceTypes +
    // removeAdditional) coagia "10" para 10 e apagava campo
    // desconhecido ANTES do Zod strict — contrato furado em silêncio.
    // Sem coerção nem remoção: tipo errado e campo extra são 400.
    // Querystring chega como texto e é coagida/validada no Zod.
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false, useDefaults: false } },
  });

  // Trava anti DNS-rebinding (A55, auditoria quíntupla 15/12/2026): além
  // da autenticação, Host fora de loopback (ou do HOST configurado) e
  // Origin não local são recusados antes de qualquer rota. Sem isso, um
  // domínio atacante resolvendo para 127.0.0.1 viraria "same-origin".
  app.addHook('onRequest', async (request, reply) => {
    const hostHeader = request.headers.host ?? '';
    const host = hostHeader.startsWith('[')
      ? hostHeader.slice(0, hostHeader.indexOf(']') + 1)
      : (hostHeader.split(':')[0] ?? '');
    const hostOk =
      host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1' ||
      (config.HOST !== '0.0.0.0' && config.HOST !== '::' && host === config.HOST);
    let originOk = true;
    const origin = request.headers.origin;
    if (origin !== undefined) {
      try {
        const o = new URL(origin);
        originOk = o.hostname === 'localhost' || o.hostname === '127.0.0.1' ||
          o.hostname === '[::1]' || o.hostname === '::1' ||
          (config.HOST !== '0.0.0.0' && config.HOST !== '::' && o.hostname === config.HOST);
      } catch { originOk = false; }
    }
    if (!hostOk || !originOk) {
      await reply.code(403).send({ erro: { codigo: 'ORIGEM_NAO_LOCAL', mensagem: 'Acesso apenas local.' } });
    }
  });

  // Autenticação/autorização server-side em toda rota com dado
  // (correção 17/12/2026): sem token válido = 401, papel insuficiente
  // = 403, força bruta = 429. Só a casca do painel e /health são
  // públicos — nenhum dado de incidente sai sem identidade. Toda
  // negação entra na trilha de auditoria (sem o segredo, só IP/rota).
  app.decorateRequest('ator', null);
  const freioAuth = new FreioFalhasAuth(config.RATE_LIMIT_AUTH_FAILURES_PER_MIN);
  app.addHook('onRequest', async (request, reply) => {
    const exigido = papelExigido(request.method, request.url);
    if (exigido === null) return;
    const rota = request.url.split('?')[0];
    const ator = autenticar(auth.credenciais, request.headers.authorization);
    if (!ator) {
      // Freio de força bruta só pune credencial inválida: operador
      // legítimo atrás do mesmo IP (NAT) nunca fica trancado fora.
      if (freioAuth.bloqueado(request.ip)) {
        // Sem gravar na trilha: repetir o bloqueio não pode virar
        // inundação do banco. A negação que estourou o freio já está
        // auditada; daqui em diante é só log + 429.
        request.log.warn({ rota, metodo: request.method }, 'acesso bloqueado: freio de força bruta');
        await reply.code(429).header('Retry-After', '60').send({
          erro: { codigo: 'MUITAS_FALHAS_AUTH', mensagem: 'Muitas tentativas de autenticação. Aguarde um minuto.' },
        });
        return;
      }
      freioAuth.registrarFalha(request.ip);
      store.registrarAuditoria(null, 'acesso_negado', `Sem credencial válida: ${request.method} ${rota} de ${request.ip}.`);
      request.log.warn({ rota, metodo: request.method }, 'acesso negado: sem credencial válida');
      await reply.code(401).header('WWW-Authenticate', 'Bearer realm="comunica-anpd"').send({
        erro: { codigo: 'NAO_AUTENTICADO', mensagem: 'Autenticação obrigatória: envie Authorization: Bearer <token do operador>.' },
      });
      return;
    }
    request.ator = ator;
    if (!temPapel(ator, exigido)) {
      store.registrarAuditoria(null, 'acesso_negado', `Papel ${ator.papel} de ${ator.identidade} insuficiente para ${request.method} ${rota} (exige ${exigido}).`);
      request.log.warn({ rota, metodo: request.method, identidade: ator.identidade }, 'acesso negado: papel insuficiente');
      await reply.code(403).send({
        erro: { codigo: 'SEM_PERMISSAO', mensagem: `Seu papel (${ator.papel}) não permite esta ação; exige ${exigido}.` },
      });
    }
  });

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'same-origin' },
    frameguard: { action: 'deny' },
  });

  await app.register(rateLimit, {
    global: true,
    max: config.RATE_LIMIT_GLOBAL_PER_MIN,
    timeWindow: '1 minute',
    keyGenerator: (request) => request.ip,
  });

  await app.register(multipart, {
    limits: {
      fileSize: config.MAX_EVIDENCIA_BYTES,
      files: 1,
      fields: 5,
    },
  });

  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'comunica-anpd — API de comunicação de incidente à ANPD',
        description:
          'Monta a comunicação de incidente de segurança à ANPD (LGPD art. 48, Resolução CD/ANPD nº 15/2024): campos obrigatórios, prazo de 3 dias úteis com feriados nacionais, modelo de comunicação ao titular e registro de evidências com hash. Tudo local, sem envio de dados. Toda rota exige token Bearer de operador (API_TOKENS): leitor lê, operador escreve, admin vê auditoria/métricas.',
        version: '1.0.0',
        license: { name: 'MIT', url: 'https://opensource.org/licenses/MIT' },
      },
      servers: [{ url: 'http://127.0.0.1:3000', description: 'Local (padrão do docker-compose)' }],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            description: 'Token do operador configurado em API_TOKENS (identidade:segredo:papel).',
          },
        },
      },
      security: [{ bearerAuth: [] }],
      tags: [
        { name: 'prazo', description: 'Cálculo do prazo em dias úteis e feriados' },
        { name: 'risco', description: 'Avaliação do risco relevante (art. 5º)' },
        { name: 'incidentes', description: 'Registro, checklist e comunicações do incidente' },
        { name: 'evidencias', description: 'Registro de evidências com hash' },
        { name: 'auditoria', description: 'Trilha de auditoria (só de acréscimo)' },
        { name: 'meta', description: 'Saúde e especificação' },
      ],
    },
  });
  await app.register(swaggerUi, {
    routePrefix: '/docs',
    uiConfig: { docExpansion: 'list', deepLinking: true },
  });

  // Painel web (arquivos estáticos, sem dependência externa).
  const here = dirname(fileURLToPath(import.meta.url));
  await app.register(staticPlugin, {
    root: join(here, 'panel'),
    prefix: '/',
    index: ['index.html'],
    setHeaders: (reply) => {
      reply.header('Cache-Control', 'no-store');
    },
  });

  await registerApiRoutes(app, { store, config });

  // Fecha o banco junto com o servidor.
  app.addHook('onClose', (_instance, done) => {
    store.close();
    done();
  });

  return { app, store, tokenEfemero: auth.tokenEfemero };
}
