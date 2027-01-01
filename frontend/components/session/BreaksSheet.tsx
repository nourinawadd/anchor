// The Breaks sheet: None, Pomodoro (preset and rounds) or My own (planned and
// on-demand breaks, docs/custom-breaks.md). Changes apply at once.
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import BottomSheet from '../BottomSheet';
import { Button, Card, Icon, Pick, Section, Segmented, SettingRow, SmallRound, Switch, Txt, useUI } from '../../ui';
import Stepper from './Stepper';
import { hLight, hSelection } from '../../utils/haptics';
import {
  POMO_PRESETS, POMO_ROUNDS_MIN, POMO_ROUNDS_MAX, MAX_PLANNED_BREAKS, BREAK_LEN_MIN, BREAK_LEN_MAX,
  OD_MAX_BREAKS_LIMIT, OD_MAX_MINUTES_LIMIT, OD_MINUTES_STEP,
  type BreakKind, type OnDemand, type PlannedBreak, type PomoPreset,
} from '../../utils/sessionSetup';

const KINDS: { id: BreakKind; label: string }[] = [
  { id: 'none', label: 'None' }, { id: 'pomodoro', label: 'Pomodoro' }, { id: 'custom', label: 'My own' },
];

type Props = {
  visible: boolean;
  onClose: () => void;
  kind: BreakKind;
  onKind: (kind: BreakKind) => void;
  preset: PomoPreset;
  onPreset: (preset: PomoPreset) => void;
  rounds: number;
  onRounds: (rounds: number) => void;
  /** The session's length: a planned break must start before it ends. */
  sessionMinutes: number;
  planned: PlannedBreak[];
  onPlanned: (planned: PlannedBreak[]) => void;
  onDemand: OnDemand;
  onOnDemand: (onDemand: OnDemand) => void;
  /** null hides the switch (the mode blocks nothing). */
  unlockApps: boolean | null;
  onUnlockApps: (on: boolean) => void;
};

export default function BreaksSheet(p: Props) {
  return (
    <BottomSheet visible={p.visible} onClose={p.onClose} title="Breaks">
      <Segmented items={KINDS} value={p.kind} onChange={k => { hSelection(); p.onKind(k); }} />
      {p.kind === 'none' && <Txt t="body14" tone="muted">Focus from start to finish.</Txt>}
      {p.kind === 'pomodoro' && (
        <>
          <Section title="Focus and break">
            <View style={styles.presets}>
              {POMO_PRESETS.map(x => (
                <Pick
                  key={x.label}
                  label={x.label}
                  on={x.label === p.preset.label}
                  onPress={() => { hSelection(); p.onPreset(x); }}
                  style={styles.preset}
                />
              ))}
            </View>
          </Section>
          <Card>
            <Stepper
              first label="Rounds" small={`${p.preset.work * p.rounds} min of focus`}
              value={p.rounds} min={POMO_ROUNDS_MIN} max={POMO_ROUNDS_MAX} onChange={p.onRounds}
            />
          </Card>
        </>
      )}
      {p.kind === 'custom' && <CustomBreaks {...p} />}
      <Button label="Done" onPress={() => { hLight(); p.onClose(); }} />
    </BottomSheet>
  );
}

function CustomBreaks({
  visible, sessionMinutes, planned, onPlanned, onDemand, onOnDemand, unlockApps, onUnlockApps,
}: Props) {
  const c = useUI();
  const line = { borderTopWidth: 1, borderTopColor: c.hair };
  const [adding, setAdding] = useState(false);
  const [draftAfter,  setDraftAfter]  = useState(25);
  const [draftLength, setDraftLength] = useState(5);
  useEffect(() => { if (visible) setAdding(false); }, [visible]);

  // A planned break must start before the session ends: startAfter ≤ minutes − 1.
  const maxStart = Math.max(1, sessionMinutes - 1);
  const after    = Math.min(Math.max(1, draftAfter), maxStart);
  const taken    = planned.some(b => b.startAfter === after);
  const full     = planned.length >= MAX_PLANNED_BREAKS;
  const canAdd   = sessionMinutes >= 2 && !full && !taken;

  const add = () => {
    if (!canAdd) return;
    hLight();
    onPlanned([...planned, { startAfter: after, duration: draftLength }].sort((a, b) => a.startAfter - b.startAfter));
    setDraftAfter(after + 25);   // suggest the next one 25 min later (clamped to the session)
    setAdding(false);
  };

  return (
    <>
      <Card>
        {planned.map((b, i) => (
          <SettingRow
            key={b.startAfter}
            first={i === 0}
            icon="cup"
            label={`After ${b.startAfter} min, ${b.duration} min long`}
            small={b.startAfter >= sessionMinutes ? 'Starts after the session ends' : undefined}
            smallTone="danger"
            end={
              <View style={styles.remove}>
                <SmallRound
                  icon="x"
                  label={`Remove break after ${b.startAfter} minutes`}
                  onPress={() => { hLight(); onPlanned(planned.filter(x => x.startAfter !== b.startAfter)); }}
                />
              </View>
            }
          />
        ))}
        {full && (
          <View style={[styles.message, line]}>
            <Txt t="small13" tone="muted">Maximum of {MAX_PLANNED_BREAKS} planned breaks reached.</Txt>
          </View>
        )}
        {!full && adding && (
          <>
            <Stepper first={planned.length === 0} label="Start after" value={after} min={1} max={maxStart} step={5} unit="min" onChange={setDraftAfter} />
            <Stepper label="Length" value={draftLength} min={BREAK_LEN_MIN} max={BREAK_LEN_MAX} unit="min" onChange={setDraftLength} />
            {(taken || sessionMinutes < 2) && (
              <View style={[styles.message, line]}>
                {taken && <Txt t="small13" tone="danger">A break already starts at {after} min.</Txt>}
                {sessionMinutes < 2 && <Txt t="small13" tone="danger">Make the session at least 2 min to add breaks.</Txt>}
              </View>
            )}
          </>
        )}
        {!full && (
          <Pressable
            style={({ pressed }) => [styles.add, (adding || planned.length > 0) && line, { opacity: adding && !canAdd ? 0.45 : pressed ? 0.7 : 1 }]}
            onPress={adding ? add : () => { hLight(); setAdding(true); }}
            disabled={adding && !canAdd}
            accessibilityRole="button"
            accessibilityState={{ disabled: adding && !canAdd }}
          >
            <Icon name={adding ? 'check' : 'plus'} size={18} />
            <Txt t="body15">{adding ? 'Add break' : 'Add a break'}</Txt>
          </Pressable>
        )}
      </Card>

      <Card>
        <SettingRow
          first
          label="Extra breaks when I ask"
          small={onDemand.on
            ? `Up to ${onDemand.maxBreaks} break${onDemand.maxBreaks === 1 ? '' : 's'}, ${onDemand.maxMinutes} min in total`
            : 'Take a break whenever you ask for one.'}
          end={<Switch label="Extra breaks when I ask" on={onDemand.on} onChange={on => { hLight(); onOnDemand({ ...onDemand, on }); }} />}
        />
        {onDemand.on && (
          <>
            <Stepper
              label="Max breaks" value={onDemand.maxBreaks} min={1} max={OD_MAX_BREAKS_LIMIT}
              onChange={maxBreaks => onOnDemand({ ...onDemand, maxBreaks })}
            />
            <Stepper
              label="Max total" value={onDemand.maxMinutes} min={OD_MINUTES_STEP} max={OD_MAX_MINUTES_LIMIT}
              step={OD_MINUTES_STEP} unit="min"
              onChange={maxMinutes => onOnDemand({ ...onDemand, maxMinutes })}
            />
          </>
        )}
        {unlockApps !== null && (
          <SettingRow
            label="Unlock apps during breaks"
            end={<Switch label="Unlock apps during breaks" on={unlockApps} onChange={on => { hLight(); onUnlockApps(on); }} />}
          />
        )}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  presets: { flexDirection: 'row', gap: 8 },
  preset:  { flex: 1, paddingHorizontal: 4 },
  remove:  { marginRight: -10 },   // the circle is smaller than its touch target
  message: { gap: 4, paddingVertical: 10, paddingHorizontal: 16 },
  add:     { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 16 },
});
