# Arquitetura — comunica-anpd

## Visão geral

API REST + painel web, tudo local, sem dependência externa em runtime.
Um único processo Node serve a API e o painel; a persistência é SQLite
(`better-sqlite3`) em `data/`. Nada é enviado para fora: a ferramenta
**prepara** a comunicação à ANPD — o protocolo no SEI é do encarregado.

```
┌──────────────┐   HTTP    ┌──────────────────────────────┐
│  Painel web  │ ◄───────► │  Fastify (Node 24, TS)       │
│  (HTML+JS,   │           │  ├─ routes/api.ts (v1)       │
│   sem asset  │           │  ├─ domain/ (regras)         │
│   externo)   │           │  ├─ db.ts (SQLite + audit)   │
└──────────────┘           │  └─ schemas.ts (Zod)         │
                           └──────────────┬───────────────┘
                                          │ SQL parametrizado
                                   ┌──────┴──────┐
                                   │  SQLite     │
                                   │  data/*.db  │
                                   └─────────────┘
```

## Módulos

| Módulo | Responsabilidade |
| ------ | ---------------- |
| `src/domain/feriados.ts` | Feriados nacionais (fixos + móveis pela Páscoa — Computus), parse de data civil, "hoje" em Brasília. Puro, sem I/O. |
| `src/domain/prazo.ts` | Soma de dias úteis e cálculo do prazo (3/6 dias úteis + complementação de 20), status e dias restantes. Puro. |
| `src/domain/risco.ts` | Avaliação do risco relevante (art. 5º da Res. CD/ANPD nº 15/2024): seis fatores, justificativa. Puro. |
| `src/domain/incidente.ts` | Tipos, categorias de dados, máquina de estados e checklist dos 12 itens (art. 6º, § 2º). Puro. |
| `src/domain/comunicacao.ts` | Geração dos textos (ANPD e titular). Interpolação de campos validados; sem template de terceiros. |
| `src/db.ts` | SQLite: incidentes, evidências (só metadados) e auditoria append-only com cadeia de hash SHA-256. Transações atômicas. |
| `src/schemas.ts` | Validação Zod de toda entrada (A9): tipos, tamanhos, caracteres de controle, CNPJ com dígitos verificadores. |
| `src/routes/api.ts` | Rotas v1, rate limiting por rota, upload com magic bytes, erros genéricos. |
| `src/app.ts` | Montagem: helmet (CSP por header), rate limit global, multipart, Swagger, painel estático. |
| `src/panel/` | Painel web (HTML/CSS/JS vanilla, sem dependência externa; renderização só com `textContent`). |

## Decisões (ADRs)

1. **SQLite local, não Postgres.** O projeto é de uso local por empresa/DPO,
   sem multiusuário e sem nuvem. SQLite com WAL basta, zera custo e
   dependência de rede; o backup é copiar `data/`.
2. **Feriados calculados, não listados à mão.** Os móveis (Carnaval,
   Sexta-feira Santa, Corpus Christi) vêm da Páscoa pelo Computus — vale
   para qualquer ano, sem tabela para manter. Os fixos seguem as leis
   citadas em `feriados.ts`.
3. **Corpus Christi como ponto facultativo.** Não é feriado por lei; entra
   marcado e pode ser excluído pela API (`feriadosExcluidos`). Decisão
   documentada, não silenciosa.
4. **Dia do conhecimento = dia 0.** "3 dias úteis contados do conhecimento":
   conhecido numa segunda, o limite é a quinta. Documentado no README e
   coberto por teste.
5. **Trilha de auditoria com cadeia de hash.** Cada linha carrega o SHA-256
   da anterior. Sem UPDATE/DELETE: alterar a trilha quebra a cadeia e o
   endpoint `/auditoria/verificar` detecta.
6. **Evidência guardada pelo SHA-256.** O nome enviado nunca vira caminho
   (B11); o download usa nome sanitizado. O hash é a identidade do arquivo
   e a prova de integridade ao mesmo tempo.
7. **Autenticação Bearer de operador, fail-closed (17/12/2026).** A v1
   nasceu sem auth ("atrás de proxy"); a análise de especialistas
   (ESP-11/12/13) provou que quem alcançasse a porta lia comunicação de
   incidente alheia — inaceitável num produto LGPD, e localhost não é
   fronteira (A55). Correção: tokens por ambiente (`API_TOKENS`,
   `identidade:segredo:papel`), papéis leitor/operador/admin, comparação
   em tempo constante, freio de força bruta, auditoria de acesso.
   Produção/fora de loopback sem token não sobe; loopback local gera
   token efêmero impresso uma vez. Sem sessão/cookie (Bearer não tem
   CSRF), sem segredo no repo, painel guarda o token só em
   `sessionStorage`.
8. **Sem exclusão de incidente na API.** O registro deve ser mantido por
   pelo menos 5 anos (Res. 15/2024). Apagar é decisão do operador do
   servidor, com backup antes.
9. **Painel sem dependência externa.** Nenhum CDN, nenhuma fonte externa:
   zero SRI para gerenciar, zero vazamento de telemetria, console silencioso
   por construção.

## Fluxo principal

0. O operador entra com o token (painel) ou manda `Authorization: Bearer`
   (API). Sem identidade válida, nenhuma rota com dado responde.
1. O DPO registra o incidente (formulário ou `POST /api/v1/incidentes`,
   com `Idempotency-Key` opcional contra retry duplicado).
   O servidor calcula o prazo e devolve o protocolo interno (`INC-AAAA-NNNN`).
2. O DPO completa os campos; o checklist mostra o que falta dos 12 itens.
3. Com o checklist completo, a transição para `comunicado_anpd` é liberada;
   o texto da comunicação é gerado (JSON ou .txt) e o DPO protocola no SEI.
4. O modelo ao titular é gerado em linguagem simples (art. 9º) e enviado
   pelos canais da empresa; a transição para `comunicado_titulares` registra.
5. Evidências são registradas com hash durante todo o fluxo; tudo fica na
   trilha de auditoria, verificável por cadeia de hash.

## Segurança (resumo — ver THREAT-MODEL.md)

Auth Bearer + papéis fail-closed; Zod em toda entrada; CSP por header sem `unsafe-inline`; rate limiting;
timeout e limite de payload; erros genéricos; upload por magic bytes;
SQLite parametrizado; Gitleaks + audit + Semgrep + CodeQL + Trivy + zizmor
+ actions.lock no CI; console do painel totalmente silencioso (A39).

## Testes

Vitest, suíte em `tests/`: feriados (Páscoa/feriados conhecidos), prazo
(12 casos, incluindo Natal e Corpus Christi), risco (matriz do art. 5º),
incidentes (CRUD, validação, máquina de estados, checklist), comunicação
(12 itens no texto, .txt, modelo ao titular), evidências (hash, tipo por
magic bytes, download) e adversário (XSS, SQLi, traversal, payload gigante,
rate limiting, erro sem vazamento) e autenticação (`auth.test.ts`: 401/403
por endpoint, força bruta, fail-closed, auditoria de acesso).
