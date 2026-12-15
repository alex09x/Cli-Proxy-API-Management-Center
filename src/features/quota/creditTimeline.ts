import type { KeyRow } from './unifiedQuota';
import { creditPercent } from './providerCredits';
import { usedFillWithinBar, type TimelineLane, type TimelineWindow } from './quotaTimelineModel';

export type CreditLane = TimelineLane & {
  credit: { day: number | null; amount: string; timed: boolean };
};

export function buildCreditLane(row: KeyRow, fallback: string, locale: string): CreditLane | null {
  const c = row.credit;
  if (!('id' in c)) return null;
  const balance = row.estimate?.balanceUsd ?? c.balanceUsd;
  const budget = row.estimate?.budgetUsd ?? c.budgetUsd;
  const amount = new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(
    balance
  );
  const remaining = budget > 0 ? Number(creditPercent(balance, budget).toFixed(2)) : null;
  const anchor = row.estimate?.nextResetAt ? Date.parse(row.estimate.nextResetAt) : null;
  const day = c.resetDate ? Number(c.resetDate.slice(-2)) : null;
  return {
    name: `key:${row.type}:${c.connection}:${c.key}`,
    displayName: c.name || fallback,
    provider: row.type,
    anchorMs: anchor,
    remaining,
    periodHours: null,
    resetCredits: [],
    limits: remaining === null ? [] : [{ label: amount, remaining }],
    credit: { day, amount, timed: Boolean(c.resetTime) },
  };
}

// Calendar months are not fixed durations. Always clamp from the original
// day, and use the server's exact next reset for the live boundary.
export function projectCreditWindows(
  lane: CreditLane,
  from: number,
  to: number,
  now: number
): TimelineWindow[] {
  if (to <= from) return [];
  const day = lane.credit.day;
  const anchor = lane.anchorMs;
  if (!day) {
    return [
      {
        startMs: from,
        endMs: to,
        leftPercent: 0,
        widthPercent: 100,
        state: 'live',
        remaining: lane.remaining,
        usedFillPercent: lane.remaining === null ? null : 100 - lane.remaining,
      },
    ];
  }
  if (anchor === null || !Number.isFinite(anchor)) return [];
  const next = new Date(anchor);
  const boundary = (offset: number) => {
    if (offset === 0) return anchor;
    const month = next.getMonth() + offset;
    const last = new Date(next.getFullYear(), month + 1, 0).getDate();
    return new Date(
      next.getFullYear(),
      month,
      Math.min(day, last),
      next.getHours(),
      next.getMinutes()
    ).getTime();
  };
  const first = new Date(from);
  const startIndex =
    (first.getFullYear() - next.getFullYear()) * 12 + first.getMonth() - next.getMonth() - 1;
  const bars: TimelineWindow[] = [];
  for (let i = startIndex; i < startIndex + 4; i++) {
    const startMs = boundary(i),
      endMs = boundary(i + 1);
    if (startMs >= to) break;
    if (endMs <= from) continue;
    const state = endMs <= now ? 'past' : startMs > now ? 'next' : 'live';
    const remaining = state === 'live' && endMs === anchor ? lane.remaining : null;
    bars.push({
      startMs,
      endMs,
      state,
      remaining,
      leftPercent: (100 * (Math.max(from, startMs) - from)) / (to - from),
      widthPercent: (100 * (Math.min(endMs, to) - Math.max(startMs, from))) / (to - from),
      usedFillPercent: usedFillWithinBar(startMs, endMs, from, to, remaining),
    });
  }
  return bars;
}
