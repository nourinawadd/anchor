// Blocked-app attempts: the shield extension saves each tap on the phone; this
// sends them to the server as APP_BLOCKED logs (docs/focus-modes.md, "Hard").
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAttempts, isHardLockReady } from 'anchor-screen-time';
import { apiFetch } from '../api/client';
import { sendAttempts, type AttemptReply } from './hardLock';
import { isRetryable } from './pendingEnds';

const SENT_KEY = 'anchor.attemptsSent';

export type AttemptSync = {
  count: number;           // attempts on the phone for this session
  unsent: string[];        // times (ISO) the server couldn't be told about yet
  limitReached: boolean;   // Hard only: the session must end with a strike
};
const NONE: AttemptSync = { count: 0, unsent: [], limitReached: false };

const postAttempt = (sessionId: string, token: string, timestamp: string) =>
  apiFetch<AttemptReply>(`/sessions/${sessionId}/log`, token, {
    method: 'POST',
    body: JSON.stringify({ event: 'APP_BLOCKED', timestamp, metadata: { source: 'shield' } }),
  });

let queue: Promise<unknown> = Promise.resolve();

/** Send this session's new attempts. One run at a time, so none is sent twice. */
export function syncAttempts(sessionId: string, token: string, isHard: boolean): Promise<AttemptSync> {
  const run = queue.then(async (): Promise<AttemptSync> => {
    if (!isHardLockReady()) return NONE;
    const log = await getAttempts();
    if (!log || log.sessionKey !== sessionId) return NONE;
    let sent = 0;
    try {
      const saved = JSON.parse((await AsyncStorage.getItem(SENT_KEY)) ?? 'null');
      if (saved?.sessionId === sessionId) sent = saved.sent;
    } catch { /* start over: the server ignores an attempt it already has */ }
    const r = await sendAttempts(
      log.attemptsMs, sent, ms => postAttempt(sessionId, token, new Date(ms).toISOString()), isRetryable);
    if (r.sent !== sent) {
      await AsyncStorage.setItem(SENT_KEY, JSON.stringify({ sessionId, sent: r.sent })).catch(() => {});
    }
    return {
      count: log.attemptsMs.length,
      unsent: r.unsent.map(ms => new Date(ms).toISOString()),
      limitReached: isHard && r.limitReached,
    };
  }).catch(() => NONE);
  queue = run;
  return run;
}
