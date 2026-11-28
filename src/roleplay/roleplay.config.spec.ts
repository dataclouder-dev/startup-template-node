import { AppToken, PlanType, RolType } from '@dataclouder/nest-auth';
import { isActivePaidPlan, resolveTemplateRoleplayQuotaRule } from './roleplay.config';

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
