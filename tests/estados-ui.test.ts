// @vitest-environment jsdom
/**
 * Estados da UI da demo (A95): carregando (linhas "Carregando…" do HTML
 * substituídas no init), vazio (data do prazo vazia pede a data; lista
 * sem incidentes tem mensagem própria no código) e erro (prazo com data
 * inválida lança erro claro no núcleo; UI marca .erro e segue utilizável).
 * Executa demo/demo.js de verdade sobre o corpo real de demo/index.html.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { calcularPrazo } from '../demo/demo-core.js';

// jsdom injeta document/Event; tsconfig do projeto é Node (sem lib dom),
// então o mínimo do DOM usado aqui é tipado localmente.
interface ElementoMinimo {
  textContent: string;
  innerHTML: string;
  hidden: boolean;
  value?: string;
  classList: { contains: (classe: string) => boolean };
  dispatchEvent: (evento: unknown) => boolean;
}
interface DocumentoMinimo {
  body: ElementoMinimo;
  getElementById: (id: string) => ElementoMinimo | null;
}
const doc = (globalThis as unknown as { document: DocumentoMinimo }).document;
const html = readFileSync(join(process.cwd(), 'demo', 'index.html'), 'utf8');

beforeAll(async () => {
  // Extrai o corpo e remove os <script> por posição (sem regex de
  // sanitização — CodeQL js/bad-tag-filter): o HTML é do próprio repo,
  // mas a remoção tem que ser completa e à prova de tag aninhada.
  const inicio = html.indexOf('<body>') + '<body>'.length;
  const fim = html.lastIndexOf('</body>');
  let corpo = html.slice(inicio, fim);
  for (;;) {
    const abre = corpo.indexOf('<script');
    if (abre === -1) break;
    const fecha = corpo.indexOf('</script>', abre);
    if (fecha === -1) { corpo = corpo.slice(0, abre); break; }
    corpo = corpo.slice(0, abre) + corpo.slice(fecha + '</script>'.length);
  }
  doc.body.innerHTML = corpo;
  await import('../demo/demo.js');
});

describe('estados da UI da demo — carregando, vazio, erro (A95)', () => {
  it('carregando: placeholder do HTML substituído pelos dados no init', () => {
    expect(html).toContain('Carregando…');
    expect(doc.getElementById('tabela-incidentes')!.textContent)
      .not.toContain('Carregando…');
    expect(doc.getElementById('tabela-incidentes')!.textContent).toContain('Ver');
  });

  it('vazio: prazo sem data pede a data e marca erro recuperável', () => {
    const campo = doc.getElementById('prazo-data')!;
    campo.value = '';
    doc.getElementById('form-prazo')!
      .dispatchEvent(new (globalThis as unknown as { Event: new (tipo: string, init?: object) => unknown }).Event('submit', { cancelable: true }));
    const resultado = doc.getElementById('resultado-prazo')!;
    expect(resultado.textContent).toContain('Informe a data do conhecimento');
    expect(resultado.classList.contains('erro')).toBe(true);
    expect(resultado.hidden).toBe(false);
  });

  it('erro: data inválida no núcleo lança erro claro, sem resultado falso', () => {
    expect(() => calcularPrazo({ dataConhecimento: 'não-é-data' })).toThrow();
    // recuperação: cálculo válido continua funcionando depois do erro
    const ok = calcularPrazo({ dataConhecimento: '2026-12-09', hoje: '2026-12-09' });
    expect(ok.dataLimite).toBeTruthy();
  });
});
