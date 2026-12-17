# Runbook — comunica-anpd

Operação do serviço que guarda incidentes, evidências com hash e a
trilha de auditoria. Prazo legal (3 dias úteis) exige operação vigiada:
se o serviço cai na véspera do vencimento, o prazo não espera.

## Subir

```bash
export API_TOKENS="ana-dpo:$(openssl rand -hex 32):admin,equipe:$(openssl rand -hex 32):operador"
docker compose up --build   # ou: npm ci && npm run build && npm start
curl -s http://127.0.0.1:3000/health
```

Sem `API_TOKENS` em produção o processo **não sobe** (fail-closed) — a
mensagem de boot diz exatamente o que falta. Em loopback fora de
produção, um token efêmero de admin é impresso uma vez no terminal.

## Saúde e métricas (admin)

```bash
curl -s http://127.0.0.1:3000/health
curl -s -H "Authorization: Bearer $TOKEN_ADMIN" http://127.0.0.1:3000/api/v1/metricas
curl -s -H "Authorization: Bearer $TOKEN_ADMIN" http://127.0.0.1:3000/api/v1/auditoria/verificar
```

`/api/v1/metricas` traz contagens (incidentes, evidências, registros
de auditoria), uptime e se a cadeia de hash está íntegra — nenhum dado
de incidente. Alerta sugerido: `cadeiaAuditoriaIntegra=false` ou
`/health` fora do ar por mais de 5 minutos em dia útil.

## Prazo vencendo

A lista de incidentes (`GET /api/v1/incidentes`, painel) mostra o
status do prazo por incidente (`dentro_do_prazo`, `vence_hoje`,
`vencido`). Rotina do encarregado: conferir a lista no início de cada
dia útil; `vence_hoje` é a prioridade do dia.

## Tokens: rotação e revogação

- **Rotação:** gere segredo novo (`openssl rand -hex 32`), troque a
  entrada da identidade em `API_TOKENS`, reinicie. O token antigo morre
  no reinício.
- **Revogação (pessoa saiu / vazou):** retire a identidade de
  `API_TOKENS`, reinicie, e confira a trilha
  (`GET /api/v1/auditoria`) pelo que aquela identidade acessou.
- Um segredo por identidade — nunca compartilhe o mesmo token entre
  pessoas: a trilha registra a identidade, e é ela que prova quem leu
  ou baixou o quê.

## Backup e retenção

O registro do incidente deve ser mantido por **pelo menos 5 anos**
(Res. CD/ANPD nº 15/2024, art. 10). Backup = copiar o diretório de
dados (`data/` ou o volume `comunica-anpd-data`) com o serviço parado
ou via snapshot do volume; guarde cópia fora da máquina. Restaurar =
devolver o diretório e subir — a cadeia de auditoria é verificável
depois (`/api/v1/auditoria/verificar`).

## Incidente neste serviço

1. Conter: `docker compose down`, preservar `data/` para investigação.
2. Avaliar pela trilha: `acesso_negado`/`acesso_bloqueado` repetidos =
   sondagem; `acesso` de identidade estranha = token vazado → revogar.
3. Corrigir, rodar `npm test` e subir de novo com tokens rotacionados.
4. Se dado pessoal foi exposto, o próprio fato pode ser incidente
   comunicável — monte a comunicação neste projeto (ver SECURITY.md).
