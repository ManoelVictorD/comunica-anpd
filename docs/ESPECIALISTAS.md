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

## Vereditos por departamento (ESP-01–21, HEAD da correção)

| Departamento | Veredito | Evidência |
| --- | --- | --- |
| ESP-01 Produto/requisitos | PASSA | Dor LGPD art. 48, checklist Res. 15/2024, limites honestos no README/painel |
| ESP-02 Arquitetura | PASSA | Módulos por responsabilidade (domain/auth/routes/db), auth extraída em `src/auth.ts` |
| ESP-03 UX/UI/design system | PASSA | Identidade "papel oficial" preservada no gate; QA visual 1440/768/390 sem overflow |
| ESP-04 Front-end | PASSA | Painel sem dependência externa, textContent, download autenticado por blob |
| ESP-05 Back-end/API | PASSA | Auth Bearer + papéis, paginação, Idempotency-Key, OpenAPI com bearerAuth |
| ESP-06 Dados/BI | PASSA | SQLite parametrizado, trilha append-only com cadeia de hash, retenção 5 anos |
| ESP-07 Mobile | N/A | Sem app mobile — superfície inexistente; painel responsivo cobre o uso |
| ESP-08 Desktop | N/A | Sem app desktop — superfície inexistente |
| ESP-09 IoT/embarcado | N/A | Sem hardware/firmware — superfície inexistente |
| ESP-10 Cloud/DevOps/SRE | PASSA | Docker digest fixado, compose fail-closed sem token, CI bloqueante |
| ESP-11 Segurança ofensiva | PASSA | 401/403/429 por endpoint provados em `tests/auth.test.ts`; anti DNS-rebinding |
| ESP-12 Segurança defensiva/AppSec | PASSA | Zod, CSP sem unsafe-inline, magic bytes, scrypt com sal por credencial, freio de força bruta |
| ESP-13 Privacidade/LGPD/governança IA | PASSA | Minimização, auditoria de acesso com identidade, sem envio externo |
| ESP-14 QA todas as camadas | PASSA | 129 testes, cobertura acima do piso, adversário, fuzz, mutação no CI | resolução ESP-14 2026-12-21: 16 linhas GAP da MATRIZ-TESTES fechadas (10 teste novo no CI, 4 evidência existente citada, 2 N/A por superfície); matriz sem GAP.
| ESP-15 Performance | PASSA | Orçamento de performance no CI, payload/timeout limitados |
| ESP-16 Acessibilidade | PASSA | Axe no CI, labels/foco, gate com label e erro visível |
| ESP-17 Código limpo | PASSA | Lint/typecheck bloqueantes, monolito ≤800 linhas guardado por teste |
| ESP-18 Documentação/DX | PASSA | README/SECURITY/THREAT-MODEL/architecture/RUNBOOK/.env.example vivos |
| ESP-19 Release/supply chain | PASSA | Actions por SHA, Gitleaks, Semgrep, CodeQL, Trivy, Scorecard, SBOM |
| ESP-20 Observabilidade/incidente | PASSA | /health público sem dado, /api/v1/metricas admin, docs/RUNBOOK.md |
| ESP-21 Dados/ML/IA | N/A | Sem ML/IA no produto — superfície inexistente |

## Varredura semanal 2026-12-21 — AUD-03/AUD-06 (HEAD `7881e6a7f5c8`)

- **Referência:** mecânica semanal 06:41 reprovou AUD-03 e AUD-06 com
  artefato presente, mas evidência amarrada a HEAD anterior ao push da
  frente 05:30; snapshot local atrás do remoto. Snapshot sincronizado
  para `7881e6a7f5c8` antes da passada.
- **Decisão:** exercer de verdade, não carimbar. AUD-03: percurso do
  usuário nos 3 viewports (390/768/1440) com toque, foco de teclado,
  estados e screenshots olhados. AUD-06: sondas adversárias próprias
  contra o servidor real (validação, authz por papel, injeção,
  traversal, mass assignment, paginação, idempotência, headers;
  SSRF sem superfície de URL do usuário).
- **Evidência:** defeitos reais corrigidos na raiz — alvos de toque
  abaixo do mínimo (checkbox 16–18px, links do topo 22px) viraram
  24px/44px; coerção silenciosa de tipo e remoção de campo extra pelo
  ajv padrão do Fastify desligadas (400 agora); `dataConhecimento`
  futura recusada (400). Regressão em
  `tests/regressao-aud06-validacao-2026-12-21.test.ts`, suíte 147/147,
  vereditos em `docs/AUDITORIA-ESPECIALIZADA.md`.

## 2026-12-22 frente G (ESP-19 release/supply chain + ESP-17 higiene)

- SECURITY.md: tabela de versões suportadas coerente com a versão real
  (1.0.0, tag v1.0.0), canal de reporte e prazo de resposta conferidos, política
  de release imutável registrada (tag nunca reescrita, correção em
  versão nova, SBOM + SHA256SUMS + atestação de proveniência).
- release.yml: removido o fallback com sobrescrita de artefato
  publicado; release existente faz o workflow falhar.
- ESP-17: gate Knip 6.57.0 no CI (npm run knip apos npm ci e lint), knip.json com entry de scripts, testes, fuzz, demo e painel; baseline 2026-12-22 achou 9 exports mortos (errorHandler sem nenhum uso removido, pois o handler vigente e o inline em src/routes/api.ts; 8 exports sem uso externo viraram internos); excecoes nomeadas: eslint e tsx sao ferramentas de CLI sem import no codigo.

## Passada ESP-08 a ESP-14 de 2026-12-26 (baseline A179)

Revisão por tipo de mudança (ESP-12, SSDF PW.7): regra de prazo,
checklist ou modelo de comunicação pede leitura humana contra a
Resolução CD/ANPD nº 15/2024 e teste de domínio; rota ou autenticação
pede leitura da diferença e teste adversarial; dependência pede
auditoria e dependency-review. Automatizado no CI deste repo:
eslint, knip, typecheck, cobertura vitest, Semgrep, CodeQL, gitleaks,
Trivy, scorecard, ZAP e SBOM CycloneDX. Triagem desta passada:
orçamento de erro sem consequência declarada, corrigido; CORS da API
sem teste, criado; registro do art. 37 sem nomear SQLite, evidências
e papéis de token, criado no PRIVACY.md.

Vereditos: ESP-08 N/A, serviço web Fastify, sem desktop Electron.
ESP-09 N/A, sem firmware nem dispositivo. ESP-10 PASSA, consequência
em docs/SLO.md. ESP-11 PASSA, teste de CORS novo. ESP-12 PASSA,
decisão acima. ESP-13 PASSA, registro no PRIVACY.md. ESP-14 PASSA,
teste de transição do incidente cobrindo 8 de 8 transições válidas.
