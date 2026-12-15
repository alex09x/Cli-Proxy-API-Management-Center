import { isRecord } from '@/utils/helpers';

export interface CreditBudgetDraft {
  id?: string;
  enabled: boolean;
  sharedPool?: boolean;
  budget: string;
  balance: string;
  resetDate: string;
  resetTime?: string;
  resetZone?: string;
  prices: string;
  balanceEdited?: boolean;
}

export function readCreditBudgetDraft(raw?: Record<string, unknown>): CreditBudgetDraft {
  return {
    id: typeof raw?.id === 'string' ? raw.id : undefined,
    enabled: !!raw,
    sharedPool: raw?.['shared-pool'] === true,
    budget: raw ? String(raw['budget-usd'] ?? '') : '',
    balance: raw ? String(raw['balance-usd'] ?? '') : '',
    resetDate: typeof raw?.['reset-date'] === 'string' ? raw['reset-date'] : '',
    resetTime: typeof raw?.['reset-time'] === 'string' ? raw['reset-time'] : '',
    resetZone: typeof raw?.['reset-zone'] === 'string' ? raw['reset-zone'] : '',
    prices: raw?.prices ? JSON.stringify(raw.prices, null, 2) : '',
  };
}

const amount = (value: string) =>
  value.trim() !== '' && Number.isFinite(Number(value)) && Number(value) >= 0;

export function validateCreditBudget(draft?: CreditBudgetDraft): string | null {
  if (!draft?.enabled) return null;
  if (!amount(draft.budget) || !amount(draft.balance)) return 'apiCredits.invalidAmount';
  if (
    draft.resetDate &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(draft.resetDate) ||
      !Number.isFinite(Date.parse(`${draft.resetDate}T00:00:00Z`)) ||
      new Date(`${draft.resetDate}T00:00:00Z`).toISOString().slice(0, 10) !== draft.resetDate)
  ) {
    return 'apiCredits.invalidDate';
  }
  if (draft.resetDate && draft.resetTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.resetTime))
    return 'apiCredits.invalidDate';
  if (draft.prices.trim()) {
    try {
      const prices: unknown = JSON.parse(draft.prices);
      if (!isRecord(prices)) return 'apiCredits.invalidPrices';
      for (const [model, rates] of Object.entries(prices)) {
        if (!model.trim() || !isRecord(rates)) return 'apiCredits.invalidPrices';
        for (const key of ['input', 'output', 'cache-read', 'cache-write']) {
          const rate = rates[key];
          if (rate === undefined && key.startsWith('cache-')) continue;
          if (typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0) {
            return 'apiCredits.invalidPrices';
          }
        }
      }
    } catch {
      return 'apiCredits.invalidPrices';
    }
  }
  return null;
}

/** Only an explicit balance edit moves the accounting baseline. */
export function buildCreditBudget(
  draft?: CreditBudgetDraft,
  existing?: Record<string, unknown>,
  now = () => new Date().toISOString(),
  uuid = () => crypto.randomUUID()
): Record<string, unknown> | undefined {
  if (!draft) return existing;
  if (!draft.enabled) return undefined;
  const error = validateCreditBudget(draft);
  if (error) throw new Error(error);
  const next = { ...existing };
  next.id = existing?.id ?? uuid();
  next['budget-usd'] = Number(draft.budget);
  if (draft.sharedPool) next['shared-pool'] = true;
  else if (draft.sharedPool === false && existing?.['shared-pool'] === true)
    delete next['shared-pool'];
  if (!existing || draft.balanceEdited) {
    next['balance-usd'] = Number(draft.balance);
    next['as-of'] = now();
  }
  if (draft.resetDate) next['reset-date'] = draft.resetDate;
  else delete next['reset-date'];
  if (draft.resetDate && draft.resetTime) {
    next['reset-time'] = draft.resetTime;
    if (draft.resetZone) next['reset-zone'] = draft.resetZone;
  } else {
    delete next['reset-time'];
    delete next['reset-zone'];
  }
  // Preserve opaque price metadata when the advanced control was untouched.
  const originalPrices = existing?.prices ? JSON.stringify(existing.prices, null, 2) : '';
  if (draft.prices !== originalPrices) {
    if (draft.prices.trim()) next.prices = JSON.parse(draft.prices);
    else delete next.prices;
  }
  return next;
}
