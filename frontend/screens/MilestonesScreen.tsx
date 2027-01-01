// frontend/screens/MilestonesScreen.tsx
// Every milestone, in the server's order (docs/gamification.md §4). Locked ones
// show how far along they are; a tap opens what it takes.
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavProps } from '../App';
import BottomSheet from '../components/BottomSheet';
import { MessageCard } from '../components/PlanCard';
import { Badge, Card, GUTTER, ProgressBar, SubHeader, TAB_BAR_SPACE, Txt, Spinner, PullSpinner } from '../ui';
import { toDateStr } from '../store/sessions';
import { dayMonth } from '../utils/dates';
import { hLight } from '../utils/haptics';
import { progressRatio, progressShort, progressText, type Milestone } from '../utils/milestones';
import { useResponsive } from '../utils/responsive';
import { useMilestones } from '../utils/useMilestones';

const NOT_COUNTED = 'Not counted yet';

const dayOf = (iso: string) => dayMonth(toDateStr(new Date(iso)));

export default function MilestonesScreen({ nav }: { nav: NavProps }) {
  const { top } = useSafeAreaInsets();
  const { sidePadding } = useResponsive();
  const { milestones, load: loadMilestones } = useMilestones(nav.token);
  const [error,      setError]      = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // The last one opened stays while its sheet closes.
  const [shown, setShown] = useState<Milestone | null>(null);
  const [open,  setOpen]  = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      await loadMilestones();
    } catch (e: any) {
      if (e?.status === 401) { nav.signOut(); return; }
      setError(e?.message || "Couldn't load your milestones.");
    } finally {
      setRefreshing(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadMilestones]);

  useEffect(() => { load(); }, [load]);

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: sidePadding, paddingBottom: TAB_BAR_SPACE + (nav.hasLiveSession ? 60 : 0) }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor="transparent" />}
      >
        <PullSpinner on={refreshing} top={top} />
        <SubHeader
          inline
          title="Milestones"
          right={milestones && <Txt t="body14" tone="muted">{milestones.filter(m => m.earned).length} of {milestones.length}</Txt>}
          onBack={() => { if (nav.canGoBack) nav.goBack(); else nav.reset('Profile'); }}
          top={top}
        />

        <View style={styles.column}>
          {milestones ? (
            <>
              <Txt t="body14" tone="muted" style={styles.hint}>Tap one to see what it takes.</Txt>
              {/* Showing the last answer; this refresh failed. */}
              {error && <Txt t="small13" tone="danger">Couldn't refresh. Pull down to try again.</Txt>}
              <Card>
                <View style={styles.grid}>
                  {milestones.map(m => {
                    const status = m.earned
                      ? m.earnedAt ? dayOf(m.earnedAt) : 'Earned'
                      : m.progress ? progressShort(m.progress) : NOT_COUNTED;
                    return (
                      <Pressable
                        key={m.key}
                        onPress={() => { hLight(); setShown(m); setOpen(true); }}
                        accessibilityRole="button"
                        accessibilityLabel={`${m.title}. ${m.earned ? 'Earned' : 'Locked'}. ${m.requirement}. ${m.earned || !m.progress ? status : progressText(m.progress)}.`}
                        style={({ pressed }) => [styles.cell, pressed && { opacity: 0.7 }]}
                      >
                        <Badge id={m.key} earned={m.earned} size={74} />
                        <Txt t="small13" center style={styles.title}>{m.title}</Txt>
                        <Txt t="tiny12" tone="muted" center>{status}</Txt>
                      </Pressable>
                    );
                  })}
                </View>
              </Card>
            </>
          ) : error ? (
            <MessageCard onPress={load}>{`${error} Tap to try again.`}</MessageCard>
          ) : (
            <Spinner style={styles.loading} />
          )}
        </View>
      </ScrollView>

      <BottomSheet visible={open} onClose={() => setOpen(false)} title={shown?.title ?? ''}>
        {shown && <Detail m={shown} />}
      </BottomSheet>
    </View>
  );
}

function Detail({ m }: { m: Milestone }) {
  return (
    <>
      <View style={styles.what}>
        <Badge id={m.key} earned={m.earned} size={96} />
        <View style={styles.grow}>
          <Txt t="small13" tone="muted">{m.earned ? 'Earned' : 'Locked'}</Txt>
          <Txt t="head17" style={styles.requirement}>{m.requirement}</Txt>
          {m.earned && m.earnedAt && (
            <Txt t="body14" tone="muted" style={styles.on}>{`${dayOf(m.earnedAt)} ${new Date(m.earnedAt).getFullYear()}`}</Txt>
          )}
        </View>
      </View>
      {!m.earned && (m.progress ? (
        <View style={styles.progress}>
          <View style={styles.grow}><ProgressBar value={progressRatio(m.progress)} label={progressText(m.progress)} /></View>
          <Txt t="body14" tone="muted">{progressText(m.progress)}</Txt>
        </View>
      ) : (
        <Txt t="body14" tone="muted">{NOT_COUNTED}</Txt>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  screen:  { flex: 1 },
  grow:    { flex: 1, minWidth: 0 },
  column:  { paddingTop: 16, paddingHorizontal: GUTTER, gap: 14 },
  hint:    { lineHeight: 20, marginTop: -6 },
  loading: { paddingVertical: 48 },
  grid:    { flexDirection: 'row', flexWrap: 'wrap', paddingVertical: 6, paddingHorizontal: 4 },
  cell:    { width: '33.33%', alignItems: 'center', paddingTop: 10, paddingHorizontal: 2, paddingBottom: 11 },
  title:   { lineHeight: 17, marginTop: 5 },

  what:        { flexDirection: 'row', alignItems: 'center', gap: 16 },
  requirement: { lineHeight: 23 },
  on:          { marginTop: 2 },
  progress:    { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
