import { expect, test } from 'bun:test';

// Use a local management build with Playwright and Chrome. All credentials,
// quotas and user input are synthetic, and all HTTP calls are intercepted.
const origin = process.env.QUOTA_TEST_ORIGIN;
const playwright = process.env.QUOTA_TEST_PLAYWRIGHT;

test.skipIf(!origin || !playwright)(
  'Refresh quotas on this page updates inline key balances and OAuth in one click',
  async () => {
    const { chromium } = await import(playwright!);
    const browser = await chromium.launch({ channel: 'chrome' });
    try {
      const page = await browser.newPage({ locale: 'en-US', reducedMotion: 'reduce' });
      page.setDefaultTimeout(6000);
      const calls = { files: 0, credits: 0, upstream: 0, config: 0 };
      const group = (name: string) => ({
        name,
        keys: [
          {
            'api-key': 'fixture-only',
            'credit-budget': {
              id: name,
              'budget-usd': 200,
              'balance-usd': 200,
              'as-of': '2026-12-01T00:00:00Z',
            },
          },
        ],
      });
      let balance = 198.5;
      await page.route(
        '**/*',
        async (route: {
          request(): { url(): string };
          continue(): Promise<void>;
          fulfill(response: { json: unknown; status?: number }): Promise<void>;
        }) => {
          const url = new URL(route.request().url());
          if (url.origin !== new URL(origin!).origin)
            return route.fulfill({ json: {}, status: 403 });
          if (!url.pathname.startsWith('/v8/management/')) return route.continue();
          const path = url.pathname;
          if (path.endsWith('/config')) {
            calls.config++;
            return route.fulfill({
              json: {
                'api-keys': { claude: [group('ant'), group('ant2')], codex: [group('codex-api')] },
              },
            });
          }
          if (path.endsWith('/provider-budgets')) {
            calls.credits++;
            return route.fulfill({
              json: {
                items: ['ant', 'ant2', 'codex-api'].map((id) => ({
                  id,
                  provider: id === 'codex-api' ? 'codex' : 'claude',
                  budget_usd: 200,
                  balance_usd: id === 'ant' ? balance : 100,
                  spent_usd: id === 'ant' ? 200 - balance : 100,
                  next_reset_at: null,
                  unpriced_requests: 0,
                })),
              },
            });
          }
          if (path.endsWith('/credentials')) {
            calls.files++;
            return route.fulfill({
              json: {
                files: ['claude', 'claude', 'codex', 'codex'].map((type, i) => ({
                  name: 'user-' + i + '.json',
                  type,
                  provider: type,
                  auth_index: 'user' + i,
                })),
              },
            });
          }
          if (path.endsWith('/api-call')) {
            calls.upstream++;
            return route.fulfill({
              json: {
                status_code: 200,
                body: JSON.stringify({
                  five_hour: { utilization: 40 },
                  seven_day: { utilization: 70 },
                }),
              },
            });
          }
          return route.fulfill({ json: {} });
        }
      );
      await page.goto(origin + '#/quota');
      await page.locator('input[type=password]').fill('fixture-only');
      await page.getByRole('button', { name: /^Login$/i }).click();
      await page.locator('a[href="#/quota"]').first().click();
      await page.getByText('$198.50 / $200.00', { exact: true }).waitFor();
      expect(await page.getByText('7 credentials', { exact: true }).count()).toBe(1);
      expect(await page.getByRole('button', { name: 'Refresh credits' }).count()).toBe(0);
      const before = { ...calls };
      balance = 125.25;
      const refresh = page.getByRole('button', { name: 'Refresh quotas on this page' });
      await refresh.click();
      await page.getByText('$125.25 / $200.00', { exact: true }).waitFor();
      await page
        .getByRole('button', { name: 'Refresh quotas on this page', disabled: false })
        .waitFor();
      expect(calls.credits).toBe(before.credits + 1);
      expect(calls.config).toBeGreaterThan(before.config);
      expect(calls.files).toBeGreaterThan(before.files);
      expect(calls.upstream).toBeGreaterThan(before.upstream);
      const filters = page.getByRole('group', { name: 'All', exact: true });
      await filters.getByRole('button', { name: /Codex\s*3/ }).click();
      await page.locator('main article').getByText('codex-api', { exact: true }).waitFor();
      expect(await page.locator('[data-credit-lane]').count()).toBe(1);
      expect(await page.getByText('ant', { exact: true }).count()).toBe(0);
      await filters.getByRole('button', { name: /Claude\s*4/ }).click();
      await page.locator('main article').getByText('ant2', { exact: true }).waitFor();
      expect(await page.locator('[data-credit-lane]').count()).toBe(2);
      expect(await page.getByText('codex-api', { exact: true }).count()).toBe(0);
      await page
        .locator('main input[type=search],main input[placeholder*="Search"]')
        .first()
        .fill('ant2');
      expect(await page.getByText('ant', { exact: true }).count()).toBe(0);
      const probes = calls.upstream;
      await refresh.click();
      await page
        .getByRole('button', { name: 'Refresh quotas on this page', disabled: false })
        .waitFor();
      expect(calls.upstream).toBe(probes);
      expect(calls.credits).toBe(before.credits + 2);
      expect(await page.locator('[data-credit-lane]').count()).toBe(1);
      await page.locator('main article a[href*="focus-reset"]').first().click();
      const date = page.locator('input[type=date][data-credit-date="ant2"]');
      await date.waitFor();
      await page.waitForFunction(
        () => document.activeElement?.getAttribute('data-credit-date') === 'ant2'
      );
      const clock = page.locator('fieldset input[type=time]').first();
      expect(await clock.isDisabled()).toBe(true);
      await date.fill('2027-01-09');
      await clock.fill('16:04');
      expect(await clock.inputValue()).toBe('16:04');
      const shared = page.getByRole('checkbox', { name: 'Share with subscriptions' });
      expect(await shared.isChecked()).toBe(false);
      await shared.check();
      expect(await shared.isChecked()).toBe(true);
      await shared.uncheck();
      expect(await shared.isChecked()).toBe(false);
    } finally {
      await browser.close();
    }
  },
  30000
);
