import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
const css = readFileSync('demo/styles.css', 'utf8');
describe('personalidade onda 3', () => { it('ofício oficial', () => { expect(css).toContain('Personalidade onda 3'); }); });
