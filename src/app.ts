/**
 * Aplicação Fastify — montagem.
 *
 * Camadas aplicadas aqui (baseline): security headers via @fastify/helmet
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
import type { AppConfig } from './config.js';
import { Store } from './db.js';
import { registerApiRoutes } from './routes/api.js';

export interface BuiltApp {
  app: FastifyInstance;
  store: Store;
}

export async function buildApp(config: AppConfig): Promise<BuiltApp> {
  const store = new Store(config.DATA_DIR);
  const app = Fastify({
    logger: config.NODE_ENV === 'test' ? false : { level: 'info' },
    genReqId: () => randomUUID(),
    bodyLimit: 1024 * 1024, // 1 MB para JSON; arquivos vão pelo multipart.
    connectionTimeout: config.REQUEST_TIMEOUT_MS,
    keepAliveTimeout: 5000,
    trustProxy: false,
  });

  // Trava anti DNS-rebinding (A55, auditoria quíntupla 15/12/2026): a API
  // guarda incidentes/evidências sensíveis sem autenticação (desenho local),
  // então Host fora de loopback (ou do HOST explicitamente configurado) e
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
          'Monta a comunicação de incidente de segurança à ANPD (LGPD art. 48, Resolução CD/ANPD nº 15/2024): campos obrigatórios, prazo de 3 dias úteis com feriados nacionais, modelo de comunicação ao titular e registro de evidências com hash. Tudo local, sem envio de dados.',
        version: '1.0.0',
        license: { name: 'MIT', url: 'https://opensource.org/licenses/MIT' },
      },
      servers: [{ url: 'http://127.0.0.1:3000', description: 'Local (padrão do docker-compose)' }],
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

  return { app, store };
}
