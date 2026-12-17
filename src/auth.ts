/**
 * Autenticação e autorização da API (correção 17/12/2026 — achado dos
 * especialistas ESP-11/12/13: a API criava/listava/baixava incidentes e
 * evidências sem identidade nenhuma; localhost não é fronteira de
 * confiança, baseline A55).
 *
 * Modelo: tokens Bearer de operador, configurados SÓ por ambiente
 * (`API_TOKENS`), nunca no repositório. Formato, entradas separadas
 * por vírgula: `identidade:segredo:papel`
 *   API_TOKENS="ana-dpo:<segredo-32+>:admin,equipe:<segredo-32+>:operador"
 * Papéis (menor privilégio):
 *   leitor   — só leitura (GET), sem trilha de auditoria nem métricas;
 *   operador — leitura + escrita (criar/atualizar/transição/evidência);
 *   admin    — tudo, incluindo auditoria e métricas.
 *
 * Fail-closed: sem `API_TOKENS`, o boot só prossegue em loopback fora
 * de produção, gerando um token efêmero de admin impresso uma única
 * vez no stderr do processo (nunca em arquivo). Produção ou HOST fora
 * de loopback sem token configurado = processo não sobe.
 *
 * Comparação em tempo constante sobre scrypt dos segredos, iterando
 * todas as identidades (sem vazar qual casou nem o tamanho). O segredo
 * nunca é logado, auditado ou devolvido em resposta.
 */
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { AppConfig } from './config.js';

export type Papel = 'leitor' | 'operador' | 'admin';

export interface Ator {
  identidade: string;
  papel: Papel;
}

interface Credencial {
  identidade: string;
  papel: Papel;
  /** scrypt do segredo com sal próprio — o segredo não fica guardado. */
  sal: Buffer;
  hash: Buffer;
}

export interface AuthResolvida {
  credenciais: Credencial[];
  /** Token gerado no boot (só loopback fora de produção); null se veio do ambiente. */
  tokenEfemero: string | null;
}

const NIVEL: Record<Papel, number> = { leitor: 1, operador: 2, admin: 3 };
const IDENTIDADE_RE = /^[a-z0-9][a-z0-9._-]{1,63}$/;
const SEGREDO_MIN = 32;
const SEGREDO_MAX = 512;

// KDF de verdade (scrypt, sal por credencial): mesmo sendo token de
// alta entropia (32+ caracteres, não senha humana), nada de hash
// rápido guardado — vazamento de memória não vira dicionário offline.
const SCRYPT = { N: 16_384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function hashSegredo(segredo: string, sal: Buffer): Buffer {
  return scryptSync(segredo, sal, 64, SCRYPT);
}

function novaCredencial(identidade: string, segredo: string, papel: Papel): Credencial {
  const sal = randomBytes(16);
  return { identidade, papel, sal, hash: hashSegredo(segredo, sal) };
}

export function ehLoopback(host: string): boolean {
  return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
}

/** Analisa `API_TOKENS`; qualquer entrada inválida derruba o boot. */
export function analisarTokens(bruto: string): Credencial[] {
  const credenciais: Credencial[] = [];
  const identidades = new Set<string>();
  for (const entrada of bruto.split(',')) {
    const partes = entrada.trim().split(':');
    if (partes.length !== 3) {
      throw new Error('API_TOKENS inválido: cada entrada deve ser "identidade:segredo:papel".');
    }
    const [identidade, segredo, papel] = partes as [string, string, string];
    if (!IDENTIDADE_RE.test(identidade)) {
      throw new Error(`API_TOKENS inválido: identidade "${identidade}" fora do padrão [a-z0-9._-].`);
    }
    if (identidades.has(identidade)) {
      throw new Error(`API_TOKENS inválido: identidade duplicada "${identidade}".`);
    }
    if (segredo.length < SEGREDO_MIN || segredo.length > SEGREDO_MAX || /\s/.test(segredo)) {
      throw new Error(
        `API_TOKENS inválido: segredo de "${identidade}" deve ter ${SEGREDO_MIN}–${SEGREDO_MAX} caracteres, sem espaços. Gere com: openssl rand -hex 32`,
      );
    }
    if (papel !== 'leitor' && papel !== 'operador' && papel !== 'admin') {
      throw new Error(`API_TOKENS inválido: papel "${papel}" de "${identidade}" deve ser leitor, operador ou admin.`);
    }
    // Mesmo segredo em duas identidades: detectado comparando o
    // scrypt do segredo contra as credenciais já aceitas — nenhum
    // hash rápido do segredo é calculado nem guardado (CodeQL
    // js/insufficient-password-hash / Semgrep hardcoded-hmac-key).
    for (const existente of credenciais) {
      if (timingSafeEqual(hashSegredo(segredo, existente.sal), existente.hash)) {
        throw new Error('API_TOKENS inválido: dois operadores com o mesmo segredo — um segredo por identidade.');
      }
    }
    identidades.add(identidade);
    credenciais.push(novaCredencial(identidade, segredo, papel));
  }
  if (credenciais.length === 0) {
    throw new Error('API_TOKENS inválido: nenhuma credencial configurada.');
  }
  return credenciais;
}

/**
 * Resolve as credenciais do boot, fail-closed:
 * - `API_TOKENS` presente → usa (validado);
 * - ausente + produção ou HOST fora de loopback → erro, não sobe;
 * - ausente + loopback fora de produção → token efêmero de admin.
 */
export function resolverAuth(config: AppConfig): AuthResolvida {
  const bruto = config.API_TOKENS?.trim();
  if (bruto) {
    return { credenciais: analisarTokens(bruto), tokenEfemero: null };
  }
  if (config.NODE_ENV === 'production' || !ehLoopback(config.HOST)) {
    throw new Error(
      'API_TOKENS não configurado: produção ou HOST fora de loopback exige tokens de operador. ' +
        'Defina API_TOKENS="identidade:segredo:papel" (segredo com 32+ caracteres, ex.: openssl rand -hex 32).',
    );
  }
  const tokenEfemero = randomBytes(32).toString('hex');
  return {
    credenciais: [novaCredencial('local-efemero', tokenEfemero, 'admin')],
    tokenEfemero,
  };
}

/**
 * Autentica o cabeçalho `Authorization: Bearer <segredo>`.
 * Retorna o ator ou null (ausente/malformado/desconhecido — mesma
 * resposta para todos, sem oráculo de enumeração).
 */
// Cache de autenticação bem-sucedida (5 min, teto de entradas): sem
// ele, cada requisição pagaria um scrypt — custo vira vetor de DoS.
// A chave é HMAC com pepper do processo; o segredo não fica em claro.
const PEPPER_CACHE = randomBytes(32);
const cacheAuth = new Map<string, { ator: Ator; expiraEm: number }>();

export function autenticar(
  credenciais: Credencial[],
  cabecalho: string | string[] | undefined,
): Ator | null {
  if (typeof cabecalho !== 'string') return null;
  const casamento = /^Bearer[ \t]+(\S+)$/i.exec(cabecalho.trim());
  if (!casamento) return null;
  const segredo = casamento[1] as string;
  const chaveCache = createHmac('sha256', PEPPER_CACHE).update(segredo, 'utf8').digest('hex');
  const emCache = cacheAuth.get(chaveCache);
  if (emCache && emCache.expiraEm > Date.now()) return emCache.ator;
  let ator: Ator | null = null;
  for (const credencial of credenciais) {
    if (timingSafeEqual(hashSegredo(segredo, credencial.sal), credencial.hash)) {
      ator = { identidade: credencial.identidade, papel: credencial.papel };
    }
  }
  if (ator) {
    if (cacheAuth.size >= 1024) cacheAuth.clear();
    cacheAuth.set(chaveCache, { ator, expiraEm: Date.now() + 5 * 60_000 });
  }
  return ator;
}

export function temPapel(ator: Ator, minimo: Papel): boolean {
  return NIVEL[ator.papel] >= NIVEL[minimo];
}

/** Papel mínimo exigido por rota; null = rota pública (sem dado). */
export function papelExigido(metodo: string, caminho: string): Papel | null {
  const rota = caminho.split('?')[0] as string;
  if (metodo === 'GET' && (rota === '/health' || rota === '/' || rota === '/index.html' ||
      rota === '/app.js' || rota === '/styles.css' || rota === '/favicon.svg')) {
    return null; // casca do painel e saúde: nenhum dado de incidente
  }
  if (rota.startsWith('/api/v1/auditoria') || rota === '/api/v1/metricas') return 'admin';
  if (metodo !== 'GET' && metodo !== 'HEAD') return 'operador';
  return 'leitor';
}

/**
 * Freio de força bruta: falhas de autenticação por IP em janela
 * deslizante de 1 minuto. Acima do teto, 429 até a janela esvaziar.
 * (Além do rate-limit global por IP já existente.)
 */
export class FreioFalhasAuth {
  private readonly falhas = new Map<string, number[]>();
  constructor(private readonly maxPorMinuto: number) {}

  /** true se o IP já estourou o teto de falhas na janela. */
  bloqueado(ip: string, agora = Date.now()): boolean {
    return this.recentes(ip, agora).length >= this.maxPorMinuto;
  }

  registrarFalha(ip: string, agora = Date.now()): void {
    const lista = this.recentes(ip, agora);
    lista.push(agora);
    this.falhas.set(ip, lista);
    // Higiene: mapa não cresce sem limite com IPs de passagem.
    if (this.falhas.size > 10_000) {
      for (const [chave, tempos] of this.falhas) {
        if (tempos.every((t) => agora - t >= 60_000)) this.falhas.delete(chave);
      }
    }
  }

  private recentes(ip: string, agora: number): number[] {
    const lista = (this.falhas.get(ip) ?? []).filter((t) => agora - t < 60_000);
    if (lista.length === 0) this.falhas.delete(ip);
    else this.falhas.set(ip, lista);
    return lista;
  }
}
