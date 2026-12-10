/**
 * Modelo do incidente — os 12 itens do art. 6º, § 2º, da Resolução
 * CD/ANPD nº 15/2024, a máquina de estados e o checklist de
 * completude da comunicação.
 *
 * Nenhum dado pessoal real deve ser digitado aqui em produção sem
 * necessidade: os campos de contagem aceitam números aproximados e a
 * descrição deve evitar listar dados de titulares identificáveis
 * (nomes, CPFs, e-mails). O registro guarda o necessário para a
 * comunicação — nada além disso (LGPD, art. 6º, III — necessidade).
 */

export type StatusIncidente =
  | 'rascunho'
  | 'em_analise'
  | 'comunicado_anpd'
  | 'comunicado_titulares'
  | 'encerrado';

export type TipoIncidente =
  | 'acesso_nao_autorizado'
  | 'vazamento'
  | 'ransomware'
  | 'perda_roubo_dispositivo'
  | 'indisponibilidade'
  | 'outro';

export const TIPOS_INCIDENTE: Array<{ valor: TipoIncidente; rotulo: string }> = [
  { valor: 'acesso_nao_autorizado', rotulo: 'Acesso não autorizado' },
  { valor: 'vazamento', rotulo: 'Vazamento / exposição de dados' },
  { valor: 'ransomware', rotulo: 'Ransomware / sequestro de dados' },
  { valor: 'perda_roubo_dispositivo', rotulo: 'Perda ou roubo de dispositivo/mídia' },
  { valor: 'indisponibilidade', rotulo: 'Indisponibilidade / destruição de dados' },
  { valor: 'outro', rotulo: 'Outro' },
];

export const CATEGORIAS_DADOS: Array<{ valor: string; rotulo: string }> = [
  { valor: 'cadastral', rotulo: 'Dados cadastrais (nome, endereço, telefone)' },
  { valor: 'contato', rotulo: 'Dados de contato (e-mail, telefone)' },
  { valor: 'financeiro', rotulo: 'Dados financeiros (conta, cartão, Pix)' },
  { valor: 'autenticacao', rotulo: 'Dados de autenticação (senhas, tokens, credenciais)' },
  { valor: 'sensivel_saude', rotulo: 'Dado sensível — saúde' },
  { valor: 'sensivel_biometrico', rotulo: 'Dado sensível — biometria' },
  { valor: 'sensivel_origem_racial', rotulo: 'Dado sensível — origem racial ou étnica' },
  { valor: 'sensivel_religiao', rotulo: 'Dado sensível — convicção religiosa' },
  { valor: 'sensivel_opiniao_politica', rotulo: 'Dado sensível — opinião política' },
  { valor: 'sensivel_sindicato', rotulo: 'Dado sensível — filiação sindical' },
  { valor: 'sensivel_vida_sexual', rotulo: 'Dado sensível — vida sexual' },
  { valor: 'sensivel_genetico', rotulo: 'Dado sensível — dado genético' },
  { valor: 'crianca_adolescente', rotulo: 'Dados de criança ou adolescente' },
  { valor: 'idoso', rotulo: 'Dados de pessoa idosa' },
  { valor: 'sigilo', rotulo: 'Dados protegidos por sigilo' },
  { valor: 'outro', rotulo: 'Outro' },
];

export const VALORES_CATEGORIA = new Set(CATEGORIAS_DADOS.map((c) => c.valor));

export function rotuloCategoria(valor: string): string {
  return CATEGORIAS_DADOS.find((c) => c.valor === valor)?.rotulo ?? valor;
}

export function rotuloTipo(valor: TipoIncidente): string {
  return TIPOS_INCIDENTE.find((t) => t.valor === valor)?.rotulo ?? valor;
}

export interface Incidente {
  id: string;
  protocolo: string;
  titulo: string;
  descricao: string;
  causaPrincipal: string | null;
  tipo: TipoIncidente;
  dataOcorrencia: string | null;
  dataConhecimento: string;
  categoriasDados: string[];
  titularesAfetados: number | null;
  titularesCriancas: number | null;
  titularesAdolescentes: number | null;
  titularesIdosos: number | null;
  totalTitularesAtividades: number | null;
  medidasAntes: string | null;
  medidasDepois: string | null;
  riscosImpactos: string | null;
  medidasMitigacao: string | null;
  motivoDemora: string | null;
  controladorNome: string;
  controladorCnpj: string | null;
  controladorEmail: string | null;
  controladorTelefone: string | null;
  encarregadoNome: string;
  encarregadoEmail: string;
  encarregadoTelefone: string | null;
  operadorNome: string | null;
  operadorCnpj: string | null;
  pequenoPorte: boolean;
  riscoRelevante: boolean | null;
  status: StatusIncidente;
  protocoloAnpd: string | null;
  dataLimite: string;
  criadoEm: string;
  atualizadoEm: string;
}

/** Transições permitidas da máquina de estados. */
const TRANSICOES: Record<StatusIncidente, StatusIncidente[]> = {
  rascunho: ['em_analise', 'encerrado'],
  em_analise: ['comunicado_anpd', 'rascunho', 'encerrado'],
  comunicado_anpd: ['comunicado_titulares', 'encerrado'],
  comunicado_titulares: ['encerrado'],
  encerrado: [],
};

export function transicaoPermitida(de: StatusIncidente, para: StatusIncidente): boolean {
  return TRANSICOES[de]?.includes(para) ?? false;
}

export interface ItemChecklist {
  codigo: string;
  /** Item do art. 6º, § 2º, da Res. CD/ANPD nº 15/2024. */
  titulo: string;
  presente: boolean;
  /** false = "não aplicável neste caso" (ex.: operador quando não há). */
  obrigatorio: boolean;
  detalhe: string;
}

export interface Checklist {
  itens: ItemChecklist[];
  /** Todos os itens obrigatórios presentes. */
  completo: boolean;
  presentes: number;
  obrigatorios: number;
}

function temTexto(valor: string | null | undefined): boolean {
  return typeof valor === 'string' && valor.trim().length > 0;
}

/**
 * Checklist dos 12 itens do art. 6º, § 2º. O motivo da demora só é
 * obrigatório quando o prazo já venceu; a identificação do operador
 * só é aplicável quando há operador envolvido.
 */
export function montarChecklist(
  inc: Incidente,
  prazoVencido: boolean,
): Checklist {
  const itens: ItemChecklist[] = [
    {
      codigo: 'descricao',
      titulo: 'Descrição do incidente, incluindo a causa principal, se identificada',
      presente: temTexto(inc.descricao),
      obrigatorio: true,
      detalhe: temTexto(inc.descricao)
        ? 'Descrição registrada.'
        : 'Falta a descrição do que aconteceu.',
    },
    {
      codigo: 'natureza_categoria',
      titulo: 'Natureza e categoria dos dados pessoais afetados',
      presente: inc.categoriasDados.length > 0,
      obrigatorio: true,
      detalhe:
        inc.categoriasDados.length > 0
          ? `${inc.categoriasDados.length} categoria(s) informada(s).`
          : 'Nenhuma categoria de dado informada.',
    },
    {
      codigo: 'titulares',
      titulo: 'Número de titulares afetados, separando crianças, adolescentes e idosos',
      presente: inc.titularesAfetados !== null,
      obrigatorio: true,
      detalhe:
        inc.titularesAfetados !== null
          ? `Aproximadamente ${inc.titularesAfetados} titular(es) afetado(s).`
          : 'Número de titulares afetados não informado.',
    },
    {
      codigo: 'total_atividades',
      titulo: 'Total de titulares cujos dados são tratados nas atividades afetadas',
      presente: inc.totalTitularesAtividades !== null,
      obrigatorio: true,
      detalhe:
        inc.totalTitularesAtividades !== null
          ? `Total informado: ${inc.totalTitularesAtividades}.`
          : 'Total de titulares das atividades afetadas não informado.',
    },
    {
      codigo: 'medidas_antes_depois',
      titulo: 'Medidas técnicas e de segurança adotadas antes e depois do incidente',
      presente: temTexto(inc.medidasAntes) && temTexto(inc.medidasDepois),
      obrigatorio: true,
      detalhe:
        temTexto(inc.medidasAntes) && temTexto(inc.medidasDepois)
          ? 'Medidas de antes e de depois registradas.'
          : 'Faltam as medidas de segurança (antes e/ou depois).',
    },
    {
      codigo: 'riscos',
      titulo: 'Riscos relacionados ao incidente e possíveis impactos aos titulares',
      presente: temTexto(inc.riscosImpactos),
      obrigatorio: true,
      detalhe: temTexto(inc.riscosImpactos)
        ? 'Riscos e impactos registrados.'
        : 'Riscos e impactos aos titulares não descritos.',
    },
    {
      codigo: 'medidas_mitigacao',
      titulo: 'Medidas adotadas ou a adotar para reverter ou mitigar os efeitos',
      presente: temTexto(inc.medidasMitigacao),
      obrigatorio: true,
      detalhe: temTexto(inc.medidasMitigacao)
        ? 'Medidas de mitigação registradas.'
        : 'Medidas de mitigação não informadas.',
    },
    {
      codigo: 'datas',
      titulo: 'Data da ocorrência (quando determinável) e data do conhecimento',
      presente: temTexto(inc.dataConhecimento),
      obrigatorio: true,
      detalhe: inc.dataOcorrencia
        ? `Ocorrência em ${inc.dataOcorrencia}; conhecimento em ${inc.dataConhecimento}.`
        : `Data do conhecimento: ${inc.dataConhecimento} (data da ocorrência ainda não determinada).`,
    },
    {
      codigo: 'motivo_demora',
      titulo: 'Motivos da demora, caso a comunicação não tenha sido feita no prazo',
      presente: !prazoVencido || temTexto(inc.motivoDemora),
      obrigatorio: prazoVencido,
      detalhe: prazoVencido
        ? temTexto(inc.motivoDemora)
          ? 'Motivo da demora registrado.'
          : 'Prazo vencido: o motivo da demora é obrigatório.'
        : 'Prazo dentro do limite — motivo da demora não aplicável.',
    },
    {
      codigo: 'controlador',
      titulo: 'Identificação do controlador e declaração de agente de pequeno porte, se for o caso',
      presente: temTexto(inc.controladorNome),
      obrigatorio: true,
      detalhe: temTexto(inc.controladorNome)
        ? `Controlador: ${inc.controladorNome}${inc.pequenoPorte ? ' (agente de pequeno porte — prazo de 6 dias úteis).' : '.'}`
        : 'Controlador não identificado.',
    },
    {
      codigo: 'operador',
      titulo: 'Identificação do operador, quando houver',
      presente: true,
      obrigatorio: false,
      detalhe: temTexto(inc.operadorNome)
        ? `Operador: ${inc.operadorNome}.`
        : 'Sem operador envolvido — item não aplicável.',
    },
    {
      codigo: 'encarregado',
      titulo: 'Dados do encarregado ou de quem representa o controlador',
      presente: temTexto(inc.encarregadoNome) && temTexto(inc.encarregadoEmail),
      obrigatorio: true,
      detalhe:
        temTexto(inc.encarregadoNome) && temTexto(inc.encarregadoEmail)
          ? `Encarregado: ${inc.encarregadoNome} (${inc.encarregadoEmail}).`
          : 'Encarregado (nome e e-mail) não informado.',
    },
  ];
  const obrigatorios = itens.filter((i) => i.obrigatorio);
  const presentes = obrigatorios.filter((i) => i.presente).length;
  return {
    itens,
    completo: presentes === obrigatorios.length,
    presentes,
    obrigatorios: obrigatorios.length,
  };
}
