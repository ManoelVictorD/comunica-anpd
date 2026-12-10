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
- **Logs.** O logger nunca recebe corpo de requisição, campo de formulário ou
  conteúdo de arquivo.

## O que este projeto NÃO faz

- **Não protocola nada na ANPD.** O envio é do encarregado, no formulário
  eletrônico oficial, por peticionamento no SEI.
- **Não é parecer jurídico.** O checklist segue a Res. CD/ANPD nº 15/2024;
  cada caso concreto precisa do encarregado e, se necessário, de advogado.
- **Não tem autenticação embutida.** Rode atrás de reverse proxy com chave
  de API antes de qualquer exposição pública. Não exponha a porta 3000
  direto na internet sem esse controle.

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
