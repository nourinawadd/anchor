// frontend/screens/SettingsScreen.tsx
// User preferences, as iOS-style grouped cards. Every change is immediately
// synced to PATCH /user/settings (utils/userSettings). Goals and session
// defaults open a bottom sheet; notifications have their own screen.
import React, { useState, useEffect, useRef } from 'react';
import { Alert, AppState, Linking, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavProps } from '../App';
import BottomSheet from '../components/BottomSheet';
import Dialog, { DialogButtons, DialogText } from '../components/Dialog';
import {
  SettingsSection, SettingsRow, SwitchRow, ChipRow, SheetSubtitle, SheetFieldLabel,
} from '../components/SettingsList';
import {
  Button, Card, Field, GUTTER, Lantern, Section, Segmented, SmallButton, Spinner, SubHeader, TAB_BAR_SPACE, Txt, useUI,
} from '../ui';
import { DAILY_GOAL_OPTIONS, WEEKLY_GOAL_OPTIONS } from '../store/user';
import { isPadDevice, useResponsive } from '../utils/responsive';
import { clearTemptations } from '../utils/temptationStore';
import { apiFetch } from '../api/client';
import { updateAndSync } from '../utils/userSettings';
import { APPEARANCES } from '../utils/appearance';
import { setAppearance, useAppearance } from '../utils/appearanceSetting';
import {
  isCalendarSupported, isCalendarSyncEnabled, setCalendarSyncEnabled, requestCalendarPermission,
  detectGoogleCalendars, isGoogleIncluded, setGoogleIncluded, findSessionCopies, deleteSessionCopies,
} from '../utils/calendar';
import { hLight, hSelection } from '../utils/haptics';
import { isHideSessionNamesEnabled, setHideSessionNamesEnabled } from '../utils/liveActivityPrivacy';
import {
  WEEKLY_TARGETS, streakGoalLabel, streakText, type StreakMode, type StreakPreview,
} from '../utils/streak';
import { dayMonth, longDay } from '../utils/dates';

const DURATION_OPTIONS = [15, 25, 30, 45, 60, 90];

/** 120 → "2 h", 90 → "1.5 h". */
const fmtGoal = (min: number) => `${Math.round((min / 60) * 10) / 10} h`;

const MODES: { id: StreakMode; label: string }[] = [{ id: 'DAILY', label: 'Daily' }, { id: 'WEEKLY', label: 'Weekly' }];

type Sheet = 'daily' | 'weekly' | 'session' | 'streak' | null;

export default function SettingsScreen({ nav }: { nav: NavProps }) {
  const c = useUI();
  const { top } = useSafeAreaInsets();
  const { sidePadding } = useResponsive();
  const { user, token } = nav;
  const save = (updates: Parameters<typeof updateAndSync>[1]) => updateAndSync(nav, updates);
  const initial = user.name.charAt(0).toUpperCase();
  const memberSince = user.createdAt
    ? new Date(user.createdAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
    : null;
  const [sheet, setSheet] = useState<Sheet>(null);
  const appearance = useAppearance() ?? 'auto';

  // Account deletion modal: the button stays disabled until "DELETE" is typed.
  const [deleteModal, setDeleteModal] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleting,    setDeleting]    = useState(false);
  const deleteArmed = confirmText.trim().toUpperCase() === 'DELETE';

  // Calendar sync — local device preference, gated by iOS Calendar permission.
  const [calendarSyncEnabled, setCalendarSyncEnabledState] = useState(false);

  useEffect(() => {
    isCalendarSyncEnabled().then(setCalendarSyncEnabledState);
  }, []);

  // Hide session names on the Live Activity (Lock Screen, Dynamic Island,
  // Apple Watch) — local device preference, iOS only.
  const [hideSessionNames, setHideSessionNamesState] = useState(false);

  useEffect(() => {
    isHideSessionNamesEnabled().then(setHideSessionNamesState);
  }, []);

  const onToggleHideSessionNames = async (next: boolean) => {
    setHideSessionNamesState(next);
    await setHideSessionNamesEnabled(next).catch(() => setHideSessionNamesState(!next));
  };

  // Google Calendar, read through the iPhone's Calendar (no Google sign-in):
  // found when a Google account is added in iOS Settings. Checked again
  // whenever the app comes back, e.g. from adding the account in Settings.
  const [googleCount,   setGoogleCount]   = useState(0);
  const [includeGoogle, setIncludeGoogleState] = useState(true);
  const [connectOpen,   setConnectOpen]   = useState(false);

  useEffect(() => {
    if (!isCalendarSupported()) return;
    const check = () => detectGoogleCalendars().then(({ calendars }) => {
      setGoogleCount(calendars.length);
      if (calendars.length > 0) setConnectOpen(false);
    });
    check();
    isGoogleIncluded().then(setIncludeGoogleState);
    const sub = AppState.addEventListener('change', st => { if (st === 'active') check(); });
    return () => sub.remove();
  }, []);

  const onToggleGoogle = async (next: boolean) => {
    await setGoogleIncluded(next);
    setIncludeGoogleState(next);
  };

  // Opens Anchor's page in iOS Settings (Calendar access lives there too).
  // There's no public URL for Settings → Calendar → Accounts: the "App-prefs:"
  // scheme is private API and gets apps rejected.
  const openIOSSettings = () => {
    hLight();
    Linking.openSettings().catch(() => {});
  };

  const onToggleCalendarSync = async (next: boolean) => {
    if (next) {
      const granted = await requestCalendarPermission();
      if (!granted) {
        Alert.alert(
          'Calendar access needed',
          'Anchor needs Calendar access to show today\'s schedule and add your completed sessions. You can grant this in iOS Settings.',
        );
        return;
      }
    }
    await setCalendarSyncEnabled(next);
    setCalendarSyncEnabledState(next);
    // Access may have just been granted: look for Google calendars now.
    if (next) detectGoogleCalendars().then(({ calendars }) => setGoogleCount(calendars.length));
  };

  const deleteAccount = async () => {
    if (!deleteArmed || !token) return;
    setDeleting(true);
    try {
      await apiFetch('/user/me', token, { method: 'DELETE' });
      await clearTemptations(token);
      setDeleteModal(false);
      nav.signOut();
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to delete account');
    } finally {
      setDeleting(false);
    }
  };

  // Delete every finished session in one request (DELETE /sessions). A
  // running session is kept; the server rebuilds stats and the streak.
  const [wiping, setWiping] = useState(false);
  // Also deletes their copies in Apple Calendar, and says so first. Deleting in
  // the Calendar tab keeps the copies.
  const askingRef = useRef(false);   // the copies are being counted: a second tap must not ask twice
  const deleteAllSessions = async () => {
    if (wiping || askingRef.current) return;
    hLight();
    askingRef.current = true;
    const copies = await findSessionCopies();
    askingRef.current = false;
    const n = copies.length;
    const copiesText = `${n} ${n === 1 ? 'copy' : 'copies'}`;
    Alert.alert(
      'Delete all sessions?',
      'Every completed and abandoned session is removed, with its stats. Your streak starts again. A session that is running now is kept.'
        + (n > 0 ? `\n\nThis also deletes ${copiesText} of your sessions from the Anchor calendar in Apple Calendar. Your other events are kept.` : '')
        + '\n\nThis can\'t be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete all', style: 'destructive', onPress: async () => {
            setWiping(true);
            try {
              const res = await apiFetch<{ deleted: number }>('/sessions', token, {
                method: 'DELETE',
                body: JSON.stringify({ confirm: 'DELETE_ALL' }),
              });
              nav.refreshSessions();   // Dashboard, Calendar and the streak
              // Also with no session left: copies of ones deleted earlier can still be there.
              const failed  = await deleteSessionCopies(copies);
              const removed = n - failed;
              Alert.alert(
                res.deleted === 0 && n === 0 ? 'Nothing to delete' : failed > 0 ? 'Some copies are left' : res.deleted === 0 ? 'Copies deleted' : 'Sessions deleted',
                [
                  res.deleted === 0
                    ? 'You have no finished sessions.'
                    : `${res.deleted} session${res.deleted === 1 ? '' : 's'} deleted.`,
                  removed > 0 && `${removed} ${removed === 1 ? 'copy' : 'copies'} deleted from Apple Calendar.`,
                  failed > 0 && `${failed} ${failed === 1 ? 'copy' : 'copies'} couldn't be deleted from Apple Calendar. Try again, or delete them there.`,
                ].filter(Boolean).join(' '),
              );
            } catch (e: any) {
              Alert.alert("Couldn't delete your sessions", e?.message || 'Please try again.');
            } finally {
              setWiping(false);
            }
          },
        },
      ],
    );
  };

  // Row values
  const sessionDefaults = `${user.preferredDuration} min, ${user.pomodoroEnabled ? 'Pomodoro' : 'Countdown'}`;
  const tagCount = nav.userTags.length;
  const notifyOn = Object.values(user.notify).filter(Boolean).length;
  const googleConnected = googleCount > 0;
  // Streak goal: the rule in effect, or the change waiting for Saturday.
  const pendingGoal = nav.streak?.pendingChange ?? null;
  const streakGoal  = pendingGoal
    ? `${streakGoalLabel(pendingGoal.mode, pendingGoal.weeklyTarget)} from ${dayMonth(pendingGoal.startsOn)}`
    : streakGoalLabel(nav.streak?.mode ?? user.streakMode, nav.streak?.weeklyTarget ?? user.weeklyTarget);

  return (
    <View style={s.root}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: sidePadding, paddingBottom: TAB_BAR_SPACE + (nav.hasLiveSession ? 60 : 0) }}
        showsVerticalScrollIndicator={false}
      >
        <SubHeader big title="Settings" onBack={() => { if (nav.canGoBack) nav.goBack(); else nav.reset('Profile'); }} top={top} />

        <View style={s.column}>
          {/* 1. Account */}
          <SettingsSection>
            <View style={s.account}>
              <View style={[s.avatar, { borderColor: c.ink, backgroundColor: c.water }]} accessibilityElementsHidden>
                <Txt t="chat18" allowFontScaling={false}>{initial}</Txt>
              </View>
              <View style={s.grow}>
                <Txt t="body16" numberOfLines={1}>{user.name}</Txt>
                <Txt t="small13" tone="muted" numberOfLines={1}>
                  {[user.email, memberSince && `since ${memberSince}`].filter(Boolean).join(', ')}
                </Txt>
              </View>
            </View>
            {user.hasPassword && (
              <SettingsRow label="Change password" onPress={() => nav.navigate('ChangePassword')} />
            )}
          </SettingsSection>

          {/* 2. Focus */}
          <SettingsSection label="Focus">
            <SettingsRow label="Daily goal"  value={fmtGoal(user.dailyGoalMinutes)}  onPress={() => setSheet('daily')} />
            <SettingsRow label="Weekly goal" value={fmtGoal(user.weeklyGoalMinutes)} onPress={() => setSheet('weekly')} />
            <SettingsRow label="Session defaults" value={sessionDefaults} onPress={() => setSheet('session')} />
            <SettingsRow label="Streak goal" value={streakGoal} onPress={() => setSheet('streak')} />
          </SettingsSection>

          {/* Study: what the AI remembers about how the student studies */}
          <SettingsSection label="Study">
            <SettingsRow label="My memory" onPress={() => nav.navigate('Memory')} />
          </SettingsSection>

          {/* Appearance: day or night colours, kept on this phone */}
          <Section title="Appearance" foot="Auto follows your phone's light or dark setting.">
            <Segmented items={APPEARANCES} value={appearance} onChange={v => { hSelection(); setAppearance(v); }} />
          </Section>

          {/* 3. Calendars */}
          {isCalendarSupported() && (
            <SettingsSection
              label="Calendars"
              footnote="Shows your calendar events in Anchor and adds completed sessions to an Anchor calendar."
            >
              <SwitchRow label="Apple Calendar" value={calendarSyncEnabled} onChange={onToggleCalendarSync} />
              {googleConnected ? (
                <SwitchRow
                  label="Google Calendar"
                  detail="Connected via iPhone"
                  value={calendarSyncEnabled && includeGoogle}
                  onChange={onToggleGoogle}
                  disabled={!calendarSyncEnabled}
                />
              ) : (
                <SettingsRow
                  label="Google Calendar"
                  badge="New"
                  right={
                    <SmallButton
                      kind="secondary"
                      label="Connect"
                      onPress={() => { hLight(); setConnectOpen(true); }}
                      accessibilityLabel="Connect Google Calendar"
                    />
                  }
                />
              )}
            </SettingsSection>
          )}

          {/* Privacy: the Live Activity is readable on the Lock Screen and Apple Watch */}
          {Platform.OS === 'ios' && (
            <SettingsSection
              label="Privacy"
              footnote="Shows “Focus session” instead of the name on the Lock Screen, Dynamic Island and Apple Watch."
            >
              <SwitchRow
                label="Hide session names"
                value={hideSessionNames}
                onChange={onToggleHideSessionNames}
              />
            </SettingsSection>
          )}

          {/* 4. Device */}
          <SettingsSection label="Device">
            {!isPadDevice && (
              <SettingsRow
                label="NFC tags"
                value={tagCount === 0 ? 'None' : String(tagCount)}
                onPress={() => nav.navigate('NFCSetup')}
              />
            )}
            <SettingsRow
              label="Notifications"
              value={user.notificationsEnabled ? `${notifyOn} on` : 'Off'}
              onPress={() => nav.navigate('NotificationSettings')}
            />
          </SettingsSection>

          {/* Development builds only: Strict mode lock detection test. */}
          {__DEV__ && (
            <SettingsSection label="Developer">
              <SettingsRow label="Lock detection test" onPress={() => nav.navigate('PresenceTest')} />
              <SettingsRow label="New UI parts" onPress={() => nav.navigate('UiParts')} />
            </SettingsSection>
          )}

          {/* 5. Sign out / delete */}
          <SettingsSection>
            <SettingsRow label="Sign out" onPress={nav.requestSignOut} chevron={false} />
            <SettingsRow
              label="Delete all sessions"
              labelStyle={{ color: c.danger }}
              onPress={deleteAllSessions}
              chevron={false}
              right={wiping ? <Spinner size={20} /> : undefined}
            />
            <SettingsRow
              label="Delete account"
              labelStyle={{ color: c.danger }}
              onPress={() => { setConfirmText(''); setDeleteModal(true); }}
              chevron={false}
            />
          </SettingsSection>
        </View>
      </ScrollView>

      {/* ── Sheets ── */}
      <BottomSheet visible={sheet === 'daily'} onClose={() => setSheet(null)} title="Daily goal">
        <SheetSubtitle>Target focus time per day. Drives the Dashboard's progress.</SheetSubtitle>
        <ChipRow
          options={DAILY_GOAL_OPTIONS.map(o => o.minutes)}
          active={user.dailyGoalMinutes}
          onSelect={v => save({ dailyGoalMinutes: v })}
          labelOf={v => DAILY_GOAL_OPTIONS.find(o => o.minutes === v)?.label ?? `${v}m`}
        />
      </BottomSheet>

      <BottomSheet visible={sheet === 'weekly'} onClose={() => setSheet(null)} title="Weekly goal">
        <SheetSubtitle>Weekly target. Used in the Analytics health score.</SheetSubtitle>
        <ChipRow
          options={WEEKLY_GOAL_OPTIONS.map(o => o.minutes)}
          active={user.weeklyGoalMinutes}
          onSelect={v => save({ weeklyGoalMinutes: v })}
          labelOf={v => WEEKLY_GOAL_OPTIONS.find(o => o.minutes === v)?.label ?? `${v}m`}
        />
      </BottomSheet>

      <BottomSheet visible={sheet === 'session'} onClose={() => setSheet(null)} title="Session defaults">
        <SheetSubtitle>Already chosen when you open New session.</SheetSubtitle>
        <SheetFieldLabel>Duration</SheetFieldLabel>
        <ChipRow
          options={DURATION_OPTIONS}
          active={user.preferredDuration}
          onSelect={v => save({ preferredDuration: v })}
          labelOf={v => `${v} min`}
        />
        <Card>
          <SwitchRow
            label="Pomodoro mode"
            detail="25 min focus, 5 min break"
            value={user.pomodoroEnabled}
            onChange={v => save({ pomodoroEnabled: v })}
          />
        </Card>
      </BottomSheet>

      <StreakGoalSheet nav={nav} visible={sheet === 'streak'} onClose={() => setSheet(null)} />

      {isCalendarSupported() && (
        <BottomSheet visible={connectOpen} onClose={() => setConnectOpen(false)} title="Connect Google Calendar">
          <SheetSubtitle>
            Anchor reads Google Calendar through your iPhone, so there's nothing to sign in to here.
          </SheetSubtitle>
          {[
            'Open the Settings app and go to Apps → Calendar → Calendar Accounts (on iOS 17 or earlier: Calendar → Accounts).',
            'Tap Add Account → Google and sign in.',
            'Make sure Calendars is switched on for that account.',
            calendarSyncEnabled
              ? 'Come back to Anchor. Your Google calendars show up here.'
              : 'Come back to Anchor and turn on Apple Calendar so Anchor can read them.',
          ].map((step, i) => (
            <View key={i} style={s.step}>
              <View style={[s.stepNumber, { borderColor: c.line, backgroundColor: c.solid }]}>
                <Txt t="label13" allowFontScaling={false}>{i + 1}</Txt>
              </View>
              <Txt t="body15" style={s.stepText}>{step}</Txt>
            </View>
          ))}
          <Button label="Open Settings" onPress={openIOSSettings} />
          <Txt t="tiny12" tone="muted" center>Settings opens on Anchor's page. Go back to the main list to find Apps → Calendar.</Txt>
        </BottomSheet>
      )}

      <Dialog visible={deleteModal} onRequestClose={() => setDeleteModal(false)}>
        <DialogText
          title="Delete account?"
          text="This permanently erases your account, sessions, statistics and tags. It can’t be undone."
        />
        {/* No letterSpacing: on iOS it spaces out the placeholder ("D E L E T E")
            and lags typing — a known iOS TextInput rendering/perf bug. */}
        <Field
          label="Type DELETE to confirm"
          value={confirmText}
          onChangeText={setConfirmText}
          placeholder="DELETE"
          autoCapitalize="characters"
          autoCorrect={false}
        />
        <DialogButtons
          onCancel={() => setDeleteModal(false)}
          cancelDisabled={deleting}
          action={{ kind: 'coral', label: 'Delete', onPress: deleteAccount, disabled: !deleteArmed, busy: deleting }}
        />
      </Dialog>
    </View>
  );
}

// ─── Streak goal sheet (docs/gamification.md §1, "Goal modes") ──────────────
// Daily or Weekly (with focus days per week), what the streak will become,
// and that the change starts on Saturday. The server previews and decides.
function StreakGoalSheet({ nav, visible, onClose }: { nav: NavProps; visible: boolean; onClose: () => void }) {
  const { user, token } = nav;
  const [mode,    setMode]    = useState<StreakMode>(user.streakMode);
  const [target,  setTarget]  = useState(user.weeklyTarget);
  const [preview, setPreview] = useState<StreakPreview | null>(null);
  const [failed,  setFailed]  = useState(false);
  const [saving,  setSaving]  = useState(false);

  // Each time it opens, start from the user's latest choice.
  useEffect(() => {
    if (!visible) return;
    setMode(user.streakMode);
    setTarget(user.weeklyTarget);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  useEffect(() => {
    if (!visible || !token) return;
    let live = true;
    setPreview(null);
    setFailed(false);
    apiFetch<StreakPreview>(`/streak/preview?mode=${mode}&weeklyTarget=${target}`, token)
      .then(p => { if (live) setPreview(p); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [visible, token, mode, target]);

  const save = async () => {
    if (!token || saving) return;
    setSaving(true);
    try {
      await apiFetch('/user/settings', token, {
        method: 'PATCH',
        body: JSON.stringify({ streakMode: mode, weeklyTarget: target }),
      });
      nav.updateUser({ streakMode: mode, weeklyTarget: target });
      nav.refreshStreak();
      onClose();
    } catch (e: any) {
      Alert.alert("Couldn't change your streak goal", e?.message || 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  // What the streak becomes, in one line.
  let outcome: string;
  if (failed) outcome = "Can't show what your streak will become while offline.";
  else if (!preview) outcome = '';
  else if (preview.change === 'NONE' && !preview.startsOn) outcome = 'This is your current goal.';
  else if (preview.change === 'NONE') outcome = `Already set to start on ${longDay(preview.startsOn!)}.`;
  else if (preview.change === 'CANCELLED') outcome = `Keeps your current goal. Your streak stays at ${streakText(preview.current, preview.unit)}.`;
  else outcome = `On ${longDay(preview.startsOn!)}, your streak becomes ${streakText(preview.current, preview.unit)} if you keep going until then.`;

  const canSave = !!preview && preview.change !== 'NONE' && !saving;

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Streak goal">
      <SheetSubtitle style={s.streakIntro}>
        Daily counts days in a row with a focus session of 15 minutes or more. Weekly counts weeks in a row where you reach your number of focus days.
      </SheetSubtitle>
      <Segmented items={MODES} value={mode} onChange={v => { hSelection(); setMode(v); }} />
      {mode === 'WEEKLY' && (
        <>
          <SheetFieldLabel>Focus days per week</SheetFieldLabel>
          <ChipRow options={WEEKLY_TARGETS} active={target} onSelect={setTarget} columns={7} />
        </>
      )}
      <Card>
        <View style={s.outcome}>
          <Lantern size={54} />
          {preview || failed
            ? <Txt t="body15" style={s.outcomeText}>{outcome}</Txt>
            : <Spinner size={20} />}
        </View>
      </Card>
      <Button label="Save" onPress={save} busy={saving} disabled={!canSave && !saving} />
      <Txt t="tiny12" tone="muted" center>
        A change starts on Saturday, when the next week begins, so it can’t rescue a streak this week.
      </Txt>
    </BottomSheet>
  );
}

const s = StyleSheet.create({
  root:    { flex: 1 },
  column:  { paddingTop: 16, paddingHorizontal: GUTTER, gap: 20 },
  grow:    { flex: 1, minWidth: 0 },

  account: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16 },
  avatar:  { width: 44, height: 44, borderWidth: 1, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },

  // Connect Google Calendar
  step:       { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  stepNumber: { width: 24, height: 24, borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  stepText:   { flex: 1, lineHeight: 21, paddingTop: 1 },

  // Streak goal
  streakIntro: { marginTop: -8 },
  outcome:     { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingLeft: 10, paddingRight: 16 },
  outcomeText: { flex: 1, lineHeight: 21 },
});
