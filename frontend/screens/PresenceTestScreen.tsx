// frontend/screens/PresenceTestScreen.tsx
// Lock detection test (development builds only, opened from Settings →
// Developer). Lists the last 20 absences the recorder saw, newest first, with
// the result: stayed, locked, left or unknown. See docs/focus-modes.md
// ("Lock detection") and the checklist in TESTING.md.
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Platform, AppState } from 'react-native';
import HeaderLeft from '../components/HeaderLeft';
import { SettingsSection, SettingsRow, SwitchRow } from '../components/SettingsList';
import { NavProps } from '../App';
import { ui } from '../constants/theme';
import { useResponsive } from '../utils/responsive';
import { getFacts } from 'anchor-app-presence';
import {
  readPresenceLog, clearPresenceLog, isPresenceRecording, setPresenceRecording,
  onPresenceLogChange, PRESENCE_LOG_LIMIT, type PresenceLogEntry,
} from '../utils/presenceRecorder';
import { TRUST_LOCK_WITHOUT_PASSCODE, type PresenceResult } from '../utils/presence';

const C = ui.color;

const RESULT_STYLE: Record<PresenceResult, { bg: string; text: string }> = {
  stayed:  C.neutral,
  locked:  C.success,
  left:    { bg: C.danger.bg, text: C.danger.text },
  unknown: { bg: C.due.bg, text: C.due.text },
};

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const dur = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
};

/**
 * When each signal came, in seconds after Anchor stopped being active ('—' =
 * none for this absence). For checking results against what really happened.
 */
function signalLine(e: PresenceLogEntry): string {
  const f = e.facts;
  const t0 = e.startedAtMs;
  const rel = (ms: number | null | undefined) =>
    ms != null && ms >= t0 - 3_000 ? `+${(Math.round((ms - t0) / 100) / 10).toFixed(1)} s` : '—';
  const lateLock = f.lockAtMs != null && f.lockEarliestAtMs != null && f.lockEarliestAtMs < f.lockAtMs - 1_000;
  return [
    `bg ${rel(f.backgroundAtMs)}`,
    `lock ${rel(f.lockAtMs)}${lateLock ? ` (late, from ${rel(f.lockEarliestAtMs)})` : ''}`,
    `public lock ${rel(f.dataLockAtMs)}`,
    `watched to ${rel(f.observedUntilMs)}`,
    `closed ${rel(f.terminatedAtMs)}`,
  ].join(' · ');
}

export default function PresenceTestScreen({ nav }: { nav: NavProps }) {
  const { sidePadding } = useResponsive();
  const [recording, setRecording] = useState(false);
  const [log, setLog] = useState<PresenceLogEntry[]>([]);
  const [facts, setFacts] = useState(() => getFacts());

  const reload = useCallback(() => {
    readPresenceLog().then(setLog);
    setFacts(getFacts());
  }, []);

  useEffect(() => {
    isPresenceRecording().then(setRecording);
    reload();
    const off = onPresenceLogChange(reload);
    const sub = AppState.addEventListener('change', st => { if (st === 'active') reload(); });
    return () => { off(); sub.remove(); };
  }, [reload]);

  const toggle = (on: boolean) => {
    setRecording(on);
    setPresenceRecording(on).then(() => setTimeout(reload, 300));
  };

  const passcode = facts.passcodeSet === true ? 'Set' : facts.passcodeSet === false ? 'None' : 'Unknown';

  return (
    <View style={s.root}>
      <ScrollView
        contentContainerStyle={[s.container, { paddingHorizontal: ui.space.l3 + sidePadding }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={s.header}>
          <HeaderLeft nav={nav} style={s.headerBtn} size={24} />
          <Text style={s.title}>Lock detection</Text>
        </View>

        <SettingsSection
          footnote="While on, each time you leave Anchor is recorded and classified when you come back (or at the next launch if Anchor was closed). It survives restarts. Not connected to sessions."
        >
          <SwitchRow label="Record" value={recording} onChange={toggle} />
        </SettingsSection>

        <SettingsSection label="THIS DEVICE">
          <SettingsRow label="Native module" value={facts.nativeReady ? 'Loaded' : 'Missing (rebuild)'} />
          <SettingsRow label="Lock listener" value={facts.lockSignal ? 'On' : 'Off'} />
          <SettingsRow label="Passcode" value={passcode} />
          <SettingsRow label="Trust lock without passcode" value={TRUST_LOCK_WITHOUT_PASSCODE ? 'Yes' : 'No'} />
          <SettingsRow label="Last lock" value={facts.lockAtMs ? clock(facts.lockAtMs) : '—'} />
        </SettingsSection>

        <SettingsSection label={`LAST ${PRESENCE_LOG_LIMIT} RESULTS`}>
          {log.length === 0
            ? <SettingsRow label="Nothing recorded yet" />
            : log.map((e, i) => <Entry key={`${e.startedAtMs}-${i}`} e={e} />)}
          {log.length > 0 && (
            <SettingsRow label="Clear results" labelStyle={s.clear} onPress={() => clearPresenceLog()} chevron={false} />
          )}
        </SettingsSection>
      </ScrollView>
    </View>
  );
}

function Entry({ e }: { e: PresenceLogEntry }) {
  const st = RESULT_STYLE[e.result];
  const end = e.returnedAtMs ?? e.checkedAtMs;
  const lines = [
    e.returnedAtMs != null
      ? `${clock(e.startedAtMs)} → ${clock(e.returnedAtMs)} (${dur(end - e.startedAtMs)})`
      : `${clock(e.startedAtMs)} → closed, checked ${clock(e.checkedAtMs)}`,
    e.leftAtMs != null ? `Left Anchor at ${clock(e.leftAtMs)}` : null,
    e.why,
    signalLine(e),
  ].filter(Boolean);
  return (
    <View style={s.entry}>
      <View style={[s.pill, { backgroundColor: st.bg }]}>
        <Text style={[s.pillText, { color: st.text }]}>{e.result.toUpperCase()}</Text>
      </View>
      <View style={{ flex: 1 }}>
        {lines.map((l, i) => <Text key={i} style={i === 0 ? s.entryMain : s.entrySub}>{l}</Text>)}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root:      { flex: 1, backgroundColor: 'transparent' },
  container: { paddingTop: Platform.OS === 'ios' ? 60 : 44, paddingBottom: 48, gap: ui.space.lg },
  header:    { flexDirection: 'row', alignItems: 'center', gap: ui.space.xs, marginBottom: ui.space.lg },
  headerBtn: { width: 40, height: 40, justifyContent: 'center' },
  title:     { fontSize: 26, fontWeight: '700', color: C.ink },
  clear:     { color: C.danger.text },
  entry:     { flexDirection: 'row', alignItems: 'flex-start', gap: ui.space.lg, paddingHorizontal: 16, paddingVertical: 12 },
  pill:      { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, minWidth: 72, alignItems: 'center' },
  pillText:  { fontSize: 11, fontWeight: '700', letterSpacing: 0.6 },
  entryMain: { fontSize: 14, fontWeight: '600', color: C.ink },
  entrySub:  { fontSize: 12, color: C.textMuted, marginTop: 2 },
});
