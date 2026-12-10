/**
 * Geração dos textos de comunicação.
 *
 * - Comunicação à ANPD: documento estruturado com os 12 itens do
 *   art. 6º, § 2º, da Resolução CD/ANPD nº 15/2024, pronto para ser
 *   transcrito no formulário eletrônico da ANPD (peticionamento no
 *   SEI). Esta ferramenta NÃO protocola nada: o envio é feito pelo
 *   encarregado, pelo canal oficial — o aviso está no rodapé do texto.
 * - Comunicação ao titular: modelo em linguagem simples (art. 9º),
 *   com o que aconteceu, quais dados, o que a pessoa pode fazer e o
 *   contato do encarregado.
 *
 * Os textos são montados por interpolação de campos validados — nunca
 * por concatenação de SQL ou execução de template de terceiros — e o
 * painel os exibe com textContent (sem innerHTML), para não haver
 * execução de marcação vinda dos campos.
 */
import type { Incidente } from './incidente.js';
import { rotuloCategoria, rotuloTipo } from './incidente.js';
import { calcularPrazo } from './prazo.js';

function linha(rotulo: string, valor: string | null | undefined): string {
  const texto = (valor ?? '').trim();
  return `${rotulo}: ${texto.length > 0 ? texto : '— não informado —'}`;
}

function formatarDataCivil(data: string): string {
  const [ano, mes, dia] = data.split('-');
  return `${dia}/${mes}/${ano}`;
}

export function gerarComunicacaoAnpd(inc: Incidente, hoje: string): string {
  const prazo = calcularPrazo({
    dataConhecimento: inc.dataConhecimento,
    pequenoPorte: inc.pequenoPorte,
    hoje,
  });
  const categorias = inc.categoriasDados.map(rotuloCategoria).join('; ');
  const partes: string[] = [];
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

export function gerarComunicacaoTitular(inc: Incidente): string {
  const categorias = inc.categoriasDados.map(rotuloCategoria).join('; ');
  const partes: string[] = [];
  partes.push(`Prezado(a) titular,`);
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
