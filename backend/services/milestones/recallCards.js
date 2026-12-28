// Sharp Memory's fact: how many Recall Cards the user has remembered
// (docs/gamification.md "Build decisions → Recall Cards": a card retired by
// "Got it" on its 7-day step counts as remembered).
//
// Cards are reviewed before a session, so the check at that session's end
// picks it up and it appears on that session's summary.
import { countRemembered } from '../recall/cardService.js';

export async function countRememberedCards(userId) {
  return countRemembered(userId);
}
