// frontend/screens/HistoryScreen.tsx
// The Calendar. One feed (GET /planner/calendar) shows past sessions, deadlines
// and planned study blocks in a Day / Week / Month view. Past sessions keep
// History's delete (swipe or long-press a session).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, PanResponder, Pressable, ScrollView, StyleSheet, View,
} from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavProps } from '../App';
import AddToCalendarSheet from '../components/AddToCalendarSheet';
import SwipeToDelete from '../components/SwipeToDelete';
import { getEvents, type CalendarEvent } from '../utils/calendar';
import { Page, PageWindow, follow, settle } from '../components/CalendarPager';
import { WeekdayHeader, DayRow, CalendarLegend, monthWeeks, weeksHeight, type DayMarks } from '../components/CalendarGrid';
import {
  Card, GUTTER, LinkButton, RoundButton, Row as ListRow, Section, Segmented, SmallButton, SmallRound, Stats, TabHeader,
  Tag, Txt, TAB_BAR_SPACE, lift, radius, useUI, Spinner, PullRefresh, PullSpinner,
} from '../ui';
import { useResponsive } from '../utils/responsive';
import { computeDailyProgress, fmtHHMM, toDateStr, normalizeBreakFields, type SessionRecord } from '../store/sessions';
import { modeLabel, strikeMessage } from '../utils/focusMode';
import { apiFetch } from '../api/client';
import { getCalendar, peekCalendar, deleteTask, type CalendarFeed, type PlanBlock, type StudyTask, type TaskKind } from '../api/planner';
import {
  addDays, weekStartOf, firstOfMonth, lastOfMonth, parseDay, shortDayMonth, dayMonth, fullDay, monthLabel,
} from '../utils/dates';
import { clockRange, clockText } from '../utils/clock';
import { hLight, hSelection } from '../utils/haptics';
import { useScreenEvents } from '../utils/screenEvents';

type CalView = 'day' | 'week' | 'month';
const VIEWS: { id: CalView; label: string }[] = [
  { id: 'day', label: 'Day' }, { id: 'week', label: 'Week' }, { id: 'month', label: 'Month' },
];
const KIND_LABEL: Record<TaskKind, string> = { EXAM: 'Exam', QUIZ: 'Quiz', ASSIGNMENT: 'Assignment', STUDY: 'Study' };

type Feed = Omit<CalendarFeed, 'sessions'> & { sessions: SessionRecord[] };

// Missing lists become empty ones, so a partial response can't crash the render.
const toFeed = (f: CalendarFeed): Feed => ({
  ...f,
  sessions:  (f.sessions ?? []).map(normalizeBreakFields),
  deadlines: f.deadlines ?? [],
  blocks:    f.blocks ?? [],
});

type Row =
  | { type: 'due';  key: string; task: StudyTask }
  | { type: 'event'; key: string; event: CalendarEvent }
  | { type: 'plan'; key: string; block: PlanBlock }
  | { type: 'done'; key: string; session: SessionRecord };

type Month = { y: number; m: number };   // m: 0–11
const addMonths = (v: Month, n: number): Month => { const d = new Date(v.y, v.m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; };

const rangeKey = (from: string, to: string) => `${from}_${to}`;

// Rows drawn on a page that hasn't been opened yet: enough to fill the screen
// while it slides in.
const PREVIEW_ROWS = 12;

/** What one page shows. */
type PageData = {
  k: -1 | 0 | 1;                   // before, on or after the page on screen
  from: string; to: string;        // the range loaded for it
  label: string;
  weeks: string[][];               // the day rows in the card (none in Day)
  month?: number;                  // 0–11, in Month
  picked: string | null;
  ready: boolean;                  // its feed has arrived
  shown: Feed | null;
  marks: (d: string) => DayMarks;
  goal: (d: string) => number | null;
  sections: { day: string; rows: Row[] }[];
};

export default function HistoryScreen({ nav }: { nav: NavProps }) {
  const { width, sidePadding } = useResponsive();
  const categories = nav.user.categories ?? [];
  const clientToday = toDateStr(new Date());
  const insets = useSafeAreaInsets();
  const c = useUI();

  const [view,      setView]      = useState<CalView>('week');
  const [selDay,    setSelDay]    = useState(clientToday);
  // A day tapped in Week / Month: highlighted, and the list shows only that day.
  const [picked,    setPicked]    = useState<string | null>(null);
  const [weekStart, setWeekStart] = useState(weekStartOf(clientToday));
  const [month,     setMonth]     = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  // By range (rangeKey), for the page on screen and the ones beside it.
  // Last result for this range shows at once (api/client cache); load() refreshes it.
  const [feeds,     setFeeds]     = useState<Record<string, Feed>>(() => {
    const ws = weekStartOf(clientToday);
    const cached = peekCalendar(ws, addDays(ws, 6), nav.token);
    return cached ? { [rangeKey(ws, addDays(ws, 6))]: toFeed(cached) } : {};
  });
  const [loading,   setLoading]   = useState(true);
  const [error,     setError]     = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [addOpen,   setAddOpen]   = useState(false);

  // The range the current view shows (the day view loads its week).
  const [from, to] = view === 'month'
    ? [firstOfMonth(month.y, month.m), lastOfMonth(month.y, month.m)]
    : [weekStart, addDays(weekStart, 6)];

  const today = feeds[rangeKey(from, to)]?.today ?? clientToday;

  // The ranges before and after it: loaded too, so they're there when swiped in.
  const [prevRange, nextRange] = view === 'month'
    ? [-1, 1].map(n => { const v = addMonths(month, n); return [firstOfMonth(v.y, v.m), lastOfMonth(v.y, v.m)] as const; })
    : [-7, 7].map(n => [addDays(from, n), addDays(to, n)] as const);

  // Switching view or range quickly starts several loads; only the latest one
  // may write, so a slow answer can't land on top of a newer one.
  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    const put = (a: string, b: string, f: CalendarFeed) => setFeeds(all => ({ ...all, [rangeKey(a, b)]: toFeed(f) }));
    const cached = peekCalendar(from, to, nav.token);
    if (cached) put(from, to, cached);
    for (const [a, b] of [prevRange, nextRange]) {
      const beside = peekCalendar(a, b, nav.token);
      if (beside) put(a, b, beside);
      // A failure shows once that range is opened.
      else getCalendar(a, b, nav.token).then(f => { if (seq === loadSeq.current) put(a, b, f); }).catch(() => {});
    }
    try {
      const f = await getCalendar(from, to, nav.token);
      if (seq !== loadSeq.current) return;
      put(from, to, f);
      setError(false);
    } catch (e: any) {
      if (seq !== loadSeq.current) return;
      if (e?.status === 401) { nav.signOut(); return; }
      setError(true);
    } finally {
      if (seq === loadSeq.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to, nav.token]);

  // ── The iPhone's calendar events for the range (when Calendar sync is on) ──
  // By day of their start, with the ranges beside it. The Anchor calendar is
  // left out: those are the sessions already listed here.
  const [events,     setEvents]     = useState<Record<string, CalendarEvent[]>>({});
  const [eventsTick, setEventsTick] = useState(0);   // bumped by pull-to-refresh
  useEffect(() => {
    let alive = true;
    const start = parseDay(prevRange[0]); start.setHours(0, 0, 0, 0);
    const end   = parseDay(nextRange[1]); end.setHours(23, 59, 59, 999);
    getEvents(start, end, { excludeAnchor: true }).then(list => {
      if (!alive) return;
      const byDay: Record<string, CalendarEvent[]> = {};
      list.forEach(e => { (byDay[toDateStr(e.startDate)] ??= []).push(e); });
      setEvents(byDay);
    });
    return () => { alive = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to, eventsTick]);

  // ── Swipe-to-delete state (session rows) ──
  const [openRow,    setOpenRow]    = useState<string | null>(null);   // the one row showing Delete
  const [collapsing, setCollapsing] = useState<string | null>(null);   // the row shrinking away
  const [hidden,     setHidden]     = useState<string[]>([]);          // deleted (pending or done): not shown
  const [undoFor,    setUndoFor]    = useState<SessionRecord[] | null>(null);   // the toast
  const pending    = useRef<{ list: SessionRecord[]; timer: ReturnType<typeof setTimeout> } | null>(null);
  const rowTouch   = useRef<string | null>(null);   // session row the current touch started on
  const openRowRef = useRef(openRow);
  openRowRef.current = openRow;

  useEffect(() => { load(); }, [load]);

  // ── Pages: the one on screen and its neighbours ──
  const goalMins = nav.user.dailyGoalMinutes;
  const [page, setPage] = useState(0);   // counts up and down as the range moves
  // The page last left, still sliding out: it keeps its tapped day and all its rows.
  const [left, setLeft] = useState<{ page: number; picked: string | null } | null>(null);

  const pages = useMemo(() => {
    const build = (k: -1 | 0 | 1): PageData => {
      const mon  = addMonths(month, k);
      const day  = addDays(selDay, k);
      const week = view === 'day' ? weekStartOf(day) : addDays(weekStart, 7 * k);
      const [a, b] = view === 'month' ? [firstOfMonth(mon.y, mon.m), lastOfMonth(mon.y, mon.m)] : [week, addDays(week, 6)];
      const leaving = k !== 0 && left?.page === page + k;
      const pick = view === 'day' ? null : k === 0 ? picked : leaving ? left.picked : null;

      // Until this range arrives, another feed may cover some of its days.
      // Only what falls inside the range is shown. Deleted sessions are left
      // out (also from the water in the days and the counts).
      const own = feeds[rangeKey(a, b)];
      const all = Object.values(feeds);
      const feed = own ?? all.find(f => f.from <= a && f.to >= b) ?? all.find(f => f.from <= b && f.to >= a);
      const inRange = (d: string) => d >= a && d <= b;
      const shown = feed ? {
        ...feed,
        sessions:  feed.sessions.filter(s => inRange(s.dateStr) && !hidden.includes(s.id)),
        deadlines: feed.deadlines.filter(t => inRange(t.deadline)),
        blocks:    feed.blocks.filter(x => inRange(x.dateStr)),
      } : null;

      // Markers
      const marks: Record<string, DayMarks> = {};
      const mark = (d: string, kind: keyof DayMarks) => { (marks[d] ??= {})[kind] = true; };
      shown?.deadlines.forEach(t => mark(t.deadline, 'due'));
      shown?.blocks.forEach(x => { if (x.status === 'PLANNED' && x.dateStr >= today) mark(x.dateStr, 'plan'); });

      // How full each day is, in percent of the daily goal. No entry (number
      // only) for future days and days the feed doesn't cover.
      const goal: Record<string, number> = {};
      if (shown && view !== 'day') {
        for (let d = a; d <= b && d <= today; d = addDays(d, 1)) {
          if (d >= shown.from && d <= shown.to) goal[d] = computeDailyProgress(shown.sessions, goalMins, d);
        }
      }

      // Rows per day: due, then events, planned and done
      const rowsFor = (d: string): Row[] => {
        if (!shown) return [];
        const rows: Row[] = [];
        shown.deadlines.filter(t => t.deadline === d)
          .forEach(t => rows.push({ type: 'due', key: `t${t.id}`, task: t }));
        (events[d] ?? [])
          .forEach((e, i) => rows.push({ type: 'event', key: `e${d}-${i}`, event: e }));
        // DONE blocks are already shown as their session.
        shown.blocks.filter(x => x.dateStr === d && x.status !== 'DONE')
          .forEach(x => rows.push({ type: 'plan', key: `b${x.id}`, block: x }));
        shown.sessions.filter(s => s.dateStr === d)
          .sort((x, y) => y.startTime.localeCompare(x.startTime))
          .forEach(s => rows.push({ type: 'done', key: `s${s.id}`, session: s }));
        return rows;
      };

      // Today and the days after it first, then past days, newest first.
      let days: string[] = [];
      if (view === 'day') days = [day];
      else if (pick) days = [pick];
      else {
        for (let d = a; d <= b; d = addDays(d, 1)) days.push(d);
        days = [...days.filter(d => d >= today), ...days.filter(d => d < today).reverse()];
      }
      let room = k === 0 || leaving ? Infinity : PREVIEW_ROWS;
      const sections: PageData['sections'] = [];
      for (const d of days) {
        if (room <= 0) break;
        const rows = rowsFor(d).slice(0, room);
        room -= rows.length;
        if (rows.length > 0) sections.push({ day: d, rows });
      }

      return {
        k, from: a, to: b, picked: pick, ready: !!own, shown, sections,
        label: view === 'day' ? fullDay(day)                                   // "Monday 28 December"
          : view === 'week' ? `${dayMonth(a)} – ${dayMonth(b)}`                // "30 Nov – 6 Dec"
          : monthLabel(mon.y, mon.m),                                          // "December 2026"
        weeks: view === 'day' ? [] : view === 'month' ? monthWeeks(mon.y, mon.m) : [Array.from({ length: 7 }, (_, i) => addDays(a, i))],
        month: view === 'month' ? mon.m : undefined,
        marks: d => marks[d] ?? {},
        goal:  d => goal[d] ?? null,
      };
    };
    return [build(-1), build(0), build(1)];
  }, [feeds, events, hidden, view, selDay, weekStart, month, picked, left, page, today, goalMins]);
  const onScreen = pages[1];

  const dayLabel = (d: string) => {
    const prefix = d === today ? 'Today, ' : d === addDays(today, 1) ? 'Tomorrow, ' : d === addDays(today, -1) ? 'Yesterday, ' : '';
    return prefix + shortDayMonth(d);
  };

  // ── Actions ──
  const pickView = (v: CalView) => {
    hSelection();
    setPicked(null);
    setLeft(null);
    if (v === 'day') { const d = picked ?? selDay; setSelDay(d); setWeekStart(weekStartOf(d)); }
    if (v === 'month') { const d = parseDay(view === 'day' ? selDay : weekStart); setMonth({ y: d.getFullYear(), m: d.getMonth() }); }
    if (v === 'week' && view === 'month') {
      // Back to the week of the month's first day, or this week if it's this month.
      const first = firstOfMonth(month.y, month.m);
      setWeekStart(weekStartOf(today >= first && today <= lastOfMonth(month.y, month.m) ? today : first));
    }
    setView(v);
  };

  // Tap a day in Week / Month: select it (tap again to show the whole range).
  // A neighbouring month's day in the month grid moves to that month.
  const pickDay = (d: string) => {
    hSelection();
    if (view === 'month' && parseDay(d).getMonth() !== month.m) {
      goRef.current(d < from ? -1 : 1);
    }
    setPicked(cur => (cur === d ? null : d));
    setSelDay(d);
  };
  // Always the same function, so the day cells (memoised) only draw again when
  // their own day changes.
  const pickDayRef = useRef(pickDay);
  pickDayRef.current = pickDay;
  const onPickDay  = useCallback((d: string) => pickDayRef.current(d), []);

  const shiftWeek  = (n: number) => { hSelection(); setPicked(null); setWeekStart(w => addDays(w, 7 * n)); };
  const shiftDay   = (n: number) => {
    hSelection();
    const d = addDays(selDay, n);
    setSelDay(d);
    setWeekStart(weekStartOf(d));
  };

  const shiftMonth = (n: number) => { hSelection(); setPicked(null); setMonth(v => addMonths(v, n)); };

  // ── Paging (Day / Week / Month): previous / next day, week or month ──
  // As in Apple Calendar. Two pagers: the days in the card, and everything
  // under it. The one under the finger follows it with the next page attached.
  // On release the title changes at once, that pager settles, and the other
  // one pages across after it. The arrows move both together.
  // Gestures starting within 24 px of the left edge are left for App's edge
  // swipe (back).
  const daysPos = useSharedValue(0);
  const bodyPos = useSharedValue(0);
  const pageRef = useRef(0);
  const scroll  = useRef<ScrollView>(null);
  const scrollY = useRef(0);
  const bodyY   = useRef(0);
  const side    = GUTTER + sidePadding;
  const daysW   = width - 2 * side - 2;   // inside the card's 1 pt border

  type Pager = 'days' | 'body';
  const goRef = useRef<(dir: 1 | -1, led?: Pager, velocity?: number) => void>(() => {});
  goRef.current = (dir, led, velocity) => {
    const n = pageRef.current + dir;
    setLeft({ page: pageRef.current, picked });
    pageRef.current = n;
    setPage(n);
    if (view === 'day') shiftDay(dir); else if (view === 'week') shiftWeek(dir); else shiftMonth(dir);
    if (led === 'days') settle(daysPos, n, velocity); else follow(daysPos, n);
    if (led === 'body') settle(bodyPos, n, velocity); else follow(bodyPos, n);
    // Far down a long list, the new page would be out of view: show its start.
    if (scrollY.current > bodyY.current) scroll.current?.scrollTo({ y: bodyY.current, animated: true });
  };

  const touchOnDays = useRef(false);   // the current touch started on the days
  const drag = useRef<{ pager: Pager; from: number }>({ pager: 'body', from: 0 });
  const pagerRef = useRef((_p: Pager) => ({ pos: bodyPos, width }));
  pagerRef.current = p => (p === 'days' ? { pos: daysPos, width: daysW } : { pos: bodyPos, width });
  const dragTo = (dx: number) => {
    const { width: w } = pagerRef.current(drag.current.pager);
    const at = drag.current.from - dx / w;
    return Math.max(pageRef.current - 1, Math.min(pageRef.current + 1, at));   // only the neighbours are drawn
  };

  // Capture phase: claim a clearly horizontal drag before the ScrollView or a
  // day cell under the finger keeps it. Vertical drags still scroll.
  // (g.x0 is only set once the drag is claimed.)
  const isHorizontal = (g: { moveX: number; dx: number; dy: number }) =>
    g.moveX - g.dx > 24 && Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.6;
  // A left drag that starts on a session row is the row's swipe-to-delete,
  // and so is any drag on the row that's open; a right drag on a closed row
  // still moves the range.
  const rowOwns = (g: { dx: number }) =>
    rowTouch.current !== null && (g.dx < 0 || rowTouch.current === openRowRef.current);
  const swipe = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_e, g) => !rowOwns(g) && isHorizontal(g),
      onMoveShouldSetPanResponder: (_e, g) => !rowOwns(g) && isHorizontal(g),
      onPanResponderTerminationRequest: () => false,
      // Picks the page up where it is, also in the middle of a slide.
      onPanResponderGrant: () => {
        const pager: Pager = touchOnDays.current ? 'days' : 'body';
        drag.current = { pager, from: pagerRef.current(pager).pos.value };
      },
      onPanResponderMove: (_e, g) => { pagerRef.current(drag.current.pager).pos.value = dragTo(g.dx); },
      onPanResponderRelease: (_e, g) => {
        const { pager } = drag.current;
        const { pos, width: w } = pagerRef.current(pager);
        const velocity = (-g.vx * 1000) / w;   // pages per second
        // A flick turns the page if it ends the way the drag went; a slow drag, past half way.
        const dir = Math.abs(g.vx) > 0.3
          ? (g.vx * g.dx > 0 ? -Math.sign(g.vx) : 0)
          : Math.round(dragTo(g.dx) - pageRef.current);
        if (dir === 0) settle(pos, pageRef.current, velocity);
        else goRef.current(dir > 0 ? 1 : -1, pager, velocity);
      },
      onPanResponderTerminate: () => settle(pagerRef.current(drag.current.pager).pos, pageRef.current),
    }),
  ).current;

  const removeTask = (t: StudyTask) =>
    Alert.alert('Remove from calendar?', `"${t.title}" will be removed, and the planner won't schedule study for it.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove', style: 'destructive', onPress: async () => {
          try { await deleteTask(t.id, nav.token); load(); }
          catch (e: any) { Alert.alert("Couldn't remove it", e?.message || 'Please try again.'); }
        },
      },
    ]);

  // ── Delete a session, with undo ──
  // Swipe, the Delete button or a long-press collapse the row; the session is
  // then hidden and "Session deleted · Undo" shows for 4 s. Only when that
  // runs out is it really deleted (the backend recalculates stats and streak).
  const requestDelete = (s: SessionRecord) => {
    if (s.status === 'ACTIVE' || collapsing) return;   // never the live session
    hLight();
    setOpenRow(null);
    setCollapsing(s.id);
  };

  const onCollapsed = (s: SessionRecord) => {
    setCollapsing(null);
    hideForUndo([s]);
  };

  // Hide these sessions and show the undo toast; deleted when it runs out.
  const hideForUndo = (list: SessionRecord[]) => {
    commitRef.current();   // a previous pending delete goes through now
    const ids = list.map(s => s.id);
    setHidden(h => [...h, ...ids]);
    pending.current = { list, timer: setTimeout(() => commitRef.current(), 4000) };
    setUndoFor(list);
  };

  const undoDelete = () => {
    const p = pending.current;
    if (!p) return;
    hSelection();
    clearTimeout(p.timer);
    pending.current = null;
    const ids = new Set(p.list.map(s => s.id));
    setHidden(h => h.filter(id => !ids.has(id)));
    setUndoFor(null);
  };

  // Runs from a timer (and on leaving the screen), so it's read through a ref
  // to always use the latest props. There's no bulk endpoint, so a batch is
  // one DELETE per session; the ones that fail come back.
  const commitRef = useRef<() => void>(() => {});
  commitRef.current = () => {
    const p = pending.current;
    if (!p) return;
    clearTimeout(p.timer);
    pending.current = null;
    const list = p.list;
    setUndoFor(u => (u === list ? null : u));
    list.forEach(s => nav.deleteSession(s.id));
    Promise.allSettled(list.map(s => apiFetch(`/sessions/${s.id}`, nav.token, { method: 'DELETE' })))
      .then(results => {
        const failed = list.filter((_, i) => results[i].status === 'rejected');
        const done   = new Set(list.filter((_, i) => results[i].status === 'fulfilled').map(s => s.id));
        setFeeds(all => Object.fromEntries(Object.entries(all).map(([key, f]) =>
          [key, { ...f, sessions: f.sessions.filter(x => !done.has(x.id)) }])));
        if (failed.length > 0) {
          const back = new Set(failed.map(s => s.id));
          failed.forEach(s => nav.addSession(s));
          setHidden(h => h.filter(id => !back.has(id)));
          const first = results.find(r => r.status === 'rejected') as PromiseRejectedResult | undefined;
          Alert.alert(
            failed.length === 1 && list.length === 1
              ? "Couldn't delete the session"
              : `Couldn't delete ${failed.length} of ${list.length} sessions`,
            first?.reason?.message || 'Please try again.',
          );
        }
        nav.refreshSessions();   // Dashboard's streak and goal
      });
  };

  // ── Delete every finished session in view (the trash button) ──
  // Completed and abandoned sessions of the day / week / month shown (or of
  // the tapped day), never the live one. Confirmed first, then the same
  // hide-with-undo flow as a swipe.
  const deletableInView = onScreen.sections.flatMap(sec =>
    sec.rows.flatMap(r => (r.type === 'done' && r.session.status !== 'ACTIVE' ? [r.session] : [])));
  const viewName =
    view === 'day' || picked ? 'this day'
    : view === 'week' ? 'this week'
    : 'this month';
  const confirmDeleteAll = () => {
    const list = deletableInView;
    if (list.length === 0) return;
    hLight();
    setOpenRow(null);
    Alert.alert(
      `Delete ${list.length} session${list.length === 1 ? '' : 's'}?`,
      `All completed and abandoned sessions from ${viewName} will be removed. Your stats and streak are recalculated.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => hideForUndo(list) },
      ],
    );
  };
  // Leaving the screen doesn't cancel a delete the user didn't undo.
  useEffect(() => () => commitRef.current(), []);
  useScreenEvents({
    onLeave:  () => { commitRef.current(); setOpenRow(null); },
    onReturn: () => { load(); setEventsTick(t => t + 1); },
  });

  // Start a planned block: Create Session prefilled (docs/planner-frontend.md §3.6).
  const startBlock = (b: PlanBlock) => {
    hLight();
    nav.navigate('CreateSession', {
      categoryId:  b.categoryId,
      customName:  b.taskTitle ?? 'Study',
      minutes:     String(b.durationMinutes),
      planBlockId: b.id,
      planTime:    clockText(b.startTime),
    });
  };

  // ── Row rendering ──
  const renderRow = (r: Row, i: number) => {
    const first = i === 0;
    if (r.type === 'event') {
      const e = r.event;
      return (
        <ListRow
          key={r.key} first={first} icon="cal" title={e.title}
          detail={e.allDay ? 'All day' : clockRange(fmtHHMM(e.startDate), fmtHHMM(e.endDate))}
          end={e.google && <Tag label="Google" accessibilityLabel="Google Calendar event" />}
        />
      );
    }

    if (r.type === 'due') {
      const t = r.task;
      return (
        <ListRow
          key={r.key} first={first} icon="cal" title={t.title}
          detail={t.status === 'DONE' ? 'Done' : t.deadlineTime ? `Due ${clockText(t.deadlineTime)}` : 'Due'}
          end={<>
            <Tag label={KIND_LABEL[t.kind]} color="coral" />
            <SmallRound icon="trash" label={`Remove ${t.title}`} onPress={() => removeTask(t)} />
          </>}
        />
      );
    }

    if (r.type === 'plan') {
      const b = r.block;
      const startable = b.status === 'PLANNED' && b.dateStr >= today;
      return (
        <ListRow
          key={r.key} first={first} icon="clock" title={b.taskTitle ?? 'Study'}
          detail={`Planned, ${clockText(b.startTime)}, ${b.durationMinutes} min`}
          end={
            startable ? <SmallButton icon="play" label="Start" onPress={() => startBlock(b)} accessibilityLabel={`Start ${b.taskTitle ?? 'study block'}`} />
            : b.status === 'MISSED' ? <Tag label="Missed" color="coral" />
            : b.status === 'SKIPPED' ? <Tag label="Skipped" />
            : b.status === 'IN_PROGRESS' ? <Tag label="In progress" color="foam" />
            : null
          }
        />
      );
    }

    const s = r.session;
    const live = s.status === 'ACTIVE';
    const scored = s.completed && s.focusScore !== null;
    const detail = [
      `${s.duration} min`,
      s.endTime ? clockRange(s.startTime, s.endTime) : clockText(s.startTime),
      s.breaksTaken > 0 && `${s.breaksTaken} break${s.breaksTaken === 1 ? '' : 's'}`,
      s.focusMode && modeLabel(s.focusMode),
      s.blockedAttempts && `${s.blockedAttempts} blocked attempt${s.blockedAttempts === 1 ? '' : 's'}`,
    ].filter(Boolean).join(', ');
    const row = (
      <ListRow
        key={live ? r.key : undefined}
        first={first}
        icon={live ? 'anchor' : scored ? 'check' : 'x'}
        title={s.title}
        detail={detail}
        onLongPress={live ? undefined : () => requestDelete(s)}
        accessibilityHint={live ? undefined : 'Swipe left or long-press to delete'}
        accessibilityActions={live ? undefined : [{ name: 'delete', label: 'Delete' }]}
        onAccessibilityAction={live ? undefined : e => { if (e.nativeEvent.actionName === 'delete') requestDelete(s); }}
        end={
          live ? <Tag label="In progress" color="foam" />
          : scored ? <Tag label={`Score ${s.focusScore}`} />
          // Strict or Hard strike: not a measured score of 0.
          : s.strike ? <Tag label="Strike" color="coral" accessibilityLabel={`Strike. ${strikeMessage(s.strikeReason)}`} />
          : <Tag label="Abandoned" />
        }
      />
    );
    // The live, in-progress session can't be deleted.
    if (live) return row;
    return (
      <SwipeToDelete
        key={r.key}
        open={openRow === s.id}
        onOpenChange={o => setOpenRow(cur => (o ? s.id : cur === s.id ? null : cur))}
        collapsing={collapsing === s.id}
        onRequestDelete={() => requestDelete(s)}
        onCollapsed={() => onCollapsed(s)}
        onTouchStart={() => { rowTouch.current = s.id; }}
      >
        {row}
      </SwipeToDelete>
    );
  };

  // ── Calendar card: ‹ label › + (Week) one row / (Month) the grid / (Day) label only ──
  // The label and the weekday letters stay put; the days slide under them.
  const unit = view === 'day' ? 'day' : view === 'week' ? 'week' : 'month';
  const calendarCard = (
    <Card>
      <View style={[styles.calCard, view === 'day' && styles.calCardDay]}>
        <View style={[styles.navRow, view !== 'day' && styles.navRowOver]}>
          <SmallRound icon="back" label={`Previous ${unit}`} onPress={() => goRef.current(-1)} />
          <Txt t="body16" center numberOfLines={1} style={styles.navLabel}>{onScreen.label}</Txt>
          <SmallRound icon="next" label={`Next ${unit}`} onPress={() => goRef.current(1)} />
        </View>
        {view !== 'day' && (
          <View style={styles.weekRows} onTouchStart={() => { touchOnDays.current = true; }}>
            <WeekdayHeader />
            {/* Out to the card's edges, so the days leave there. */}
            <View style={styles.daysOut}>
              <PageWindow key={view} height={weeksHeight(onScreen.weeks.length)}>
                {pages.map(p => (
                  <Page key={page + p.k} n={page + p.k} pos={daysPos} width={daysW} current={p.k === 0} style={styles.daysPage}>
                    {p.weeks.map(w => (
                      <DayRow key={w[0]} days={w} month={p.month} today={today} selected={p.picked} marks={p.marks} goal={p.goal} onPick={onPickDay} />
                    ))}
                  </Page>
                ))}
              </PageWindow>
            </View>
          </View>
        )}
      </View>
    </Card>
  );

  // ── Under the card: the range's counts and its days ──
  const renderBody = (p: PageData) => {
    const current  = p.k === 0;
    const sessions = p.shown?.sessions ?? [];
    return (
      <>
        <Stats items={[
          { value: String(sessions.length), label: 'Sessions' },
          { value: String(sessions.filter(s => s.completed).length), label: 'Completed' },
          { value: String(p.shown?.blocks.filter(b => b.status === 'PLANNED' && b.dateStr >= today).length ?? 0), label: 'Planned ahead' },
        ]} />

        {current && loading && !p.shown && <Spinner style={styles.spinner} />}

        {current && error && (
          <Card>
            <Pressable
              style={({ pressed }) => [styles.error, pressed && { opacity: 0.7 }]}
              onPress={() => { setLoading(true); load(); }}
              accessibilityRole="button"
            >
              <Txt t="body14" tone="muted" center>Couldn't load your calendar. Tap to try again.</Txt>
            </Pressable>
          </Card>
        )}

        {p.sections.map(sec => (
          <Section key={sec.day} title={dayLabel(sec.day)}>
            <Card>{sec.rows.map(renderRow)}</Card>
          </Section>
        ))}

        {p.ready && !(current && error) && p.sections.length === 0 && (
          <Card style={styles.empty}>
            <Txt t="head17" center>Nothing {view === 'day' || p.picked ? 'on this day' : view === 'week' ? 'this week' : 'this month'}</Txt>
            <Txt t="body14" tone="muted" center>Tap + to add a quiz, exam or assignment.</Txt>
          </Card>
        )}
      </>
    );
  };

  return (
    <View style={styles.screen}>
      <View style={{ paddingHorizontal: sidePadding }}>
        <TabHeader
          title="Calendar"
          top={insets.top}
          onBack={nav.canGoBack ? nav.goBack : undefined}
          right={<>
            <RoundButton
              icon="trash"
              label={`Delete all finished sessions from ${viewName}`}
              onPress={confirmDeleteAll}
              disabled={deletableInView.length === 0}
            />
            <RoundButton icon="plus" label="Add a quiz, exam or assignment" onPress={() => { hLight(); setAddOpen(true); }} />
          </>}
        />
      </View>

      <View style={[styles.segment, { paddingHorizontal: side }]}>
        <Segmented items={VIEWS} value={view} onChange={pickView} />
      </View>

      <View
        style={styles.swipeArea}
        {...swipe.panHandlers}
        // A row's onTouchStart runs first (touches bubble up), so a touch
        // anywhere but the open row closes it.
        onTouchStart={() => { if (openRowRef.current && rowTouch.current !== openRowRef.current) setOpenRow(null); }}
        onTouchEnd={() => { rowTouch.current = null; touchOnDays.current = false; }}
        onTouchCancel={() => { rowTouch.current = null; touchOnDays.current = false; }}
      >
      <ScrollView
        ref={scroll}
        contentContainerStyle={[styles.body, { paddingBottom: TAB_BAR_SPACE + (nav.hasLiveSession ? 60 : 0) }]}
        showsVerticalScrollIndicator={false}
        onScroll={e => { scrollY.current = e.nativeEvent.contentOffset.y; }}
        scrollEventThrottle={32}
        onScrollBeginDrag={() => setOpenRow(null)}
        refreshControl={<PullRefresh refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); setEventsTick(t => t + 1); }} />}
      >
        <PullSpinner on={refreshing} />
        <View style={[styles.fixed, { paddingHorizontal: side }]}>
          {calendarCard}
          <CalendarLegend />
        </View>

        <View onLayout={e => { bodyY.current = e.nativeEvent.layout.y; }}>
          {pages.map(p => (
            <Page key={page + p.k} n={page + p.k} pos={bodyPos} width={width} current={p.k === 0} style={[styles.bodyPage, { paddingHorizontal: side }]}>
              {renderBody(p)}
            </Page>
          ))}
        </View>
      </ScrollView>
      </View>

      {undoFor && (
        // Above the bottom bar, and the session pill when a session is running.
        <View style={[styles.toast, {
          left: side, right: side, bottom: 122 + (nav.hasLiveSession ? 60 : 0),
          borderColor: c.line, backgroundColor: c.sheet, boxShadow: lift(c),
        }]}>
          <Txt t="body14" numberOfLines={1} style={styles.toastText}>
            {undoFor.length === 1 ? 'Session deleted' : `${undoFor.length} sessions deleted`}
          </Txt>
          <LinkButton label="Undo" onPress={undoDelete} accessibilityLabel="Undo delete" />
        </View>
      )}

      <AddToCalendarSheet
        visible={addOpen}
        onClose={() => setAddOpen(false)}
        onAdded={() => load()}
        token={nav.token}
        categories={categories}
        today={today}
        marks={onScreen.marks}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen:    { flex: 1 },
  segment:   { paddingTop: 16 },
  swipeArea: { flex: 1 },
  body:      { paddingTop: 16, gap: 16 },
  fixed:     { gap: 16 },
  bodyPage:  { gap: 16 },

  calCard:    { paddingTop: 8, paddingHorizontal: 10, paddingBottom: 10 },
  calCardDay: { paddingBottom: 8 },
  navRow:     { flexDirection: 'row', alignItems: 'center' },
  navRowOver: { paddingBottom: 6 },
  navLabel:   { flex: 1 },
  weekRows:   { gap: 3 },
  daysOut:    { marginHorizontal: -10 },                 // calCard's padding
  daysPage:   { paddingHorizontal: 10, gap: 3 },

  spinner: { paddingVertical: 32 },
  error:   { padding: 16 },
  empty:   { padding: 20, gap: 4 },

  // "Session deleted · Undo", like the SessionPill.
  toast: {
    position: 'absolute', height: 48, borderWidth: 1, borderRadius: radius.pill,
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16,
  },
  toastText: { flex: 1 },
});
