// Sharp Memory's fact: how many Recall Cards the user has remembered
// (docs/gamification.md "Build decisions → Recall Cards": a card retired by
// "Got it" on its 7-day step counts as remembered).
//
// Recall Cards aren't built yet, so this is always 0 and Sharp Memory stays
// locked. To connect it, count the user's remembered cards here, e.g.
//   return RecallCard.countDocuments({ userId, rememberedAt: { $ne: null } });
// Cards are reviewed before a session, so the check at that session's end
// picks it up and it appears on that session's summary. Nothing else changes.
// eslint-disable-next-line no-unused-vars
export async function countRememberedCards(userId) {
  return 0;
}
