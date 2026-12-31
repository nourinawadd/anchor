import React, { useState, useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HeaderLeft from '../components/HeaderLeft';
import { NavProps } from '../App';
import Card from '../components/Card';
import StrikeLockCard from '../components/StrikeLockCard';
import SectionLabel from '../components/SectionLabel';
import { colors, spacing, fontSize, radii, ui, courseColor } from '../constants/theme';
import { TAB_BAR_SPACE } from '../ui';
import { useResponsive } from '../utils/responsive';
import { computeDailyProgress, toDateStr, fmtHHMM } from '../store/sessions';
import { unitWord, freezeNote, lastFreezeUseDate } from '../utils/streak';
import { hMedium, hLight } from '../utils/haptics';
import { cachedFetch, peekCached } from '../api/client';
import { getCalendar, peekCalendar, type CalendarFeed, type PlanBlock } from '../api/planner';
import { addDays, shortDay, clock12 } from '../utils/dates';
import { isCalendarSyncEnabled, getTodayEvents, type CalendarEvent } from '../utils/calendar';
import GoogleBadge from '../components/GoogleBadge';
import { GlassButton, Glass } from '../components/Glass';

const DAYS = ['SUNDAY','MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY'];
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
  dot:   string;
  onStart?:   () => void;
  inProgress?: boolean;
  google?:    boolean;                    // a Google Calendar event: "G" badge
};

const hhmm = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;

export default function DashboardScreen({ nav }: { nav: NavProps }) {
  const { sidePadding } = useResponsive();
  const { sessions, user } = nav;
  const focusDay = `FOCUS ${DAYS[new Date().getDay()]}`;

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
      title: ev.title, meta: `${fmtHHMM(ev.startDate)}–${fmtHHMM(ev.endDate)}`, dot: ui.color.textMuted,
      google: ev.google,
    });
  });
  (feed?.blocks ?? [])
    .filter(b => b.dateStr === today && (b.status === 'PLANNED' || b.status === 'IN_PROGRESS'))
    .forEach(b => rows.push({
      key: `pl${b.id}`, min: b.startMinute, kind: 'plan',
      title: b.taskTitle ?? 'Study',
      meta: `Planned by AI · ${clock12(b.startTime)} · ${b.durationMinutes} min`,
      dot: courseColor(b.categoryId, categories),
      inProgress: b.status === 'IN_PROGRESS',
      onStart: b.status === 'PLANNED' ? () => startBlock(b) : undefined,
    }));
  const nextDue = (feed?.deadlines ?? [])
    .filter(t => t.status === 'OPEN' && t.deadline >= today)
    .sort((a, b) => (a.deadline + (a.deadlineTime ?? '~')).localeCompare(b.deadline + (b.deadlineTime ?? '~')))[0];
  if (nextDue) {
    const [h, m] = (nextDue.deadlineTime ?? '23:59').split(':').map(Number);
    const isToday = nextDue.deadline === today;
    rows.push({
      key: `du${nextDue.id}`, min: isToday ? h * 60 + (m || 0) : 24 * 60,   // later days sort last
      kind: 'due', title: nextDue.title, dot: courseColor(nextDue.categoryId, categories),
      meta: `Due ${isToday ? 'today' : shortDay(nextDue.deadline)}${nextDue.deadlineTime ? ` · ${clock12(nextDue.deadlineTime)}` : ''}`,
    });
  }
  const weekday = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  const sug = insight?.insight?.suggestedSchedule?.find(s => s.day === weekday);
  if (sug) {
    const cat  = categories.find(c => c.name.toLowerCase() === sug.categoryName.toLowerCase());
    const time = clock12(hhmm(sug.startHour * 60));
    const name = sug.categoryName || 'Focus';
    rows.push({
      key: 'sug', min: sug.startHour * 60, kind: 'suggested', title: name,
      meta: `Suggested · ${time} · ${sug.durationMinutes} min`,
      dot: cat ? courseColor(cat.id, categories) : ui.color.textMuted,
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
  // onStart }) with their own row style, before the sort below.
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
  const dailyPct  = computeDailyProgress(sessions, user.dailyGoalMinutes);
  const todayMins = sessions.filter(s => s.completed && s.dateStr === today).reduce((a, s) => a + s.duration, 0);

  return (
    <View style={styles.root}>
      <ScrollView style={styles.screen} contentContainerStyle={[styles.container, { paddingHorizontal: spacing.xl + sidePadding, paddingBottom: TAB_BAR_SPACE + (nav.hasLiveSession ? 60 : 0) }]} showsVerticalScrollIndicator={false}>

      {/* ── Header ────────────────────────────────────────────────────────── */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          {nav.canGoBack && <HeaderLeft nav={nav} style={styles.menuBtn} size={26} color={colors.ink} />}
          <View>
            <Text style={styles.focusDay}>{focusDay}</Text>
            <Text style={styles.dashTitle}>Dashboard</Text>
          </View>
        </View>
      </View>

      {/* ── Apps still blocked after a Hard strike ─────────────────────────── */}
      <StrikeLockCard nav={nav} style={styles.mb14} />

      {/* ── Streak Card (dark) ─────────────────────────────────────────────── */}
      <Card dark style={styles.scoreCard} padding={22}>
        <SectionLabel noTopMargin style={styles.scoreLabelOverride}>Current Streak</SectionLabel>
        <View style={styles.streakRow}>
          <Text style={styles.scoreValue}>
            {streak ?? '—'}{streak !== null && <Text style={styles.scoreMax}> {unitWord(streak, streakUnit)}</Text>}
          </Text>
          <View style={styles.streakRight}>
            {freezes > 0 && (
              <View
                style={styles.freezes}
                accessible
                accessibilityLabel={`${freezes} streak ${freezes === 1 ? 'freeze' : 'freezes'}`}
              >
                {Array.from({ length: freezes }, (_, i) => (
                  <Ionicons key={i} name="snow-outline" size={15} color={colors.mutedLight} />
                ))}
              </View>
            )}
            <Ionicons name="flame" size={34} color={colors.yellow} style={styles.streakFlame} />
          </View>
        </View>
        {freezeMsg && <Text style={styles.freezeNote}>{freezeMsg}</Text>}
      </Card>

      {/* ── Daily Goal Progress ───────────────────────────────────────────── */}
      <Card style={styles.mb14} padding={18}>
        <View style={styles.goalHeader}>
          <SectionLabel noTopMargin>Today's Goal</SectionLabel>
          <Text style={styles.goalPct}>{dailyPct}%</Text>
        </View>
        <Text style={styles.goalSub}>
          {todayMins} / {user.dailyGoalMinutes} min focused today
        </Text>
        <View style={styles.goalTrack}>
          <View style={[styles.goalFill, { width: `${dailyPct}%` as any }]} />
        </View>
      </Card>

      {/* ── TODAY: calendar events, plan blocks, next deadline, AI suggestion ── */}
      <Card style={styles.mb14} padding={18}>
        <SectionLabel noTopMargin>Today</SectionLabel>
        {rows.length === 0 ? (
          <Text style={styles.todayEmpty}>Nothing scheduled today.</Text>
        ) : (
          <View style={styles.todayList}>
            {rows.map(r => (
              <Glass
                key={r.key}
                style={[styles.row,
                  r.kind === 'plan' ? styles.rowPlan
                  : r.kind === 'due' ? styles.rowDue
                  : r.kind === 'suggested' ? styles.rowSuggested
                  : styles.rowEvent]}
              >
                <View style={styles.rowText}>
                  <View style={styles.rowTitleLine}>
                    <View style={[styles.rowDot, { backgroundColor: r.dot }]} />
                    <Text style={styles.rowTitle} numberOfLines={1}>{r.title}</Text>
                    {r.google && <GoogleBadge />}
                  </View>
                  <Text style={styles.rowMeta} numberOfLines={1}>{r.meta}</Text>
                </View>
                {r.onStart && (
                  <GlassButton style={styles.rowStart} onPress={r.onStart} accessibilityLabel={`Start ${r.title}`}>
                    <Ionicons name="play" size={10} color={ui.color.onDark} />
                    <Text style={styles.rowStartText}>Start</Text>
                  </GlassButton>
                )}
                {r.inProgress && (
                  <View style={[styles.pill, { backgroundColor: ui.color.plan.bg }]}>
                    <Text style={[styles.pillText, { color: ui.color.plan.text }]}>In progress</Text>
                  </View>
                )}
              </Glass>
            ))}
          </View>
        )}
        <TouchableOpacity style={styles.openCal} onPress={() => nav.navigate('History')} activeOpacity={0.7}>
          <Text style={styles.openCalText}>Open Calendar ›</Text>
        </TouchableOpacity>
      </Card>


      {/* ── Start CTA ─────────────────────────────────────────────────────── */}
      <GlassButton style={styles.startBtn} activeOpacity={0.8} onPress={() => { hMedium(); nav.navigate('CreateSession'); }}>
        <Text style={styles.startBtnText}>Start Focus Session</Text>
      </GlassButton>

      </ScrollView>
    </View>
  );
}


const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'transparent' },
  screen:     { flex: 1, backgroundColor: 'transparent' },
  container:  { padding: spacing.xl, paddingTop: Platform.OS === 'ios' ? 78 : 58 },

  header:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: spacing.xl },
  headerLeft: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  menuBtn:   { width: 38, height: 38, marginLeft: -6, marginTop: -6, justifyContent: 'center', alignItems: 'center' },
  focusDay:  { fontSize: fontSize.xs, fontWeight: '600', color: colors.muted, letterSpacing: 1.5, marginBottom: 2 },
  dashTitle: { fontSize: fontSize.xxxl, fontWeight: 'bold', color: colors.ink },

  scoreCard:          { marginBottom: 14 },
  scoreLabelOverride: { color: colors.mutedLight, marginBottom: spacing.sm },
  scoreValue: { color: colors.white, fontSize: fontSize.display, fontWeight: 'bold' },
  scoreMax:   { fontSize: fontSize.xl, color: '#C3CAD4', fontWeight: 'normal' },
  streakRow:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  streakFlame: { marginBottom: 4 },
  streakRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  freezes:     { flexDirection: 'row', alignItems: 'center', gap: 3, opacity: 0.8 },
  freezeNote:  { fontSize: fontSize.sm, color: colors.mutedLight, marginTop: spacing.sm },

  mb14: { marginBottom: 14 },

  goalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  goalPct:    { fontSize: fontSize.lg, fontWeight: '700', color: colors.ink },
  goalSub:    { fontSize: fontSize.sm, color: colors.muted, marginBottom: spacing.sm },
  goalTrack:  { height: 6, backgroundColor: colors.border, borderRadius: 3, overflow: 'hidden' },
  goalFill:   { height: 6, backgroundColor: colors.ink, borderRadius: 3 },

  // TODAY rows: same shapes and colours as the Calendar screen's rows.
  todayEmpty:   { fontSize: fontSize.sm, color: colors.muted },
  todayList:    { gap: ui.space.md },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: ui.space.xl,
    paddingVertical: ui.space.xl, paddingHorizontal: ui.space.xxl,
    borderRadius: ui.radius.xl, borderWidth: 1,
  },
  rowEvent:     { backgroundColor: ui.color.neutral.bg, borderColor: ui.color.neutral.bg },
  rowPlan:      { backgroundColor: ui.color.surface, borderColor: ui.color.plan.border, borderStyle: 'dashed' },
  rowDue:       { backgroundColor: ui.color.due.bg, borderColor: ui.color.due.border },
  rowSuggested: { backgroundColor: ui.color.surface, borderColor: ui.color.neutral.text, borderStyle: 'dashed' },
  rowText:      { flex: 1, minWidth: 0 },
  rowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: ui.space.sm },
  rowDot:       { width: 8, height: 8, borderRadius: 4 },
  rowTitle:     { ...ui.type.itemTitle, color: ui.color.ink, flexShrink: 1 },
  rowMeta:      { ...ui.type.caption, color: ui.color.textMuted, marginTop: 3 },
  rowStart: {
    flexDirection: 'row', alignItems: 'center', gap: ui.space.xs,
    height: 32, paddingHorizontal: ui.space.xl, borderRadius: ui.radius.pill, backgroundColor: ui.color.inkStrong,
  },
  rowStartText: { fontSize: 12, fontWeight: '600', color: ui.color.onDark },
  pill:         { paddingVertical: 4, paddingHorizontal: 9, borderRadius: ui.radius.pill },
  pillText:     { fontSize: 11, fontWeight: '700' },
  openCal:      { alignSelf: 'flex-end', marginTop: spacing.md, paddingVertical: 4 },
  openCalText:  { fontSize: fontSize.sm, fontWeight: '600', color: colors.ink },
  startBtn: { backgroundColor: colors.ink, borderRadius: radii.md, paddingVertical: 18, alignItems: 'center', marginTop: 4 },
  startBtnText: { color: colors.white, fontSize: fontSize.lg - 1, fontWeight: '600' },
});
