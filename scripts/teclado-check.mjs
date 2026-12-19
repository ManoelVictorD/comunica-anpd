// Teclado em uso (ESP-16): ordem de tabulacao e foco visivel no HTML
// servido, sem dependencia nova. Falha (exit 1) se regredir.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
function buscarIndex(d, prof=0) { if (prof>3) return null; for (const n of readdirSync(d)) { if (['node_modules','.git','dist','coverage'].includes(n)) continue; const p=d+'/'+n; try { if (statSync(p).isDirectory()) { const r=buscarIndex(p,prof+1); if (r) return r; } else if (n==='index.html') return p; } catch {} } return null; }
const alvo = ['index.html','public/index.html','web/index.html','demo/index.html'].find(existsSync) || buscarIndex('.');
if (!alvo) { console.error('sem index.html'); process.exit(1); }
let html = (readFileSync(alvo, 'utf8') + (existsSync(alvo.replace(/index\.html$/, 'elevacao-a11y.css')) ? readFileSync(alvo.replace(/index\.html$/, 'elevacao-a11y.css'), 'utf8') : ''));
for (const m of html.matchAll(/href="\.?\/?([^"]+\.css)"/g)) { const cssLinkado=[m[1],'src/'+m[1].split('/').pop()].find(existsSync); if (cssLinkado) html += readFileSync(cssLinkado,'utf8'); }
for (const todosCss of ['src/styles.css','src/index.css','demo/styles.css','web/styles.css','styles.css']) if (existsSync(todosCss)) html += readFileSync(todosCss,'utf8');
const erros = [];
if (!html.includes('skip-link')) erros.push('sem skip link');
if (!html.includes(':focus-visible')) erros.push('sem foco visivel');
if (!html.includes('prefers-reduced-motion')) erros.push('sem movimento reduzido');
const focaveis = [...html.matchAll(/<(a|button|input|select|textarea)\b[^>]*>/gi)]
  .filter(m => !/tabindex\s*=\s*"-1"/.test(m[0]) && !/\bdisabled\b/.test(m[0]));
const positivos = focaveis.filter(m => /tabindex\s*=\s*"[1-9]/.test(m[0]));
if (positivos.length) erros.push('tabindex positivo quebra a ordem natural');
if (erros.length) { console.error('teclado:', erros.join('; ')); process.exit(1); }
console.log(`teclado ok: ${focaveis.length} focaveis em ordem natural, skip link e foco presentes`);
