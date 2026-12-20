import { AppToken, PlanType, RolType } from '@dataclouder/nest-auth';
import { RoleplayQuotaService } from '@dataclouder/nest-roleplay';
import {
  isActivePaidPlan,
  placeOfScene,
  resolveRoleplayThinkingLevel,
  resolveTemplateRoleplayQuotaRule,
  templateRoleplayOptions,
} from './roleplay.config';

function makeToken(overrides: Partial<AppToken> = {}): AppToken {
  return {
    uid: 'user-1',
    userId: 'user-1',
    email: 'user@example.com',
    ...overrides,
  } as AppToken;
}

describe('resolveTemplateRoleplayQuotaRule', () => {
  const now = new Date('2026-11-28T12:00:00.000Z');

  it('allows unlimited turns for admins with permanent role', () => {
    const token = makeToken({ roles: { [RolType.Admin]: null } as any });
    expect(resolveTemplateRoleplayQuotaRule(token, {}, now)).toBeNull();
  });

  it('does not bypass quota for expired admin role', () => {
    const token = makeToken({ roles: { [RolType.Admin]: '2020-01-01T00:00:00.000Z' } as any });
    expect(resolveTemplateRoleplayQuotaRule(token, {}, now)).toMatchObject({
      dailyTurns: 5,
      kind: 'plan_limit',
    });
  });

  it('applies plan_limit (402) with default 5 turns for free users', () => {
    const token = makeToken();
    const rule = resolveTemplateRoleplayQuotaRule(token, {}, now);
    expect(rule).toMatchObject({
      dailyTurns: 5,
      kind: 'plan_limit',
      label: 'free',
    });
  });

  it('applies fair_use (429) for active premium users', () => {
    const token = makeToken({
      plan: { type: PlanType.Premium, exp: '2026-12-28T00:00:00.000Z' } as any,
    });
    expect(isActivePaidPlan(token, now)).toBe(true);
    const rule = resolveTemplateRoleplayQuotaRule(token, { ROLEPLAY_PREMIUM_DAILY_TURNS: '150' }, now);
    expect(rule).toMatchObject({
      dailyTurns: 150,
      kind: 'fair_use',
      label: PlanType.Premium,
    });
  });

  it('falls back to free plan_limit when premium plan is expired', () => {
    const token = makeToken({
      plan: { type: PlanType.Premium, exp: '2026-11-01T00:00:00.000Z' } as any,
    });
    expect(isActivePaidPlan(token, now)).toBe(false);
    const rule = resolveTemplateRoleplayQuotaRule(token, { ROLEPLAY_FREE_DAILY_TURNS: '3' }, now);
    expect(rule).toMatchObject({
      dailyTurns: 3,
      kind: 'plan_limit',
      label: 'free',
    });
  });
});

describe('templateRoleplayOptions (simulations & scenes)', () => {
  const quotaStub = {
    createHooks: jest.fn(() => ({})),
  } as unknown as RoleplayQuotaService;

  it('maps thinking level env strings safely', () => {
    expect(resolveRoleplayThinkingLevel(undefined)).toBe('low');
    expect(resolveRoleplayThinkingLevel('off')).toBeUndefined();
    expect(resolveRoleplayThinkingLevel('default')).toBeUndefined();
    expect(resolveRoleplayThinkingLevel('medium')).toBe('medium');
    expect(resolveRoleplayThinkingLevel('invalid')).toBe('low');
  });

  it('allows all users to read simulations and restricts create/write to admins', () => {
    const options = templateRoleplayOptions(quotaStub);
    const regularToken = makeToken();
    const adminToken = makeToken({ roles: { [RolType.Admin]: null } as any });

    expect(options.canCreateSimulation?.({ userId: 'u1' }, regularToken)).toBe(false);
    expect(options.canCreateSimulation?.({ userId: 'u1' }, adminToken)).toBe(true);

    expect(options.simulationScope?.({ userId: 'u1' }, regularToken, 'read')).toEqual({});
    expect(options.simulationScope?.({ userId: 'u1' }, regularToken, 'write')).toEqual({ id: { $in: [] } });
    expect(options.simulationScope?.({ userId: 'u1' }, adminToken, 'write')).toEqual({});
  });

  it('resolves valid SceneCard ids into IRoleplayPlace snapshots and ignores invalid ids', async () => {
    const sceneId = '6b1f2680a0e23d75146a68b2';
    const scene = {
      _id: sceneId,
      name: 'Café del centro',
      staging: { scenario: 'Una mesa junto a la ventana.', mood: 'calm' },
      library: { images: [{ url: 'https://cdn.example.com/cafe.webp' }] },
    };
    const sceneReader = {
      findOneByQuery: jest.fn(async (q: Record<string, unknown>) => (q._id === sceneId ? scene : null)),
    };

    const options = templateRoleplayOptions(quotaStub, sceneReader);
    const owner = { userId: 'u1' };
    const token = makeToken();

    expect(await options.resolveScene?.('not-an-object-id', owner, token, {})).toBeNull();
    expect(sceneReader.findOneByQuery).not.toHaveBeenCalled();

    const place = await options.resolveScene?.(sceneId, owner, token, {});
    expect(place).toEqual(placeOfScene(scene as any));
    expect(place).toEqual({
      id: sceneId,
      name: 'Café del centro',
      scenario: 'Una mesa junto a la ventana.',
      atmosphere: 'calm',
      coverUrl: 'https://cdn.example.com/cafe.webp',
    });
  });
});
