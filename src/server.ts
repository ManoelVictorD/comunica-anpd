/**
 * Bootstrap do servidor. Fail-closed: se a configuração for inválida
 * ou a porta estiver ocupada, o processo morre com mensagem clara —
 * nunca sobe "meio funcionando".
 */
import { loadConfig } from './config.js';
import { buildApp } from './app.js';

async function main(): Promise<void> {
  const config = loadConfig(process.env);
  const { app, tokenEfemero } = await buildApp(config);
  await app.listen({ host: config.HOST, port: config.PORT });
  app.log.info(`comunica-anpd ouvindo em http://${config.HOST}:${config.PORT}`);
  if (tokenEfemero) {
    // Único momento em que o segredo aparece: boot local sem
    // API_TOKENS. Não vai para arquivo nem para o log estruturado.
    process.stderr.write(
      `\ncomunica-anpd: API_TOKENS não definido — token efêmero de admin para esta execução:\n  ${tokenEfemero}\n` +
        'Cole no painel ou use Authorization: Bearer <token>. Para token fixo, defina API_TOKENS (ver README).\n\n',
    );
  }
}

main().catch((error: unknown) => {
  // Sem detalhe interno no stdout em produção — só o motivo do boot.
  const message = error instanceof Error ? error.message : 'erro desconhecido';
  process.stderr.write(`comunica-anpd: falha ao iniciar — ${message}\n`);
  process.exit(1);
});
