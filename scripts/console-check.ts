/**
 * Verificação da regra 24 / A39: abre o painel num navegador headless
 * de verdade (chromium_headless_shell do Playwright), navega pelas
 * abas, usa a calculadora de prazo e o formulário, e lê TODAS as
 * mensagens do console. Qualquer mensagem (erro, warning, info ou log)
 * é falha.
 *
 * Uso: PANEL_TOKEN=<token admin> npm run console-check [-- url]
 * O servidor precisa estar no ar (npm run dev ou docker-compose up).
 * O painel exige token de operador: o script entra pelo gate de
 * acesso com PANEL_TOKEN antes de interagir.
 */
import { execSync } from 'node:child_process';
import { chromium } from 'playwright-core';

function findChromiumHeadlessShell(): string {
  const out = execSync(
    'ls -d ~/.cache/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell 2>/dev/null | head -1',
    { encoding: 'utf8' },
  ).trim();
  if (!out) throw new Error('chromium_headless_shell não encontrado em ~/.cache/ms-playwright');
  return out;
}

async function main(): Promise<void> {
  const url = process.argv[2] ?? 'http://127.0.0.1:3000/';
  const messages: string[] = [];
  const failures: string[] = [];
  const browser = await chromium.launch({
    executablePath: findChromiumHeadlessShell(),
    args: ['--no-sandbox'],
  });
  const page = await browser.newPage();
  // CWE-117 (passada 4, 11/12/2026): o texto do console da PÁGINA é dado
  // não confiável impresso no log do CI — \r/\n forjam linhas no log.
  const sanitizeLog = (s: string) => s.replace(/[\r\n]/g, ' ');
  page.on('console', (msg) => messages.push(sanitizeLog(`${msg.type()}: ${msg.text()}`)));
  page.on('pageerror', (err) => failures.push(sanitizeLog(`pageerror: ${err.message}`)));
  page.on('requestfailed', (req) => failures.push(sanitizeLog(`requestfailed: ${req.url()} (${req.failure()?.errorText ?? '?'})`)));

  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);

  // Gate de acesso: entra com o token do operador (PANEL_TOKEN).
  const token = process.env.PANEL_TOKEN;
  if (!token) throw new Error('defina PANEL_TOKEN com o token de um operador admin');
  await page.fill('#campo-token', token);
  await page.click('#botao-acesso');
  await page.waitForTimeout(800);

  // Interação básica: calcular o prazo, trocar de aba e voltar.
  await page.fill('#prazo-data', '2026-12-09');
  await page.click('#botao-prazo');
  await page.waitForTimeout(500);
  await page.click('#aba-incidentes');
  await page.waitForTimeout(500);
  await page.click('#aba-auditoria');
  await page.waitForTimeout(500);
  await page.click('#botao-verificar-cadeia');
  await page.waitForTimeout(500);
  await page.click('#aba-novo');
  await page.waitForTimeout(300);

  await browser.close();

  const all = [...messages, ...failures];
  if (all.length > 0) {
    process.stdout.write(`CONSOLE NAO SILENCIOSO — ${all.length} mensagem(ns):\n${all.map((m) => `  - ${m}`).join('\n')}\n`);
    process.exit(1);
  }
  process.stdout.write('CONSOLE SILENCIOSO — 0 mensagens.\n');
}

main().catch((error: unknown) => {
  process.stderr.write(`console-check falhou: ${error instanceof Error ? error.message : 'erro desconhecido'}\n`);
  process.exit(1);
});
