import { test, expect } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import i18n from '@/i18n';
import { QuotaTimeline } from '@/features/quota/components/QuotaTimeline';
import type { KeyRow } from '@/features/quota/unifiedQuota';
import { buildCreditLane, projectCreditWindows } from '@/features/quota/creditTimeline';

const at = (month: number, day: number) => new Date(2027, month - 1, day).getTime();
const row = (date?: string): KeyRow => ({
  type: 'codex',
  credit: {
    provider: 'codex',
    id: 'mock-id',
    key: 1,
    connection: 1,
    name: 'codex-api',
    budgetUsd: 200,
    balanceUsd: 120,
    resetDate: date,
  },
  estimate: {
    provider: 'codex',
    id: 'mock-id',
    budgetUsd: 200,
    balanceUsd: 77.5,
    spentUsd: 42.5,
    nextResetAt: date ? new Date(at(2, 28)).toISOString() : null,
    unpricedRequests: 0,
  },
});
test('monthly bars clip to the visible span and preserve the original day after February', () => {
  const lane = buildCreditLane(row('2027-01-31'), 'key', 'en')!;
  const windows = projectCreditWindows(lane, at(2, 21), at(3, 7), at(2, 24));
  expect(windows).toHaveLength(2);
  expect(windows[0]).toMatchObject({
    startMs: at(1, 31),
    endMs: at(2, 28),
    state: 'live',
    remaining: 38.75,
    leftPercent: 0,
    widthPercent: 50,
  });
  expect(windows[1]).toMatchObject({
    startMs: at(2, 28),
    endMs: at(3, 31),
    state: 'next',
    remaining: null,
  });
  expect(projectCreditWindows(lane, at(3, 2), at(3, 12), at(3, 3))[0].remaining).toBeNull();
});
test('a grant on November 25 repeats by calendar month without a fictional reset time', async () => {
  await i18n.changeLanguage('en');
  const item = row('2026-11-25');
  item.estimate!.nextResetAt = new Date(2026, 11, 25).toISOString();
  const now = new Date(2026, 11, 15).getTime();
  const lane = buildCreditLane(item, 'key', 'en')!;
  const bars = projectCreditWindows(
    lane,
    new Date(2026, 11, 13).getTime(),
    new Date(2026, 11, 27).getTime(),
    now
  );
  expect(bars.map((b) => b.endMs)).toEqual([
    new Date(2026, 11, 25).getTime(),
    new Date(2027, 0, 25).getTime(),
  ]);
  const markup = renderToStaticMarkup(
    createElement(QuotaTimeline, {
      entries: [item],
      quotaFor: () => undefined,
      displayNameFor: (v: string) => v,
      resolvedTheme: 'dark',
      now,
    })
  );
  expect(markup).toContain('12/25');
  expect(markup).not.toContain('12/25 00:00');
});
test('a balance without renewal has one continuous bar and no invented date', () => {
  const lane = buildCreditLane(row(), 'key', 'en')!;
  expect(projectCreditWindows(lane, at(2, 21), at(3, 7), at(2, 24))).toMatchObject([
    { widthPercent: 100, remaining: 38.75 },
  ]);
  const pending: KeyRow = { type: 'codex', credit: { provider: 'codex', connection: 1, key: 2 } };
  expect(buildCreditLane(pending, 'key', 'en')).toBeNull();
});
test('the shared timeline renders API balances before OAuth checks and leaves five-hour mode alone', async () => {
  await i18n.changeLanguage('en');
  const render = (mode: 'weekly' | 'session') =>
    renderToStaticMarkup(
      createElement(QuotaTimeline, {
        entries: [row()],
        quotaFor: () => undefined,
        displayNameFor: (n: string) => n,
        resolvedTheme: 'dark',
        now: at(2, 24),
        initialMode: mode,
      })
    );
  const html = render('weekly');
  expect(html).toContain('codex-api');
  expect(html).toContain('$77.50');
  expect(html).toContain('38.75%');
  expect(html).toContain('No reset');
  expect(html).not.toContain('mock-id');
  expect(render('session')).not.toContain('codex-api');
});
