// frontend/api/recall.ts
// Recall Cards endpoints (docs/gamification.md, "Recall Cards → Backend API").
import { apiFetch, cachedFetch, peekCached } from './client';
import { isRecallStats, type DueCards, type RecallCard, type RecallResult, type RecallStats } from '../utils/recall';

const STATS_PATH = '/recall/stats';

/**
 * Create the session's card. The server also writes a question for it with AI;
 * card.aiQuestion is null when it couldn't. If the session already has a card
 * (the first reply was lost), that card is returned.
 */
export async function createRecallCard(sessionId: string, note: string, token: string | null): Promise<RecallCard> {
  try {
    const res = await apiFetch<{ card: RecallCard }>('/recall/cards', token, {
      method: 'POST', body: JSON.stringify({ sessionId, note }),
    });
    return res.card;
  } catch (e: any) {
    if (e?.code === 'CARD_EXISTS' && e.card) return e.card as RecallCard;
    throw e;
  }
}

/** Write your own question, or keep the note ("What did you learn in …?"). */
export async function chooseRecallFront(
  cardId: string, choice: { choice: 'EDIT'; front: string } | { choice: 'NOTE' }, token: string | null,
): Promise<RecallCard> {
  const res = await apiFetch<{ card: RecallCard }>(`/recall/cards/${cardId}`, token, {
    method: 'PATCH', body: JSON.stringify(choice),
  });
  return res.card;
}

/** At most 3 cards due today or earlier, oldest first. */
export const getDueCards = (token: string | null) => apiFetch<DueCards>('/recall/cards/due', token);

export const answerRecallCard = (cardId: string, answerId: string, result: RecallResult, token: string | null) =>
  apiFetch(`/recall/cards/${cardId}/answers`, token, {
    method: 'POST', body: JSON.stringify({ answerId, result }),
  });

export function peekRecallStats(token: string | null): RecallStats | null {
  const v = peekCached<unknown>(STATS_PATH, token);
  return isRecallStats(v) ? v : null;
}

/** null when the server has no Recall Cards (older) or can't be reached: the section is hidden. */
export async function getRecallStats(token: string | null): Promise<RecallStats | null> {
  try {
    const v = await cachedFetch<unknown>(STATS_PATH, token);
    return isRecallStats(v) ? v : null;
  } catch {
    return null;
  }
}
