// Scoring a round of flashcards. The student marks each card after seeing its
// answer; a skipped card counts as missed. Pure, so it can be tested.

export const MARKS = ['right', 'wrong', 'skipped'] as const;
export type Mark = (typeof MARKS)[number];

export const countRight = (marks: readonly (Mark | null)[]) => marks.filter(m => m === 'right').length;

/** The cards to practise: those of `deck` (card numbers) not marked right, in the same order. */
export const missedCards = (deck: readonly number[], marks: readonly (Mark | null)[]) =>
  deck.filter(i => marks[i] !== 'right');

/** Card numbers for the result list: wrong first, then skipped, then right. */
export const resultOrder = (marks: readonly Mark[]) => {
  const rank: Record<Mark, number> = { wrong: 0, skipped: 1, right: 2 };
  return marks.map((_, i) => i).sort((a, b) => rank[marks[a]] - rank[marks[b]] || a - b);
};
