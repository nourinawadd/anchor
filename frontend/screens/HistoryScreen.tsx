// frontend/screens/HistoryScreen.tsx
// Screen 2 of the "AI Insights + Study" design: the Calendar. One feed
// (GET /planner/calendar) shows past sessions, deadlines and planned study
// blocks in a Day / Week / Month view. Past sessions keep History's delete
// (long-press a session).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView, Platform, Alert,
  ActivityIndicator, RefreshControl, Animated, PanResponder,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HeaderLeft from '../components/HeaderLeft';
import { NavProps } from '../App';
import Card from '../components/Card';
import AddToCalendarSheet from '../components/AddToCalendarSheet';
import SwipeToDelete from '../components/SwipeToDelete';
import GoogleBadge from '../components/GoogleBadge';
import { getEvents, type CalendarEvent } from '../utils/calendar';
import { WeekdayHeader, DayRow, MonthGrid, CalendarLegend, type DayMarks } from '../components/CalendarGrid';
import { ui, courseColor } from '../constants/theme';
import { TAB_BAR_SPACE } from '../ui';
import { useResponsive } from '../utils/responsive';
import { toDateStr, normalizeBreakFields, type SessionRecord } from '../store/sessions';
import { modeLabel, strikeMessage } from '../utils/focusMode';
import { apiFetch } from '../api/client';
import { getCalendar, peekCalendar, deleteTask, type CalendarFeed, type PlanBlock, type StudyTask, type TaskKind } from '../api/planner';
import {
  addDays, weekStartOf, firstOfMonth, lastOfMonth, parseDay, shortDay, dayMonth, longDay, monthLabel, clock12,
} from '../utils/dates';
import { hLight, hSelection } from '../utils/haptics';
import { GlassButton, Glass } from '../components/Glass';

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

export default function HistoryScreen({ nav }: { nav: NavProps }) {
  const { sidePadding } = useResponsive();
  const categories = nav.user.categories ?? [];
  const clientToday = toDateStr(new Date());

  const [view,      setView]      = useState<CalView>('week');
  const [selDay,    setSelDay]    = useState(clientToday);
  // A day tapped in Week / Month: highlighted, and the list shows only that day.
  const [picked,    setPicked]    = useState<string | null>(null);
  const [weekStart, setWeekStart] = useState(weekStartOf(clientToday));
  const [month,     setMonth]     = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  // Last result for this range shows at once (api/client cache); load() refreshes it.
  const [feed,      setFeed]      = useState<Feed | null>(() => {
    const ws = weekStartOf(clientToday);
    const c  = peekCalendar(ws, addDays(ws, 6), nav.token);
    return c ? toFeed(c) : null;
  });
  const [loading,   setLoading]   = useState(true);
  const [error,     setError]     = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [addOpen,   setAddOpen]   = useState(false);

  const today = feed?.today ?? clientToday;

  // The range the current view shows (the day view keeps its week, for the strip).
  const [from, to] = view === 'month'
    ? [firstOfMonth(month.y, month.m), lastOfMonth(month.y, month.m)]
    : [weekStart, addDays(weekStart, 6)];

  // Switching view or range quickly starts several loads; only the latest one
  // may write the feed, so a slow week response can't land on top of a month.
  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    const cached = peekCalendar(from, to, nav.token);
    if (cached) setFeed(toFeed(cached));
    try {
      const f = await getCalendar(from, to, nav.token);
      if (seq !== loadSeq.current) return;
      setFeed(toFeed(f));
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
  // By day of their start. The Anchor calendar is left out: those are the
  // sessions already listed here.
  const [events,     setEvents]     = useState<Record<string, CalendarEvent[]>>({});
  const [eventsTick, setEventsTick] = useState(0);   // bumped by pull-to-refresh
  useEffect(() => {
    let alive = true;
    const start = parseDay(from); start.setHours(0, 0, 0, 0);
    const end   = parseDay(to);   end.setHours(23, 59, 59, 999);
    getEvents(start, end, { excludeAnchor: true }).then(list => {
      if (!alive) return;
      const byDay: Record<string, CalendarEvent[]> = {};
      list.forEach(e => { (byDay[toDateStr(e.startDate)] ??= []).push(e); });
      setEvents(byDay);
    });
    return () => { alive = false; };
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

  // Until the new range arrives, the previous feed may cover other days:
  // show only what falls inside the range on screen. Deleted sessions are
  // left out (also from the done fill and the counts).
  const shown = useMemo<Feed | null>(() => {
    if (!feed) return null;
    const inRange = (d: string) => d >= from && d <= to;
    return {
      ...feed,
      sessions:  feed.sessions.filter(s => inRange(s.dateStr) && !hidden.includes(s.id)),
      deadlines: feed.deadlines.filter(t => inRange(t.deadline)),
      blocks:    feed.blocks.filter(b => inRange(b.dateStr)),
    };
  }, [feed, from, to, hidden]);

  useEffect(() => { load(); }, [load]);

  // ── Markers ──
  const marksByDay = useMemo(() => {
    const m: Record<string, DayMarks> = {};
    const mark = (d: string, k: keyof DayMarks) => { (m[d] ??= {})[k] = true; };
    shown?.sessions.forEach(s => { if (s.completed) mark(s.dateStr, 'done'); });
    shown?.deadlines.forEach(t => mark(t.deadline, 'due'));
    shown?.blocks.forEach(b => { if (b.status === 'PLANNED' && b.dateStr >= today) mark(b.dateStr, 'plan'); });
    return m;
  }, [shown, today]);
  const marksFor = (d: string) => marksByDay[d] ?? {};

  // ── Rows per day: due, then planned, then done ──
  const rowsFor = (d: string): Row[] => {
    if (!shown) return [];
    const rows: Row[] = [];
    shown.deadlines.filter(t => t.deadline === d)
      .forEach(t => rows.push({ type: 'due', key: `t${t.id}`, task: t }));
    (events[d] ?? [])
      .forEach((e, i) => rows.push({ type: 'event', key: `e${d}-${i}`, event: e }));
    // DONE blocks are already shown as their session.
    shown.blocks.filter(b => b.dateStr === d && b.status !== 'DONE')
      .forEach(b => rows.push({ type: 'plan', key: `b${b.id}`, block: b }));
    shown.sessions.filter(s => s.dateStr === d)
      .sort((a, b) => b.startTime.localeCompare(a.startTime))
      .forEach(s => rows.push({ type: 'done', key: `s${s.id}`, session: s }));
    return rows;
  };

  // Today and the days after it first, then past days, newest first.
  const viewDays = useMemo(() => {
    if (view === 'day') return [selDay];
    if (picked) return [picked];
    const days: string[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
    return [...days.filter(d => d >= today), ...days.filter(d => d < today).reverse()];
  }, [view, selDay, picked, from, to, today]);

  const sections = viewDays
    .map(d => ({ day: d, rows: rowsFor(d) }))
    .filter(s => s.rows.length > 0);

  const dayLabel = (d: string) => {
    const prefix = d === today ? 'TODAY · ' : d === addDays(today, 1) ? 'TOMORROW · ' : d === addDays(today, -1) ? 'YESTERDAY · ' : '';
    return prefix + shortDay(d).toUpperCase();
  };

  // ── Stats for the range shown ──
  const sessionCount   = shown?.sessions.length ?? 0;
  const completedCount = shown?.sessions.filter(s => s.completed).length ?? 0;
  const plannedCount   = shown?.blocks.filter(b => b.status === 'PLANNED' && b.dateStr >= today).length ?? 0;

  // ── Actions ──
  const pickView = (v: CalView) => {
    hSelection();
    setPicked(null);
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
      const p = parseDay(d);
      setMonth({ y: p.getFullYear(), m: p.getMonth() });
    }
    setPicked(cur => (cur === d ? null : d));
    setSelDay(d);
  };

  const shiftWeek  = (n: number) => { hSelection(); setPicked(null); setWeekStart(w => addDays(w, 7 * n)); };
  const shiftDay   = (n: number) => {
    hSelection();
    const d = addDays(selDay, n);
    setSelDay(d);
    setWeekStart(weekStartOf(d));
  };

  // ── Horizontal swipe (Day / Week / Month): previous / next day, week or month ──
  // A short slide: the page follows the finger a little, slides out, the range
  // changes, and it slides back in from the other side. Transforms only (the
  // calendar card is a glass Card). Gestures starting within 24 px of the left
  // edge are left for App's edge swipe (back / drawer).
  const slideX   = useRef(new Animated.Value(0)).current;
  const sliding  = useRef(false);
  // Latest step for the current view: the slide's end callback runs after a
  // re-render, so it must not use the view captured when the slide started.
  const stepRef  = useRef<(dir: 1 | -1) => void>(() => {});
  stepRef.current = (dir) => {
    if (view === 'day') shiftDay(dir); else if (view === 'week') shiftWeek(dir); else shiftMonth(dir);
  };
  const swipeRef = useRef<(dir: 1 | -1) => void>(() => {});
  // Run by both the drag and the ‹ › buttons.
  swipeRef.current = (dir) => {
    if (sliding.current) return;
    sliding.current = true;
    Animated.timing(slideX, { toValue: -dir * 60, duration: 90, useNativeDriver: true }).start(() => {
      stepRef.current(dir);
      slideX.setValue(dir * 60);
      Animated.timing(slideX, { toValue: 0, duration: 140, useNativeDriver: true })
        .start(() => { sliding.current = false; });
    });
  };
  // Capture phase: claim a clearly horizontal drag before the ScrollView or a
  // day cell under the finger keeps it. Vertical drags still scroll.
  const isHorizontal = (g: { x0: number; dx: number; dy: number }) =>
    g.x0 > 24 && Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 1.6;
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
      onPanResponderMove: (_e, g) => { if (!sliding.current) slideX.setValue(g.dx * 0.35); },
      onPanResponderRelease: (_e, g) => {
        if (Math.abs(g.dx) > 50 || Math.abs(g.vx) > 0.5) swipeRef.current(g.dx < 0 ? 1 : -1);
        else Animated.spring(slideX, { toValue: 0, useNativeDriver: true }).start();
      },
      onPanResponderTerminate: () => Animated.spring(slideX, { toValue: 0, useNativeDriver: true }).start(),
    }),
  ).current;
  const shiftMonth = (n: number) => {
    hSelection();
    setPicked(null);
    setMonth(v => { const d = new Date(v.y, v.m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  };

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
        setFeed(f => (f ? { ...f, sessions: f.sessions.filter(x => !done.has(x.id)) } : f));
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
  const deletableInView = sections.flatMap(sec =>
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

  // Start a planned block: Create Session prefilled (docs/planner-frontend.md §3.6).
  const startBlock = (b: PlanBlock) => {
    hLight();
    nav.navigate('CreateSession', {
      categoryId:  b.categoryId,
      customName:  b.taskTitle ?? 'Study',
      minutes:     String(b.durationMinutes),
      planBlockId: b.id,
      planTime:    clock12(b.startTime),
    });
  };

  // ── Row rendering ──
  const renderRow = (r: Row) => {
    if (r.type === 'event') {
      const e = r.event;
      const hm = (d: Date) => clock12(`${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`);
      return (
        <Glass key={r.key} style={[styles.row, styles.rowEvent]}>
          <View style={styles.rowText}>
            <View style={styles.rowTitleLine}>
              <View style={[styles.rowDot, { backgroundColor: ui.color.textMuted }]} />
              <Text style={styles.rowTitle} numberOfLines={1}>{e.title}</Text>
              {e.google && <GoogleBadge />}
            </View>
            <Text style={styles.rowMeta}>{e.allDay ? 'All day' : `${hm(e.startDate)}–${hm(e.endDate)}`}</Text>
          </View>
        </Glass>
      );
    }

    if (r.type === 'due') {
      const t = r.task;
      return (
        <Glass key={r.key} style={[styles.row, styles.rowDue]}>
          <View style={styles.rowText}>
            <View style={styles.rowTitleLine}>
              <View style={[styles.rowDot, { backgroundColor: courseColor(t.categoryId, categories) }]} />
              <Text style={styles.rowTitle} numberOfLines={1}>{t.title}</Text>
            </View>
            <Text style={styles.rowMeta}>
              {t.status === 'DONE' ? 'Done' : t.deadlineTime ? `Due ${clock12(t.deadlineTime)}` : 'Due'}
            </Text>
          </View>
          <View style={styles.pillDark}><Text style={styles.pillDarkText}>{KIND_LABEL[t.kind]}</Text></View>
          <TouchableOpacity style={styles.removeBtn} onPress={() => removeTask(t)} accessibilityLabel={`Remove ${t.title}`}>
            <Ionicons name="close" size={16} color={ui.color.textMuted} />
          </TouchableOpacity>
        </Glass>
      );
    }

    if (r.type === 'plan') {
      const b = r.block;
      const startable = b.status === 'PLANNED' && b.dateStr >= today;
      const statusPill =
        b.status === 'MISSED'      ? { label: 'Missed',      bg: ui.color.danger.bg,  fg: ui.color.danger.text }
        : b.status === 'SKIPPED'   ? { label: 'Skipped',     bg: ui.color.neutral.bg, fg: ui.color.neutral.text }
        : b.status === 'IN_PROGRESS' ? { label: 'In progress', bg: ui.color.plan.bg,  fg: ui.color.plan.text }
        : null;
      return (
        <Glass key={r.key} style={[styles.row, styles.rowPlan]}>
          <View style={styles.rowText}>
            <View style={styles.rowTitleLine}>
              <View style={[styles.rowDot, { backgroundColor: courseColor(b.categoryId, categories) }]} />
              <Text style={styles.rowTitle} numberOfLines={1}>{b.taskTitle ?? 'Study'}</Text>
            </View>
            <Text style={styles.rowMeta}>Planned by AI · {clock12(b.startTime)} · {b.durationMinutes} min</Text>
          </View>
          {startable && (
            <GlassButton style={styles.startBtn} onPress={() => startBlock(b)} accessibilityLabel={`Start ${b.taskTitle ?? 'study block'}`}>
              <Ionicons name="play" size={10} color={ui.color.onDark} />
              <Text style={styles.startBtnText}>Start</Text>
            </GlassButton>
          )}
          {statusPill && (
            <View style={[styles.pill, { backgroundColor: statusPill.bg }]}>
              <Text style={[styles.pillText, { color: statusPill.fg }]}>{statusPill.label}</Text>
            </View>
          )}
        </Glass>
      );
    }

    const s = r.session;
    const live = s.status === 'ACTIVE';
    const scored = s.completed && s.focusScore !== null;
    const breaks = s.breaksTaken > 0 ? ` · ${s.breaksTaken} break${s.breaksTaken === 1 ? '' : 's'}` : '';
    const mode   = s.focusMode ? ` · ${modeLabel(s.focusMode)}` : '';
    const tries  = s.blockedAttempts ? ` · ${s.blockedAttempts} blocked attempt${s.blockedAttempts === 1 ? '' : 's'}` : '';
    const row = (
      <GlassButton
        key={live ? r.key : undefined}
        style={[styles.row, styles.rowDone]}
        onLongPress={live ? undefined : () => requestDelete(s)}
        activeOpacity={0.85}
        accessibilityHint={live ? undefined : 'Swipe left or long-press to delete'}
      >
        <View style={styles.rowText}>
          <View style={styles.rowTitleLine}>
            <View style={[styles.rowDot, { backgroundColor: ui.color.inkStrong }]} />
            <Text style={styles.rowTitle} numberOfLines={1}>{s.title}</Text>
          </View>
          <Text style={styles.rowMeta}>
            {s.duration} min · {s.startTime}{s.endTime ? `–${s.endTime}` : ''}{breaks}{mode}{tries}
          </Text>
        </View>
        {live ? (
          <View style={[styles.pill, { backgroundColor: ui.color.plan.bg }]}>
            <Text style={[styles.pillText, { color: ui.color.plan.text }]}>In progress</Text>
          </View>
        ) : scored ? (
          <View style={styles.pillDark}><Text style={styles.pillDarkText}>{s.focusScore}</Text></View>
        ) : s.strike ? (
          // Strict or Hard strike: not a measured score of 0.
          <View
            style={[styles.pill, { backgroundColor: ui.color.danger.bg }]}
            accessibilityLabel={`Strike. ${strikeMessage(s.strikeReason)}`}
          >
            <Text style={[styles.pillText, { color: ui.color.danger.text }]}>Strike</Text>
          </View>
        ) : (
          <View style={styles.pillOutline}><Text style={styles.pillOutlineText}>Abandoned</Text></View>
        )}
      </GlassButton>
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
        radius={ui.radius.xl}
      >
        {row}
      </SwipeToDelete>
    );
  };

  // ── Calendar card: ‹ label › + (Week) one row / (Month) the grid / (Day) label only ──
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const rangeLabel =
    view === 'day'  ? longDay(selDay).replace(',', '')                       // "Tuesday 1 Dec"
    : view === 'week' ? `${dayMonth(weekDays[0])} – ${dayMonth(weekDays[6])}`  // "30 Nov – 6 Dec"
    : monthLabel(month.y, month.m);                                          // "December 2026"
  const unit = view === 'day' ? 'day' : view === 'week' ? 'week' : 'month';
  const calendarCard = (
    <Card flat padding={0} style={styles.calCard}>
      <View style={styles.navRow}>
        <GlassButton style={styles.roundBtn} onPress={() => swipeRef.current(-1)} accessibilityLabel={`Previous ${unit}`}>
          <Ionicons name="chevron-back" size={15} color={ui.color.ink} />
        </GlassButton>
        <Text style={styles.navLabel} numberOfLines={1}>{rangeLabel}</Text>
        <GlassButton style={styles.roundBtn} onPress={() => swipeRef.current(1)} accessibilityLabel={`Next ${unit}`}>
          <Ionicons name="chevron-forward" size={15} color={ui.color.ink} />
        </GlassButton>
      </View>
      {view === 'week' && (
        <>
          <WeekdayHeader />
          <DayRow days={weekDays} today={today} selected={picked} marks={marksFor} onPick={pickDay} />
        </>
      )}
      {view === 'month' && (
        <MonthGrid year={month.y} month={month.m} today={today} selected={picked} marks={marksFor} onPick={pickDay} />
      )}
    </Card>
  );

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <HeaderLeft nav={nav} style={styles.headerBtn} />
        {/* Centred on the screen, whatever sits left and right of it. */}
        <View style={styles.headerTitleWrap} pointerEvents="none">
          <Text style={styles.headerTitle}>Calendar</Text>
        </View>
        <View style={styles.headerRight}>
          <TouchableOpacity
            style={[styles.headerBtn, deletableInView.length === 0 && styles.headerBtnOff]}
            onPress={confirmDeleteAll}
            disabled={deletableInView.length === 0}
            accessibilityLabel={`Delete all finished sessions from ${viewName}`}
          >
            <Ionicons name="trash-outline" size={21} color={ui.color.ink} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.headerBtn} onPress={() => { hLight(); setAddOpen(true); }} accessibilityLabel="Add quiz, exam or assignment">
            <Ionicons name="add" size={24} color={ui.color.ink} />
          </TouchableOpacity>
        </View>
      </View>

      <Glass style={[styles.segment, { marginHorizontal: ui.space.l3 + sidePadding }]}>
        {VIEWS.map(v => (
          <GlassButton
            key={v.id}
            style={[styles.segBtn, view === v.id && styles.segBtnOn]}
            onPress={() => pickView(v.id)}
            accessibilityState={{ selected: view === v.id }}
          >
            <Text style={[styles.segText, view === v.id && styles.segTextOn]}>{v.label}</Text>
          </GlassButton>
        ))}
      </Glass>

      <Animated.View
        style={styles.swipeArea}
        {...swipe.panHandlers}
        // A row's onTouchStart runs first (touches bubble up), so a touch
        // anywhere but the open row closes it.
        onTouchStart={() => { if (openRowRef.current && rowTouch.current !== openRowRef.current) setOpenRow(null); }}
        onTouchEnd={() => { rowTouch.current = null; }}
        onTouchCancel={() => { rowTouch.current = null; }}
      >
      <Animated.View style={[styles.swipeArea, { transform: [{ translateX: slideX }] }]}>
      <ScrollView
        contentContainerStyle={[styles.body, { paddingHorizontal: ui.space.l3 + sidePadding, paddingBottom: TAB_BAR_SPACE + (nav.hasLiveSession ? 60 : 0) }]}
        showsVerticalScrollIndicator={false}
        onScrollBeginDrag={() => setOpenRow(null)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); setEventsTick(t => t + 1); }} tintColor={ui.color.inkStrong} />}
      >
        {calendarCard}
        <CalendarLegend />

        <View style={styles.statsRow}>
          {[
            { value: sessionCount,   label: 'Sessions' },
            { value: completedCount, label: 'Completed' },
            { value: plannedCount,   label: 'Planned ahead' },
          ].map(s => (
            <Card key={s.label} flat padding={ui.space.xl} style={styles.statCard}>
              <Text style={styles.statValue}>{s.value}</Text>
              <Text style={styles.statLabel}>{s.label}</Text>
            </Card>
          ))}
        </View>

        {loading && !feed && <ActivityIndicator color={ui.color.textMuted} style={styles.spinner} />}

        {error && (
          <TouchableOpacity style={styles.emptyBox} onPress={() => { setLoading(true); load(); }}>
            <Text style={styles.emptyText}>Couldn't load your calendar. Tap to try again.</Text>
          </TouchableOpacity>
        )}

        {sections.map(sec => (
          <View key={sec.day} style={styles.section}>
            <Text style={styles.sectionLabel}>{dayLabel(sec.day)}</Text>
            {sec.rows.map(renderRow)}
          </View>
        ))}

        {feed && !error && sections.length === 0 && (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              Nothing {view === 'day' || picked ? 'on this day' : view === 'week' ? 'this week' : 'this month'}. Tap + to add a quiz, exam or assignment.
            </Text>
          </View>
        )}
      </ScrollView>
      </Animated.View>
      </Animated.View>

      {undoFor && (
        // Above the bottom bar, and the session pill when a session is running.
        <Glass style={[styles.toast, { bottom: 122 + (nav.hasLiveSession ? 60 : 0) }]}>
          <Text style={styles.toastText}>
            {undoFor.length === 1 ? 'Session deleted' : `${undoFor.length} sessions deleted`}
          </Text>
          <Text style={styles.toastSep}>·</Text>
          <TouchableOpacity onPress={undoDelete} hitSlop={10} accessibilityRole="button" accessibilityLabel="Undo delete">
            <Text style={styles.toastUndo}>Undo</Text>
          </TouchableOpacity>
        </Glass>
      )}

      <AddToCalendarSheet
        visible={addOpen}
        onClose={() => setAddOpen(false)}
        onAdded={() => load()}
        token={nav.token}
        categories={categories}
        today={today}
        marks={d => { const m = marksFor(d); return { due: m.due, plan: m.plan }; }}
      />
    </View>
  );
}

const C = ui.color;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },

  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: ui.space.xl,
    paddingTop: Platform.OS === 'ios' ? 50 : 30,
    height: (Platform.OS === 'ios' ? 50 : 30) + 64,
  },
  headerBtn:   { width: ui.hit, height: ui.hit, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { ...ui.type.title, color: C.ink },
  headerTitleWrap: {
    position: 'absolute', left: 0, right: 0, bottom: 0, top: Platform.OS === 'ios' ? 50 : 30,
    alignItems: 'center', justifyContent: 'center',
  },
  headerRight:  { flexDirection: 'row', alignItems: 'center' },
  headerBtnOff: { opacity: 0.35 },

  // Day / Week / Month: #E1E4EA track (radius 12, 3-px padding), white active segment.
  segment: {
    flexDirection: 'row', padding: 3,
    backgroundColor: C.segment, borderRadius: ui.radius.md,
  },
  segBtn:    { flex: 1, height: 34, borderRadius: ui.radius.sm, alignItems: 'center', justifyContent: 'center' },
  segBtnOn:  { backgroundColor: C.surface },
  segText:   { fontSize: 14, fontWeight: '600', color: C.textMuted },
  segTextOn: { color: C.ink },

  body: { paddingTop: ui.space.xl, gap: ui.space.lg },

  // One white card: radius 16, padding 12 vertical / 10 horizontal.
  calCard:  { borderRadius: ui.radius.xl, paddingVertical: ui.space.xl, paddingHorizontal: ui.space.lg },
  navRow:   { flexDirection: 'row', alignItems: 'center', gap: ui.space.md },
  navLabel: { flex: 1, textAlign: 'center', fontSize: 15, fontWeight: '600', color: C.ink },
  roundBtn: {
    width: 32, height: 32, borderRadius: 16, backgroundColor: C.neutral.bg,
    alignItems: 'center', justifyContent: 'center',
  },

  swipeArea: { flex: 1 },

  statsRow:  { flexDirection: 'row', gap: ui.space.md },
  statCard:  { flex: 1, borderRadius: ui.radius.lg },
  statValue: { fontSize: 18, fontWeight: '700', color: C.ink },
  statLabel: { fontSize: 11, color: C.textMuted },

  spinner: { paddingVertical: ui.space.l6 },

  section:      { gap: ui.space.md },
  sectionLabel: { ...ui.type.capsLabel, color: C.textMuted, paddingTop: ui.space.md, paddingHorizontal: ui.space.xs },

  row: {
    flexDirection: 'row', alignItems: 'center', gap: ui.space.xl,
    paddingVertical: ui.space.xl, paddingHorizontal: ui.space.xxl,
    borderRadius: ui.radius.xl, borderWidth: 1,
  },
  rowDue:  { backgroundColor: C.due.bg, borderColor: C.due.border },
  rowPlan: { backgroundColor: C.surface, borderColor: C.plan.border, borderStyle: 'dashed' },
  rowDone: { backgroundColor: C.surface, borderColor: C.surface },
  rowEvent: { backgroundColor: C.neutral.bg, borderColor: C.neutral.bg },
  rowText:      { flex: 1, minWidth: 0 },
  rowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: ui.space.sm },
  rowDot:       { width: 8, height: 8, borderRadius: 4 },
  rowTitle:     { ...ui.type.itemTitle, color: C.ink, flexShrink: 1 },
  rowMeta:      { ...ui.type.caption, color: C.textMuted, marginTop: 3 },

  pill:            { paddingVertical: 4, paddingHorizontal: 9, borderRadius: ui.radius.pill },
  pillText:        { fontSize: 11, fontWeight: '700' },
  pillDark:        { paddingVertical: 4, paddingHorizontal: 9, borderRadius: ui.radius.pill, backgroundColor: C.inkStrong },
  pillDarkText:    { fontSize: 11, fontWeight: '700', color: C.onDark },
  pillOutline: {
    paddingVertical: 4, paddingHorizontal: 9, borderRadius: ui.radius.pill,
    borderWidth: 1, borderColor: C.borderStrong, backgroundColor: C.surface,
  },
  pillOutlineText: { fontSize: 11, fontWeight: '700', color: C.textMuted },
  removeBtn:       { width: 30, height: 30, alignItems: 'center', justifyContent: 'center', marginRight: -ui.space.sm },
  startBtn: {
    flexDirection: 'row', alignItems: 'center', gap: ui.space.xs,
    height: 32, paddingHorizontal: ui.space.xl, borderRadius: ui.radius.pill, backgroundColor: C.inkStrong,
  },
  startBtnText: { fontSize: 12, fontWeight: '600', color: C.onDark },

  emptyBox: {
    padding: ui.space.l3, borderRadius: ui.radius.xl,
    borderWidth: 1, borderStyle: 'dashed', borderColor: C.borderStrong,
  },
  emptyText: { ...ui.type.bodySm, color: C.textMuted, textAlign: 'center' },

  // "Session deleted · Undo"
  toast: {
    position: 'absolute', alignSelf: 'center',
    flexDirection: 'row', alignItems: 'center', gap: ui.space.md,
    paddingVertical: ui.space.lg, paddingHorizontal: ui.space.xxl,
    borderRadius: ui.radius.pill, backgroundColor: C.inkStrong,
  },
  toastText: { fontSize: 13, fontWeight: '600', color: C.onDark },
  toastSep:  { fontSize: 13, color: C.onDark, opacity: 0.6 },
  toastUndo: { fontSize: 13, fontWeight: '700', color: C.onDark, textDecorationLine: 'underline' },
});
