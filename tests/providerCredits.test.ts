import { afterEach, describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import en from '@/i18n/locales/en.json';
import {
  buildCreditBudget,
  readCreditBudgetDraft,
  validateCreditBudget,
} from '@/features/providers/creditBudget';
import {
  buildProviderGroups,
  buildProviderKeyConfig,
} from '@/features/providers/useProviderWorkbench';
import { BaseProviderForm } from '@/features/providers/sheets/forms/BaseProviderForm';
import { CreditBudgetEditor } from '@/features/providers/sheets/forms/CreditBudgetEditor';
import { normalizeConfigResponse, normalizeProviderGroups } from '@/services/api/transformers';
import { apiClient } from '@/services/api/client';
import { providersApi } from '@/services/api/providers';
import { normalizeProviderBudgets, providerBudgetsApi } from '@/services/api/providerBudgets';
import {
  configuredCredits,
  pendingCreditKeys,
  creditPercent,
  matchCreditEstimate,
} from '@/features/quota/providerCredits';
import { ProviderCreditCard } from '@/features/quota/components/ProviderCredits';
import { QUOTA_CLASS_KEYS, bindQuotaClasses } from '@/features/quota/types';
import type { ProviderKeyConfig } from '@/types';
import type { ProviderEntryFormInput } from '@/features/providers/types';
import { mockConditionalProviderWrites } from './helpers/conditionalProviderWrites';

mockConditionalProviderWrites();
const originalGet = apiClient.get;
const originalPut = apiClient.put;
afterEach(() => {
  apiClient.get = originalGet;
  apiClient.put = originalPut;
});
const i18n = createInstance();
await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
const baseline = {
  id: '6059ada9-bc6d-44ab-b058-f44ad320569d',
  'budget-usd': 200,
  'balance-usd': 155.25,
  'as-of': '2026-12-15T00:00:00Z',
  future: { enabled: true },
  prices: { model: { input: 3, output: 15, 'cache-read': 0.3, 'cache-write': 3.75, future: true } },
};
const group = {
  name: 'Fixture',
  keys: [{ 'api-key': 'fixture-key', 'credit-budget': baseline, opaque: true }],
};
const config = () => normalizeConfigResponse({ 'api-keys': { claude: [group] } });
const input = (creditBudget = readCreditBudgetDraft(baseline)): ProviderEntryFormInput => ({
  apiKey: '',
  name: '',
  baseUrl: '',
  proxyUrl: '',
  prefix: '',
  disabled: false,
  models: [],
  headers: [],
  excludedModelsText: '',
  creditBudget,
});

describe('per-key budget draft', () => {
  test('sharing a key is explicit and never resets its credit ledger', () => {
    const draft = readCreditBudgetDraft(baseline);
    expect(draft.sharedPool).toBe(false);
    const shared = buildCreditBudget({ ...draft, sharedPool: true }, baseline)!;
    expect(shared).toEqual({ ...baseline, 'shared-pool': true });
    const opened = readCreditBudgetDraft(shared);
    expect(opened.sharedPool).toBe(true);
    expect(buildCreditBudget({ ...opened, sharedPool: false }, shared)).toEqual(baseline);
    const data = normalizeConfigResponse({
      'api-keys': {
        claude: [
          { name: 'Anthropic', keys: [{ 'api-key': 'fixture-only', 'credit-budget': shared }] },
        ],
      },
    });
    expect(configuredCredits(data)[0]).toMatchObject({ name: 'Anthropic', sharedPool: true });
  });
  test('absent budgets remain absent and zero is a valid baseline without a renewal', () => {
    expect(buildCreditBudget(undefined)).toBeUndefined();
    const draft = { ...readCreditBudgetDraft(), enabled: true, budget: '0', balance: '0' };
    expect(validateCreditBudget(draft)).toBeNull();
    expect(
      buildCreditBudget(
        draft,
        undefined,
        () => '2026-12-15T00:00:00.000Z',
        () => 'fixture-id'
      )
    ).toEqual({
      id: 'fixture-id',
      'budget-usd': 0,
      'balance-usd': 0,
      'as-of': '2026-12-15T00:00:00.000Z',
    });
  });
  test('unrelated edits and automatic estimates never restore or move the persisted baseline', () => {
    const draft = readCreditBudgetDraft(baseline);
    const withEstimate = { ...draft, balance: '154.22' };
    expect(buildCreditBudget(withEstimate, baseline)).toEqual(baseline);
    const next = buildCreditBudget({ ...draft, budget: '250' }, baseline)!;
    expect(next).toEqual({ ...baseline, 'budget-usd': 250 });
    expect(next.id).toBe(baseline.id);
  });
  test('explicit balance edit moves baseline even when the entered value matches the original', () => {
    const draft = { ...readCreditBudgetDraft(baseline), balanceEdited: true };
    const next = buildCreditBudget(draft, baseline, () => '2026-12-16T00:00:00.000Z')!;
    expect(next).toEqual({ ...baseline, 'as-of': '2026-12-16T00:00:00.000Z' });
    expect(buildCreditBudget({ ...draft, balance: '0' }, baseline)!['balance-usd']).toBe(0);
  });
  test('renewal date is optional and its original anchor is preserved', () => {
    const draft = { ...readCreditBudgetDraft(baseline), resetDate: '2027-01-31' };
    const dated = buildCreditBudget(draft, baseline)!;
    expect(dated['reset-date']).toBe('2027-01-31');
    expect(buildCreditBudget({ ...draft, resetDate: '' }, dated)).not.toHaveProperty('reset-date');
    expect(buildCreditBudget({ ...draft, enabled: false }, baseline)).toBeUndefined();
  });
  test('timed renewals preserve the accounting snapshot and clear with the date', () => {
    const draft = {
      ...readCreditBudgetDraft(baseline),
      resetDate: '2027-01-09',
      resetTime: '16:04',
      resetZone: 'America/Los_Angeles',
    };
    const saved = buildCreditBudget(draft, baseline)!;
    expect(saved['reset-time']).toBe('16:04');
    expect(saved['reset-zone']).toBe('America/Los_Angeles');
    expect(saved['as-of']).toBe(baseline['as-of']);
    expect(readCreditBudgetDraft(saved).resetTime).toBe('16:04');
    expect(validateCreditBudget({ ...draft, resetTime: '24:00' })).toBe('apiCredits.invalidDate');
    expect(buildCreditBudget({ ...draft, resetDate: '' }, saved)).toEqual(baseline);
  });
  test('rejects invalid amounts, dates and prices while allowing optional cache rates', () => {
    const draft = readCreditBudgetDraft(baseline);
    for (const value of ['', '-1', 'NaN', 'Infinity']) {
      expect(validateCreditBudget({ ...draft, balance: value })).toBe('apiCredits.invalidAmount');
    }
    for (const resetDate of ['2027-02-29', '2026-12-32', 'tomorrow']) {
      expect(validateCreditBudget({ ...draft, resetDate })).toBe('apiCredits.invalidDate');
    }
    for (const prices of [
      '[]',
      'null',
      '{',
      '{"x":{"input":-1,"output":2}}',
      '{"x":{"input":3}}',
    ]) {
      expect(validateCreditBudget({ ...draft, prices })).toBe('apiCredits.invalidPrices');
    }
    expect(validateCreditBudget({ ...draft, prices: '{"x":{"input":0,"output":0}}' })).toBeNull();
    expect(buildCreditBudget({ ...draft, prices: '' }, baseline)).not.toHaveProperty('prices');
  });
});

test('real native add/edit forms render one budget block per Claude or Codex key', () => {
  for (const brand of ['claude', 'codex'] as const) {
    const nativeSection = buildProviderGroups(
      normalizeConfigResponse({
        'api-keys': {
          [brand]: [{ ...group, keys: [...group.keys, { 'api-key': 'fixture-other' }] }],
        },
      })
    ).find((entry) => entry.id === brand)!.nativeSections![0];
    const html = renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n },
        createElement(BaseProviderForm, {
          brand,
          mode: 'edit',
          mutating: false,
          nativeSection,
          onNativeSubmit: async () => {},
        })
      )
    );
    expect(html.match(/Credit budget \(optional\)/g)).toHaveLength(2);
    expect(html).toContain('value="155.25"');
    expect(html).not.toContain('value="fixture-key"');
    const add = renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n },
        createElement(BaseProviderForm, {
          brand,
          mode: 'create',
          mutating: false,
          onNativeSubmit: async () => {},
        })
      )
    );
    expect(add).toContain('Credit budget (optional)');
  }
});

test('normalization and real native serialization preserve opaque fields and baseline on unrelated key edits', async () => {
  for (const family of ['claude', 'codex'] as const) {
    let stored = structuredClone(group) as Record<string, unknown>;
    apiClient.get = (async () => ({
      'api-keys': { [family]: [structuredClone(stored)] },
    })) as typeof apiClient.get;
    apiClient.put = (async (path: string, value: unknown) => {
      expect(path).toBe(`/config/api-keys/${family}`);
      stored = structuredClone((value as Record<string, unknown>[])[0]);
    }) as typeof apiClient.put;
    const original = (normalizeProviderGroups([stored], family) as ProviderKeyConfig[])[0];
    expect(original.creditBudget).toEqual(baseline);
    await providersApi.saveNativeConnection(
      family,
      { ...original.source!, keyIndex: undefined },
      stored,
      [
        {
          originalKeyIndex: 0,
          config: buildProviderKeyConfig(family, { ...input(), weight: 2 }, original),
        },
      ]
    );
    const key = (stored.keys as Record<string, unknown>[])[0];
    expect(key['credit-budget']).toEqual(baseline);
    expect(key.opaque).toBe(true);
    expect(key.weight).toBe(2);
  }
});

test('new, manually edited and removed budgets serialize at member level', async () => {
  let stored: Record<string, unknown> = { name: 'Fixture', keys: [{ 'api-key': 'fixture-key' }] };
  apiClient.get = (async () => ({
    'api-keys': { claude: [structuredClone(stored)] },
  })) as typeof apiClient.get;
  apiClient.put = (async (_path: string, value: unknown) => {
    stored = structuredClone((value as Record<string, unknown>[])[0]);
  }) as typeof apiClient.put;
  const save = async (draft: ReturnType<typeof readCreditBudgetDraft>) => {
    const original = (normalizeProviderGroups([stored], 'claude') as ProviderKeyConfig[])[0];
    await providersApi.saveNativeConnection(
      'claude',
      { ...original.source!, keyIndex: undefined },
      stored,
      [
        {
          originalKeyIndex: 0,
          config: buildProviderKeyConfig('claude', input(draft), original),
        },
      ]
    );
    return (stored.keys as Record<string, unknown>[])[0]['credit-budget'] as Record<
      string,
      unknown
    >;
  };
  const created = await save(readCreditBudgetDraft(baseline));
  expect(created.id).toMatch(/^[0-9a-f-]{36}$/);
  expect(created['balance-usd']).toBe(155.25);
  expect(stored).not.toHaveProperty('credit-budget');
  const edited = await save({
    ...readCreditBudgetDraft(created),
    balance: '0',
    balanceEdited: true,
  });
  expect(edited.id).toBe(created.id);
  expect(edited['balance-usd']).toBe(0);
  expect(await save({ ...readCreditBudgetDraft(edited), enabled: false })).toBeUndefined();
});

test('estimates project safe fields and match configured budget IDs rather than row order', async () => {
  const response = {
    items: [
      {
        id: baseline.id,
        provider: 'claude',
        budget_usd: 200,
        balance_usd: 0,
        spent_usd: 155.25,
        next_reset_at: null,
        unpriced_requests: 2,
        'api-key': 'never-retain',
        prefix: 'never-retain',
      },
    ],
  };
  apiClient.get = (async (path: string) => {
    expect(path).toBe('/provider-budgets');
    return response;
  }) as typeof apiClient.get;
  const estimates = await providerBudgetsApi.list();
  expect(JSON.stringify(estimates)).not.toContain('never-retain');
  expect(
    normalizeProviderBudgets({ items: [{ ...response.items[0], budget_usd: '200' }] })
  ).toEqual([]);
  expect(
    normalizeProviderBudgets({ items: [{ ...response.items[0], balance_usd: Infinity }] })
  ).toEqual([]);
  const credit = configuredCredits(config())[0];
  expect(credit).toMatchObject({ id: baseline.id, connection: 1, key: 1 });
  expect(JSON.stringify(credit)).not.toContain('fixture-key');
  expect(matchCreditEstimate(credit, estimates)?.balanceUsd).toBe(0);
  expect(matchCreditEstimate({ ...credit, id: 'other' }, estimates)).toBeUndefined();
  expect(matchCreditEstimate({ ...credit, provider: 'codex' }, estimates)).toBeUndefined();
  expect(matchCreditEstimate(credit, [...estimates, ...estimates])).toBeUndefined();
});

test('new provider keys are visible before a budget is set and carry no key material', () => {
  const draft = { name: 'Spare', keys: [{ 'api-key': 'private-fixture' }] };
  const data = normalizeConfigResponse({ 'api-keys': { claude: [group, draft] } });
  const pending = pendingCreditKeys(data);
  expect(pending).toHaveLength(1);
  expect(pending[0]).toMatchObject({ name: 'Spare', connection: 2, key: 1, provider: 'claude' });
  expect(JSON.stringify(pending)).not.toContain('private-fixture');
  expect(configuredCredits(data)[0].name).toBe('Fixture');
});

test('show the live estimate without changing the manual baseline or overwriting a local edit', () => {
  const render = (edited: boolean) =>
    renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n },
        createElement(CreditBudgetEditor, {
          value: { ...readCreditBudgetDraft(baseline), balanceEdited: edited },
          disabled: false,
          estimatedBalance: 139.88,
          onChange: () => {},
        })
      )
    );
  expect(render(false)).toContain('value="139.88"');
  expect(render(true)).toContain('value="155.25"');
});

test('credit cards render zero, no reset, estimates and unpriced warnings without secrets', () => {
  const credit = configuredCredits(config())[0];
  const html = renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n },
      createElement(
        MemoryRouter,
        null,
        createElement(ProviderCreditCard, {
          classes: bindQuotaClasses(
            Object.fromEntries(QUOTA_CLASS_KEYS.map((k) => [k, k])),
            'test-host'
          ),
          credit,
          estimate: {
            id: baseline.id,
            provider: 'claude',
            budgetUsd: 200,
            balanceUsd: 0,
            spentUsd: 155.25,
            nextResetAt: null,
            unpricedRequests: 2,
          },
        })
      )
    )
  );
  expect(html).toContain('$0.00');
  expect(html).toContain('No reset');
  expect(html).toContain('2 unpriced requests');
  expect(html).toContain('aria-valuenow="0"');
  expect(html).toContain(`credit-budget=${baseline.id}`);
  expect(html).not.toContain('fixture-key');
  expect(creditPercent(10, 0)).toBe(0);
  expect(creditPercent(300, 200)).toBe(100);
  expect(creditPercent(-1, 200)).toBe(0);
});
