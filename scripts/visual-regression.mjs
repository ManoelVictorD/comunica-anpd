/**
 * visual-regression.mjs — regressão visual + QA 3 viewports (A85/A94).
 *
 * Screenshot real (desktop 1440x900, tablet 768x1024, mobile 390x844)
 * comparado por diff de blocos de 16px contra baseline versionada em
 * tests/visual-baselines/. Divergência acima do limiar, overflow
 * horizontal, h1 ausente ou mensagem no console reprovam (exit 1).
 * Baseline só atualiza com --update-baselines após revisão visual dos
 * screenshots (nunca automático no CI).
 *
 * Uso: node scripts/visual-regression.mjs <url> [--update-baselines]
 *      node scripts/visual-regression.mjs --serve <dir> [--update-baselines]
 */
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { inflateSync } from 'node:zlib';

const VIEWPORTS = [
  { nome: 'desktop', width: 1440, height: 900 },
  { nome: 'tablet', width: 768, height: 1024 },
  { nome: 'mobile', width: 390, height: 844 },
];
const BLOCO = 16; // px por bloco do diff
const LIMIAR_BLOCO = 18; // diferença média de canal p/ bloco contar divergente
const MAX_DIVERGENTE = 0.03; // fração máxima de blocos divergentes vs baseline
const BASELINES = join(process.cwd(), 'tests', 'visual-baselines');
const ACTUAL = join(process.cwd(), 'visual-actual'); // artefato do CI p/ revisar/atualizar baseline no ambiente do runner
const atualizar = process.argv.includes('--update-baselines');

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
  } catch { /* sem cache local — tenta binários do sistema */ }
  candidates.push('/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser');
  return candidates.find((p) => p && existsSync(p)) ?? null;
}

/** Decodifica PNG 8-bit (tipos 2/6, sem interlace) p/ RGBA — sem dependência. */
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('não é PNG');
  let off = 8; let width = 0; let height = 0; let colorType = 6; let bitDepth = 8;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off); const tipo = buf.toString('ascii', off + 4, off + 8);
    const dados = buf.subarray(off + 8, off + 8 + len);
    if (tipo === 'IHDR') {
      width = dados.readUInt32BE(0); height = dados.readUInt32BE(4);
      bitDepth = dados[8]; colorType = dados[9];
      if (dados[12] !== 0) throw new Error('PNG interlaçado não suportado');
    } else if (tipo === 'IDAT') idat.push(dados);
    else if (tipo === 'IEND') break;
    off += 12 + len;
  }
  if (bitDepth !== 8 || ![2, 6].includes(colorType)) {
    throw new Error(`PNG não suportado: bitDepth=${bitDepth} colorType=${colorType}`);
  }
  const canais = colorType === 6 ? 4 : 3;
  const bruto = inflateSync(Buffer.concat(idat));
  const stride = width * canais;
  const pixels = Buffer.alloc(width * height * 4);
  let pos = 0;
  const anterior = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filtro = bruto[pos++];
    const linha = Buffer.from(bruto.subarray(pos, pos + stride)); pos += stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= canais ? linha[i - canais] : 0;
      const b = anterior[i];
      const c = i >= canais ? anterior[i - canais] : 0;
      let v = linha[i];
      if (filtro === 1) v += a;
      else if (filtro === 2) v += b;
      else if (filtro === 3) v += (a + b) >> 1;
      else if (filtro === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (filtro !== 0) throw new Error(`filtro PNG ${filtro} desconhecido`);
      linha[i] = v & 0xff;
    }
    linha.copy(anterior);
    for (let x = 0; x < width; x++) {
      const s = x * canais; const d = (y * width + x) * 4;
      pixels[d] = linha[s]; pixels[d + 1] = linha[s + 1]; pixels[d + 2] = linha[s + 2];
      pixels[d + 3] = canais === 4 ? linha[s + 3] : 255;
    }
  }
  return { width, height, pixels };
}

/** Fração de blocos divergentes entre screenshot e baseline. */
function diffBlocos(atual, baseline) {
  if (atual.width !== baseline.width || atual.height !== baseline.height) return 1;
  let divergentes = 0; let total = 0;
  for (let by = 0; by < atual.height; by += BLOCO) {
    for (let bx = 0; bx < atual.width; bx += BLOCO) {
      total++;
      let soma = 0; let n = 0;
      for (let y = by; y < Math.min(by + BLOCO, atual.height); y += 2) {
        for (let x = bx; x < Math.min(bx + BLOCO, atual.width); x += 2) {
          const i = (y * atual.width + x) * 4;
          soma += Math.abs(atual.pixels[i] - baseline.pixels[i])
            + Math.abs(atual.pixels[i + 1] - baseline.pixels[i + 1])
            + Math.abs(atual.pixels[i + 2] - baseline.pixels[i + 2]);
          n++;
        }
      }
      if (soma / (n * 3) > LIMIAR_BLOCO) divergentes++;
    }
  }
  return divergentes / total;
}

async function servir(dir) {
  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      let path = decodeURIComponent(url.pathname);
      if (path === '/') path = '/index.html';
      const file = join(dir, normalize(path).replace(/^(\.\.[/\\])+/, ''));
      const body = readFileSync(file); // leitura direta, sem stat prévio (TOCTOU)
      res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch { res.writeHead(404); res.end('not found'); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, url: `http://127.0.0.1:${server.address().port}/` };
}

const serveIdx = process.argv.indexOf('--serve');
let url = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : null;
let servidor = null;
if (serveIdx >= 0) { servidor = await servir(process.argv[serveIdx + 1]); url = servidor.url; }
if (!url) { console.error('Uso: node scripts/visual-regression.mjs <url>|--serve <dir> [--update-baselines]'); process.exit(2); }
const executablePath = findChromium();
if (!executablePath) { console.error('FALHOU: Chromium não encontrado (defina CHROMIUM_EXECUTABLE).'); process.exit(2); }

mkdirSync(BASELINES, { recursive: true });
mkdirSync(ACTUAL, { recursive: true });
const falhas = [];
let browser;
try {
  browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
  for (const vp of VIEWPORTS) {
    const contexto = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, bypassCSP: true, reducedMotion: 'reduce' });
    const page = await contexto.newPage();
    const mensagens = [];
    page.on('console', (m) => mensagens.push(`${m.type()}: ${m.text()}`));
    page.on('pageerror', (e) => mensagens.push(`pageerror: ${e}`));
    await page.goto(url, { waitUntil: 'load', timeout: 30000 });
    await page.addStyleTag({ content: '*{animation:none!important;transition:none!important;scroll-behavior:auto!important}' });
    await page.waitForTimeout(700);
    const qa = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      h1: document.querySelectorAll('h1').length,
      texto: (document.body.innerText || '').trim().length,
    }));
    const shot = await page.screenshot({ type: 'png' });
    await contexto.close();
    if (qa.overflow > 1) falhas.push(`${vp.nome}: overflow horizontal de ${qa.overflow}px`);
    if (qa.h1 === 0 || qa.texto < 50) falhas.push(`${vp.nome}: tela não montou (h1=${qa.h1}, texto=${qa.texto})`);
    if (mensagens.length) falhas.push(`${vp.nome}: console não silencioso: ${mensagens.join(' | ')}`);
    writeFileSync(join(ACTUAL, `${vp.nome}.png`), shot);
    const baselinePath = join(BASELINES, `${vp.nome}.png`);
    if (atualizar) {
      writeFileSync(baselinePath, shot);
      console.log(`${vp.nome} ${vp.width}x${vp.height}: baseline gravada (${shot.length} bytes), overflow=${qa.overflow}px`);
    } else if (!existsSync(baselinePath)) {
      falhas.push(`${vp.nome}: baseline ausente em tests/visual-baselines/${vp.nome}.png`);
    } else {
      const divergencia = diffBlocos(decodePng(shot), decodePng(readFileSync(baselinePath)));
      console.log(`${vp.nome} ${vp.width}x${vp.height}: diff vs baseline = ${(divergencia * 100).toFixed(2)}% de blocos (máx ${(MAX_DIVERGENTE * 100).toFixed(0)}%), overflow=${qa.overflow}px`);
      if (divergencia > MAX_DIVERGENTE) {
        falhas.push(`${vp.nome}: regressão visual — ${(divergencia * 100).toFixed(2)}% de blocos divergem da baseline`);
      }
    }
  }
} finally {
  await browser?.close();
  servidor?.server.close();
}
if (falhas.length) { console.error('FALHOU:\n- ' + falhas.join('\n- ')); process.exit(1); }
console.log('OK: regressão visual dentro do limiar nos 3 viewports (desktop/tablet/mobile), sem overflow e console silencioso.');
