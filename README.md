# comunica-anpd

Monta a comunicação de incidente de segurança à **ANPD** — campos obrigatórios, prazo em dias úteis, modelo de comunicação ao titular e registro de evidências com hash. Tudo local, sem enviar dado nenhum.

> **Base legal:** art. 48 da LGPD (Lei nº 13.709/2018) e o Regulamento de Comunicação de Incidente de Segurança, aprovado pela **Resolução CD/ANPD nº 15, de 24 de abril de 2024**. Em 2026 a ANPD já recebeu **971 avisos de incidente**, contra 395 em 2025.

## Captura de tela

![Captura de tela da interface do projeto](tests/visual-baselines/desktop.png)

## A dor

Uma empresa sofre um incidente de segurança e tem **3 dias úteis** para comunicar à ANPD — e não sabe o que a comunicação tem que conter nem quando o prazo vence. Perder o prazo agrava a sanção; comunicar incompleto não cumpre o art. 48. Este projeto resolve as três perguntas na primeira hora do incidente:

1. **Quando vence o prazo?** — calculadora de dias úteis com feriados nacionais (fixos e móveis, pela Páscoa), ponto facultativo e feriados extras.
2. **O que a comunicação tem que conter?** — checklist dos **12 itens do art. 6º, § 2º**, da Res. CD/ANPD nº 15/2024, com o que falta apontado item a item.
3. **O que enviar?** — texto da comunicação à ANPD e modelo ao titular em linguagem simples (art. 9º), prontos para copiar ou baixar.

## O que faz

- **API REST** (Fastify + TypeScript + SQLite) documentada em OpenAPI — `/docs`.
- **Painel web** que consome a API: formulário de incidente, calculadora de prazo, lista com o status do prazo, detalhe com checklist, comunicações, evidências e andamento.
- **Prazo em dias úteis** — 3 dias úteis (6 para agente de pequeno porte), com feriados nacionais, Corpus Christi como ponto facultativo (excluível) e feriados extras por parâmetro. O dia do conhecimento é o dia 0.
- **Avaliação de risco relevante** (art. 5º) — os seis fatores que tornam a comunicação obrigatória, com a justificativa registrada.
- **Registro de evidências com hash** — upload (PDF/PNG/JPEG/texto, máx. 5 MB), tipo conferido por magic bytes, SHA-256 guardado, arquivo armazenado pelo hash (o nome enviado nunca vira caminho).
- **Trilha de auditoria só de acréscimo, com cadeia de hash SHA-256** — qualquer alteração na trilha quebra a cadeia (`GET /api/v1/auditoria/verificar`). O registro do incidente deve ser mantido por pelo menos 5 anos.
- **Autenticação e autorização por papel** — toda rota com dado exige token Bearer de operador (`API_TOKENS`): `leitor` lê, `operador` escreve, `admin` vê auditoria/métricas. Sem token válido é 401, papel insuficiente é 403, força bruta é 429, e produção sem token **não sobe** (fail-closed).
- **Máquina de estados** — `rascunho → em_analise → comunicado_anpd → comunicado_titulares → encerrado`. A transição para `comunicado_anpd` exige o checklist completo.

## Como rodar

```bash
npm ci
npm run build
# Token do operador (um por pessoa/equipe; segredo com 32+ caracteres):
export API_TOKENS="ana-dpo:$(openssl rand -hex 32):admin,equipe:$(openssl rand -hex 32):operador"
npm start
# painel em http://127.0.0.1:3000 (cole o token na tela de acesso) — Docs em /docs
```

Sem `API_TOKENS`, o uso **local** (loopback, fora de produção) gera um token efêmero de admin impresso uma única vez no terminal ao subir — cole no painel. Em produção ou com `HOST` fora de loopback, sem `API_TOKENS` o processo não sobe.

Com Docker (o compose exige `API_TOKENS`, sem padrão):

```bash
export API_TOKENS="ana-dpo:$(openssl rand -hex 32):admin"
docker compose up --build
```

Desenvolvimento:

```bash
npm run dev
npm test
npm run lint
npm run typecheck
npm run openapi   # regenera openapi.json
npm run console-check  # verifica o console do painel (regra 24 / A39)
```

## Demonstração (GitHub Pages)

Sem instalar nada, dá para testar o painel na demonstração estática:

**https://manoelvictord.github.io/comunica-anpd/**

É a mesma identidade visual do painel local, mas sem backend: a calculadora de prazo roda no navegador e o incidente já vem preenchido com um exemplo fictício (empresa, encarregado e titulares inventados), com o checklist dos 12 itens, as comunicações geradas e a trilha de auditoria. Nada é enviado, nada é salvo — o formulário está desativado na demo. Para registrar um incidente de verdade, rode o projeto localmente (acima).

A lógica da demo é um porte fiel do `src/domain/` — os testes em `tests/demo.test.ts` comparam prazo, checklist e textos com o domínio real, data a data e texto a texto.

## API (v1)

| Método | Rota | O quê |
| ------ | ---- | ----- |
| GET | `/health` | Saúde do serviço (única rota pública, sem dado) |
| GET | `/api/v1/feriados?ano=2026` | Feriados nacionais do ano |
| POST | `/api/v1/prazo` | Calcula o prazo (3/6 dias úteis) e a complementação (20 dias úteis) |
| POST | `/api/v1/risco/avaliar` | Avalia o risco relevante (art. 5º) |
| POST | `/api/v1/incidentes` | Cria um incidente |
| GET | `/api/v1/incidentes` | Lista (filtro `status`, paginação) |
| GET | `/api/v1/incidentes/:id` | Detalhe, com o prazo atualizado |
| PATCH | `/api/v1/incidentes/:id` | Atualiza campos (recalcula o prazo se a data mudar) |
| POST | `/api/v1/incidentes/:id/transicao` | Avança a máquina de estados |
| GET | `/api/v1/incidentes/:id/checklist` | Checklist dos 12 itens |
| GET | `/api/v1/incidentes/:id/comunicacao-anpd` | Texto da comunicação à ANPD (`?formato=texto` baixa o .txt) |
| GET | `/api/v1/incidentes/:id/comunicacao-titular` | Modelo ao titular (`?formato=texto` baixa o .txt) |
| POST | `/api/v1/incidentes/:id/evidencias` | Registra evidência (multipart, campo `arquivo`) |
| GET | `/api/v1/incidentes/:id/evidencias` | Lista evidências (só metadados) |
| GET | `/api/v1/incidentes/:id/evidencias/:evidenciaId/download` | Baixa a evidência |
| GET | `/api/v1/auditoria` | Trilha de auditoria |
| GET | `/api/v1/auditoria/verificar` | Verifica a cadeia de hash da trilha (admin) |
| GET | `/api/v1/metricas` | Contagens operacionais e integridade da cadeia (admin) |

Toda rota acima (exceto `/health`) exige `Authorization: Bearer <token>`; escrita exige `operador` ou `admin`, auditoria/métricas exigem `admin`. A criação aceita `Idempotency-Key` opcional: retry do mesmo operador devolve o incidente já criado, sem duplicar prazo. Listagens são paginadas (`limit`/`offset`).

Exemplo — calcular o prazo:

```bash
curl -X POST http://127.0.0.1:3000/api/v1/prazo \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"dataConhecimento": "2026-12-23"}'
# {"dataConhecimento":"2026-12-23","diasUteis":3,"dataLimite":"2026-12-29",
#  "dataLimiteComplementacao":"2027-01-21","status":"dentro_do_prazo",...}
```

## Regras do prazo (para não errar)

- O prazo é de **3 dias úteis** contados do **conhecimento de que o incidente afetou dados pessoais** (não da ocorrência). Para **agente de pequeno porte**, 6 dias úteis.
- O dia do conhecimento é o dia 0: conhecido numa segunda, o limite é a quinta.
- A comunicação pode ser **complementada, de forma fundamentada, em até 20 dias úteis**.
- Se o prazo venceu, o **motivo da demora** vira item obrigatório do checklist.
- O envio à ANPD é feito pelo **encarregado** (ou representante com procuração) no formulário eletrônico oficial, por peticionamento no **SEI**. Esta ferramenta prepara o conteúdo — **não protocola nada**.

## Segurança

- **Autenticação Bearer + autorização por papel** em toda rota com dado (comparação em tempo constante, segredo só por ambiente, freio de força bruta, negação e leitura sensível na trilha de auditoria com a identidade — nunca o segredo). Trava anti DNS-rebinding (Host/Origin locais) além do token.
- Validação Zod de toda entrada; CNPJ com dígitos verificadores; sem caracteres de controle em texto livre.
- Headers de segurança (CSP restritiva por header, `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`) em todas as respostas.
- Rate limiting por IP (300/min global; 60/min criar; 20/min upload), timeout de 30 s, corpo JSON de 1 MB.
- Erros genéricos (código + requestId) — sem stack trace, caminho interno ou dado sensível na resposta.
- Upload validado por magic bytes, tamanho máximo, nome nunca usado como caminho; evidência guardada pelo SHA-256.
- Trilha de auditoria append-only com cadeia de hash; sem DELETE de incidente na API.
- CI bloqueante: Gitleaks (histórico completo), `npm audit --audit-level=high`, Semgrep + CodeQL (`security-extended`, SARIF), Trivy (filesystem + imagem), zizmor, verificação do `actions.lock`, OSSF Scorecard.
- Ver `SECURITY.md` (como reportar) e `THREAT-MODEL.md` (ameaças e mitigações).

## Limites honestos

- **Não protocola nada** — o envio ao SEI é do encarregado.
- **Não é parecer jurídico** — o checklist segue a Res. 15/2024, mas cada caso concreto precisa do encarregado e, se necessário, de advogado.
- **Feriados nacionais** — estaduais/municipais entram como dias extras na API.
- **Token é a fronteira** — guarde os segredos de `API_TOKENS` como senha (um por operador, rotação trocando o ambiente e reiniciando). Para exposição além da rede local, some HTTPS/reverse proxy; token em HTTP puro só em loopback/rede confiável.
- **Dados locais** — tudo fica no SQLite em `data/`. Faça backup: o registro deve ser mantido por pelo menos 5 anos.

## Próximos passos / Roadmap

- [ ] Importação de feriados estaduais/municipais por UF/município (base oficial).
- [ ] Geração da comunicação em PDF, com o mesmo texto do .txt.
- [ ] Lembrete do prazo (alerta quando faltar 1 dia útil) por e-mail local.
- [ ] Exportação do registro completo do incidente (JSON + evidências) para o processo interno.
- [ ] Modo multi-empresa (vários controladores) com separação por tenant e autorização por incidente.

## Licença

MIT — ver `LICENSE`.

## Canário de detecção (A49)

Este repositório tem um canário de detecção (tripwire) plantado: https://canarytokens.com/about/g7ihultzt2sd5m0n0uwabll4m/submit.aspx,

Se essa URL for acessada, um alerta é disparado para o mantenedor — é o alarme de que alguém está sondando o repositório. Não acesse a URL do canário.


Matriz de camadas de testes (baseline A65): [docs/MATRIZ-TESTES.md](docs/MATRIZ-TESTES.md).

## Como usar

```bash
npm ci --ignore-scripts
npm start
npm run dev
```

Testes: rode a suíte do repositório antes de qualquer mudança (comando no `package.json`/CI). Contribuição: veja `CONTRIBUTING.md`.
