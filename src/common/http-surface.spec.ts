import { assertProductionSecrets, isSwaggerEnabled, resolveCorsOrigin } from './http-surface';

const production = { NODE_ENV: 'production' };

describe('http surface', () => {
  it('closes Swagger and unknown origins in production', () => {
    expect(isSwaggerEnabled(production)).toBe(false);
    expect(resolveCorsOrigin(production)).toBe(false);
    expect(resolveCorsOrigin({ ...production, CORS_ORIGINS: 'https://a.dev/, https://b.dev' })).toEqual(['https://a.dev', 'https://b.dev']);
  });

  it('stays open in development', () => {
    expect(isSwaggerEnabled({})).toBe(true);
    expect(resolveCorsOrigin({})).toBe(true);
  });

  it('refuses a missing or short signing key only in production', () => {
    expect(() => assertProductionSecrets(production)).toThrow('JWT_SECRET');
    expect(() => assertProductionSecrets({ ...production, JWT_SECRET: 'short' })).toThrow('JWT_SECRET');
    expect(() => assertProductionSecrets({ ...production, JWT_SECRET: 'x'.repeat(32) })).not.toThrow();
    expect(() => assertProductionSecrets({})).not.toThrow();
  });
});
