// A46 — fuzzing dos schemas de entrada da API (fast-check) (baseline v2.9).
//
// O alvo são os schemas Zod de src/schemas.ts — a fronteira de validação
// (A9) de tudo que chega de fora (incidentes, prazos, CNPJs). O fuzzer
// exige que `safeParse` NUNCA lance exceção em JSON arbitrário e que
// `cnpjValido` NUNCA lance em string arbitrária, sempre devolvendo um
// booleano.
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  AtualizarIncidenteSchema,
  AvaliarRiscoSchema,
  cnpjValido,
  CriarIncidenteSchema,
  FeriadosQuerySchema,
  IdParamsSchema,
  ListarQuerySchema,
  PrazoSchema,
  TransicaoSchema,
} from '../src/schemas';

const RUNS = Number(process.env.FUZZ_RUNS ?? 1000);

const SCHEMAS = [
  AtualizarIncidenteSchema,
  AvaliarRiscoSchema,
  CriarIncidenteSchema,
  FeriadosQuerySchema,
  IdParamsSchema,
  ListarQuerySchema,
  PrazoSchema,
  TransicaoSchema,
] as const;

describe('fuzz: schemas de entrada', () => {
  it('safeParse nunca lança exceção em JSON arbitrário', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (raw) => {
        for (const schema of SCHEMAS) {
          const result = schema.safeParse(raw);
          expect(typeof result.success).toBe('boolean');
        }
      }),
      { numRuns: RUNS },
    );
  });

  it('cnpjValido nunca lança e sempre devolve booleano', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 100 }), (raw) => {
        expect(typeof cnpjValido(raw)).toBe('boolean');
      }),
      { numRuns: RUNS },
    );
  });
});
