# Privacidade — comunica-anpd

- **Telemetria de terceiros: nenhuma.** Sem analytics, pixel ou fonte
  externa rastreável na demonstração.
- **Dado local fica local.** O que a interface guarda no navegador
  (localStorage/IndexedDB, quando usa) serve só ao funcionamento no
  próprio dispositivo, com expiração e caminho de apagar/exportar na
  própria interface quando há dado do usuário.
- **Minimização:** só o campo necessário à tarefa; nada de CPF, senha
  ou dado sensível em log, URL ou armazenamento em claro.
- **Base legal e finalidade:** execução da tarefa pedida pelo usuário;
  nenhum compartilhamento com terceiros além do serviço que o próprio
  usuário configurar explicitamente.
- **Direitos:** apagar os dados locais do navegador encerra o
  tratamento local; dúvidas pelo canal do SECURITY.md.

## Registro das operações de tratamento (art. 37 da LGPD, 2026-12-26)

Controlador: a organização que instala o comunica-anpd e registra o
próprio incidente. Operações: guardar o registro do incidente
(título, descrição, causa, categorias de dados afetados, quantidades
e prazos), as evidências anexadas e a trilha de auditoria, em SQLite
no diretório de dados da instalação. Finalidade: montar a
comunicação à ANPD e aos titulares e provar o que foi feito. Base
legal: cumprimento de obrigação legal, o art. 48 da LGPD e a
Resolução CD/ANPD nº 15/2024. Compartilhamento: nenhum automático; a
comunicação só sai quando o operador envia o texto gerado pelos
canais oficiais. Acesso: tokens de API por papel (admin, operador,
leitor), sem cadastro de titular no sistema. Retenção: enquanto durar
a obrigação de provar a comunicação, sob controle do operador, que
apaga o diretório de dados para encerrar. O autor do projeto não
recebe dado algum: não há telemetria nem servidor central.
