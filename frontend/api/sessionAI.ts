// frontend/api/sessionAI.ts
// AI around focus sessions:
//   GET /api/ai/sessions/:id/recap  two-line recap for "Session complete"
//   GET /api/ai/next-session        smart suggestion for the next session
// The server picks every number; the AI only words the text.

import { apiFetch } from './client';

export type RecapNextAction =
  | { type: 'OPEN_PLAN' }
  | { type: 'START_QUIZ'; courseId: string; topic: string }
  | { type: 'START_SESSION'; minutes: number };

export type SessionRecap = {
  recap: { text: string; source: 'llm' | 'fallback'; cached: boolean };
  /** What to do next, picked by the server. null when nothing stands out. */
  next: { code: 'NEXT_BLOCK' | 'WEAK_TOPIC' | 'DEADLINE_SOON' | 'SHORTER_SESSION'; text: string; action: RecapNextAction } | null;
};

/** 409 SESSION_NOT_ENDED while the session is still running. */
export function getSessionRecap(sessionId: string, token: string | null = null): Promise<SessionRecap> {
  return apiFetch(`/ai/sessions/${sessionId}/recap`, token);
}

export type NextSession = {
  kind: 'PLAN_BLOCK' | 'ROUTINE' | 'DEADLINE' | 'WEAK_TOPIC' | 'USUAL';
  categoryId: string;
  categoryName: string | null;
  title: string;
  minutes: number;
  /** 'now' or a local 'HH:MM' */
  startAt: string;
  goodTimeNow: boolean;
  bestTime: string | null;
  planBlockId: string | null;
  routineId: string | null;
  taskId: string | null;
  courseId: string | null;
  topic: string | null;
  /** One sentence: why this session. */
  text: string;
  source: 'llm' | 'fallback';
};

/** null when the user has no subjects yet. */
export function getNextSession(token: string | null = null): Promise<{ suggestion: NextSession | null }> {
  return apiFetch('/ai/next-session', token);
}
