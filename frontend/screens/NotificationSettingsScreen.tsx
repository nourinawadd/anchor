// frontend/screens/NotificationSettingsScreen.tsx
// Notification preferences, pushed from Settings: the master switch, the six
// notification types and the two report times. Every change is synced to
// PATCH /user/settings right away (utils/userSettings).
import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import BottomSheet from '../components/BottomSheet';
import {
  SettingsSection, SettingsRow, SwitchRow, ChipRow, SheetSubtitle,
} from '../components/SettingsList';
import { NavProps, UserProfile } from '../App';
import { GUTTER, SubHeader } from '../ui';
import { useResponsive } from '../utils/responsive';
import { clockHour } from '../utils/clock';
import { updateAndSync } from '../utils/userSettings';

const NUDGE_HOURS  = [7, 8, 9, 10, 11, 12];
const REPORT_HOURS = [17, 18, 19, 20, 21, 22];

type Notify = UserProfile['notify'];
const TYPES: { key: keyof Notify; label: string }[] = [
  { key: 'dailyNudge',      label: 'Daily start nudge' },
  { key: 'inSessionAlerts', label: 'Alerts during a session' },
  { key: 'dailySummary',    label: 'Daily summary' },
  { key: 'streakAlert',     label: 'Streak at risk' },
  { key: 'goalNudge',       label: 'Goal progress nudge' },
  { key: 'goalAchieved',    label: 'Goal achieved' },
];

export default function NotificationSettingsScreen({ nav }: { nav: NavProps }) {
  const { top, bottom } = useSafeAreaInsets();
  const { sidePadding } = useResponsive();
  const { user } = nav;
  const save = (updates: Partial<UserProfile>) => updateAndSync(nav, updates);
  const [sheet, setSheet] = useState<'nudge' | 'report' | null>(null);

  const showNudgeTime  = user.notify.dailyNudge;
  const showReportTime = user.notify.dailySummary || user.notify.goalNudge || user.notify.streakAlert;

  return (
    <View style={s.root}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: sidePadding, paddingBottom: Math.max(34, bottom) + (nav.hasLiveSession ? 60 : 0) }}
        showsVerticalScrollIndicator={false}
      >
        <SubHeader title="Notifications" onBack={nav.goBack} top={top} />

        <View style={s.column}>
          <SettingsSection footnote="Turns every notification type on or off.">
            <SwitchRow
              label="Notifications"
              value={user.notificationsEnabled}
              onChange={v => save({ notificationsEnabled: v })}
            />
          </SettingsSection>

          {user.notificationsEnabled && (<>
            <SettingsSection
              label="What to send"
              footnote="The start nudge is skipped once you’ve started a session that day. Streak at risk comes an hour after the evening report time if you haven’t focused yet."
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
              <SettingsSection label="Times">
                {showNudgeTime && (
                  <SettingsRow label="Start nudge" value={clockHour(user.nudgeHour)} onPress={() => setSheet('nudge')} />
                )}
                {showReportTime && (
                  <SettingsRow label="Evening report" value={clockHour(user.reminderHour)} onPress={() => setSheet('report')} />
                )}
              </SettingsSection>
            )}
          </>)}
        </View>
      </ScrollView>

      <BottomSheet visible={sheet === 'nudge'} onClose={() => setSheet(null)} title="Start nudge">
        <SheetSubtitle>Morning hour for the daily start nudge.</SheetSubtitle>
        <ChipRow options={NUDGE_HOURS} active={user.nudgeHour} onSelect={v => save({ nudgeHour: v })} labelOf={clockHour} />
      </BottomSheet>

      <BottomSheet visible={sheet === 'report'} onClose={() => setSheet(null)} title="Evening report">
        <SheetSubtitle>Hour for the daily summary and the goal progress nudge.</SheetSubtitle>
        <ChipRow options={REPORT_HOURS} active={user.reminderHour} onSelect={v => save({ reminderHour: v })} labelOf={clockHour} />
      </BottomSheet>
    </View>
  );
}

const s = StyleSheet.create({
  root:   { flex: 1 },
  column: { paddingTop: 16, paddingHorizontal: GUTTER, gap: 20 },
});
