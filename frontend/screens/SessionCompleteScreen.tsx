import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet,
  ScrollView, Platform, Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NavProps } from '../App';
import Card from '../components/Card';
import { colors, fontSize, spacing, radii, ui } from '../constants/theme';
import { useResponsive } from '../utils/responsive';
import { blockedAttemptsSupported } from '../utils/blocked';
import { computeStreak } from '../store/sessions';
import { GlassButton } from '../components/Glass';
import { strikeMessage, modeLabel, parseFocusMode, shieldsApps, type StrikeReason } from '../utils/focusMode';
import { getSessionRecap, type SessionRecap } from '../api/sessionAI';
import { createSet, listCourses } from '../api/study';
import { hLight } from '../utils/haptics';

// ─── Helper ───────────────────────────────────────────────────────────────────
function formatDuration(mins: number): string {
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return `${mins} min`;
}

// ─── Component ────────────────────────────────────────────────────────────────
export default function SessionCompleteScreen({ nav }: { nav: NavProps }) {
  const { sidePadding } = useResponsive();
  // ── Derive all values from session params ────────────────────────────────────
  const actualMins   = parseInt(nav.params.actualMinutes ?? nav.params.duration ?? '45');
  const focusScore   = nav.params.focusScore   ?? '—';
  const blockedLabel = nav.params.blockedLabel ?? '';   // "1 category · 2 apps"; '' = unknown
  const attempts     = nav.params.blockedAttempts ?? '0';
  // The server's streak from /end (same number the Dashboard shows). '' when
  // /end didn't answer (offline): fall back to the local count, without "+1".
  const serverStreak = parseInt(nav.params.streak ?? '', 10);
  const streak       = Number.isFinite(serverStreak) ? serverStreak : computeStreak(nav.sessions);
  const streakGrew   = Number.isFinite(serverStreak) && nav.params.streakDelta === '1';
  const whileClosed  = nav.params.finishedWhileClosed === '1';
  // Strict mode strike (decided by the server): score 0, no streak.
  const isStrike     = nav.params.strike === '1';
  const strikeReason = (nav.params.strikeReason || null) as StrikeReason | null;
  // Focus mode ('' / missing = a session from before Focus Modes: no label).
  const focusMode    = parseFocusMode(nav.params.focusMode);
  // Custom Breaks — only sessions that took at least one break show break stats.
  const breaksTaken  = parseInt(nav.params.breaksTaken  ?? '0') || 0;
  const breakMins    = parseInt(nav.params.breakMinutes ?? '0') || 0;
  const hadBreaks    = breaksTaken > 0;

  const stats: { value: string; label: string }[] = [
    ...(hadBreaks
      ? [
          { value: formatDuration(actualMins), label: 'Focus Time'   },
          { value: formatDuration(breakMins),  label: 'Break Time'   },
          { value: String(breaksTaken),        label: 'Breaks Taken' },
        ]
      : [{ value: formatDuration(actualMins), label: 'Duration' }]),
    { value: focusScore, label: 'Focus Score' },
    ...(blockedLabel ? [{ value: blockedLabel, label: 'Blocked' }] : []),
    // Hidden (not 0) until blocked attempts can actually be counted, and in
    // modes that block nothing (Easy, Strict).
    ...(blockedAttemptsSupported() && shieldsApps(focusMode) ? [{ value: attempts, label: 'Blocked attempts' }] : []),
  ];

  // ── AI recap (two lines + what to do next). Hidden if it can't load. ─────────
  const endedSessionId = nav.params.endedSessionId ?? '';
  const [recap, setRecap] = useState<SessionRecap | null>(null);
  useEffect(() => {
    if (!endedSessionId || !nav.token) return;
    let alive = true;
    getSessionRecap(endedSessionId, nav.token).then(r => { if (alive) setRecap(r); }).catch(() => {});
    return () => { alive = false; };
  }, [endedSessionId, nav.token]);

  const runNext = async () => {
    const a = recap?.next?.action;
    if (!a) return;
    hLight();
    if (a.type === 'OPEN_PLAN') nav.navigate('Planner');
    else if (a.type === 'START_SESSION') {
      nav.navigate('CreateSession', {
        ...(nav.params.categoryId ? { categoryId: nav.params.categoryId } : {}),
        minutes: String(a.minutes), prefillFrom: 'suggestion',
      });
    } else if (a.type === 'START_QUIZ') {
      try {
        const { set } = await createSet(a.courseId, { kind: 'quiz', topic: a.topic }, nav.token);
        // The Quiz screen takes the course's category id (as in the assistant chat).
        const { courses } = await listCourses(nav.token);
        nav.navigate('Quiz', { courseId: courses.find(c => c.id === a.courseId)?.categoryId ?? '', setId: set.id });
      } catch { nav.navigate('Subjects'); }
    }
  };
  const nextLabel = recap?.next?.action.type === 'START_QUIZ' ? 'Start quiz'
    : recap?.next?.action.type === 'START_SESSION' ? 'Set it up' : 'Open my plan';

  // ── Entrance animations ──────────────────────────────────────────────────────
  const iconScale     = useRef(new Animated.Value(0)).current;
  const contentOpacity = useRef(new Animated.Value(0)).current;
  const contentY      = useRef(new Animated.Value(24)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.spring(iconScale, {
        toValue: 1, friction: 4, tension: 90, useNativeDriver: true,
      }),
      Animated.parallel([
        Animated.timing(contentOpacity, { toValue: 1, duration: 280, useNativeDriver: true }),
        Animated.timing(contentY,       { toValue: 0, duration: 280, useNativeDriver: true }),
      ]),
    ]).start();
  }, []);

  // ─── Render ──────────────────────────────────────────────────────────────────
  return (
    <View style={styles.root}>
      <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.container, { paddingHorizontal: spacing.xl + sidePadding }]}
      showsVerticalScrollIndicator={false}
    >
      {/* ── Completion icon ─────────────────────────────────────────────────── */}
      <Animated.View style={[styles.iconCircle, isStrike && styles.iconCircleStrike, { transform: [{ scale: iconScale }] }]}>
        <Ionicons name={isStrike ? 'alert' : 'checkmark-done'} size={30} color={isStrike ? ui.color.danger.text : colors.white} />
      </Animated.View>

      {/* ── Heading ─────────────────────────────────────────────────────────── */}
      <Animated.View
        style={[styles.content, { opacity: contentOpacity, transform: [{ translateY: contentY }] }]}
      >
        {focusMode && <Text style={styles.modeTag}>{modeLabel(focusMode).toUpperCase()} MODE</Text>}
        <Text style={styles.title}>{isStrike ? 'Session ended: strike' : 'Session Complete'}</Text>
        <Text style={styles.subtitle}>
          {isStrike ? strikeMessage(strikeReason) : "Great work! Here's your summary."}
        </Text>

        {whileClosed && (
          <View style={styles.closedBanner}>
            <Ionicons name="moon-outline" size={14} color={colors.muted} />
            <Text style={styles.closedBannerText}>Finished while Anchor was closed</Text>
          </View>
        )}

        {/* ── Stats grid: 2×2, or 2×3 when breaks were taken ───────────────── */}
        <View style={styles.grid}>
          {stats.map(({ value, label }) => (
            <Card key={label} padding={0} style={styles.statCard}>
              <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
                {value}
              </Text>
              <Text style={styles.statLabel}>{label.toUpperCase()}</Text>
            </Card>
          ))}
        </View>

        {/* ── AI recap ──────────────────────────────────────────────────────── */}
        {recap && (
          <Card padding={0} style={styles.recapBox}>
            <View style={styles.recapHead}>
              <Ionicons name="sparkles-outline" size={14} color={colors.muted} />
              <Text style={styles.streakLabel}>YOUR RECAP</Text>
            </View>
            <Text style={styles.recapText}>{recap.recap.text}</Text>
            {recap.next && (
              <View style={styles.recapNext}>
                <Text style={styles.recapNextText}>{recap.next.text}</Text>
                <TouchableOpacity onPress={runNext} activeOpacity={0.7} accessibilityRole="button">
                  <Text style={styles.recapNextBtn}>{nextLabel} ›</Text>
                </TouchableOpacity>
              </View>
            )}
          </Card>
        )}

        {/* ── Streak box ────────────────────────────────────────────────────── */}
        <Card padding={0} style={styles.streakBox}>
          <Text style={styles.streakLabel}>CURRENT STREAK</Text>
          <View style={styles.streakRow}>
            <Text style={styles.streakValue}>{streak} {streak === 1 ? 'day' : 'days'}</Text>
            <Ionicons name="flame" size={24} color={colors.amber} style={styles.flameIcon} />
            {streakGrew && <Text style={styles.streakDelta}>+1 today</Text>}
          </View>
          {isStrike && (
            <Text style={styles.streakNote}>This session doesn't count toward your streak.</Text>
          )}
        </Card>

        {/* ── Primary button ────────────────────────────────────────────────── */}
        <GlassButton
          style={styles.primaryBtn}
          onPress={() => nav.reset('Dashboard')}
          activeOpacity={0.85}
        >
          <Text style={styles.primaryBtnText}>Back to Dashboard</Text>
        </GlassButton>

        {/* ── Secondary button ──────────────────────────────────────────────── */}
        <TouchableOpacity
          style={styles.secondaryBtn}
          onPress={() => nav.navigate('CreateSession')}
          activeOpacity={0.6}
        >
          <Text style={styles.secondaryBtnText}>Start Another</Text>
        </TouchableOpacity>
      </Animated.View>
      </ScrollView>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'transparent' },
  screen:    { flex: 1, backgroundColor: 'transparent' },
  container: {
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    paddingTop: Platform.OS === 'ios' ? 80 : 60,
    paddingBottom: 52,
  },

  // Completion icon circle
  iconCircle: {
    width: 80, height: 80, borderRadius: 40,
    backgroundColor: colors.ink,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: spacing.xl,
    // Soft shadow so it lifts off the page
    shadowColor: colors.black, shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18, shadowRadius: 14, elevation: 8,
  },

  iconCircleStrike: { backgroundColor: ui.color.danger.bg, borderWidth: 1.5, borderColor: ui.color.danger.border },

  // Animated content wrapper
  content: { alignSelf: 'stretch', alignItems: 'center' },

  // Heading
  modeTag: {
    fontSize: fontSize.xs, fontWeight: '700', letterSpacing: 1.2, color: colors.muted,
    textAlign: 'center', marginBottom: spacing.xs,
  },
  title: {
    fontSize: fontSize.xxl + 4, fontWeight: '700', color: colors.ink,
    textAlign: 'center', marginBottom: spacing.xs + 2,
  },
  subtitle: {
    fontSize: fontSize.sm + 1, color: colors.muted,
    textAlign: 'center', marginBottom: spacing.xxxl,
  },

  // 2×2 Stats grid
  grid: {
    flexDirection: 'row', flexWrap: 'wrap',
    gap: spacing.sm + 2, alignSelf: 'stretch', marginBottom: spacing.md + 2,
  },
  statCard: {
    // Each card takes exactly half the row minus the gap.
    // Surface is now the frosted glass <Card>; fill removed.
    flexBasis: '47%', flexGrow: 1,
    borderRadius: radii.lg,
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.md,
    alignItems: 'center', justifyContent: 'center',
  },
  statValue: {
    fontSize: fontSize.xxl + 4, fontWeight: '700', color: colors.ink,
    marginBottom: spacing.xs,
  },
  statLabel: {
    fontSize: fontSize.xs, fontWeight: '600',
    color: colors.muted, letterSpacing: 0.8,
  },

  // Streak container
  streakBox: {
    // Surface is now the frosted glass <Card>; keeps its own Pale Slate rim.
    alignSelf: 'stretch',
    borderWidth: 1.5, borderColor: colors.border,
    borderRadius: radii.lg,
    paddingVertical: spacing.lg, paddingHorizontal: spacing.xl,
    marginBottom: spacing.xxl,
  },
  streakLabel: {
    fontSize: fontSize.xs, fontWeight: '600',
    color: colors.muted, letterSpacing: 0.8,
    marginBottom: spacing.xs + 2,
  },
  streakRow:  { flexDirection: 'row', alignItems: 'center' },
  streakValue: {
    fontSize: fontSize.xxl + 4, fontWeight: '700', color: colors.ink,
  },
  flameIcon: { marginLeft: spacing.sm, marginTop: 2 },
  streakDelta: { marginLeft: 'auto', fontSize: fontSize.sm, fontWeight: '700', color: ui.color.success.text },
  streakNote:  { fontSize: fontSize.sm, color: colors.muted, marginTop: spacing.xs + 2 },

  // AI recap card
  recapBox: {
    alignSelf: 'stretch',
    borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.lg,
    paddingVertical: spacing.lg, paddingHorizontal: spacing.xl,
    marginBottom: spacing.md + 2,
  },
  recapHead:     { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2 },
  recapText:     { fontSize: fontSize.md, color: colors.ink, lineHeight: 22 },
  recapNext:     { marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border },
  recapNextText: { fontSize: fontSize.sm, color: colors.muted, lineHeight: 20 },
  recapNextBtn:  { fontSize: fontSize.sm, fontWeight: '700', color: colors.ink, marginTop: spacing.xs + 2 },

  closedBanner: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2,
    alignSelf: 'center', marginTop: -spacing.xl, marginBottom: spacing.xl,
    paddingVertical: spacing.xs + 2, paddingHorizontal: spacing.md,
    borderRadius: radii.full, borderWidth: 1, borderColor: colors.border,
  },
  closedBannerText: { fontSize: fontSize.sm, fontWeight: '600', color: colors.muted },

  // Buttons
  primaryBtn: {
    alignSelf: 'stretch',
    backgroundColor: colors.ink, borderRadius: radii.lg,
    paddingVertical: 18, alignItems: 'center', marginBottom: spacing.lg,
    shadowColor: colors.black, shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14, shadowRadius: 10, elevation: 5,
  },
  primaryBtnText: { color: colors.white, fontSize: fontSize.lg - 1, fontWeight: '700' },
  secondaryBtn:   { paddingVertical: spacing.md },
  secondaryBtnText: { color: colors.muted, fontSize: fontSize.md, fontWeight: '500' },
});
