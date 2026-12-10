/**
 * Verificação da regra 24 / A39 na página de demonstração (demo/):
 * serve o diretório estático, abre num navegador headless de verdade
 * (chromium_headless_shell do Playwright, ou o Chrome indicado por
 * CHROMIUM_EXECUTABLE — no CI, o pré-instalado do runner), navega
 * pelas abas, usa a calculadora de prazo, abre o detalhe do incidente
 * de exemplo, mostra as duas comunicações e verifica a cadeia de hash
 * — e lê TODAS as mensagens do console. Qualquer mensagem (erro,
 * warning, info ou log) é falha.
 *
 * Uso: npm run console-check:demo [-- url]
 * Sem URL, o script sobe o servidor estático sozinho na porta 4187.
 */
import { execSync } from 'node:child_process';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function encontrarChromium(): string {
  const env = process.env.CHROMIUM_EXECUTABLE;
  if (env) return env;
  const out = execSync(
    'ls -d ~/.cache/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell 2>/dev/null | head -1',
    { encoding: 'utf8' },
  ).trim();
  if (!out) {
    throw new Error(
      'Navegador não encontrado: defina CHROMIUM_EXECUTABLE ou instale o chromium_headless_shell do Playwright.',
    );
  }
  return out;
}

async function servirDemo(porta: number): Promise<ReturnType<typeof createServer>> {
  const raiz = resolve(join(fileURLToPath(import.meta.url), '..', '..', 'demo'));
  const servidor = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const caminho = decodeURIComponent(new URL(req.url ?? '/', 'http://127.0.0.1').pathname);
      const alvo = resolve(join(raiz, caminho === '/' ? 'index.html' : `.${caminho}`));
      if (!alvo.startsWith(raiz)) {
        res.writeHead(403);
        res.end('forbidden');
        return;
      }
      const conteudo = await readFile(alvo);
      res.writeHead(200, { 'Content-Type': MIME[extname(alvo)] ?? 'application/octet-stream' });
      res.end(conteudo);
    } catch {
      res.writeHead(404);
      res.end('not found');
    }
  });
  await new Promise<void>((resolvePromessa) => {
    servidor.listen(porta, '127.0.0.1', () => resolvePromessa());
  });
  return servidor;
}

async function main(): Promise<void> {
  const urlExterna = process.argv[2];
  let servidor: ReturnType<typeof createServer> | null = null;
  const url = urlExterna ?? 'http://127.0.0.1:4187/';
  if (!urlExterna) servidor = await servirDemo(4187);

  const messages: string[] = [];
  const failures: string[] = [];
  const browser = await chromium.launch({
    executablePath: encontrarChromium(),
    args: ['--no-sandbox'],
  });
  try {
    const page = await browser.newPage();
    page.on('console', (msg) => messages.push(`${msg.type()}: ${msg.text()}`));
    page.on('pageerror', (err) => failures.push(`pageerror: ${err.message}`));
    page.on('requestfailed', (req) => failures.push(`requestfailed: ${req.url()} (${req.failure()?.errorText ?? '?'})`));

    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);

    // A faixa de demonstração tem que estar visível no primeiro olhar.
    const faixa = await page.locator('.faixa-demo').innerText();
    if (!faixa.includes('MODO DEMONSTRAÇÃO') || !faixa.includes('fictícios')) {
      failures.push('faixa-demo ausente ou sem o aviso de dados fictícios');
    }

    // Calculadora: conhecimento 23/12/2026 → limite 29/12/2026 (Natal no meio).
    await page.fill('#prazo-data', '2026-12-23');
    await page.click('#botao-prazo');
    await page.waitForTimeout(500);
    const resultado = await page.locator('#resultado-prazo').innerText();
    if (!resultado.includes('29/12/2026')) {
      failures.push(`calculadora não retornou 29/12/2026: ${resultado}`);
    }
    if (!resultado.includes('Natal')) {
      failures.push(`calculadora não listou o Natal no intervalo: ${resultado}`);
    }

    // Aba Incidentes → detalhe do exemplo → checklist e comunicações.
    await page.click('#aba-incidentes');
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: 'Ver', exact: true }).click();
    await page.waitForTimeout(500);
    const detalhe = await page.locator('#detalhe-incidente').innerText();
    if (!detalhe.includes('INC-2026-0001') || !detalhe.includes('Checklist completo')) {
      failures.push(`detalhe do exemplo incompleto: ${detalhe.slice(0, 200)}`);
    }
    await page.getByRole('button', { name: 'Ver comunicação à ANPD' }).click();
    await page.waitForTimeout(300);
    const textoAnpd = await page.locator('.texto-comunicacao').innerText();
    if (!textoAnpd.includes('COMUNICAÇÃO DE INCIDENTE DE SEGURANÇA')) {
      failures.push('texto da comunicação à ANPD não apareceu');
    }
    await page.getByRole('button', { name: 'Ver modelo ao titular' }).click();
    await page.waitForTimeout(300);
    const textoTitular = await page.locator('.texto-comunicacao').innerText();
    if (!textoTitular.includes('Prezado(a) titular')) {
      failures.push('modelo ao titular não apareceu');
    }

    // Aba Auditoria → verificação da cadeia (simulada, exemplo).
    await page.click('#aba-auditoria');
    await page.waitForTimeout(400);
    await page.click('#botao-verificar-cadeia');
    await page.waitForTimeout(300);
    const cadeia = await page.locator('#resultado-cadeia').innerText();
    if (!cadeia.includes('íntegra')) {
      failures.push(`verificação da cadeia não retornou íntegra: ${cadeia}`);
    }

    // Volta à primeira aba.
    await page.click('#aba-novo');
    await page.waitForTimeout(300);
  } finally {
    await browser.close();
    if (servidor) await new Promise<void>((r) => servidor?.close(() => r()));
  }

  const all = [...messages, ...failures];
  if (all.length > 0) {
    process.stdout.write(`CONSOLE NAO SILENCIOSO — ${all.length} mensagem(ns):\n${all.map((m) => `  - ${m}`).join('\n')}\n`);
    process.exit(1);
  }
  process.stdout.write('CONSOLE SILENCIOSO — 0 mensagens.\n');
}

main().catch((error: unknown) => {
  process.stderr.write(`console-check-demo falhou: ${error instanceof Error ? error.message : 'erro desconhecido'}\n`);
  process.exit(1);
});
