/**
 * Persistência local (SQLite, better-sqlite3).
 *
 * - `incidentes`: um registro por incidente, com os 12 itens do
 *   art. 6º, § 2º, da Res. CD/ANPD nº 15/2024. O registro do incidente
 *   deve ser mantido por pelo menos 5 anos (art. 10 do regulamento) —
 *   nada aqui apaga incidente: a exclusão não existe na API.
 * - `evidencias`: só metadados (nome original, tipo, tamanho, SHA-256);
 *   o arquivo fica em `data/evidencias/<incidenteId>/<sha256>`.
 * - `auditoria`: trilha SÓ DE ACRÉSCIMO com cadeia de hash (cada linha
 *   carrega o SHA-256 da anterior — tamper-evidence). Sem UPDATE nem
 *   DELETE: qualquer tentativa de alterar a trilha quebra a cadeia.
 *
 * Sem dado sensível em log (A11): o banco guarda o necessário para a
 * comunicação — a descrição não deve conter dados de titulares
 *   identificáveis (o painel avisa isso no formulário).
 */
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import type { Incidente, StatusIncidente, TipoIncidente } from './domain/incidente.js';

export interface Evidencia {
  id: string;
  incidenteId: string;
  nomeOriginal: string;
  tipoConteudo: string;
  tamanhoBytes: number;
  sha256: string;
  descricao: string | null;
  criadoEm: string;
}

export interface RegistroAuditoria {
  id: number;
  criadoEm: string;
  incidenteId: string | null;
  acao: string;
  detalhe: string | null;
  hash: string;
  hashAnterior: string | null;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS incidentes (
  id TEXT PRIMARY KEY,
  protocolo TEXT NOT NULL UNIQUE,
  titulo TEXT NOT NULL,
  descricao TEXT NOT NULL,
  causa_principal TEXT,
  tipo TEXT NOT NULL,
  data_ocorrencia TEXT,
  data_conhecimento TEXT NOT NULL,
  categorias_dados TEXT NOT NULL,
  titulares_afetados INTEGER,
  titulares_criancas INTEGER,
  titulares_adolescentes INTEGER,
  titulares_idosos INTEGER,
  total_titulares_atividades INTEGER,
  medidas_antes TEXT,
  medidas_depois TEXT,
  riscos_impactos TEXT,
  medidas_mitigacao TEXT,
  motivo_demora TEXT,
  controlador_nome TEXT NOT NULL,
  controlador_cnpj TEXT,
  controlador_email TEXT,
  controlador_telefone TEXT,
  encarregado_nome TEXT NOT NULL,
  encarregado_email TEXT NOT NULL,
  encarregado_telefone TEXT,
  operador_nome TEXT,
  operador_cnpj TEXT,
  pequeno_porte INTEGER NOT NULL DEFAULT 0,
  risco_relevante INTEGER,
  status TEXT NOT NULL DEFAULT 'rascunho',
  protocolo_anpd TEXT,
  data_limite TEXT NOT NULL,
  criado_em TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_incidentes_status ON incidentes(status);
CREATE INDEX IF NOT EXISTS idx_incidentes_conhecimento ON incidentes(data_conhecimento);
CREATE TABLE IF NOT EXISTS evidencias (
  id TEXT PRIMARY KEY,
  incidente_id TEXT NOT NULL REFERENCES incidentes(id),
  nome_original TEXT NOT NULL,
  tipo_conteudo TEXT NOT NULL,
  tamanho_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  descricao TEXT,
  criado_em TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_evidencias_incidente ON evidencias(incidente_id);
CREATE TABLE IF NOT EXISTS auditoria (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  criado_em TEXT NOT NULL,
  incidente_id TEXT,
  acao TEXT NOT NULL,
  detalhe TEXT,
  hash TEXT NOT NULL,
  hash_anterior TEXT
);
CREATE INDEX IF NOT EXISTS idx_auditoria_incidente ON auditoria(incidente_id);
CREATE TABLE IF NOT EXISTS idempotencia (
  chave_hash TEXT PRIMARY KEY,
  identidade TEXT NOT NULL,
  incidente_id TEXT NOT NULL REFERENCES incidentes(id),
  criado_em TEXT NOT NULL
);
`;

function agoraIso(): string {
  return new Date().toISOString();
}

export function hashAuditoria(
  hashAnterior: string | null,
  criadoEm: string,
  incidenteId: string | null,
  acao: string,
  detalhe: string | null,
): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        anterior: hashAnterior ?? 'GENESIS',
        criadoEm,
        incidenteId,
        acao,
        detalhe,
      }),
    )
    .digest('hex');
}

type LinhaIncidente = {
  id: string;
  protocolo: string;
  titulo: string;
  descricao: string;
  causa_principal: string | null;
  tipo: string;
  data_ocorrencia: string | null;
  data_conhecimento: string;
  categorias_dados: string;
  titulares_afetados: number | null;
  titulares_criancas: number | null;
  titulares_adolescentes: number | null;
  titulares_idosos: number | null;
  total_titulares_atividades: number | null;
  medidas_antes: string | null;
  medidas_depois: string | null;
  riscos_impactos: string | null;
  medidas_mitigacao: string | null;
  motivo_demora: string | null;
  controlador_nome: string;
  controlador_cnpj: string | null;
  controlador_email: string | null;
  controlador_telefone: string | null;
  encarregado_nome: string;
  encarregado_email: string;
  encarregado_telefone: string | null;
  operador_nome: string | null;
  operador_cnpj: string | null;
  pequeno_porte: number;
  risco_relevante: number | null;
  status: string;
  protocolo_anpd: string | null;
  data_limite: string;
  criado_em: string;
  atualizado_em: string;
};

function linhaParaIncidente(linha: LinhaIncidente): Incidente {
  return {
    id: linha.id,
    protocolo: linha.protocolo,
    titulo: linha.titulo,
    descricao: linha.descricao,
    causaPrincipal: linha.causa_principal,
    tipo: linha.tipo as TipoIncidente,
    dataOcorrencia: linha.data_ocorrencia,
    dataConhecimento: linha.data_conhecimento,
    categoriasDados: JSON.parse(linha.categorias_dados) as string[],
    titularesAfetados: linha.titulares_afetados,
    titularesCriancas: linha.titulares_criancas,
    titularesAdolescentes: linha.titulares_adolescentes,
    titularesIdosos: linha.titulares_idosos,
    totalTitularesAtividades: linha.total_titulares_atividades,
    medidasAntes: linha.medidas_antes,
    medidasDepois: linha.medidas_depois,
    riscosImpactos: linha.riscos_impactos,
    medidasMitigacao: linha.medidas_mitigacao,
    motivoDemora: linha.motivo_demora,
    controladorNome: linha.controlador_nome,
    controladorCnpj: linha.controlador_cnpj,
    controladorEmail: linha.controlador_email,
    controladorTelefone: linha.controlador_telefone,
    encarregadoNome: linha.encarregado_nome,
    encarregadoEmail: linha.encarregado_email,
    encarregadoTelefone: linha.encarregado_telefone,
    operadorNome: linha.operador_nome,
    operadorCnpj: linha.operador_cnpj,
    pequenoPorte: linha.pequeno_porte === 1,
    riscoRelevante: linha.risco_relevante === null ? null : linha.risco_relevante === 1,
    status: linha.status as StatusIncidente,
    protocoloAnpd: linha.protocolo_anpd,
    dataLimite: linha.data_limite,
    criadoEm: linha.criado_em,
    atualizadoEm: linha.atualizado_em,
  };
}

export class Store {
  private db: Database.Database;
  readonly dataDir: string;

  constructor(dataDir: string) {
    this.dataDir = dataDir;
    mkdirSync(join(dataDir, 'evidencias'), { recursive: true });
    this.db = new Database(join(dataDir, 'comunica-anpd.db'));
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.db.exec(SCHEMA);
  }

  close(): void {
    this.db.close();
  }

  /** Próximo número de protocolo do ano (INC-2026-0001...). */
  proximoProtocolo(ano: number): string {
    const prefixo = `INC-${ano}-`;
    const linha = this.db
      .prepare('SELECT protocolo FROM incidentes WHERE protocolo LIKE ? ORDER BY protocolo DESC LIMIT 1')
      .get(`${prefixo}%`) as { protocolo: string } | undefined;
    const proximo = linha ? Number.parseInt(linha.protocolo.slice(prefixo.length), 10) + 1 : 1;
    return `${prefixo}${String(proximo).padStart(4, '0')}`;
  }

  criarIncidente(
    dados: Omit<Incidente, 'id' | 'protocolo' | 'criadoEm' | 'atualizadoEm'>,
    idempotencia?: { chaveHash: string; identidade: string },
  ): { incidente: Incidente; repetido: boolean } {
    const id = randomUUID();
    const ano = Number.parseInt(dados.dataConhecimento.slice(0, 4), 10);
    const protocolo = this.proximoProtocolo(ano);
    const agora = agoraIso();
    const inserir = this.db.prepare(
      `INSERT INTO incidentes (
        id, protocolo, titulo, descricao, causa_principal, tipo,
        data_ocorrencia, data_conhecimento, categorias_dados,
        titulares_afetados, titulares_criancas, titulares_adolescentes, titulares_idosos,
        total_titulares_atividades, medidas_antes, medidas_depois,
        riscos_impactos, medidas_mitigacao, motivo_demora,
        controlador_nome, controlador_cnpj, controlador_email, controlador_telefone,
        encarregado_nome, encarregado_email, encarregado_telefone,
        operador_nome, operador_cnpj, pequeno_porte, risco_relevante,
        status, protocolo_anpd, data_limite, criado_em, atualizado_em
      ) VALUES (
        @id, @protocolo, @titulo, @descricao, @causaPrincipal, @tipo,
        @dataOcorrencia, @dataConhecimento, @categoriasDados,
        @titularesAfetados, @titularesCriancas, @titularesAdolescentes, @titularesIdosos,
        @totalTitularesAtividades, @medidasAntes, @medidasDepois,
        @riscosImpactos, @medidasMitigacao, @motivoDemora,
        @controladorNome, @controladorCnpj, @controladorEmail, @controladorTelefone,
        @encarregadoNome, @encarregadoEmail, @encarregadoTelefone,
        @operadorNome, @operadorCnpj, @pequenoPorte, @riscoRelevante,
        @status, @protocoloAnpd, @dataLimite, @criadoEm, @atualizadoEm
      )`,
    );
    let repetido: Incidente | null = null;
    const transacao = this.db.transaction(() => {
      if (idempotencia) {
        // Checagem + criação + registro na MESMA transação: retry
        // concorrente com a mesma chave não duplica o incidente.
        repetido = this.buscarIdempotente(idempotencia.chaveHash, idempotencia.identidade);
        if (repetido) return;
      }
      inserir.run({
        id,
        protocolo,
        titulo: dados.titulo,
        descricao: dados.descricao,
        causaPrincipal: dados.causaPrincipal,
        tipo: dados.tipo,
        dataOcorrencia: dados.dataOcorrencia,
        dataConhecimento: dados.dataConhecimento,
        categoriasDados: JSON.stringify(dados.categoriasDados),
        titularesAfetados: dados.titularesAfetados,
        titularesCriancas: dados.titularesCriancas,
        titularesAdolescentes: dados.titularesAdolescentes,
        titularesIdosos: dados.titularesIdosos,
        totalTitularesAtividades: dados.totalTitularesAtividades,
        medidasAntes: dados.medidasAntes,
        medidasDepois: dados.medidasDepois,
        riscosImpactos: dados.riscosImpactos,
        medidasMitigacao: dados.medidasMitigacao,
        motivoDemora: dados.motivoDemora,
        controladorNome: dados.controladorNome,
        controladorCnpj: dados.controladorCnpj,
        controladorEmail: dados.controladorEmail,
        controladorTelefone: dados.controladorTelefone,
        encarregadoNome: dados.encarregadoNome,
        encarregadoEmail: dados.encarregadoEmail,
        encarregadoTelefone: dados.encarregadoTelefone,
        operadorNome: dados.operadorNome,
        operadorCnpj: dados.operadorCnpj,
        pequenoPorte: dados.pequenoPorte ? 1 : 0,
        riscoRelevante: dados.riscoRelevante === null ? null : dados.riscoRelevante ? 1 : 0,
        status: dados.status,
        protocoloAnpd: dados.protocoloAnpd,
        dataLimite: dados.dataLimite,
        criadoEm: agora,
        atualizadoEm: agora,
      });
      this.registrarAuditoria(id, 'incidente_criado', `Protocolo ${protocolo} criado.`);
      if (idempotencia) {
        this.registrarIdempotencia(idempotencia.chaveHash, idempotencia.identidade, id);
      }
    });
    transacao();
    if (repetido) return { incidente: repetido, repetido: true };
    const criado = this.buscarIncidente(id);
    if (!criado) throw new Error('incidente não encontrado após criar');
    return { incidente: criado, repetido: false };
  }

  buscarIncidente(id: string): Incidente | null {
    const linha = this.db
      .prepare('SELECT * FROM incidentes WHERE id = ?')
      .get(id) as LinhaIncidente | undefined;
    return linha ? linhaParaIncidente(linha) : null;
  }

  listarIncidentes(filtro: {
    status?: StatusIncidente;
    limit: number;
    offset: number;
  }): { itens: Incidente[]; total: number } {
    const condicoes: string[] = [];
    const params: unknown[] = [];
    if (filtro.status) {
      condicoes.push('status = ?');
      params.push(filtro.status);
    }
    const onde = condicoes.length > 0 ? `WHERE ${condicoes.join(' AND ')}` : '';
    const total = (
      this.db.prepare(`SELECT COUNT(*) AS n FROM incidentes ${onde}`).get(...params) as {
        n: number;
      }
    ).n;
    const linhas = this.db
      .prepare(
        `SELECT * FROM incidentes ${onde} ORDER BY data_conhecimento DESC, criado_em DESC LIMIT ? OFFSET ?`,
      )
      .all(...params, filtro.limit, filtro.offset) as LinhaIncidente[];
    return { itens: linhas.map(linhaParaIncidente), total };
  }

  atualizarIncidente(
    id: string,
    campos: Partial<Omit<Incidente, 'id' | 'protocolo' | 'criadoEm' | 'atualizadoEm'>>,
  ): Incidente | null {
    const atual = this.buscarIncidente(id);
    if (!atual) return null;
    const mesclado: Incidente = { ...atual, ...campos, atualizadoEm: agoraIso() };
    const atualizar = this.db.prepare(
      `UPDATE incidentes SET
        titulo = @titulo, descricao = @descricao, causa_principal = @causaPrincipal,
        tipo = @tipo, data_ocorrencia = @dataOcorrencia, data_conhecimento = @dataConhecimento,
        categorias_dados = @categoriasDados,
        titulares_afetados = @titularesAfetados, titulares_criancas = @titularesCriancas,
        titulares_adolescentes = @titularesAdolescentes, titulares_idosos = @titularesIdosos,
        total_titulares_atividades = @totalTitularesAtividades,
        medidas_antes = @medidasAntes, medidas_depois = @medidasDepois,
        riscos_impactos = @riscosImpactos, medidas_mitigacao = @medidasMitigacao,
        motivo_demora = @motivoDemora,
        controlador_nome = @controladorNome, controlador_cnpj = @controladorCnpj,
        controlador_email = @controladorEmail, controlador_telefone = @controladorTelefone,
        encarregado_nome = @encarregadoNome, encarregado_email = @encarregadoEmail,
        encarregado_telefone = @encarregadoTelefone,
        operador_nome = @operadorNome, operador_cnpj = @operadorCnpj,
        pequeno_porte = @pequenoPorte, risco_relevante = @riscoRelevante,
        status = @status, protocolo_anpd = @protocoloAnpd,
        data_limite = @dataLimite, atualizado_em = @atualizadoEm
      WHERE id = @id`,
    );
    const transacao = this.db.transaction(() => {
      atualizar.run({
        id,
        titulo: mesclado.titulo,
        descricao: mesclado.descricao,
        causaPrincipal: mesclado.causaPrincipal,
        tipo: mesclado.tipo,
        dataOcorrencia: mesclado.dataOcorrencia,
        dataConhecimento: mesclado.dataConhecimento,
        categoriasDados: JSON.stringify(mesclado.categoriasDados),
        titularesAfetados: mesclado.titularesAfetados,
        titularesCriancas: mesclado.titularesCriancas,
        titularesAdolescentes: mesclado.titularesAdolescentes,
        titularesIdosos: mesclado.titularesIdosos,
        totalTitularesAtividades: mesclado.totalTitularesAtividades,
        medidasAntes: mesclado.medidasAntes,
        medidasDepois: mesclado.medidasDepois,
        riscosImpactos: mesclado.riscosImpactos,
        medidasMitigacao: mesclado.medidasMitigacao,
        motivoDemora: mesclado.motivoDemora,
        controladorNome: mesclado.controladorNome,
        controladorCnpj: mesclado.controladorCnpj,
        controladorEmail: mesclado.controladorEmail,
        controladorTelefone: mesclado.controladorTelefone,
        encarregadoNome: mesclado.encarregadoNome,
        encarregadoEmail: mesclado.encarregadoEmail,
        encarregadoTelefone: mesclado.encarregadoTelefone,
        operadorNome: mesclado.operadorNome,
        operadorCnpj: mesclado.operadorCnpj,
        pequenoPorte: mesclado.pequenoPorte ? 1 : 0,
        riscoRelevante: mesclado.riscoRelevante === null ? null : mesclado.riscoRelevante ? 1 : 0,
        status: mesclado.status,
        protocoloAnpd: mesclado.protocoloAnpd,
        dataLimite: mesclado.dataLimite,
        atualizadoEm: mesclado.atualizadoEm,
      });
      this.registrarAuditoria(id, 'incidente_atualizado', `Incidente ${mesclado.protocolo} atualizado.`);
    });
    transacao();
    return this.buscarIncidente(id);
  }

  registrarEvidencia(meta: Omit<Evidencia, 'id' | 'criadoEm'>): Evidencia {
    const id = randomUUID();
    const criadoEm = agoraIso();
    const transacao = this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO evidencias (id, incidente_id, nome_original, tipo_conteudo, tamanho_bytes, sha256, descricao, criado_em)
           VALUES (@id, @incidenteId, @nomeOriginal, @tipoConteudo, @tamanhoBytes, @sha256, @descricao, @criadoEm)`,
        )
        .run({ id, ...meta, criadoEm });
      this.registrarAuditoria(
        meta.incidenteId,
        'evidencia_registrada',
        `Evidência ${meta.nomeOriginal} registrada (SHA-256 ${meta.sha256.slice(0, 16)}…).`,
      );
    });
    transacao();
    return { id, ...meta, criadoEm };
  }

  listarEvidencias(incidenteId: string): Evidencia[] {
    const linhas = this.db
      .prepare('SELECT * FROM evidencias WHERE incidente_id = ? ORDER BY criado_em ASC')
      .all(incidenteId) as Array<{
      id: string;
      incidente_id: string;
      nome_original: string;
      tipo_conteudo: string;
      tamanho_bytes: number;
      sha256: string;
      descricao: string | null;
      criado_em: string;
    }>;
    return linhas.map((l) => ({
      id: l.id,
      incidenteId: l.incidente_id,
      nomeOriginal: l.nome_original,
      tipoConteudo: l.tipo_conteudo,
      tamanhoBytes: l.tamanho_bytes,
      sha256: l.sha256,
      descricao: l.descricao,
      criadoEm: l.criado_em,
    }));
  }

  buscarEvidencia(id: string): Evidencia | null {
    const l = this.db.prepare('SELECT * FROM evidencias WHERE id = ?').get(id) as
      | {
          id: string;
          incidente_id: string;
          nome_original: string;
          tipo_conteudo: string;
          tamanho_bytes: number;
          sha256: string;
          descricao: string | null;
          criado_em: string;
        }
      | undefined;
    if (!l) return null;
    return {
      id: l.id,
      incidenteId: l.incidente_id,
      nomeOriginal: l.nome_original,
      tipoConteudo: l.tipo_conteudo,
      tamanhoBytes: l.tamanho_bytes,
      sha256: l.sha256,
      descricao: l.descricao,
      criadoEm: l.criado_em,
    };
  }

  /** Incidente já criado com esta Idempotency-Key (hash) por esta identidade. */
  buscarIdempotente(chaveHash: string, identidade: string): Incidente | null {
    const linha = this.db
      .prepare('SELECT incidente_id FROM idempotencia WHERE chave_hash = ? AND identidade = ?')
      .get(chaveHash, identidade) as { incidente_id: string } | undefined;
    return linha ? this.buscarIncidente(linha.incidente_id) : null;
  }

  registrarIdempotencia(chaveHash: string, identidade: string, incidenteId: string): void {
    this.db
      .prepare(
        `INSERT INTO idempotencia (chave_hash, identidade, incidente_id, criado_em)
         VALUES (@chaveHash, @identidade, @incidenteId, @criadoEm)
         ON CONFLICT(chave_hash) DO NOTHING`,
      )
      .run({ chaveHash, identidade, incidenteId, criadoEm: agoraIso() });
  }

  /** Contagens para /api/v1/metricas (admin) — sem dado de incidente. */
  metricas(): { incidentes: number; evidencias: number; registrosAuditoria: number } {
    const contar = (tabela: string): number =>
      (this.db.prepare(`SELECT COUNT(*) AS n FROM ${tabela}`).get() as { n: number }).n;
    return {
      incidentes: contar('incidentes'),
      evidencias: contar('evidencias'),
      registrosAuditoria: contar('auditoria'),
    };
  }

  /** Registra na trilha append-only (cadeia de hash). Sem UPDATE/DELETE. */
  registrarAuditoria(incidenteId: string | null, acao: string, detalhe: string | null): void {
    const anterior = this.db
      .prepare('SELECT hash FROM auditoria ORDER BY id DESC LIMIT 1')
      .get() as { hash: string } | undefined;
    const hashAnterior = anterior?.hash ?? null;
    const criadoEm = agoraIso();
    const hash = hashAuditoria(hashAnterior, criadoEm, incidenteId, acao, detalhe);
    this.db
      .prepare(
        `INSERT INTO auditoria (criado_em, incidente_id, acao, detalhe, hash, hash_anterior)
         VALUES (@criadoEm, @incidenteId, @acao, @detalhe, @hash, @hashAnterior)`,
      )
      .run({ criadoEm, incidenteId, acao, detalhe, hash, hashAnterior });
  }

  listarAuditoria(filtro: { incidenteId?: string; limit: number; offset: number }): {
    itens: RegistroAuditoria[];
    total: number;
  } {
    const condicoes: string[] = [];
    const params: unknown[] = [];
    if (filtro.incidenteId) {
      condicoes.push('incidente_id = ?');
      params.push(filtro.incidenteId);
    }
    const onde = condicoes.length > 0 ? `WHERE ${condicoes.join(' AND ')}` : '';
    const total = (
      this.db.prepare(`SELECT COUNT(*) AS n FROM auditoria ${onde}`).get(...params) as {
        n: number;
      }
    ).n;
    const linhas = this.db
      .prepare(
        `SELECT id, criado_em, incidente_id, acao, detalhe, hash, hash_anterior
         FROM auditoria ${onde} ORDER BY id DESC LIMIT ? OFFSET ?`,
      )
      .all(...params, filtro.limit, filtro.offset) as Array<{
      id: number;
      criado_em: string;
      incidente_id: string | null;
      acao: string;
      detalhe: string | null;
      hash: string;
      hash_anterior: string | null;
    }>;
    return {
      itens: linhas.map((l) => ({
        id: l.id,
        criadoEm: l.criado_em,
        incidenteId: l.incidente_id,
        acao: l.acao,
        detalhe: l.detalhe,
        hash: l.hash,
        hashAnterior: l.hash_anterior,
      })),
      total,
    };
  }

  /** Verifica a cadeia de hash da trilha (tamper-evidence). */
  verificarCadeiaAuditoria(): { integra: boolean; total: number; primeiraQuebra: number | null } {
    const linhas = this.db
      .prepare('SELECT id, criado_em, incidente_id, acao, detalhe, hash, hash_anterior FROM auditoria ORDER BY id ASC')
      .all() as Array<{
      id: number;
      criado_em: string;
      incidente_id: string | null;
      acao: string;
      detalhe: string | null;
      hash: string;
      hash_anterior: string | null;
    }>;
    let anterior: string | null = null;
    for (const l of linhas) {
      if (l.hash_anterior !== anterior) {
        return { integra: false, total: linhas.length, primeiraQuebra: l.id };
      }
      const esperado = hashAuditoria(anterior, l.criado_em, l.incidente_id, l.acao, l.detalhe);
      if (esperado !== l.hash) {
        return { integra: false, total: linhas.length, primeiraQuebra: l.id };
      }
      anterior = l.hash;
    }
    return { integra: true, total: linhas.length, primeiraQuebra: null };
  }
}
