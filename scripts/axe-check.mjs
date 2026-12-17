/**
 * axe-check.mjs — acessibilidade real com axe-core (A84).
 * Serve demo/ localmente, abre no Chromium (playwright-core), injeta o
 * axe-core (devDependency) e reprova (exit 1) com violações
 * critical/serious na tela inicial e nas abas principais.
 * Uso: node scripts/axe-check.mjs
 */
import { chromium } from 'playwright-core';
import axe from 'axe-core';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { extname, join, normalize } from 'node:path';

function findChromium() {
  const candidates = [];
  if (process.env.CHROMIUM_EXECUTABLE) candidates.push(process.env.CHROMIUM_EXECUTABLE);
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH);
  const cache = join(homedir(), '.cache', 'ms-playwright');
  try {
    for (const entry of readdirSync(cache)) {
      if (entry.startsWith('chromium_headless_shell-')) {
        candidates.push(join(cache, entry, 'chrome-headless-shell-linux64', 'chrome-headless-shell'));
      }
      if (entry.startsWith('chromium-')) candidates.push(join(cache, entry, 'chrome-linux', 'chrome'));
    }
  } catch { /* sem cache local */ }
  candidates.push('/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser');
  return candidates.find((p) => p && existsSync(p)) ?? null;
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    let path = decodeURIComponent(url.pathname);
    if (path === '/') path = '/index.html';
    const file = join(process.cwd(), 'demo', normalize(path).replace(/^(\.\.[/\\])+/, ''));
    const body = readFileSync(file); // leitura direta, sem stat prévio (TOCTOU)
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;
const executablePath = findChromium();
if (!executablePath) { console.error('FALHOU: Chromium não encontrado.'); process.exit(2); }

let browser;
const graves = [];
try {
  browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
  const contexto = await browser.newContext({ bypassCSP: true });
  const page = await contexto.newPage();
  await page.goto(url, { waitUntil: 'load', timeout: 30000 });
  await page.waitForTimeout(600);
  for (const aba of [null, 'incidentes', 'auditoria']) {
    if (aba) {
      await page.click(`.aba[data-aba="${aba}"]`);
      await page.waitForTimeout(400);
    }
    await page.addScriptTag({ content: axe.source });
    const resultado = await page.evaluate(async () => {
      const r = await window.axe.run(document, { resultTypes: ['violations'] });
      return r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }));
    });
    for (const v of resultado) {
      console.log(`axe[${aba ?? 'inicial'}]: ${v.impact} ${v.id} (${v.nodes} nó(s))`);
      if (['critical', 'serious'].includes(v.impact)) graves.push(`${aba ?? 'inicial'}:${v.id}`);
    }
  }
} finally {
  await browser?.close();
  server.close();
}
if (graves.length) { console.error(`FALHOU: axe com violações critical/serious: ${graves.join(', ')}`); process.exit(1); }
console.log('OK: axe sem violações critical/serious (inicial + incidentes + auditoria).');
