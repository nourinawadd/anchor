// frontend/screens/AIInsightsScreen.tsx
// Screen 1 of the "AI Insights + Study" design: personalized insights from
// /api/ai/insights.
import React, { useState, useEffect, useCallback } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AssistantButton from '../components/AssistantButton';
import { MessageCard } from '../components/PlanCard';
import { NavProps } from '../App';
import { apiFetch, cachedFetch, peekCached } from '../api/client';
import {
  Button, Card, GUTTER, LinkButton, Note, OctoThinking, ProgressBar, Section, SubHeader, TAB_BAR_SPACE, Tag, Txt, useUI,
  type BadgeColor, Spinner, PullRefresh, PullSpinner,
} from '../ui';
import { useResponsive } from '../utils/responsive';
import { toDateStr } from '../store/sessions';
import { addDays, dayMonth, shortDay } from '../utils/dates';
import { useScreenEvents } from '../utils/screenEvents';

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

const RISK: Record<string, { label: string; color: BadgeColor }> = {
  low: { label: 'Low risk', color: 'foam' }, medium: { label: 'Medium risk', color: 'urchin' }, high: { label: 'High risk', color: 'coral' },
};

/** "Late evening sessions, long gaps between sessions" */
const sentence = (parts: string[]) => {
  const all = parts.map(p => p.charAt(0).toLowerCase() + p.slice(1)).join(', ');
  return all.charAt(0).toUpperCase() + all.slice(1);
};

// "Updated just now / 25 min ago / 4 h ago / 9 Jun".
const timeAgo = (iso: string) => {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1)   return 'just now';
  if (mins < 60)  return `${mins} min ago`;
  if (mins < 48 * 60) return `${Math.floor(mins / 60)} h ago`;
  return dayMonth(toDateStr(new Date(iso)));
};

export default function AIInsightsScreen({ nav }: { nav: NavProps }) {
  const c = useUI();
  const { top } = useSafeAreaInsets();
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
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nav.token]);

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
  useScreenEvents({ onReturn: fetchInsight });

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchInsight();
  }, [fetchInsight]);

  // ── What the insight is based on (the user's own sessions, from nav.sessions) ──
  const today   = toDateStr(new Date());
  const ended   = nav.sessions.filter(s => s.status !== 'ACTIVE' && s.status !== 'PENDING');
  const recent  = ended.slice(0, RECENT_COUNT);   // GET /sessions is newest first
  const since   = addDays(today, -(BASIS_DAYS - 1));
  const basis   = ended.filter(s => s.completed && s.focusScore !== null && s.dateStr >= since);
  const basisLine = basis.length === 0 ? null
    : `Based on ${basis.length} session${basis.length === 1 ? '' : 's'} in the last ${BASIS_DAYS} days.`;
  const dayOf = (d: string) => d === today ? 'Today' : d === addDays(today, -1) ? 'Yesterday' : shortDay(d);

  const risk = RISK[insight?.distractionRisk.level.toLowerCase() ?? ''] ?? RISK.high;
  const riskScore = insight ? Math.min(100, Math.max(0, insight.distractionRisk.score)) : 0;

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: sidePadding, paddingBottom: TAB_BAR_SPACE + (nav.hasLiveSession ? 60 : 0) }}
        showsVerticalScrollIndicator={false}
        refreshControl={<PullRefresh refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <PullSpinner on={refreshing} top={top} />
        <SubHeader big title="AI Insights" onBack={() => { if (nav.canGoBack) nav.goBack(); else nav.reset('Profile'); }} top={top} />

        <View style={styles.column}>
          {loading ? (
            <View style={styles.loading}>
              <Spinner />
              <Txt t="small13" tone="muted">Analyzing your sessions…</Txt>
            </View>
          ) : needsMoreData ? (
            <Card style={styles.empty}>
              <Txt t="head17" center>Not enough data yet</Txt>
              <Txt t="body14" tone="muted" center>
                {sessionProgress
                  ? `You've completed ${sessionProgress.count} of ${sessionProgress.needed} sessions needed. Finish a few more and you'll get personalized insights about your productivity patterns.`
                  : "Complete at least 3 focus sessions and you'll get personalized insights about your productivity patterns."}
              </Txt>
              <Button label="Start a session" onPress={() => nav.navigate('CreateSession')} style={styles.emptyButton} />
            </Card>
          ) : insight ? (
            <>
              {stale && <Note icon="clock">Based on older data. Complete more sessions for a fresh analysis.</Note>}

              <Card style={styles.insight}>
                <View style={styles.octopus}><OctoThinking size={92} /></View>
                <Txt t="label13">Your AI insight</Txt>
                <Txt t="number18" style={styles.insightText}>{insight.insightText}</Txt>
              </Card>

              <Card style={styles.length}>
                <Txt t="body15" style={styles.grow}>Best session length</Txt>
                <Txt t="head21">{insight.optimalDuration} min</Txt>
              </Card>

              <Card style={styles.risk}>
                <View style={styles.riskHead}>
                  <Txt t="label13">Distraction risk</Txt>
                  <Tag label={risk.label} color={risk.color} />
                </View>
                <View style={styles.score}>
                  <Txt t="title30">{insight.distractionRisk.score}</Txt>
                  <Txt t="small13" tone="muted">of 100</Txt>
                </View>
                <ProgressBar value={riskScore / 100} label="Distraction risk" />
                {insight.distractionRisk.factors.length > 0 && (
                  <Txt t="small13" tone="muted">{sentence(insight.distractionRisk.factors)}</Txt>
                )}
              </Card>

              {basisLine && <Txt t="tiny12" tone="muted">{basisLine}</Txt>}

              {recent.length > 0 && (
                <Section title="Sessions this is based on" end={<LinkButton label="All sessions" onPress={() => nav.navigate('History')} />}>
                  <Card>
                    {recent.map((s, i) => (
                      <View key={s.id} accessible style={[styles.session, i > 0 && { borderTopWidth: 1, borderTopColor: c.hair }]}>
                        <View style={styles.grow}>
                          <Txt t="body15" numberOfLines={1}>{s.title || 'Untitled'}</Txt>
                          <Txt t="small13" tone="muted">{dayOf(s.dateStr)}, {s.duration} min</Txt>
                        </View>
                        <Txt t="body15" tone={s.completed ? 'ink' : 'muted'}>
                          {s.completed ? (s.focusScore ?? '—') : s.strike ? 'strike' : 'stopped early'}
                        </Txt>
                      </View>
                    ))}
                  </Card>
                </Section>
              )}

              {/* The octopus sits at the right. */}
              <View style={styles.again}>
                {error && <Txt t="small13" tone="danger">{error}</Txt>}
                <Button kind="secondary" icon="redo" label="Regenerate insights" onPress={regenerate} busy={generating} />
                <Txt t="tiny12" tone="muted" center>
                  {insight.source === 'fallback' ? 'Based on your data. ' : ''}Updated {timeAgo(insight.generatedAt)}
                </Txt>
              </View>
            </>
          ) : error ? (
            <MessageCard onPress={() => { setLoading(true); fetchInsight(); }}>{`${error.replace(/\.?$/, '.')} Tap to try again.`}</MessageCard>
          ) : null}
        </View>
      </ScrollView>

      <AssistantButton nav={nav} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen:  { flex: 1 },
  grow:    { flex: 1, minWidth: 0 },
  column:  { paddingTop: 16, paddingHorizontal: GUTTER, gap: 14 },
  loading: { alignItems: 'center', gap: 10, paddingVertical: 48 },
  empty:       { padding: 20, gap: 6 },
  emptyButton: { marginTop: 10 },

  insight:     { minHeight: 110, paddingTop: 16, paddingHorizontal: 16, paddingBottom: 18 },
  octopus:     { position: 'absolute', right: 8, top: 8 },
  insightText: { fontSize: 17, lineHeight: 25, marginTop: 8, marginRight: 92 },

  length:   { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, paddingHorizontal: 16 },
  risk:     { paddingTop: 14, paddingHorizontal: 16, paddingBottom: 16, gap: 10 },
  riskHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  score:    { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  session:  { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 8, paddingHorizontal: 16 },
  again:    { gap: 8, paddingRight: 96 },
});
