import type { Config } from '@/types';
import type { ProviderBudgetEstimate } from '@/services/api/providerBudgets';
import { isRecord } from '@/utils/helpers';

export interface CreditTarget {
  name?: string;
  provider: 'claude' | 'codex';
  connection: number;
  key: number;
}

export interface ConfiguredCredit extends CreditTarget {
  id: string;
  sharedPool?: boolean;
  budgetUsd: number;
  balanceUsd: number;
  resetDate?: string;
  resetTime?: string;
  asOf?: string;
}

function connectionName(group: Record<string, unknown>): string | undefined {
  const name = typeof group.name === 'string' ? group.name.trim() : '';
  if (!name || name.length > 72 || /^(?:sk-|bearer )/i.test(name)) return;
  if (
    Array.isArray(group.keys) &&
    group.keys.some(
      (k) =>
        isRecord(k) &&
        typeof k['api-key'] === 'string' &&
        k['api-key'] &&
        name.includes(k['api-key'])
    )
  )
    return;
  return name;
}

// A missing budget is not a zero balance. Keep unconfigured keys discoverable.
export function pendingCreditKeys(config: Config | null): CreditTarget[] {
  const result: CreditTarget[] = [];
  for (const provider of ['claude', 'codex'] as const) {
    const groups = config?.providerGroups?.[provider];
    if (!Array.isArray(groups)) continue;
    groups.forEach((group, connection) => {
      if (!isRecord(group) || !Array.isArray(group.keys)) return;
      group.keys.forEach((member, key) => {
        if (!isRecord(member) || member['credit-budget'] != null) return;
        if (typeof member['api-key'] !== 'string' || !member['api-key'].trim()) return;
        result.push({
          provider,
          name: connectionName(group),
          connection: connection + 1,
          key: key + 1,
        });
      });
    });
  }
  return result;
}

export function configuredCredits(config: Config | null): ConfiguredCredit[] {
  return (['claude', 'codex'] as const).flatMap((provider) => {
    const groups = config?.providerGroups?.[provider];
    if (!Array.isArray(groups)) return [];
    return groups.flatMap((group, connection) => {
      if (!isRecord(group) || !Array.isArray(group.keys)) return [];
      return group.keys.flatMap((key, index): ConfiguredCredit[] => {
        const budget = isRecord(key) ? key['credit-budget'] : undefined;
        if (
          !isRecord(budget) ||
          typeof budget.id !== 'string' ||
          !budget.id ||
          typeof budget['budget-usd'] !== 'number' ||
          !Number.isFinite(budget['budget-usd']) ||
          budget['budget-usd'] < 0 ||
          typeof budget['balance-usd'] !== 'number' ||
          !Number.isFinite(budget['balance-usd'])
        )
          return [];
        return [
          {
            id: budget.id,
            sharedPool: budget['shared-pool'] === true,
            name: connectionName(group),
            provider,
            connection: connection + 1,
            key: index + 1,
            budgetUsd: budget['budget-usd'],
            balanceUsd: budget['balance-usd'],
            resetDate: typeof budget['reset-date'] === 'string' ? budget['reset-date'] : undefined,
            resetTime: typeof budget['reset-time'] === 'string' ? budget['reset-time'] : undefined,
            asOf: typeof budget['as-of'] === 'string' ? budget['as-of'] : undefined,
          },
        ];
      });
    });
  });
}

export function matchCreditEstimate(credit: ConfiguredCredit, estimates: ProviderBudgetEstimate[]) {
  const matches = estimates.filter(
    (item) => item.id === credit.id && item.provider === credit.provider
  );
  return matches.length === 1 ? matches[0] : undefined;
}

export function creditPercent(balance: number, budget: number): number {
  return budget > 0 ? Math.max(0, Math.min(100, (balance / budget) * 100)) : 0;
}
