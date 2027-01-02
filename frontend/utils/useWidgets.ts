// Keeps the Home Screen and Lock Screen widgets up to date. Used once, in App.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { getRunning, watchRunning } from 'anchor-live-activity';
import { clearWidgets, saveWidgets } from 'anchor-widgets';
import { getCalendar, peekCalendar } from '../api/planner';
import { fmtHHMM, toDateStr, type SessionRecord } from '../store/sessions';
import type { UserProfile } from '../store/user';
import { getEvents, type CalendarEvent } from './calendar';
import { clockRange, clockText } from './clock';
import { addDays, shortDayMonth } from './dates';
import type { FocusStreak } from './streak';
import { AHEAD_DAYS, EVENT_DAYS, buildWidgetData } from './widgetData';

type Plan = Pick<Awaited<ReturnType<typeof getCalendar>>, 'blocks' | 'deadlines'>;

const WRITE = {
  range:    (from: Date, to: Date) => clockRange(fmtHHMM(from), fmtHHMM(to)),
  deadline: (t: Plan['deadlines'][number]) =>
    `${shortDayMonth(t.deadline)}${t.deadlineTime ? `, ${clockText(t.deadlineTime)}` : ''}`,
};

// Screens that show the plan ask for it when they open. Waiting a moment lets
// this read their answer instead of asking again.
const PLAN_WAIT_MS = 1500;
// Several things change together when a session starts or ends: save once.
const SAVE_WAIT_MS = 600;

export function useWidgets({ token, signedOut, ready, sessions, user, streak, streakDay, screen }: {
  token:     string | null;
  /** Known to be signed out, not just still loading. */
  signedOut: boolean;
  /** The sessions are really loaded: before that, and offline, the widgets keep what they have. */
  ready:     boolean;
  sessions:  SessionRecord[];
  user:      UserProfile;
  streak:    FocusStreak | null;
  streakDay: string | null;
  screen:    string;
}) {
  const [day,     setDay]     = useState(() => toDateStr(new Date()));
  const [plan,    setPlan]    = useState<Plan | null>(null);
  const [events,  setEvents]  = useState<CalendarEvent[]>([]);
  const [running, setRunning] = useState(getRunning);
  useEffect(() => watchRunning(setRunning), []);

  const load = useCallback((again: boolean) => {
    if (!token) return;
    const today = toDateStr(new Date());
    const ahead = addDays(today, AHEAD_DAYS);
    setDay(today);
    const seen = again ? undefined : peekCalendar(today, ahead, token);
    if (seen) setPlan(seen);
    else getCalendar(today, ahead, token).then(setPlan).catch(() => setPlan(p => p ?? { blocks: [], deadlines: [] }));
    const from = new Date();
    from.setHours(0, 0, 0, 0);
    const to = new Date(from);
    to.setDate(to.getDate() + EVENT_DAYS);
    getEvents(from, to, { excludeAnchor: true }).then(setEvents).catch(() => {});
  }, [token]);

  // A new session, or a change made on the screen just left (any change empties
  // the cache that peekCalendar reads).
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => load(false), PLAN_WAIT_MS);
    return () => clearTimeout(t);
  }, [ready, load, sessions.length, screen]);

  const json = useMemo(() => {
    if (!token || !ready || !plan) return null;
    return JSON.stringify(buildWidgetData({
      now: new Date(), goal: user.dailyGoalMinutes, createdAt: user.createdAt, sessions, streak, streakDay,
      blocks: plan.blocks, deadlines: plan.deadlines, events, running, write: WRITE,
    }));
  // `day`: the same data reads differently on a new day.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, ready, plan, events, running, sessions, user.dailyGoalMinutes, user.createdAt, streak, streakDay, day]);

  const latest = useRef<string | null>(null);
  const saved  = useRef<string | null>(null);
  latest.current = json;
  const save = useCallback(() => {
    const next = latest.current;
    if (!next || next === saved.current) return;
    saved.current = next;
    saveWidgets(next).catch(() => { saved.current = null; });
  }, []);
  useEffect(() => {
    if (!json) return;
    const t = setTimeout(save, SAVE_WAIT_MS);
    return () => clearTimeout(t);
  }, [json, save]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') load(true);
      else save();   // leaving: the widgets are what is seen next
    });
    return () => sub.remove();
  }, [load, save]);

  useEffect(() => {
    if (!signedOut) return;
    setPlan(null);
    setEvents([]);
    saved.current = null;
    clearWidgets().catch(() => {});
  }, [signedOut]);
}
