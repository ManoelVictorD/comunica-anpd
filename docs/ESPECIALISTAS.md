# Especialistas por disciplina (A110) — comunica-anpd

Veredito da camada de especialistas (ESP-01–21) amarrado ao HEAD, com
referência → decisão → evidência. Análise de 17/12/2026 (grupo 2,
HEAD `4042b13ced`); correção aplicada na mesma data.

## Achado maior — ESP-11/12/13 (segurança ofensiva/defensiva, privacidade/LGPD)

- **Referência:** API com 18 endpoints que criava/listava/baixava
  incidentes e evidências sem nenhuma autenticação no código; quem
  alcançasse a porta lia comunicação de incidente alheia. Produto LGPD
  que vaza incidente destrói a tese. Baseline A55: localhost não é
  fronteira de confiança.
- **Decisão:** autenticação Bearer de operador obrigatória e
  fail-closed (`API_TOKENS="identidade:segredo:papel"`, segredo 32+,
  só por ambiente), autorização por papel com menor privilégio
  (leitor lê, operador escreve, admin vê auditoria/métricas),
  comparação em tempo constante, freio de força bruta (429), auditoria
  de acesso (negação e leitura sensível com identidade, nunca o
  segredo), painel com gate de token (`sessionStorage`, download
  autenticado por blob). Produção/fora de loopback sem token não sobe;
  loopback local gera token efêmero impresso uma vez. Autorização por
  incidente/tenant fica no roadmap multi-empresa — hoje a fronteira é
  papel + identidade auditada, coerente com o uso por uma empresa/DPO.
- **Evidência:** `src/auth.ts`, hook em `src/app.ts`,
  `tests/auth.test.ts` (401 em todos os endpoints sensíveis, 403 por
  papel, 429 de força bruta, fail-closed de boot, trilha sem segredo),
  docs atualizados (README, SECURITY.md, THREAT-MODEL.md,
  docs/architecture.md, docs/RUNBOOK.md).

## ESP-05/06 (back-end/API, dados)

- **Referência:** listagens sem paginação evidenciada; criação sem
  idempotência (duplo clique = dois incidentes, dois prazos).
- **Decisão:** paginação já existia (`limit`/`offset`, teto 100) —
  agora documentada no README e no OpenAPI; criação ganhou
  `Idempotency-Key` opcional persistente por operador (retry devolve
  o incidente já criado, 200, sem duplicar prazo).
- **Evidência:** tabela `idempotencia` em `src/db.ts`, rota em
  `src/routes/api.ts`, teste em `tests/auth.test.ts`.

## ESP-02/17 (arquitetura, código limpo)

- **Referência:** `src/routes/api.ts` ~760 linhas; `demo-core.js`
  duplicando lógica demo×produto (risco de divergência do prazo).
- **Decisão:** autenticação extraída para módulo próprio
  (`src/auth.ts`, responsabilidade única); `api.ts` segue abaixo do
  teto de 800 linhas guardado por teste. A duplicação demo×domínio é
  vigiada por `tests/demo.test.ts` (prazo/checklist/textos comparados
  data a data e texto a texto) — divergência reprova no CI; núcleo
  compartilhado fica como evolução nomeada, sem risco silencioso.
- **Evidência:** `tests/elevacao-guard.test.ts` (teto de linhas),
  `tests/demo.test.ts`.

## ESP-20 (observabilidade/incidente)

- **Referência:** health existe; sem métricas/runbook para serviço que
  guarda evidência com hash.
- **Decisão:** `GET /api/v1/metricas` (admin: contagens, uptime,
  integridade da cadeia, sem dado de incidente) + `docs/RUNBOOK.md`
  (subir, saúde, prazo vencendo, rotação/revogação de token, backup
  5 anos, resposta a incidente).
- **Evidência:** rota em `src/routes/api.ts`, testes 401/403/200 em
  `tests/auth.test.ts`.

## Demais departamentos

ESP-01/03/04/07–10/14–16/18/19/21: sem achado bloqueante nesta
passada (vereditos P/– na análise do grupo 2); identidade visual
"papel oficial" preservada no gate de acesso do painel, estados de
erro/vazio/carregando mantidos e exercitados pela suíte.
