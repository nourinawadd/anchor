// Session ends that couldn't reach the server (docs/focus-modes.md, "Offline
// ends"), in every mode: a Strict strike, or an Easy / Medium session stopped
// while offline (else the next launch would resume it or complete it with its
// full time). The end is kept on the device and sent once the app can reach
// the server again: at launch, sign-in and every return to the
// foreground (App.refreshSessions). It is sent exactly once: the server
// refuses to end a session twice, and any answer from the server (accepted or
// refused) removes it from the queue. Only a network failure or a server
// error (5xx, or 401 before sign-in) keeps it.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiFetch } from '../api/client';

const KEY = 'anchor.pendingEnds';

export type PendingEnd = {
  sessionId: string;
  /** The PATCH /sessions/:id/end body, exactly as it would have been sent. */
  body: Record<string, unknown>;
  /** Blocked-app attempts (ISO times) the server must have before the end. */
  attempts?: string[];
  queuedAtMs: number;
};

async function read(): Promise<PendingEnd[]> {
  try { return JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]'); } catch { return []; }
}

async function write(list: PendingEnd[]) {
  if (list.length === 0) await AsyncStorage.removeItem(KEY).catch(() => {});
  else await AsyncStorage.setItem(KEY, JSON.stringify(list)).catch(() => {});
}

/** Whether an /end failure means "try again later" (no answer, or a server-side problem). */
export function isRetryable(err: unknown): boolean {
  const status = (err as { status?: number } | null)?.status;
  return status == null || status >= 500 || status === 401;
}

/** Keep an /end to send later. One per session: a later one replaces it. */
export async function queueEnd(sessionId: string, body: Record<string, unknown>, attempts: string[] = []) {
  const list = (await read()).filter(p => p.sessionId !== sessionId);
  await write([...list, { sessionId, body, attempts, queuedAtMs: Date.now() }]);
}

/** Ids of sessions whose end is still waiting to be sent. */
export async function pendingEndIds(): Promise<Set<string>> {
  return new Set((await read()).map(p => p.sessionId));
}

let flushing: Promise<string[]> | null = null;

/**
 * Resolves once no flush is in flight. The streak is loaded after this, so it
 * never reads a history that is still missing an offline end (a day could
 * look missed and a freeze look used when it wasn't).
 */
export function whenFlushed(): Promise<void> {
  return flushing ? flushing.then(() => {}, () => {}) : Promise.resolve();
}

/** Send every queued end. Returns the ids the server has now answered for. */
export function flushPendingEnds(token: string): Promise<string[]> {
  if (flushing) return flushing;
  flushing = (async () => {
    const done: string[] = [];
    for (const p of await read()) {
      try {
        // Attempts first: in Hard they decide the strike. The server ignores
        // one it already has, so sending them again is safe.
        for (const timestamp of p.attempts ?? []) {
          await apiFetch(`/sessions/${p.sessionId}/log`, token, {
            method: 'POST',
            body: JSON.stringify({ event: 'APP_BLOCKED', timestamp, metadata: { source: 'shield' } }),
          });
        }
        await apiFetch(`/sessions/${p.sessionId}/end`, token, { method: 'PATCH', body: JSON.stringify(p.body) });
        done.push(p.sessionId);
      } catch (e) {
        // Already ended, or gone: nothing left to send. Otherwise keep it.
        if (!isRetryable(e)) done.push(p.sessionId);
      }
    }
    // Re-read: keeps anything queued while this ran.
    const sent = new Set(done);
    await write((await read()).filter(p => !sent.has(p.sessionId)));
    return done;
  })().finally(() => { flushing = null; });
  return flushing;
}
