// Focus Streak display helpers (docs/gamification.md §1). The server decides
// the streak, freezes and freeze uses; the app only shows what it last sent.
// Pure (no React Native imports), so `npm test` covers it.

export type StreakMode = 'DAILY' | 'WEEKLY';
export type StreakUnit = 'days' | 'weeks';
export type FreezeUse = { date: string; streak: number };

/** The `focusStreak` object the server returns (GET /streak, /end, summary…). */
export type FocusStreak = {
  current:          number;
  unit:             StreakUnit;
  mode:             StreakMode;
  weeklyTarget:     number;
  longest:          number;
  longestDays?:     number;
  longestWeeks?:    number;
  freezes:          number;
  maxFreezes?:      number;
  freezeUsesUnseen: FreezeUse[];
  todayIsFocusDay?: boolean;
  week?:            { start: string; end: string; focusDays: number; target: number | null; daysLeft: number };
  pendingChange:    { mode: StreakMode; weeklyTarget: number; startsOn: string } | null;
};

/** GET /streak/preview */
export type StreakPreview = {
  change:       'NEW' | 'REPLACED' | 'CANCELLED' | 'NONE';
  startsOn:     string | null;
  current:      number;
  unit:         StreakUnit;
  mode:         StreakMode;
  weeklyTarget: number;
};

export const WEEKLY_TARGETS = [1, 2, 3, 4, 5, 6, 7];

/** A value that looks like a FocusStreak (an older server sends none). */
export function isFocusStreak(v: unknown): v is FocusStreak {
  const s = v as FocusStreak | null;
  return !!s && typeof s === 'object' && typeof s.current === 'number'
    && (s.unit === 'days' || s.unit === 'weeks') && Array.isArray(s.freezeUsesUnseen);
}

/** "day" / "days" / "week" / "weeks". */
export function unitWord(n: number, unit: StreakUnit): string {
  const one = unit === 'weeks' ? 'week' : 'day';
  return n === 1 ? one : `${one}s`;
}

/** "8 days", "1 week". */
export function streakText(n: number, unit: StreakUnit): string {
  return `${n} ${unitWord(n, unit)}`;
}

/** Session summary line, shown only when the session extended the streak. */
export function extendedLine(n: number, unit: StreakUnit): string {
  return `${unit === 'weeks' ? 'Week' : 'Day'} ${n}. Streak extended.`;
}

/**
 * The quiet home-screen note for freezes used since the app last showed one:
 * "A freeze kept your 12-day streak alive." Null when there's nothing to say.
 * Freezes only work in Daily mode, so the streak is always in days.
 */
export function freezeNote(uses: FreezeUse[] | undefined): string | null {
  if (!uses?.length) return null;
  const last = [...uses].sort((a, b) => a.date.localeCompare(b.date))[uses.length - 1];
  const who = uses.length === 1 ? 'A freeze' : `${uses.length} freezes`;
  return `${who} kept your ${last.streak}-day streak alive.`;
}

/** The latest freeze use date, to tell the server the note was seen up to it. */
export function lastFreezeUseDate(uses: FreezeUse[] | undefined): string | null {
  if (!uses?.length) return null;
  return uses.map(u => u.date).sort()[uses.length - 1];
}

/** "Daily" / "Weekly · 5 days". */
export function streakGoalLabel(mode: StreakMode, weeklyTarget: number): string {
  return mode === 'WEEKLY' ? `Weekly · ${weeklyTarget} ${weeklyTarget === 1 ? 'day' : 'days'}` : 'Daily';
}

/**
 * What the PATCH /sessions/:id/end reply says about the streak. An older
 * server sends only `streak` (days, no extension flag): that is shown as is,
 * and the app never works out "extended" itself.
 */
export function streakFromEndReply(res: { streak?: unknown; focusStreak?: unknown; streakExtended?: unknown } | null | undefined):
  { current: number; unit: StreakUnit; extended: boolean; focusStreak: FocusStreak | null } | null {
  if (!res) return null;
  if (isFocusStreak(res.focusStreak)) {
    return {
      current:     res.focusStreak.current,
      unit:        res.focusStreak.unit,
      extended:    res.streakExtended === true,
      focusStreak: res.focusStreak,
    };
  }
  if (typeof res.streak === 'number') return { current: res.streak, unit: 'days', extended: false, focusStreak: null };
  return null;
}

/** Nav params for SessionComplete, from the /end reply ('' = no server answer). */
export function streakParams(r: ReturnType<typeof streakFromEndReply>): { streak: string; streakUnit: string; streakExtended: string } {
  return r
    ? { streak: String(r.current), streakUnit: r.unit, streakExtended: r.extended ? '1' : '' }
    : { streak: '', streakUnit: '', streakExtended: '' };
}
