// The Breaks sheet: None, Pomodoro (preset and rounds) or My own (planned and
// on-demand breaks, docs/custom-breaks.md). Changes apply at once.
import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import BottomSheet from '../BottomSheet';
import { ChipRow, SettingsSection, SheetFieldLabel, SheetSubtitle, SwitchRow } from '../SettingsList';
import { GlassButton } from '../Glass';
import Stepper from './Stepper';
import { colors, spacing, radii, fontSize, ui } from '../../constants/theme';
import { hLight } from '../../utils/haptics';
import {
  POMO_PRESETS, POMO_ROUNDS_MIN, POMO_ROUNDS_MAX, MAX_PLANNED_BREAKS, BREAK_LEN_MIN, BREAK_LEN_MAX,
  OD_MAX_BREAKS_LIMIT, OD_MAX_MINUTES_LIMIT, OD_MINUTES_STEP,
  type BreakKind, type OnDemand, type PlannedBreak, type PomoPreset,
} from '../../utils/sessionSetup';

const KINDS: BreakKind[] = ['none', 'pomodoro', 'custom'];
const KIND_LABEL: Record<BreakKind, string> = { none: 'None', pomodoro: 'Pomodoro', custom: 'My own' };
const ROUNDS = Array.from({ length: POMO_ROUNDS_MAX - POMO_ROUNDS_MIN + 1 }, (_, i) => POMO_ROUNDS_MIN + i);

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
      <ChipRow options={KINDS} active={p.kind} onSelect={p.onKind} labelOf={k => KIND_LABEL[k]} />
      {p.kind === 'none' && <SheetSubtitle>Focus from start to finish.</SheetSubtitle>}
      {p.kind === 'pomodoro' && (
        <>
          <SheetFieldLabel>Focus / break (min)</SheetFieldLabel>
          <ChipRow
            options={POMO_PRESETS.map(x => x.label)}
            active={p.preset.label}
            onSelect={label => p.onPreset(POMO_PRESETS.find(x => x.label === label)!)}
          />
          <SheetFieldLabel>Rounds</SheetFieldLabel>
          <ChipRow options={ROUNDS} active={p.rounds} onSelect={p.onRounds} />
          <Text style={styles.note}>{p.preset.work * p.rounds} min of focus in total.</Text>
        </>
      )}
      {p.kind === 'custom' && <CustomBreaks {...p} />}
    </BottomSheet>
  );
}

function CustomBreaks({
  visible, sessionMinutes, planned, onPlanned, onDemand, onOnDemand, unlockApps, onUnlockApps,
}: Props) {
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
      <SheetFieldLabel>Planned breaks</SheetFieldLabel>
      <Text style={styles.note}>Start times count minutes of focus.</Text>
      {planned.map((b, i) => (
        <View key={b.startAfter} style={styles.breakRow}>
          <View style={styles.index}>
            <Text style={styles.indexText}>{i + 1}</Text>
          </View>
          <View style={styles.flex}>
            <Text style={styles.breakText}>After {b.startAfter} min, {b.duration} min long</Text>
            {b.startAfter >= sessionMinutes && <Text style={styles.error}>Starts after the session ends</Text>}
          </View>
          <TouchableOpacity
            onPress={() => { hLight(); onPlanned(planned.filter(x => x.startAfter !== b.startAfter)); }}
            hitSlop={8}
            accessibilityLabel={`Remove break after ${b.startAfter} minutes`}
          >
            <Ionicons name="close-circle" size={22} color={colors.muted} />
          </TouchableOpacity>
        </View>
      ))}

      {full && <Text style={styles.note}>Maximum of {MAX_PLANNED_BREAKS} planned breaks reached.</Text>}
      {!full && adding && (
        <View style={styles.steppers}>
          <Stepper label="Start after" value={after} min={1} max={maxStart} step={5} unit="min" onChange={setDraftAfter} />
          <Stepper label="Length" value={draftLength} min={BREAK_LEN_MIN} max={BREAK_LEN_MAX} unit="min" onChange={setDraftLength} />
          {taken && <Text style={styles.error}>A break already starts at {after} min.</Text>}
          {sessionMinutes < 2 && <Text style={styles.error}>Make the session at least 2 min to add breaks.</Text>}
        </View>
      )}
      {!full && (
        <GlassButton
          style={[styles.addBtn, adding && !canAdd && styles.addBtnDisabled]}
          onPress={adding ? add : () => { hLight(); setAdding(true); }}
          disabled={adding && !canAdd}
          activeOpacity={0.8}
        >
          <Text style={styles.addBtnText}>{adding ? 'Add break' : 'Add a break'}</Text>
        </GlassButton>
      )}

      <SettingsSection
        footnote={onDemand.on
          ? `Up to ${onDemand.maxBreaks} break${onDemand.maxBreaks === 1 ? '' : 's'}, ${onDemand.maxMinutes} min in total.`
          : 'Take a break whenever you ask for one.'}
      >
        <SwitchRow label="On-demand breaks" value={onDemand.on} onChange={on => onOnDemand({ ...onDemand, on })} />
      </SettingsSection>
      {onDemand.on && (
        <View style={styles.steppers}>
          <Stepper
            label="Max breaks" value={onDemand.maxBreaks} min={1} max={OD_MAX_BREAKS_LIMIT}
            onChange={maxBreaks => onOnDemand({ ...onDemand, maxBreaks })}
          />
          <Stepper
            label="Max total" value={onDemand.maxMinutes} min={OD_MINUTES_STEP} max={OD_MAX_MINUTES_LIMIT}
            step={OD_MINUTES_STEP} unit="min"
            onChange={maxMinutes => onOnDemand({ ...onDemand, maxMinutes })}
          />
        </View>
      )}

      {unlockApps !== null && (
        <SettingsSection
          footnote={unlockApps ? 'Blocked apps open up while you’re on a break.' : 'Apps stay blocked during breaks.'}
        >
          <SwitchRow label="Unlock apps during breaks" value={unlockApps} onChange={onUnlockApps} />
        </SettingsSection>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  flex:     { flex: 1 },
  note:     { ...ui.type.bodySm, color: ui.color.textMuted },
  error:    { fontSize: fontSize.sm, color: colors.danger, marginTop: spacing.xxs },
  steppers: { gap: spacing.sm },
  breakRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    backgroundColor: colors.border, borderRadius: radii.md,
    paddingVertical: spacing.sm, paddingHorizontal: spacing.md,
  },
  index: {
    width: 24, height: 24, borderRadius: radii.md, backgroundColor: colors.ink,
    alignItems: 'center', justifyContent: 'center',
  },
  indexText: { fontSize: fontSize.xs, fontWeight: '700', color: colors.white },
  breakText: { fontSize: fontSize.md, fontWeight: '600', color: colors.ink },
  addBtn:    { backgroundColor: colors.ink, borderRadius: radii.md, paddingVertical: spacing.md, alignItems: 'center' },
  addBtnDisabled: { opacity: 0.6 },
  addBtnText: { color: colors.white, fontSize: fontSize.md, fontWeight: '600' },
});
