/**
 * Prazo de comunicação do incidente à ANPD — LGPD art. 48 c/c
 * Resolução CD/ANPD nº 15/2024, arts. 6º e 9º.
 *
 * Regra: **3 dias úteis** contados do conhecimento de que o incidente
 * afetou dados pessoais; **6 dias úteis** para agente de pequeno porte
 * (art. 6º, § 1º). O dia do conhecimento é o dia 0 — o prazo vence no
 * 3º (ou 6º) dia útil seguinte. Dia útil = segunda a sexta, exceto
 * feriado nacional (ver `feriados.ts`).
 *
 * A comunicação pode ser complementada, de forma fundamentada, em até
 * 20 dias úteis (art. 6º, § 3º) — o prazo complementar também é
 * calculado aqui, para o painel mostrar as duas datas.
 */
import {
  feriadosNacionais,
  mapaFeriados,
  parseDataCivil,
  type Feriado,
} from './feriados.js';

export type StatusPrazo = 'dentro_do_prazo' | 'vence_hoje' | 'vencido';

export interface EntradaPrazo {
  /** Data civil do conhecimento (YYYY-MM-DD). */
  dataConhecimento: string;
  /** Agente de pequeno porte: 6 dias úteis em vez de 3. */
  pequenoPorte?: boolean;
  /** Dias extras a tratar como não úteis (ex.: feriado municipal). */
  feriadosExtras?: string[];
  /** Feriados nacionais a desconsiderar (ex.: Corpus Christi). */
  feriadosExcluidos?: string[];
  /** "Hoje" para o cálculo do status (YYYY-MM-DD). Padrão: hoje em Brasília. */
  hoje?: string;
}

export interface ResultadoPrazo {
  dataConhecimento: string;
  diasUteis: number;
  dataLimite: string;
  /** Prazo para complementar a comunicação (20 dias úteis). */
  dataLimiteComplementacao: string;
  status: StatusPrazo;
  /** Dias úteis restantes até o limite (negativo quando vencido). */
  diasRestantes: number;
  /** Feriados nacionais que caíram no intervalo contado. */
  feriadosNoIntervalo: Feriado[];
  /** Quantos fins de semana foram pulados no intervalo. */
  finsDeSemanaPulados: number;
}

function somarDiasCivil(data: Date, dias: number): Date {
  const copia = new Date(data.getTime());
  copia.setUTCDate(copia.getUTCDate() + dias);
  return copia;
}

function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function ehFimDeSemana(date: Date): boolean {
  const dia = date.getUTCDay();
  return dia === 0 || dia === 6;
}

/**
 * Soma `diasUteis` dias úteis a partir do dia SEGUINTE a `inicio`.
 * Devolve a data limite e o detalhe do que foi pulado.
 */
export function somarDiasUteis(
  inicio: string,
  diasUteis: number,
  opts: { feriadosExtras?: string[]; feriadosExcluidos?: string[] } = {},
): {
  dataLimite: string;
  feriadosNoIntervalo: Feriado[];
  finsDeSemanaPulados: number;
} {
  const dataInicio = parseDataCivil(inicio);
  if (!dataInicio) throw new Error('dataConhecimento inválida');
  const extras = new Set(opts.feriadosExtras ?? []);
  const excluidos = new Set(opts.feriadosExcluidos ?? []);
  // Margem generosa: o intervalo nunca passa de ~40 dias civis.
  const fimEstimado = iso(somarDiasCivil(dataInicio, diasUteis * 3 + 10));
  const mapa = mapaFeriados(inicio, fimEstimado);
  const feriadosNoIntervalo: Feriado[] = [];
  let finsDeSemanaPulados = 0;
  let contados = 0;
  let cursor = somarDiasCivil(dataInicio, 1);
  while (contados < diasUteis) {
    const atual = iso(cursor);
    const feriado = mapa.get(atual);
    const ehFeriado = (feriado && !excluidos.has(atual)) || extras.has(atual);
    if (ehFimDeSemana(cursor)) {
      finsDeSemanaPulados += 1;
    } else if (ehFeriado) {
      if (feriado) feriadosNoIntervalo.push(feriado);
    } else {
      contados += 1;
      if (contados === diasUteis) break;
    }
    cursor = somarDiasCivil(cursor, 1);
  }
  return { dataLimite: iso(cursor), feriadosNoIntervalo, finsDeSemanaPulados };
}

export function calcularPrazo(entrada: EntradaPrazo): ResultadoPrazo {
  const dataInicio = parseDataCivil(entrada.dataConhecimento);
  if (!dataInicio) throw new Error('dataConhecimento inválida');
  const diasUteis = entrada.pequenoPorte ? 6 : 3;
  const base = {
    feriadosExtras: entrada.feriadosExtras,
    feriadosExcluidos: entrada.feriadosExcluidos,
  };
  const limite = somarDiasUteis(entrada.dataConhecimento, diasUteis, base);
  const complemento = somarDiasUteis(entrada.dataConhecimento, 20, base);
  const hojeTexto = entrada.hoje ?? '';
  const hoje = hojeTexto ? parseDataCivil(hojeTexto) : null;
  if (hojeTexto && !hoje) throw new Error('hoje inválida');
  const limiteData = parseDataCivil(limite.dataLimite);
  if (!limiteData) throw new Error('data limite inválida');

  // Dias úteis restantes: conta de hoje até o limite (exclusive hoje,
  // inclusive o limite) — negativo quando o limite já passou.
  let diasRestantes = 0;
  let status: StatusPrazo;
  if (hoje) {
    if (iso(hoje) === limite.dataLimite) {
      status = 'vence_hoje';
      diasRestantes = 0;
    } else if (hoje.getTime() > limiteData.getTime()) {
      status = 'vencido';
      // Conta os dias úteis entre o limite (exclusive) e hoje (inclusive).
      let cursor = somarDiasCivil(limiteData, 1);
      let contagem = 0;
      while (cursor.getTime() <= hoje.getTime()) {
        const atual = iso(cursor);
        const feriado = mapaFeriados(atual, atual).get(atual);
        const excluido = (entrada.feriadosExcluidos ?? []).includes(atual);
        const extra = (entrada.feriadosExtras ?? []).includes(atual);
        if (!ehFimDeSemana(cursor) && !(feriado && !excluido) && !extra) {
          contagem += 1;
        }
        cursor = somarDiasCivil(cursor, 1);
      }
      diasRestantes = -contagem;
    } else {
      status = 'dentro_do_prazo';
      let cursor = somarDiasCivil(hoje, 1);
      let contagem = 0;
      while (cursor.getTime() <= limiteData.getTime()) {
        const atual = iso(cursor);
        const feriado = mapaFeriados(atual, atual).get(atual);
        const excluido = (entrada.feriadosExcluidos ?? []).includes(atual);
        const extra = (entrada.feriadosExtras ?? []).includes(atual);
        if (!ehFimDeSemana(cursor) && !(feriado && !excluido) && !extra) {
          contagem += 1;
        }
        cursor = somarDiasCivil(cursor, 1);
      }
      diasRestantes = contagem;
    }
  } else {
    status = 'dentro_do_prazo';
    diasRestantes = diasUteis;
  }

  return {
    dataConhecimento: entrada.dataConhecimento,
    diasUteis,
    dataLimite: limite.dataLimite,
    dataLimiteComplementacao: complemento.dataLimite,
    status,
    diasRestantes,
    feriadosNoIntervalo: limite.feriadosNoIntervalo,
    finsDeSemanaPulados: limite.finsDeSemanaPulados,
  };
}

/** Feriados nacionais de um ano (para o endpoint de consulta). */
export function listarFeriados(ano: number): Feriado[] {
  return feriadosNacionais(ano);
}
