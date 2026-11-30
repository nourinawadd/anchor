import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NavProps } from '../App';
import Card from '../components/Card';
import GlassBackdrop from '../components/GlassBackdrop';
import SectionLabel from '../components/SectionLabel';
import { colors, spacing, fontSize, radii } from '../constants/theme';
import { useResponsive } from '../utils/responsive';
import { computeStreak, computeDailyProgress, toDateStr, fmtHHMM } from '../store/sessions';
import { hMedium } from '../utils/haptics';
import { isCalendarSyncEnabled, getTodayEvents, type CalendarEvent } from '../utils/calendar';

const DAYS = ['SUNDAY','MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY'];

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

  // ── Live stats from shared session store ────────────────────────────────────
  const streak    = computeStreak(sessions);
  const dailyPct  = computeDailyProgress(sessions, user.dailyGoalMinutes);
  const today     = toDateStr(new Date());
  const todayMins = sessions.filter(s => s.completed && s.dateStr === today).reduce((a, s) => a + s.duration, 0);

  return (
    <View style={styles.root}>
      <GlassBackdrop />
      <ScrollView style={styles.screen} contentContainerStyle={[styles.container, { paddingHorizontal: spacing.xl + sidePadding }]} showsVerticalScrollIndicator={false}>

      {/* ── Header ────────────────────────────────────────────────────────── */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity style={styles.menuBtn} onPress={nav.openDrawer} hitSlop={8}>
            <Ionicons name="menu" size={26} color={colors.ink} />
          </TouchableOpacity>
          <View>
            <Text style={styles.focusDay}>{focusDay}</Text>
            <Text style={styles.dashTitle}>Dashboard</Text>
          </View>
        </View>
      </View>

      {/* ── Streak Card (dark) ─────────────────────────────────────────────── */}
      <Card dark style={styles.scoreCard} padding={22}>
        <SectionLabel noTopMargin style={styles.scoreLabelOverride}>Current Streak</SectionLabel>
        <View style={styles.streakRow}>
          <Text style={styles.scoreValue}>
            {streak}<Text style={styles.scoreMax}> {streak === 1 ? 'day' : 'days'}</Text>
          </Text>
          <Ionicons name="flame" size={34} color={colors.yellow} style={styles.streakFlame} />
        </View>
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

      {/* ── Today's Schedule (from iOS Calendar, if sync enabled) ──────────── */}
      {todayEvents !== null && (
        <Card style={styles.mb14} padding={18}>
          <SectionLabel noTopMargin>Today's Schedule</SectionLabel>
          {todayEvents.length === 0 ? (
            <Text style={styles.scheduleEmpty}>No events today.</Text>
          ) : (
            todayEvents.map((ev, i) => (
              <View key={i} style={styles.scheduleRow}>
                <Text style={styles.scheduleTime}>
                  {fmtHHMM(ev.startDate)}–{fmtHHMM(ev.endDate)}
                </Text>
                <Text style={styles.scheduleTitle} numberOfLines={1}>{ev.title}</Text>
              </View>
            ))
          )}
        </Card>
      )}


      {/* ── Start CTA ─────────────────────────────────────────────────────── */}
      <TouchableOpacity style={styles.startBtn} activeOpacity={0.8} onPress={() => { hMedium(); nav.navigate('CreateSession'); }}>
        <Text style={styles.startBtnText}>Start Focus Session</Text>
      </TouchableOpacity>

      </ScrollView>
    </View>
  );
}


const styles = StyleSheet.create({
  root:       { flex: 1, backgroundColor: colors.bg },
  screen:     { flex: 1, backgroundColor: 'transparent' },
  container:  { padding: spacing.xl, paddingTop: Platform.OS === 'ios' ? 78 : 58, paddingBottom: 52 },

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

  mb14: { marginBottom: 14 },

  goalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  goalPct:    { fontSize: fontSize.lg, fontWeight: '700', color: colors.ink },
  goalSub:    { fontSize: fontSize.sm, color: colors.muted, marginBottom: spacing.sm },
  goalTrack:  { height: 6, backgroundColor: colors.border, borderRadius: 3, overflow: 'hidden' },
  goalFill:   { height: 6, backgroundColor: colors.ink, borderRadius: 3 },

  scheduleEmpty: { fontSize: fontSize.sm, color: colors.muted },
  scheduleRow:   { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 4 },
  scheduleTime:  { fontSize: fontSize.sm, fontWeight: '600', color: colors.ink, width: 100 },
  scheduleTitle: { fontSize: fontSize.sm, color: colors.inkSoft, flex: 1 },
  startBtn: { backgroundColor: colors.ink, borderRadius: radii.md, paddingVertical: 18, alignItems: 'center', marginTop: 4 },
  startBtnText: { color: colors.white, fontSize: fontSize.lg - 1, fontWeight: '600' },
});
