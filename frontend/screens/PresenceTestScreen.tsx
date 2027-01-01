// frontend/screens/PresenceTestScreen.tsx
// Lock detection test (development builds only, opened from Settings →
// Developer). Lists the last 20 absences the recorder saw, newest first, with
// the result: stayed, locked, left or unknown. See docs/focus-modes.md
// ("Lock detection") and the checklist in TESTING.md.
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SettingsSection, SettingsRow, SwitchRow } from '../components/SettingsList';
import { NavProps } from '../App';
import { GUTTER, SubHeader, Txt, useUI, type BadgeColor } from '../ui';
import { useResponsive } from '../utils/responsive';
import { getFacts } from 'anchor-app-presence';
import {
  readPresenceLog, clearPresenceLog, isPresenceRecording, setPresenceRecording,
  onPresenceLogChange, PRESENCE_LOG_LIMIT, type PresenceLogEntry,
} from '../utils/presenceRecorder';
import { TRUST_LOCK_WITHOUT_PASSCODE, type PresenceResult } from '../utils/presence';

const RESULT_COLOR: Record<PresenceResult, BadgeColor> = {
  stayed: 'sea', locked: 'foam', left: 'coral', unknown: 'urchin',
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
  const c = useUI();
  const { top, bottom } = useSafeAreaInsets();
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
        contentContainerStyle={{ paddingHorizontal: sidePadding, paddingBottom: Math.max(34, bottom) + (nav.hasLiveSession ? 60 : 0) }}
        showsVerticalScrollIndicator={false}
      >
        <SubHeader title="Lock detection" onBack={nav.goBack} top={top} />

        <View style={s.column}>
          <SettingsSection
            footnote="While on, each time you leave Anchor is recorded and classified when you come back (or at the next launch if Anchor was closed). It survives restarts. Not connected to sessions."
          >
            <SwitchRow label="Record" value={recording} onChange={toggle} />
          </SettingsSection>

          <SettingsSection label="This device">
            <SettingsRow label="Native module" value={facts.nativeReady ? 'Loaded' : 'Missing (rebuild)'} />
            <SettingsRow label="Lock listener" value={facts.lockSignal ? 'On' : 'Off'} />
            <SettingsRow label="Passcode" value={passcode} />
            <SettingsRow label="Trust lock without passcode" value={TRUST_LOCK_WITHOUT_PASSCODE ? 'Yes' : 'No'} />
            <SettingsRow label="Last lock" value={facts.lockAtMs ? clock(facts.lockAtMs) : '—'} />
          </SettingsSection>

          <SettingsSection label={`Last ${PRESENCE_LOG_LIMIT} results`}>
            {log.length === 0
              ? <SettingsRow label="Nothing recorded yet" />
              : log.map((e, i) => <Entry key={`${e.startedAtMs}-${i}`} e={e} first={i === 0} />)}
            {log.length > 0 && (
              <SettingsRow label="Clear results" labelStyle={{ color: c.danger }} onPress={() => clearPresenceLog()} chevron={false} />
            )}
          </SettingsSection>
        </View>
      </ScrollView>
    </View>
  );
}

function Entry({ e, first }: { e: PresenceLogEntry; first: boolean }) {
  const c = useUI();
  const color = c.badge[RESULT_COLOR[e.result]];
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
    <View style={[s.entry, !first && { borderTopWidth: 1, borderTopColor: c.hair }]}>
      <View style={[s.pill, { backgroundColor: color.bg }]}>
        <Txt t="tab12" style={{ color: color.fg }}>{e.result}</Txt>
      </View>
      <View style={{ flex: 1 }}>
        {lines.map((l, i) => <Txt key={i} t={i === 0 ? 'strong14' : 'tiny12'} tone={i === 0 ? 'ink' : 'muted'} style={i > 0 && s.entrySub}>{l}</Txt>)}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root:     { flex: 1 },
  column:   { paddingTop: 16, paddingHorizontal: GUTTER, gap: 20 },
  entry:    { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  pill:     { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, minWidth: 72, alignItems: 'center' },
  entrySub: { marginTop: 2 },
});
