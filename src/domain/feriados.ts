/**
 * Feriados nacionais brasileiros (para o cálculo de dias úteis).
 *
 * Fontes:
 * - Feriados fixos: Lei nº 10.607/2002 (1º de janeiro, 21 de abril,
 *   1º de maio, 7 de setembro, 2 de novembro, 15 de novembro e 25 de
 *   dezembro), Lei nº 6.802/1980 (12 de outubro) e Lei nº 14.759/2023
 *   (20 de novembro — Dia Nacional de Zumbi e da Consciência Negra).
 * - Feriados móveis: calculados a partir da Páscoa (algoritmo
 *   gregoriano anônimo — Computus), válidos para qualquer ano:
 *   Carnaval (terça-feira, Páscoa − 47 dias) e Sexta-feira Santa
 *   (Páscoa − 2 dias).
 * - Corpus Christi (Páscoa + 60 dias) é ponto facultativo nacional,
 *   não feriado por lei — entra na lista marcada como
 *   `pontoFacultativo: true` e pode ser excluído pela API
 *   (`feriadosExcluidos`), caso o órgão/empresa trabalhe nesse dia.
 *
 * Tudo em UTC, sem fuso horário: o cálculo de dias úteis é sobre a
 * data civil (YYYY-MM-DD), não sobre um instante.
 */

export interface Feriado {
  /** Data civil, formato ISO YYYY-MM-DD. */
  data: string;
  nome: string;
  /** true quando é ponto facultativo (Corpus Christi), não feriado legal. */
  pontoFacultativo: boolean;
}

/** Páscoa (domingo) do ano, pelo algoritmo gregoriano anônimo. */
export function pascoa(ano: number): Date {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31); // 3 = março, 4 = abril
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(ano, mes - 1, dia));
}

function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function somarDias(date: Date, dias: number): Date {
  const copia = new Date(date.getTime());
  copia.setUTCDate(copia.getUTCDate() + dias);
  return copia;
}

/** Feriados nacionais de um ano, ordenados por data. */
export function feriadosNacionais(ano: number): Feriado[] {
  const pascoaDoAno = pascoa(ano);
  const fixos: Array<[string, string]> = [
    [`${ano}-01-01`, 'Confraternização Universal'],
    [`${ano}-04-21`, 'Tiradentes'],
    [`${ano}-05-01`, 'Dia do Trabalhador'],
    [`${ano}-09-07`, 'Independência do Brasil'],
    [`${ano}-10-12`, 'Nossa Senhora Aparecida'],
    [`${ano}-11-02`, 'Finados'],
    [`${ano}-11-15`, 'Proclamação da República'],
    [`${ano}-11-20`, 'Dia Nacional de Zumbi e da Consciência Negra'],
    [`${ano}-12-25`, 'Natal'],
  ];
  const moveis: Array<[string, string, boolean]> = [
    [iso(somarDias(pascoaDoAno, -47)), 'Carnaval (terça-feira)', false],
    [iso(somarDias(pascoaDoAno, -2)), 'Sexta-feira Santa', false],
    [iso(somarDias(pascoaDoAno, 60)), 'Corpus Christi', true],
  ];
  const todos: Feriado[] = [
    ...fixos.map(([data, nome]) => ({ data, nome, pontoFacultativo: false })),
    ...moveis.map(([data, nome, pontoFacultativo]) => ({ data, nome, pontoFacultativo })),
  ];
  return todos.sort((a, b) => (a.data < b.data ? -1 : 1));
}

/** Mapa data → feriado, cobrindo os anos do intervalo [inicio, fim]. */
export function mapaFeriados(inicio: string, fim: string): Map<string, Feriado> {
  const mapa = new Map<string, Feriado>();
  const anoInicio = Number.parseInt(inicio.slice(0, 4), 10);
  const anoFim = Number.parseInt(fim.slice(0, 4), 10);
  for (let ano = anoInicio; ano <= anoFim; ano += 1) {
    for (const feriado of feriadosNacionais(ano)) {
      mapa.set(feriado.data, feriado);
    }
  }
  return mapa;
}

/** "2026-12-10" → Date em UTC (meia-noite). Rejeita formato inválido. */
export function parseDataCivil(texto: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return null;
  const ano = Number.parseInt(texto.slice(0, 4), 10);
  const mes = Number.parseInt(texto.slice(5, 7), 10);
  const dia = Number.parseInt(texto.slice(8, 10), 10);
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  if (
    data.getUTCFullYear() !== ano ||
    data.getUTCMonth() !== mes - 1 ||
    data.getUTCDate() !== dia
  ) {
    return null;
  }
  return data;
}

/** Hoje (data civil) no fuso de Brasília, formato YYYY-MM-DD. */
export function hojeEmBrasilia(): string {
  const agora = new Date();
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(agora);
  const valor = (tipo: string): string =>
    partes.find((p) => p.type === tipo)?.value ?? '';
  return `${valor('year')}-${valor('month')}-${valor('day')}`;
}
