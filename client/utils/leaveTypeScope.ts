/**
 * Mirrors server/modules/leave/leave.service.js userMatchesLeaveTypeScope for client-side display.
 */

export function parseLeaveRulesJson(value: unknown): Record<string, unknown> {
  if (value == null) return {};
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  if (typeof value === 'object') return value as Record<string, unknown>;
  return {};
}

/**
 * Whether this user may have / see balances for this leave type (usage_rules.applicable_scope).
 */
export function userMatchesLeaveTypeUsageScope(
  userId: number,
  teamId: number | null | undefined,
  usageRulesRaw: unknown
): boolean {
  const usageRules = parseLeaveRulesJson(usageRulesRaw);
  const scope = String((usageRules as { applicable_scope?: string }).applicable_scope || 'ALL').toUpperCase();
  if (scope !== 'PARTIAL') return true;
  const targetType =
    (usageRules as { applicable_target_type?: string }).applicable_target_type === 'DEPARTMENT'
      ? 'DEPARTMENT'
      : 'EMPLOYEE';
  if (targetType === 'EMPLOYEE') {
    const applicableUserIds = Array.isArray((usageRules as { applicable_user_ids?: unknown[] }).applicable_user_ids)
      ? (usageRules as { applicable_user_ids: unknown[] }).applicable_user_ids
          .map((item) => Number(item))
          .filter((n) => !Number.isNaN(n))
      : [];
    return applicableUserIds.length > 0 && applicableUserIds.includes(userId);
  }
  const tid = Number(teamId || 0);
  const applicableTeamIds = Array.isArray((usageRules as { applicable_team_ids?: unknown[] }).applicable_team_ids)
    ? (usageRules as { applicable_team_ids: unknown[] }).applicable_team_ids
        .map((item) => Number(item))
        .filter((n) => !Number.isNaN(n))
    : [];
  return applicableTeamIds.length > 0 && tid > 0 && applicableTeamIds.includes(tid);
}
