// Blocked-app attempts in the running session. The shield extension saves each
// tap on the phone, and they are only ever counted here: never send them
// anywhere (docs/gamification.md §2). In Hard, the 3rd is a strike.
import { getAttempts, isHardLockReady } from 'anchor-screen-time';
import { hardAttempts } from './hardLock';

export type AttemptCount = {
  count: number;
  limitReached: boolean;   // Hard only: the session must end with a strike
};
const NONE: AttemptCount = { count: 0, limitReached: false };

/** `openBreaks`: breaks that unlocked the apps. Hard doesn't count taps made in them. */
export async function readAttempts(
  sessionId: string, isHard: boolean, openBreaks: [number, number][] = [],
): Promise<AttemptCount> {
  if (!isHardLockReady()) return NONE;
  try {
    const log = await getAttempts();
    if (!log || log.sessionKey !== sessionId) return NONE;
    return isHard ? hardAttempts(log.attemptsMs, openBreaks) : { count: log.attemptsMs.length, limitReached: false };
  } catch {
    return NONE;
  }
}
