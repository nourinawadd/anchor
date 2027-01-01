// Milestones display helpers (docs/gamification.md §4). The server decides
// every milestone it can (GET /milestones, and milestonesEarned in the /end
// reply); the app only shows them. Holding the Line and Iron Grip are worked
// out on the phone from Temptations Resisted (utils/temptations.ts).
// Pure (no React Native imports), so `npm test` covers it.

export type MilestoneProgress = { current: number; target: number; unit: string };

/** One entry of GET /milestones. */
export type Milestone = {
  key:         string;
  title:       string;
  requirement: string;
  earned:      boolean;
  earnedAt:    string | null;
  fromHistory: boolean;
  /** Progress while locked; null once earned, or when nothing is counted yet. */
  progress:    MilestoneProgress | null;
};

/** One entry of milestonesEarned in the PATCH /sessions/:id/end reply. */
export type EarnedMilestone = { key: string; title: string };

const PHONE_TARGETS: Record<string, number> = { HOLDING_THE_LINE: 50, IRON_GRIP: 250 };

/**
 * The phone's own milestones (Temptations Resisted stays on the device), locked
 * and with no progress: as shown where temptations can't be counted.
 */
export const PHONE_MILESTONES: readonly Milestone[] = Object.freeze([
  { key: 'HOLDING_THE_LINE', title: 'Holding the Line', requirement: 'Resist 50 temptations' },
  { key: 'IRON_GRIP',        title: 'Iron Grip',        requirement: 'Resist 250 temptations' },
].map(m => ({ ...m, earned: false, earnedAt: null, fromHistory: false, progress: null })));

/** The phone's milestones as they stand. null = temptations can't be counted here. */
export function phoneMilestones(t: { lifetime: number; earned: Record<string, string> } | null): readonly Milestone[] {
  if (!t) return PHONE_MILESTONES;
  return PHONE_MILESTONES.map(m => {
    const at = t.earned[m.key];
    return at
      ? { ...m, earned: true, earnedAt: at }
      : { ...m, progress: { current: Math.min(t.lifetime, PHONE_TARGETS[m.key]), target: PHONE_TARGETS[m.key], unit: 'temptations' } };
  });
}

/** The phone's milestones this lifetime total has just reached. */
export function newPhoneMilestones(lifetime: number, earned: Record<string, string>): EarnedMilestone[] {
  return PHONE_MILESTONES
    .filter(m => lifetime >= PHONE_TARGETS[m.key] && !earned[m.key])
    .map(({ key, title }) => ({ key, title }));
}

/** Where the phone's milestones go in the list: before this one (the spec's order). */
const PHONE_BEFORE = 'SHARP_MEMORY';

function isProgress(v: unknown): v is MilestoneProgress {
  const p = v as MilestoneProgress | null;
  return !!p && typeof p === 'object' && typeof p.current === 'number'
    && typeof p.target === 'number' && p.target > 0 && typeof p.unit === 'string';
}

/** The GET /milestones reply as a list; bad entries are dropped. */
export function parseMilestones(body: unknown): Milestone[] {
  const list = (body as { milestones?: unknown } | null)?.milestones;
  if (!Array.isArray(list)) return [];
  return list.flatMap((m): Milestone[] => {
    if (!m || typeof m !== 'object' || typeof m.key !== 'string' || typeof m.title !== 'string') return [];
    const earned = m.earned === true;
    return [{
      key:         m.key,
      title:       m.title,
      requirement: typeof m.requirement === 'string' ? m.requirement : '',
      earned,
      earnedAt:    earned && typeof m.earnedAt === 'string' ? m.earnedAt : null,
      fromHistory: m.fromHistory === true,
      progress:    !earned && isProgress(m.progress) ? m.progress : null,
    }];
  });
}

/** All 12: the server's list with the phone's two in their place. */
export function allMilestones(server: Milestone[], phone: readonly Milestone[] = PHONE_MILESTONES): Milestone[] {
  const rest = server.filter(m => !PHONE_MILESTONES.some(p => p.key === m.key));
  const i = rest.findIndex(m => m.key === PHONE_BEFORE);
  const at = i < 0 ? rest.length : i;
  return [...rest.slice(0, at), ...phone, ...rest.slice(at)];
}

const SINGULAR: Record<string, string> = {
  sessions: 'session', minutes: 'minute', hours: 'hour', days: 'day', weeks: 'week',
  cards: 'card', temptations: 'temptation',
};

/** "6.5 of 10 hours", "0 of 1 session". */
export function progressText(p: MilestoneProgress): string {
  const unit = p.target === 1 ? SINGULAR[p.unit] ?? p.unit : p.unit;
  return `${p.current} of ${p.target} ${unit}`;
}

const SHORT_UNIT: Record<string, string> = { hours: ' h', minutes: ' min' };

/** Under a badge: "84 of 100 h", "16 of 30". */
export function progressShort(p: MilestoneProgress): string {
  return `${p.current} of ${p.target}${SHORT_UNIT[p.unit] ?? ''}`;
}

/** The latest earned, newest first. Without a date: last. At the same time: the list's order. */
export function newestEarned(list: Milestone[], max = 4): Milestone[] {
  const at = (m: Milestone) => (m.earnedAt && Date.parse(m.earnedAt)) || 0;
  return list.filter(m => m.earned).sort((a, b) => at(b) - at(a)).slice(0, max);
}

/** The locked one that is furthest along; the first of them when equal. null when none is counted. */
export function nextMilestone(list: Milestone[]): (Milestone & { progress: MilestoneProgress }) | null {
  let best: (Milestone & { progress: MilestoneProgress }) | null = null;
  for (const m of list) {
    if (m.earned || !m.progress) continue;
    if (!best || progressRatio(m.progress) > progressRatio(best.progress)) best = { ...m, progress: m.progress };
  }
  return best;
}

/** How far along, 0–1, for a progress bar. */
export function progressRatio(p: MilestoneProgress): number {
  return Math.max(0, Math.min(1, p.current / p.target));
}

/** milestonesEarned from an /end reply; [] for an older server or bad data. */
export function earnedFromEndReply(res: { milestonesEarned?: unknown } | null | undefined): EarnedMilestone[] {
  const list = res?.milestonesEarned;
  if (!Array.isArray(list)) return [];
  return list.flatMap(m => (m && typeof m.key === 'string' && typeof m.title === 'string'
    ? [{ key: m.key, title: m.title }] : []));
}

/**
 * Milestones from several /end replies, in order, each once. Used when the
 * app ends more than one session at launch but shows a single summary.
 */
export function mergeEarned(...lists: EarnedMilestone[][]): EarnedMilestone[] {
  const seen = new Set<string>();
  return lists.flat().filter(m => !seen.has(m.key) && (seen.add(m.key), true));
}

/**
 * The SessionComplete nav param. Always set ('' when none), so one session's
 * milestones can't carry over to the next summary through the merged params.
 */
export function milestonesParam(earned: EarnedMilestone[]): { milestonesEarned: string } {
  return { milestonesEarned: earned.length ? JSON.stringify(earned.map(({ key, title }) => ({ key, title }))) : '' };
}

/** The summary's quiet lines: "Milestone: Deep Dive", each with its key (for its badge). */
export function milestoneLines(param: string | undefined): { key: string; text: string }[] {
  if (!param) return [];
  try {
    return earnedFromEndReply({ milestonesEarned: JSON.parse(param) })
      .filter(m => m.title)
      .map(m => ({ key: m.key, text: `Milestone: ${m.title}` }));
  } catch {
    return [];
  }
}

/**
 * Lifetime focus for the Profile: "45 min" under an hour, then hours rounded
 * down to 0.1 ("12.5 h"), the same rounding as the Fathoms milestones.
 */
export function focusTotalText(totalFocusSec: number): string {
  const sec = Math.max(0, totalFocusSec || 0);
  if (sec < 3600) return `${Math.floor(sec / 60)} min`;
  const tenths = Math.floor((sec / 3600) * 10);
  return tenths % 10 === 0 ? `${tenths / 10} h` : `${(tenths / 10).toFixed(1)} h`;
}
