// 002 — Focus Streak: keep everyone's best streak.
//
//   users.streakState.longestDays ← max(statistics.longestStreak) per user
//
// The new streak (services/streak) is replayed from session history, and the
// longest streak is a high-water mark on the user that is never lowered. Seed
// it from the longest the old streak ever recorded, so nobody's best streak
// drops when the rules change. $max makes it idempotent and never lowers a
// value already there.
export const id = '002-streak-longest';

export async function up(db) {
  const best = await db.collection('statistics').aggregate([
    { $match: { longestStreak: { $gt: 0 } } },
    { $group: { _id: '$userId', longest: { $max: '$longestStreak' } } },
  ]).toArray();
  if (!best.length) return { usersUpdated: 0 };

  const res = await db.collection('users').bulkWrite(best.map(b => ({
    updateOne: {
      filter: { _id: b._id },
      update: { $max: { 'streakState.longestDays': b.longest } },
    },
  })));
  return { usersUpdated: res.modifiedCount };
}
