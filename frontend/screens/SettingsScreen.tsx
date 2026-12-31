// frontend/screens/SettingsScreen.tsx
// User preferences, as iOS-style grouped cards. Every change is immediately
// synced to PATCH /user/settings (utils/userSettings). Goals and session
// defaults open a bottom sheet; notifications have their own screen.
import React, { useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView, Platform,
  Modal, TextInput, ActivityIndicator, Alert, AppState, Linking,
} from 'react-native';
import HeaderLeft from '../components/HeaderLeft';
import { NavProps } from '../App';
import Card from '../components/Card';
import BottomSheet from '../components/BottomSheet';
import {
  SettingsSection, SettingsRow, SwitchRow, ChipRow, SheetSubtitle, SheetFieldLabel,
} from '../components/SettingsList';
import { DAILY_GOAL_OPTIONS, WEEKLY_GOAL_OPTIONS } from '../store/user';
import { colors, fontSize, spacing, radii, ui } from '../constants/theme';
import { TAB_BAR_SPACE } from '../ui';
import { isPadDevice, useResponsive } from '../utils/responsive';
import { clearTemptations } from '../utils/temptationStore';
import { apiFetch } from '../api/client';
import { updateAndSync } from '../utils/userSettings';
import {
  isCalendarSupported, isCalendarSyncEnabled, setCalendarSyncEnabled, requestCalendarPermission,
  detectGoogleCalendars, isGoogleIncluded, setGoogleIncluded,
} from '../utils/calendar';
import { hLight } from '../utils/haptics';
import { GlassButton } from '../components/Glass';
import { isHideSessionNamesEnabled, setHideSessionNamesEnabled } from '../utils/liveActivityPrivacy';
import {
  WEEKLY_TARGETS, streakGoalLabel, streakText, type StreakMode, type StreakPreview,
} from '../utils/streak';
import { dayMonth, longDay } from '../utils/dates';

const DURATION_OPTIONS = [15, 25, 30, 45, 60, 90];

/** 120 → "2h", 90 → "1.5h". */
const fmtGoal = (min: number) => `${Math.round((min / 60) * 10) / 10}h`;

type Sheet = 'daily' | 'weekly' | 'session' | 'streak' | null;

export default function SettingsScreen({ nav }: { nav: NavProps }) {
  const { sidePadding } = useResponsive();
  const { user, token } = nav;
  const save = (updates: Parameters<typeof updateAndSync>[1]) => updateAndSync(nav, updates);
  const initial = user.name.charAt(0).toUpperCase();
  const memberSince = user.createdAt
    ? new Date(user.createdAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
    : null;
  const [sheet, setSheet] = useState<Sheet>(null);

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
  const deleteAllSessions = () => {
    if (wiping) return;
    hLight();
    Alert.alert(
      'Delete all sessions?',
      'Every completed and abandoned session is removed, with its stats. Your streak starts again. A session that is running now is kept. This can\'t be undone.',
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
              Alert.alert(
                res.deleted === 0 ? 'Nothing to delete' : 'Sessions deleted',
                res.deleted === 0
                  ? 'You have no finished sessions.'
                  : `${res.deleted} session${res.deleted === 1 ? '' : 's'} deleted.`,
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
  const sessionDefaults = `${user.preferredDuration} min · ${user.pomodoroEnabled ? 'Pomodoro' : 'Countdown'}`;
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
        contentContainerStyle={[s.container, { paddingHorizontal: ui.space.l3 + sidePadding, paddingBottom: TAB_BAR_SPACE + (nav.hasLiveSession ? 60 : 0) }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={s.header}>
          <HeaderLeft nav={nav} style={s.headerBtn} size={24} />
          <Text style={s.title}>Settings</Text>
        </View>

        {/* 1. Account */}
        <SettingsSection>
          <View style={s.profileRow}>
            <View style={s.avatar}><Text style={s.avatarTxt}>{initial}</Text></View>
            <View style={s.profileInfo}>
              <Text style={s.profileName} numberOfLines={1}>{user.name}</Text>
              <Text style={s.profileMeta} numberOfLines={1}>
                {[user.email, memberSince && `since ${memberSince}`].filter(Boolean).join(' · ')}
              </Text>
            </View>
          </View>
          {user.hasPassword && (
            <SettingsRow label="Change password" onPress={() => nav.navigate('ChangePassword')} />
          )}
        </SettingsSection>

        {/* 2. Focus */}
        <SettingsSection label="FOCUS">
          <SettingsRow label="Daily goal"  value={fmtGoal(user.dailyGoalMinutes)}  onPress={() => setSheet('daily')} />
          <SettingsRow label="Weekly goal" value={fmtGoal(user.weeklyGoalMinutes)} onPress={() => setSheet('weekly')} />
          <SettingsRow label="Session defaults" value={sessionDefaults} onPress={() => setSheet('session')} />
          <SettingsRow label="Streak goal" value={streakGoal} onPress={() => setSheet('streak')} />
        </SettingsSection>

        {/* Study: what the AI remembers about how the student studies */}
        <SettingsSection label="STUDY">
          <SettingsRow label="My memory" onPress={() => nav.navigate('Memory')} />
        </SettingsSection>

        {/* 3. Calendars */}
        {isCalendarSupported() && (
          <SettingsSection
            label="CALENDARS"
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
                  <TouchableOpacity
                    style={s.connectBtn}
                    onPress={() => { hLight(); setConnectOpen(true); }}
                    activeOpacity={0.7}
                    accessibilityLabel="Connect Google Calendar"
                  >
                    <Text style={s.connectTxt}>Connect</Text>
                  </TouchableOpacity>
                }
              />
            )}
          </SettingsSection>
        )}

        {/* Privacy: the Live Activity is readable on the Lock Screen and Apple Watch */}
        {Platform.OS === 'ios' && (
          <SettingsSection
            label="PRIVACY"
            footnote="Shows 'Focus session' instead of the session name on the Lock Screen, Dynamic Island and Apple Watch. Applies from your next session."
          >
            <SwitchRow
              label="Hide session names"
              value={hideSessionNames}
              onChange={onToggleHideSessionNames}
            />
          </SettingsSection>
        )}

        {/* 4. Device */}
        <SettingsSection label="DEVICE">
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
          <SettingsSection label="DEVELOPER">
            <SettingsRow label="Lock detection test" onPress={() => nav.navigate('PresenceTest')} />
            <SettingsRow label="New UI parts" onPress={() => nav.navigate('UiParts')} />
          </SettingsSection>
        )}

        {/* 5. Sign out / delete */}
        <SettingsSection>
          <SettingsRow label="Sign out" labelStyle={s.signOut} onPress={nav.requestSignOut} chevron={false} />
          <SettingsRow
            label="Delete all sessions"
            labelStyle={s.deleteLabel}
            onPress={deleteAllSessions}
            chevron={false}
            right={wiping ? <ActivityIndicator size="small" color={C.textMuted} /> : undefined}
          />
          <SettingsRow
            label="Delete account"
            labelStyle={s.deleteLabel}
            onPress={() => { setConfirmText(''); setDeleteModal(true); }}
            chevron={false}
          />
        </SettingsSection>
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
        <SheetSubtitle>Pre-selected when you open New Session.</SheetSubtitle>
        <SheetFieldLabel>DURATION</SheetFieldLabel>
        <ChipRow
          options={DURATION_OPTIONS}
          active={user.preferredDuration}
          onSelect={v => save({ preferredDuration: v })}
          labelOf={v => `${v} min`}
        />
        <Card flat padding={0} style={s.sheetCard}>
          <SwitchRow
            label="Pomodoro mode"
            value={user.pomodoroEnabled}
            onChange={v => save({ pomodoroEnabled: v })}
          />
        </Card>
        <Text style={s.sheetNote}>Pomodoro: 25 min focus / 5 min break.</Text>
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
            <View key={i} style={s.stepRow}>
              <View style={s.stepNum}><Text style={s.stepNumTxt}>{i + 1}</Text></View>
              <Text style={s.stepTxt}>{step}</Text>
            </View>
          ))}
          <GlassButton style={s.sheetBtn} onPress={openIOSSettings} activeOpacity={0.85}>
            <Text style={s.sheetBtnTxt}>Open Settings</Text>
          </GlassButton>
          <Text style={s.sheetNote}>Settings opens on Anchor's page. Go back to the main list to find Apps → Calendar.</Text>
        </BottomSheet>
      )}

      <Modal
        visible={deleteModal}
        transparent
        animationType="fade"
        onRequestClose={() => setDeleteModal(false)}
      >
        <View style={s.modalOverlay}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>Delete account?</Text>
            <Text style={s.modalSub}>
              This permanently erases your account, sessions, statistics, and tags.
              It cannot be undone. Type DELETE to confirm.
            </Text>
            <TextInput
              style={s.modalInput}
              value={confirmText}
              onChangeText={setConfirmText}
              placeholder="DELETE"
              placeholderTextColor={colors.muted}
              autoCapitalize="characters"
              autoCorrect={false}
            />
            <View style={s.modalActions}>
              <GlassButton
                style={s.modalCancelBtn}
                onPress={() => setDeleteModal(false)}
                disabled={deleting}
              >
                <Text style={s.modalCancelText}>Cancel</Text>
              </GlassButton>
              <GlassButton
                style={[s.modalDeleteBtn, (!deleteArmed || deleting) && { opacity: 0.45 }]}
                onPress={deleteAccount}
                disabled={!deleteArmed || deleting}
              >
                {deleting
                  ? <ActivityIndicator color={colors.white} size="small" />
                  : <Text style={s.modalDeleteText}>Delete</Text>}
              </GlassButton>
            </View>
          </View>
        </View>
      </Modal>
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
      <SheetSubtitle>
        Daily counts days in a row with a focus session of 15 minutes or more. Weekly counts weeks in a row where you reach your number of focus days.
      </SheetSubtitle>
      <ChipRow<StreakMode>
        options={['DAILY', 'WEEKLY']}
        active={mode}
        onSelect={setMode}
        labelOf={v => (v === 'DAILY' ? 'Daily' : 'Weekly')}
      />
      {mode === 'WEEKLY' && (
        <>
          <SheetFieldLabel>FOCUS DAYS PER WEEK</SheetFieldLabel>
          <ChipRow options={WEEKLY_TARGETS} active={target} onSelect={setTarget} />
        </>
      )}
      <Card flat padding={ui.space.xxl} style={s.sheetCard}>
        {preview || failed
          ? <Text style={s.streakOutcome}>{outcome}</Text>
          : <ActivityIndicator size="small" color={C.textMuted} />}
      </Card>
      <GlassButton
        style={[s.sheetBtn, !canSave && { opacity: 0.45 }]}
        onPress={save}
        disabled={!canSave}
        activeOpacity={0.85}
      >
        {saving ? <ActivityIndicator color={C.onDark} size="small" /> : <Text style={s.sheetBtnTxt}>Save</Text>}
      </GlassButton>
      <Text style={s.sheetNote}>
        A change starts on Saturday, when the next week begins, so it can't rescue a streak this week.
      </Text>
    </BottomSheet>
  );
}

const C = ui.color;

const s = StyleSheet.create({
  root:      { flex: 1, backgroundColor: 'transparent' },
  container: { paddingTop: Platform.OS === 'ios' ? 60 : 44, gap: ui.space.lg },
  header:    { flexDirection: 'row', alignItems: 'center', gap: ui.space.xs, marginBottom: ui.space.lg },
  headerBtn: { width: 40, height: 40, justifyContent: 'center' },
  title:     { fontSize: 26, fontWeight: '700', color: C.ink },

  // Account card
  profileRow:  { flexDirection: 'row', alignItems: 'center', gap: ui.space.xl, paddingHorizontal: ui.space.xxl, paddingVertical: ui.space.xl },
  avatar:      { width: 44, height: 44, borderRadius: 22, backgroundColor: C.inkStrong, justifyContent: 'center', alignItems: 'center' },
  avatarTxt:   { color: C.onDark, fontWeight: '700', fontSize: 18 },
  profileInfo: { flex: 1, minWidth: 0 },
  profileName: { fontSize: 16, fontWeight: '700', color: C.ink, marginBottom: 2 },
  profileMeta: { fontSize: 12, color: C.textMuted },

  // Google Calendar "Connect" outline pill
  connectBtn: {
    paddingHorizontal: ui.space.xxl, paddingVertical: 5, borderRadius: ui.radius.pill,
    borderWidth: 1, borderColor: C.border,
  },
  connectTxt: { fontSize: 13, fontWeight: '600', color: C.ink },

  // Last card
  signOut:     { fontWeight: '600', color: colors.ink },   // #313852
  deleteLabel: { fontWeight: '600', color: C.danger.solid },

  // Sheets
  sheetCard:   { borderWidth: 1, borderColor: C.ground, borderRadius: ui.radius.lg, overflow: 'hidden' },
  stepRow:     { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  stepNum:     { width: 22, height: 22, borderRadius: 11, backgroundColor: C.inkStrong, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  stepNumTxt:  { fontSize: 12, fontWeight: '700', color: C.onDark },
  stepTxt:     { flex: 1, fontSize: 15, color: C.ink, lineHeight: 21 },
  sheetBtn:    { height: 52, borderRadius: ui.radius.lg, backgroundColor: C.inkStrong, alignItems: 'center', justifyContent: 'center' },
  sheetBtnTxt: { fontSize: 15, fontWeight: '700', color: C.onDark },
  sheetNote:   { fontSize: 12, color: C.textMuted, textAlign: 'center' },
  streakOutcome: { fontSize: 15, color: C.ink, lineHeight: 21 },

  // Account deletion
  modalOverlay:    { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 32 },
  modalCard:       { backgroundColor: colors.white, borderRadius: radii.xl, padding: 24, width: '100%', maxWidth: 340 },
  modalTitle:      { fontSize: fontSize.xl - 1, fontWeight: '700', color: colors.ink, marginBottom: 8 },
  modalSub:        { fontSize: fontSize.sm, color: colors.muted, lineHeight: 20, marginBottom: 16 },
  // No letterSpacing: on iOS it spaces out the placeholder ("D E L E T E") and
  // lags typing — a known iOS TextInput rendering/perf bug.
  modalInput:      { borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, padding: spacing.md, fontSize: fontSize.md, color: colors.ink, marginBottom: 16 },
  modalActions:    { flexDirection: 'row', gap: 12 },
  modalCancelBtn:  { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: radii.md, backgroundColor: colors.border },
  modalCancelText: { fontSize: fontSize.md, fontWeight: '600', color: colors.inkSoft },
  modalDeleteBtn:  { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 12, borderRadius: radii.md, backgroundColor: colors.danger },
  modalDeleteText: { fontSize: fontSize.md, fontWeight: '700', color: colors.white },
});
