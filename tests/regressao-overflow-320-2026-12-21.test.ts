/**
 * Regressão 2026-12-21 (AUD-02/A149): em 320px a aba Auditoria ia até
 * 356px (overflow 36) porque .abas não quebrava linha. As abas quebram
 * e cada aba encolhe, sem esconder conteúdo.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

for (const arquivo of ['demo/styles.css', 'src/panel/styles.css']) {
  describe(arquivo, () => {
    const css = readFileSync(arquivo, 'utf8');
    it('.abas quebra linha', () => {
      expect(css).toMatch(/\.abas \{[^}]*flex-wrap: wrap/);
    });
    it('.aba encolhe com alvo de toque de 44px', () => {
      expect(css).toMatch(/\.aba \{[^}]*min-height: 44px/);
      expect(css).toMatch(/\.aba \{[^}]*min-width: 0/);
    });
  });
}
