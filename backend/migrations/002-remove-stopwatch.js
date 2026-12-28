// 002 — Stopwatch timer mode removed.
//
// The app only ever offered Countdown and Pomodoro, so no row should hold
// STOPWATCH; this is a safety net for anything written straight through the
// API. Both fields now only accept COUNTDOWN | POMODORO, and a leftover
// STOPWATCH would fail validation the next time the document is saved.
//
//   sessions.timerMode            STOPWATCH → COUNTDOWN
//   users.settings.defaultTimerMode STOPWATCH → COUNTDOWN
//
// Idempotent: a re-run finds nothing to change.
export const id = '002-remove-stopwatch';

export async function up(db) {
  const sessions = await db.collection('sessions').updateMany(
    { timerMode: 'STOPWATCH' },
    { $set: { timerMode: 'COUNTDOWN' } },
  );
  const users = await db.collection('users').updateMany(
    { 'settings.defaultTimerMode': 'STOPWATCH' },
    { $set: { 'settings.defaultTimerMode': 'COUNTDOWN' } },
  );
  return { sessionsUpdated: sessions.modifiedCount, usersUpdated: users.modifiedCount };
}
