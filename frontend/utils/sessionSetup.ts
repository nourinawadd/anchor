// New Session: pure logic for the setup screen (duration steps, breaks,
// which category is selected). No React / React Native imports so it runs
// under `node --test` (utils/sessionSetup.test.ts).
import type { BreakPlan } from '../store/sessions';

// ─── Duration ─────────────────────────────────────────────────────────────────
export const DURATION_STEP     = 5;
export const DURATION_STEP_MIN = 5;
export const DURATION_STEP_MAX = 8 * 60 + 55;

/** The next multiple of 5, or the same value when there is none to go to. */
export function nextDuration(min: number): number {
  if (min >= DURATION_STEP_MAX) return min;
  return Math.max(DURATION_STEP_MIN, Math.floor(min / DURATION_STEP) * DURATION_STEP + DURATION_STEP);
}

/** The previous multiple of 5, or the same value when there is none to go to. */
export function prevDuration(min: number): number {
  if (min <= DURATION_STEP_MIN) return min;
  return Math.min(DURATION_STEP_MAX, Math.ceil(min / DURATION_STEP) * DURATION_STEP - DURATION_STEP);
}

/** How much of the duration ring is filled: full at 60 min or more. */
export function ringProgress(min: number): number {
  return Math.min(Math.max(min / 60, 0), 1);
}

/** "45 min", "1 h", "1 h 25 min" */
export function formatMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

// ─── Breaks ───────────────────────────────────────────────────────────────────
export type BreakKind = 'none' | 'pomodoro' | 'custom';
export type PlannedBreak = BreakPlan['planned'][number];

export const POMO_PRESETS = [
  { label: '25 / 5',  work: 25, brk: 5  },
  { label: '50 / 10', work: 50, brk: 10 },
  { label: '30 / 10', work: 30, brk: 10 },
  { label: '15 / 3',  work: 15, brk: 3  },
] as const;
export type PomoPreset = typeof POMO_PRESETS[number];
export const POMO_ROUNDS_MIN = 1;
export const POMO_ROUNDS_MAX = 4;

export const MAX_PLANNED_BREAKS   = 10;
export const BREAK_LEN_MIN        = 1;
export const BREAK_LEN_MAX        = 60;
export const OD_MAX_BREAKS_LIMIT  = 10;
export const OD_MAX_MINUTES_LIMIT = 180;
export const OD_MINUTES_STEP      = 5;

/** On-demand breaks: the switch, and values that are kept while it's off. */
export type OnDemand = { on: boolean; maxBreaks: number; maxMinutes: number };

/** First problem with the planned breaks for a session of `sessionMin`, or null. */
export function plannedBreaksIssue(list: PlannedBreak[], sessionMin: number): string | null {
  if (list.length > MAX_PLANNED_BREAKS) return `You can plan at most ${MAX_PLANNED_BREAKS} breaks.`;
  const seen = new Set<number>();
  for (const b of list) {
    if (b.startAfter < 1 || b.startAfter >= sessionMin) {
      return `A break at ${b.startAfter} min starts after the session ends (${sessionMin} min). Remove it or make the session longer.`;
    }
    if (b.duration < BREAK_LEN_MIN || b.duration > BREAK_LEN_MAX) {
      return `Breaks must be ${BREAK_LEN_MIN}–${BREAK_LEN_MAX} minutes long.`;
    }
    if (seen.has(b.startAfter)) return `Two breaks start at ${b.startAfter} min.`;
    seen.add(b.startAfter);
  }
  return null;
}

/**
 * The plan sent with the session. Only "My own" breaks with something set up
 * get one; otherwise nothing is passed.
 */
export function buildBreakPlan(i: {
  kind: BreakKind; planned: PlannedBreak[]; onDemand: OnDemand;
  /** The mode blocks apps, so there is something to unlock. */
  modeBlocks: boolean; unlockApps: boolean;
}): BreakPlan | null {
  if (i.kind !== 'custom' || (i.planned.length === 0 && !i.onDemand.on)) return null;
  return {
    planned:               i.planned,
    allowance:             i.onDemand.on ? { maxBreaks: i.onDemand.maxBreaks, maxMinutes: i.onDemand.maxMinutes } : null,
    unlockAppsDuringBreak: i.modeBlocks && i.unlockApps,
  };
}

/** The value on New Session's Breaks row. */
export function breaksSummary(i: {
  kind: BreakKind; presetLabel: string; plannedCount: number; onDemandOn: boolean; issue: string | null;
}): string {
  if (i.kind === 'pomodoro') return `Pomodoro, ${i.presetLabel}`;
  if (i.kind === 'none') return 'None';
  if (i.issue) return 'Check your breaks';
  if (i.plannedCount > 0) return `${i.plannedCount} planned${i.onDemandOn ? ', when I ask' : ''}`;
  return i.onDemandOn ? 'When I ask' : 'None';
}

// ─── Category ─────────────────────────────────────────────────────────────────
/**
 * The category that should be selected now, or null to wait (or when there are
 * none). The current one always stays while it exists, so a value that loads
 * late never replaces the user's choice. Otherwise: the pre-filled one, the
 * last one used on this device, the first.
 */
export function resolveCategory<T extends { id: string }>(i: {
  categories: T[];
  current: T | null;
  prefillId: string | null;
  savedId: string | null | undefined;   // undefined = still loading
  refreshed: boolean;                   // the server's list arrived, or the request failed
}): T | null {
  const byId = (id: string | null | undefined) => (id ? i.categories.find(c => c.id === id) ?? null : null);
  const kept = byId(i.current?.id) ?? byId(i.prefillId);
  if (kept) return kept;
  if (i.prefillId && !i.refreshed) return null;   // may still arrive with the refresh
  if (i.savedId === undefined) return null;
  return byId(i.savedId) ?? i.categories[0] ?? null;
}
