/**
 * Validação de entrada (A9) — Zod em todos os pontos de entrada.
 * Nada que chega de fora é usado sem passar por aqui: tipo, formato,
 * tamanho máximo e lista de valores permitidos. Caracteres de controle
 * são rejeitados em texto livre; CNPJ é validado em formato e dígitos
 * verificadores; e-mail em formato.
 */
import { z } from 'zod';
import { TIPOS_INCIDENTE, VALORES_CATEGORIA } from './domain/incidente.js';
import { hojeEmBrasilia, parseDataCivil } from './domain/feriados.js';

/* A regex rejeita caracteres de controle em texto livre (A9) — os
   caracteres de controle são o ponto da expressão, não um acidente. */
// eslint-disable-next-line no-control-regex
const SEM_CONTROLE = /^[^\u0000-\u001F\u007F]*$/;

function texto(limite: number, obrigatorio = false) {
  const base = z
    .string()
    .max(limite, `Texto com no máximo ${limite} caracteres.`)
    .regex(SEM_CONTROLE, 'Caracteres de controle não são permitidos.');
  return obrigatorio ? base.min(1, 'Campo obrigatório.') : base;
}

const textoOpcional = (limite: number) =>
  z
    .string()
    .max(limite, `Texto com no máximo ${limite} caracteres.`)
    .regex(SEM_CONTROLE, 'Caracteres de controle não são permitidos.')
    .nullable()
    .optional();

const dataCivil = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data no formato AAAA-MM-DD.')
  .refine((v) => parseDataCivil(v) !== null, 'Data inválida.');

const dataCivilOpcional = dataCivil.nullable().optional();

const contagem = z
  .number()
  .int('Número inteiro.')
  .min(0, 'Não pode ser negativo.')
  .max(1_000_000_000, 'Número muito grande.')
  .nullable()
  .optional();

/** Valida os dígitos verificadores do CNPJ (14 dígitos). */
export function cnpjValido(cnpj: string): boolean {
  const digitos = cnpj.replace(/\D/g, '');
  if (digitos.length !== 14 || /^(\d)\1{13}$/.test(digitos)) return false;
  const calcular = (base: string, pesos: number[]): number => {
    const soma = [...base].reduce((acc, d, i) => acc + Number(d) * pesos[i], 0);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  const primeiro = calcular(digitos.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  if (primeiro !== Number(digitos[12])) return false;
  const segundo = calcular(digitos.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return segundo === Number(digitos[13]);
}

const cnpj = z
  .string()
  .max(18)
  .refine((v) => cnpjValido(v), 'CNPJ inválido.')
  .nullable()
  .optional();

const email = z
  .string()
  .max(254)
  .email('E-mail inválido.')
  .nullable()
  .optional();

const emailObrigatorio = z.string().max(254).email('E-mail inválido.');

const listaDatas = z
  .array(dataCivil)
  .max(366, 'No máximo 366 datas.')
  .optional();

export const PrazoSchema = z
  .object({
    dataConhecimento: dataCivil,
    pequenoPorte: z.boolean().optional().default(false),
    feriadosExtras: listaDatas,
    feriadosExcluidos: listaDatas,
  })
  .strict();

export const FeriadosQuerySchema = z.object({
  ano: z.coerce
    .number()
    .int()
    .min(2000)
    .max(2100)
    .default(new Date().getFullYear()),
});

const checarDatas = (v: { dataOcorrencia?: string | null; dataConhecimento?: string }) =>
  v.dataOcorrencia === undefined ||
  v.dataOcorrencia === null ||
  v.dataConhecimento === undefined ||
  v.dataOcorrencia <= v.dataConhecimento;

const IncidenteBaseSchema = z
  .object({
    titulo: texto(200, true),
    descricao: texto(10000, true),
    causaPrincipal: textoOpcional(5000),
    tipo: z.enum(TIPOS_INCIDENTE.map((t) => t.valor) as [string, ...string[]]),
    dataOcorrencia: dataCivilOpcional,
    dataConhecimento: dataCivil,
    categoriasDados: z
      .array(z.string().refine((v) => VALORES_CATEGORIA.has(v), 'Categoria inválida.'))
      .min(1, 'Informe ao menos uma categoria de dado afetado.')
      .max(16),
    titularesAfetados: contagem,
    titularesCriancas: contagem,
    titularesAdolescentes: contagem,
    titularesIdosos: contagem,
    totalTitularesAtividades: contagem,
    medidasAntes: textoOpcional(10000),
    medidasDepois: textoOpcional(10000),
    riscosImpactos: textoOpcional(10000),
    medidasMitigacao: textoOpcional(10000),
    motivoDemora: textoOpcional(5000),
    controladorNome: texto(200, true),
    controladorCnpj: cnpj,
    controladorEmail: email,
    controladorTelefone: textoOpcional(40),
    encarregadoNome: texto(200, true),
    encarregadoEmail: emailObrigatorio,
    encarregadoTelefone: textoOpcional(40),
    operadorNome: textoOpcional(200),
    operadorCnpj: cnpj,
    pequenoPorte: z.boolean().optional().default(false),
    riscoRelevante: z.boolean().nullable().optional(),
  })
  .strict();

// AUD-06 21/12/2026: conhecimento no futuro era aceito (201) e o
// prazo legal nascia calculado a partir de uma data que ainda não
// aconteceu. Incidente se conhece hoje ou antes — nunca depois.
const conhecimentoNaoFuturo = (v: { dataConhecimento?: string }) =>
  v.dataConhecimento === undefined || v.dataConhecimento <= hojeEmBrasilia();
const MSG_CONHECIMENTO_FUTURO =
  'A data do conhecimento não pode estar no futuro.';

export const CriarIncidenteSchema = IncidenteBaseSchema.refine(checarDatas, {
  message: 'A data da ocorrência não pode ser posterior à data do conhecimento.',
  path: ['dataOcorrencia'],
}).refine(conhecimentoNaoFuturo, {
  message: MSG_CONHECIMENTO_FUTURO,
  path: ['dataConhecimento'],
});

export const AtualizarIncidenteSchema = IncidenteBaseSchema.partial()
  .refine(checarDatas, {
    message: 'A data da ocorrência não pode ser posterior à data do conhecimento.',
    path: ['dataOcorrencia'],
  })
  .refine(conhecimentoNaoFuturo, {
    message: MSG_CONHECIMENTO_FUTURO,
    path: ['dataConhecimento'],
  });

export const TransicaoSchema = z
  .object({
    status: z.enum(['rascunho', 'em_analise', 'comunicado_anpd', 'comunicado_titulares', 'encerrado']),
    protocoloAnpd: textoOpcional(100),
  })
  .strict();

export const AvaliarRiscoSchema = z
  .object({
    afetaSignificativamente: z.boolean(),
    categoriasDados: z
      .array(z.string().refine((v) => VALORES_CATEGORIA.has(v), 'Categoria inválida.'))
      .max(16),
    titularesAfetados: z.number().int().min(0).max(1_000_000_000).default(0),
    titularesVulneraveis: z.number().int().min(0).max(1_000_000_000).default(0),
    largaEscala: z.boolean().default(false),
    dadoSobSigilo: z.boolean().default(false),
  })
  .strict();

export const ListarQuerySchema = z.object({
  status: z
    .enum(['rascunho', 'em_analise', 'comunicado_anpd', 'comunicado_titulares', 'encerrado'])
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export const AuditoriaQuerySchema = z.object({
  incidenteId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const IdParamsSchema = z.object({
  id: z.string().uuid('Identificador inválido.'),
});

export const EvidenciaParamsSchema = z.object({
  id: z.string().uuid('Identificador inválido.'),
  evidenciaId: z.string().uuid('Identificador inválido.'),
});

/** JSON Schema (para o OpenAPI) — espelho dos schemas Zod acima. */
export const jsonSchemas = {
  PrazoEntrada: {
    type: 'object',
    required: ['dataConhecimento'],
    additionalProperties: false,
    properties: {
      dataConhecimento: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
      pequenoPorte: { type: 'boolean', default: false, description: 'Agente de pequeno porte: 6 dias úteis.' },
      feriadosExtras: { type: 'array', items: { type: 'string' }, description: 'Dias extras não úteis (ex.: feriado municipal).' },
      feriadosExcluidos: { type: 'array', items: { type: 'string' }, description: 'Feriados nacionais a desconsiderar (ex.: Corpus Christi).' },
    },
  },
  PrazoResultado: {
    type: 'object',
    properties: {
      dataConhecimento: { type: 'string' },
      diasUteis: { type: 'integer' },
      dataLimite: { type: 'string' },
      dataLimiteComplementacao: { type: 'string' },
      status: { type: 'string', enum: ['dentro_do_prazo', 'vence_hoje', 'vencido'] },
      diasRestantes: { type: 'integer' },
      feriadosNoIntervalo: { type: 'array', items: { type: 'object' } },
      finsDeSemanaPulados: { type: 'integer' },
    },
  },
  AvaliarRiscoEntrada: {
    type: 'object',
    required: ['afetaSignificativamente', 'categoriasDados'],
    additionalProperties: false,
    properties: {
      afetaSignificativamente: { type: 'boolean' },
      categoriasDados: { type: 'array', items: { type: 'string' } },
      titularesAfetados: { type: 'integer', default: 0 },
      titularesVulneraveis: { type: 'integer', default: 0 },
      largaEscala: { type: 'boolean', default: false },
      dadoSobSigilo: { type: 'boolean', default: false },
    },
  },
  IncidenteEntrada: {
    type: 'object',
    required: ['titulo', 'descricao', 'tipo', 'dataConhecimento', 'categoriasDados', 'controladorNome', 'encarregadoNome', 'encarregadoEmail'],
    additionalProperties: false,
    properties: {
      titulo: { type: 'string', maxLength: 200 },
      descricao: { type: 'string', maxLength: 10000 },
      causaPrincipal: { type: 'string', maxLength: 5000, nullable: true },
      tipo: { type: 'string', enum: TIPOS_INCIDENTE.map((t) => t.valor) },
      dataOcorrencia: { type: 'string', nullable: true },
      dataConhecimento: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
      categoriasDados: { type: 'array', items: { type: 'string' }, minItems: 1 },
      titularesAfetados: { type: 'integer', nullable: true },
      titularesCriancas: { type: 'integer', nullable: true },
      titularesAdolescentes: { type: 'integer', nullable: true },
      titularesIdosos: { type: 'integer', nullable: true },
      totalTitularesAtividades: { type: 'integer', nullable: true },
      medidasAntes: { type: 'string', maxLength: 10000, nullable: true },
      medidasDepois: { type: 'string', maxLength: 10000, nullable: true },
      riscosImpactos: { type: 'string', maxLength: 10000, nullable: true },
      medidasMitigacao: { type: 'string', maxLength: 10000, nullable: true },
      motivoDemora: { type: 'string', maxLength: 5000, nullable: true },
      controladorNome: { type: 'string', maxLength: 200 },
      controladorCnpj: { type: 'string', nullable: true },
      controladorEmail: { type: 'string', nullable: true },
      controladorTelefone: { type: 'string', maxLength: 40, nullable: true },
      encarregadoNome: { type: 'string', maxLength: 200 },
      encarregadoEmail: { type: 'string' },
      encarregadoTelefone: { type: 'string', maxLength: 40, nullable: true },
      operadorNome: { type: 'string', maxLength: 200, nullable: true },
      operadorCnpj: { type: 'string', nullable: true },
      pequenoPorte: { type: 'boolean', default: false },
      riscoRelevante: { type: 'boolean', nullable: true },
    },
  },
  IncidenteAtualizacao: {
    type: 'object',
    required: [],
    additionalProperties: false,
    properties: {
      titulo: { type: 'string', maxLength: 200 },
      descricao: { type: 'string', maxLength: 10000 },
      causaPrincipal: { type: 'string', maxLength: 5000, nullable: true },
      tipo: { type: 'string', enum: TIPOS_INCIDENTE.map((t) => t.valor) },
      dataOcorrencia: { type: 'string', nullable: true },
      dataConhecimento: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
      categoriasDados: { type: 'array', items: { type: 'string' }, minItems: 1 },
      titularesAfetados: { type: 'integer', nullable: true },
      titularesCriancas: { type: 'integer', nullable: true },
      titularesAdolescentes: { type: 'integer', nullable: true },
      titularesIdosos: { type: 'integer', nullable: true },
      totalTitularesAtividades: { type: 'integer', nullable: true },
      medidasAntes: { type: 'string', maxLength: 10000, nullable: true },
      medidasDepois: { type: 'string', maxLength: 10000, nullable: true },
      riscosImpactos: { type: 'string', maxLength: 10000, nullable: true },
      medidasMitigacao: { type: 'string', maxLength: 10000, nullable: true },
      motivoDemora: { type: 'string', maxLength: 5000, nullable: true },
      controladorNome: { type: 'string', maxLength: 200 },
      controladorCnpj: { type: 'string', nullable: true },
      controladorEmail: { type: 'string', nullable: true },
      controladorTelefone: { type: 'string', maxLength: 40, nullable: true },
      encarregadoNome: { type: 'string', maxLength: 200 },
      encarregadoEmail: { type: 'string' },
      encarregadoTelefone: { type: 'string', maxLength: 40, nullable: true },
      operadorNome: { type: 'string', maxLength: 200, nullable: true },
      operadorCnpj: { type: 'string', nullable: true },
      pequenoPorte: { type: 'boolean', default: false },
      riscoRelevante: { type: 'boolean', nullable: true },
    },
  },
} as const;
