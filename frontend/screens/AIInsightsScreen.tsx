// frontend/screens/AIInsightsScreen.tsx
// Screen 1 of the "AI Insights + Study" design: personalized insights from
// /api/ai/insights.
import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  StyleSheet,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HeaderLeft from '../components/HeaderLeft';
import Card from '../components/Card';
import PillBadge from '../components/PillBadge';
import AssistantChooserSheet, { type AssistantKind } from '../components/AssistantChooserSheet';
import FocusCoachSheet from '../components/FocusCoachSheet';
import { NavProps } from '../App';
import { apiFetch, cachedFetch, peekCached } from '../api/client';
import { ui } from '../constants/theme';
import { useResponsive } from '../utils/responsive';
import { toDateStr } from '../store/sessions';
import { addDays, shortDay } from '../utils/dates';
import { blockedAttemptsSupported } from '../utils/blocked';
import { GlassButton } from '../components/Glass';

const RECENT_COUNT = 5;    // sessions listed in "Sessions this is based on"
const BASIS_DAYS   = 30;   // the backend builds the insight from the last 30 days

type Insight = {
  bestProductiveHour: number;
  optimalDuration: number;
  distractionRisk: {
    score: number;
    level: 'low' | 'medium' | 'high';
    factors: string[];
  };
  insightText: string;
  generatedAt: string;
  // 'fallback' = rule-based estimate (no AI provider reachable).
  source?: 'llm' | 'fallback';
};

type InsightResponse = {
  insight: Insight | null;
  cached?: boolean;
  stale?: boolean;
  needsMoreData?: boolean;
  sessionCount?: number;
  sessionsNeeded?: number;
};

const sentenceCase = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

// "Updated just now / 25m ago / 4h ago / Jun 9".
const timeAgo = (iso: string) => {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1)   return 'just now';
  if (mins < 60)  return `${mins}m ago`;
  if (mins < 48 * 60) return `${Math.floor(mins / 60)}h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

export default function AIInsightsScreen({ nav }: { nav: NavProps }) {
  const { sidePadding } = useResponsive();
  // Last result shows at once (api/client cache); fetchInsight() refreshes it.
  const [cached] = useState(() => peekCached<InsightResponse | null>('/ai/insights', nav.token));
  const [insight, setInsight] = useState<Insight | null>(cached?.insight ?? null);
  const [loading, setLoading] = useState(cached === undefined);
  const [refreshing, setRefreshing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsMoreData, setNeedsMoreData] = useState(cached !== undefined && !cached?.insight);
  const [stale, setStale] = useState(Boolean(cached?.insight && cached.stale));
  const [sessionProgress, setSessionProgress] = useState<{ count: number; needed: number } | null>(
    cached && !cached.insight && cached.sessionCount != null
      ? { count: cached.sessionCount, needed: cached.sessionsNeeded ?? 3 } : null,
  );
  const [chooserOpen, setChooserOpen] = useState(false);
  const [coachOpen, setCoachOpen] = useState(false);

  // iOS can't present a sheet while another is still closing, so the next one
  // opens once the chooser has gone.
  const pickAssistant = (kind: AssistantKind) => {
    setChooserOpen(false);
    if (kind === 'coach') setTimeout(() => setCoachOpen(true), 350);
    else if (kind === 'assistant') nav.navigate('Assistant');
    else nav.navigate('Subjects');
  };

  const name    = nav.user.name !== 'User' ? nav.user.name : (nav.params.name ?? 'User');
  const initial = name.charAt(0).toUpperCase();

  const fetchInsight = useCallback(async () => {
    if (!nav.token) return;
    setError(null);
    setNeedsMoreData(false);
    try {
      const res = await cachedFetch<InsightResponse | null>('/ai/insights', nav.token);
      // A 204 (not enough data, no prior insight) comes back as an empty {} from
      // apiFetch, not null — so guard on the payload, not just the response.
      if (!res || !res.insight) {
        setNeedsMoreData(true);
        setSessionProgress(
          res?.sessionCount != null ? { count: res.sessionCount, needed: res.sessionsNeeded ?? 3 } : null,
        );
        setInsight(null);
      } else {
        setInsight(res.insight);
        setStale(Boolean(res.stale));
      }
    } catch (e: any) {
      if (e?.status === 401) {
        nav.signOut();
        return;
      }
      if (e?.status === 503) {
        setError('AI insights are not available right now.');
      } else if (e?.status === 502) {
        setError('The AI returned an unexpected response. Try regenerating.');
      } else {
        setError(e?.message || 'Failed to load insights');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [nav]);

  const regenerate = useCallback(async () => {
    if (!nav.token || generating) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await apiFetch<InsightResponse>('/ai/insights/generate', nav.token, {
        method: 'POST',
      });
      setInsight(res.insight);
      setStale(false);
      setNeedsMoreData(false);
    } catch (e: any) {
      if (e?.status === 401) {
        nav.signOut();
        return;
      }
      if (e?.status === 400) {
        setNeedsMoreData(true);
        setSessionProgress(
          e?.sessionCount != null ? { count: e.sessionCount, needed: e.sessionsNeeded ?? 3 } : null,
        );
      } else if (e?.status === 503) {
        setError('AI insights are not available right now.');
      } else {
        setError(e?.message || 'Failed to regenerate');
      }
    } finally {
      setGenerating(false);
    }
  }, [nav, generating]);

  useEffect(() => {
    fetchInsight();
  }, [fetchInsight]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchInsight();
  }, [fetchInsight]);

  const header = (
    <View style={styles.header}>
      <HeaderLeft nav={nav} style={styles.headerBtn} />
      <Text style={styles.headerTitle}>AI Insights</Text>
      <GlassButton style={styles.avatar} onPress={() => nav.navigate('Settings')} accessibilityLabel="Account and settings">
        <Text style={styles.avatarText}>{initial}</Text>
      </GlassButton>
    </View>
  );

  if (loading) {
    return (
      <View style={styles.screen}>
        {header}
        <View style={styles.loadingFill}>
          <ActivityIndicator size="large" color={ui.color.inkStrong} />
          <Text style={styles.loadingText}>Analyzing your sessions…</Text>
        </View>
      </View>
    );
  }

  // ── What the insight is based on (the user's own sessions, from nav.sessions) ──
  const today   = toDateStr(new Date());
  const ended   = nav.sessions.filter(s => s.status !== 'ACTIVE' && s.status !== 'PENDING');
  const recent  = ended.slice(0, RECENT_COUNT);   // GET /sessions is newest first
  const since   = addDays(today, -(BASIS_DAYS - 1));
  const basis   = ended.filter(s => s.completed && s.focusScore !== null && s.dateStr >= since);
  const avgScore = basis.length
    ? Math.round(basis.reduce((a, s) => a + (s.focusScore ?? 0), 0) / basis.length) : null;
  const withAttempts = basis.filter(s => typeof s.blockedAttempts === 'number');
  const attemptsPer = blockedAttemptsSupported() && withAttempts.length
    ? withAttempts.reduce((a, s) => a + (s.blockedAttempts ?? 0), 0) / withAttempts.length : null;
  const basisLine = basis.length === 0 ? null : [
    `Based on ${basis.length} session${basis.length === 1 ? '' : 's'} in the last ${BASIS_DAYS} days`,
    `average focus score ${avgScore}`,
    ...(attemptsPer !== null ? [`${attemptsPer.toFixed(1)} blocked attempts per session`] : []),
  ].join(' · ');
  const dayOf = (d: string) => d === today ? 'Today' : d === addDays(today, -1) ? 'Yesterday' : shortDay(d);

  const riskLevel = insight?.distractionRisk.level.toLowerCase();
  const riskLabel = riskLevel === 'low' ? 'LOW RISK' : riskLevel === 'medium' ? 'MEDIUM RISK' : 'HIGH RISK';
  const riskScore = insight ? Math.min(100, Math.max(0, insight.distractionRisk.score)) : 0;

  return (
    <View style={styles.screen}>
      {header}
      <ScrollView
        contentContainerStyle={[styles.container, { paddingHorizontal: ui.space.l3 + sidePadding }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={ui.color.inkStrong} />}
      >
        {/* ── Not enough data ─────────────────────────────────────────────── */}
        {needsMoreData && (
          <Card flat style={styles.centerCard} padding={ui.space.l6}>
            <View style={styles.emptyIcon}>
              <Ionicons name="sparkles-outline" size={24} color={ui.color.onDark} />
            </View>
            <Text style={styles.emptyTitle}>Not enough data yet</Text>
            <Text style={styles.emptyText}>
              {sessionProgress
                ? `You've completed ${sessionProgress.count} of ${sessionProgress.needed} sessions needed. Finish a few more and you'll get personalized insights about your productivity patterns.`
                : "Complete at least 3 focus sessions and you'll get personalized insights about your productivity patterns."}
            </Text>
            <GlassButton style={styles.primaryBtn} onPress={() => nav.navigate('CreateSession')}>
              <Text style={styles.primaryBtnText}>Start a session</Text>
            </GlassButton>
          </Card>
        )}

        {/* ── Error ──────────────────────────────────────────────────────── */}
        {error && !needsMoreData && (
          <Card flat style={styles.centerCard} padding={ui.space.l6}>
            <Ionicons name="cloud-offline-outline" size={30} color={ui.color.textMuted} />
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity style={[styles.outlineBtn, styles.outlineBtnCompact]} onPress={fetchInsight}>
              <Text style={styles.outlineBtnText}>Try again</Text>
            </TouchableOpacity>
          </Card>
        )}

        {/* ── Insight ────────────────────────────────────────────────────── */}
        {insight && !needsMoreData && (
          <>
            {stale && (
              <View style={styles.staleBanner}>
                <Ionicons name="time-outline" size={15} color={ui.color.due.icon} />
                <Text style={styles.staleText}>Based on older data — complete more sessions for a fresh analysis.</Text>
              </View>
            )}

            <Card flat dark style={styles.hero} padding={ui.space.l4}>
              <View style={styles.heroLabelRow}>
                <Ionicons name="sparkles" size={13} color={ui.color.accent} />
                <Text style={[styles.capsLabel, styles.heroLabel]}>YOUR AI INSIGHT</Text>
              </View>
              <Text style={styles.heroText}>{insight.insightText}</Text>
            </Card>

            <View style={styles.statsRow}>
              <Card flat style={styles.statCard} padding={0}>
                <Text style={styles.statValue}>{insight.optimalDuration} min</Text>
                <Text style={styles.statLabel}>Best session length</Text>
              </Card>
            </View>

            <Card flat style={styles.riskCard} padding={0}>
              <Text style={styles.capsLabel}>DISTRACTION RISK</Text>
              <View style={styles.riskHeader}>
                <PillBadge label={riskLabel} bg={ui.color.inkStrong} color={ui.color.onDark} caps />
                <Text style={styles.riskScore}>
                  {insight.distractionRisk.score}
                  <Text style={styles.riskScoreMax}>/100</Text>
                </Text>
              </View>
              <View style={styles.riskTrack}>
                <View style={[styles.riskFill, { width: `${riskScore}%` }]} />
              </View>
              {insight.distractionRisk.factors.length > 0 && (
                <Text style={styles.riskFactors}>
                  {insight.distractionRisk.factors.map(sentenceCase).join(' · ')}
                </Text>
              )}
            </Card>
            {basisLine && <Text style={styles.basisLine}>{basisLine}.</Text>}

            {recent.length > 0 && (
              <Card flat style={styles.riskCard} padding={0}>
                <Text style={styles.capsLabel}>SESSIONS THIS IS BASED ON</Text>
                {recent.map(s => (
                  <View key={s.id} style={styles.recentRow}>
                    <View style={styles.recentText}>
                      <Text style={styles.recentTitle} numberOfLines={1}>{s.title || 'Untitled'}</Text>
                      <Text style={styles.recentMeta}>{dayOf(s.dateStr)} · {s.duration} min</Text>
                    </View>
                    <Text style={[styles.recentScore, !s.completed && styles.recentStopped]}>
                      {s.completed ? (s.focusScore ?? '—') : s.strike ? 'strike' : 'stopped early'}
                    </Text>
                  </View>
                ))}
                <TouchableOpacity style={styles.recentLink} onPress={() => nav.navigate('History')} activeOpacity={0.7}>
                  <Text style={styles.recentLinkText}>All sessions in Calendar ›</Text>
                </TouchableOpacity>
              </Card>
            )}
          </>
        )}

        {insight && !needsMoreData && (
          <>
            <GlassButton
              style={[styles.primaryBtn, styles.regenerateBtn, generating && styles.btnDisabled]}
              onPress={regenerate}
              disabled={generating}
              activeOpacity={0.85}
            >
              {generating ? (
                <ActivityIndicator color={ui.color.onDark} />
              ) : (
                <>
                  <Ionicons name="refresh" size={17} color={ui.color.onDark} />
                  <Text style={styles.primaryBtnText}>Regenerate insights</Text>
                </>
              )}
            </GlassButton>
            <Text style={styles.timestamp}>
              {insight.source === 'fallback' ? 'Based on your data · ' : ''}Updated {timeAgo(insight.generatedAt)}
            </Text>
          </>
        )}
      </ScrollView>

      {/* Assistant chooser (Focus Coach / Subject Assistant). Sits above the
          session pill when a session is running. */}
      <GlassButton
        style={[styles.fab, nav.hasLiveSession && styles.fabRaised]}
        onPress={() => setChooserOpen(true)}
        activeOpacity={0.85}
        accessibilityLabel="Open assistant"
      >
        <Ionicons name="chatbubble-outline" size={25} color={ui.color.onDark} />
        <View style={styles.fabBadge} />
      </GlassButton>

      <AssistantChooserSheet
        visible={chooserOpen}
        onClose={() => setChooserOpen(false)}
        onPick={pickAssistant}
      />

      {/* The conversation stays while this screen is open; reopening continues it. */}
      <FocusCoachSheet visible={coachOpen} onClose={() => setCoachOpen(false)} token={nav.token} />
    </View>
  );
}

const C = ui.color;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },
  container:   { paddingTop: 0, paddingBottom: 120, gap: ui.space.xl },
  loadingFill: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { ...ui.type.bodySm, marginTop: ui.space.md, color: C.textMuted },

  // Header: back · centered title · avatar (64 tall, like the design)
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: ui.space.xl,
    paddingTop: Platform.OS === 'ios' ? 50 : 30,
    height: (Platform.OS === 'ios' ? 50 : 30) + 64,
    backgroundColor: C.ground,
  },
  headerBtn:   { width: ui.hit, height: ui.hit, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { ...ui.type.title, color: C.ink },
  avatar: {
    width: 36, height: 36, borderRadius: 18, marginRight: ui.space.xs,
    backgroundColor: C.inkStrong, alignItems: 'center', justifyContent: 'center',
  },
  avatarText:  { ...ui.type.itemTitle, color: C.onDark },

  capsLabel:   { ...ui.type.capsLabel, color: C.textMuted },

  // Hero
  hero:         { borderRadius: ui.radius.xxl },
  heroLabelRow: { flexDirection: 'row', alignItems: 'center', gap: ui.space.sm },
  heroLabel:    { color: C.onDarkMuted },
  heroText:     { ...ui.type.lead, color: C.onDark, marginTop: ui.space.lg },

  // Stats
  statsRow:  { flexDirection: 'row', gap: ui.space.xl },
  statCard:  { flex: 1, paddingVertical: ui.space.xxl, paddingHorizontal: ui.space.l3 },
  statValue: { ...ui.type.stat, color: C.ink },
  statLabel: { ...ui.type.caption, color: C.textMuted, marginTop: ui.space.xxs },

  // Distraction risk
  riskCard:     { paddingVertical: ui.space.xxl, paddingHorizontal: ui.space.l3 },
  riskHeader:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: ui.space.lg },
  riskScore:    { ...ui.type.stat, color: C.ink },
  riskScoreMax: { ...ui.type.caption, fontWeight: '500', color: C.textMuted },
  riskTrack:    { height: 6, borderRadius: 3, backgroundColor: C.track, marginTop: ui.space.lg, overflow: 'hidden' },
  riskFill:     { height: 6, borderRadius: 3, backgroundColor: C.inkStrong },
  riskFactors:  { ...ui.type.bodySm, color: C.textMuted, marginTop: ui.space.lg },
  basisLine:    { ...ui.type.caption, color: C.textMuted, marginTop: -ui.space.md, paddingHorizontal: ui.space.xs },

  // Sessions this is based on
  recentRow:      { flexDirection: 'row', alignItems: 'center', gap: ui.space.xl, paddingVertical: ui.space.lg, borderBottomWidth: 1, borderBottomColor: C.track },
  recentText:     { flex: 1, minWidth: 0 },
  recentTitle:    { ...ui.type.itemTitle, color: C.ink },
  recentMeta:     { ...ui.type.caption, color: C.textMuted, marginTop: 2 },
  recentScore:    { ...ui.type.itemTitle, color: C.ink },
  recentStopped:  { ...ui.type.caption, color: C.textMuted },
  recentLink:     { alignSelf: 'flex-end', marginTop: ui.space.lg },
  recentLinkText: { ...ui.type.buttonSm, color: C.ink },

  // Buttons
  outlineBtn: {
    height: ui.hit, borderRadius: ui.radius.lg, borderWidth: 1, borderColor: C.ink,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: ui.space.sm,
  },
  outlineBtnCompact: { alignSelf: 'stretch' },
  outlineBtnText:    { ...ui.type.buttonSm, color: C.ink },
  primaryBtn: {
    height: 52, borderRadius: ui.radius.xl, backgroundColor: C.inkStrong, alignSelf: 'stretch',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: ui.space.md,
  },
  primaryBtnText: { ...ui.type.button, color: C.onDark },
  regenerateBtn:  { marginTop: 0 },
  btnDisabled:    { opacity: 0.6 },
  timestamp:      { ...ui.type.caption, color: C.textMuted, textAlign: 'center', marginTop: -ui.space.xs },

  // Empty / error / stale
  centerCard:  { alignItems: 'center' },
  emptyIcon: {
    width: 52, height: 52, borderRadius: 26, backgroundColor: C.inkStrong,
    alignItems: 'center', justifyContent: 'center', marginBottom: ui.space.l3,
  },
  emptyTitle:  { ...ui.type.sheetTitle, color: C.ink, marginBottom: ui.space.xs },
  emptyText:   { ...ui.type.bodySm, color: C.textMuted, textAlign: 'center', marginBottom: ui.space.l5 },
  errorText:   { ...ui.type.bodySm, color: C.ink, textAlign: 'center', marginVertical: ui.space.l3 },
  staleBanner: {
    flexDirection: 'row', alignItems: 'center', gap: ui.space.md,
    backgroundColor: C.due.bg, borderColor: C.due.border, borderWidth: 1, borderRadius: ui.radius.lg,
    paddingVertical: ui.space.lg, paddingHorizontal: ui.space.xl,
  },
  staleText:   { ...ui.type.caption, flex: 1, color: C.due.text, lineHeight: 17 },

  // Floating assistant button
  fab: {
    position: 'absolute', right: ui.space.l5, bottom: ui.space.l7,
    width: 60, height: 60, borderRadius: 30, backgroundColor: C.inkStrong,
    alignItems: 'center', justifyContent: 'center',
    ...ui.shadow.fab,
  },
  fabRaised: { bottom: ui.space.l7 + 76 },
  fabBadge: {
    position: 'absolute', top: 6, right: 6, width: 14, height: 14, borderRadius: 7,
    backgroundColor: C.accent, borderWidth: 2, borderColor: C.inkStrong,
  },
});
