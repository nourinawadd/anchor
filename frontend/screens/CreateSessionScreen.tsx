import React, { useEffect, useRef, useState, useCallback } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Platform, Alert, Keyboard } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { NavProps, NavParams } from '../App';
import Card from '../components/Card';
import SubjectPills from '../components/session/SubjectPills';
import DurationDial from '../components/session/DurationDial';
import SetupRows from '../components/session/SetupRows';
import StartBar, { PrimaryButton } from '../components/session/StartBar';
import TimeSheet from '../components/session/TimeSheet';
import FocusModeSheet from '../components/session/FocusModeSheet';
import BreaksSheet from '../components/session/BreaksSheet';
import SessionTypeToggle from '../components/session/SessionTypeToggle';
import RecallWarmup from '../components/recall/RecallWarmup';
import CategoryStep from '../components/session/CategoryStep';
import { colors, spacing, radii, fontSize, ui } from '../constants/theme';
import { apiFetch } from '../api/client';
import { hSelection, hLight, hMedium, hWarning } from '../utils/haptics';
import { isPadDevice, useResponsive } from '../utils/responsive';
import { isNFCSupported } from '../utils/nfc';
import { SessionCategory } from '../store/user';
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
import { getDueCards } from '../api/recall';
import { initialSessionType, SESSION_TYPE_STORAGE_KEY, type DueCards, type SessionType } from '../utils/recall';
import { clockTime } from '../utils/hardLock';
import { getStrikeLockEnd, unlockStrikeWithTag } from '../utils/strikeLock';
import {
  pickableModes, hardAvailable, modeLabel, DEFAULT_FOCUS_MODE, FOCUS_MODE_STORAGE_KEY, parseFocusMode, shieldsApps,
  initialFocusMode, mediumStartIssue, type FocusMode,
} from '../utils/focusMode';
import {
  nextDuration, prevDuration, formatMinutes, plannedBreaksIssue, buildBreakPlan, breaksSummary, resolveCategory,
  POMO_PRESETS, POMO_ROUNDS_MIN, POMO_ROUNDS_MAX,
  type BreakKind, type OnDemand, type PlannedBreak, type PomoPreset,
} from '../utils/sessionSetup';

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

// Focus-Risk: wait for the user to stop adjusting before asking the server.
const RISK_DEBOUNCE_MS = 600;

// Remember the last duration set (like the iOS Clock timer).
const LAST_DURATION_KEY = '@anchor:lastDuration';

// The category of the last session set up on this device.
const LAST_CATEGORY_KEY = '@anchor:lastCategory';
const saveLastCategory = (id: string) => { AsyncStorage.setItem(LAST_CATEGORY_KEY, id).catch(() => {}); };

// iOS won't present the Screen Time picker while a sheet is still closing. The
// sheet says when it has closed; this is only in case it never does.
const SHEET_CLOSE_MAX_MS = 1500;

// The warm-up isn't shown again when the user comes straight back (e.g. from a
// cancelled NFC scan) and taps Start again.
const WARMUP_REPEAT_MS = 10 * 60_000;
let warmupDoneAtMs = 0;

type ScreenState = 'category-select' | 'session-create';
type OpenSheet = 'time' | 'mode' | 'breaks' | null;

export default function CreateSessionScreen({ nav }: { nav: NavProps }) {
  const { sidePadding } = useResponsive();
  const [prefill] = useState(() => readPrefill(nav.params));   // read once, on mount
  const [screenState, setScreenState] = useState<ScreenState>('session-create');
  const [sheet, setSheet] = useState<OpenSheet>(null);
  const openSheet  = (s: OpenSheet) => { Keyboard.dismiss(); setSheet(s); };
  const closeSheet = () => setSheet(null);

  const [categories, setCategories] = useState<SessionCategory[]>(nav.user.categories || []);
  const [selectedCategory, setSelectedCategory] = useState<SessionCategory | null>(
    () => (nav.user.categories ?? []).find(c => c.id === prefill?.categoryId) ?? null);
  // What the default category waits for (resolveCategory).
  const [savedCategoryId, setSavedCategoryId] = useState<string | null | undefined>(undefined);
  const [categoriesRefreshed, setCategoriesRefreshed] = useState(false);
  const categoryEdits = useRef(0);   // categories added, renamed or deleted here
  const [deletingCategoryId, setDeletingCategoryId] = useState<string | null>(null);
  const [sessionName, setSessionName] = useState(prefill?.name ?? '');

  const [duration, setDuration] = useState(() =>
    prefill?.minutes ?? (DURATIONS.includes(nav.user.preferredDuration) ? nav.user.preferredDuration : 25),
  );
  const durationHydrated = useRef(false);
  // One kind of breaks at a time. Each kind keeps its own settings, so
  // switching between them never loses what was set up.
  const [breakKind,  setBreakKind]  = useState<BreakKind>(() =>
    !prefill?.minutes && nav.user.pomodoroEnabled ? 'pomodoro' : 'none');
  const pomodoro = breakKind === 'pomodoro';
  const [pomoPreset, setPomoPreset] = useState<PomoPreset>(POMO_PRESETS[0]);
  const [pomoRounds, setPomoRounds] = useState(2);
  const [stSummary, setStSummary]   = useState<ScreenTimeSelectionSummary | null>(null);
  const [stStatus,  setStStatus]    = useState<ScreenTimeAuthStatus>('notDetermined');
  /** Set while the Blocked apps row waits for its sheet to finish closing. */
  const modeSheetClosedRef = useRef<(() => void) | null>(null);

  // "My own" breaks (Countdown only, docs/custom-breaks.md)
  const [plannedBreaks, setPlannedBreaks] = useState<PlannedBreak[]>([]);
  const [onDemand,      setOnDemand]      = useState<OnDemand>({ on: false, maxBreaks: 2, maxMinutes: 10 });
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
  // Study or Other (docs/gamification.md §3): the last choice, Study the first time.
  const fromPlan = prefill?.source === 'plan';
  const [sessionType, setSessionType] = useState<SessionType>('STUDY');
  const typePickedRef = useRef(false);
  useEffect(() => {
    AsyncStorage.getItem(SESSION_TYPE_STORAGE_KEY)
      .then(saved => { if (!typePickedRef.current) setSessionType(initialSessionType(saved, fromPlan)); })
      .catch(() => {});
  }, [fromPlan]);
  const pickSessionType = (t: SessionType) => {
    typePickedRef.current = true;
    setSessionType(t);
    AsyncStorage.setItem(SESSION_TYPE_STORAGE_KEY, t).catch(() => {});
  };

  // Recall Cards due now, shown when a Study session is started. Optional: while
  // loading, or if it fails, the session simply starts without them.
  const [due, setDue] = useState<DueCards | null>(null);
  const [warmupTo, setWarmupTo] = useState<'ActiveSession' | 'NFCScan' | null>(null);
  useEffect(() => {
    if (!nav.token || nav.hasLiveSession || prefill?.source === 'suggestion') return;
    let alive = true;
    getDueCards(nav.token).then(d => { if (alive && Array.isArray(d?.cards)) setDue(d); }).catch(() => {});
    return () => { alive = false; };
  }, [nav.token, nav.hasLiveSession, prefill]);

  const startingRef = useRef(false);     // Start is checking Medium's setup (no double start)

  // Focus-Risk warning (optional; never blocks Start)
  const [riskFetch,     setRiskFetch]     = useState<RiskFetchState>({ status: 'idle' });
  const [riskDismissed, setRiskDismissed] = useState(false);

  // Load categories and the last one used, on mount
  useEffect(() => {
    refreshCategories();
    AsyncStorage.getItem(LAST_CATEGORY_KEY).then(setSavedCategoryId, () => setSavedCategoryId(null));
  }, []);

  // Selects a category when none is, or when the selected one is gone. A value
  // that loads late never replaces one the user already tapped.
  useEffect(() => {
    setSelectedCategory(current => resolveCategory({
      categories, current, prefillId: prefill?.categoryId ?? null,
      savedId: savedCategoryId, refreshed: categoriesRefreshed,
    }));
    if (categoriesRefreshed && categories.length === 0) setScreenState('category-select');
  }, [categories, savedCategoryId, categoriesRefreshed, prefill]);

  // Restore the last duration set, then persist any change.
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

  const updateCategories = (cats: SessionCategory[]) => {
    categoryEdits.current += 1;
    setCategories(cats);
    nav.updateUser({ categories: cats });
  };

  const refreshCategories = useCallback(async () => {
    try {
      let edits: number;
      let cats: SessionCategory[];
      // A list requested before an edit made here is out of date: ask again.
      do {
        edits = categoryEdits.current;
        cats = await apiFetch<SessionCategory[]>('/user/categories', nav.token);
      } while (edits !== categoryEdits.current);
      setCategories(cats);
      nav.updateUser({ categories: cats });
    } catch (err) {
      console.error('Failed to load categories:', err);
    } finally {
      setCategoriesRefreshed(true);
    }
  }, [nav.token]);

  const selectCategory = (cat: SessionCategory) => {
    setSelectedCategory(cat);
    saveLastCategory(cat.id);
    setScreenState('session-create');
  };

  const createCategory = async (name: string): Promise<boolean> => {
    if (!name.trim()) {
      Alert.alert('Error', 'Please enter a category name');
      return false;
    }
    if (categories.length >= 3) {
      Alert.alert('Limit reached', 'You can only have up to 3 categories.');
      return false;
    }
    try {
      const newCat = await apiFetch<SessionCategory>('/user/categories', nav.token, {
        method: 'POST',
        body: JSON.stringify({ name: name.trim() }),
      });
      updateCategories([...categories, newCat]);
      selectCategory(newCat);
      return true;
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to create category');
      return false;
    }
  };

  const renameCategory = async (cat: SessionCategory, name: string): Promise<boolean> => {
    const trimmed = name.trim();
    if (!trimmed) {
      Alert.alert('Error', 'Please enter a category name');
      return false;
    }
    if (trimmed === cat.name) return true;
    try {
      const updated = await apiFetch<SessionCategory>(`/user/categories/${cat.id}`, nav.token, {
        method: 'PATCH',
        body: JSON.stringify({ name: trimmed }),
      });
      updateCategories(categories.map(c => c.id === cat.id ? updated : c));
      return true;
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to rename category');
      return false;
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
              updateCategories(categories.filter(c => c.id !== cat.id));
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
    }
  };

  const openBlockedApps = async () => {
    // Only while closing: the picker may never answer (swiped away), so waiting
    // for it here would leave the row dead.
    if (modeSheetClosedRef.current) return;
    await new Promise<void>(resolve => {
      modeSheetClosedRef.current = resolve;
      setTimeout(resolve, SHEET_CLOSE_MAX_MS);
      closeSheet();
    });
    modeSheetClosedRef.current = null;
    await configureScreenTime();
  };

  const pomoDuration = pomoPreset.work * pomoRounds;

  const breakPlan = buildBreakPlan({ kind: breakKind, planned: plannedBreaks, onDemand, modeBlocks, unlockApps });
  const breakIssue = breakKind === 'custom' ? plannedBreaksIssue(plannedBreaks, duration) : null;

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
    else setBreakKind('pomodoro');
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
    sessionType,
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
      if (sessionType === 'STUDY' && due?.cards.length && Date.now() - warmupDoneAtMs > WARMUP_REPEAT_MS) {
        setWarmupTo(screen);
        return;
      }
      begin(screen);
    } finally {
      startingRef.current = false;
    }
  };
  const begin = (screen: 'ActiveSession' | 'NFCScan') => {
    if (!startParams) return;
    saveLastCategory(startParams.categoryId);
    nav.navigate(screen, startParams);
  };

  // Back to where New Session was opened from (the Dashboard if nothing is below).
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
          <PrimaryButton
            label="Return to session"
            onPress={() => { hMedium(); nav.navigate('ActiveSession'); }}
            style={styles.returnBtn}
          />
        </View>
      </View>
    );
  }

  if (warmupTo && due) {
    return (
      <View style={styles.screen}>
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backBtn}
            // Answered cards are no longer due: load the list again.
            onPress={() => {
              setWarmupTo(null);
              setDue(null);
              getDueCards(nav.token).then(setDue).catch(() => {});
            }}
            accessibilityLabel="Back to New Session"
          >
            <Ionicons name="arrow-back" size={24} color={colors.ink} />
          </TouchableOpacity>
          <Text style={styles.title}>Warm-up</Text>
          <View style={styles.headerSpacer} />
        </View>
        <RecallWarmup
          due={due}
          token={nav.token}
          sidePadding={sidePadding}
          onDone={() => { warmupDoneAtMs = Date.now(); begin(warmupTo); }}
        />
      </View>
    );
  }

  if (screenState === 'category-select') {
    return (
      <View style={styles.screen}>
        <View style={styles.header}>
          {selectedCategory ? (
            <TouchableOpacity style={styles.backBtn} onPress={() => setScreenState('session-create')} accessibilityLabel="Back to New Session">
              <Ionicons name="arrow-back" size={24} color={colors.ink} />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={styles.backBtn} onPress={close} accessibilityLabel="Close">
              <Ionicons name="close" size={24} color={colors.ink} />
            </TouchableOpacity>
          )}
          <Text style={styles.title}>Session Categories</Text>
          <View style={styles.headerSpacer} />
        </View>
        <CategoryStep
          categories={categories}
          sidePadding={sidePadding}
          deletingId={deletingCategoryId}
          onSelect={cat => { hSelection(); selectCategory(cat); }}
          onCreate={createCategory}
          onRename={renameCategory}
          onDelete={deleteCategory}
        />
      </View>
    );
  }

  // With a registered tag, NFC is required to start; without one, the session
  // starts with no taps. Only Hard needs the tag to end early
  // (docs/focus-modes.md). iPads have no NFC hardware, so they always take the
  // no-tap path.
  const startWithNfc = nav.userTags.length > 0 && !isPadDevice;

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={close} accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={24} color={colors.ink} />
        </TouchableOpacity>
        <Text style={styles.title}>New Session</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.body, styles.setup, { paddingHorizontal: spacing.xl + sidePadding }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        {prefill?.source && (
          <View style={styles.planBanner}>
            <Ionicons name={prefill.source === 'plan' ? 'calendar-outline' : 'sparkles-outline'} size={14} color={ui.color.plan.text} />
            <Text style={styles.planBannerText} numberOfLines={1}>
              {[prefill.source === 'plan' ? 'From your plan' : 'Suggested', prefill.name, prefill.time].filter(Boolean).join(' · ')}
            </Text>
          </View>
        )}

        {/* A Study Planner session is always Study. */}
        {!fromPlan && <SessionTypeToggle value={sessionType} onChange={pickSessionType} />}

        <SubjectPills
          categories={categories}
          selectedId={selectedCategory?.id ?? null}
          onSelect={selectCategory}
          onEdit={() => setScreenState('category-select')}
        />

        {pomodoro ? (
          <DurationDial
            minutes={pomoDuration}
            caption={`${pomoRounds} × ${pomoPreset.work} min`}
            stepName="rounds"
            canDecrease={pomoRounds > POMO_ROUNDS_MIN}
            canIncrease={pomoRounds < POMO_ROUNDS_MAX}
            onDecrease={() => setPomoRounds(r => Math.max(POMO_ROUNDS_MIN, r - 1))}
            onIncrease={() => setPomoRounds(r => Math.min(POMO_ROUNDS_MAX, r + 1))}
            onPress={() => openSheet('breaks')}
            ringLabel="Total focus time"
          />
        ) : (
          <DurationDial
            minutes={duration}
            caption={duration >= 60 ? formatMinutes(duration) : undefined}
            stepName="duration"
            canDecrease={prevDuration(duration) !== duration}
            canIncrease={nextDuration(duration) !== duration}
            onDecrease={() => setDuration(prevDuration)}
            onIncrease={() => setDuration(nextDuration)}
            onPress={() => openSheet('time')}
            ringLabel="Duration"
          />
        )}

        <SetupRows
          name={sessionName}
          onChangeName={setSessionName}
          modeLabel={modeLabel(focusMode)}
          onPressMode={() => openSheet('mode')}
          breaksLabel={breaksSummary({
            kind: breakKind, presetLabel: pomoPreset.label,
            plannedCount: plannedBreaks.length, onDemandOn: onDemand.on, issue: breakIssue,
          })}
          onPressBreaks={() => openSheet('breaks')}
        />

        {/* Focus-Risk warning — dismissible; Start below always stays available. */}
        {riskView.visible && (
          <FocusRiskNotice
            view={riskView}
            onDismiss={() => { hLight(); setRiskDismissed(true); }}
            onAction={applyRiskAction}
          />
        )}
      </ScrollView>

      <StartBar
        label={startWithNfc ? 'Start with NFC' : 'Start'}
        onStart={() => startTo(startWithNfc ? 'NFCScan' : 'ActiveSession')}
        disabled={!startParams}
        onAddTag={startWithNfc || isPadDevice ? undefined : () => nav.navigate('NFCSetup', { from: 'CreateSession' })}
        sidePadding={sidePadding}
      />

      <TimeSheet
        visible={sheet === 'time'}
        minutes={duration}
        onClose={closeSheet}
        onDone={min => { setDuration(min); closeSheet(); }}
      />
      <FocusModeSheet
        visible={sheet === 'mode'}
        onClose={closeSheet}
        onDismiss={() => modeSheetClosedRef.current?.()}
        modes={modes}
        selected={focusMode}
        onSelect={pickMode}
        blockedApps={screenTimeSupported() && modeBlocks ? {
          value: stStatus !== 'approved' ? 'Allow access' : formatSummary(stSummary),
          onPress: openBlockedApps,
        } : null}
      />
      <BreaksSheet
        visible={sheet === 'breaks'}
        onClose={closeSheet}
        kind={breakKind}
        onKind={setBreakKind}
        preset={pomoPreset}
        onPreset={setPomoPreset}
        rounds={pomoRounds}
        onRounds={setPomoRounds}
        sessionMinutes={duration}
        planned={plannedBreaks}
        onPlanned={setPlannedBreaks}
        onDemand={onDemand}
        onOnDemand={setOnDemand}
        unlockApps={modeBlocks ? unlockApps : null}
        onUnlockApps={setUnlockApps}
      />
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

  scroll:       { flex: 1 },
  setup:        { gap: spacing.xl, paddingBottom: spacing.md },
  returnBtn:    { marginTop: 28 },

  planBanner: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radii.md,
    backgroundColor: ui.color.plan.bg, borderWidth: 1, borderColor: ui.color.plan.border,
  },
  planBannerText: { flex: 1, fontSize: fontSize.sm, fontWeight: '600', color: ui.color.plan.text },

  toggleCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.sm },
  toggleInfo: { flex: 1 },
  toggleTitle: { fontSize: fontSize.lg - 1, fontWeight: '600', color: colors.ink },
  toggleSub:   { fontSize: fontSize.sm, color: colors.muted, marginTop: 2 },
});
