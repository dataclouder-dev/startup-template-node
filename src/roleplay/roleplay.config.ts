import { AppToken, PlanType, RolType, hasRolClaim } from '@dataclouder/nest-auth';
import {
  RoleplayModuleOptions,
  RoleplayQuotaRule,
  RoleplayQuotaService,
  parseRoleplayQuotaMode,
} from '@dataclouder/nest-roleplay';

const DEFAULT_FREE_DAILY_TURNS = 5;
const DEFAULT_PREMIUM_DAILY_TURNS = 100;

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function isActivePaidPlan(token: AppToken | undefined, now = new Date()): boolean {
  const plan = token?.plan;
  if (!plan || (plan.type !== PlanType.Premium && plan.type !== PlanType.Trial)) {
    return false;
  }
  if (plan.exp === null || plan.exp === undefined) {
    return true;
  }
  const expiresAt = new Date(plan.exp);
  return Number.isFinite(expiresAt.getTime()) && expiresAt > now;
}

export function resolveTemplateRoleplayQuotaRule(
  token: AppToken | undefined,
  env: NodeJS.ProcessEnv = process.env,
  now = new Date(),
): RoleplayQuotaRule | null {
  if (hasRolClaim(token?.roles, RolType.Admin)) {
    return null;
  }

  if (isActivePaidPlan(token, now)) {
    const dailyTurns = parsePositiveInt(env.ROLEPLAY_PREMIUM_DAILY_TURNS, DEFAULT_PREMIUM_DAILY_TURNS);
    return {
      dailyTurns,
      kind: 'fair_use',
      label: token?.plan?.type || 'premium',
      errorMessage: 'Alcanzaste el límite diario de uso justo',
      explanation: 'Tu cuota diaria se restablecerá mañana automáticamente.',
    };
  }

  const dailyTurns = parsePositiveInt(env.ROLEPLAY_FREE_DAILY_TURNS, DEFAULT_FREE_DAILY_TURNS);
  return {
    dailyTurns,
    kind: 'plan_limit',
    label: 'free',
    errorMessage: 'Alcanzaste tus turnos gratuitos de hoy',
    explanation: 'Actualiza a Premium para seguir practicando sin interrupciones.',
  };
}

/**
 * Política genérica de roleplay para `startup-template` (`api/roleplay/conversations`).
 *
 * - Guarda cada turno en `roleplay_conversations` con su consumo de tokens.
 * - Protege los costos unitarios de IA desde el día 1 con `RoleplayQuotaService`:
 *   plan gratuito -> HTTP 402 (`plan_limit_reached`), plan pagado -> HTTP 429 (`fair_use_limit_reached`),
 *   admin -> ilimitado.
 * - Separa métricas en `ai-services` / `key-balancer` por `APP_ID`.
 */
export function templateRoleplayOptions(quotaService: RoleplayQuotaService): RoleplayModuleOptions {
  const quotaHooks = quotaService.createHooks({
    scope: 'user',
    mode: () => parseRoleplayQuotaMode(process.env.ROLEPLAY_QUOTA_MODE || 'enforce'),
    resolveRule: ({ token }) => resolveTemplateRoleplayQuotaRule(token),
  });

  return {
    persistence: 'always',
    aiServices: {
      baseUrl: process.env.AI_SERVICES_HOST,
      masterToken: process.env.AI_SERVICES_MASTER_TOKEN || process.env.AI_SERVICES_API_KEY,
      consumer: process.env.APP_ID || 'startup-template',
      feature: 'roleplay',
    },
    resolveOwner: (_request, token) => ({ userId: token?.userId || token?.uid }),
    readScope: (owner, token) => (hasRolClaim(token?.roles, RolType.Admin) ? {} : { userId: owner.userId }),
    ...quotaHooks,
  };
}
