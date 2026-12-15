import type { Config } from '@/types';
import type { ProviderBudgetEstimate } from '@/services/api/providerBudgets';
import { QUOTA_TAB_ORDER, type QuotaSortMode, type QuotaTabId } from './constants';
import { filterEntriesBySearch, sortQuotaEntries, type QuotaFileEntry } from './logic';
import {
  configuredCredits,
  matchCreditEstimate,
  pendingCreditKeys,
  type CreditTarget,
  type ConfiguredCredit,
} from './providerCredits';

export type KeyRow = {
  type: CreditTarget['provider'];
  credit: CreditTarget | ConfiguredCredit;
  estimate?: ProviderBudgetEstimate;
};
type Row = QuotaFileEntry | KeyRow;

export function mergeQuotaRows(
  files: QuotaFileEntry[],
  config: Config | null,
  estimates: ProviderBudgetEstimate[]
): Row[] {
  const keys: KeyRow[] = [
    ...configuredCredits(config).map((credit) => ({
      type: credit.provider,
      credit,
      estimate: matchCreditEstimate(credit, estimates),
    })),
    ...pendingCreditKeys(config).map((credit) => ({ type: credit.provider, credit })),
  ];
  keys.sort((a, b) => a.credit.connection - b.credit.connection || a.credit.key - b.credit.key);
  const all = [...files, ...keys];
  return QUOTA_TAB_ORDER.flatMap((type) => all.filter((row) => row.type === type));
}

export function fileRows(rows: Row[]) {
  return rows.filter((r): r is QuotaFileEntry => 'file' in r);
}

export function selectQuotaRows(
  rows: Row[],
  tab: QuotaTabId,
  search: string,
  sort: QuotaSortMode,
  recovery: (file: QuotaFileEntry) => number | null
) {
  const q = search.trim().toLowerCase();
  const matches = rows.filter((row) => {
    if (tab !== 'all' && row.type !== tab) return false;
    if (!q) return true;
    if ('file' in row) return filterEntriesBySearch([row], q).length > 0;
    return [row.credit.name, row.type, 'api key'].some((s) => s?.toLowerCase().includes(q));
  });
  return sortQuotaEntries(matches, sort, (row) => {
    if ('file' in row) return recovery(row);
    const date = row.estimate?.nextResetAt;
    return date ? Date.parse(date) : null;
  });
}

// A single action reloads both sources even on pages with no OAuth credentials.
export async function refreshQuotaSources(
  files: () => Promise<void>,
  credits: (force: boolean) => Promise<void>
) {
  await Promise.all([files(), credits(true)]);
}
