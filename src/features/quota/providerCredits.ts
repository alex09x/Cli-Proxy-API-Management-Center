import type { Config } from '@/types';
import type { ProviderBudgetEstimate } from '@/services/api/providerBudgets';
import { isRecord } from '@/utils/helpers';

export interface ConfiguredCredit {
  id: string;
  provider: 'claude' | 'codex';
  connection: number;
  key: number;
  budgetUsd: number;
  balanceUsd: number;
  resetDate?: string;
  asOf?: string;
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
            provider,
            connection: connection + 1,
            key: index + 1,
            budgetUsd: budget['budget-usd'],
            balanceUsd: budget['balance-usd'],
            resetDate: typeof budget['reset-date'] === 'string' ? budget['reset-date'] : undefined,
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
