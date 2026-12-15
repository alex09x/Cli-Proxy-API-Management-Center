import { apiClient } from './client';
import { isRecord } from '@/utils/helpers';

export interface ProviderBudgetEstimate {
  id: string;
  provider: 'claude' | 'codex';
  budgetUsd: number;
  balanceUsd: number;
  spentUsd: number;
  nextResetAt: string | null;
  unpricedRequests: number;
}

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** Project only the public accounting fields; never retain arbitrary response data. */
export function normalizeProviderBudgets(data: unknown): ProviderBudgetEstimate[] {
  if (!isRecord(data) || !Array.isArray(data.items)) return [];
  return data.items.flatMap((item): ProviderBudgetEstimate[] => {
    if (
      !isRecord(item) ||
      typeof item.id !== 'string' ||
      !item.id ||
      (item.provider !== 'claude' && item.provider !== 'codex') ||
      !finite(item.budget_usd) ||
      item.budget_usd < 0 ||
      !finite(item.balance_usd) ||
      !finite(item.spent_usd) ||
      item.spent_usd < 0 ||
      !Number.isSafeInteger(item.unpriced_requests) ||
      Number(item.unpriced_requests) < 0
    )
      return [];
    return [
      {
        id: item.id,
        provider: item.provider,
        budgetUsd: item.budget_usd,
        balanceUsd: item.balance_usd,
        spentUsd: item.spent_usd,
        nextResetAt:
          typeof item.next_reset_at === 'string' && Number.isFinite(Date.parse(item.next_reset_at))
            ? item.next_reset_at
            : null,
        unpricedRequests: Number(item.unpriced_requests),
      },
    ];
  });
}

export const providerBudgetsApi = {
  async list() {
    return normalizeProviderBudgets(await apiClient.get('/provider-budgets'));
  },
};
