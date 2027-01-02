// frontend/screens/PlannerScreen.tsx
// The Study Planner: the ACTIVE plan (GET /planner/plan), with its explanation
// and totals, the re-plan note, warnings, and the blocks by day with Start /
// Skip / Move.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavProps } from '../App';
import BottomSheet from '../components/BottomSheet';
import PlanCard, { MessageCard } from '../components/PlanCard';
import {
  Button, Card, GUTTER, LinkButton, Note, Pick, RoundButton, Row, Section, SmallButton, SmallRound, SubHeader, Tag, Txt,
  TAB_BAR_SPACE, type BadgeColor, type Star, Spinner, PullRefresh, PullSpinner,
} from '../ui';
import { useResponsive } from '../utils/responsive';
import { toDateStr } from '../store/sessions';
import { getActivePlan, peekActivePlan, skipBlock, moveBlock, replan, type PlanBlock, type StudyPlan } from '../api/planner';
import { addDays, shortDay, shortDayMonth } from '../utils/dates';
import { clockRange, clockText } from '../utils/clock';
import { formatMinutes } from '../utils/sessionSetup';
import { blocksByDay, blocksLeft, canStartBlock, minutesOf } from '../utils/plan';
import { blockSessionParams } from '../utils/planBlock';
import { hLight, hSelection, hSuccess } from '../utils/haptics';
import { useScreenEvents } from '../utils/screenEvents';

const MOVE_DAYS  = 5;                                         // today + the next 4 days
const MOVE_TIMES = ['16:00', '17:00', '18:00', '19:00', '20:00'];
// Night only, in the plan card. From design/layout/BarPlanner.txt.
const STARS: Star[] = [[130, 28, 1], [300, 96, 3], [223, 10, 1], [254, 15, 3]];

const STATUS_TAG: Partial<Record<PlanBlock['status'], { label: string; color?: BadgeColor }>> = {
  DONE:    { label: 'Done',    color: 'foam' },
  MISSED:  { label: 'Missed',  color: 'coral' },
  SKIPPED: { label: 'Skipped' },
};

const toMinute = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + (m || 0); };

export default function PlannerScreen({ nav }: { nav: NavProps }) {
  const { top } = useSafeAreaInsets();
  const { sidePadding } = useResponsive();
  const categories = nav.user.categories ?? [];

  // Last result shows at once (api/client cache); load() refreshes it.
  const [plan,       setPlan]       = useState<StudyPlan | null>(() => peekActivePlan(nav.token)?.plan ?? null);
  const [loaded,     setLoaded]     = useState(() => peekActivePlan(nav.token) !== undefined);
  const [error,      setError]      = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [bannerOff,  setBannerOff]  = useState(false);
  const [menuFor,    setMenuFor]    = useState<PlanBlock | null>(null);
  const [moveDay,    setMoveDay]    = useState<string | null>(null);
  const [moveTime,   setMoveTime]   = useState<string | null>(null);
  const [busy,       setBusy]       = useState(false);
  const [replanning, setReplanning] = useState(false);
  // "Plan saved" after approving in P4: only for a fresh timestamp, since params carry over.
  const [showToast,  setShowToast]  = useState(false);
  useEffect(() => {
    const t = Number(nav.params.planSaved);
    if (!Number.isFinite(t) || Date.now() - t >= 15_000) return;
    setShowToast(true);
    setBannerOff(false);   // a new plan: its own missed sessions count again
  }, [nav.params.planSaved]);
  useEffect(() => {
    if (!showToast) return;
    const id = setTimeout(() => setShowToast(false), 4000);
    return () => clearTimeout(id);
  }, [showToast]);

  const today = toDateStr(new Date());

  const load = useCallback(async () => {
    try {
      const res = await getActivePlan(nav.token);
      setPlan(res.plan);
      setError(false);
    } catch (e: any) {
      if (e?.status === 401) { nav.signOut(); return; }
      setError(true);
    } finally {
      setLoaded(true);
      setRefreshing(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nav.token]);

  useEffect(() => { load(); }, [load]);
  useScreenEvents({ onReturn: load });

  // ── Derived ──
  const blocks = plan?.blocks ?? [];
  const days   = useMemo(() => blocksByDay(plan?.blocks ?? []), [plan]);
  const left   = blocksLeft(blocks);
  const missed = blocks.filter(b => b.status === 'MISSED');
  const numbers = [
    { value: String(left.length), label: left.length === 1 ? 'session left' : 'sessions left' },
    { value: formatMinutes(minutesOf(left)), label: 'still to study' },
    { value: String(blocks.filter(b => b.status === 'DONE').length), label: 'done' },
  ];

  const dayLabel = (d: string) => {
    const prefix = d === today ? 'Today, ' : d === addDays(today, 1) ? 'Tomorrow, ' : d === addDays(today, -1) ? 'Yesterday, ' : '';
    return prefix + shortDayMonth(d);
  };
  const courseName = (id: string) => categories.find(x => x.id === id)?.name ?? 'Study';

  // ── Actions ──
  const startBlock = (b: PlanBlock) => {
    hLight();
    nav.navigate('CreateSession', blockSessionParams(b));
  };

  // Banner → a re-plan draft (done and moved blocks stay) → preview (P4).
  const seeUpdatedPlan = async () => {
    if (replanning) return;
    hLight();
    setReplanning(true);
    try {
      await replan(nav.token);
      nav.navigate('PlanPreview');
    } catch (e: any) {
      if (e?.status === 401) { nav.signOut(); return; }
      Alert.alert("Couldn't update your plan", e?.status === 429 ? 'Slow down — try again in a minute.' : (e?.message || 'Please try again.'));
    } finally {
      setReplanning(false);
    }
  };

  const openMenu = (b: PlanBlock) => { hLight(); setMoveDay(null); setMoveTime(null); setMenuFor(b); };

  const editFailed = (e: any) => {
    if (e?.status === 401) { nav.signOut(); return; }
    Alert.alert("Couldn't change that session", e?.message || 'Please try again.');
  };

  const doSkip = async () => {
    if (!menuFor || busy) return;
    setBusy(true);
    try {
      setPlan((await skipBlock(menuFor.id, nav.token)).plan);
      hSuccess();
      setMenuFor(null);
    } catch (e) { editFailed(e); }
    finally { setBusy(false); }
  };

  const doMove = async () => {
    if (!menuFor || !moveDay || !moveTime || busy) return;
    setBusy(true);
    try {
      setPlan((await moveBlock(menuFor.id, moveDay, toMinute(moveTime), nav.token)).plan);
      hSuccess();
      setMenuFor(null);
    } catch (e) { editFailed(e); }   // 400 explains: in the past, after the deadline, overlaps
    finally { setBusy(false); }
  };

  // ── Rows ──
  const renderBlock = (b: PlanBlock, i: number) => {
    const tag     = STATUS_TAG[b.status];
    const canEdit = b.status === 'PLANNED' || b.status === 'MISSED';
    const live    = b.status === 'IN_PROGRESS';
    return (
      <Row
        key={b.id}
        first={i === 0}
        icon="clock"
        title={b.taskTitle ?? 'Study'}
        detail={[clockText(b.startTime), formatMinutes(b.durationMinutes), courseName(b.categoryId), b.kind === 'REVIEW' && 'review'].filter(Boolean).join(', ')}
        under={b.locked && b.status === 'PLANNED' ? <Tag label="Moved" color="sea" /> : undefined}
        end={<>
          {canStartBlock(b, today) && (
            <SmallButton icon="play" label="Start" onPress={() => startBlock(b)} accessibilityLabel={`Start ${b.taskTitle ?? 'study block'}`} />
          )}
          {live && (nav.hasLiveSession
            ? <SmallButton kind="secondary" label="Open" onPress={() => nav.navigate('ActiveSession')} accessibilityLabel="Open the running session" />
            : <Tag label="In progress" color="foam" />)}
          {tag && <Tag label={tag.label} color={tag.color} />}
          {canEdit && <SmallRound icon="dots" label={`More options for ${b.taskTitle ?? 'this session'}`} onPress={() => openMenu(b)} />}
        </>}
      />
    );
  };

  const moveDays = Array.from({ length: MOVE_DAYS }, (_, i) => addDays(today, i));

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: sidePadding, paddingBottom: TAB_BAR_SPACE + (nav.hasLiveSession ? 60 : 0) }}
        showsVerticalScrollIndicator={false}
        refreshControl={<PullRefresh refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
      >
        <PullSpinner on={refreshing} top={top} />
        <SubHeader
          big
          title="Study Planner"
          onBack={() => { if (nav.canGoBack) nav.goBack(); else nav.reset('Study'); }}
          right={<RoundButton icon="clock" label="Study hours" onPress={() => { hLight(); nav.navigate('StudyHours'); }} />}
          top={top}
        />

        <View style={styles.column}>
          <Button kind="secondary" icon="plus" label="Plan my study" onPress={() => { hLight(); nav.navigate('PlanInput'); }} />

          {!loaded && <Spinner style={styles.spinner} />}

          {error && <MessageCard onPress={load}>Couldn't load your plan. Tap to try again.</MessageCard>}

          {loaded && !error && !plan && (
            <PlanCard title="No study plan yet" text="Tell Anchor what's coming up and it plans your week." stars={STARS} />
          )}

          {plan && (
            <>
              {showToast && <Note icon="check">Plan saved. Your new sessions are below.</Note>}

              {plan.replanSuggested && !bannerOff && (
                <Note icon="redo" tone="sea">
                  <Txt t="strong14">
                    {missed.length > 0
                      ? `You missed ${missed.length} session${missed.length === 1 ? '' : 's'}.`
                      : 'Your plan is out of date.'}
                  </Txt>
                  <Txt t="small13">Want an updated plan? Done and moved sessions stay where they are.</Txt>
                  <View style={styles.replan}>
                    <SmallButton kind="primary" label="See updated plan" onPress={seeUpdatedPlan} busy={replanning} />
                    <LinkButton label="Not now" onPress={() => { hSelection(); setBannerOff(true); }} />
                  </View>
                </Note>
              )}

              <PlanCard
                label="Your plan"
                source={plan.explanationSource === 'fallback' ? 'Based on your data' : undefined}
                text={plan.explanation}
                numbers={numbers}
                stars={STARS}
              />

              {plan.warnings.map((w, i) => <Note key={i} icon="alert" tone="coral">{w.message}</Note>)}

              {days.map(d => (
                <Section key={d.day} title={dayLabel(d.day)}>
                  <Card>{d.blocks.map(renderBlock)}</Card>
                </Section>
              ))}

              {days.length === 0 && <MessageCard>This plan has no sessions left.</MessageCard>}
            </>
          )}
        </View>
      </ScrollView>

      {/* Skip / move a block */}
      <BottomSheet visible={!!menuFor} onClose={() => setMenuFor(null)} title={menuFor?.taskTitle ?? 'Study session'}>
        {menuFor && (
          <>
            <Txt t="small13" tone="muted">
              {shortDay(menuFor.dateStr)}, {clockRange(menuFor.startTime, menuFor.endTime)}, {courseName(menuFor.categoryId)}
            </Txt>
            <Section title="Move to" foot="A moved session stays put when the plan is updated.">
              <View style={styles.picks}>
                {moveDays.map(d => (
                  <Pick key={d} label={d === today ? 'Today' : shortDay(d)} on={moveDay === d} onPress={() => { hSelection(); setMoveDay(d); }} />
                ))}
              </View>
              <View style={styles.picks}>
                {MOVE_TIMES.map(t => (
                  <Pick key={t} label={clockText(t)} on={moveTime === t} onPress={() => { hSelection(); setMoveTime(t); }} />
                ))}
              </View>
            </Section>
            <View style={styles.pair}>
              <Button kind="secondary" label="Skip this one" onPress={doSkip} disabled={busy} style={styles.half} />
              <Button label="Move" onPress={doMove} busy={busy} disabled={!moveDay || !moveTime} style={styles.half} />
            </View>
          </>
        )}
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  screen:  { flex: 1 },
  column:  { paddingTop: 16, paddingHorizontal: GUTTER, gap: 20 },
  spinner: { paddingVertical: 24 },
  replan:  { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 16, rowGap: 8, minHeight: 44, marginTop: 6 },
  picks:   { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pair:    { flexDirection: 'row', gap: 12 },
  half:    { flex: 1, paddingHorizontal: 8 },
});
