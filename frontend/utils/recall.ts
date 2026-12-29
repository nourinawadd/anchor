// Recall Cards display helpers (docs/gamification.md §3). The server owns the
// cards, their schedule and the stats; the app only shows them and sends answers.
// Pure (no React Native imports), so `npm test` covers it.

export type SessionType = 'STUDY' | 'OTHER';
export type RecallResult = 'GOT_IT' | 'FORGOT';

/** One card, as every /recall endpoint returns it. `back` is the user's note. */
export type RecallCard = {
  id:          string;
  sessionId:   string;
  sessionName: string;
  sessionDay:  string;            // YYYY-MM-DD
  front:       string;
  back:        string;
  frontSource: 'AI' | 'EDITED' | 'NOTE';
  aiQuestion:  string | null;     // null when the AI wasn't available
  step:        number;
  dueDay:      string | null;
  retired:     boolean;
  remembered:  boolean;
};

/** GET /recall/cards/due */
export type DueCards = { today: string; total: number; cards: RecallCard[] };

/** GET /recall/stats. Accuracy is a whole percent, null with no answers. */
export type RecallStats = {
  created:        number;
  remembered:     number;
  answers:        number;
  gotIt:          number;
  accuracy:       number | null;
  accuracyByWeek: { weekStart: string; answers: number; gotIt: number; accuracy: number | null }[];
};

/** Longest note and question the server accepts (backend/models/RecallCard.js). */
export const RECALL_TEXT_MAX = 300;

/** AsyncStorage key for the last Study / Other choice on New Session. */
export const SESSION_TYPE_STORAGE_KEY = 'anchor.sessionType';

export function parseSessionType(v: unknown): SessionType | null {
  return v === 'STUDY' || v === 'OTHER' ? v : null;
}

/** The last choice, Study the first time. A Study Planner session is always Study. */
export function initialSessionType(saved: unknown, fromPlan: boolean): SessionType {
  return fromPlan ? 'STUDY' : parseSessionType(saved) ?? 'STUDY';
}

/**
 * The SessionComplete nav param that offers "What's one thing you learned?".
 * Set only when the server stored the session as a completed Study session, and
 * '' otherwise, so an earlier session can't carry over through the merged params.
 */
export function recallParam(session: unknown): { recallSessionId: string } {
  const s = session as { id?: unknown; status?: unknown; sessionType?: unknown; strike?: unknown } | null | undefined;
  const ok = !!s && typeof s.id === 'string' && s.status === 'COMPLETED' && s.sessionType === 'STUDY' && !s.strike;
  return { recallSessionId: ok ? (s!.id as string) : '' };
}

const DAYS   = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Quick recall from Tuesday" (yesterday, or a date once it's a week old). */
export function recallTitle(sessionDay: string, today: string): string {
  const day = new Date(`${sessionDay}T00:00:00Z`);
  const ago = Math.round((Date.parse(`${today}T00:00:00Z`) - day.getTime()) / 86_400_000);
  if (!Number.isFinite(ago)) return 'Quick recall';
  const when = ago === 0 ? 'today'
    : ago === 1 ? 'yesterday'
    : ago > 1 && ago < 7 ? DAYS[day.getUTCDay()]
    : `${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]}`;
  return `Quick recall from ${when}`;
}

/** An idempotency key: the same answer sent twice counts once. */
export function newAnswerId(): string {
  const part = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');
  return `${Date.now().toString(36)}-${part()}${part()}`;
}

export function accuracyText(accuracy: number | null): string {
  return accuracy === null ? '—' : `${accuracy}%`;
}

/** A reply that looks like RecallStats (an older server has no such route). */
export function isRecallStats(v: unknown): v is RecallStats {
  const s = v as RecallStats | null;
  return !!s && typeof s === 'object' && typeof s.created === 'number'
    && typeof s.remembered === 'number' && Array.isArray(s.accuracyByWeek);
}
