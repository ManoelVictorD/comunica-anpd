/**
 * Risco ou dano relevante — Resolução CD/ANPD nº 15/2024, art. 5º.
 *
 * O incidente exige comunicação à ANPD e aos titulares quando puder
 * afetar significativamente os interesses e os direitos fundamentais
 * dos titulares E envolver ao menos um destes fatores:
 *  (a) dado sensível;
 *  (b) dado de criança, adolescente ou idoso;
 *  (c) dado financeiro;
 *  (d) dado de autenticação (senha, token, etc.);
 *  (e) dado protegido por sigilo legal, judicial ou profissional;
 *  (f) dado tratado em larga escala.
 *
 * A avaliação aqui é uma ajuda à decisão — não substitui o juízo do
 * encarregado. O resultado sempre vem com os motivos, para o DPO
 * registrar por que comunicou (ou por que não comunicou).
 */

export interface EntradaRisco {
  /** O incidente pode afetar significativamente interesses/direitos? */
  afetaSignificativamente: boolean;
  /** Categorias de dados afetados (ver schemas.ts). */
  categoriasDados: string[];
  /** Nº de titulares afetados (0 = desconhecido). */
  titularesAfetados: number;
  /** Nº de crianças/adolescentes/idosos entre os afetados. */
  titularesVulneraveis: number;
  /** O tratamento afetado é em larga escala? */
  largaEscala: boolean;
  /** Algum dado afetado é protegido por sigilo? */
  dadoSobSigilo: boolean;
}

export interface FatorRisco {
  codigo: string;
  descricao: string;
  presente: boolean;
}

export interface ResultadoRisco {
  /** true = comunicação obrigatória (art. 5º). */
  riscoRelevante: boolean;
  fatores: FatorRisco[];
  justificativa: string;
}

const CATEGORIA_SENSIVEL = new Set([
  'sensivel_saude',
  'sensivel_biometrico',
  'sensivel_religiao',
  'sensivel_opiniao_politica',
  'sensivel_sindicato',
  'sensivel_vida_sexual',
  'sensivel_origem_racial',
  'sensivel_genetico',
]);

export function avaliarRisco(entrada: EntradaRisco): ResultadoRisco {
  const fatores: FatorRisco[] = [
    {
      codigo: 'a',
      descricao: 'Dados sensíveis (saúde, biometria, origem racial, religião, opinião política, sindicato, vida sexual, genético)',
      presente: entrada.categoriasDados.some((c) => CATEGORIA_SENSIVEL.has(c)),
    },
    {
      codigo: 'b',
      descricao: 'Dados de criança, adolescente ou idoso',
      presente:
        entrada.titularesVulneraveis > 0 ||
        entrada.categoriasDados.includes('crianca_adolescente') ||
        entrada.categoriasDados.includes('idoso'),
    },
    {
      codigo: 'c',
      descricao: 'Dados financeiros',
      presente: entrada.categoriasDados.includes('financeiro'),
    },
    {
      codigo: 'd',
      descricao: 'Dados de autenticação (senhas, tokens, credenciais)',
      presente: entrada.categoriasDados.includes('autenticacao'),
    },
    {
      codigo: 'e',
      descricao: 'Dados protegidos por sigilo (legal, judicial ou profissional)',
      presente: entrada.dadoSobSigilo,
    },
    {
      codigo: 'f',
      descricao: 'Dados tratados em larga escala',
      presente: entrada.largaEscala || entrada.titularesAfetados >= 10000,
    },
  ];
  const algumFator = fatores.some((f) => f.presente);
  const riscoRelevante = entrada.afetaSignificativamente && algumFator;
  const presentes = fatores.filter((f) => f.presente).map((f) => `(${f.codigo}) ${f.descricao}`);
  const justificativa = riscoRelevante
    ? `Risco relevante (art. 5º da Res. CD/ANPD nº 15/2024): o incidente pode afetar significativamente os interesses e direitos dos titulares e envolve: ${presentes.join('; ')}. Comunicação à ANPD e aos titulares obrigatória em 3 dias úteis (6 para agente de pequeno porte).`
    : entrada.afetaSignificativamente
      ? 'Sem fator do art. 5º presente: o incidente pode afetar significativamente os titulares, mas não envolve dado sensível, de criança/adolescente/idoso, financeiro, de autenticação, sob sigilo nem larga escala. Comunicação obrigatória não caracterizada pelos critérios do art. 5º — registrar a avaliação e, na dúvida, comunicar (a comunicação voluntária não é punida).'
      : 'Sem afetação significativa aos interesses e direitos dos titulares e sem fator do art. 5º: comunicação obrigatória não caracterizada. Registrar o incidente e a avaliação (registro mínimo de 5 anos) e reavaliar se surgirem fatos novos.';
  return { riscoRelevante, fatores, justificativa };
}
