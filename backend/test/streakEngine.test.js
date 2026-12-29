// Focus Streak engine (services/streak/engine.js): pure, so every rule from
// docs/gamification.md §1 + "Build decisions → Focus Streak" is checked on a
// fixed calendar with an injected today and release day.
//
// January 2027: Fri 1, Sat 2, Sat 9, Sat 16, Sat 23, Sat 30. Weeks run Sat–Fri.
import { describe, it, expect } from 'vitest';
import {
  computeStreak, replayStreak, applyRuleChange, previewRuleChange, weekStartOf, weekEndOf, nextWeekStart, ruleAt,
} from '../services/streak/engine.js';
import { shiftDateStr } from '../utils/datetime.js';

const RELEASE = '2026-12-28';
const jan = (d) => `2027-01-${String(d).padStart(2, '0')}`;
const feb = (d) => `2027-02-${String(d).padStart(2, '0')}`;

/** n consecutive days from `from`. */
const run = (from, n) => Array.from({ length: n }, (_, i) => shiftDateStr(from, i));

/** Build the day map: `focus` days qualify, `short` days only have a short completed session. */
function daysOf(focus = [], short = []) {
  const m = new Map();
  for (const d of short) m.set(d, { completed: 1, qualifies: 0 });
  for (const d of focus) m.set(d, { completed: 1, qualifies: 1 });
  return m;
}

function streak({ focus, short, today, rules = [], open, seenThrough, storedLongest, releaseDate = RELEASE }) {
  return computeStreak({
    days: daysOf(focus, short), today, rules, releaseDate, seenThrough, storedLongest,
    openDays: open ?? [today],
  });
}

const WEEKLY = (weeklyTarget, effectiveFrom) => ({ mode: 'WEEKLY', weeklyTarget, effectiveFrom });
const DAILY  = (effectiveFrom) => ({ mode: 'DAILY', weeklyTarget: 5, effectiveFrom });

// ─── Weeks ───────────────────────────────────────────────────────────────────

describe('weeks start on Saturday', () => {
  it('maps days to their Saturday–Friday week', () => {
    expect(weekStartOf(jan(2))).toBe(jan(2));   // Saturday
    expect(weekStartOf(jan(8))).toBe(jan(2));   // Friday
    expect(weekStartOf(jan(9))).toBe(jan(9));   // next Saturday
    expect(weekEndOf(jan(4))).toBe(jan(8));
    expect(nextWeekStart(jan(4))).toBe(jan(9));
    expect(nextWeekStart(jan(9))).toBe(jan(16));  // on a Saturday: the next one
  });

  it('Friday and Saturday are in different weeks', () => {
    // Target 2, focus Fri 8 and Sat 9: neither week reaches it. With a Sunday
    // or Monday week start they would be one week.
    const s = streak({ focus: [jan(8), jan(9)], today: jan(10), rules: [WEEKLY(2, '2026-12-26')] });
    expect(s).toMatchObject({ current: 0, unit: 'weeks' });
    expect(s.week).toMatchObject({ start: jan(9), end: jan(15), focusDays: 1, target: 2, daysLeft: 6 });
  });
});

// ─── Daily mode ──────────────────────────────────────────────────────────────

describe('Daily streak', () => {
  it('counts focus days in a row; today stays open until it ends', () => {
    expect(streak({ focus: run(jan(4), 3), today: jan(6) })).toMatchObject({ current: 3, unit: 'days', todayIsFocusDay: true });
    // Today not done yet: yesterday's streak still stands.
    expect(streak({ focus: run(jan(4), 3), today: jan(7) })).toMatchObject({ current: 3, todayIsFocusDay: false });
  });

  it('a session under 15 minutes is not a focus day', () => {
    const s = streak({ focus: run(jan(4), 3), short: [jan(7)], today: jan(8) });
    expect(s.current).toBe(0);
  });
});

describe('freezes', () => {
  it('earns one freeze at 7 focus days in a row', () => {
    expect(streak({ focus: run(jan(4), 6), today: jan(9) }).freezes).toBe(0);
    expect(streak({ focus: run(jan(4), 7), today: jan(10) })).toMatchObject({ current: 7, freezes: 1 });
  });

  it('uses a freeze on a missed day: the streak lives, no day is added', () => {
    const s = streak({ focus: run(jan(4), 7), today: jan(12) });   // 11 missed, 12 open
    expect(s).toMatchObject({ current: 7, freezes: 0 });
    expect(s.freezeUsesUnseen).toEqual([{ date: jan(11), streak: 7 }]);

    const next = streak({ focus: [...run(jan(4), 7), jan(12)], today: jan(12) });
    expect(next.current).toBe(8);
  });

  it('a freeze day neither counts toward the next freeze nor restarts the count', () => {
    // 7 days (freeze), 3 more, freeze used on the 14th, then 4 more: the 7th
    // counted day after the first freeze is the 18th.
    const focus = [...run(jan(4), 10), ...run(jan(15), 4)];
    expect(streak({ focus: focus.slice(0, -1), today: jan(17) })).toMatchObject({ current: 13, freezes: 0 });
    expect(streak({ focus, today: jan(18) })).toMatchObject({ current: 14, freezes: 1 });
  });

  it('holds at most 2: no more are earned until one is used', () => {
    expect(streak({ focus: run(jan(4), 14), today: jan(17) }).freezes).toBe(2);
    expect(streak({ focus: run(jan(4), 21), today: jan(24) }).freezes).toBe(2);   // day 21 earned nothing
    // Use one on the 25th; the next one comes 7 focus days later.
    const focus = [...run(jan(4), 21), ...run(jan(26), 7)];
    expect(streak({ focus: focus.slice(0, -1), today: jan(31) })).toMatchObject({ current: 27, freezes: 1 });
    expect(streak({ focus, today: feb(1) })).toMatchObject({ current: 28, freezes: 2 });
  });

  it('two missed days with one freeze: the freeze is used and the streak resets', () => {
    const s = streak({ focus: run(jan(4), 7), today: jan(13) });   // 11 and 12 missed
    expect(s).toMatchObject({ current: 0, freezes: 0 });
    expect(s.freezeUsesUnseen).toEqual([]);   // the note only shows while the streak lives
  });

  it('runs out: with none left the next miss resets', () => {
    // 14 days → 2 freezes; miss 18, 19, 20: two used, then reset.
    const s = streak({ focus: run(jan(4), 14), today: jan(21) });
    expect(s).toMatchObject({ current: 0, freezes: 0 });
    expect(s.longestDays).toBe(14);
  });

  it('hides freeze notes the user has seen', () => {
    const focus = run(jan(4), 14);   // 2 freezes; miss 18 and 19
    const all = streak({ focus, today: jan(20) });
    expect(all.freezeUsesUnseen.map(u => u.date)).toEqual([jan(18), jan(19)]);
    expect(streak({ focus, today: jan(20), seenThrough: jan(18) }).freezeUsesUnseen.map(u => u.date)).toEqual([jan(19)]);
  });
});

describe('days before release day', () => {
  const release = jan(4);

  it('keep the old rule: any completed session counts', () => {
    const s = streak({ short: run(jan(1), 3), focus: [jan(4)], today: jan(4), releaseDate: release });
    expect(s.current).toBe(4);
  });

  it('a short session from release day on no longer counts', () => {
    const s = streak({ short: [...run(jan(1), 3), jan(4)], today: jan(5), releaseDate: release });
    expect(s.current).toBe(0);
  });

  it('earn no freezes, and a missed day before release resets', () => {
    // 6 days before release + release day: only 1 counts toward a freeze.
    expect(streak({ focus: run(shiftDateStr(release, -6), 7), today: release, releaseDate: release }))
      .toMatchObject({ current: 7, freezes: 0 });
    // 7 pre-release days in a row, then a pre-release miss: reset, nothing to use.
    expect(streak({ focus: run('2026-12-20', 7), today: jan(1), releaseDate: release }))
      .toMatchObject({ current: 0, freezes: 0 });
  });
});

describe('sessions past midnight', () => {
  it('yesterday is not missed while a session that started yesterday is still running', () => {
    const focus = run(jan(4), 7);   // 1 freeze
    // 11 has a running session: still open, the freeze is not used.
    expect(streak({ focus, today: jan(12), open: [jan(12), jan(11)] }))
      .toMatchObject({ current: 7, freezes: 1, freezeUsesUnseen: [] });
    // Once it's done (or gone), 11 is a closed missed day.
    expect(streak({ focus, today: jan(12), open: [jan(12)] }))
      .toMatchObject({ current: 7, freezes: 0 });
  });
});

describe('longest streak', () => {
  it('is never lowered below the stored high-water mark', () => {
    const s = streak({ focus: run(jan(4), 3), today: jan(6), storedLongest: { days: 10, weeks: 2 } });
    expect(s).toMatchObject({ current: 3, longest: 10, longestDays: 10, longestWeeks: 2 });
  });
});

// ─── Weekly mode ─────────────────────────────────────────────────────────────

describe('Weekly streak', () => {
  const rules = [WEEKLY(3, '2026-12-26')];

  it('a week counts as soon as its target is reached', () => {
    expect(streak({ focus: [jan(9), jan(10)], today: jan(10), rules }).current).toBe(0);
    expect(streak({ focus: [jan(9), jan(10), jan(11)], today: jan(11), rules })).toMatchObject({ current: 1, unit: 'weeks' });
  });

  it('an open week below target is pending; a closed one resets', () => {
    const focus = [...run(jan(2), 3), jan(9)];
    expect(streak({ focus, today: jan(12), rules }).current).toBe(1);   // week of the 9th still open
    expect(streak({ focus, today: jan(16), rules }).current).toBe(0);   // it ended with 1 of 3
  });

  it('freezes are neither earned nor used', () => {
    const s = streak({ focus: run(jan(2), 14), today: jan(15), rules });
    expect(s).toMatchObject({ current: 2, freezes: 0 });
  });
});

// ─── Mode and target changes ─────────────────────────────────────────────────

describe('changing mode or target', () => {
  it('waits for the next Saturday', () => {
    const r = applyRuleChange([], { mode: 'WEEKLY', weeklyTarget: 4 }, jan(10), new Date('2027-01-10T10:00:00Z'));
    expect(r).toMatchObject({ change: 'NEW', startsOn: jan(16) });
    expect(r.rules).toEqual([{ mode: 'WEEKLY', weeklyTarget: 4, effectiveFrom: jan(16), setAt: new Date('2027-01-10T10:00:00Z') }]);

    const before = streak({ focus: run(jan(10), 6), today: jan(15), rules: r.rules });
    expect(before).toMatchObject({ mode: 'DAILY', unit: 'days', current: 6 });
    expect(before.pendingChange).toEqual({ mode: 'WEEKLY', weeklyTarget: 4, startsOn: jan(16) });
    expect(ruleAt(r.rules, jan(16))).toEqual({ mode: 'WEEKLY', weeklyTarget: 4 });

    // Made on a Saturday: the week has started, so it waits a full week.
    expect(applyRuleChange([], { mode: 'WEEKLY', weeklyTarget: 4 }, jan(9)).startsOn).toBe(jan(16));
  });

  it('changing again before Saturday replaces the waiting change', () => {
    const first = applyRuleChange([], { mode: 'WEEKLY', weeklyTarget: 4 }, jan(10));
    const second = applyRuleChange(first.rules, { mode: 'WEEKLY', weeklyTarget: 6 }, jan(12));
    expect(second.change).toBe('REPLACED');
    expect(second.rules).toEqual([{ mode: 'WEEKLY', weeklyTarget: 6, effectiveFrom: jan(16), setAt: null }]);
  });

  it('changing back cancels it', () => {
    const first = applyRuleChange([], { mode: 'WEEKLY', weeklyTarget: 4 }, jan(10));
    const back = applyRuleChange(first.rules, { mode: 'DAILY', weeklyTarget: 4 }, jan(12));
    expect(back).toMatchObject({ change: 'CANCELLED', startsOn: null, rules: [] });
    // A target change in Daily mode changes nothing.
    expect(applyRuleChange([], { mode: 'DAILY', weeklyTarget: 2 }, jan(12))).toMatchObject({ change: 'NONE', rules: [] });
  });

  it('keeps past rules once they have started', () => {
    const history = [WEEKLY(4, jan(2))];
    const r = applyRuleChange(history, { mode: 'DAILY' }, jan(10));
    expect(r.rules).toEqual([WEEKLY(4, jan(2)), { mode: 'DAILY', weeklyTarget: 5, effectiveFrom: jan(16), setAt: null }]);
  });

  it('Daily → Weekly on a live streak: recounted as weeks in a row that met the new target', () => {
    const s = streak({ focus: run(jan(2), 14), today: jan(16), rules: [WEEKLY(5, jan(16))] });
    expect(s).toMatchObject({ mode: 'WEEKLY', unit: 'weeks', current: 2, longestWeeks: 2, longestDays: 14 });
  });

  it('Daily → Weekly: the recount stops at the week the current daily run started in', () => {
    // Run 2–7 (6 days, no freeze), 8 missed → reset; new run 9–15. The week of
    // the 2nd met the target but belongs to the broken run.
    const focus = [...run(jan(2), 6), ...run(jan(9), 7)];
    const s = streak({ focus, today: jan(16), rules: [WEEKLY(5, jan(16))] });
    expect(s.current).toBe(1);
  });

  it('Daily → Weekly on a broken streak starts at 0', () => {
    // 2–13 (freeze at 8), 14 uses it, 15 resets. The week of the 9th had 5 days.
    const s = streak({ focus: run(jan(2), 12), today: jan(16), rules: [WEEKLY(3, jan(16))] });
    expect(s).toMatchObject({ mode: 'WEEKLY', current: 0 });
    const later = streak({ focus: [...run(jan(2), 12), ...run(jan(16), 3)], today: jan(18), rules: [WEEKLY(3, jan(16))] });
    expect(later.current).toBe(1);
  });

  it('Weekly → Daily: recounted as focus days in a row; the freeze count starts again', () => {
    const rules = [WEEKLY(5, '2026-12-26'), DAILY(jan(16))];
    const focus = [...run(jan(2), 5), ...run(jan(9), 7)];
    expect(streak({ focus, today: jan(15), rules })).toMatchObject({ unit: 'weeks', current: 2 });
    expect(streak({ focus, today: jan(16), rules })).toMatchObject({ unit: 'days', current: 7, longestDays: 7 });
    // 7 days of Daily mode earn the first freeze, not the 7 recounted ones.
    const more = [...focus, ...run(jan(16), 7)];
    expect(streak({ focus: more.slice(0, -1), today: jan(21), rules })).toMatchObject({ current: 13, freezes: 0 });
    expect(streak({ focus: more, today: jan(22), rules })).toMatchObject({ current: 14, freezes: 1 });
  });

  it('Weekly → Daily on a broken streak starts at 0', () => {
    const rules = [WEEKLY(5, '2026-12-26'), DAILY(jan(16))];
    const focus = [...run(jan(2), 5), ...run(jan(12), 4)];   // week of the 9th: 4 of 5
    expect(streak({ focus, today: jan(16), rules }).current).toBe(0);
  });

  it('a target change keeps the weeks already counted; each week is judged by its own rule', () => {
    const rules = [WEEKLY(3, '2026-12-26'), WEEKLY(5, jan(16))];
    const base = [...run(jan(2), 3), ...run(jan(9), 3)];   // 3 + 3: met under target 3
    expect(streak({ focus: base, today: jan(16), rules }).current).toBe(2);   // raised: carried over
    expect(streak({ focus: [...base, ...run(jan(16), 5)], today: jan(23), rules }).current).toBe(3);
    expect(streak({ focus: [...base, ...run(jan(16), 4)], today: jan(23), rules }).current).toBe(0);   // 4 of 5
  });

  it('lowering the target never revives a broken streak', () => {
    const rules = [WEEKLY(5, '2026-12-26'), WEEKLY(3, jan(16))];
    const focus = [...run(jan(2), 5), ...run(jan(9), 3)];   // week of the 9th: 3 of 5 → broken
    expect(streak({ focus, today: jan(16), rules }).current).toBe(0);
  });

  it('freezes are kept through Weekly mode and work again back in Daily', () => {
    const rules = [WEEKLY(5, jan(16)), DAILY(jan(30))];
    const focus = run(jan(2), 28);   // 2–29: 2 freezes earned in Daily
    expect(streak({ focus, today: jan(20), rules })).toMatchObject({ unit: 'weeks', current: 3, freezes: 2 });
    const s = streak({ focus, today: jan(31), rules });   // 30 missed, 31 open
    expect(s).toMatchObject({ unit: 'days', current: 28, freezes: 1 });
    expect(s.freezeUsesUnseen).toEqual([{ date: jan(30), streak: 28 }]);
  });
});

describe('preview', () => {
  it('shows what the streak becomes when the change starts', () => {
    const input = { days: daysOf(run(jan(11), 5)), openDays: [jan(15)], rules: [], today: jan(15), releaseDate: RELEASE };
    expect(previewRuleChange({ ...input, requested: { mode: 'WEEKLY', weeklyTarget: 3 } }))
      .toEqual({ change: 'NEW', startsOn: jan(16), current: 1, unit: 'weeks', mode: 'WEEKLY', weeklyTarget: 3 });
    // A target the current week can't have met: 0 weeks.
    expect(previewRuleChange({ ...input, requested: { mode: 'WEEKLY', weeklyTarget: 6 } }))
      .toMatchObject({ current: 0, unit: 'weeks' });
    // No change: the streak as it stands.
    expect(previewRuleChange({ ...input, requested: { mode: 'DAILY' } }))
      .toEqual({ change: 'NONE', startsOn: null, current: 5, unit: 'days', mode: 'DAILY', weeklyTarget: 5 });
  });

  it('assumes the user keeps going until Saturday', () => {
    // Daily streak of 3 on Tuesday the 12th; Wed–Fri assumed focus days.
    const input = { days: daysOf(run(jan(10), 3)), openDays: [jan(12)], rules: [], today: jan(12), releaseDate: RELEASE };
    expect(previewRuleChange({ ...input, requested: { mode: 'WEEKLY', weeklyTarget: 5 } }))
      .toMatchObject({ startsOn: jan(16), current: 1, unit: 'weeks' });
  });
});

// ─── Back in the Water (replayStreak's comeback) ─────────────────────────────

describe('comeback: a lost streak rebuilt (Milestones)', () => {
  const comeback = ({ focus, today, rules = [] }) => replayStreak({
    days: daysOf(focus), today, rules, releaseDate: RELEASE, openDays: [today],
  }).comeback;

  it('a 3-day streak lost to a miss, then 3 days again', () => {
    const focus = [...run(jan(2), 3), ...run(jan(7), 3)];   // jan 5–6 missed
    expect(comeback({ focus, today: jan(8) })).toEqual({ lost: true, rebuilt: false });
    expect(comeback({ focus, today: jan(9) })).toEqual({ lost: true, rebuilt: true });
  });

  it('losing a 2-day streak is not enough', () => {
    const focus = [...run(jan(2), 2), ...run(jan(6), 5)];
    expect(comeback({ focus, today: jan(10) })).toEqual({ lost: false, rebuilt: false });
  });

  it('a miss covered by a freeze is not a loss', () => {
    const focus = [...run(jan(2), 7), ...run(jan(10), 3)];  // jan 9 frozen
    const r = replayStreak({ days: daysOf(focus), today: jan(12), releaseDate: RELEASE, openDays: [jan(12)] });
    expect(r.status.current).toBe(10);
    expect(r.comeback).toEqual({ lost: false, rebuilt: false });
  });

  it('freezes used up, then the streak resets: a loss', () => {
    const focus = [...run(jan(2), 7), ...run(jan(12), 3)];  // jan 9 frozen, jan 10 resets
    expect(comeback({ focus, today: jan(14) })).toEqual({ lost: true, rebuilt: true });
  });

  it('a mode recount to 0 is not a loss', () => {
    // Daily jan 6–8 (3 days), Weekly target 5 from Sat jan 9: the week had 3
    // focus days, so the streak becomes 0 weeks without a miss.
    const focus = [...run(jan(6), 3), ...run(jan(9), 5)];
    const r = replayStreak({
      days: daysOf(focus), today: jan(13), rules: [WEEKLY(5, jan(9))], releaseDate: RELEASE, openDays: [jan(13)],
    });
    expect(r.status).toMatchObject({ current: 1, unit: 'weeks' });
    expect(r.comeback).toEqual({ lost: false, rebuilt: false });
  });

  it('Weekly: a 1-week streak lost to a missed week, then 1 week again', () => {
    const rules = [WEEKLY(5, '2026-12-26')];
    const first = run(jan(2), 5);                 // week of jan 2 met; week of jan 9 missed
    expect(comeback({ focus: first, today: jan(16), rules })).toEqual({ lost: true, rebuilt: false });
    expect(comeback({ focus: [...first, ...run(jan(16), 5)], today: jan(20), rules }))
      .toEqual({ lost: true, rebuilt: true });
  });

  it('Weekly with a goal under 5 days: neither the loss nor the rebuild counts', () => {
    const rules = [WEEKLY(1, '2026-12-26')];
    expect(comeback({ focus: [jan(4), jan(17)], today: jan(17), rules })).toEqual({ lost: false, rebuilt: false });
  });
});

// ─── Weekly streak as Milestones count it ────────────────────────────────────

describe('milestoneWeeks: only weeks with a goal of 5+ focus days', () => {
  const mWeeks = ({ focus, today, rules }) => replayStreak({
    days: daysOf(focus), today, rules, releaseDate: RELEASE, openDays: [today],
  });

  it('a 1-day goal makes a weekly streak, but no milestone weeks', () => {
    const r = mWeeks({ focus: [jan(4), jan(11), jan(18)], today: jan(18), rules: [WEEKLY(1, '2026-12-26')] });
    expect(r.status).toMatchObject({ current: 3, unit: 'weeks' });
    expect(r.milestoneWeeks).toEqual({ current: 0, longest: 0 });
  });

  it('a 5-day goal counts every week met', () => {
    const r = mWeeks({ focus: [...run(jan(2), 5), ...run(jan(9), 5)], today: jan(15), rules: [WEEKLY(5, '2026-12-26')] });
    expect(r.status.current).toBe(2);
    expect(r.milestoneWeeks).toEqual({ current: 2, longest: 2 });
  });

  it('lowering the goal restarts the count at the next week met; raising it starts counting', () => {
    const rules = [WEEKLY(5, '2026-12-26'), WEEKLY(2, jan(9)), WEEKLY(5, jan(16))];
    const focus = [...run(jan(2), 5), ...run(jan(9), 2), ...run(jan(16), 5)];
    const r = mWeeks({ focus, today: jan(22), rules });
    expect(r.status.current).toBe(3);
    expect(r.milestoneWeeks).toEqual({ current: 1, longest: 1 });
  });

  it('Daily → Weekly recount with a 5-day goal counts the recounted weeks', () => {
    const r = mWeeks({ focus: run(jan(2), 7), today: jan(9), rules: [WEEKLY(5, jan(9))] });
    expect(r.status).toMatchObject({ current: 1, unit: 'weeks' });
    expect(r.milestoneWeeks.current).toBe(1);
  });
});
