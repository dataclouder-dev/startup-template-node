type Env = Record<string, string | undefined>;

export const isProduction = (env: Env = process.env): boolean => env.NODE_ENV === 'production';

/** Swagger lists every route and DTO, so a deployed API never serves it. */
export const isSwaggerEnabled = (env: Env = process.env): boolean => !isProduction(env);

/** Sessions use cookies: in production only the listed origins may call. Development accepts any. */
export function resolveCorsOrigin(env: Env = process.env): boolean | string[] {
  const origins = (env.CORS_ORIGINS ?? '')
    .split(',')
    .map(origin => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  if (origins.length) return origins;
  return !isProduction(env);
}

/** A short signing key can be guessed offline from any token, so the API refuses to start with one. */
export function assertProductionSecrets(env: Env = process.env): void {
  if (isProduction(env) && (env.JWT_SECRET ?? '').length < 32) {
    throw new Error('JWT_SECRET must have at least 32 characters in production (openssl rand -hex 32).');
  }
}
