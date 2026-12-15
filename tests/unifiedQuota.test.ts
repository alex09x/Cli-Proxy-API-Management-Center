import { test, expect } from 'bun:test';
import '@/i18n';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QuotaHeader } from '@/features/quota/components/QuotaHeader';
import { normalizeConfigResponse } from '@/services/api/transformers';
import { buildTabCounts, classifyQuotaFiles, paginate } from '@/features/quota/logic';
import {
  mergeQuotaRows,
  selectQuotaRows,
  refreshQuotaSources,
  fileRows,
} from '@/features/quota/unifiedQuota';
import type { AuthFileItem } from '@/types';

const key = (name: string) => ({
  name,
  keys: [
    {
      'api-key': 'not-public',
      'credit-budget': {
        id: name,
        'budget-usd': 200,
        'balance-usd': 197,
        'as-of': '2026-12-10T00:00:00Z',
      },
    },
  ],
});
const cfg = normalizeConfigResponse({
  'api-keys': {
    claude: [key('ant'), key('ant2')],
    codex: [key('codex-api')],
  },
});
const accounts = classifyQuotaFiles(
  ['claude', 'codex', 'claude', 'codex'].map(
    (provider, i) => ({ provider, name: provider + i + '.json' }) as AuthFileItem
  )
);
const rows = mergeQuotaRows(accounts, cfg, [
  {
    provider: 'codex',
    id: 'codex-api',
    balanceUsd: 0,
    budgetUsd: 200,
    spentUsd: 197,
    nextResetAt: '2027-01-01T00:00:00Z',
    unpricedRequests: 0,
  },
]);
test('one quota grid counts, searches and paginates both types without exposing a key', () => {
  expect(buildTabCounts(rows)).toMatchObject({ all: 7, claude: 4, codex: 3 });
  expect(rows.map((r) => r.type)).toEqual([
    'claude',
    'claude',
    'claude',
    'claude',
    'codex',
    'codex',
    'codex',
  ]);
  expect(JSON.stringify(rows)).not.toContain('not-public');
  expect(selectQuotaRows(rows, 'claude', 'ant2', 'default', () => null)).toHaveLength(1);
  expect(selectQuotaRows(rows, 'codex', 'ant2', 'default', () => null)).toHaveLength(0);
  const sorted = selectQuotaRows(rows, 'all', '', 'soonest', () => null);
  expect(sorted[0]).toMatchObject({ credit: { name: 'codex-api' }, estimate: { balanceUsd: 0 } });
  expect(fileRows(paginate(rows, 1, 4).pageItems)).toHaveLength(2);
  expect(fileRows(rows)).toEqual(accounts);
});
test('the page button reloads subscriptions, the current config and balances on every press', async () => {
  const calls: string[] = [];
  const press = () =>
    refreshQuotaSources(
      async () => {
        calls.push('files');
      },
      async (force) => {
        calls.push('credits:' + force);
      }
    );
  await press();
  await press();
  expect(calls).toEqual(['files', 'credits:true', 'files', 'credits:true']);
  expect(
    renderToStaticMarkup(
      createElement(QuotaHeader, {
        totalCount: 7,
        loadedCount: 3,
        attentionCount: 0,
        refreshing: true,
        disableControls: false,
        onRefreshPage: press,
      })
    )
  ).toContain('disabled');
});
test('credit-only pages never ask the subscription API to probe keys', () => {
  const pending = mergeQuotaRows(
    [],
    normalizeConfigResponse({
      'api-keys': { claude: [{ name: 'spare', keys: [{ 'api-key': 'never-echo' }] }] },
    }),
    []
  );
  expect(pending).toHaveLength(1);
  expect(fileRows(pending)).toEqual([]);
  expect(JSON.stringify(pending)).not.toContain('never-echo');
});
