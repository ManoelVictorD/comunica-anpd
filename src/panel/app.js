/* comunica-anpd — painel. Tudo renderizado com textContent (nunca
   innerHTML com dado vindo do usuário ou da API), para nenhum texto
   digitado virar marcação executável. */
(function () {
  'use strict';

  var CATEGORIAS = [
    ['cadastral', 'Dados cadastrais (nome, endereço, telefone)'],
    ['contato', 'Dados de contato (e-mail, telefone)'],
    ['financeiro', 'Dados financeiros (conta, cartão, Pix)'],
    ['autenticacao', 'Dados de autenticação (senhas, tokens, credenciais)'],
    ['sensivel_saude', 'Dado sensível — saúde'],
    ['sensivel_biometrico', 'Dado sensível — biometria'],
    ['sensivel_origem_racial', 'Dado sensível — origem racial ou étnica'],
    ['sensivel_religiao', 'Dado sensível — convicção religiosa'],
    ['sensivel_opiniao_politica', 'Dado sensível — opinião política'],
    ['sensivel_sindicato', 'Dado sensível — filiação sindical'],
    ['sensivel_vida_sexual', 'Dado sensível — vida sexual'],
    ['sensivel_genetico', 'Dado sensível — dado genético'],
    ['crianca_adolescente', 'Dados de criança ou adolescente'],
    ['idoso', 'Dados de pessoa idosa'],
    ['sigilo', 'Dados protegidos por sigilo'],
    ['outro', 'Outro'],
  ];

  var ROTULO_STATUS = {
    rascunho: 'Rascunho',
    em_analise: 'Em análise',
    comunicado_anpd: 'Comunicado à ANPD',
    comunicado_titulares: 'Comunicado aos titulares',
    encerrado: 'Encerrado',
  };

  var ROTULO_PRAZO = {
    dentro_do_prazo: 'Dentro do prazo',
    vence_hoje: 'Vence hoje',
    vencido: 'Prazo vencido',
  };

  function el(tag, texto, classe) {
    var node = document.createElement(tag);
    if (texto !== undefined && texto !== null) node.textContent = texto;
    if (classe) node.className = classe;
    return node;
  }

  function limpar(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function formatarData(iso) {
    if (!iso) return '—';
    var partes = iso.split('-');
    return partes.length === 3 ? partes[2] + '/' + partes[1] + '/' + partes[0] : iso;
  }

  function formatarDataHora(iso) {
    if (!iso) return '—';
    var data = new Date(iso);
    if (Number.isNaN(data.getTime())) return iso;
    return data.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  }

  function mostrarErro(no, erro) {
    limpar(no);
    no.classList.remove('ok');
    no.classList.add('erro');
    no.hidden = false;
    no.appendChild(document.createTextNode(erro && erro.mensagem ? erro.mensagem : 'Erro inesperado. Tente novamente.'));
  }

  function mostrarOk(no, texto) {
    limpar(no);
    no.classList.remove('erro');
    no.classList.add('ok');
    no.hidden = false;
    no.appendChild(document.createTextNode(texto));
  }

  function lerErro(resposta, corpo) {
    if (corpo && corpo.erro && corpo.erro.mensagem) return corpo.erro.mensagem;
    return 'Erro ' + resposta.status + '. Tente novamente.';
  }

  /* ---------- Acesso do operador (token Bearer) ---------- */
  var CHAVE_TOKEN = 'comunica-anpd-token';
  function tokenAtual() {
    try { return window.sessionStorage.getItem(CHAVE_TOKEN) || ''; } catch (e) { return ''; }
  }
  function guardarToken(token) {
    try { window.sessionStorage.setItem(CHAVE_TOKEN, token); } catch (e) { /* aba sem storage: segue sem persistir */ }
  }
  function apagarToken() {
    try { window.sessionStorage.removeItem(CHAVE_TOKEN); } catch (e) { /* idem */ }
  }
  function mostrarGate(mensagem) {
    apagarToken();
    document.getElementById('conteudo-protegido').hidden = true;
    document.getElementById('secao-acesso').hidden = false;
    if (mensagem) {
      mostrarErro(document.getElementById('resultado-acesso'), { mensagem: mensagem });
    }
    document.getElementById('campo-token').focus();
  }
  function mostrarConteudo() {
    document.getElementById('secao-acesso').hidden = true;
    document.getElementById('conteudo-protegido').hidden = false;
  }
  function cabecalhoAuth() {
    return { 'Authorization': 'Bearer ' + tokenAtual() };
  }
  /* Download autenticado: link direto não manda o Bearer, então busca
     como blob e salva pelo nome que o servidor mandou. */
  function baixarAutenticado(caminho, nomePadrao) {
    return fetch(caminho, { headers: cabecalhoAuth() }).then(function (resposta) {
      if (resposta.status === 401) { mostrarGate('Sessão expirada ou token inválido. Entre de novo.'); throw new Error('Não autenticado.'); }
      if (!resposta.ok) throw new Error('Erro ' + resposta.status + ' ao baixar.');
      var nome = nomePadrao;
      var disposicao = resposta.headers.get('Content-Disposition') || '';
      var casamento = /filename="([^"]+)"/.exec(disposicao);
      if (casamento) nome = casamento[1];
      return resposta.blob().then(function (blob) {
        var url = URL.createObjectURL(blob);
        var link = document.createElement('a');
        link.href = url;
        link.download = nome;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
      });
    });
  }

  function chamarApi(metodo, caminho, corpo) {
    var opcoes = { method: metodo, headers: cabecalhoAuth() };
    if (corpo !== undefined) {
      opcoes.headers['Content-Type'] = 'application/json';
      opcoes.body = JSON.stringify(corpo);
    }
    return fetch(caminho, opcoes).then(function (resposta) {
      if (resposta.status === 401) mostrarGate('Sessão expirada ou token inválido. Entre de novo.');
      return resposta.json().then(function (corpoJson) {
        if (!resposta.ok) {
          var erro = new Error(lerErro(resposta, corpoJson));
          erro.status = resposta.status;
          erro.corpo = corpoJson;
          throw erro;
        }
        return corpoJson;
      }).catch(function (erro) {
        if (erro instanceof Error && erro.corpo) throw erro;
        if (erro instanceof SyntaxError) throw new Error('Resposta inválida do servidor.');
        throw erro;
      });
    });
  }

  /* ---------- Abas ---------- */
  var abas = document.querySelectorAll('.aba');
  function trocarAba(nome) {
    abas.forEach(function (aba) {
      var ativa = aba.getAttribute('data-aba') === nome;
      aba.classList.toggle('ativa', ativa);
      aba.setAttribute('aria-selected', ativa ? 'true' : 'false');
      var painel = document.getElementById('painel-' + aba.getAttribute('data-aba'));
      if (painel) painel.hidden = !ativa;
    });
    if (nome === 'incidentes') carregarIncidentes();
    if (nome === 'auditoria') carregarAuditoria();
  }
  abas.forEach(function (aba) {
    aba.addEventListener('click', function () {
      trocarAba(aba.getAttribute('data-aba'));
    });
  });

  /* ---------- Calculadora de prazo ---------- */
  var formPrazo = document.getElementById('form-prazo');
  var resultadoPrazo = document.getElementById('resultado-prazo');
  formPrazo.addEventListener('submit', function (evento) {
    evento.preventDefault();
    var data = document.getElementById('prazo-data').value;
    var pequeno = document.getElementById('prazo-pequeno').checked;
    if (!data) {
      mostrarErro(resultadoPrazo, { mensagem: 'Informe a data do conhecimento do incidente.' });
      return;
    }
    chamarApi('POST', '/api/v1/prazo', { dataConhecimento: data, pequenoPorte: pequeno })
      .then(function (prazo) {
        limpar(resultadoPrazo);
        resultadoPrazo.classList.remove('erro', 'ok');
        resultadoPrazo.hidden = false;
        var titulo = el('p', 'Prazo para comunicar à ANPD e aos titulares:');
        var limite = el('p', formatarData(prazo.dataLimite), 'prazo-limite');
        var status = el('p', ROTULO_PRAZO[prazo.status] + ' — ' + prazo.diasUteis + ' dias úteis contados de ' + formatarData(prazo.dataConhecimento) + '.', 'prazo-status ' + (prazo.status === 'vencido' ? 'vencido' : prazo.status === 'vence_hoje' ? 'hoje' : 'ok'));
        var complemento = el('p', 'Complementação fundamentada: até ' + formatarData(prazo.dataLimiteComplementacao) + ' (20 dias úteis).');
        resultadoPrazo.appendChild(titulo);
        resultadoPrazo.appendChild(limite);
        resultadoPrazo.appendChild(status);
        resultadoPrazo.appendChild(complemento);
        if (prazo.feriadosNoIntervalo && prazo.feriadosNoIntervalo.length > 0) {
          var feriados = el('p', 'Feriados no intervalo: ' + prazo.feriadosNoIntervalo.map(function (f) { return f.nome + ' (' + formatarData(f.data) + ')'; }).join('; ') + '.');
          resultadoPrazo.appendChild(feriados);
        }
        if (prazo.finsDeSemanaPulados > 0) {
          resultadoPrazo.appendChild(el('p', 'Fins de semana pulados: ' + prazo.finsDeSemanaPulados + ' dia(s).'));
        }
      })
      .catch(function (erro) { mostrarErro(resultadoPrazo, erro); });
  });

  /* ---------- Categorias do formulário ---------- */
  var caixaCategorias = document.getElementById('campo-categorias');
  CATEGORIAS.forEach(function (par) {
    var rotulo = el('label');
    var caixa = document.createElement('input');
    caixa.type = 'checkbox';
    caixa.value = par[0];
    caixa.name = 'categoria';
    rotulo.appendChild(caixa);
    rotulo.appendChild(document.createTextNode(' ' + par[1]));
    caixaCategorias.appendChild(rotulo);
  });

  /* ---------- Criação do incidente ---------- */
  var formIncidente = document.getElementById('form-incidente');
  var resultadoIncidente = document.getElementById('resultado-incidente');

  function valor(id) {
    var campo = document.getElementById(id);
    var texto = campo.value.trim();
    return texto.length > 0 ? texto : null;
  }
  function numero(id) {
    var campo = document.getElementById(id);
    if (campo.value === '') return null;
    var n = Number(campo.value);
    return Number.isFinite(n) ? Math.trunc(n) : null;
  }

  formIncidente.addEventListener('submit', function (evento) {
    evento.preventDefault();
    var categorias = [];
    caixaCategorias.querySelectorAll('input[name="categoria"]:checked').forEach(function (caixa) {
      categorias.push(caixa.value);
    });
    var risco = document.getElementById('campo-risco').value;
    var corpo = {
      titulo: valor('campo-titulo'),
      descricao: valor('campo-descricao'),
      causaPrincipal: valor('campo-causa'),
      tipo: document.getElementById('campo-tipo').value,
      dataOcorrencia: valor('campo-ocorrencia'),
      dataConhecimento: valor('campo-conhecimento'),
      categoriasDados: categorias,
      titularesAfetados: numero('campo-titulares'),
      titularesCriancas: numero('campo-criancas'),
      titularesAdolescentes: numero('campo-adolescentes'),
      titularesIdosos: numero('campo-idosos'),
      totalTitularesAtividades: numero('campo-total'),
      medidasAntes: valor('campo-medidas-antes'),
      medidasDepois: valor('campo-medidas-depois'),
      riscosImpactos: valor('campo-riscos'),
      medidasMitigacao: valor('campo-mitigacao'),
      motivoDemora: valor('campo-demora'),
      controladorNome: valor('campo-controlador'),
      controladorCnpj: valor('campo-cnpj'),
      controladorEmail: valor('campo-email-controlador'),
      controladorTelefone: valor('campo-tel-controlador'),
      encarregadoNome: valor('campo-encarregado'),
      encarregadoEmail: valor('campo-email-encarregado'),
      encarregadoTelefone: valor('campo-tel-encarregado'),
      operadorNome: valor('campo-operador'),
      operadorCnpj: valor('campo-cnpj-operador'),
      pequenoPorte: document.getElementById('campo-pequeno').checked,
      riscoRelevante: risco === 'sim' ? true : risco === 'nao' ? false : null,
    };
    if (!corpo.titulo || !corpo.descricao || !corpo.dataConhecimento || categorias.length === 0 || !corpo.controladorNome || !corpo.encarregadoNome || !corpo.encarregadoEmail) {
      mostrarErro(resultadoIncidente, { mensagem: 'Preencha os campos obrigatórios: título, descrição, data do conhecimento, ao menos uma categoria de dado, controlador, encarregado e e-mail do encarregado.' });
      return;
    }
    chamarApi('POST', '/api/v1/incidentes', corpo)
      .then(function (criado) {
        mostrarOk(resultadoIncidente, 'Incidente registrado. Protocolo interno ' + criado.protocolo + ' — prazo para comunicar: ' + formatarData(criado.dataLimite) + '. Veja o detalhe na aba Incidentes.');
        formIncidente.reset();
        trocarAba('incidentes');
        abrirDetalhe(criado.id);
      })
      .catch(function (erro) { mostrarErro(resultadoIncidente, erro); });
  });

  /* ---------- Lista de incidentes ---------- */
  var tabelaIncidentes = document.getElementById('tabela-incidentes');
  var detalheIncidente = document.getElementById('detalhe-incidente');

  function etiqueta(texto, classe) {
    return el('span', texto, 'etiqueta ' + classe);
  }

  function carregarIncidentes() {
    chamarApi('GET', '/api/v1/incidentes?limit=100')
      .then(function (lista) {
        limpar(tabelaIncidentes);
        if (lista.itens.length === 0) {
          var linha = document.createElement('tr');
          linha.appendChild(el('td', 'Nenhum incidente registrado ainda.'));
          var resto = document.createElement('td');
          resto.colSpan = 5;
          linha.appendChild(resto);
          tabelaIncidentes.appendChild(linha);
          return;
        }
        lista.itens.forEach(function (inc) {
          var linha = document.createElement('tr');
          linha.appendChild(el('td', inc.protocolo));
          linha.appendChild(el('td', inc.titulo));
          linha.appendChild(el('td', formatarData(inc.dataConhecimento)));
          var celPrazo = document.createElement('td');
          celPrazo.appendChild(document.createTextNode(formatarData(inc.dataLimite) + ' '));
          var prazo = inc.prazo || {};
          celPrazo.appendChild(etiqueta(ROTULO_PRAZO[prazo.status] || '', prazo.status === 'vencido' ? 'vencido' : prazo.status === 'vence_hoje' ? 'hoje' : 'ok'));
          linha.appendChild(celPrazo);
          var celStatus = document.createElement('td');
          celStatus.appendChild(etiqueta(ROTULO_STATUS[inc.status] || inc.status, inc.status));
          linha.appendChild(celStatus);
          var celAcao = document.createElement('td');
          var botao = el('button', 'Ver', 'botao secundario pequeno');
          botao.type = 'button';
          botao.addEventListener('click', function () { abrirDetalhe(inc.id); });
          celAcao.appendChild(botao);
          linha.appendChild(celAcao);
          tabelaIncidentes.appendChild(linha);
        });
      })
      .catch(function () {
        limpar(tabelaIncidentes);
        var linha = document.createElement('tr');
        linha.appendChild(el('td', 'Não foi possível carregar os incidentes.'));
        tabelaIncidentes.appendChild(linha);
      });
  }
  document.getElementById('botao-atualizar-incidentes').addEventListener('click', carregarIncidentes);

  /* ---------- Detalhe do incidente ---------- */
  var PROXIMOS = {
    rascunho: ['em_analise', 'encerrado'],
    em_analise: ['comunicado_anpd', 'rascunho', 'encerrado'],
    comunicado_anpd: ['comunicado_titulares', 'encerrado'],
    comunicado_titulares: ['encerrado'],
    encerrado: [],
  };
  var ROTULO_TRANSICAO = {
    em_analise: 'Enviar para análise',
    rascunho: 'Voltar para rascunho',
    comunicado_anpd: 'Marcar como comunicado à ANPD',
    comunicado_titulares: 'Marcar como comunicado aos titulares',
    encerrado: 'Encerrar incidente',
  };

  function abrirDetalhe(id) {
    chamarApi('GET', '/api/v1/incidentes/' + id).then(function (inc) {
      return chamarApi('GET', '/api/v1/incidentes/' + id + '/checklist').then(function (checklist) {
        return chamarApi('GET', '/api/v1/incidentes/' + id + '/evidencias').then(function (evidencias) {
          return { inc: inc, checklist: checklist, evidencias: evidencias };
        });
      });
    }).then(function (dados) {
      renderizarDetalhe(dados.inc, dados.checklist, dados.evidencias.itens);
    }).catch(function (erro) {
      limpar(detalheIncidente);
      detalheIncidente.hidden = false;
      detalheIncidente.appendChild(el('p', erro.message));
    });
  }

  function renderizarDetalhe(inc, checklist, evidencias) {
    limpar(detalheIncidente);
    detalheIncidente.hidden = false;
    var caixa = el('div', null, 'detalhe');
    caixa.appendChild(el('h3', inc.protocolo + ' — ' + inc.titulo));
    caixa.appendChild(el('p', 'Conhecimento: ' + formatarData(inc.dataConhecimento) + ' · Prazo (' + (inc.prazo.diasUteis || 3) + ' dias úteis): ' + formatarData(inc.dataLimite) + ' · ' + ROTULO_PRAZO[inc.prazo.status] + (inc.protocoloAnpd ? ' · Protocolo ANPD: ' + inc.protocoloAnpd : ''), 'meta'));
    caixa.appendChild(etiqueta(ROTULO_STATUS[inc.status] || inc.status, inc.status));

    var hCheck = el('h4', 'Checklist — 12 itens do art. 6º, § 2º, da Res. CD/ANPD nº 15/2024');
    caixa.appendChild(hCheck);
    caixa.appendChild(el('p', checklist.completo
      ? 'Checklist completo (' + checklist.presentes + '/' + checklist.obrigatorios + ' itens obrigatórios). A comunicação pode ser protocolada.'
      : 'Checklist incompleto (' + checklist.presentes + '/' + checklist.obrigatorios + ' itens obrigatórios). Complete os itens faltantes antes de marcar como comunicado à ANPD.'));
    var lista = el('ul', null, 'checklist');
    checklist.itens.forEach(function (item) {
      var li = document.createElement('li');
      var marca = item.presente ? el('span', '✓ ', 'sim') : item.obrigatorio ? el('span', '✗ ', 'nao') : el('span', '— ', 'na');
      li.appendChild(marca);
      li.appendChild(document.createTextNode(item.titulo + ' '));
      li.appendChild(el('span', item.detalhe, 'detalhe-item'));
      lista.appendChild(li);
    });
    caixa.appendChild(lista);

    var hCom = el('h4', 'Comunicações geradas');
    caixa.appendChild(hCom);
    var botoesCom = el('div', null, 'acoes-linha');
    var botaoAnpd = el('button', 'Ver comunicação à ANPD', 'botao secundario pequeno');
    botaoAnpd.type = 'button';
    var botaoTitular = el('button', 'Ver modelo ao titular', 'botao secundario pequeno');
    botaoTitular.type = 'button';
    botoesCom.appendChild(botaoAnpd);
    botoesCom.appendChild(botaoTitular);
    caixa.appendChild(botoesCom);
    var areaTexto = el('pre', null, 'texto-comunicacao');
    areaTexto.hidden = true;
    caixa.appendChild(areaTexto);
    var botoesTexto = el('div', null, 'acoes-linha');
    botoesTexto.hidden = true;
    var botaoCopiar = el('button', 'Copiar texto', 'botao secundario pequeno');
    botaoCopiar.type = 'button';
    var linkBaixar = el('button', 'Baixar .txt', 'botao secundario pequeno');
    linkBaixar.type = 'button';
    botoesTexto.appendChild(botaoCopiar);
    botoesTexto.appendChild(linkBaixar);
    caixa.appendChild(botoesTexto);

    function mostrarTexto(texto, nomeArquivo) {
      areaTexto.textContent = texto;
      areaTexto.hidden = false;
      botoesTexto.hidden = false;
      linkBaixar.onclick = function () {
        baixarAutenticado('/api/v1/incidentes/' + inc.id + '/' + nomeArquivo + '?formato=texto', nomeArquivo + '.txt')
          .catch(function (erro) { window.alert(erro.message); });
      };
    }
    botaoAnpd.addEventListener('click', function () {
      chamarApi('GET', '/api/v1/incidentes/' + inc.id + '/comunicacao-anpd')
        .then(function (resposta) { mostrarTexto(resposta.texto, 'comunicacao-anpd'); })
        .catch(function (erro) { areaTexto.textContent = erro.message; areaTexto.hidden = false; });
    });
    botaoTitular.addEventListener('click', function () {
      chamarApi('GET', '/api/v1/incidentes/' + inc.id + '/comunicacao-titular')
        .then(function (resposta) { mostrarTexto(resposta.texto, 'comunicacao-titular'); })
        .catch(function (erro) { areaTexto.textContent = erro.message; areaTexto.hidden = false; });
    });
    botaoCopiar.addEventListener('click', function () {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(areaTexto.textContent).then(function () {
          botaoCopiar.textContent = 'Copiado!';
          setTimeout(function () { botaoCopiar.textContent = 'Copiar texto'; }, 2000);
        });
      }
    });

    var hEv = el('h4', 'Evidências registradas');
    caixa.appendChild(hEv);
    if (evidencias.length === 0) {
      caixa.appendChild(el('p', 'Nenhuma evidência registrada ainda.'));
    } else {
      var tabela = el('table', null, 'tabela');
      var cabeca = document.createElement('thead');
      var linhaCabeca = document.createElement('tr');
      ['Arquivo', 'Tipo', 'Tamanho', 'SHA-256', ''].forEach(function (texto) {
        linhaCabeca.appendChild(el('th', texto));
      });
      cabeca.appendChild(linhaCabeca);
      tabela.appendChild(cabeca);
      var corpoTabela = document.createElement('tbody');
      evidencias.forEach(function (ev) {
        var linha = document.createElement('tr');
        linha.appendChild(el('td', ev.nomeOriginal));
        linha.appendChild(el('td', ev.tipoConteudo));
        linha.appendChild(el('td', String(ev.tamanhoBytes) + ' bytes'));
        linha.appendChild(el('td', ev.sha256.slice(0, 16) + '…'));
        var cel = document.createElement('td');
        var link = el('button', 'Baixar', 'botao secundario pequeno');
        link.type = 'button';
        link.addEventListener('click', function () {
          baixarAutenticado('/api/v1/incidentes/' + inc.id + '/evidencias/' + ev.id + '/download', ev.nomeOriginal)
            .catch(function (erro) { window.alert(erro.message); });
        });
        cel.appendChild(link);
        linha.appendChild(cel);
        corpoTabela.appendChild(linha);
      });
      tabela.appendChild(corpoTabela);
      caixa.appendChild(tabela);
    }

    if (inc.status !== 'encerrado') {
      var formEv = document.createElement('form');
      formEv.id = 'form-evidencia';
      var campoArquivo = document.createElement('input');
      campoArquivo.type = 'file';
      campoArquivo.id = 'input-evidencia';
      campoArquivo.required = true;
      var rotuloArquivo = el('label', 'Arquivo de evidência (PDF, PNG, JPEG ou texto — máx. 5 MB)');
      rotuloArquivo.setAttribute('for', 'input-evidencia');
      var campoDesc = document.createElement('input');
      campoDesc.type = 'text';
      campoDesc.id = 'input-descricao-evidencia';
      campoDesc.maxLength = 500;
      campoDesc.placeholder = 'Descrição da evidência (opcional)';
      var rotuloDesc = el('label', 'Descrição');
      rotuloDesc.setAttribute('for', 'input-descricao-evidencia');
      var botaoEnviar = el('button', 'Registrar evidência', 'botao primario pequeno');
      botaoEnviar.type = 'submit';
      var divCampo1 = el('div', null, 'campo');
      divCampo1.appendChild(rotuloArquivo);
      divCampo1.appendChild(campoArquivo);
      var divCampo2 = el('div', null, 'campo');
      divCampo2.appendChild(rotuloDesc);
      divCampo2.appendChild(campoDesc);
      var divAcoes = el('div', null, 'acoes');
      divAcoes.appendChild(botaoEnviar);
      var resultadoEv = el('p', null, 'resultado');
      resultadoEv.hidden = true;
      formEv.appendChild(divCampo1);
      formEv.appendChild(divCampo2);
      formEv.appendChild(divAcoes);
      formEv.appendChild(resultadoEv);
      formEv.addEventListener('submit', function (evento) {
        evento.preventDefault();
        if (!campoArquivo.files || campoArquivo.files.length === 0) {
          mostrarErro(resultadoEv, { mensagem: 'Escolha um arquivo de evidência.' });
          return;
        }
        var dados = new FormData();
        dados.append('arquivo', campoArquivo.files[0]);
        if (campoDesc.value.trim()) dados.append('descricao', campoDesc.value.trim());
        fetch('/api/v1/incidentes/' + inc.id + '/evidencias', { method: 'POST', body: dados, headers: cabecalhoAuth() })
          .then(function (resposta) {
            if (resposta.status === 401) mostrarGate('Sessão expirada ou token inválido. Entre de novo.');
            return resposta.json().then(function (corpoJson) {
              if (!resposta.ok) throw new Error(lerErro(resposta, corpoJson));
              return corpoJson;
            });
          })
          .then(function (ev) {
            mostrarOk(resultadoEv, 'Evidência registrada — SHA-256 ' + ev.sha256.slice(0, 16) + '…');
            abrirDetalhe(inc.id);
          })
          .catch(function (erro) { mostrarErro(resultadoEv, erro); });
      });
      caixa.appendChild(formEv);
    }

    var hTrans = el('h4', 'Andamento');
    caixa.appendChild(hTrans);
    var botoesTrans = el('div', null, 'acoes-linha');
    (PROXIMOS[inc.status] || []).forEach(function (proximo) {
      var botao = el('button', ROTULO_TRANSICAO[proximo], 'botao secundario pequeno');
      botao.type = 'button';
      botao.addEventListener('click', function () {
        var corpo = { status: proximo };
        if (proximo === 'comunicado_anpd') {
          var protocolo = window.prompt('Protocolo da comunicação na ANPD (opcional — deixe em branco se ainda não tiver):');
          if (protocolo === null) return;
          if (protocolo.trim()) corpo.protocoloAnpd = protocolo.trim();
        }
        chamarApi('POST', '/api/v1/incidentes/' + inc.id + '/transicao', corpo)
          .then(function () { carregarIncidentes(); abrirDetalhe(inc.id); })
          .catch(function (erro) { window.alert(erro.message); });
      });
      botoesTrans.appendChild(botao);
    });
    caixa.appendChild(botoesTrans);
    var resultadoTrans = el('p', 'A transição para "comunicado à ANPD" exige o checklist completo (12 itens do art. 6º, § 2º).', 'campo-ajuda');
    caixa.appendChild(resultadoTrans);

    detalheIncidente.appendChild(caixa);
    detalheIncidente.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ---------- Auditoria ---------- */
  var tabelaAuditoria = document.getElementById('tabela-auditoria');
  var resultadoCadeia = document.getElementById('resultado-cadeia');

  function carregarAuditoria() {
    chamarApi('GET', '/api/v1/auditoria?limit=100')
      .then(function (lista) {
        limpar(tabelaAuditoria);
        if (lista.itens.length === 0) {
          var linha = document.createElement('tr');
          linha.appendChild(el('td', 'Nenhum registro ainda.'));
          tabelaAuditoria.appendChild(linha);
          return;
        }
        lista.itens.forEach(function (reg) {
          var linha = document.createElement('tr');
          linha.appendChild(el('td', formatarDataHora(reg.criadoEm)));
          linha.appendChild(el('td', reg.acao));
          linha.appendChild(el('td', reg.detalhe || '—'));
          linha.appendChild(el('td', reg.hash.slice(0, 16) + '…'));
          tabelaAuditoria.appendChild(linha);
        });
      })
      .catch(function () {
        limpar(tabelaAuditoria);
        var linha = document.createElement('tr');
        linha.appendChild(el('td', 'Não foi possível carregar a auditoria.'));
        tabelaAuditoria.appendChild(linha);
      });
  }
  document.getElementById('botao-atualizar-auditoria').addEventListener('click', carregarAuditoria);
  document.getElementById('botao-verificar-cadeia').addEventListener('click', function () {
    chamarApi('GET', '/api/v1/auditoria/verificar')
      .then(function (resposta) {
        if (resposta.integra) {
          mostrarOk(resultadoCadeia, 'Cadeia de hash íntegra — ' + resposta.total + ' registro(s) verificados, nenhuma alteração detectada.');
        } else {
          mostrarErro(resultadoCadeia, { mensagem: 'Cadeia de hash QUEBRADA no registro nº ' + resposta.primeiraQuebra + ' — a trilha foi alterada.' });
        }
      })
      .catch(function (erro) { mostrarErro(resultadoCadeia, erro); });
  });

  /* ---------- Início ---------- */
  document.getElementById('prazo-data').valueAsDate = new Date();
  document.getElementById('campo-conhecimento').valueAsDate = new Date();
  document.getElementById('form-acesso').addEventListener('submit', function (evento) {
    evento.preventDefault();
    var token = document.getElementById('campo-token').value.trim();
    if (!token) {
      mostrarErro(document.getElementById('resultado-acesso'), { mensagem: 'Cole o token do operador.' });
      return;
    }
    guardarToken(token);
    chamarApi('GET', '/api/v1/incidentes?limit=1')
      .then(function () {
        document.getElementById('campo-token').value = '';
        mostrarConteudo();
        carregarIncidentes();
      })
      .catch(function (erro) {
        if (erro.status !== 401) {
          mostrarErro(document.getElementById('resultado-acesso'), erro);
        }
      });
  });
  document.getElementById('link-openapi').addEventListener('click', function () {
    if (!tokenAtual()) { mostrarGate('Entre com o token para baixar a especificação OpenAPI.'); return; }
    baixarAutenticado('/api/v1/openapi.json', 'openapi.json')
      .catch(function (erro) { window.alert(erro.message); });
  });
  document.getElementById('link-docs').addEventListener('click', function () {
    if (!tokenAtual()) { mostrarGate('Entre com o token para ver a documentação da API.'); return; }
    baixarAutenticado('/api/v1/openapi.json', 'openapi.json')
      .catch(function (erro) { window.alert(erro.message); });
  });
  document.getElementById('botao-sair').addEventListener('click', function () {
    mostrarGate('Sessão encerrada nesta aba.');
  });
  if (tokenAtual()) {
    chamarApi('GET', '/api/v1/incidentes?limit=1')
      .then(function () { mostrarConteudo(); carregarIncidentes(); })
      .catch(function () { /* 401 já mostra o gate */ });
  }
})();
