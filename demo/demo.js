/**
 * demo.js — interface da demonstração estática (só no navegador).
 * Núcleo puro em demo-core.js (A89); re-exportado para tests/demo.test.ts.
 */
import { hojeEmBrasilia, calcularPrazo, CATEGORIAS_DADOS, EXEMPLO, EVIDENCIAS_EXEMPLO, AUDITORIA_EXEMPLO, montarChecklist, gerarComunicacaoAnpd, gerarComunicacaoTitular } from './demo-core.js';

export { pascoa, feriadosNacionais, mapaFeriados, parseDataCivil, hojeEmBrasilia, somarDiasUteis, calcularPrazo, rotuloCategoria, rotuloTipo, EXEMPLO, EVIDENCIAS_EXEMPLO, AUDITORIA_EXEMPLO, montarChecklist, gerarComunicacaoAnpd, gerarComunicacaoTitular } from './demo-core.js';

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
    const incidentes = [EXEMPLO];
    if (!incidentes.length) {
      const linhaVazia = document.createElement('tr');
      const celVazia = el('td', 'Nenhum incidente registrado. Registre o primeiro incidente para acompanhar o prazo.');
      celVazia.colSpan = 6;
      linhaVazia.appendChild(celVazia);
      tabelaIncidentes.appendChild(linhaVazia);
      return;
    }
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
