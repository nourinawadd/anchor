import React, { useEffect, useRef } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet,
  ScrollView, Platform, Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NavProps } from '../App';
import Card from '../components/Card';
import StrikeLockCard from '../components/StrikeLockCard';
import BlockedAppRows from '../components/BlockedAppRows';
import { readTemptationsParam, temptationLine } from '../utils/temptations';
import RecallPrompt from '../components/recall/RecallPrompt';
import { colors, fontSize, spacing, radii, ui } from '../constants/theme';
import { useResponsive } from '../utils/responsive';
import { blockedAttemptsSupported } from '../utils/blocked';
import { streakText, extendedLine, type StreakUnit } from '../utils/streak';
import { milestoneLines } from '../utils/milestones';
import { GlassButton } from '../components/Glass';
import { strikeMessage, modeLabel, parseFocusMode, shieldsApps, type StrikeReason } from '../utils/focusMode';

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
  // The streak from the /end reply, in days or weeks. '' when /end didn't
  // answer (offline): show the last streak the server sent, with no
  // "extended" line. The app never counts the streak itself.
  const serverStreak = parseInt(nav.params.streak ?? '', 10);
  const answered     = Number.isFinite(serverStreak);
  const streak       = answered ? serverStreak : nav.streak?.current ?? null;
  const streakUnit: StreakUnit = answered
    ? (nav.params.streakUnit === 'weeks' ? 'weeks' : 'days')
    : nav.streak?.unit ?? 'days';
  const extended     = answered && nav.params.streakExtended === '1';
  const whileClosed  = nav.params.finishedWhileClosed === '1';
  // Strict or Hard strike (decided by the server): score 0, no streak.
  const isStrike     = nav.params.strike === '1';
  const strikeReason = (nav.params.strikeReason || null) as StrikeReason | null;
  // Focus mode ('' / missing = a session from before Focus Modes: no label).
  const focusMode    = parseFocusMode(nav.params.focusMode);
  // Custom Breaks — only sessions that took at least one break show break stats.
  const breaksTaken  = parseInt(nav.params.breaksTaken  ?? '0') || 0;
  const breakMins    = parseInt(nav.params.breakMinutes ?? '0') || 0;
  const hadBreaks    = breaksTaken > 0;
  // One quiet line per milestone this session newly earned (from the /end
  // reply; none when it didn't answer). No popup.
  const milestones   = milestoneLines(nav.params.milestonesEarned);

  // Temptations Resisted: completed sessions that blocked apps (null otherwise).
  const resisted     = readTemptationsParam(nav.params.temptations);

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
    // modes that block nothing (Easy, Strict). The temptations line replaces it.
    ...(!resisted && blockedAttemptsSupported() && shieldsApps(focusMode) ? [{ value: attempts, label: 'Blocked attempts' }] : []),
  ];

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
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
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

        {/* ── Streak box ────────────────────────────────────────────────────── */}
        <Card padding={0} style={styles.streakBox}>
          <Text style={styles.streakLabel}>CURRENT STREAK</Text>
          <View style={styles.streakRow}>
            <Text style={styles.streakValue}>{streak === null ? '—' : streakText(streak, streakUnit)}</Text>
            <Ionicons name="flame" size={24} color={colors.amber} style={styles.flameIcon} />
          </View>
          {extended && streak !== null && !isStrike && (
            <Text style={styles.streakExtended}>{extendedLine(streak, streakUnit)}</Text>
          )}
          {isStrike && (
            <Text style={styles.streakNote}>This session doesn't count toward your streak.</Text>
          )}
        </Card>

        {milestones.length > 0 && (
          <View style={styles.milestones}>
            {milestones.map(line => (
              <Text key={line} style={styles.milestoneLine}>{line}</Text>
            ))}
          </View>
        )}

        {resisted && (
          <Card style={styles.recall} padding={spacing.xl}>
            <Text style={styles.resistedLine}>{temptationLine(resisted.total)}</Text>
            <BlockedAppRows apps={resisted.apps} />
          </Card>
        )}

        {/* Completed Study session: one optional note, made into a Recall Card. */}
        {!!nav.params.recallSessionId && (
          <RecallPrompt
            key={nav.params.recallSessionId}
            sessionId={nav.params.recallSessionId}
            token={nav.token}
            style={styles.recall}
          />
        )}

        {/* A Hard strike keeps the apps blocked; the tag unblocks them. */}
        <StrikeLockCard nav={nav} style={styles.strikeLock} />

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
  resistedLine: { fontSize: fontSize.md, fontWeight: '600', color: colors.ink, textAlign: 'center' },
  recall:     { alignSelf: 'stretch', marginBottom: spacing.xxl },
  strikeLock: { alignSelf: 'stretch', marginBottom: spacing.xxl },
  // Pulled up under the streak box, which keeps its own bottom margin.
  milestones:    { alignSelf: 'stretch', marginTop: -spacing.md, marginBottom: spacing.xxl, gap: spacing.xs },
  milestoneLine: { fontSize: fontSize.sm, fontWeight: '600', color: colors.ink, textAlign: 'center' },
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
  streakExtended: { fontSize: fontSize.sm, fontWeight: '600', color: ui.color.success.text, marginTop: spacing.xs + 2 },
  streakNote:  { fontSize: fontSize.sm, color: colors.muted, marginTop: spacing.xs + 2 },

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
