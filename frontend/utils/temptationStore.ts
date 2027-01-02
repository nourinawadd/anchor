// Where Temptations Resisted are kept: on this phone only, per account
// (docs/gamification.md, "Temptations Resisted"). Never send any of it anywhere.
import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAttempts } from 'anchor-screen-time';
import { blockedAttemptsSupported } from './blocked';
import { useScreenEvents } from './screenEvents';
import { countsInHard } from './hardLock';
import { newPhoneMilestones, type EarnedMilestone } from './milestones';
import {
  addSession, countedAttempts, parseTemptations, summarize, userIdOf,
  type AppCount, type TemptationState, type TemptationSummary,
} from './temptations';

const keyFor = (token: string | null): string | null => {
  const id = userIdOf(token);
  return id && `anchor.temptations.${id}`;
};

/** null when this phone or build can't count shield taps. */
export async function loadTemptations(token: string | null): Promise<TemptationState | null> {
  const key = keyFor(token);
  if (!key || !blockedAttemptsSupported()) return null;
  return parseTemptations(await AsyncStorage.getItem(key).catch(() => null));
}

export function useTemptations(token: string | null): TemptationState | null {
  const [state, setState] = useState<TemptationState | null>(null);
  const [visits, setVisits] = useState(0);
  useScreenEvents({ onReturn: () => setVisits(n => n + 1) });   // a session may have ended since
  useEffect(() => {
    let alive = true;
    loadTemptations(token).then(s => { if (alive) setState(s); });
    return () => { alive = false; };
  }, [token, visits]);
  return state;
}

export type SessionTemptations = { summary: TemptationSummary; earned: EarnedMilestone[] };

/**
 * Count a completed session that blocked apps. Call it before endAttempts(),
 * which clears the taps. null when they weren't counted: say nothing then,
 * rather than "Not a single reach".
 */
export async function recordTemptations(
  sessionId: string, token: string | null, breaks: [number, number][],
): Promise<SessionTemptations | null> {
  const key = keyFor(token);
  if (!key || !blockedAttemptsSupported()) return null;
  try {
    const log = await getAttempts();
    if (!log || log.sessionKey !== sessionId) return null;
    const counted = countedAttempts(log.attemptsMs.map((ms, i) => ({ ms, key: log.targets?.[i] ?? '' })), breaks);

    const now   = Date.now();
    const next  = addSession(parseTemptations(await AsyncStorage.getItem(key)), sessionId, counted, now);
    const fresh = newPhoneMilestones(next.lifetime, next.earned);
    const at    = new Date(now).toISOString();
    await AsyncStorage.setItem(key, JSON.stringify({
      ...next, earned: { ...next.earned, ...Object.fromEntries(fresh.map(m => [m.key, at])) },
    }));
    return { summary: summarize(counted), earned: fresh };
  } catch (e) {
    console.warn('[temptations] could not count this session', e);
    return null;
  }
}

/**
 * What the attempts of a Hard strike were on, for its summary. Only shown: not
 * saved, and not temptations resisted. `openBreaks` as in readAttempts.
 */
export async function strikeApps(sessionId: string, openBreaks: [number, number][]): Promise<AppCount[]> {
  if (!blockedAttemptsSupported()) return [];
  try {
    const log = await getAttempts();
    if (!log || log.sessionKey !== sessionId) return [];
    return summarize(log.attemptsMs
      .map((ms, i) => ({ ms, key: log.targets?.[i] ?? '' }))
      .filter(a => countsInHard(a.ms, openBreaks))).apps;
  } catch {
    return [];
  }
}

/** The account was deleted. */
export async function clearTemptations(token: string | null) {
  const key = keyFor(token);
  if (key) await AsyncStorage.removeItem(key).catch(() => {});
}
