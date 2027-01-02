// Temptations Resisted (docs/gamification.md §2): taps on the blocked-app
// shield in completed sessions. Everything here stays on the phone: counts,
// times and apps are never sent to the server.
// Pure (no React Native imports), so `npm test` covers it.

/** One tap on the shield. `key` is iOS's opaque token for the app ('' = not known). */
export type Attempt = { ms: number; key: string };
export type AppCount = { key: string; count: number };
export type TemptationSummary = { total: number; apps: AppCount[] };

export type TemptationState = {
  /** All temptations resisted on this phone. */
  lifetime: number;
  /** Sessions already counted (the latest ones), so none is counted twice. */
  sessions: string[];
  /** The past week's attempts, for the most-attempted apps. */
  recent:   Attempt[];
  /** The phone's milestones: key → when it was earned (ISO). */
  earned:   Record<string, string>;
};

export const EMPTY_TEMPTATIONS: TemptationState = { lifetime: 0, sessions: [], recent: [], earned: {} };

const SAME_APP_MS   = 5_000;
const WEEK_MS       = 7 * 24 * 60 * 60 * 1000;
const KEEP_SESSIONS = 100;

/** The taps in the phone's log, each with what it was on (an older build's log doesn't say). */
export const attemptsOf = (log: { attemptsMs: number[]; targets?: string[] }): Attempt[] =>
  log.attemptsMs.map((ms, i) => ({ ms, key: log.targets?.[i] ?? '' }));

/** When each Custom Break ran, [from, until], capped at its length. */
export function breakRanges(
  breaks: { startedAtISO: string; endedAtISO: string | null; duration: number }[],
): [number, number][] {
  return breaks.flatMap((b): [number, number][] => {
    const from = Date.parse(b.startedAtISO);
    if (!Number.isFinite(from)) return [];
    const cap = from + b.duration * 60_000;
    const end = b.endedAtISO ? Date.parse(b.endedAtISO) : cap;
    return [[from, Number.isFinite(end) ? Math.min(end, cap) : cap]];
  });
}

/**
 * The attempts that count: none during a Custom Break, and repeated ones on the
 * same app within 5 seconds of each other as one, so mashing the icon doesn't
 * inflate the number.
 */
export function countedAttempts(attempts: Attempt[], breaks: [number, number][] = []): Attempt[] {
  const lastByApp = new Map<string, number>();
  return [...attempts].sort((a, b) => a.ms - b.ms).filter(a => {
    if (breaks.some(([from, until]) => a.ms >= from && a.ms < until)) return false;
    const last = lastByApp.get(a.key);
    lastByApp.set(a.key, a.ms);
    return last === undefined || a.ms - last > SAME_APP_MS;
  });
}

/** Total and per-app counts, most attempted first. */
export function summarize(counted: Attempt[]): TemptationSummary {
  const byApp = new Map<string, number>();
  for (const a of counted) byApp.set(a.key, (byApp.get(a.key) ?? 0) + 1);
  return {
    total: counted.length,
    apps:  [...byApp].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count),
  };
}

/** Add a completed session. One that was already added changes nothing. */
export function addSession(s: TemptationState, sessionId: string, counted: Attempt[], nowMs: number): TemptationState {
  if (s.sessions.includes(sessionId)) return s;
  return {
    ...s,
    lifetime: s.lifetime + counted.length,
    sessions: [...s.sessions, sessionId].slice(-KEEP_SESSIONS),
    recent:   [...s.recent, ...counted].filter(a => a.ms > nowMs - WEEK_MS),
  };
}

/** The most-attempted apps of the past 7 days. Attempts with no known app are left out. */
export function topApps(s: TemptationState, nowMs: number, max = 3): AppCount[] {
  return summarize(s.recent.filter(a => a.key && a.ms > nowMs - WEEK_MS)).apps.slice(0, max);
}

/** The saved state, or an empty one when it's missing or damaged. */
export function parseTemptations(raw: string | null): TemptationState {
  try {
    const v = JSON.parse(raw ?? 'null');
    if (!v || typeof v !== 'object') return EMPTY_TEMPTATIONS;
    return {
      lifetime: Number.isFinite(v.lifetime) && v.lifetime > 0 ? Math.floor(v.lifetime) : 0,
      sessions: Array.isArray(v.sessions) ? v.sessions.filter((x: unknown) => typeof x === 'string') : [],
      recent:   Array.isArray(v.recent)
        ? v.recent.filter((a: any) => a && Number.isFinite(a.ms) && typeof a.key === 'string') : [],
      earned:   v.earned && typeof v.earned === 'object' && !Array.isArray(v.earned) ? v.earned : {},
    };
  } catch {
    return EMPTY_TEMPTATIONS;
  }
}

/** The SessionComplete nav param. Always set ('' = say nothing), so it can't carry over. */
export function temptationsParam(s: TemptationSummary | null): { temptations: string } {
  return { temptations: s ? JSON.stringify(s) : '' };
}

export function readTemptationsParam(param: string | undefined): TemptationSummary | null {
  try {
    const v = JSON.parse(param || 'null');
    return v && Number.isFinite(v.total) && Array.isArray(v.apps) ? v : null;
  } catch {
    return null;
  }
}

/**
 * The SessionComplete nav param for a Hard strike: what the attempts were on. Not
 * temptations resisted, so they are never added to the total. Always set, like the one above.
 */
export function strikeAppsParam(apps: AppCount[]): { strikeApps: string } {
  return { strikeApps: apps.length > 0 ? JSON.stringify(apps) : '' };
}

export function readStrikeAppsParam(param: string | undefined): AppCount[] {
  try {
    const v = JSON.parse(param || '[]');
    return Array.isArray(v) ? v.filter(a => a && typeof a.key === 'string' && Number.isFinite(a.count)) : [];
  } catch {
    return [];
  }
}

/** The summary's line. iOS doesn't tell Anchor the app's name, so it says "blocked apps". */
export function temptationLine(total: number): string {
  if (total <= 0) return 'Not a single reach. Fully anchored.';
  return total === 1
    ? 'Reached for a blocked app once, stayed anchored.'
    : `Reached for blocked apps ${total} times, stayed anchored.`;
}

/** The user id in an access token: each account on this phone keeps its own counts. */
export function userIdOf(token: string | null): string | null {
  try {
    const body = token!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const id = JSON.parse(atob(body.padEnd(Math.ceil(body.length / 4) * 4, '='))).id;
    return typeof id === 'string' && id ? id : null;
  } catch {
    return null;
  }
}
