// frontend/screens/StudyHoursScreen.tsx
// "When can you study?": the hours the planner may use each day, plus daily
// limits (GET/PUT /planner/settings). Times are minutes from midnight; weekday
// 0 = Sunday.
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavProps } from '../App';
import BottomBar from '../components/BottomBar';
import BottomSheet from '../components/BottomSheet';
import { MessageCard } from '../components/PlanCard';
import { Button, Card, GUTTER, Icon, StepperRow, SubHeader, Switch, Txt, useUI } from '../ui';
import { useResponsive } from '../utils/responsive';
import { clockOfMinutes } from '../utils/clock';
import { formatMinutes } from '../utils/sessionSetup';
import { getPlannerSettings, savePlannerSettings, type PlannerSettings } from '../api/planner';
import { hLight, hSelection, hSuccess } from '../utils/haptics';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const TIME_STEP = 30;   // minutes, for a day's start / end

/** The planner's defaults (docs/planner-frontend.md §3.5): 16–22 on weekdays, 10–22 Friday and Saturday. */
const defaultRange = (weekday: number) =>
  weekday === 5 || weekday === 6 ? { start: 600, end: 1320 } : { start: 960, end: 1320 };

type Range = { start: number; end: number };
type Day = { on: boolean; range: Range };

/** Settings → one row per weekday (days without a window are off). */
function daysFrom(s: PlannerSettings): Day[] {
  const unsaved = s.windows.length === 0;
  return DAY_NAMES.map((_, wd) => {
    const mine = s.windows.filter(w => w.weekday === wd).sort((a, b) => a.start - b.start);
    if (unsaved) return { on: true, range: defaultRange(wd) };
    if (mine.length === 0) return { on: false, range: defaultRange(wd) };
    // One range per day in this screen: from the first start to the last end.
    return { on: true, range: { start: mine[0].start, end: mine[mine.length - 1].end } };
  });
}

const windowsFrom = (days: Day[]) =>
  days.flatMap((d, wd) => (d.on ? [{ weekday: wd, start: d.range.start, end: d.range.end }] : []));

export default function StudyHoursScreen({ nav }: { nav: NavProps }) {
  const c = useUI();
  const { top } = useSafeAreaInsets();
  const { sidePadding } = useResponsive();
  const [saved,  setSaved]  = useState<PlannerSettings | null>(null);
  const [days,   setDays]   = useState<Day[]>([]);
  const [limits, setLimits] = useState({ maxDailyMinutes: 240, sessionLength: 50, breakBetween: 10, noStudyAfter: 1380 });
  const [error,  setError]  = useState(false);
  const [saving, setSaving] = useState(false);
  const [editDay, setEditDay] = useState<number | null>(null);

  const load = () => {
    setError(false);
    getPlannerSettings(nav.token)
      .then(s => {
        setSaved(s);
        setDays(daysFrom(s));
        setLimits({ maxDailyMinutes: s.maxDailyMinutes, sessionLength: s.sessionLength, breakBetween: s.breakBetween, noStudyAfter: s.noStudyAfter });
      })
      .catch((e: any) => { if (e?.status === 401) nav.signOut(); else setError(true); });
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, []);

  const setDay = (wd: number, patch: Partial<Day>) =>
    setDays(ds => ds.map((d, i) => (i === wd ? { ...d, ...patch } : d)));

  const limitRows = [
    {
      key: 'maxDailyMinutes' as const, label: 'Max per day', value: formatMinutes(limits.maxDailyMinutes),
      less: () => Math.max(30, limits.maxDailyMinutes - 30), more: () => Math.min(960, limits.maxDailyMinutes + 30),
    },
    {
      key: 'sessionLength' as const, label: 'Session length', value: formatMinutes(limits.sessionLength),
      less: () => Math.max(15, limits.sessionLength - 5), more: () => Math.min(180, limits.sessionLength + 5),
    },
    {
      key: 'breakBetween' as const, label: 'Break between', value: formatMinutes(limits.breakBetween),
      less: () => Math.max(0, limits.breakBetween - 5), more: () => Math.min(60, limits.breakBetween + 5),
    },
    {
      key: 'noStudyAfter' as const, label: 'No study after', value: clockOfMinutes(limits.noStudyAfter),
      less: () => Math.max(60, limits.noStudyAfter - 60), more: () => Math.min(1440, limits.noStudyAfter + 60),
    },
  ];

  // Only the fields that changed (an account that never saved sends its windows too).
  const patch = useMemo(() => {
    if (!saved) return {};
    const p: Partial<PlannerSettings> = {};
    const win = windowsFrom(days);
    if (saved.windows.length === 0 || JSON.stringify(win) !== JSON.stringify(windowsFrom(daysFrom(saved)))) p.windows = win;
    (Object.keys(limits) as (keyof typeof limits)[]).forEach(k => { if (limits[k] !== saved[k]) p[k] = limits[k]; });
    return p;
  }, [saved, days, limits]);

  const noDays = days.length > 0 && days.every(d => !d.on);

  // Back to the screen it came from: Study or the Planner.
  const leave = () => { if (nav.canGoBack) nav.goBack(); else nav.reset('Study'); };

  const save = async () => {
    if (saving || noDays) return;
    if (Object.keys(patch).length === 0) { leave(); return; }
    hLight();
    setSaving(true);
    try {
      await savePlannerSettings(patch, nav.token);
      hSuccess();
      leave();
    } catch (e: any) {
      setSaving(false);
      if (e?.status === 401) { nav.signOut(); return; }
      Alert.alert("Couldn't save your study hours", e?.message || 'Please try again.');
    }
  };

  const edit = editDay !== null ? days[editDay] : null;
  const shiftEdit = (field: 'start' | 'end', dir: 1 | -1) => {
    if (editDay === null || !edit) return;
    hSelection();
    const r = { ...edit.range };
    r[field] = Math.min(1440, Math.max(0, r[field] + dir * TIME_STEP));
    if (r.end - r.start < TIME_STEP) return;   // keep at least 30 minutes
    setDay(editDay, { range: r });
  };

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: sidePadding, paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
        <SubHeader title="When can you study?" onBack={leave} top={top} />
        <View style={styles.column}>
          <Txt t="body14" tone="muted" style={styles.lead}>The planner only places sessions inside these hours.</Txt>

          {!saved && !error && <ActivityIndicator color={c.muted} style={styles.spinner} />}
          {error && <MessageCard onPress={load}>Couldn't load your study hours. Tap to try again.</MessageCard>}

          {saved && (
            <>
              <Card>
                {days.map((d, wd) => (
                  <View key={wd} style={[styles.day, wd > 0 && { borderTopWidth: 1, borderTopColor: c.hair }]}>
                    <Switch on={d.on} onChange={on => { hSelection(); setDay(wd, { on }); }} label={`Study on ${DAY_NAMES[wd]}`} />
                    <Pressable
                      style={({ pressed }) => [styles.hours, pressed && { opacity: 0.7 }]}
                      onPress={() => { hLight(); setEditDay(wd); }}
                      disabled={!d.on}
                      accessibilityRole="button"
                      accessibilityLabel={`${DAY_NAMES[wd]} hours`}
                      accessibilityValue={{ text: d.on ? `${clockOfMinutes(d.range.start)} – ${clockOfMinutes(d.range.end)}` : 'Off' }}
                      accessibilityHint={d.on ? 'Tap to change' : undefined}
                    >
                      <Txt t="body15" numberOfLines={1} style={styles.name}>{DAY_NAMES[wd]}</Txt>
                      <Txt t="body14" tone="muted" numberOfLines={1}>
                        {d.on ? `${clockOfMinutes(d.range.start)} – ${clockOfMinutes(d.range.end)}` : 'Off'}
                      </Txt>
                      {d.on ? <Icon name="next" size={16} /> : <View style={styles.noArrow} />}
                    </Pressable>
                  </View>
                ))}
              </Card>

              <Card>
                {limitRows.map((r, i) => (
                  <StepperRow
                    key={r.key}
                    first={i === 0}
                    label={r.label}
                    value={r.value}
                    onLess={() => { hSelection(); setLimits(l => ({ ...l, [r.key]: r.less() })); }}
                    onMore={() => { hSelection(); setLimits(l => ({ ...l, [r.key]: r.more() })); }}
                    canLess={r.less() !== limits[r.key]}
                    canMore={r.more() !== limits[r.key]}
                  />
                ))}
              </Card>

              {noDays && <Txt t="small13" tone="danger">Turn on at least one day so the planner has time to use.</Txt>}
            </>
          )}
        </View>
      </ScrollView>

      {saved && (
        <BottomBar>
          <Button label="Save study hours" onPress={save} busy={saving} disabled={noDays} />
        </BottomBar>
      )}

      <BottomSheet visible={edit !== null} onClose={() => setEditDay(null)} title={editDay !== null ? DAY_NAMES[editDay] : ''}>
        {edit && (
          <>
            <Card>
              <StepperRow
                first
                label="From"
                value={clockOfMinutes(edit.range.start)}
                onLess={() => shiftEdit('start', -1)}
                onMore={() => shiftEdit('start', 1)}
              />
              <StepperRow
                label="Until"
                value={clockOfMinutes(edit.range.end)}
                onLess={() => shiftEdit('end', -1)}
                onMore={() => shiftEdit('end', 1)}
              />
            </Card>
            <Button label="Done" onPress={() => setEditDay(null)} />
          </>
        )}
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  screen:  { flex: 1 },
  column:  { paddingTop: 6, paddingHorizontal: GUTTER, gap: 14 },
  lead:    { lineHeight: 20 },
  spinner: { paddingVertical: 24 },

  day:     { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 46, paddingHorizontal: 16 },
  hours:   { flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 14 },
  name:    { flex: 1, minWidth: 0 },
  noArrow: { width: 16 },
});
