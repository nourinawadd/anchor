// ─── User profile & preferences ───────────────────────────────────────────────
// Single source of truth for the authenticated user.
// Read from nav.user; update via nav.updateUser() anywhere in the app.

export type SessionCategory = {
  id: string;
  name: string;
  createdAt: string;
};

export type UserProfile = {
  name: string;
  email: string;
  createdAt?: string;          // ISO date string from server
  hasPassword?: boolean;       // false for social-only accounts; hides "Change password"

  // ── Goals (drive progress bars on Dashboard & health score in Analytics) ──
  dailyGoalMinutes: number;    // target focus minutes per day  (default 120 = 2 h)
  weeklyGoalMinutes: number;   // target focus minutes per week (default 600 = 10 h)

  // ── Session defaults (pre-fill CreateSession screen) ─────────────────────
  preferredDuration: number;   // minutes, e.g. 25
  pomodoroEnabled: boolean;    // pre-check the Pomodoro toggle

  // ── Focus Streak goal (docs/gamification.md §1) ──────────────────────────
  // The user's latest choice. A change starts on the next Saturday; the rule in
  // effect today comes with the streak (nav.streak.mode / weeklyTarget).
  streakMode: 'DAILY' | 'WEEKLY';
  weeklyTarget: number;        // focus days per week, 1–7

  // ── Session categories ─────────────────────────────────────────────────────
  categories: SessionCategory[];

  // ── Preferences ───────────────────────────────────────────────────────────
  notificationsEnabled: boolean;
  reminderHour: number;   // evening hour: daily summary + goal nudge (streak alert at +1)
  nudgeHour: number;      // morning hour: start nudge, sent only if no session yet that day
  notify: {
    dailyNudge:      boolean;
    inSessionAlerts: boolean;
    dailySummary:    boolean;
    streakAlert:     boolean;
    goalNudge:       boolean;
    goalAchieved:    boolean;
  };
};

export const DEFAULT_USER: UserProfile = {
  name: 'User',
  email: '',
  dailyGoalMinutes: 120,
  weeklyGoalMinutes: 600,
  preferredDuration: 25,
  pomodoroEnabled: false,
  streakMode: 'DAILY',
  weeklyTarget: 5,
  categories: [],
  notificationsEnabled: true,
  reminderHour: 20,
  nudgeHour: 9,
  notify: {
    dailyNudge:      true,
    inSessionAlerts: true,
    dailySummary:    true,
    streakAlert:     true,
    goalNudge:       true,
    goalAchieved:    true,
  },
};

// ─── NFC tag types ────────────────────────────────────────────────────────────
export type UserTag = {
  _id: string;
  userId: string;
  tagId: { _id: string; uid: string; createdAt: string };
  label: string;
  registeredAt: string;
};

// ─── Goal chip definitions (used by SettingsScreen) ───────────────────────────
export const DAILY_GOAL_OPTIONS: { label: string; minutes: number }[] = [
  { label: '1 h',   minutes: 60  },
  { label: '1.5 h', minutes: 90  },
  { label: '2 h',   minutes: 120 },
  { label: '3 h',   minutes: 180 },
  { label: '4 h',   minutes: 240 },
];

export const WEEKLY_GOAL_OPTIONS: { label: string; minutes: number }[] = [
  { label: '5 h',  minutes: 300 },
  { label: '7 h',  minutes: 420 },
  { label: '10 h', minutes: 600 },
  { label: '15 h', minutes: 900 },
];
