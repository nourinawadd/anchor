import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  Switch, StyleSheet, Platform, Alert, TextInput,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { NavProps, NavParams } from '../App';
import Card from '../components/Card';
import SectionLabel from '../components/SectionLabel';
import WheelPicker from '../components/WheelPicker';
import { colors, spacing, radii, fontSize, ui } from '../constants/theme';
import { apiFetch } from '../api/client';
import { hSelection, hLight, hMedium, hWarning } from '../utils/haptics';
import { isPadDevice, useResponsive } from '../utils/responsive';
import { isNFCSupported } from '../utils/nfc';
import { SessionCategory } from '../store/user';
import type { BreakPlan } from '../store/sessions';
import FocusRiskNotice from '../components/FocusRiskNotice';
import { fetchFocusRisk } from '../api/focusRisk';
import {
  riskNoticeView, riskRequestKey, type RiskAction, type RiskFetchState, type SessionSetup,
} from '../utils/focusRisk';
import {
  isSupported as screenTimeSupported,
  isNativeReady as screenTimeNativeReady,
  getLoadError as screenTimeLoadError,
  getAuthorizationStatus,
  requestAuthorization,
  presentPicker,
  getSelectionSummary,
  formatSummary,
  summaryTotal,
  isHardLockReady,
  getHardLock,
  type ScreenTimeSelectionSummary,
  type ScreenTimeAuthStatus,
} from 'anchor-screen-time';
import { GlassButton } from '../components/Glass';
import { clockTime } from '../utils/hardLock';
import { getStrikeLockEnd, unlockStrikeWithTag } from '../utils/strikeLock';
import {
  pickableModes, hardAvailable, modeLabel, DEFAULT_FOCUS_MODE, FOCUS_MODE_STORAGE_KEY, parseFocusMode, shieldsApps,
  initialFocusMode, mediumStartIssue, type FocusMode,
} from '../utils/focusMode';

const DURATIONS = [15, 25, 30, 45, 60, 90];
// Opened from a plan block (Planner, Course, Calendar, Dashboard) or an AI
// suggestion (Dashboard): those screens pass categoryId / customName / minutes,
// plus planBlockId (plan) or prefillFrom='suggestion', and planTime for the
// banner. App.tsx drops these keys when Create Session is opened normally.
type Prefill = {
  categoryId: string | null; name: string; minutes: number | null;
  planBlockId: string | null; time: string; source: 'plan' | 'suggestion' | null;
};
function readPrefill(p: NavParams): Prefill | null {
  if (!p.categoryId && !p.minutes && !p.planBlockId) return null;
  const m = parseInt(p.minutes ?? '', 10);
  return {
    categoryId:  p.categoryId || null,
    name:        p.customName ?? '',
    minutes:     m > 0 ? m : null,
    planBlockId: p.planBlockId || null,
    time:        p.planTime ?? '',
    source:      p.planBlockId ? 'plan' : p.prefillFrom === 'suggestion' ? 'suggestion' : null,
  };
}

const HOURS   = Array.from({ length: 9 },  (_, i) => i);   // 0–8 hours
const MINUTES = Array.from({ length: 60 }, (_, i) => i);   // 0–59 min

// Focus-Risk: wait for the user to stop adjusting before asking the server.
const RISK_DEBOUNCE_MS = 600;

// Remember the last duration dialed on the wheels (like the iOS Clock timer).
const LAST_DURATION_KEY = '@anchor:lastDuration';

const POMO_PRESETS = [
  { label: '25 / 5',  work: 25, brk: 5  },
  { label: '50 / 10', work: 50, brk: 10 },
  { label: '30 / 10', work: 30, brk: 10 },
  { label: '15 / 3',  work: 15, brk: 3  },
] as const;

type PomoPreset = typeof POMO_PRESETS[number];
type ScreenState = 'category-select' | 'session-create';

// ─── Custom Breaks (Countdown only) ────────────────────────────────────────────
type PlannedBreak = BreakPlan['planned'][number];

const MAX_PLANNED_BREAKS   = 10;
const BREAK_LEN_MIN        = 1;
const BREAK_LEN_MAX        = 60;
const OD_MAX_BREAKS_LIMIT  = 10;
const OD_MAX_MINUTES_LIMIT = 180;

/** First problem with the planned breaks for a session of `sessionMin`, or null. */
function plannedBreaksIssue(list: PlannedBreak[], sessionMin: number): string | null {
  if (list.length > MAX_PLANNED_BREAKS) return `You can plan at most ${MAX_PLANNED_BREAKS} breaks.`;
  const seen = new Set<number>();
  for (const b of list) {
    if (b.startAfter < 1 || b.startAfter >= sessionMin) {
      return `A break at ${b.startAfter} min starts after the session ends (${sessionMin} min). Remove it or make the session longer.`;
    }
    if (b.duration < BREAK_LEN_MIN || b.duration > BREAK_LEN_MAX) {
      return `Breaks must be ${BREAK_LEN_MIN}–${BREAK_LEN_MAX} minutes long.`;
    }
    if (seen.has(b.startAfter)) return `Two breaks start at ${b.startAfter} min.`;
    seen.add(b.startAfter);
  }
  return null;
}

/** −/+ stepper styled like the screen's chips. */
function Stepper({ label, value, min, max, step = 1, unit, onChange }: {
  label: string; value: number; min: number; max: number; step?: number; unit?: string;
  onChange: (v: number) => void;
}) {
  const atMin = value <= min;
  const atMax = value >= max;
  return (
    <View style={styles.stepperRow}>
      <Text style={styles.stepperLabel}>{label}</Text>
      <View style={styles.stepperControls}>
        <GlassButton
          style={[styles.stepperBtn, atMin && styles.stepperBtnDisabled]}
          onPress={() => { hSelection(); onChange(Math.max(min, value - step)); }}
          disabled={atMin}
          hitSlop={6}
          accessibilityLabel={`Decrease ${label}`}
        >
          <Ionicons name="remove" size={18} color={colors.ink} />
        </GlassButton>
        <Text style={styles.stepperValue}>{value}{unit ? ` ${unit}` : ''}</Text>
        <GlassButton
          style={[styles.stepperBtn, atMax && styles.stepperBtnDisabled]}
          onPress={() => { hSelection(); onChange(Math.min(max, value + step)); }}
          disabled={atMax}
          hitSlop={6}
          accessibilityLabel={`Increase ${label}`}
        >
          <Ionicons name="add" size={18} color={colors.ink} />
        </GlassButton>
      </View>
    </View>
  );
}

export default function CreateSessionScreen({ nav }: { nav: NavProps }) {
  const { sidePadding } = useResponsive();
  // Pre-fill (read once, on mount): a known category skips the category step.
  const [prefill]     = useState(() => readPrefill(nav.params));
  const [prefillCat]  = useState(() =>
    (nav.user.categories ?? []).find(c => c.id === prefill?.categoryId) ?? null);
  const [screenState, setScreenState] = useState<ScreenState>(prefillCat ? 'session-create' : 'category-select');
  const [categories, setCategories] = useState<SessionCategory[]>(nav.user.categories || []);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<SessionCategory | null>(prefillCat);
  const [sessionName, setSessionName] = useState(prefill?.name ?? '');

  const [duration, setDuration] = useState(() =>
    prefill?.minutes ?? (DURATIONS.includes(nav.user.preferredDuration) ? nav.user.preferredDuration : 25),
  );
  // Disables the page scroll while a duration wheel is being dragged, so the
  // gesture stays in the wheel instead of moving the whole screen.
  // Freeze the page while a wheel is grabbed. Done imperatively via
  // setNativeProps (no React re-render) so touching a wheel can't trigger a
  // full-screen re-render mid-gesture — that re-render was the scroll hitch,
  // and the async state update let the page start scrolling before the freeze
  // landed. setNativeProps applies on the native thread, instantly.
  const bodyScrollRef = useRef<ScrollView>(null);
  const freezeBody = useCallback(
    (frozen: boolean) => bodyScrollRef.current?.setNativeProps({ scrollEnabled: !frozen }),
    [],
  );
  const durationHydrated = useRef(false);
  const [pomodoro,   setPomodoro]   = useState(() => (prefill?.minutes ? false : nav.user.pomodoroEnabled));
  const [pomoPreset, setPomoPreset] = useState<PomoPreset>(POMO_PRESETS[0]);
  const [pomoRounds, setPomoRounds] = useState(2);
  const [stSummary, setStSummary]   = useState<ScreenTimeSelectionSummary | null>(null);
  const [stStatus,  setStStatus]    = useState<ScreenTimeAuthStatus>('notDetermined');
  const [stBusy,    setStBusy]      = useState(false);
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editCategoryName, setEditCategoryName] = useState('');
  const [isSavingCategory, setIsSavingCategory] = useState(false);
  const [deletingCategoryId, setDeletingCategoryId] = useState<string | null>(null);

  // Custom Breaks (Countdown only)
  const [plannedBreaks, setPlannedBreaks] = useState<PlannedBreak[]>([]);
  const [draftAfter,    setDraftAfter]    = useState(25);
  const [draftLength,   setDraftLength]   = useState(5);
  const [odMaxBreaks,   setOdMaxBreaks]   = useState(0);
  const [odMaxMinutes,  setOdMaxMinutes]  = useState(0);
  const [unlockApps,    setUnlockApps]    = useState(false);

  // Focus mode (docs/focus-modes.md): the last one picked on this device; the
  // first time, Medium when blocked apps are set up, else Easy (initialFocusMode).
  const [focusMode, setFocusMode] = useState<FocusMode>(DEFAULT_FOCUS_MODE);
  const modePickedRef = useRef(false);   // the user tapped a mode before the default loaded
  const modeBlocks = shieldsApps(focusMode);
  // Hard is offered only on a phone with NFC, a registered tag and the shield extensions.
  const [nfcReady, setNfcReady] = useState(false);
  useEffect(() => {
    if (isPadDevice || !isHardLockReady()) return;
    let alive = true;
    isNFCSupported().then(ok => { if (alive) setNfcReady(ok); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  const hardOk = hardAvailable({ lockReady: isHardLockReady(), nfc: nfcReady, tags: nav.userTags.length });
  const modes  = pickableModes(hardOk);
  const startingRef = useRef(false);     // Start is checking Medium's setup (no double start)

  // Focus-Risk warning (optional; never blocks Start)
  const [riskFetch,     setRiskFetch]     = useState<RiskFetchState>({ status: 'idle' });
  const [riskDismissed, setRiskDismissed] = useState(false);

  // Load categories on mount
  useEffect(() => {
    refreshCategories();
  }, []);

  // Pre-filled category that wasn't in the cached list yet: select it once loaded.
  useEffect(() => {
    if (!prefill?.categoryId || selectedCategory) return;
    const cat = categories.find(c => c.id === prefill.categoryId);
    if (cat) { setSelectedCategory(cat); setScreenState('session-create'); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categories]);

  // Restore the last duration dialed on the wheels, then persist any change.
  useEffect(() => {
    (async () => {
      try {
        const saved = await AsyncStorage.getItem(LAST_DURATION_KEY);
        const n = saved ? parseInt(saved, 10) : NaN;
        if (Number.isFinite(n) && n > 0 && !prefill?.minutes) setDuration(n);   // a pre-filled length wins
      } catch {
        // ignore — fall back to the default duration
      }
      durationHydrated.current = true;
    })();
  }, []);

  useEffect(() => {
    if (!durationHydrated.current) return;
    AsyncStorage.setItem(LAST_DURATION_KEY, String(duration)).catch(() => {});
  }, [duration]);

  // Open with the last mode picked; the first time, Medium only when blocked
  // apps are already set up. Only a mode the user taps is saved, so the
  // first-time default follows their Screen Time setup until they choose.
  useEffect(() => {
    let alive = true;
    (async () => {
      let saved: string | null = null;
      try { saved = await AsyncStorage.getItem(FOCUS_MODE_STORAGE_KEY); } catch { /* none */ }
      let blockedAppsReady = false;
      const known = parseFocusMode(saved);
      if ((!known || (known === 'HARD' && !hardOk)) && screenTimeNativeReady()) {
        try {
          const [status, summary] = await Promise.all([getAuthorizationStatus(), getSelectionSummary()]);
          blockedAppsReady = status === 'approved' && summaryTotal(summary) > 0;
        } catch { /* treat as not set up */ }
      }
      if (alive && !modePickedRef.current) setFocusMode(initialFocusMode(saved, blockedAppsReady, hardOk));
    })();
    return () => { alive = false; };
  }, [hardOk]);   // a saved Hard waits for the tags and the NFC check

  const pickMode = (mode: FocusMode) => {
    modePickedRef.current = true;
    setFocusMode(mode);
    AsyncStorage.setItem(FOCUS_MODE_STORAGE_KEY, mode).catch(() => {});
  };

  useEffect(() => {
    if (!screenTimeNativeReady()) return;
    let alive = true;
    (async () => {
      try {
        const [status, summary] = await Promise.all([getAuthorizationStatus(), getSelectionSummary()]);
        if (!alive) return;
        setStStatus(status);
        setStSummary(summary);
      } catch {
        // ignore
      }
    })();
    return () => { alive = false; };
  }, []);

  const refreshCategories = useCallback(async () => {
    try {
      const cats = await apiFetch<SessionCategory[]>('/user/categories', nav.token);
      setCategories(cats);
      nav.updateUser({ categories: cats });
    } catch (err) {
      console.error('Failed to load categories:', err);
    }
  }, [nav.token]);

  const createNewCategory = async () => {
    if (!newCategoryName.trim()) {
      Alert.alert('Error', 'Please enter a category name');
      return;
    }
    if (categories.length >= 3) {
      Alert.alert('Limit reached', 'You can only have up to 3 categories.');
      return;
    }

    setIsCreatingCategory(true);
    try {
      const newCat = await apiFetch<SessionCategory>('/user/categories', nav.token, {
        method: 'POST',
        body: JSON.stringify({ name: newCategoryName.trim() }),
      });
      const updatedCategories = [...categories, newCat];
      setCategories(updatedCategories);
      nav.updateUser({ categories: updatedCategories });
      setNewCategoryName('');
      setSelectedCategory(newCat);
      setScreenState('session-create');
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to create category');
    } finally {
      setIsCreatingCategory(false);
    }
  };

  const selectCategory = (cat: SessionCategory) => {
    hSelection();
    setSelectedCategory(cat);
    setScreenState('session-create');
    setSessionName('');
  };

  const startEditCategory = (cat: SessionCategory) => {
    setEditingCategoryId(cat.id);
    setEditCategoryName(cat.name);
  };

  const cancelEditCategory = () => {
    setEditingCategoryId(null);
    setEditCategoryName('');
  };

  const saveEditCategory = async (cat: SessionCategory) => {
    const trimmed = editCategoryName.trim();
    if (!trimmed) {
      Alert.alert('Error', 'Please enter a category name');
      return;
    }
    if (trimmed === cat.name) {
      cancelEditCategory();
      return;
    }

    setIsSavingCategory(true);
    try {
      const updated = await apiFetch<SessionCategory>(`/user/categories/${cat.id}`, nav.token, {
        method: 'PATCH',
        body: JSON.stringify({ name: trimmed }),
      });
      const updatedCategories = categories.map(c => c.id === cat.id ? updated : c);
      setCategories(updatedCategories);
      nav.updateUser({ categories: updatedCategories });
      if (selectedCategory?.id === cat.id) setSelectedCategory(updated);
      cancelEditCategory();
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to rename category');
    } finally {
      setIsSavingCategory(false);
    }
  };

  const deleteCategory = (cat: SessionCategory) => {
    Alert.alert(
      'Delete category',
      `Delete "${cat.name}"? Past sessions will keep this category.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setDeletingCategoryId(cat.id);
            try {
              await apiFetch(`/user/categories/${cat.id}`, nav.token, { method: 'DELETE' });
              const updatedCategories = categories.filter(c => c.id !== cat.id);
              setCategories(updatedCategories);
              nav.updateUser({ categories: updatedCategories });
              if (selectedCategory?.id === cat.id) {
                setSelectedCategory(null);
                setScreenState('category-select');
              }
              if (editingCategoryId === cat.id) cancelEditCategory();
            } catch (err: any) {
              Alert.alert('Error', err?.message || 'Failed to delete category');
            } finally {
              setDeletingCategoryId(null);
            }
          },
        },
      ],
    );
  };

  const configureScreenTime = async () => {
    if (!screenTimeSupported()) return;
    if (!screenTimeNativeReady()) {
      Alert.alert(
        'Screen Time module not loaded',
        `The native module failed to load:\n\n${screenTimeLoadError()?.message ?? 'unknown'}\n\nThis usually means the build didn't include the module. Try rebuilding.`,
      );
      return;
    }
    setStBusy(true);
    try {
      let status = stStatus;
      if (status !== 'approved') {
        status = await requestAuthorization();
        setStStatus(status);
      }
      if (status !== 'approved') {
        Alert.alert(
          'Screen Time access needed',
          'Anchor needs Screen Time access to shield distracting apps during your sessions. You can enable it later in Settings.',
        );
        return;
      }
      const summary = await presentPicker();
      if (summary !== null) setStSummary(summary);
    } catch (err: any) {
      Alert.alert('Screen Time error', err?.message ?? 'Could not open the app picker.');
    } finally {
      setStBusy(false);
    }
  };

  const pomoDuration = pomoPreset.work * pomoRounds;

  // ── Custom Breaks ──
  // A planned break must start before the session ends: startAfter ≤ duration − 1.
  const maxBreakStart  = Math.max(1, duration - 1);
  const draftAfterShown = Math.min(Math.max(1, draftAfter), maxBreakStart);
  const draftTaken     = plannedBreaks.some(b => b.startAfter === draftAfterShown);
  const canAddBreak    = duration >= 2 && plannedBreaks.length < MAX_PLANNED_BREAKS && !draftTaken;
  const odEnabled      = odMaxBreaks > 0 && odMaxMinutes > 0;   // either at 0 → off

  const addPlannedBreak = () => {
    if (!canAddBreak) return;
    hLight();
    const next = [...plannedBreaks, { startAfter: draftAfterShown, duration: draftLength }]
      .sort((a, b) => a.startAfter - b.startAfter);
    setPlannedBreaks(next);
    // Suggest the next slot 25 min later (the stepper clamps it to the session).
    setDraftAfter(draftAfterShown + 25);
  };

  const removePlannedBreak = (startAfter: number) => {
    hLight();
    setPlannedBreaks(prev => prev.filter(b => b.startAfter !== startAfter));
  };

  // Only Countdown sessions with something set up get a plan; otherwise nothing
  // is passed and the session behaves exactly as before.
  const breakPlan: BreakPlan | null =
    !pomodoro && (plannedBreaks.length > 0 || odEnabled)
      ? {
          planned:               plannedBreaks,
          allowance:             odEnabled ? { maxBreaks: odMaxBreaks, maxMinutes: odMaxMinutes } : null,
          // Only a Medium session blocks apps, so only it has anything to unlock.
          unlockAppsDuringBreak: modeBlocks && unlockApps,
        }
      : null;
  const breakIssue = !pomodoro ? plannedBreaksIssue(plannedBreaks, duration) : null;

  // ── Focus-Risk ──
  // One prediction per distinct setup (category · length · mode), debounced.
  // Loading, errors and "not enough data" render nothing: the warning is an
  // optional hint and must never get between the user and Start.
  const riskSetup: SessionSetup | null =
    selectedCategory && screenState === 'session-create'
      ? {
          categoryId:     selectedCategory.id,
          plannedMinutes: pomodoro ? pomoDuration : duration,
          pomodoro,
          timezone:       Intl.DateTimeFormat().resolvedOptions().timeZone,
        }
      : null;
  const riskKey = riskRequestKey(riskSetup);
  const riskSetupRef = useRef(riskSetup);
  riskSetupRef.current = riskSetup;

  useEffect(() => {
    if (!riskKey || !nav.token || nav.hasLiveSession) { setRiskFetch({ status: 'idle' }); return; }
    let alive = true;
    const timer = setTimeout(() => {
      const setup = riskSetupRef.current;
      if (!setup) return;
      setRiskFetch({ status: 'loading', key: riskKey });
      fetchFocusRisk(setup, nav.token)
        .then(prediction => { if (alive) setRiskFetch({ status: 'ready', key: riskKey, prediction }); })
        .catch(err => {
          console.warn('[focus-risk] prediction unavailable', err?.message ?? err);
          if (alive) setRiskFetch({ status: 'error', key: riskKey });
        });
    }, RISK_DEBOUNCE_MS);
    return () => { alive = false; clearTimeout(timer); };
  }, [riskKey, nav.token, nav.hasLiveSession]);

  const riskView = riskNoticeView(riskFetch, riskKey, riskDismissed, riskSetup);
  // Linked to the started session server-side so live predictions can be
  // checked against real outcomes. Only sent while it matches this setup.
  const riskPredictionId =
    riskFetch.status === 'ready' && riskFetch.key === riskKey ? riskFetch.prediction.id : null;

  const applyRiskAction = (action: RiskAction) => {
    hLight();
    if (action.kind === 'use_minutes') setDuration(action.minutes);
    else setPomodoro(true);
    setRiskDismissed(true);
  };

  const startParams = selectedCategory ? {
    categoryId:    selectedCategory.id,
    customName:    sessionName || 'Untitled',
    timerMode:     'COUNTDOWN',
    plannedDuration: String(pomodoro ? pomoDuration : duration),
    pomodoro:      String(pomodoro),
    pomodoroWork:  String(pomoPreset.work),
    pomodoroBreak: String(pomoPreset.brk),
    blockedApps:   '',
    focusMode,
    ...(breakPlan ? { breakPlan: JSON.stringify(breakPlan) } : {}),
    ...(riskPredictionId ? { riskPredictionId } : {}),
    // Links the session to its block: the server marks it IN_PROGRESS, then
    // DONE / back to PLANNED when the session ends (onPlannedSessionEnded).
    ...(prefill?.planBlockId ? { planBlockId: prefill.planBlockId } : {}),
  } : null;

  // Medium and Hard block apps, so they need Screen Time access and at least one
  // blocked app. Reads the live state (the user may have changed it in
  // Settings), then explains what's missing and opens the setup.
  const blockingReady = async (): Promise<boolean> => {
    let status = stStatus;
    let summary = stSummary;
    if (screenTimeNativeReady()) {
      try {
        [status, summary] = await Promise.all([getAuthorizationStatus(), getSelectionSummary()]);
        setStStatus(status);
        setStSummary(summary);
      } catch { /* use what we have */ }
    }
    const issue = mediumStartIssue({
      supported: screenTimeSupported(), status, blockedCount: summaryTotal(summary),
    });
    if (!issue) return true;
    hWarning();
    Alert.alert(
      issue === 'NO_ACCESS' ? 'Screen Time access needed' : 'Choose apps to block',
      issue === 'NO_ACCESS'
        ? `${modeLabel(focusMode)} blocks your chosen apps, so Anchor needs Screen Time access first. You can also pick Easy to focus without blocking.`
        : `${modeLabel(focusMode)} blocks the apps you choose. Pick at least one app, category or site first, or pick Easy to focus without blocking.`,
      [
        { text: 'Not now', style: 'cancel' },
        { text: issue === 'NO_ACCESS' ? 'Allow access' : 'Choose apps', onPress: () => { configureScreenTime(); } },
      ],
    );
    return false;
  };

  // After a Hard strike the apps stay blocked until that session's planned end
  // or a scan of the user's tag. A new Hard session can't start until then.
  const hardLockFree = async (): Promise<boolean> => {
    const lock = await getHardLock().catch(() => null);
    if (!lock) return true;
    hWarning();
    const blocked = `Your last Hard session blocks your apps until ${clockTime(lock.endsAtMs)}.`;
    if (await getStrikeLockEnd() === null) {
      Alert.alert('Apps still blocked', `${blocked} You can start a new one after that, or pick another mode now.`);
      return false;
    }
    Alert.alert('Apps still blocked', `${blocked} Scan your NFC tag to unblock them and start a new one, or pick another mode.`, [
      { text: 'Not now', style: 'cancel' },
      {
        text: 'Scan tag',
        onPress: async () => {
          if (await unlockStrikeWithTag(nav.userTags.map(t => t.tagId.uid))) {
            Alert.alert('Apps unblocked', 'You can start a new Hard session now.');
          }
        },
      },
    ]);
    return false;
  };

  // Blocks Start while a planned break no longer fits (e.g. the session was
  // shortened), or while Medium's blocked apps aren't set up.
  const startTo = async (screen: 'ActiveSession' | 'NFCScan') => {
    if (!startParams || startingRef.current) return;
    if (breakIssue) {
      Alert.alert('Check your breaks', breakIssue);
      return;
    }
    startingRef.current = true;
    try {
      if (modeBlocks && !(await blockingReady())) return;
      if (focusMode === 'HARD' && !(await hardLockFree())) return;
      hMedium();
      nav.navigate(screen, startParams);
    } finally {
      startingRef.current = false;
    }
  };

  // ✕: back to where New Session was opened from (the Dashboard if nothing is below).
  const close = () => { if (nav.canGoBack) nav.goBack(); else nav.reset('Dashboard'); };

  // Only one session at a time: while one runs in the background, offer the way back.
  if (nav.hasLiveSession) {
    return (
      <View style={styles.screen}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backBtn} onPress={close} accessibilityLabel="Close">
            <Ionicons name="close" size={24} color={colors.ink} />
          </TouchableOpacity>
          <Text style={styles.title}>New Session</Text>
          <View style={styles.headerSpacer} />
        </View>
        <View style={[styles.body, { paddingHorizontal: spacing.xl + sidePadding }]}>
          <Card style={styles.toggleCard} padding={spacing.lg}>
            <View style={styles.toggleInfo}>
              <Text style={styles.toggleTitle}>Session in progress</Text>
              <Text style={styles.toggleSub}>Finish or stop your current session before starting a new one.</Text>
            </View>
            <Ionicons name="timer-outline" size={26} color={colors.ink} />
          </Card>
          <GlassButton
            style={styles.nfcBtn}
            onPress={() => { hMedium(); nav.navigate('ActiveSession'); }}
            activeOpacity={0.8}
          >
            <Text style={styles.nfcBtnText}>Return to session</Text>
          </GlassButton>
        </View>
      </View>
    );
  }

  if (screenState === 'category-select') {
    return (
      <View style={styles.screen}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backBtn} onPress={close} accessibilityLabel="Close">
            <Ionicons name="close" size={24} color={colors.ink} />
          </TouchableOpacity>
          <Text style={styles.title}>Session Categories</Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView contentContainerStyle={[styles.body, { paddingHorizontal: spacing.xl + sidePadding }]} showsVerticalScrollIndicator={false}>
          <SectionLabel noTopMargin>Your Categories</SectionLabel>
          
          {categories.length === 0 ? (
            <Text style={styles.emptyText}>No categories yet. Create one to get started!</Text>
          ) : (
            <View style={styles.categoryGrid}>
              {categories.map(cat => (
                <View key={cat.id} style={styles.categoryCard}>
                  {editingCategoryId === cat.id ? (
                    <View style={styles.categoryEditWrap}>
                      <TextInput
                        style={styles.categoryEditInput}
                        value={editCategoryName}
                        onChangeText={setEditCategoryName}
                        autoFocus
                        maxLength={100}
                        editable={!isSavingCategory}
                      />
                      <View style={styles.categoryEditActions}>
                        <TouchableOpacity
                          style={styles.categoryEditBtn}
                          onPress={() => saveEditCategory(cat)}
                          disabled={isSavingCategory}
                          hitSlop={8}
                        >
                          <Ionicons name="checkmark" size={20} color={colors.success} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.categoryEditBtn}
                          onPress={cancelEditCategory}
                          disabled={isSavingCategory}
                          hitSlop={8}
                        >
                          <Ionicons name="close" size={20} color={colors.muted} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : (
                    <>
                      <TouchableOpacity
                        style={styles.categoryCardBody}
                        onPress={() => selectCategory(cat)}
                        activeOpacity={0.75}
                      >
                        <Ionicons name="folder" size={32} color={colors.ink} />
                        <Text style={styles.categoryName}>{cat.name}</Text>
                      </TouchableOpacity>
                      <View style={styles.categoryCardActions}>
                        <GlassButton
                          style={styles.categoryActionBtn}
                          onPress={() => startEditCategory(cat)}
                          activeOpacity={0.7}
                        >
                          <Text style={styles.categoryActionBtnText}>Rename</Text>
                        </GlassButton>
                        <GlassButton
                          style={styles.categoryActionBtn}
                          onPress={() => deleteCategory(cat)}
                          disabled={deletingCategoryId === cat.id}
                          activeOpacity={0.7}
                        >
                          <Text style={[styles.categoryActionBtnText, styles.categoryActionBtnTextDanger]}>Delete</Text>
                        </GlassButton>
                      </View>
                    </>
                  )}
                </View>
              ))}
            </View>
          )}

          <SectionLabel>Create New Category</SectionLabel>
          {categories.length >= 3 ? (
            <Text style={styles.emptyText}>You've reached the maximum of 3 categories.</Text>
          ) : (
            <Card style={styles.createCard} padding={spacing.md}>
              <TextInput
                style={styles.input}
                placeholder="Category name (e.g., Work, Fitness, Learning)"
                placeholderTextColor={colors.muted}
                value={newCategoryName}
                onChangeText={setNewCategoryName}
                editable={!isCreatingCategory}
                maxLength={100}
              />
              <GlassButton
                style={[styles.createBtn, isCreatingCategory && styles.createBtnDisabled]}
                onPress={createNewCategory}
                disabled={isCreatingCategory}
                activeOpacity={0.8}
              >
                <Text style={styles.createBtnText}>
                  {isCreatingCategory ? 'Creating...' : 'Create Category'}
                </Text>
              </GlassButton>
            </Card>
          )}

          <View style={{ height: 40 }} />
        </ScrollView>
      </View>
    );
  }

  if (!selectedCategory) return null;

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => setScreenState('category-select')}>
          <Ionicons name="arrow-back" size={24} color={colors.ink} />
        </TouchableOpacity>
        <Text style={styles.title}>New Session</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        ref={bodyScrollRef}
        contentContainerStyle={[styles.body, { paddingHorizontal: spacing.xl + sidePadding }]}
        showsVerticalScrollIndicator={false}
      >

        {prefill?.source && (
          <View style={styles.planBanner}>
            <Ionicons name={prefill.source === 'plan' ? 'calendar-outline' : 'sparkles-outline'} size={14} color={ui.color.plan.text} />
            <Text style={styles.planBannerText} numberOfLines={1}>
              {[prefill.source === 'plan' ? 'From your plan' : 'Suggested', prefill.name, prefill.time].filter(Boolean).join(' · ')}
            </Text>
          </View>
        )}

        {/* Category badge */}
        <Card style={styles.categoryBadge} padding={spacing.md}>
          <Ionicons name="folder" size={20} color={colors.ink} />
          <Text style={styles.categoryBadgeText}>{selectedCategory.name}</Text>
        </Card>

        {/* Session name input */}
        <SectionLabel>Session Name</SectionLabel>
        <TextInput
          style={styles.sessionNameInput}
          placeholder="e.g., Morning Work Session"
          placeholderTextColor={colors.muted}
          value={sessionName}
          onChangeText={setSessionName}
          maxLength={100}
        />

        {/* Focus mode (docs/focus-modes.md). Hard is offered only where it can work. */}
        <SectionLabel>Focus Mode</SectionLabel>
        <View style={styles.durationRow}>
          {modes.map(m => {
            const active = m.key === focusMode;
            return (
              <GlassButton
                key={m.key}
                style={[styles.durationChip, active && styles.durationChipActive]}
                onPress={() => {
                  hSelection();
                  pickMode(m.key);
                }}
                activeOpacity={0.75}
                accessibilityLabel={`${m.label} mode`}
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.durationChipText, active && styles.durationChipTextActive]}>
                  {m.label}
                </Text>
              </GlassButton>
            );
          })}
        </View>
        <Text style={styles.modeDescription}>
          {modes.find(m => m.key === focusMode)?.description}
        </Text>

        {/* Duration (non-Pomodoro) OR Preset + Total Duration (Pomodoro) */}
        {!pomodoro ? (
          <>
            <SectionLabel>Duration</SectionLabel>
            <View style={styles.wheelRow}>
              <WheelPicker
                values={HOURS}
                selectedValue={Math.floor(duration / 60)}
                unit="hours"
                width={150}
                onChange={h => setDuration(h * 60 + (duration % 60))}
                onInteractionStart={() => freezeBody(true)}
                onInteractionEnd={() => freezeBody(false)}
              />
              <WheelPicker
                values={MINUTES}
                selectedValue={duration % 60}
                unit="min"
                width={150}
                onChange={m => setDuration(Math.floor(duration / 60) * 60 + m)}
                onInteractionStart={() => freezeBody(true)}
                onInteractionEnd={() => freezeBody(false)}
              />
            </View>
          </>
        ) : (
          <>
            <SectionLabel>Pomodoro Preset</SectionLabel>
            <View style={styles.durationRow}>
              {POMO_PRESETS.map(p => (
                <GlassButton
                  key={p.label}
                  style={[styles.durationChip, pomoPreset.label === p.label && styles.durationChipActive]}
                  onPress={() => { hSelection(); setPomoPreset(p); }}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.durationChipText, pomoPreset.label === p.label && styles.durationChipTextActive]}>
                    {p.label}
                  </Text>
                </GlassButton>
              ))}
            </View>

            <SectionLabel>Total Duration</SectionLabel>
            <Text style={styles.durationBig}>
              {pomoDuration} <Text style={styles.durationUnit}>min</Text>
            </Text>
            <View style={styles.durationRow}>
              {[1, 2, 3, 4].map(r => (
                <GlassButton
                  key={r}
                  style={[styles.durationChip, pomoRounds === r && styles.durationChipActive]}
                  onPress={() => { hSelection(); setPomoRounds(r); }}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.durationChipText, pomoRounds === r && styles.durationChipTextActive]}>
                    {pomoPreset.work * r}
                  </Text>
                </GlassButton>
              ))}
            </View>
          </>
        )}

        {/* Pomodoro toggle */}
        <Card style={styles.toggleCard} padding={spacing.lg}>
          <View style={styles.toggleInfo}>
            <Text style={styles.toggleTitle}>Pomodoro Mode</Text>
            <Text style={styles.toggleSub}>
              {pomodoro
                ? `${pomoPreset.work} min focus · ${pomoPreset.brk} min break`
                : '25 min focus · 5 min break'}
            </Text>
          </View>
          <Switch value={pomodoro} onValueChange={v => { hLight(); setPomodoro(v); }} trackColor={{ true: colors.ink }} thumbColor={colors.white} />
        </Card>

        {/* Custom Breaks — Countdown sessions only */}
        {!pomodoro && (
          <>
            <SectionLabel>Breaks</SectionLabel>

            <Card style={styles.breakCard} padding={spacing.lg}>
              <Text style={styles.toggleTitle}>Planned breaks</Text>
              <Text style={styles.toggleSub}>Start times count minutes of focus.</Text>

              {plannedBreaks.length === 0 ? (
                <Text style={styles.breakEmpty}>No planned breaks</Text>
              ) : (
                <View style={styles.breakList}>
                  {plannedBreaks.map((b, i) => {
                    const pastEnd = b.startAfter >= duration;
                    return (
                      <View key={b.startAfter} style={styles.breakRow}>
                        <View style={styles.breakIndex}>
                          <Text style={styles.breakIndexText}>{i + 1}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.breakRowText}>
                            After {b.startAfter} min, {b.duration} min long
                          </Text>
                          {pastEnd && (
                            <Text style={styles.breakRowError}>Starts after the session ends</Text>
                          )}
                        </View>
                        <TouchableOpacity
                          onPress={() => removePlannedBreak(b.startAfter)}
                          hitSlop={8}
                          accessibilityLabel={`Remove break after ${b.startAfter} minutes`}
                        >
                          <Ionicons name="close-circle" size={22} color={colors.muted} />
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </View>
              )}

              {plannedBreaks.length < MAX_PLANNED_BREAKS ? (
                <View style={styles.breakDraft}>
                  <Stepper
                    label="Start after"
                    value={draftAfterShown}
                    min={1}
                    max={maxBreakStart}
                    step={5}
                    unit="min"
                    onChange={setDraftAfter}
                  />
                  <Stepper
                    label="Length"
                    value={draftLength}
                    min={BREAK_LEN_MIN}
                    max={BREAK_LEN_MAX}
                    unit="min"
                    onChange={setDraftLength}
                  />
                  {draftTaken && (
                    <Text style={styles.breakRowError}>A break already starts at {draftAfterShown} min.</Text>
                  )}
                  {duration < 2 && (
                    <Text style={styles.breakRowError}>Make the session at least 2 min to add breaks.</Text>
                  )}
                  <GlassButton
                    style={[styles.createBtn, styles.breakAddBtn, !canAddBreak && styles.createBtnDisabled]}
                    onPress={addPlannedBreak}
                    disabled={!canAddBreak}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.createBtnText}>Add break</Text>
                  </GlassButton>
                </View>
              ) : (
                <Text style={styles.breakEmpty}>Maximum of {MAX_PLANNED_BREAKS} planned breaks reached.</Text>
              )}
            </Card>

            <Card style={styles.breakCard} padding={spacing.lg}>
              <Text style={styles.toggleTitle}>On-demand breaks</Text>
              <Text style={styles.toggleSub}>
                {odEnabled
                  ? `Up to ${odMaxBreaks} break${odMaxBreaks === 1 ? '' : 's'}, ${odMaxMinutes} min in total`
                  : 'Off — set both to more than 0 to allow them'}
              </Text>
              <View style={styles.breakDraft}>
                <Stepper
                  label="Max breaks"
                  value={odMaxBreaks}
                  min={0}
                  max={OD_MAX_BREAKS_LIMIT}
                  onChange={setOdMaxBreaks}
                />
                <Stepper
                  label="Max total"
                  value={odMaxMinutes}
                  min={0}
                  max={OD_MAX_MINUTES_LIMIT}
                  step={5}
                  unit="min"
                  onChange={setOdMaxMinutes}
                />
              </View>
            </Card>

            {modeBlocks && <Card style={styles.toggleCard} padding={spacing.lg}>
              <View style={styles.toggleInfo}>
                <Text style={styles.toggleTitle}>Unlock blocked apps during breaks</Text>
                <Text style={styles.toggleSub}>
                  {unlockApps ? 'Blocked apps open up while you’re on a break' : 'Apps stay blocked during breaks'}
                </Text>
              </View>
              <Switch value={unlockApps} onValueChange={v => { hLight(); setUnlockApps(v); }} trackColor={{ true: colors.ink }} thumbColor={colors.white} />
            </Card>}
          </>
        )}

        {/* Screen Time real blocking (iOS only) — for the modes that block apps */}
        {screenTimeSupported() && modeBlocks && (
          <>
            <SectionLabel>Screen Time Shield</SectionLabel>
            <GlassButton
              style={styles.stCard}
              onPress={configureScreenTime}
              activeOpacity={0.85}
              disabled={stBusy}
            >
              <View style={styles.stIconWrap}>
                <Ionicons name="shield-checkmark-outline" size={22} color={colors.ink} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.stTitle}>
                  {summaryTotal(stSummary) > 0 ? 'Apps blocked by iOS' : 'Configure blocked apps'}
                </Text>
                <Text style={styles.stSub} numberOfLines={1}>
                  {stStatus !== 'approved'
                    ? 'Tap to grant Screen Time access'
                    : formatSummary(stSummary)}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </GlassButton>
          </>
        )}

        {/* Focus-Risk warning — dismissible; Start below always stays available. */}
        {riskView.visible && (
          <FocusRiskNotice
            view={riskView}
            onDismiss={() => { hLight(); setRiskDismissed(true); }}
            onAction={applyRiskAction}
          />
        )}

        {/* Actions — with a registered tag, NFC is required to start; without
            one, the session starts with no taps. Only Hard needs the tag to
            end early (docs/focus-modes.md). iPads have no NFC hardware,
            so they always take the no-tap path. */}
        {nav.userTags.length > 0 && !isPadDevice ? (
          <GlassButton
            style={styles.nfcBtn}
            onPress={() => startTo('NFCScan')}
            activeOpacity={0.8}
          >
            <Text style={styles.nfcBtnText}>Start with NFC</Text>
          </GlassButton>
        ) : (
          <>
            <GlassButton
              style={styles.nfcBtn}
              onPress={() => startTo('ActiveSession')}
              activeOpacity={0.8}
            >
              <Text style={styles.nfcBtnText}>Start</Text>
            </GlassButton>
            {!isPadDevice && (
              <TouchableOpacity style={styles.skipBtn} onPress={() => nav.navigate('NFCSetup', { from: 'CreateSession' })} activeOpacity={0.7}>
                <Text style={styles.skipBtnText}>Add an NFC tag</Text>
              </TouchableOpacity>
            )}
          </>
        )}
        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },
  header:  {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingTop: Platform.OS === 'ios' ? 60 : 44,
    paddingBottom: spacing.md, backgroundColor: colors.bg,
  },
  backBtn:      { width: 40, height: 40, justifyContent: 'center' },
  title:        { fontSize: fontSize.xl, fontWeight: '700', color: colors.ink },
  headerSpacer: { width: 40 },
  body:         { paddingHorizontal: spacing.xl, paddingTop: spacing.sm },

  emptyText: { fontSize: fontSize.md, color: colors.muted, textAlign: 'center', marginTop: spacing.lg },
  categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginBottom: spacing.lg },
  categoryCard: {
    flex: 0.45,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.sm,
    backgroundColor: colors.border,
    borderRadius: radii.lg,
  },
  categoryCardActions: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  categoryActionBtn: {
    paddingVertical: spacing.xxs,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.full,
    backgroundColor: colors.card,
  },
  categoryActionBtnText: { fontSize: fontSize.xs, fontWeight: '600', color: colors.inkSoft },
  categoryActionBtnTextDanger: { color: colors.danger },
  categoryCardBody: { alignItems: 'center', justifyContent: 'center' },
  categoryName: { fontSize: fontSize.md, fontWeight: '600', color: colors.ink, marginTop: spacing.sm },

  categoryEditWrap: { alignItems: 'center' },
  categoryEditInput: {
    width: '100%',
    borderWidth: 1,
    borderColor: colors.ink,
    borderRadius: radii.md,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    fontSize: fontSize.md,
    color: colors.ink,
    backgroundColor: colors.card,
    textAlign: 'center',
  },
  categoryEditActions: { flexDirection: 'row', gap: spacing.lg, marginTop: spacing.sm },
  categoryEditBtn: { padding: spacing.xs },

  createCard: { marginBottom: spacing.lg },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    fontSize: fontSize.md,
    color: colors.ink,
    marginBottom: spacing.md,
  },
  createBtn: {
    backgroundColor: colors.ink,
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  createBtnDisabled: { opacity: 0.6 },
  createBtnText: { color: colors.white, fontSize: fontSize.md, fontWeight: '600' },

  planBanner: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md,
    paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radii.md,
    backgroundColor: ui.color.plan.bg, borderWidth: 1, borderColor: ui.color.plan.border,
  },
  planBannerText: { flex: 1, fontSize: fontSize.sm, fontWeight: '600', color: ui.color.plan.text },
  categoryBadge: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.lg },
  categoryBadgeText: { fontSize: fontSize.lg - 1, fontWeight: '600', color: colors.ink },

  sessionNameInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    fontSize: fontSize.md,
    color: colors.ink,
    marginBottom: spacing.md,
  },

  durationBig:  { fontSize: 60, fontWeight: '700', color: colors.ink, textAlign: 'center', marginVertical: 6 },
  durationUnit: { fontSize: 22, fontWeight: '400', color: colors.muted },
  wheelRow:     { flexDirection: 'row', justifyContent: 'center', marginVertical: spacing.sm },
  durationRow:  { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm + 2, justifyContent: 'center', marginBottom: spacing.xs },
  durationChip:           { paddingVertical: spacing.sm, paddingHorizontal: 18, borderRadius: radii.full, backgroundColor: colors.border },
  durationChipActive:     { backgroundColor: colors.ink },
  durationChipText:       { fontSize: fontSize.sm + 1, fontWeight: '600', color: colors.inkSoft },
  durationChipTextActive: { color: colors.white },
  modeDescription:        { fontSize: fontSize.sm, color: colors.muted, textAlign: 'center', marginTop: spacing.xs },

  toggleCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.sm },
  toggleInfo: { flex: 1 },
  toggleTitle: { fontSize: fontSize.lg - 1, fontWeight: '600', color: colors.ink },
  toggleSub:   { fontSize: fontSize.sm, color: colors.muted, marginTop: 2 },

  // Custom Breaks
  breakCard:      { marginBottom: spacing.sm },
  breakEmpty:     { fontSize: fontSize.sm, color: colors.muted, marginTop: spacing.md },
  breakList:      { marginTop: spacing.md, gap: spacing.sm },
  breakRow:       {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    backgroundColor: colors.border, borderRadius: radii.md,
    paddingVertical: spacing.sm, paddingHorizontal: spacing.md,
  },
  breakIndex:     {
    width: 24, height: 24, borderRadius: 12, backgroundColor: colors.ink,
    alignItems: 'center', justifyContent: 'center',
  },
  breakIndexText: { fontSize: fontSize.xs, fontWeight: '700', color: colors.white },
  breakRowText:   { fontSize: fontSize.md, fontWeight: '600', color: colors.ink },
  breakRowError:  { fontSize: fontSize.sm, color: colors.danger, marginTop: 2 },
  breakDraft:     { marginTop: spacing.md, gap: spacing.sm },
  breakAddBtn:    { marginTop: spacing.xs },

  stepperRow:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepperLabel:    { fontSize: fontSize.md, color: colors.inkSoft },
  stepperControls: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  stepperBtn:      {
    width: 34, height: 34, borderRadius: radii.full, backgroundColor: colors.border,
    alignItems: 'center', justifyContent: 'center',
  },
  stepperBtnDisabled: { opacity: 0.4 },
  stepperValue:    { minWidth: 64, textAlign: 'center', fontSize: fontSize.md, fontWeight: '700', color: colors.ink },

  stCard:    {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: colors.border, borderRadius: radii.lg,
    paddingVertical: spacing.md, paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  stIconWrap: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: colors.white,
    alignItems: 'center', justifyContent: 'center',
  },
  stTitle:   { fontSize: fontSize.md, fontWeight: '600', color: colors.ink },
  stSub:     { fontSize: fontSize.sm, color: colors.muted, marginTop: 2 },

  nfcBtn:      { backgroundColor: colors.ink, borderRadius: radii.lg, paddingVertical: 16, alignItems: 'center', marginTop: 28 },
  nfcBtnText:  { color: colors.white, fontSize: fontSize.lg - 1, fontWeight: '700' },
  skipBtn:     { alignItems: 'center', paddingVertical: 14, marginTop: spacing.sm + 2 },
  skipBtnText: { fontSize: fontSize.md, color: colors.muted, fontWeight: '500' },
});
