// Elevação onda 11 (16/12/2026): guarda anti-innerHTML dinâmico,
// anti-monolito de UI em src (>800 linhas) e frescor de dados (A87/A88/A89).
// Pausa de design 10:26: nenhum arquivo de interface alterado nesta onda.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const RAIZ = process.cwd();
const SRC = join(RAIZ, "src");

function arquivos(dir: string): string[] {
  const out: string[] = [];
  for (const nome of readdirSync(dir)) {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) out.push(...arquivos(caminho));
    else if (/\.(js|mjs|ts|tsx|jsx|html)$/.test(nome) && !/\.test\./.test(nome)) out.push(caminho);
  }
  return out;
}

describe("elevação — innerHTML seguro e monolito de UI", () => {
  it("nenhum innerHTML/outerHTML/document.write/dangerouslySetInnerHTML em src", () => {
    for (const arquivo of arquivos(SRC)) {
      const codigo = readFileSync(arquivo, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "");
      expect(codigo, arquivo).not.toMatch(/\.(innerHTML|outerHTML)\s*\+?=/);
      expect(codigo, arquivo).not.toMatch(/document\.write\s*\(/);
      expect(codigo, arquivo).not.toContain("dangerouslySetInnerHTML");
    }
  });

  it("nenhum arquivo de código em src acima de 800 linhas", () => {
    for (const arquivo of arquivos(SRC)) {
      const linhas = readFileSync(arquivo, "utf8").split("\n").length;
      expect(linhas, arquivo).toBeLessThanOrEqual(800);
    }
  });
});

describe("elevação — frescor de dados", () => {
  it("feriados são regra computada por lei, sem dataset que vence", async () => {
    const { feriadosNacionais } = await import("../src/domain/feriados.js");
    const ano = new Date().getUTCFullYear();
    for (const a of [ano, ano + 1, ano + 2]) {
      expect(feriadosNacionais(a).length).toBeGreaterThanOrEqual(10);
    }
    expect(existsSync(join(RAIZ, "data"))).toBe(false);
  });
});

