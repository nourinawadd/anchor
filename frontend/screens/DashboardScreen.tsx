import React, { useState, useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavProps } from '../App';
import StrikeLockCard from '../components/StrikeLockCard';
import {
  Card, DayDrop, GUTTER, Iceberg, Lantern, LinkButton, Row, Section, SmallButton, Stars, TabHeader, Tag, Txt, Water,
  TAB_BAR_SPACE, useUI, type IconName, type Star,
} from '../ui';
import { useResponsive } from '../utils/responsive';
import { computeDailyProgress, toDateStr, fmtHHMM } from '../store/sessions';
import { streakText, freezeNote, lastFreezeUseDate } from '../utils/streak';
import { hLight } from '../utils/haptics';
import { cachedFetch, peekCached } from '../api/client';
import { getCalendar, peekCalendar, type CalendarFeed, type PlanBlock } from '../api/planner';
import { addDays, daysBetween, shortDay, shortDayMonth, clock12 } from '../utils/dates';
import { isCalendarSyncEnabled, getTodayEvents, type CalendarEvent } from '../utils/calendar';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
// Night only, in the goal card. From design/layout/BarHome.txt.
const GOAL_STARS: Star[] = [
  [294, 34, 3], [93, 49, 2], [225, 56, 1], [240, 11, 1], [129, 40, 2], [258, 45, 3], [332, 15, 1], [229, 27, 2],
];
const DEADLINE_DAYS = 14;   // how far ahead "next deadline" looks

// The parts of GET /ai/insights the TODAY list uses (suggestedSchedule.day is
// a full weekday name, e.g. "Monday").
type Suggested = { day: string; startHour: number; durationMinutes: number; categoryName: string };
type InsightRes = { insight?: { suggestedSchedule?: Suggested[] } | null };

type TodayRow = {
  key:   string;
  min:   number;                          // sort key: minutes since midnight
  kind:  'event' | 'plan' | 'due' | 'suggested';
  title: string;
  meta:  string;
  when?: string;                          // a deadline: "Today", "Tomorrow", "In 3 days"
  onStart?:   () => void;
  inProgress?: boolean;
  google?:    boolean;                    // a Google Calendar event
};
const ROW_ICON: Record<TodayRow['kind'], IconName> = { event: 'cal', plan: 'clock', due: 'cal', suggested: 'bulb' };

const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

export default function DashboardScreen({ nav }: { nav: NavProps }) {
  const { sidePadding } = useResponsive();
  const { sessions, user } = nav;
  const insets = useSafeAreaInsets();
  const c = useUI();

  // ── Today's Schedule (from iOS Calendar, if sync enabled) ───────────────────
  const [todayEvents, setTodayEvents] = useState<CalendarEvent[] | null>(null);

  useEffect(() => {
    isCalendarSyncEnabled().then(enabled => {
      if (!enabled) { setTodayEvents(null); return; }
      getTodayEvents().then(setTodayEvents);
    });
  }, []);

  // ── TODAY: plan blocks + next deadline (calendar feed), AI suggestion ───────
  const today = toDateStr(new Date());
  const ahead = addDays(today, DEADLINE_DAYS);
  const categories = user.categories ?? [];
  const [feed,    setFeed]    = useState<CalendarFeed | null>(() => peekCalendar(today, ahead, nav.token) ?? null);
  const [insight, setInsight] = useState<InsightRes | null>(() => peekCached<InsightRes>('/ai/insights', nav.token) ?? null);

  useEffect(() => {
    if (!nav.token) return;
    getCalendar(today, ahead, nav.token).then(setFeed).catch(() => {});
    cachedFetch<InsightRes>('/ai/insights', nav.token).then(setInsight).catch(() => {});
  // A finished session can complete a block, so refresh when one is added.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nav.token, sessions.length]);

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

  const rows: TodayRow[] = [];
  (todayEvents ?? []).forEach((ev, i) => {
    const d = new Date(ev.startDate);
    rows.push({
      key: `ev${i}`, min: d.getHours() * 60 + d.getMinutes(), kind: 'event',
      title: ev.title, meta: `${fmtHHMM(ev.startDate)}–${fmtHHMM(ev.endDate)}`,
      google: ev.google,
    });
  });
  (feed?.blocks ?? [])
    .filter(b => b.dateStr === today && (b.status === 'PLANNED' || b.status === 'IN_PROGRESS'))
    .forEach(b => rows.push({
      key: `pl${b.id}`, min: b.startMinute, kind: 'plan',
      title: b.taskTitle ?? 'Study',
      meta: `${b.startTime}–${b.endTime}`,
      inProgress: b.status === 'IN_PROGRESS',
      onStart: b.status === 'PLANNED' ? () => startBlock(b) : undefined,
    }));
  const nextDue = (feed?.deadlines ?? [])
    .filter(t => t.status === 'OPEN' && t.deadline >= today)
    .sort((a, b) => (a.deadline + (a.deadlineTime ?? '~')).localeCompare(b.deadline + (b.deadlineTime ?? '~')))[0];
  if (nextDue) {
    const [h, m] = (nextDue.deadlineTime ?? '23:59').split(':').map(Number);
    const inDays = daysBetween(today, nextDue.deadline);
    rows.push({
      key: `du${nextDue.id}`, min: inDays === 0 ? h * 60 + (m || 0) : 24 * 60,   // later days sort last
      kind: 'due', title: nextDue.title,
      meta: `${shortDayMonth(nextDue.deadline)}${nextDue.deadlineTime ? `, ${nextDue.deadlineTime}` : ''}`,
      when: inDays === 0 ? 'Today' : inDays === 1 ? 'Tomorrow' : `In ${inDays} days`,
    });
  }
  const weekday = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  const sug = insight?.insight?.suggestedSchedule?.find(s => s.day === weekday);
  if (sug) {
    const cat  = categories.find(c => c.name.toLowerCase() === sug.categoryName.toLowerCase());
    const start = hhmm(sug.startHour * 60);
    const time = clock12(start);
    const name = sug.categoryName || 'Focus';
    rows.push({
      key: 'sug', min: sug.startHour * 60, kind: 'suggested', title: name,
      meta: `Suggested, ${start}, ${sug.durationMinutes} min`,
      onStart: () => {
        hLight();
        nav.navigate('CreateSession', {
          ...(cat ? { categoryId: cat.id } : {}),
          customName:  name,
          minutes:     String(sug.durationMinutes),
          planTime:    time,
          prefillFrom: 'suggestion',
        });
      },
    });
  }
  // TODO(routines): recurring routines don't exist yet. When they do, push
  // today's occurrences here as rows ({ kind: 'routine', min, title, meta,
  // onStart }) with their own icon, before the sort below.
  rows.sort((a, b) => a.min - b.min);

  // ── Focus Streak (docs/gamification.md §1) ──────────────────────────────────
  // The last streak the server sent (kept on the device for offline use).
  const focusStreak = nav.streak;
  const streak      = focusStreak?.current ?? null;
  const streakUnit  = focusStreak?.unit ?? 'days';
  // Freezes are shown in both modes: in Weekly they're kept (not earned or
  // used) and work again after switching back to Daily (docs/gamification.md).
  const freezes     = focusStreak?.freezes ?? 0;

  // "A freeze kept your 12-day streak alive.": shown once, on this visit, then
  // the server is told it was seen so it isn't sent again. No popup.
  const [freezeMsg, setFreezeMsg] = useState<string | null>(null);
  const markedRef = useRef<string | null>(null);
  useEffect(() => {
    const uses    = focusStreak?.freezeUsesUnseen;
    const text    = freezeNote(uses);
    const through = lastFreezeUseDate(uses);
    if (!text || !through || markedRef.current === through) return;
    markedRef.current = through;
    setFreezeMsg(text);
    nav.markFreezeNotesSeen(through);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusStreak]);

  // ── Live stats from shared session store ────────────────────────────────────
  const todayMins = sessions.filter(s => s.completed && s.dateStr === today).reduce((a, s) => a + s.duration, 0);
  // The last seven days, today last.
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6))
    .map(day => ({ day, goal: computeDailyProgress(sessions, user.dailyGoalMinutes, day) }));

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingHorizontal: sidePadding, paddingBottom: TAB_BAR_SPACE + (nav.hasLiveSession ? 60 : 0) }}
      showsVerticalScrollIndicator={false}
    >
      <TabHeader
        small={`Focus ${DAYS[new Date().getDay()]}`}
        title="Dashboard"
        onBack={nav.canGoBack ? nav.goBack : undefined}
        top={insets.top}
      />

      <View style={styles.column}>
        {/* ── The last seven days ──────────────────────────────────────────── */}
        <View style={styles.week}>
          {week.map(({ day, goal }) => {
            const isToday = day === today;
            const label = shortDay(day);   // "Wed 23"
            return (
              <View key={day} style={styles.weekDay} accessible accessibilityLabel={`${label}, ${goal}% of goal`}>
                {isToday
                  ? <Txt t="tab12" allowFontScaling={false} numberOfLines={1} style={styles.weekToday}>Today</Txt>
                  : <Txt t="tiny12" tone="muted" allowFontScaling={false} numberOfLines={1}>{label.split(' ')[0]}</Txt>}
                <DayDrop day={Number(day.slice(8))} goal={goal} today={isToday} size={48} />
              </View>
            );
          })}
        </View>

        {/* ── Apps still blocked after a Hard strike ───────────────────────── */}
        <StrikeLockCard nav={nav} />

        {/* ── Streak ───────────────────────────────────────────────────────── */}
        <Card>
          <View style={styles.streak}>
            <Lantern size={62} />
            <View style={styles.grow}>
              <Txt t="label13">Current streak</Txt>
              <Txt t="title26" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
                {streak === null ? '—' : streakText(streak, streakUnit)}
              </Txt>
            </View>
            {freezes > 0 && (
              <View
                style={styles.freezes}
                accessible
                accessibilityLabel={`${freezes} streak ${freezes === 1 ? 'freeze' : 'freezes'}`}
              >
                <View style={styles.icebergs}>
                  {Array.from({ length: freezes }, (_, i) => <Iceberg key={i} size={40} />)}
                </View>
                <Txt t="tiny12" tone="muted">{freezes} {freezes === 1 ? 'freeze' : 'freezes'}</Txt>
              </View>
            )}
          </View>
          {freezeMsg && (
            <View style={[styles.freezeNote, { borderTopColor: c.hair }]}>
              <Txt t="small13" tone="muted">{freezeMsg}</Txt>
            </View>
          )}
        </Card>

        {/* ── Today's goal. The water is always the same height. ───────────── */}
        <Card>
          <Stars at={GOAL_STARS} />
          <View style={styles.goal}>
            <Water tall={84} boat={0.497} size={74} style={styles.goalWater} />
            <View style={styles.goalText} accessible>
              <Txt t="label13" style={styles.goalLabel}>Today's goal</Txt>
              <Txt t="number40">{todayMins}</Txt>
              <Txt t="body14" style={styles.goalOf}>of {user.dailyGoalMinutes} min</Txt>
            </View>
          </View>
        </Card>

        {/* ── Today: calendar events, plan blocks, next deadline, AI suggestion ── */}
        <Section title="Today" end={<LinkButton label="Open calendar" onPress={() => nav.navigate('History')} />}>
          <Card>
            {rows.length === 0 ? (
              <View style={styles.empty}><Txt t="body14" tone="muted">Nothing scheduled today.</Txt></View>
            ) : rows.map((r, i) => (
              <Row
                key={r.key}
                first={i === 0}
                icon={ROW_ICON[r.kind]}
                title={r.title}
                detail={r.meta}
                end={<>
                  {r.google && <Tag label="Google" color="sea" accessibilityLabel="Google Calendar event" />}
                  {r.when && <Txt t="small13" tone="muted">{r.when}</Txt>}
                  {r.onStart && <SmallButton icon="play" label="Start" onPress={r.onStart} accessibilityLabel={`Start ${r.title}`} />}
                  {r.inProgress && <Tag label="In progress" color="foam" />}
                </>}
              />
            ))}
          </Card>
        </Section>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  column: { paddingTop: 16, paddingHorizontal: GUTTER, gap: 14 },
  grow:   { flex: 1, minWidth: 0 },

  week:      { flexDirection: 'row', justifyContent: 'space-between' },
  weekDay:   { alignItems: 'center', gap: 4, flexShrink: 1, minWidth: 0 },
  weekToday: { lineHeight: 16 },

  streak:     { flexDirection: 'row', alignItems: 'center', gap: 14, paddingTop: 10, paddingRight: 16, paddingBottom: 10, paddingLeft: 12 },
  freezes:    { alignItems: 'center' },
  icebergs:   { flexDirection: 'row', gap: 2 },
  freezeNote: { paddingTop: 9, paddingHorizontal: 16, paddingBottom: 10, borderTopWidth: 1 },

  goal:      { height: 150 },
  goalWater: { position: 'absolute', left: 0, bottom: 0 },
  goalText:  { paddingVertical: 14, paddingHorizontal: 16 },
  goalLabel: { lineHeight: 19 },
  goalOf:    { lineHeight: 20, marginTop: 26 },

  empty: { minHeight: 56, justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 16 },
});
