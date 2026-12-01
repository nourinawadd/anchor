// frontend/screens/NotificationSettingsScreen.tsx
// Notification preferences, pushed from Settings: the master switch, the six
// notification types and the two report times. Every change is synced to
// PATCH /user/settings right away (utils/userSettings).
import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Platform } from 'react-native';
import HeaderLeft from '../components/HeaderLeft';
import BottomSheet from '../components/BottomSheet';
import {
  SettingsSection, SettingsRow, SwitchRow, ChipRow, SheetSubtitle,
} from '../components/SettingsList';
import { NavProps, UserProfile } from '../App';
import { ui } from '../constants/theme';
import { useResponsive } from '../utils/responsive';
import { updateAndSync } from '../utils/userSettings';

const NUDGE_HOURS  = [7, 8, 9, 10, 11, 12];
const REPORT_HOURS = [17, 18, 19, 20, 21, 22];

function fmtHour(v: number) {
  const h = v % 12 || 12;
  return `${h} ${v < 12 ? 'AM' : 'PM'}`;
}

type Notify = UserProfile['notify'];
const TYPES: { key: keyof Notify; label: string }[] = [
  { key: 'dailyNudge',      label: 'Daily start nudge' },
  { key: 'inSessionAlerts', label: 'In-session phase alerts' },
  { key: 'dailySummary',    label: 'Daily summary' },
  { key: 'streakAlert',     label: 'Streak at risk' },
  { key: 'goalNudge',       label: 'Goal progress nudge' },
  { key: 'goalAchieved',    label: 'Goal achieved' },
];

export default function NotificationSettingsScreen({ nav }: { nav: NavProps }) {
  const { sidePadding } = useResponsive();
  const { user } = nav;
  const save = (updates: Partial<UserProfile>) => updateAndSync(nav, updates);
  const [sheet, setSheet] = useState<'nudge' | 'report' | null>(null);

  const showNudgeTime  = user.notify.dailyNudge;
  const showReportTime = user.notify.dailySummary || user.notify.goalNudge || user.notify.streakAlert;

  return (
    <View style={s.root}>
      <ScrollView
        contentContainerStyle={[s.container, { paddingHorizontal: ui.space.l3 + sidePadding }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={s.header}>
          <HeaderLeft nav={nav} style={s.headerBtn} size={24} />
          <Text style={s.title}>Notifications</Text>
        </View>

        <SettingsSection footnote="Master switch. Turns every notification type on or off.">
          <SwitchRow
            label="Notifications"
            value={user.notificationsEnabled}
            onChange={v => save({ notificationsEnabled: v })}
          />
        </SettingsSection>

        {user.notificationsEnabled && (<>
          <SettingsSection
            label="NOTIFICATION TYPES"
            footnote="The start nudge is skipped once you've started a session that day. Streak at risk comes an hour after the evening report time if you haven't focused yet."
          >
            {TYPES.map(t => (
              <SwitchRow
                key={t.key}
                label={t.label}
                value={user.notify[t.key]}
                onChange={v => save({ notify: { ...user.notify, [t.key]: v } })}
              />
            ))}
          </SettingsSection>

          {(showNudgeTime || showReportTime) && (
            <SettingsSection label="TIMES">
              {showNudgeTime && (
                <SettingsRow label="Start nudge time" value={fmtHour(user.nudgeHour)} onPress={() => setSheet('nudge')} />
              )}
              {showReportTime && (
                <SettingsRow label="Evening report time" value={fmtHour(user.reminderHour)} onPress={() => setSheet('report')} />
              )}
            </SettingsSection>
          )}
        </>)}
      </ScrollView>

      <BottomSheet visible={sheet === 'nudge'} onClose={() => setSheet(null)} title="Start nudge time">
        <SheetSubtitle>Morning hour for the daily start nudge.</SheetSubtitle>
        <ChipRow options={NUDGE_HOURS} active={user.nudgeHour} onSelect={v => save({ nudgeHour: v })} labelOf={fmtHour} />
      </BottomSheet>

      <BottomSheet visible={sheet === 'report'} onClose={() => setSheet(null)} title="Evening report time">
        <SheetSubtitle>Hour for the daily summary and the goal progress nudge.</SheetSubtitle>
        <ChipRow options={REPORT_HOURS} active={user.reminderHour} onSelect={v => save({ reminderHour: v })} labelOf={fmtHour} />
      </BottomSheet>
    </View>
  );
}

const s = StyleSheet.create({
  root:      { flex: 1, backgroundColor: ui.color.ground },
  container: { paddingTop: Platform.OS === 'ios' ? 60 : 44, paddingBottom: 48, gap: ui.space.lg },
  header:    { flexDirection: 'row', alignItems: 'center', gap: ui.space.xs, marginBottom: ui.space.lg },
  headerBtn: { width: 40, height: 40, justifyContent: 'center' },
  title:     { fontSize: 26, fontWeight: '700', color: ui.color.ink },
});
