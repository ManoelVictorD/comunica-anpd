/**
 * comunica-anpd — demonstração estática (GitHub Pages).
 *
 * Não há backend aqui: a calculadora de prazo, o checklist, as
 * comunicações e a trilha de auditoria rodam 100% no navegador, sobre
 * UM incidente de exemplo com dados fictícios. A lógica de prazo
 * (feriados nacionais, dias úteis) e os textos são um porte fiel do
 * `src/domain/` — os testes em `tests/demo.test.ts` comparam este
 * arquivo com o domínio real, data a data e texto a texto.
 *
 * Tudo é renderizado com textContent (nunca innerHTML com dado), como
 * no painel real. Nenhum dado sai desta página: não há fetch, não há
 * armazenamento — nem localStorage.
 *
 * Este arquivo é um módulo ES (o navegador o carrega com
 * `<script type="module">`) e exporta as funções puras para os testes.
 */

/* ---------- Feriados nacionais (porte de src/domain/feriados.ts) ---------- */

/** Páscoa (domingo) do ano, pelo algoritmo gregoriano anônimo. */
export function pascoa(ano) {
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
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(ano, mes - 1, dia));
}

function iso(date) {
  return date.toISOString().slice(0, 10);
}

function somarDias(date, dias) {
  const copia = new Date(date.getTime());
  copia.setUTCDate(copia.getUTCDate() + dias);
  return copia;
}

/** Feriados nacionais de um ano, ordenados por data. */
export function feriadosNacionais(ano) {
  const pascoaDoAno = pascoa(ano);
  const fixos = [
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
  const moveis = [
    [iso(somarDias(pascoaDoAno, -47)), 'Carnaval (terça-feira)', false],
    [iso(somarDias(pascoaDoAno, -2)), 'Sexta-feira Santa', false],
    [iso(somarDias(pascoaDoAno, 60)), 'Corpus Christi', true],
  ];
  const todos = [
    ...fixos.map(([data, nome]) => ({ data, nome, pontoFacultativo: false })),
    ...moveis.map(([data, nome, pontoFacultativo]) => ({ data, nome, pontoFacultativo })),
  ];
  return todos.sort((a, b) => (a.data < b.data ? -1 : 1));
}

/** Mapa data → feriado, cobrindo os anos do intervalo [inicio, fim]. */
export function mapaFeriados(inicio, fim) {
  const mapa = new Map();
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
export function parseDataCivil(texto) {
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
export function hojeEmBrasilia() {
  const agora = new Date();
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(agora);
  const valor = (tipo) =>
    partes.find((p) => p.type === tipo)?.value ?? '';
  return `${valor('year')}-${valor('month')}-${valor('day')}`;
}

/* ---------- Prazo em dias úteis (porte de src/domain/prazo.ts) ---------- */

function ehFimDeSemana(date) {
  const dia = date.getUTCDay();
  return dia === 0 || dia === 6;
}

/**
 * Soma `diasUteis` dias úteis a partir do dia SEGUINTE a `inicio`.
 * Devolve a data limite e o detalhe do que foi pulado.
 */
export function somarDiasUteis(inicio, diasUteis, opts = {}) {
  const dataInicio = parseDataCivil(inicio);
  if (!dataInicio) throw new Error('dataConhecimento inválida');
  const extras = new Set(opts.feriadosExtras ?? []);
  const excluidos = new Set(opts.feriadosExcluidos ?? []);
  const fimEstimado = iso(somarDias(dataInicio, diasUteis * 3 + 10));
  const mapa = mapaFeriados(inicio, fimEstimado);
  const feriadosNoIntervalo = [];
  let finsDeSemanaPulados = 0;
  let contados = 0;
  let cursor = somarDias(dataInicio, 1);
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
    cursor = somarDias(cursor, 1);
  }
  return { dataLimite: iso(cursor), feriadosNoIntervalo, finsDeSemanaPulados };
}

export function calcularPrazo(entrada) {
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

  let diasRestantes = 0;
  let status;
  if (hoje) {
    if (iso(hoje) === limite.dataLimite) {
      status = 'vence_hoje';
      diasRestantes = 0;
    } else if (hoje.getTime() > limiteData.getTime()) {
      status = 'vencido';
      let cursor = somarDias(limiteData, 1);
      let contagem = 0;
      while (cursor.getTime() <= hoje.getTime()) {
        const atual = iso(cursor);
        const feriado = mapaFeriados(atual, atual).get(atual);
        const excluido = (entrada.feriadosExcluidos ?? []).includes(atual);
        const extra = (entrada.feriadosExtras ?? []).includes(atual);
        if (!ehFimDeSemana(cursor) && !(feriado && !excluido) && !extra) {
          contagem += 1;
        }
        cursor = somarDias(cursor, 1);
      }
      diasRestantes = -contagem;
    } else {
      status = 'dentro_do_prazo';
      let cursor = somarDias(hoje, 1);
      let contagem = 0;
      while (cursor.getTime() <= limiteData.getTime()) {
        const atual = iso(cursor);
        const feriado = mapaFeriados(atual, atual).get(atual);
        const excluido = (entrada.feriadosExcluidos ?? []).includes(atual);
        const extra = (entrada.feriadosExtras ?? []).includes(atual);
        if (!ehFimDeSemana(cursor) && !(feriado && !excluido) && !extra) {
          contagem += 1;
        }
        cursor = somarDias(cursor, 1);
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

/* ---------- Rótulos (porte de src/domain/incidente.ts) ---------- */

const CATEGORIAS_DADOS = [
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

const TIPOS_INCIDENTE = [
  { valor: 'acesso_nao_autorizado', rotulo: 'Acesso não autorizado' },
  { valor: 'vazamento', rotulo: 'Vazamento / exposição de dados' },
  { valor: 'ransomware', rotulo: 'Ransomware / sequestro de dados' },
  { valor: 'perda_roubo_dispositivo', rotulo: 'Perda ou roubo de dispositivo/mídia' },
  { valor: 'indisponibilidade', rotulo: 'Indisponibilidade / destruição de dados' },
  { valor: 'outro', rotulo: 'Outro' },
];

export function rotuloCategoria(valor) {
  return CATEGORIAS_DADOS.find((c) => c.valor === valor)?.rotulo ?? valor;
}

export function rotuloTipo(valor) {
  return TIPOS_INCIDENTE.find((t) => t.valor === valor)?.rotulo ?? valor;
}

/* ---------- Incidente de exemplo (TODOS os dados são fictícios) ---------- */

// Datas RELATIVAS a hoje (auditoria 15/12/2026): com data fixa o exemplo
// "vencia" sozinho dias depois — o prazo passava, o checklist exigia o
// motivo da demora e a demo quebrava (console-check:demo). O conhecimento
// é hoje e a ocorrência ontem, então o exemplo está sempre dentro do
// prazo de 3 dias úteis, em qualquer data em que a página for aberta.
const HOJE_EXEMPLO = hojeEmBrasilia();
const [ANO_EXEMPLO, MES_EXEMPLO, DIA_EXEMPLO] = HOJE_EXEMPLO.split('-');
const OCORRENCIA_EXEMPLO = iso(somarDias(parseDataCivil(HOJE_EXEMPLO), -1));

export const EXEMPLO = {
  id: 'demo-exemplo-0001',
  protocolo: `INC-${ANO_EXEMPLO}-0001`,
  titulo: 'Acesso não autorizado ao CRM de vendas',
  descricao:
    `Na manhã de ${DIA_EXEMPLO}/${MES_EXEMPLO}/${ANO_EXEMPLO}, a equipe de segurança identificou acessos ao CRM de vendas com uma credencial de atendimento obtida por phishing. O acesso permitiu a consulta de cadastros de clientes. A credencial foi bloqueada no mesmo dia e as sessões ativas foram encerradas.`,
  causaPrincipal: 'Credencial de atendimento obtida por phishing e reutilizada sem MFA',
  tipo: 'acesso_nao_autorizado',
  dataOcorrencia: OCORRENCIA_EXEMPLO,
  dataConhecimento: HOJE_EXEMPLO,
  categoriasDados: ['cadastral', 'contato', 'financeiro'],
  titularesAfetados: 1250,
  titularesCriancas: 0,
  titularesAdolescentes: 12,
  titularesIdosos: 87,
  totalTitularesAtividades: 4800,
  medidasAntes:
    'MFA ativo para administradores; senhas com expiração de 90 dias; backup diário; antivírus gerenciado.',
  medidasDepois:
    'Credencial comprometida bloqueada; sessões ativas encerradas; MFA estendido a todos os atendentes; varredura dos acessos dos últimos 30 dias.',
  riscosImpactos:
    'Risco de fraude com os dados cadastrais e financeiros consultados e de abordagem dos titulares com engenharia social.',
  medidasMitigacao:
    'Notificação aos titulares afetados; orientação para troca de senhas e monitoramento de extratos; canal de atendimento dedicado.',
  motivoDemora: null,
  controladorNome: 'Exemplo Fictício Comércio Ltda.',
  controladorCnpj: '00.000.000/0001-91',
  controladorEmail: 'contato@exemplo-ficticio.com.br',
  controladorTelefone: '(31) 3333-3333',
  encarregadoNome: 'Maria Exemplo',
  encarregadoEmail: 'dpo@exemplo-ficticio.com.br',
  encarregadoTelefone: '(31) 99999-0000',
  operadorNome: null,
  operadorCnpj: null,
  pequenoPorte: false,
  riscoRelevante: true,
  status: 'em_analise',
  protocoloAnpd: null,
  dataLimite: calcularPrazo({ dataConhecimento: HOJE_EXEMPLO }).dataLimite,
  criadoEm: `${HOJE_EXEMPLO}T10:00:00.000Z`,
  atualizadoEm: `${HOJE_EXEMPLO}T10:00:00.000Z`,
};

/** Evidências do exemplo — hashes fictícios, sem arquivo real. */
export const EVIDENCIAS_EXEMPLO = [
  {
    id: 'demo-evidencia-0001',
    nomeOriginal: 'print-crm-acesso-suspeito.png',
    tipoConteudo: 'image/png',
    tamanhoBytes: 184320,
    sha256: '867c9f07971787c54720104e0f32ba4435755ba00be952634cb549ba266b81ef',
  },
  {
    id: 'demo-evidencia-0002',
    nomeOriginal: 'relatorio-varredura-acessos.pdf',
    tipoConteudo: 'application/pdf',
    tamanhoBytes: 96512,
    sha256: 'b66d31645c5688161e1e0719cf8582e573531c1f86157fd56f0b6d66cf76eaed',
  },
];

/** Trilha de auditoria do exemplo — registros fictícios. */
export const AUDITORIA_EXEMPLO = [
  {
    criadoEm: `${HOJE_EXEMPLO}T13:00:00.000Z`,
    acao: 'incidente_criado',
    detalhe: `Incidente INC-${ANO_EXEMPLO}-0001 criado.`,
    hash: '4662251bde9cb66cee1afe7a5e0e8f6e65d3368ef7bd0d8f95946c2da6d417c8',
  },
  {
    criadoEm: `${HOJE_EXEMPLO}T13:02:00.000Z`,
    acao: 'evidencia_registrada',
    detalhe: 'Evidência print-crm-acesso-suspeito.png registrada (SHA-256 …).',
    hash: '1eef358d689f0d3ed670d0d5a681fcf246f4f2bbe15b398d4e486b50d2cf39a1',
  },
  {
    criadoEm: `${HOJE_EXEMPLO}T13:05:00.000Z`,
    acao: 'evidencia_registrada',
    detalhe: 'Evidência relatorio-varredura-acessos.pdf registrada (SHA-256 …).',
    hash: '8b3f7dfa9b598eff6fb873c4d9f0c85645416df1fb1f2b5bfe9b6f78108890fd',
  },
  {
    criadoEm: `${HOJE_EXEMPLO}T14:20:00.000Z`,
    acao: 'transicao',
    detalhe: 'Status alterado de rascunho para em_analise.',
    hash: '84631c1b0c211692ce0fc12ec086a09fb073554a97d343a5828ba5935fd23604',
  },
];

/* ---------- Checklist (porte de src/domain/incidente.ts) ---------- */

function temTexto(valor) {
  return typeof valor === 'string' && valor.trim().length > 0;
}

/**
 * Checklist dos 12 itens do art. 6º, § 2º. O motivo da demora só é
 * obrigatório quando o prazo já venceu; a identificação do operador
 * só é aplicável quando há operador envolvido.
 */
export function montarChecklist(inc, prazoVencido) {
  const itens = [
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

/* ---------- Textos de comunicação (porte de src/domain/comunicacao.ts) ---------- */

function linha(rotulo, valor) {
  const texto = (valor ?? '').trim();
  return `${rotulo}: ${texto.length > 0 ? texto : '— não informado —'}`;
}

function formatarDataCivil(data) {
  const [ano, mes, dia] = data.split('-');
  return `${dia}/${mes}/${ano}`;
}

export function gerarComunicacaoAnpd(inc, hoje) {
  const prazo = calcularPrazo({
    dataConhecimento: inc.dataConhecimento,
    pequenoPorte: inc.pequenoPorte,
    hoje,
  });
  const categorias = inc.categoriasDados.map(rotuloCategoria).join('; ');
  const partes = [];
  partes.push('COMUNICAÇÃO DE INCIDENTE DE SEGURANÇA À AUTORIDADE NACIONAL DE PROTEÇÃO DE DADOS — ANPD');
  partes.push('Base legal: art. 48 da Lei nº 13.709/2018 (LGPD) e Resolução CD/ANPD nº 15, de 24 de abril de 2024.');
  partes.push('');
  partes.push(`Protocolo interno: ${inc.protocolo}`);
  partes.push(`Data do conhecimento do incidente: ${formatarDataCivil(inc.dataConhecimento)}`);
  partes.push(`Prazo legal para comunicar (${prazo.diasUteis} dias úteis): até ${formatarDataCivil(prazo.dataLimite)}`);
  partes.push(`Prazo para complementação (20 dias úteis): até ${formatarDataCivil(prazo.dataLimiteComplementacao)}`);
  partes.push('');
  partes.push('1. IDENTIFICAÇÃO DO CONTROLADOR');
  partes.push(linha('Controlador', inc.controladorNome));
  partes.push(linha('CNPJ', inc.controladorCnpj));
  partes.push(linha('E-mail', inc.controladorEmail));
  partes.push(linha('Telefone', inc.controladorTelefone));
  partes.push(`Agente de pequeno porte: ${inc.pequenoPorte ? 'sim (prazo de 6 dias úteis)' : 'não'}`);
  partes.push('');
  partes.push('2. ENCARREGADO PELO TRATAMENTO DE DADOS PESSOAIS');
  partes.push(linha('Nome', inc.encarregadoNome));
  partes.push(linha('E-mail', inc.encarregadoEmail));
  partes.push(linha('Telefone', inc.encarregadoTelefone));
  partes.push('');
  partes.push('3. OPERADOR (QUANDO HOUVER)');
  partes.push(linha('Operador', inc.operadorNome));
  partes.push(linha('CNPJ', inc.operadorCnpj));
  partes.push('');
  partes.push('4. DESCRIÇÃO DO INCIDENTE');
  partes.push(`Tipo: ${rotuloTipo(inc.tipo)}`);
  partes.push(linha('Descrição', inc.descricao));
  partes.push(linha('Causa principal', inc.causaPrincipal));
  partes.push(linha('Data da ocorrência', inc.dataOcorrencia ? formatarDataCivil(inc.dataOcorrencia) : null));
  partes.push(`Data do conhecimento: ${formatarDataCivil(inc.dataConhecimento)}`);
  partes.push('');
  partes.push('5. NATUREZA E CATEGORIA DOS DADOS PESSOAIS AFETADOS');
  partes.push(categorias.length > 0 ? categorias : '— não informado —');
  partes.push('');
  partes.push('6. TITULARES AFETADOS');
  partes.push(linha('Número aproximado de titulares afetados', inc.titularesAfetados === null ? null : String(inc.titularesAfetados)));
  partes.push(linha('Crianças', inc.titularesCriancas === null ? null : String(inc.titularesCriancas)));
  partes.push(linha('Adolescentes', inc.titularesAdolescentes === null ? null : String(inc.titularesAdolescentes)));
  partes.push(linha('Idosos', inc.titularesIdosos === null ? null : String(inc.titularesIdosos)));
  partes.push(linha('Total de titulares nas atividades de tratamento afetadas', inc.totalTitularesAtividades === null ? null : String(inc.totalTitularesAtividades)));
  partes.push('');
  partes.push('7. MEDIDAS TÉCNICAS E DE SEGURANÇA');
  partes.push(linha('Medidas adotadas antes do incidente', inc.medidasAntes));
  partes.push(linha('Medidas adotadas depois do incidente', inc.medidasDepois));
  partes.push('');
  partes.push('8. RISCOS E POSSÍVEIS IMPACTOS AOS TITULARES');
  partes.push(linha('Riscos e impactos', inc.riscosImpactos));
  partes.push(`Avaliação de risco relevante (art. 5º da Res. CD/ANPD nº 15/2024): ${inc.riscoRelevante === null ? 'não avaliada' : inc.riscoRelevante ? 'sim — comunicação obrigatória' : 'não — critérios do art. 5º não caracterizados'}`);
  partes.push('');
  partes.push('9. MEDIDAS PARA REVERTER OU MITIGAR OS EFEITOS');
  partes.push(linha('Medidas', inc.medidasMitigacao));
  partes.push('');
  partes.push('10. MOTIVOS DA DEMORA (SE A COMUNICAÇÃO PASSOU DO PRAZO)');
  partes.push(prazo.status === 'vencido'
    ? linha('Motivo da demora', inc.motivoDemora)
    : 'Comunicação dentro do prazo — não aplicável.');
  if (inc.protocoloAnpd) partes.push(`Protocolo da comunicação na ANPD: ${inc.protocoloAnpd}`);
  partes.push('');
  partes.push('—');
  partes.push('AVISO: este texto prepara o conteúdo da comunicação. O envio à ANPD é feito pelo encarregado (ou representante com procuração) no formulário eletrônico oficial, por peticionamento no SEI da ANPD. Esta ferramenta não envia nada e não substitui a orientação do encarregado ou de advogado.');
  return partes.join('\n');
}

export function gerarComunicacaoTitular(inc) {
  const categorias = inc.categoriasDados.map(rotuloCategoria).join('; ');
  const partes = [];
  partes.push('Prezado(a) titular,');
  partes.push('');
  partes.push(`A ${inc.controladorNome} informa que identificou um incidente de segurança envolvendo dados pessoais, no dia ${formatarDataCivil(inc.dataConhecimento)}. Estamos escrevendo porque a lei (LGPD, art. 48) exige que você seja avisado quando um incidente pode trazer risco para você.`);
  partes.push('');
  partes.push('O QUE ACONTECEU');
  partes.push(inc.descricao.trim());
  partes.push('');
  partes.push('QUAIS DADOS FORAM ENVOLVIDOS');
  partes.push(categorias.length > 0 ? categorias : '— não informado —');
  partes.push('');
  partes.push('O QUE ISSO PODE SIGNIFICAR PARA VOCÊ');
  partes.push(inc.riscosImpactos?.trim() ?? 'Estamos avaliando os possíveis impactos e vamos atualizar esta comunicação se surgirem informações novas.');
  partes.push('');
  partes.push('O QUE JÁ FIZEMOS');
  partes.push(inc.medidasMitigacao?.trim() ?? 'Adotamos medidas para conter o incidente e reduzir os efeitos.');
  partes.push('');
  partes.push('O QUE VOCÊ PODE FAZER');
  partes.push('— Troque as senhas dos serviços afetados e não reuse a mesma senha em vários lugares;');
  partes.push('— Ative a verificação em duas etapas onde for possível;');
  partes.push('— Acompanhe seus extratos e faturas e desconfie de mensagens pedindo dados ou pagamentos;');
  partes.push('— Não clique em links recebidos por mensagem sobre este incidente sem confirmar a origem.');
  partes.push('');
  partes.push('FALE CONOSCO');
  partes.push(`Encarregado pelo tratamento de dados pessoais: ${inc.encarregadoNome} — ${inc.encarregadoEmail}${inc.encarregadoTelefone ? ` — ${inc.encarregadoTelefone}` : ''}.`);
  partes.push('');
  partes.push('Você também pode pedir informações sobre os seus dados a qualquer momento, pelos direitos do art. 18 da LGPD.');
  partes.push('');
  partes.push('—');
  partes.push('Esta é uma comunicação em linguagem simples, conforme o art. 9º da Resolução CD/ANPD nº 15/2024. Adapte os trechos acima ao caso concreto antes de enviar.');
  return partes.join('\n');
}

/* ---------- Interface (só no navegador) ---------- */

const ROTULO_STATUS = {
  rascunho: 'Rascunho',
  em_analise: 'Em análise',
  comunicado_anpd: 'Comunicado à ANPD',
  comunicado_titulares: 'Comunicado aos titulares',
  encerrado: 'Encerrado',
};

const ROTULO_PRAZO = {
  dentro_do_prazo: 'Dentro do prazo',
  vence_hoje: 'Vence hoje',
  vencido: 'Prazo vencido',
};

const PROXIMOS = {
  rascunho: ['em_analise', 'encerrado'],
  em_analise: ['comunicado_anpd', 'rascunho', 'encerrado'],
  comunicado_anpd: ['comunicado_titulares', 'encerrado'],
  comunicado_titulares: ['encerrado'],
  encerrado: [],
};

const ROTULO_TRANSICAO = {
  em_analise: 'Enviar para análise',
  rascunho: 'Voltar para rascunho',
  comunicado_anpd: 'Marcar como comunicado à ANPD',
  comunicado_titulares: 'Marcar como comunicado aos titulares',
  encerrado: 'Encerrar incidente',
};

function el(tag, texto, classe) {
  const node = document.createElement(tag);
  if (texto !== undefined && texto !== null) node.textContent = texto;
  if (classe) node.className = classe;
  return node;
}

function limpar(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function formatarData(isoData) {
  if (!isoData) return '—';
  const partes = isoData.split('-');
  return partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : isoData;
}

function formatarDataHora(isoData) {
  if (!isoData) return '—';
  const data = new Date(isoData);
  if (Number.isNaN(data.getTime())) return isoData;
  return data.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

function etiqueta(texto, classe) {
  return el('span', texto, `etiqueta ${classe}`);
}

function prazoDoExemplo() {
  return calcularPrazo({
    dataConhecimento: EXEMPLO.dataConhecimento,
    pequenoPorte: EXEMPLO.pequenoPorte,
    hoje: hojeEmBrasilia(),
  });
}

function initDemo() {
  /* ---------- Abas ---------- */
  const abas = document.querySelectorAll('.aba');
  function trocarAba(nome) {
    abas.forEach((aba) => {
      const ativa = aba.getAttribute('data-aba') === nome;
      aba.classList.toggle('ativa', ativa);
      aba.setAttribute('aria-selected', ativa ? 'true' : 'false');
      const painel = document.getElementById(`painel-${aba.getAttribute('data-aba')}`);
      if (painel) painel.hidden = !ativa;
    });
    if (nome === 'incidentes') carregarIncidentes();
    if (nome === 'auditoria') carregarAuditoria();
  }
  abas.forEach((aba) => {
    aba.addEventListener('click', () => {
      trocarAba(aba.getAttribute('data-aba'));
    });
  });

  /* ---------- Calculadora de prazo ---------- */
  const formPrazo = document.getElementById('form-prazo');
  const resultadoPrazo = document.getElementById('resultado-prazo');
  formPrazo.addEventListener('submit', (evento) => {
    evento.preventDefault();
    const data = document.getElementById('prazo-data').value;
    const pequeno = document.getElementById('prazo-pequeno').checked;
    if (!data) {
      limpar(resultadoPrazo);
      resultadoPrazo.classList.remove('ok');
      resultadoPrazo.classList.add('erro');
      resultadoPrazo.hidden = false;
      resultadoPrazo.appendChild(document.createTextNode('Informe a data do conhecimento do incidente.'));
      return;
    }
    const prazo = calcularPrazo({
      dataConhecimento: data,
      pequenoPorte: pequeno,
      hoje: hojeEmBrasilia(),
    });
    limpar(resultadoPrazo);
    resultadoPrazo.classList.remove('erro', 'ok');
    resultadoPrazo.hidden = false;
    resultadoPrazo.appendChild(el('p', 'Prazo para comunicar à ANPD e aos titulares:'));
    resultadoPrazo.appendChild(el('p', formatarData(prazo.dataLimite), 'prazo-limite'));
    resultadoPrazo.appendChild(el(
      'p',
      `${ROTULO_PRAZO[prazo.status]} — ${prazo.diasUteis} dias úteis contados de ${formatarData(prazo.dataConhecimento)}.`,
      `prazo-status ${prazo.status === 'vencido' ? 'vencido' : prazo.status === 'vence_hoje' ? 'hoje' : 'ok'}`,
    ));
    resultadoPrazo.appendChild(el('p', `Complementação fundamentada: até ${formatarData(prazo.dataLimiteComplementacao)} (20 dias úteis).`));
    if (prazo.feriadosNoIntervalo && prazo.feriadosNoIntervalo.length > 0) {
      resultadoPrazo.appendChild(el('p', `Feriados no intervalo: ${prazo.feriadosNoIntervalo.map((f) => `${f.nome} (${formatarData(f.data)})`).join('; ')}.`));
    }
    if (prazo.finsDeSemanaPulados > 0) {
      resultadoPrazo.appendChild(el('p', `Fins de semana pulados: ${prazo.finsDeSemanaPulados} dia(s).`));
    }
  });

  /* ---------- Categorias do formulário (só leitura) ---------- */
  const caixaCategorias = document.getElementById('campo-categorias');
  CATEGORIAS_DADOS.forEach((categoria) => {
    const { valor, rotulo } = categoria;
    const rotuloEl = el('label');
    const caixa = document.createElement('input');
    caixa.type = 'checkbox';
    caixa.value = valor;
    caixa.name = 'categoria';
    caixa.disabled = true;
    if (EXEMPLO.categoriasDados.includes(valor)) caixa.checked = true;
    rotuloEl.appendChild(caixa);
    rotuloEl.appendChild(document.createTextNode(` ${rotulo}`));
    caixaCategorias.appendChild(rotuloEl);
  });

  /* ---------- Formulário desativado ---------- */
  document.getElementById('form-incidente').addEventListener('submit', (evento) => {
    evento.preventDefault();
  });

  /* ---------- Lista de incidentes (o exemplo) ---------- */
  const tabelaIncidentes = document.getElementById('tabela-incidentes');
  const detalheIncidente = document.getElementById('detalhe-incidente');

  function carregarIncidentes() {
    const prazo = prazoDoExemplo();
    limpar(tabelaIncidentes);
    const linha = document.createElement('tr');
    linha.appendChild(el('td', EXEMPLO.protocolo));
    linha.appendChild(el('td', EXEMPLO.titulo));
    linha.appendChild(el('td', formatarData(EXEMPLO.dataConhecimento)));
    const celPrazo = document.createElement('td');
    celPrazo.appendChild(document.createTextNode(`${formatarData(prazo.dataLimite)} `));
    celPrazo.appendChild(etiqueta(
      ROTULO_PRAZO[prazo.status] || '',
      prazo.status === 'vencido' ? 'vencido' : prazo.status === 'vence_hoje' ? 'hoje' : 'ok',
    ));
    linha.appendChild(celPrazo);
    const celStatus = document.createElement('td');
    celStatus.appendChild(etiqueta(ROTULO_STATUS[EXEMPLO.status] || EXEMPLO.status, EXEMPLO.status));
    linha.appendChild(celStatus);
    const celAcao = document.createElement('td');
    const botao = el('button', 'Ver', 'botao secundario pequeno');
    botao.type = 'button';
    botao.addEventListener('click', () => {
      renderizarDetalhe();
    });
    celAcao.appendChild(botao);
    linha.appendChild(celAcao);
    tabelaIncidentes.appendChild(linha);
  }
  document.getElementById('botao-atualizar-incidentes').addEventListener('click', carregarIncidentes);

  /* ---------- Detalhe do incidente de exemplo ---------- */
  function renderizarDetalhe() {
    const prazo = prazoDoExemplo();
    const checklist = montarChecklist(EXEMPLO, prazo.status === 'vencido');
    const inc = EXEMPLO;
    limpar(detalheIncidente);
    detalheIncidente.hidden = false;
    const caixa = el('div', null, 'detalhe');
    caixa.appendChild(el('h3', `${inc.protocolo} — ${inc.titulo}`));
    caixa.appendChild(el(
      'p',
      `Conhecimento: ${formatarData(inc.dataConhecimento)} · Prazo (${prazo.diasUteis} dias úteis): ${formatarData(prazo.dataLimite)} · ${ROTULO_PRAZO[prazo.status]}${inc.protocoloAnpd ? ` · Protocolo ANPD: ${inc.protocoloAnpd}` : ''}`,
      'meta',
    ));
    caixa.appendChild(etiqueta(ROTULO_STATUS[inc.status] || inc.status, inc.status));

    caixa.appendChild(el('h4', 'Checklist — 12 itens do art. 6º, § 2º, da Res. CD/ANPD nº 15/2024'));
    caixa.appendChild(el('p', checklist.completo
      ? `Checklist completo (${checklist.presentes}/${checklist.obrigatorios} itens obrigatórios). A comunicação pode ser protocolada.`
      : `Checklist incompleto (${checklist.presentes}/${checklist.obrigatorios} itens obrigatórios). Complete os itens faltantes antes de marcar como comunicado à ANPD.`));
    const lista = el('ul', null, 'checklist');
    checklist.itens.forEach((item) => {
      const li = document.createElement('li');
      const marca = item.presente
        ? el('span', '✓ ', 'sim')
        : item.obrigatorio
          ? el('span', '✗ ', 'nao')
          : el('span', '— ', 'na');
      li.appendChild(marca);
      li.appendChild(document.createTextNode(`${item.titulo} `));
      li.appendChild(el('span', item.detalhe, 'detalhe-item'));
      lista.appendChild(li);
    });
    caixa.appendChild(lista);

    caixa.appendChild(el('h4', 'Comunicações geradas'));
    const botoesCom = el('div', null, 'acoes-linha');
    const botaoAnpd = el('button', 'Ver comunicação à ANPD', 'botao secundario pequeno');
    botaoAnpd.type = 'button';
    const botaoTitular = el('button', 'Ver modelo ao titular', 'botao secundario pequeno');
    botaoTitular.type = 'button';
    botoesCom.appendChild(botaoAnpd);
    botoesCom.appendChild(botaoTitular);
    caixa.appendChild(botoesCom);
    const areaTexto = el('pre', null, 'texto-comunicacao');
    areaTexto.hidden = true;
    caixa.appendChild(areaTexto);
    const botoesTexto = el('div', null, 'acoes-linha');
    botoesTexto.hidden = true;
    const botaoCopiar = el('button', 'Copiar texto', 'botao secundario pequeno');
    botaoCopiar.type = 'button';
    const linkBaixar = el('a', 'Baixar .txt', 'botao secundario pequeno');
    botoesTexto.appendChild(botaoCopiar);
    botoesTexto.appendChild(linkBaixar);
    caixa.appendChild(botoesTexto);

    let textoAtual = '';
    let nomeAtual = '';
    function mostrarTexto(texto, nomeArquivo) {
      textoAtual = texto;
      nomeAtual = nomeArquivo;
      areaTexto.textContent = texto;
      areaTexto.hidden = false;
      botoesTexto.hidden = false;
      const blob = new Blob([texto], { type: 'text/plain;charset=utf-8' });
      linkBaixar.href = URL.createObjectURL(blob);
      linkBaixar.setAttribute('download', `${nomeArquivo}.txt`);
    }
    botaoAnpd.addEventListener('click', () => {
      mostrarTexto(gerarComunicacaoAnpd(inc, hojeEmBrasilia()), 'comunicacao-anpd');
    });
    botaoTitular.addEventListener('click', () => {
      mostrarTexto(gerarComunicacaoTitular(inc), 'comunicacao-titular');
    });
    botaoCopiar.addEventListener('click', () => {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(areaTexto.textContent).then(() => {
          botaoCopiar.textContent = 'Copiado!';
          setTimeout(() => { botaoCopiar.textContent = 'Copiar texto'; }, 2000);
        }).catch(() => {
          botaoCopiar.textContent = 'Copiar texto';
        });
      }
    });

    caixa.appendChild(el('h4', 'Evidências registradas'));
    const tabela = el('table', null, 'tabela');
    const cabeca = document.createElement('thead');
    const linhaCabeca = document.createElement('tr');
    ['Arquivo', 'Tipo', 'Tamanho', 'SHA-256', ''].forEach((texto) => {
      linhaCabeca.appendChild(el('th', texto));
    });
    cabeca.appendChild(linhaCabeca);
    tabela.appendChild(cabeca);
    const corpoTabela = document.createElement('tbody');
    EVIDENCIAS_EXEMPLO.forEach((ev) => {
      const linhaEv = document.createElement('tr');
      linhaEv.appendChild(el('td', ev.nomeOriginal));
      linhaEv.appendChild(el('td', ev.tipoConteudo));
      linhaEv.appendChild(el('td', `${ev.tamanhoBytes} bytes`));
      linhaEv.appendChild(el('td', `${ev.sha256.slice(0, 16)}…`));
      const cel = document.createElement('td');
      const botaoBaixar = el('button', 'Baixar', 'botao secundario pequeno');
      botaoBaixar.type = 'button';
      botaoBaixar.disabled = true;
      botaoBaixar.title = 'Demonstração — sem arquivo real';
      cel.appendChild(botaoBaixar);
      linhaEv.appendChild(cel);
      corpoTabela.appendChild(linhaEv);
    });
    tabela.appendChild(corpoTabela);
    caixa.appendChild(tabela);
    caixa.appendChild(el('p', 'Na demonstração os arquivos de evidência não existem de verdade — só os metadados e os hashes de exemplo.', 'campo-ajuda demo'));

    caixa.appendChild(el('h4', 'Andamento'));
    const botoesTrans = el('div', null, 'acoes-linha');
    (PROXIMOS[inc.status] || []).forEach((proximo) => {
      const botao = el('button', ROTULO_TRANSICAO[proximo], 'botao secundario pequeno');
      botao.type = 'button';
      botao.disabled = true;
      botao.title = 'Demonstração — transições desativadas';
      botoesTrans.appendChild(botao);
    });
    caixa.appendChild(botoesTrans);
    caixa.appendChild(el('p', 'A transição para "comunicado à ANPD" exige o checklist completo (12 itens do art. 6º, § 2º). Na demonstração os botões de andamento estão desativados.', 'campo-ajuda'));

    detalheIncidente.appendChild(caixa);
    detalheIncidente.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ---------- Auditoria (exemplo) ---------- */
  const tabelaAuditoria = document.getElementById('tabela-auditoria');
  const resultadoCadeia = document.getElementById('resultado-cadeia');

  function carregarAuditoria() {
    limpar(tabelaAuditoria);
    AUDITORIA_EXEMPLO.forEach((reg) => {
      const linha = document.createElement('tr');
      linha.appendChild(el('td', formatarDataHora(reg.criadoEm)));
      linha.appendChild(el('td', reg.acao));
      linha.appendChild(el('td', reg.detalhe || '—'));
      linha.appendChild(el('td', `${reg.hash.slice(0, 16)}…`));
      tabelaAuditoria.appendChild(linha);
    });
  }
  document.getElementById('botao-atualizar-auditoria').addEventListener('click', carregarAuditoria);
  document.getElementById('botao-verificar-cadeia').addEventListener('click', () => {
    limpar(resultadoCadeia);
    resultadoCadeia.classList.remove('erro');
    resultadoCadeia.classList.add('ok');
    resultadoCadeia.hidden = false;
    resultadoCadeia.appendChild(document.createTextNode(
      `Cadeia de hash íntegra (exemplo) — ${AUDITORIA_EXEMPLO.length} registro(s) fictício(s) verificados, nenhuma alteração detectada.`,
    ));
  });

  /* ---------- Início ---------- */
  // O formulário desativado mostra o exemplo: datas e descrição vêm do
  // EXEMPLO (relativas a hoje), nunca de valores fixos no HTML.
  document.getElementById('campo-conhecimento').value = EXEMPLO.dataConhecimento;
  document.getElementById('campo-ocorrencia').value = EXEMPLO.dataOcorrencia;
  document.getElementById('campo-descricao').value = EXEMPLO.descricao;
  document.getElementById('prazo-data').valueAsDate = new Date();
  carregarIncidentes();
}

if (typeof document !== 'undefined') {
  initDemo();
}
