/**
 * Tipos das funções puras exportadas por demo-core.js (módulo ES puro, sem
 * dependência de DOM) — usados por tests/demo.test.ts, que compara o
 * porte da demonstração com o domínio real em src/domain/.
 */

export interface Feriado {
  data: string;
  nome: string;
  pontoFacultativo: boolean;
}

export type StatusPrazo = 'dentro_do_prazo' | 'vence_hoje' | 'vencido';

export interface EntradaPrazo {
  dataConhecimento: string;
  pequenoPorte?: boolean;
  feriadosExtras?: string[];
  feriadosExcluidos?: string[];
  hoje?: string;
}

export interface ResultadoPrazo {
  dataConhecimento: string;
  diasUteis: number;
  dataLimite: string;
  dataLimiteComplementacao: string;
  status: StatusPrazo;
  diasRestantes: number;
  feriadosNoIntervalo: Feriado[];
  finsDeSemanaPulados: number;
}

export interface ItemChecklist {
  codigo: string;
  titulo: string;
  presente: boolean;
  obrigatorio: boolean;
  detalhe: string;
}

export interface Checklist {
  itens: ItemChecklist[];
  completo: boolean;
  presentes: number;
  obrigatorios: number;
}

export interface IncidenteDemo {
  id: string;
  protocolo: string;
  titulo: string;
  descricao: string;
  causaPrincipal: string | null;
  tipo: string;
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
  status: string;
  protocoloAnpd: string | null;
  dataLimite: string;
  criadoEm: string;
  atualizadoEm: string;
}

export interface EvidenciaDemo {
  id: string;
  nomeOriginal: string;
  tipoConteudo: string;
  tamanhoBytes: number;
  sha256: string;
}

export interface RegistroAuditoriaDemo {
  criadoEm: string;
  acao: string;
  detalhe: string;
  hash: string;
}

export declare function pascoa(ano: number): Date;
export declare function feriadosNacionais(ano: number): Feriado[];
export declare function mapaFeriados(inicio: string, fim: string): Map<string, Feriado>;
export declare function parseDataCivil(texto: string): Date | null;
export declare function hojeEmBrasilia(): string;
export declare function somarDiasUteis(
  inicio: string,
  diasUteis: number,
  opts?: { feriadosExtras?: string[]; feriadosExcluidos?: string[] },
): { dataLimite: string; feriadosNoIntervalo: Feriado[]; finsDeSemanaPulados: number };
export declare function calcularPrazo(entrada: EntradaPrazo): ResultadoPrazo;
export declare function rotuloCategoria(valor: string): string;
export declare function rotuloTipo(valor: string): string;
export declare function montarChecklist(inc: IncidenteDemo, prazoVencido: boolean): Checklist;
export declare function gerarComunicacaoAnpd(inc: IncidenteDemo, hoje: string): string;
export declare function gerarComunicacaoTitular(inc: IncidenteDemo): string;
export declare const EXEMPLO: IncidenteDemo;
export declare const EVIDENCIAS_EXEMPLO: EvidenciaDemo[];
export declare const AUDITORIA_EXEMPLO: RegistroAuditoriaDemo[];
