// Blocked-app attempts in the running session. The shield extension saves each
// tap on the phone, and they are only ever counted here: never send them
// anywhere (docs/gamification.md §2). In Hard, the 3rd is a strike.
import { getAttempts, isHardLockReady } from 'anchor-screen-time';
import { hardAttempts } from './hardLock';
import { attemptsOf, countedAttempts } from './temptations';

export type AttemptCount = {
  count: number;
  limitReached: boolean;   // Hard only: the session must end with a strike
};
const NONE: AttemptCount = { count: 0, limitReached: false };

/**
 * Taps made in `breaks` don't count: for Hard, pass only the breaks that
 * unlocked the apps; otherwise every Custom Break. Outside Hard the rules are
 * those of Temptations Resisted, so the session screen and the summary agree.
 */
export async function readAttempts(
  sessionId: string, isHard: boolean, breaks: [number, number][] = [],
): Promise<AttemptCount> {
  if (!isHardLockReady()) return NONE;
  try {
    const log = await getAttempts();
    if (!log || log.sessionKey !== sessionId) return NONE;
    return isHard ? hardAttempts(log.attemptsMs, breaks)
      : { count: countedAttempts(attemptsOf(log), breaks).length, limitReached: false };
  } catch {
    return NONE;
  }
}
