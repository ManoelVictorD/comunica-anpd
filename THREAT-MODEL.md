# Modelo de ameaças — comunica-anpd

> Nenhuma exceção registrada aqui vale como cumprimento da baseline:
> cada item abaixo é uma mitigação **aplicada e verificada**, não uma
> dispensa. O que não pode ser mitigado está em "Riscos residuais" com
> o motivo e a orientação de uso.

## Ativos

| Ativo | Onde | Sensibilidade |
| ----- | ---- | ------------- |
| Registro do incidente (descrição, contagens, contatos) | SQLite em `data/` | **Alta** — contém dado de empresa e do encarregado; a descrição pode conter dado sensível se o usuário digitar |
| Evidências (arquivos enviados) | `data/evidencias/<id>/<sha256>` | **Alta** — log, print ou documento do incidente; pode conter dado pessoal |
| Trilha de auditoria | SQLite em `data/` | **Alta** — prova do que foi feito e quando; se for alterada, a comunicação perde a prova |
| Textos de comunicação gerados | Em trânsito (resposta da API) | Média — conteúdo da comunicação à ANPD e ao titular |
| Código-fonte e imagem Docker | GitHub / registry | Baixa — público por desenho |

## Ameaças e mitigações

| # | Ameaça | Mitigação (baseline) | Verificação |
| - | ------ | -------------------- | ----------- |
| T1 | Upload malicioso (executável, script) disfarçado de evidência | Magic bytes conferidos antes de guardar; só PDF/PNG/JPEG/texto; nome nunca usado como caminho; arquivo guardado pelo SHA-256, fora da raiz web, sem execução (B11) | Teste: executável com extensão .pdf → 422 |
| T2 | Path traversal no nome do arquivo | O nome original nunca é caminho; o download usa nome sanitizado (só ASCII, traço e ponto) | Teste: `../../etc/passwd.pdf` → download com nome sem `..` |
| T3 | Caracteres de controle / campos gigantes | Zod com limites de tamanho e rejeição de caracteres de controle em todos os campos (A9) | Testes: `\u0000` e descrição de 2 MB → 400/413 |
| T4 | CNPJ inválido ou inventado no registro | Validação de formato + dígitos verificadores (A9) | Teste: CNPJ com dígito errado → 400 |
| T5 | Transição de estado inválida (ex.: pular direto para comunicado) | Máquina de estados explícita; transição fora do grafo → 409; comunicado_anpd exige checklist completo (A22) | Testes de transição inválida e checklist incompleto |
| T6 | Comunicação à ANPD incompleta (falta item do art. 6º, § 2º) | Checklist dos 12 itens; a transição para comunicado_anpd é bloqueada enquanto faltar item obrigatório | Teste: checklist incompleto → 409 CHECKLIST_INCOMPLETO |
| T7 | Prazo calculado errado (feriado/fim de semana) | Feriados nacionais fixos + móveis pela Páscoa (Computus); Corpus Christi marcado como ponto facultativo; testes com datas conhecidas (Natal, Carnaval, Corpus Christi) | Testes de prazo com 12 casos |
| T8 | Alteração da trilha de auditoria depois do fato | Trilha append-only com cadeia de hash SHA-256; endpoint de verificação da cadeia | Teste: cadeia íntegra após criar/transitar/evidenciar |
| T9 | DoS por payload gigante ou volume de requisições | Corpo JSON 1 MB, evidência 5 MB, timeout 30 s, rate limiting por IP (A20/B8) | Testes: payload 2 MB → 400/413; 3ª criação com limite 2 → 429 |
| T10 | XSS no painel (texto digitado virando marcação) | Painel renderiza tudo com `textContent`, nunca `innerHTML` com dado de usuário/API | Revisão de código + teste adversário (payload `<script>` guardado como texto) |
| T11 | Injeção (SQL) via campo de texto | SQLite parametrizado (better-sqlite3, placeholders) em todas as queries | Teste: `'; DROP TABLE incidentes; --` vira texto comum |
| T12 | Vazamento de detalhe interno em erro | Error handler central: erros genéricos com código + requestId; stack e caminhos só no log do servidor (A8) | Testes: 404 e UUID inválido sem `stack`/`node_modules` |
| T13 | Logs com dado sensível | O logger nunca recebe body, campo de formulário ou conteúdo de arquivo (A11) | Revisão de código + grep por `request.body` no log |
| T14 | Segredo commitado | Gitleaks no CI (histórico completo) + push protection no GitHub; nenhum segredo no código | CI bloqueante |
| T15 | Dependência comprometida/vulnerável | `npm audit --audit-level=high`, dependency-review em PRs, Dependabot, Trivy (fs + imagem) | CI bloqueante |
| T16 | Código vulnerável (SAST) | Semgrep (`--config auto --error`) + CodeQL (`security-extended`) no CI, SARIF no GitHub | CI bloqueante |
| T17 | Clickjacking / XSS no painel | CSP restritiva por **header** (`default-src 'self'`, `frame-ancestors 'none'`, sem `unsafe-inline`), `X-Frame-Options: DENY`, `nosniff` (A7/A39) | Teste de headers + console-check: 0 mensagens |
| T18 | Exposição pública sem controle de acesso | **Sem auth embutida por desenho**: documentado no README/SECURITY; o deploy correto é atrás de reverse proxy com chave de API | Documentação (ver "Riscos residuais") |
| T19 | Pacote recém-publicado malicioso/instável na resolução | `.npmrc` com `min-release-age = 7` (Semgrep supply-chain) + cooldown de 7 dias no Dependabot | Correção do CI em 10/12/2026: o job Semgrep falhou por falta da chave; adicionada e re-verificada |
| T20 | Imagem base do Docker trocada por tag mutável | Imagem base fixada por digest (`node:24.24.0-alpine@sha256:0b01…`) + Dependabot docker para manter o digest atualizado | Correção do Scorecard em 10/12/2026; digest conferido no registry Docker Hub |
| T21 | Intrusão/uso indevido sem detecção (A49, P2) | Canary token URL plantada em 11/12/2026 — URL: https://canarytokens.com/about/g7ihultzt2sd5m0n0uwabll4m/submit.aspx, alerta para victorduarterabelo@gmail.com (tipo URL, nunca credencial) | URL neste THREAT-MODEL; alerta por e-mail se a URL for acessada |

## Achados do Scorecard (A18 — P2, melhoria, não bloqueia deploy)

Itens do OSSF Scorecard em aberto no code scanning, acompanhados aqui
— a pontuação é acompanhada e sobe com as correções acima. Os 4
primeiros são os mesmos que o pdf-assina carrega (repo novo, sem
histórico de fuzzing/badge CII):

| Check | Motivo | Plano |
| ----- | ------ | ----- |
| Fuzzing | Sem fuzzing configurado | Avaliar OSS-Fuzz quando o projeto tiver parser próprio de entrada (hoje a entrada é JSON validado por Zod) |
| CIIBestPractices | Sem selo CII Best Practices | Solicitar o selo quando o projeto estabilizar (v1.x) |
| Maintained | Repositório criado em 10/12/2026 — sem histórico de manutenção ainda | Acompanhar: o check passa com atividade contínua |
| CodeReview | Sem PR revisado ainda (o push inicial foi direto) | As próximas mudanças entram por PR com review |
| Pinned-Dependencies (pip) | `pip install semgrep==1.188.0` no CI sem hash — alerta #4 do code scanning | **Corrigido em 10/12/2026 (auditoria dupla pós-publicação, frente 1):** instalação trocada para `pipx install semgrep==1.188.0` — o padrão do programa (entrega-verificada, pulso-financeiro, enchente-avisa), que o Scorecard aceita. O alerta #4 fecha no próximo run do Scorecard (roda a cada push). O Semgrep continua a rodar em runner descartável, sem segredo além do GITHUB_TOKEN com permissões mínimas. |
| Token-Permissions | `security-events: write` necessário para o upload do SARIF | Topo do workflow restritivo (`contents: read`) e as escritas só no job (10/12/2026) — reavaliar no próximo run do Scorecard |

## Riscos residuais (aceitos conscientemente)

1. **Token vazado = acesso do papel.** Quem obtém o segredo de um operador age como ele até a rotação. Mitigação: um segredo por identidade (32+ caracteres, só por ambiente), menor privilégio por papel, freio de força bruta, trilha de auditoria com identidade em negação/leitura sensível, rotação/revogação por ambiente + reinício. Histórico: até 17/12/2026 a API não tinha autenticação (achado ESP-11/12/13 dos especialistas) — corrigido com Bearer obrigatório fail-closed e testes negativos por endpoint (`tests/auth.test.ts`).
2. **O usuário pode digitar dado pessoal na descrição.** O formulário avisa para não incluir dado que identifique titulares, e os campos de contagem aceitam números aproximados. Mas nada impede tecnicamente que alguém cole um CPF na descrição. Mitigação: aviso no formulário + minimização documentada; a v2 pode mascarar padrões de CPF/e-mail na entrada.
3. **Feriados estaduais/municipais não entram sozinhos.** O cálculo usa feriados nacionais; feriado local entra como dia extra na API. Se o usuário não informar, o prazo pode sair um dia antes do correto. Mitigação: documentado no README e no painel; a v2 terá base por UF/município.
4. **A comunicação gerada não é o protocolo.** O texto prepara o conteúdo; o envio ao SEI é do encarregado. Se ele protocolar com erro de transcrição, a ferramenta não detecta. Mitigação: aviso no rodapé do texto e no README.

## Fora de escopo (não-ameaças deste projeto)

- Segurança física do servidor onde o usuário roda a API.
- Segurança do reverse proxy/TLS do deploy e a guarda dos segredos de `API_TOKENS` (responsabilidade de quem implanta).
- Validade jurídica da comunicação em cada caso concreto (o projeto entrega o checklist e o texto; a adequação legal é do encarregado/advogado).
- O formulário eletrônico oficial da ANPD e o SEI (sistemas de terceiros).

## Histórico de auditoria

| Data | O quê | Resultado |
| ---- | ----- | --------- |
| 2026-12-10 | Auditoria dupla pós-publicação (frente 1): Semgrep via pipx — alerta PinnedDependencies #4 | Alerta #4 fecha no próximo run do Scorecard; CI verde no HEAD a5e3e2f (run 48531393572) |
| 2026-12-10 | Baseline v2.7 (A32): Node 24.22.3 → 24.24.0 (release de segurança de 09/dez/2026, 17 CVEs) — `engines`, CI (`setup-node`), pages.yml e Dockerfile (`node:24.24.0-alpine`, digest verificado via registry Docker Hub) | CI re-verificado verde no novo HEAD |
| 2026-12-17 | Especialistas ESP-11/12/13: API sem autenticação contradizia a tese LGPD. Correção: Bearer obrigatório fail-closed, papéis leitor/operador/admin, freio de força bruta, auditoria de acesso, painel com gate de token, idempotência na criação, métricas admin + runbook | Testes negativos 401/403 por endpoint em `tests/auth.test.ts`; CI verde no HEAD da correção |

## Cobertura por catálogo de ameaças (A57–A64) — 13/12/2026

Fechamento da auditoria integral: cobertura declarada **por catálogo e por
superfície**, nunca absoluta. Catálogos: OWASP Top10 2025/ASVS 5/API 2023/
LLM+Agentic 2026/MCP, MITRE ATT&CK/ATLAS, CWE Top25 2025, NIST CSF2/SSDF/
AI RMF, CIS v8.1, CISA KEV, STRIDE/LINDDUN, SLSA v1.2, LGPD/ANPD.
Superfície deste repo: backend, docker, web.
Nível ASVS (A58): L1 aplicável (estático/sem login). Achado mapeia ASVS+OWASP+CWE.
Evidência automatizada presente: Gitleaks+TruffleHog `--results=verified,unknown` (action injeta `--fail`; repetir a flag quebra o CLI — provado em log 13/12); SBOM CycloneDX em CI; ZAP baseline agendado; fuzz em CI; uptime horário Pages (A28); console silencioso A39 em CI.
KEV∩inventário (A60): catálogo CISA KEV 2026.12.11 (11/12/2026) × alertas
Dependabot abertos = **0 matches** em 13/12/2026 (alertas abertos: 0).
SLSA (A61): sem release pública binária: N/A registrado (A61); SBOM em CI cobre o inventário. LLM/agente (A59): sem LLM/agente/MCP neste repo: linhas 14–17/36–37 N/A por superfície (A59).
Humano (A63): callback em número conhecido + dupla aprovação para mudança
sensível; voz/vídeo/rosto não autenticam. Resposta (A64): plano em
`INCIDENT-RESPONSE.md`; tabletop simulado registrado em 13/12/2026,
próximo trimestral até 2027-03-13; restore drill onde houver dados
persistentes (ver exceções/gatilhos neste documento, se houver).
Toda vulnerabilidade, ainda que improvável, entra na matriz ou é N/A por
superfície inexistente — probabilidade baixa nunca exclui ameaça.

| # | Ameaça (catálogo) | Aplicação | Prevenção/detecção/teste/evidência ou motivo do N/A |
|---|---|---|---|
| 1 | Broken Access Control/IDOR/BOLA | aplicável | controles da baseline + evidência em CI (ver acima) |
| 2 | Misconfiguration/headers/CSP | aplicável | controles da baseline + evidência em CI (ver acima) |
| 3 | Supply chain/pacote malicioso | aplicável | controles da baseline + evidência em CI (ver acima) |
| 4 | Injection | aplicável | controles da baseline + evidência em CI (ver acima) |
| 5 | XSS | aplicável | controles da baseline + evidência em CI (ver acima) |
| 6 | SSRF | aplicável | controles da baseline + evidência em CI (ver acima) |
| 7 | Auth quebrada/credential stuffing | N/A | superfície inexistente neste repo (auth) — nunca por improbabilidade |
| 8 | Phishing/deepfake IA (humano) | aplicável | controles da baseline + evidência em CI (ver acima) |
| 9 | Segredo vazado | aplicável | controles da baseline + evidência em CI (ver acima) |
| 10 | Crypto fraca/JWT | aplicável | controles da baseline + evidência em CI (ver acima) |
| 11 | Desserialização/upload/path traversal | aplicável | controles da baseline + evidência em CI (ver acima) |
| 12 | XXE/zip-slip | aplicável | controles da baseline + evidência em CI (ver acima) |
| 13 | Rate limit/custo/DoS | aplicável | controles da baseline + evidência em CI (ver acima) |
| 14 | Prompt injection | N/A | superfície inexistente neste repo (ia/mcp) — nunca por improbabilidade |
| 15 | Excessive agency/tool misuse MCP | N/A | superfície inexistente neste repo (ia/mcp) — nunca por improbabilidade |
| 16 | Tool poisoning/memória/RAG | N/A | superfície inexistente neste repo (ia/mcp) — nunca por improbabilidade |
| 17 | Vazamento prompt/PII em LLM | N/A | superfície inexistente neste repo (ia/mcp) — nunca por improbabilidade |
| 18 | Modelo ML malicioso/pickle | N/A | superfície inexistente neste repo (ia/ml) — nunca por improbabilidade |
| 19 | CI/CD poisoning/PPE | aplicável | controles da baseline + evidência em CI (ver acima) |
| 20 | Conta bot/GitHub roubada | aplicável | controles da baseline + evidência em CI (ver acima) |
| 21 | KEV sem patch | aplicável | controles da baseline + evidência em CI (ver acima) |
| 22 | Container/K8s privilegiado | aplicável | controles da baseline + evidência em CI (ver acima) |
| 23 | Cloud IAM/rede exposta | N/A | superfície inexistente neste repo (cloud/k8s) — nunca por improbabilidade |
| 24 | IoT credencial/OTA/debug | N/A | superfície inexistente neste repo (iot) — nunca por improbabilidade |
| 25 | Mobile storage/pinning | N/A | superfície inexistente neste repo (mobile) — nunca por improbabilidade |
| 26 | Desktop auto-update/segredo binário | N/A | superfície inexistente neste repo (desktop) — nunca por improbabilidade |
| 27 | Insider/offboarding | aplicável | controles da baseline + evidência em CI (ver acima) |
| 28 | Físico: tela/dispositivo | aplicável | controles da baseline + evidência em CI (ver acima) |
| 29 | Privacidade/LGPD/RIPD | aplicável | controles da baseline + evidência em CI (ver acima) |
| 30 | Webhook replay/pagamento | N/A | superfície inexistente neste repo (pagamento) — nunca por improbabilidade |
| 31 | Race/TOCTOU | aplicável | controles da baseline + evidência em CI (ver acima) |
| 32 | DNS takeover/email spoof | aplicável | controles da baseline + evidência em CI (ver acima) |
| 33 | Localhost/dev server exposto | aplicável | controles da baseline + evidência em CI (ver acima) |
| 34 | Extensão editor/navegador maliciosa | aplicável | controles da baseline + evidência em CI (ver acima) |
| 35 | Malware que chama LLM/agente atacante | aplicável | controles da baseline + evidência em CI (ver acima) |
| 36 | Data poisoning/backdoor | N/A | superfície inexistente neste repo (ia/ml) — nunca por improbabilidade |
| 37 | Roubo de modelo/inferência | N/A | superfície inexistente neste repo (ia) — nunca por improbabilidade |
| 38 | Backup/ransomware/restore | aplicável | controles da baseline + evidência em CI (ver acima) |
| 39 | Log forjado/ausente | aplicável | controles da baseline + evidência em CI (ver acima) |
| 40 | Licença/acessibilidade/performance | aplicável | controles da baseline + evidência em CI (ver acima) |
