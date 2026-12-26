# SLO e recuperação — comunica-anpd

- **Objetivo:** demonstração/serviço disponível e íntegro; orçamento
  de erro mensal de 1% das verificações de uptime (quando há uptime).
- **Detecção:** workflow de uptime/console do CI; falha abre alerta e
  só fecha com recuperação verificada, nunca por silêncio.
- **Recuperação:** rollback pela release anterior (docs/ROLLBACK.md);
  dado local do usuário não é tocado pela recuperação.
- **Revisão:** SLO e orçamento revistos a cada rotação de especialistas.

## Orçamento de erro com consequência (ESP-10, 2026-12-26)

Quem usa este serviço está no meio de um incidente e contra o prazo
da ANPD, então o SLO é sobre a API responder quando a comunicação
precisa sair: 99,5% das sondas de saúde da instância do operador em
janela móvel de 30 dias e cálculo de prazo sempre com a tabela de
feriados vigente. Orçamento: 0,5% das sondas da janela. Estourado,
param funcionalidades novas e mudanças de modelo de comunicação:
só entra correção urgente nomeada pelo mantenedor (prazo calculado
errado, comunicação que não gera, evidência que não grava) e
correção de segurança, até a janela recuperar por sete dias. O
mantenedor declara o estouro e a retomada no documento de
incidente. Prazo legal calculado errado não consome orçamento:
é incidente, porque pode fazer o controlador perder o prazo.
