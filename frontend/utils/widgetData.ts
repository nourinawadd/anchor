// What the Home Screen and Lock Screen widgets show (targets/widget). The app
// saves it on the phone for them (utils/useWidgets → modules/anchor-widgets);
// it is never sent anywhere. Everything that depends on the time of day is
// worked out in Swift, so the widgets stay right without the app.
// Pure (no React Native imports), so `npm test` covers it.
import type { PlanBlock, StudyTask } from '../api/planner';
import type { FocusStreak } from './streak';

/** How far ahead the plan is read: the same as Home, so one answer serves both. */
export const AHEAD_DAYS = 14;
/** Calendar events for today and the next days, for when Anchor isn't opened for a while. */
export const EVENT_DAYS = 3;
/** Days of focus time kept: the widgets show seven. */
const KEEP_DAYS = 8;
const MAX_ITEMS = 40;

/** The names must match `WidgetData` in targets/widget/WidgetData.swift (utils/widgets.test.ts). */
export type WidgetData = {
  goal:    number;                    // minutes a day
  since:   string | null;             // the day the account was made
  minutes: Record<string, number>;    // focus minutes by day
  streak:  {
    count: number; weekly: boolean; freezes: number;
    asOf: string | null;              // the day the server sent it; null = an old one, from the phone
    countedOn: string | null;         // that day, when it already counted
    weekEnd: string | null; weekDays: number; weekTarget: number;
  } | null;
  items: {
    plan: boolean;                    // a study block; false = a calendar event
    title: string; day: string; startMs: number; endMs: number;
    time: string;                     // "16:00–16:45"
    canStart: boolean;
  }[];
  deadlines: { title: string; day: string; line: string }[];
  session: { name: string; onBreak: boolean; endMs: number; paused: boolean; leftSecs: number; endsSession: boolean } | null;
};

/** The running session, as the Live Activity gets it (modules/anchor-live-activity). */
type Running = {
  sessionName: string; phase: 'focus' | 'break'; endDateMs: number; paused: boolean; remainingSecs: number; endsSession: boolean;
};

type Input = {
  now:       Date;
  goal:      number;
  createdAt: string | undefined;      // ISO
  sessions:  { completed: boolean; dateStr: string; duration: number }[];
  streak:    FocusStreak | null;
  /** The day the server sent `streak`; null when it is the one kept on the phone. */
  streakDay: string | null;
  blocks:    PlanBlock[];
  deadlines: StudyTask[];
  events:    { title: string; startDate: Date; endDate: Date; allDay?: boolean }[];
  running:   Running | null;
  /** How the app writes times (utils/clock) and dates (utils/dates). */
  write:     { range: (from: Date, to: Date) => string; deadline: (t: StudyTask) => string };
};

const pad = (n: number) => String(n).padStart(2, '0');
const dayOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Local midnight, `days` after the day of `d`. */
const midnight = (d: Date, days = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
/** That many minutes into a day, as the clock on the wall shows it. */
const atMinute = (day: string, minute: number) => {
  const d = new Date(`${day}T00:00:00`);
  d.setHours(0, minute);
  return d;
};

const endOf = (b: PlanBlock) => atMinute(b.dateStr, b.startMinute + b.durationMinutes).getTime();

/**
 * The block that "Start" on the Up next widget is about: the first planned one
 * of today that isn't over. The same rule as `rows(at:)` in WidgetData.swift.
 */
export function nextBlock(blocks: PlanBlock[], now: Date): PlanBlock | undefined {
  const today = dayOf(now);
  return blocks
    .filter(b => b.dateStr === today && b.status === 'PLANNED' && endOf(b) > now.getTime())
    .sort((a, b) => a.startMinute - b.startMinute)[0];
}

export function buildWidgetData(input: Input): WidgetData {
  const { now, write, streak, running } = input;
  const today = dayOf(now);
  const first = dayOf(midnight(now, -(KEEP_DAYS - 1)));
  const last  = dayOf(midnight(now, AHEAD_DAYS));

  const minutes: Record<string, number> = {};
  for (const s of input.sessions) {
    if (s.completed && s.dateStr >= first) minutes[s.dateStr] = (minutes[s.dateStr] ?? 0) + s.duration;
  }
  for (const day of Object.keys(minutes)) minutes[day] = Math.round(minutes[day]);

  const items: WidgetData['items'] = input.blocks
    .filter(b => b.dateStr >= today && b.dateStr <= last && (b.status === 'PLANNED' || b.status === 'IN_PROGRESS'))
    .map(b => {
      const from = atMinute(b.dateStr, b.startMinute);
      const to   = new Date(endOf(b));
      return {
        plan: true, title: b.taskTitle ?? 'Study', day: b.dateStr,
        startMs: from.getTime(), endMs: to.getTime(), time: write.range(from, to), canStart: b.status === 'PLANNED',
      };
    });
  // An event that runs over midnight is there on each of its days.
  for (let i = 0; i < EVENT_DAYS; i++) {
    const from = midnight(now, i), to = midnight(now, i + 1);
    for (const e of input.events) {
      if (e.startDate >= to || e.endDate <= from) continue;
      items.push({
        plan: false, title: e.title, day: dayOf(from),
        startMs: Math.max(e.startDate.getTime(), from.getTime()), endMs: Math.min(e.endDate.getTime(), to.getTime()),
        time: e.allDay ? 'All day' : write.range(e.startDate, e.endDate), canStart: false,
      });
    }
  }
  items.sort((a, b) => a.startMs - b.startMs || Number(b.plan) - Number(a.plan));

  const dueKey = (t: StudyTask) => t.deadline + (t.deadlineTime ?? '24:00');
  const deadlines = input.deadlines
    .filter(t => t.status === 'OPEN' && t.deadline >= today)
    .sort((a, b) => dueKey(a).localeCompare(dueKey(b)))
    .slice(0, 10)
    .map(t => ({ title: t.title, day: t.deadline, line: write.deadline(t) }));

  return {
    goal:  Math.max(1, Math.round(input.goal)),
    since: input.createdAt ? dayOf(new Date(input.createdAt)) : null,
    minutes,
    streak: streak && {
      count: streak.current, weekly: streak.unit === 'weeks', freezes: streak.freezes,
      asOf: input.streakDay, countedOn: streak.todayIsFocusDay ? input.streakDay : null,
      weekEnd: streak.week?.end ?? null, weekDays: streak.week?.focusDays ?? 0, weekTarget: streak.week?.target ?? streak.weeklyTarget,
    },
    items: items.slice(0, MAX_ITEMS),
    deadlines,
    session: running && {
      name: running.sessionName, onBreak: running.phase === 'break', endMs: Math.round(running.endDateMs),
      paused: running.paused, leftSecs: Math.round(running.remainingSecs), endsSession: running.endsSession,
    },
  };
}
