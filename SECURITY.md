# Política de segurança — comunica-anpd

## Como reportar uma vulnerabilidade

**Não abra issue pública** para vulnerabilidade de segurança.

Abra um **Security Advisory privado** na aba **Security** deste
repositório — https://github.com/ManoelVictorD/comunica-anpd/security
(Advisories → New draft security advisory) — com:

- o que você encontrou e onde (endpoint, arquivo, versão);
- como reproduzir (passo a passo, sem dados reais de ninguém);
- o impacto que você estima.

Prazo de resposta: até **7 dias úteis** para o primeiro retorno; correção de
falha crítica em até **30 dias**.

## O que este projeto faz com dados

- **Tudo local.** Os dados ficam no SQLite em `data/` no servidor onde você
  roda a API. Nada é enviado para a ANPD, para nenhum serviço externo, nem
  para o autor do projeto.
- **Minimização.** O registro guarda o necessário para a comunicação do
  art. 6º, § 2º, da Res. CD/ANPD nº 15/2024 — e nada além disso. A descrição
  do incidente **não deve** conter dados que identifiquem titulares (nomes,
  CPF, e-mail): o painel avisa isso no formulário. Números de titulares são
  aproximados, não listas de pessoas.
- **Retenção.** O registro do incidente deve ser mantido por pelo menos
  **5 anos** (regulamento da Res. 15/2024). Não existe exclusão de incidente
  na API — apagar é decisão do operador do servidor, com backup antes.
- **Evidências.** O arquivo é guardado pelo SHA-256 do conteúdo, fora da
  raiz web, sem execução. Só metadados (nome, tipo, tamanho, hash) vão para
  o banco e para a trilha de auditoria.
- **Trilha de auditoria.** Append-only, com cadeia de hash SHA-256. Não há
  UPDATE nem DELETE na trilha: qualquer alteração quebra a cadeia e é
  detectada por `GET /api/v1/auditoria/verificar`.
- **Logs.** O logger nunca recebe corpo de requisição, campo de formulário,
  conteúdo de arquivo ou token de operador.
- **Autenticação/autorização.** Toda rota com dado exige token Bearer de
  operador (`API_TOKENS="identidade:segredo:papel"`, segredo de 32+
  caracteres, só por ambiente — nunca no repositório): `leitor` lê,
  `operador` escreve, `admin` vê auditoria/métricas. Sem token válido é
  401, papel insuficiente é 403, falhas repetidas viram 429. Produção ou
  `HOST` fora de loopback sem `API_TOKENS` **não sobe** (fail-closed); em
  loopback fora de produção, um token efêmero é impresso uma vez no boot.
  Negação e leitura sensível (comunicação, download, auditoria) entram na
  trilha com a identidade — nunca o segredo. Rotação: troque o ambiente e
  reinicie; revogação: retire a identidade de `API_TOKENS` e reinicie.

## O que este projeto NÃO faz

- **Não protocola nada na ANPD.** O envio é do encarregado, no formulário
  eletrônico oficial, por peticionamento no SEI.
- **Não é parecer jurídico.** O checklist segue a Res. CD/ANPD nº 15/2024;
  cada caso concreto precisa do encarregado e, se necessário, de advogado.
- **Não substitui HTTPS.** Token Bearer em HTTP puro só em loopback/rede
  confiável; exposição além disso pede reverse proxy com TLS. Não exponha
  a porta 3000 direto na internet.

## Resposta a incidente (deste projeto)

1. **Conter:** parar o serviço (`docker compose down` ou matar o processo)
   e preservar `data/` para investigação.
2. **Avaliar:** o que foi exposto (incidentes registrados? evidências?) e por
   qual vetor (ver `THREAT-MODEL.md`).
3. **Corrigir:** aplicar o patch, rodar a suíte de testes e o CI completo.
4. **Comunicar:** se houve dado pessoal envolvido, o próprio incidente pode
   precisar ser comunicado — use este projeto para montar a comunicação.
5. **Registrar:** post-mortem no `THREAT-MODEL.md` (o que aconteceu, o que
   mudou para não acontecer de novo).

## Versões suportadas

| Versão | Suporte de segurança |
|---|---|
| 1.0.x (atual: 1.0.0, tag v1.0.0) | Sim, correções de segurança |
| anteriores a 1.0 | Não |

## Release imutável

- Tag publicada nunca é movida, reescrita ou reutilizada. Correção sai
  sempre em versão nova, com incremento de patch no SemVer.
- Artefato de release nunca é substituído: o workflow de release falha
  se a release da tag já existir, sem sobrescrever arquivo publicado.
- Cada release publica SBOM SPDX, arquivo `SHA256SUMS` com o checksum
  SHA-256 dos artefatos e atestação de proveniência do build. Confira o
  checksum antes de usar qualquer artefato baixado.
