// frontend/screens/ProfileScreen.tsx
// The Profile (docs/gamification.md, "Build decisions → Profile"): who the
// user is, their lifetime stats, the Focus Streak and every milestone. Opened
// from the Profile tab. Account actions (change password,
// sign out, delete account) stay in Settings, so nothing appears twice.
//
// Every number comes from the server (GET /user/stats, GET /milestones): the
// app loads only the last 100 sessions, so it can't count them itself. Only
// Temptations Resisted, and its two milestones, are kept on the phone.
import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, ActivityIndicator, RefreshControl,
  StyleSheet, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NavProps } from '../App';
import Card from '../components/Card';
import HeaderLeft from '../components/HeaderLeft';
import TemptationsCard from '../components/TemptationsCard';
import { useTemptations } from '../utils/temptationStore';
import RecallStatsCard from '../components/recall/RecallStatsCard';
import { getRecallStats, peekRecallStats } from '../api/recall';
import { cachedFetch, peekCached } from '../api/client';
import { ui } from '../constants/theme';
import { Card as InkCard, Icon, Row, RoundButton, TAB_BAR_SPACE } from '../ui';
import { useResponsive } from '../utils/responsive';
import { whenFlushed } from '../utils/pendingEnds';
import { isFocusStreak, streakText } from '../utils/streak';
import {
  parseMilestones, allMilestones, phoneMilestones, progressText, progressRatio, focusTotalText, type Milestone,
} from '../utils/milestones';

type Stats = { sessions: number; totalFocusSec: number; focusStreak?: unknown };

const STATS_PATH      = '/user/stats';
const MILESTONES_PATH = '/milestones';

const C = ui.color;

const memberSinceText = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : null;

const earnedOnText = (iso: string | null) =>
  iso ? `Earned ${new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}` : 'Earned';

export default function ProfileScreen({ nav }: { nav: NavProps }) {
  const { sidePadding } = useResponsive();
  const { user, token } = nav;

  // The last answers show at once (api/client cache); load() refreshes them.
  const [stats, setStats] = useState<Stats | undefined>(() => peekCached<Stats>(STATS_PATH, token));
  const [serverMilestones, setServerMilestones] = useState<Milestone[] | undefined>(() => {
    const cached = peekCached<unknown>(MILESTONES_PATH, token);
    return cached === undefined ? undefined : parseMilestones(cached);
  });
  const [loading,    setLoading]    = useState(stats === undefined || serverMilestones === undefined);
  const [recall,     setRecall]     = useState(() => peekRecallStats(token));
  const [refreshing, setRefreshing] = useState(false);
  const [error,      setError]      = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setError(null);
    try {
      // Offline ends go first, so their sessions and milestones are counted.
      await whenFlushed();
      // On its own: the Profile still loads if this fails.
      getRecallStats(token).then(r => { if (r) setRecall(r); });
      const [s, m] = await Promise.all([
        cachedFetch<Stats>(STATS_PATH, token),
        cachedFetch<unknown>(MILESTONES_PATH, token),
      ]);
      setStats(s);
      setServerMilestones(parseMilestones(m));
      if (isFocusStreak(s.focusStreak)) nav.applyStreak(s.focusStreak);
    } catch (e: any) {
      if (e?.status === 401) { nav.signOut(); return; }
      setError(e?.message || "Couldn't load your profile.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const temptations = useTemptations(token);

  const onRefresh = () => { setRefreshing(true); load(); };

  const initial     = (user.name || '?').charAt(0).toUpperCase();
  const memberSince = memberSinceText(user.createdAt);
  const hasData     = stats !== undefined && serverMilestones !== undefined;

  // The streak just loaded with the stats, else the last one the server sent.
  const streak = stats && isFocusStreak(stats.focusStreak) ? stats.focusStreak : nav.streak;

  return (
    <View style={s.root}>
      <ScrollView
        contentContainerStyle={[s.container, { paddingHorizontal: ui.space.l3 + sidePadding, paddingBottom: TAB_BAR_SPACE + (nav.hasLiveSession ? 60 : 0) }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.inkStrong} />}
      >
        <View style={s.header}>
          {nav.canGoBack && <HeaderLeft nav={nav} style={s.headerBtn} size={24} />}
          <Text style={[s.title, { flex: 1 }]}>Profile</Text>
          <RoundButton icon="gear" label="Settings" onPress={() => nav.navigate('Settings')} />
        </View>

        {/* ── Who ─────────────────────────────────────────────────────────── */}
        <View style={s.identity}>
          <View style={s.avatar}>
            <Text style={s.avatarText}>{initial}</Text>
          </View>
          <Text style={s.name} numberOfLines={1}>{user.name}</Text>
          {user.email ? <Text style={s.email} numberOfLines={1}>{user.email}</Text> : null}
          {memberSince && <Text style={s.memberSince}>Member since {memberSince}</Text>}
        </View>

        <InkCard>
          <Row first icon="chart" title="Analytics" end={<Icon name="next" size={16} />} onPress={() => nav.navigate('Analytics')} />
          <Row icon="bulb" title="AI Insights" end={<Icon name="next" size={16} />} onPress={() => nav.navigate('AIInsights')} />
        </InkCard>

        {/* ── Loading / error (nothing to show yet) ───────────────────────── */}
        {!hasData && loading && (
          <View style={s.loading}>
            <ActivityIndicator size="large" color={C.inkStrong} />
          </View>
        )}
        {!hasData && !loading && error && (
          <Card flat style={s.centerCard} padding={ui.space.l6}>
            <Ionicons name="cloud-offline-outline" size={30} color={C.textMuted} />
            <Text style={s.errorText}>{error}</Text>
            <TouchableOpacity style={s.outlineBtn} onPress={() => { setLoading(true); load(); }}>
              <Text style={s.outlineBtnText}>Try again</Text>
            </TouchableOpacity>
          </Card>
        )}

        {stats && serverMilestones && (
          <>
            {/* Showing the last answer; this refresh failed. */}
            {error && <Text style={s.staleNote}>Couldn't refresh. Pull down to try again.</Text>}

            {/* ── Lifetime stats ──────────────────────────────────────────── */}
            <View style={s.statsRow}>
              <StatCard value={String(stats.sessions)} label="Sessions" />
              <StatCard value={focusTotalText(stats.totalFocusSec)} label="Total focus" />
              <StatCard value={streak ? streakText(streak.longest, streak.unit) : '—'} label="Best streak" />
            </View>

            {/* ── Focus Streak ────────────────────────────────────────────── */}
            <StreakCard streak={streak} />

            {/* ── Milestones ──────────────────────────────────────────────── */}
            <MilestoneList milestones={allMilestones(serverMilestones, phoneMilestones(temptations))} />

            {recall && <RecallStatsCard stats={recall} style={s.streakCard} />}
            {temptations && <TemptationsCard state={temptations} style={s.streakCard} />}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function StatCard({ value, label }: { value: string; label: string }) {
  return (
    <Card style={s.statCard} padding={0}>
      <Text style={s.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </Card>
  );
}

function StreakCard({ streak }: { streak: NavProps['streak'] }) {
  const held = streak?.freezes ?? 0;
  const max  = Math.max(streak?.maxFreezes ?? 2, held);
  return (
    <Card dark style={s.streakCard} padding={ui.space.l5}>
      <Text style={[s.capsLabel, s.onDarkMuted]}>CURRENT STREAK</Text>
      <View style={s.streakRow}>
        <Text style={s.streakValue}>{streak ? streakText(streak.current, streak.unit) : '—'}</Text>
        <Ionicons name="flame" size={30} color={C.onDarkMuted} />
      </View>
      <View style={s.freezeRow} accessible accessibilityLabel={`${held} of ${max} streak freezes`}>
        {Array.from({ length: max }, (_, i) => (
          <Ionicons key={i} name={i < held ? 'snow' : 'snow-outline'} size={15} color={C.onDarkMuted} style={i >= held && s.freezeEmpty} />
        ))}
        <Text style={s.freezeText}>{held} of {max} {max === 1 ? 'freeze' : 'freezes'}</Text>
      </View>
      {streak?.mode === 'WEEKLY' && (
        <Text style={s.freezeNote}>Freezes are kept, and work again in Daily mode.</Text>
      )}
    </Card>
  );
}

function MilestoneList({ milestones }: { milestones: Milestone[] }) {
  const earned = milestones.filter(m => m.earned).length;
  return (
    <View>
      <View style={s.sectionHead}>
        <Text style={s.capsLabel}>MILESTONES</Text>
        <Text style={s.sectionCount}>{earned} of {milestones.length}</Text>
      </View>
      {earned === 0 && (
        <Text style={s.emptyNote}>Nothing earned yet. Finish your first full session to earn First Drop.</Text>
      )}
      <Card padding={0} style={s.listCard}>
        {milestones.map((m, i) => (
          <View key={m.key}>
            {i > 0 && <View style={s.divider} />}
            <MilestoneRow m={m} />
          </View>
        ))}
      </Card>
    </View>
  );
}

function MilestoneRow({ m }: { m: Milestone }) {
  const status = m.earned
    ? earnedOnText(m.earnedAt)
    : m.progress ? progressText(m.progress) : 'Not counted yet';
  return (
    <View
      style={[s.row, !m.earned && s.rowLocked]}
      accessible
      accessibilityLabel={`${m.title}. ${m.earned ? '' : 'Locked. '}${m.requirement}. ${status}.`}
    >
      <View style={[s.badge, m.earned ? s.badgeEarned : s.badgeLocked]}>
        <Ionicons
          name={m.earned ? 'ribbon' : 'lock-closed-outline'}
          size={18}
          color={m.earned ? C.onDark : C.textMuted}
        />
      </View>
      <View style={s.rowBody}>
        <Text style={s.rowTitle}>{m.title}</Text>
        <Text style={s.rowReq}>{m.requirement}</Text>
        {!m.earned && m.progress && (
          <View style={s.track}>
            <View style={[s.fill, { width: `${progressRatio(m.progress) * 100}%` }]} />
          </View>
        )}
        <Text style={s.rowStatus}>{status}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root:      { flex: 1, backgroundColor: 'transparent' },
  container: { paddingTop: Platform.OS === 'ios' ? 60 : 44, gap: ui.space.l3 },
  header:    { flexDirection: 'row', alignItems: 'center', gap: ui.space.xs },
  headerBtn: { width: 40, height: 40, justifyContent: 'center' },
  title:     { fontSize: 26, fontWeight: '700', color: C.ink },

  // Who
  identity:    { alignItems: 'center', paddingVertical: ui.space.md },
  avatar: {
    width: 76, height: 76, borderRadius: 38, marginBottom: ui.space.xl,
    backgroundColor: C.inkStrong, alignItems: 'center', justifyContent: 'center',
  },
  avatarText:  { color: C.onDark, fontSize: 30, fontWeight: '700' },
  name:        { fontSize: 22, fontWeight: '700', color: C.ink, marginBottom: ui.space.xxs },
  email:       { ...ui.type.body, color: C.textMuted },
  memberSince: { ...ui.type.caption, color: C.textMuted, marginTop: ui.space.sm },

  // Loading / error
  loading:        { paddingVertical: 48, alignItems: 'center' },
  centerCard:     { alignItems: 'center', gap: ui.space.xl },
  errorText:      { ...ui.type.body, color: C.ink, textAlign: 'center' },
  outlineBtn: {
    paddingHorizontal: ui.space.l5, paddingVertical: ui.space.lg,
    borderRadius: ui.radius.lg, borderWidth: 1, borderColor: C.border,
  },
  outlineBtnText: { ...ui.type.button, color: C.ink },
  staleNote:      { ...ui.type.caption, color: C.textMuted, textAlign: 'center' },

  // Stats
  statsRow:  { flexDirection: 'row', gap: ui.space.lg },
  statCard:  { flex: 1, paddingVertical: ui.space.l3, paddingHorizontal: ui.space.md, alignItems: 'center' },
  statValue: { ...ui.type.stat, color: C.ink },
  statLabel: { ...ui.type.caption, color: C.textMuted, marginTop: ui.space.xxs, textAlign: 'center' },

  // Streak
  capsLabel:   { ...ui.type.capsLabel, color: C.textMuted },
  onDarkMuted: { color: C.onDarkMuted },
  streakCard:  { borderRadius: ui.radius.xxl },
  streakRow:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: ui.space.sm },
  streakValue: { fontSize: 30, fontWeight: '700', color: C.onDark },
  freezeRow:   { flexDirection: 'row', alignItems: 'center', gap: ui.space.xs, marginTop: ui.space.xl },
  freezeEmpty: { opacity: 0.45 },
  freezeText:  { ...ui.type.bodySm, color: C.onDarkMuted, marginLeft: ui.space.xs },
  freezeNote:  { ...ui.type.caption, color: C.onDarkMuted, marginTop: ui.space.sm },

  // Milestones
  sectionHead:  { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: ui.space.md, marginBottom: ui.space.lg },
  sectionCount: { ...ui.type.caption, fontWeight: '600', color: C.textMuted },
  emptyNote:    { ...ui.type.bodySm, color: C.textMuted, marginBottom: ui.space.lg },
  listCard:     { borderRadius: ui.radius.xl },
  divider:      { height: StyleSheet.hairlineWidth, backgroundColor: C.border, marginLeft: 68 },
  row:          { flexDirection: 'row', alignItems: 'flex-start', gap: ui.space.xl, paddingVertical: ui.space.xxl, paddingHorizontal: ui.space.l3 },
  // Dimmed, not hidden: the requirement shows what to aim for.
  rowLocked:    { opacity: 0.55 },
  badge:        { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  badgeEarned:  { backgroundColor: C.inkStrong },
  badgeLocked:  { borderWidth: 1, borderColor: C.borderStrong },
  rowBody:      { flex: 1, minWidth: 0 },
  rowTitle:     { ...ui.type.itemTitle, color: C.ink },
  rowReq:       { ...ui.type.bodySm, color: C.textMuted, marginTop: ui.space.xxs },
  track:        { height: 4, borderRadius: 2, backgroundColor: C.track, marginTop: ui.space.md, overflow: 'hidden' },
  fill:         { height: 4, borderRadius: 2, backgroundColor: C.inkStrong },
  rowStatus:    { ...ui.type.caption, color: C.textMuted, marginTop: ui.space.sm },
});
