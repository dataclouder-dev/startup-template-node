import { AppToken, PlanType, RolType, hasRolClaim } from '@dataclouder/nest-auth';
import type { ISceneCard } from '@dataclouder/nest-agent-cards';
import {
  IRoleplayPlace,
  ROLEPLAY_THINKING_LEVELS,
  RoleplayModuleOptions,
  RoleplayQuotaRule,
  RoleplayQuotaService,
  RoleplayThinkingLevel,
  parseRoleplayQuotaMode,
} from '@dataclouder/nest-roleplay';

const DEFAULT_FREE_DAILY_TURNS = 5;
const DEFAULT_PREMIUM_DAILY_TURNS = 100;
const DEFAULT_ROLEPLAY_MODEL = 'gemini-4-hydrogen';

export interface SceneReader {
  findOneByQuery(query: Record<string, unknown>): Promise<unknown>;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function resolveRoleplayThinkingLevel(raw: string | undefined): RoleplayThinkingLevel | undefined {
  const normalized = raw?.trim().toLowerCase();
  if (!normalized) return 'low';
  if (normalized === 'off' || normalized === 'none' || normalized === 'default') return undefined;
  return (ROLEPLAY_THINKING_LEVELS as readonly string[]).includes(normalized) ? (normalized as RoleplayThinkingLevel) : 'low';
}

const urlOf = (asset: unknown): string | undefined => {
  const url = (asset as { url?: unknown } | undefined)?.url;
  return typeof url === 'string' && url ? url : undefined;
};

/** Maps a SceneCard entity into the place snapshot consumed by RoleplayModule simulations. */
export function placeOfScene(scene: ISceneCard): IRoleplayPlace {
  const images = (scene.library?.['images'] as unknown[] | undefined) ?? [];
  const coverUrl = urlOf(images[0]) ?? urlOf(scene.assets?.['banner']) ?? urlOf(scene.assets?.['image']);
  return {
    id: String(scene.id ?? scene._id),
    name: scene.name,
    scenario: scene.staging?.scenario,
    atmosphere: scene.staging?.mood,
    ...(coverUrl ? { coverUrl } : {}),
  };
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
 * Política genérica de roleplay y simulaciones para `startup-template`
 * (`api/roleplay/conversations` y `api/roleplay/simulations`).
 *
 * - Guarda cada turno en `roleplay_conversations` con su consumo de tokens.
 * - Protege los costos unitarios de IA desde el día 1 con `RoleplayQuotaService`:
 *   plan gratuito -> HTTP 402 (`plan_limit_reached`), plan pagado -> HTTP 429 (`fair_use_limit_reached`),
 *   admin -> ilimitado.
 * - Simulaciones: todos los usuarios autenticados pueden listar vistas previas y jugar cualquier simulación;
 *   solo los administradores pueden crear, editar o eliminar simulaciones.
 * - Resuelve `sceneCardId` contra `SceneCardService` para inyectar el lugar y su portada.
 * - Separa métricas en `ai-services` / `key-balancer` por `APP_ID`.
 */
export function templateRoleplayOptions(quotaService: RoleplayQuotaService, scenes?: SceneReader): RoleplayModuleOptions {
  const quotaHooks = quotaService.createHooks({
    scope: 'user',
    mode: () => parseRoleplayQuotaMode(process.env.ROLEPLAY_QUOTA_MODE || 'enforce'),
    resolveRule: ({ token }) => resolveTemplateRoleplayQuotaRule(token),
  });

  const tierType = process.env.ROLEPLAY_KEY_TIER?.trim() || undefined;
  const defaultModel = process.env.ROLEPLAY_DEFAULT_MODEL?.trim() || DEFAULT_ROLEPLAY_MODEL;
  const scorecardModel = process.env.ROLEPLAY_SCORECARD_MODEL?.trim() || defaultModel;

  return {
    persistence: 'always',
    defaultModel,
    scorecardModel,
    turnThinkingLevel: resolveRoleplayThinkingLevel(process.env.ROLEPLAY_TURN_THINKING_LEVEL),
    scorecardThinkingLevel: resolveRoleplayThinkingLevel(process.env.ROLEPLAY_SCORECARD_THINKING_LEVEL),
    aiServices: {
      baseUrl: process.env.AI_SERVICES_HOST,
      masterToken: process.env.AI_SERVICES_MASTER_TOKEN || process.env.AI_SERVICES_API_KEY,
      consumer: process.env.APP_ID || 'startup-template',
      feature: 'roleplay',
      ...(tierType ? { tierType } : {}),
    },
    resolveOwner: (_request, token) => ({ userId: token?.userId || token?.uid }),
    readScope: (owner, token) => (hasRolClaim(token?.roles, RolType.Admin) ? {} : { userId: owner.userId }),
    canCreateSimulation: (_owner, token) => hasRolClaim(token?.roles, RolType.Admin),
    simulationScope: (_owner, token, action) => {
      if (action === 'read' || hasRolClaim(token?.roles, RolType.Admin)) return {};
      return { id: { $in: [] } };
    },
    resolveScene: async sceneCardId => {
      if (!scenes || !/^[a-f0-9]{24}$/i.test(sceneCardId)) return null;
      const scene = (await scenes.findOneByQuery({ _id: sceneCardId })) as ISceneCard | null;
      return scene ? placeOfScene(scene) : null;
    },
    ...quotaHooks,
  };
}
