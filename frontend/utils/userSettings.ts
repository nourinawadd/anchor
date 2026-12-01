// Saving a user setting: updates local state instantly and fires a background
// sync to PATCH /user/settings. Shared by Settings and Notification settings.
import type { NavProps, UserProfile } from '../App';
import { apiFetch } from '../api/client';

export async function updateAndSync(nav: Pick<NavProps, 'updateUser' | 'token'>, updates: Partial<UserProfile>) {
  nav.updateUser(updates);
  const { token } = nav;
  if (!token) return;

  const backendUpdates: Record<string, unknown> = {};
  if (updates.dailyGoalMinutes    !== undefined) backendUpdates.dailyGoalMinutes    = updates.dailyGoalMinutes;
  if (updates.weeklyGoalMinutes   !== undefined) backendUpdates.weeklyGoalMinutes   = updates.weeklyGoalMinutes;
  if (updates.preferredDuration   !== undefined) backendUpdates.defaultDuration     = updates.preferredDuration;
  if (updates.pomodoroEnabled     !== undefined) backendUpdates.defaultTimerMode    = updates.pomodoroEnabled ? 'POMODORO' : 'COUNTDOWN';
  if (updates.notificationsEnabled !== undefined) backendUpdates.notificationsEnabled = updates.notificationsEnabled;
  if (updates.reminderHour         !== undefined) backendUpdates.reminderHour         = updates.reminderHour;
  if (updates.nudgeHour            !== undefined) backendUpdates.nudgeHour            = updates.nudgeHour;
  if (updates.notify               !== undefined) backendUpdates.notify               = updates.notify;

  try {
    await apiFetch('/user/settings', token, {
      method: 'PATCH',
      body: JSON.stringify(backendUpdates),
    });
  } catch {
    // Local state is already updated; silently ignore transient network failures.
  }
}
