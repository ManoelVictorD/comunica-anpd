# Matriz de camadas de testes — comunica-anpd (baseline A65, regra 36)

Auditoria quíntupla 14/12/2026. Todas as camadas da matriz canônica
(`matriz-camadas-testes.md`) consideradas: evidência automatizada, ou N/A
justificado por superfície inexistente (nunca por improbabilidade), ou GAP
nomeado com dono e prazo. Camada com GAP não é conformidade declarada.

| Camada | Estado | Evidência / motivo do N/A / GAP |
|---|---|---|
| Unidade | evidência | suíte em tests/adversarial.test.ts (+7 arquivos) rodando no CI |
| Componente | evidência | testes de componente/módulo na suíte do CI |
| Integração | evidência | testes de integração/fluxo na suíte do CI |
| Contrato/API | evidência | schema/validação de entrada testados na suíte |
| Sistema | evidência | fluxo completo exercitado pela suíte + demo publicada |
| E2E/UI | evidência | navegador real no CI (console silencioso A39/E2E) |
| Acessibilidade | GAP | aplicável sem evidência automatizada — dono Pôti, prazo 2026-12-21, re-verificação na auditoria seguinte (regra 23) |
| Visual/regressão | evidência | snapshot/screenshot na suíte |
| Performance | GAP | GAP nomeado (auditoria quíntupla 15/12/2026: evidência declarada sem artefato/teste localizável) — dono Pôti, prazo 2026-12-21, re-verificação na auditoria seguinte (regra 23) |
| Carga | GAP | GAP nomeado (auditoria quíntupla 15/12/2026: evidência declarada sem artefato/teste localizável) — dono Pôti, prazo 2026-12-21, re-verificação na auditoria seguinte (regra 23) |
| Estresse | GAP | GAP nomeado (auditoria quíntupla 15/12/2026: evidência declarada sem artefato/teste localizável) — dono Pôti, prazo 2026-12-21, re-verificação na auditoria seguinte (regra 23) |
| Soak | GAP | GAP nomeado (auditoria quíntupla 15/12/2026: evidência declarada sem artefato/teste localizável) — dono Pôti, prazo 2026-12-21, re-verificação na auditoria seguinte (regra 23) |
| Spike | GAP | GAP nomeado (auditoria quíntupla 15/12/2026: evidência declarada sem artefato/teste localizável) — dono Pôti, prazo 2026-12-21, re-verificação na auditoria seguinte (regra 23) |
| Segurança SAST | evidência | CodeQL/Semgrep bloqueante no CI (A3/A19) |
| Segurança DAST | evidência | OWASP ZAP baseline no CI (A43) |
| Segurança IAST | N/A | sem runtime instrumentável em produção (sem servidor hospedado próprio) |
| SCA | evidência | SCA + Dependabot + SBOM no CI (A2/A25) |
| Secret scan | evidência | Gitleaks + TruffleHog bloqueantes (A1/A42/A51) |
| Fuzz | evidência | fuzz de parsers/entradas no CI (A46) |
| Pentest | GAP | aplicável sem evidência automatizada — dono Pôti, prazo 2026-12-21, re-verificação na auditoria seguinte (regra 23) |
| Mutação | GAP | aplicável sem evidência automatizada — dono Pôti, prazo 2026-12-21, re-verificação na auditoria seguinte (regra 23) |
| Property-based | evidência | property-based na suíte |
| Snapshot | GAP | aplicável sem evidência automatizada — dono Pôti, prazo 2026-12-21, re-verificação na auditoria seguinte (regra 23) |
| Compatibilidade | GAP | GAP nomeado (auditoria quíntupla 15/12/2026: evidência declarada sem artefato/teste localizável) — dono Pôti, prazo 2026-12-21, re-verificação na auditoria seguinte (regra 23) |
| Dispositivo | GAP | aplicável sem evidência automatizada — dono Pôti, prazo 2026-12-21, re-verificação na auditoria seguinte (regra 23) |
| Responsivo | GAP | aplicável sem evidência automatizada — dono Pôti, prazo 2026-12-21, re-verificação na auditoria seguinte (regra 23) |
| Offline/PWA | GAP | aplicável sem evidência automatizada — dono Pôti, prazo 2026-12-21, re-verificação na auditoria seguinte (regra 23) |
| Migração/dados | GAP | aplicável sem evidência automatizada — dono Pôti, prazo 2026-12-21, re-verificação na auditoria seguinte (regra 23) |
| Backup/restore | GAP | GAP nomeado (auditoria quíntupla 15/12/2026: evidência declarada sem artefato/teste localizável) — dono Pôti, prazo 2026-12-21, re-verificação na auditoria seguinte (regra 23) |
| Caos/resiliência | evidência | timeout/retry/fail-closed testados (A10/A22) |
| Observabilidade | evidência | uptime/health/log sem PII (A11/A28) |
| Aceitação/UAT | evidência | critérios e demo no README; revisão do Manoel pós-publicação |
| Regressão | evidência | suíte completa a cada push/PR no CI |
| Smoke/sanidade | evidência | uptime/smoke pós-deploy (A28) |
| Exploratório | evidência | sessão exploratória da auditoria quíntupla 14/12/2026 (frentes 1–5, cético A54) |
| i18n | GAP | aplicável sem evidência automatizada — dono Pôti, prazo 2026-12-21, re-verificação na auditoria seguinte (regra 23) |
| Usabilidade | evidência | interface demo testável (regra 20) |
| Conformidade LGPD | evidência | THREAT-MODEL + minimização (B7/catálogo linha 29) |
| Firmware/HIL | N/A | sem firmware/hardware |

GAPs abertos nesta data: Acessibilidade, Pentest, Mutação, Snapshot, Dispositivo, Responsivo, Offline/PWA, Migração/dados, i18n.

Correção A65 (auditoria quíntupla 15/12/2026): rebaixadas de evidência/N/A para GAP nomeado (dono Pôti, prazo 2026-12-21) por falta de artefato localizável: Performance, Carga, Estresse, Soak, Spike, Compatibilidade, Backup/restore. GAP não é conformidade.

## Elevação onda 11 — piso v2.28, só não-visuais (16/12/2026, pausa de design 10:26)

Ferramenta real, nunca menção (A81/F70); threshold/budget = ratchet medido
(nunca abaixo do já alcançado); meta de subida: coverage linhas/funções ≥ 90,
branches ≥ 85; mutação ampliar a lista de mutantes dirigidos; budget apertar
a margem a cada passada. Axe/visual-regression/monolito de interface
**aguardam a pausa de design** (nenhuma mudança visual nesta onda).

- **Coverage com threshold bloqueante (A82)**: linhas 94.95 / funções 97.47 / branches 70.91 / statements 89.84 → threshold 94/97/70/89. Comando no CI de
  push: `npm run test:coverage` (Vitest v8) ou `coverage run -m pytest` +
  `coverage report` (Python, `fail_under` no `pyproject.toml`).
- **Mutação dirigida com break 100% (A83)**: 3 mutantes nomeados nos módulos
  críticos mortos pela suíte alvo; workflow agendado semanal + manual
  `.github/workflows/mutacao.yml` (actions por SHA + `actions.lock`),
  comando `npm run test:mutation` / `python3 scripts/mutation_check.py`.
  Score dirigido medido na elevação: 3/3 mortos (100%, break 100).
- **Performance budget (A86)**: 69994 bytes / load 1709ms medidos → budget 81517 bytes / 4709ms. Ferramenta
  `scripts/performance-budget.mjs` (Chrome headless sobre a UI servida
  localmente) + `scripts/performance-budget.json`; job
  `performance-budget` no CI reprova estouro de bytes ou de load.
- **Frescor de dados (A87)**: feriados computados por lei (sem dataset que vence) + guarda que exige feriados do ano corrente e dos 2 seguintes; monolito: `demo/demo.js` tem 973 linhas — extração aguarda a pausa de design (interface), nomeado aqui.
- **innerHTML seguro + monolito em src (A88/A89)**: guarda executável na
  suíte (`elevacao-guard`) reprova `innerHTML`/`outerHTML`/`document.write`/
  `dangerouslySetInnerHTML` e arquivo de código em `src` acima de 800 linhas.
  Nenhuma ocorrência dinâmica existia; a guarda trava a regressão.
- **Snapshot local (A90)**: elevação feita a partir do tarball/API do HEAD
  remoto da hora (parent do push = HEAD confirmado); snapshot velho nunca
  editado.


Correção auditoria quíntupla 17/12/2026 (frente D): monolito dividido —
`demo/demo.js` (974 linhas) virou `demo/demo-core.js` (629, núcleo puro) +
`demo/demo.js` (358, interface, re-exporta o núcleo; testes da demo
inalterados verdes); axe real `scripts/axe-check.mjs` (axe-core no
Chromium sobre a demo, critical/serious reprovam; moderate/minor achados
corrigidos: landmark da faixa e th de ações); regressão visual
`scripts/visual-regression.mjs --serve demo` (desktop/tablet/mobile, diff
contra `tests/visual-baselines/`); estados carregando/vazio/erro em
`tests/estados-ui.test.ts`. Screenshots olhados: sem sobreposição/corte.
