# Arsenal aplicado — comunica-anpd (A105/A108, varredura 2026-12-17)

Matriz de cobertura das 29 referências da varredura de 17/12/2026
(345 → 374) para este projeto: API LGPD local (Fastify/SQLite) +
painel web + container único. Cada referência pertinente vira
referência → decisão → evidência; N/A só com superfície inexistente
nomeada. Watchlist sem licença (`edge-ai-for-beginners`, `Qwen-SVG`)
**não** é referência aprovada e não entra aqui.

## Pertinentes — decisão aplicada com evidência

| Referência | Decisão neste projeto | Evidência |
| --- | --- | --- |
| authelia/authelia (SSO MFA auto-hospedado) | **Não adotar como dependência; adotar o princípio.** Serviço único e local, sem vários serviços para federar: SSO externo quebraria o uso offline e somaria superfície. Identidade ficou no próprio serviço — token Bearer por operador com papéis, fail-closed. Se um dia houver vários serviços atrás do mesmo login, a decisão muda para SSO no reverse proxy. | `src/auth.ts`, hook em `src/app.ts`, `tests/auth.test.ts` (401/403/429), README/SECURITY.md |
| pyeventsourcing/eventsourcing (estado como evento auditável) | **Adotar o padrão, sem reescrever para event sourcing completo.** O estado atual fica no SQLite e cada fato relevante vira evento na trilha append-only com cadeia de hash (criação, atualização, transição, evidência, acesso, negação) — auditável e verificável, que é o que a retenção de 5 anos pede. Reconstruir estado só por eventos seria desproporcional aqui. | `src/db.ts` (tabela `auditoria`, `verificarCadeiaAuditoria`), `GET /api/v1/auditoria/verificar` |
| anchore/grype (vulnerabilidade do artefato/container) | **Coberto por ferramenta equivalente já no CI; não duplicar scanner.** O container já é varrido pelo Trivy (filesystem + imagem) de forma bloqueante; somar o Grype sem ganho medido só aumenta ruído. Reavaliar se o Trivy deixar lacuna. | `.github/workflows/ci.yml` (jobs Trivy), `Dockerfile` com digest fixado |
| style-dictionary/style-dictionary + terrazzoapp/terrazzo (token como fonte única) | **Token como fonte única, sem etapa de build.** Painel e demo compartilham a identidade "papel oficial" por variáveis CSS em `:root` — uma fonte só, sem compilador para um único tema. Contrato DTCG fica como evolução se nascer um segundo tema/cliente. | `src/panel/styles.css` (`:root`), `docs/DESIGN.md` |
| ubuwaits/beautiful-web-type + fatihaydost/brand-identity-skill (tipografia/identidade como sistema) | **Identidade medida, não genérica.** Serifada oficial nos títulos, papel/tinta/vermelho-selo, gate de acesso na mesma identidade; prova visual em 1440/768/390 sem overflow. | `docs/DESIGN.md`, QA visual da correção de 17/12/2026 |
| mocasus/unprompted + darkroomengineering/satus (arquétipo nomeado, anti-slop, nunca copiar identidade) | **Arquétipo nomeado: "papel oficial".** Filtro anti-genérico aplicado: nada de dashboard padrão recolhido; estrutura estudada, identidade própria. | `docs/DESIGN.md`, `tests/design-personalidade.test.ts` |
| workersio/breakscale (arquitetura por falha observável) | **Falha observável por desenho.** Boot fail-closed com motivo exato, `/health` sem dado, `/api/v1/metricas` (admin) com integridade da cadeia, negação de acesso auditada, runbook de operação. | `src/config.ts`, `src/auth.ts`, `docs/RUNBOOK.md` |

## N/A — superfície inexistente nomeada

| Referência | Superfície ausente neste projeto |
| --- | --- |
| 14islands/r3f-scroll-rig | Sem landing/portfólio com scroll imersivo — painel é formulário oficial |
| gokayfem/glsl-studies | Sem shader |
| gokayfem/shader-skills | Sem shader |
| patriciogonzalezvivo/glslViewer | Sem shader para testar |
| gre/gl-react | Sem React (painel vanilla, sem dependência externa) |
| williamngan/pts | Sem fundo vivo/dataviz geométrico — sobriedade do documento oficial |
| Orillusion/orillusion | Sem 3D/WebGPU |
| alchaincyf/huashu-motion | Sem vídeo de lançamento neste repo |
| frankxai/awesome-motion-design-agent-skills | Sem motion/vídeo — interface de formulário com prazo legal |
| excalidraw/excalidraw | Sem canvas de edição livre/diagrama |
| tradingview/lightweight-charts | Sem série temporal para graficar (lista + checklist) |
| evidence-dev/evidence | Sem BI/dashboard analítico (só contagens operacionais em `/metricas`) |
| Turfjs/turf | Sem mapa/geoespacial |
| uber/h3 | Sem mapa de calor/cobertura |
| kyverno/kyverno | Sem Kubernetes (container único via compose) |
| getzep/graphiti | Sem agente/memória de IA Aplicada no produto |
| HKUDS/LightRAG | Sem RAG/documento para IA Aplicada |
| AminForou/mcp-gsc | Sem site institucional indexável com propriedade no Search Console (demo é vitrine estática) |
| lvgl/lvgl | Sem tela embarcada/IoT |

Contagem: 29 referências, 7 pertinentes com decisão e evidência,
22 N/A por superfície nomeada, 0 sem veredito, 0 declarado aplicado
sem prova.
