// frontend/App.tsx
// Root component. Owns all global state: auth token, sessions, user profile.
// When the token changes, sessions and user settings are re-fetched from the API.
import { memo, useState, useRef, useCallback, useEffect, useLayoutEffect, useMemo, type ComponentType } from 'react';
import { SessionRecord, RawSessionRecord, normalizeBreakFields, recordedBreakMs, toDateStr } from './store/sessions';
import { isFocusStreak, streakFromEndReply, streakParams, type FocusStreak } from './utils/streak';
import { loadCachedStreak, saveCachedStreak, clearCachedStreak } from './utils/streakCache';
import { earnedFromEndReply, mergeEarned, milestonesParam, type EarnedMilestone } from './utils/milestones';
import { UserProfile, DEFAULT_USER, UserTag, SessionCategory } from './store/user';
import { View, Animated, PanResponder, StyleSheet, Alert, BackHandler, Keyboard, Linking, AppState, useWindowDimensions } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { ScreenLayer, newSlide, place, pull, slideAway, slideOver, type Slide } from './components/ScreenLayer';
import SessionPill, { type LiveSessionInfo } from './components/SessionPill';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { hLight, hMedium, hSelection } from './utils/haptics';
import { useClockSetting } from './utils/clockSetting';
import { useAppearance } from './utils/appearanceSetting';
import SignUpScreen from './screens/SignUpScreen';
import LoginScreen from './screens/LoginScreen';
import VerifyEmailScreen from './screens/VerifyEmailScreen';
import ForgotPasswordScreen from './screens/ForgotPasswordScreen';
import ChangePasswordScreen from './screens/ChangePasswordScreen';
import OnboardingScreen, { INTRO_ONBOARDING_KEY } from './screens/OnboardingScreen';
import OnboardingScreenTimeScreen from './screens/OnboardingScreenTimeScreen';
import OnboardingCalendarScreen from './screens/OnboardingCalendarScreen';
import DashboardScreen from './screens/DashboardScreen';
import ProfileScreen from './screens/ProfileScreen';
import MilestonesScreen from './screens/MilestonesScreen';
import SettingsScreen from './screens/SettingsScreen';
import NotificationSettingsScreen from './screens/NotificationSettingsScreen';
import CreateSessionScreen from './screens/CreateSessionScreen';
import NFCScreen from './screens/NFCScreen';
import ActiveSessionScreen from './screens/ActiveSessionScreen';
import SessionCompleteScreen from './screens/SessionCompleteScreen';
import HistoryScreen from './screens/HistoryScreen';
import AnalyticsScreen from './screens/AnalyticsScreen';
import AIInsightsScreen from './screens/AIInsightsScreen';
import StudyScreen from './screens/StudyScreen';
import CourseScreen from './screens/CourseScreen';
import CourseChatScreen from './screens/CourseChatScreen';
import QuizScreen from './screens/QuizScreen';
import MemoryScreen from './screens/MemoryScreen';
import AssistantChatScreen from './screens/AssistantChatScreen';
import PlannerScreen from './screens/PlannerScreen';
import PlanInputScreen from './screens/PlanInputScreen';
import PlanReviewScreen from './screens/PlanReviewScreen';
import PlanPreviewScreen from './screens/PlanPreviewScreen';
import StudyHoursScreen from './screens/StudyHoursScreen';
import PresenceTestScreen from './screens/PresenceTestScreen';
import { initPresenceRecorder } from './utils/presenceRecorder';
import NFCSetupScreen from './screens/NFCSetupScreen';
import {
  Backdrop, MotionProvider, SplashScene, TabBar, ThemeProvider, WaveCurtain, useUI,
  type TabId, type WaveCurtainHandle,
} from './ui';
import Gallery from './ui/Gallery';
import { apiFetch, loadTokens, logout as clearAuth, setOnAuthExpired, clearApiCache } from './api/client';
import { registerForPush, unregisterPush, cancelLegacyDailyNudge, cancelSessionAlert } from './notifications';
import {
  isSupported as screenTimeSupported,
  clearShield as clearScreenTimeShield,
  isHardLockReady, endHardLock, endAttempts,
} from 'anchor-screen-time';
import { mountedEntries, swipeGoesBack, type Entry, type View as StackView } from './utils/navStack';
import { nextOnboardingStep } from './utils/onboarding';
import { anchorLink, asAnchorLink, type AnchorLink } from './utils/deepLink';
import { useWidgets } from './utils/useWidgets';
import { AHEAD_DAYS, nextBlock } from './utils/widgetData';
import { blockSessionParams } from './utils/planBlock';
import { addDays } from './utils/dates';
import { getCalendar, peekCalendar } from './api/planner';
import { onWidgetLink, takeWidgetLink } from 'anchor-widgets';
import { readAttempts } from './utils/shieldAttempts';
import { recallParam } from './utils/recall';
import { breakRanges, strikeAppsParam, temptationsParam, type AppCount } from './utils/temptations';
import { recordTemptations, strikeApps, type SessionTemptations } from './utils/temptationStore';
import { STRICT_AWAY_STORAGE_KEY, shieldsApps, type StrikeReason } from './utils/focusMode';
import { getFacts as getPresenceFacts } from 'anchor-app-presence';
import { decideStrictAbsence } from './utils/presence';
import { flushPendingEnds, pendingEndIds, queueEnd, isRetryable, whenFlushed } from './utils/pendingEnds';
import { endActivity as endLiveActivity } from 'anchor-live-activity';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';

// The launch screen stays up until the opening scene is drawn (or, without the
// scene, until the fonts and the saved sign-in are loaded).
SplashScreen.preventAutoHideAsync().catch(() => {});

export type ScreenName =
  | 'Onboarding' | 'SignUp' | 'Login' | 'VerifyEmail' | 'ForgotPassword'
  | 'OnboardingScreenTime' | 'OnboardingCalendar'
  | 'Dashboard' | 'Profile' | 'Settings' | 'ChangePassword' | 'NotificationSettings'
  | 'CreateSession' | 'NFCScan' | 'ActiveSession' | 'SessionComplete'
  | 'History' | 'Analytics' | 'AIInsights' | 'NFCSetup'
  | 'Study' | 'Milestones' | 'Course' | 'CourseChat' | 'Quiz' | 'Memory' | 'Assistant'
  | 'Planner' | 'PlanInput' | 'PlanReview' | 'PlanPreview' | 'StudyHours'
  | 'PresenceTest' | 'UiParts';   // development builds only (Settings → Developer)

export type NavParams = Record<string, string>;
type NavEntry = Entry<ScreenName>;
export type NavProps = {
  /** Pushes (resets from or to the auth screens; replaces the same screen). */
  navigate:         (screen: ScreenName, params?: NavParams) => void;
  /** Replaces the top history entry. */
  replace:          (screen: ScreenName, params?: NavParams) => void;
  /** Clears the history down to just this screen. */
  reset:            (screen: ScreenName, params?: NavParams) => void;
  /** Back one entry, restoring that screen's own params. */
  goBack:           () => void;
  /** Back to the nearest entry for `screen` (pushes it if there's none). */
  backTo:           (screen: ScreenName, params?: NavParams) => void;
  /** There's a screen below this one in the history. */
  canGoBack:        boolean;
  params:           NavParams;
  /** Runs the big wave; `covered` changes the screen while nothing of it can be seen. */
  waveTo:           (covered: () => void | Promise<void>) => Promise<void>;
  sessions:         SessionRecord[];
  addSession:       (s: SessionRecord) => void;
  deleteSession:    (id: string) => void;
  refreshSessions:  () => void;
  /**
   * The Focus Streak as the server last sent it (docs/gamification.md §1):
   * days or weeks, freezes, freeze uses not yet shown. Kept on the device, so
   * offline it's the last one the server sent. null until one arrives.
   */
  streak:           FocusStreak | null;
  /** Show a streak the server just sent (e.g. in an /end reply). */
  applyStreak:      (s: FocusStreak) => void;
  /** Reload the streak from the server, once offline ends have been sent. */
  refreshStreak:    () => void;
  /** The freeze note was shown: tell the server, up to this freeze use date. */
  markFreezeNotesSeen: (through: string) => void;
  user:             UserProfile;
  updateUser:       (updates: Partial<UserProfile>) => void;
  userTags:         UserTag[];
  refreshTags:      () => void;
  token:            string | null;
  setToken:         (t: string) => void;
  /** Signs out unconditionally (auth expired, account deleted) — ends a live session. */
  signOut:          () => void;
  /** User-initiated sign out: refused while a session is running. */
  requestSignOut:   () => void;

  // A session keeps running (hidden) while the user moves around the app.
  hasLiveSession:   boolean;
  /** Call right before navigating away from a session that has ended. */
  endLiveSession:   () => void;
  /** The live session reports its timer for the floating pill (on changes only). */
  reportSession:    (info: LiveSessionInfo | null) => void;
};

type BaseNav = Omit<NavProps, 'params' | 'canGoBack'>;

// `key` is also the id of its history entry.
type LiveSession = { key: number; params: NavParams };

// Ids of sessions finalised while the app was closed whose summary was shown.
const ORPHAN_SUMMARY_KEY = '@anchor:orphanSummaryShown';

export type { SessionRecord, UserProfile, UserTag };

// The screens with the bottom bar, and the tab that is on there. Not here = no bar.
const TAB_OF: Partial<Record<ScreenName, TabId>> = {
  Dashboard: 'home',
  History: 'calendar',
  Study: 'study', Planner: 'study',
  Profile: 'profile', Milestones: 'profile', Analytics: 'profile', AIInsights: 'profile', Settings: 'profile',
};
// The first screen of each tab.
const TAB_SCREEN: Record<Exclude<TabId, 'start'>, ScreenName> = {
  home: 'Dashboard', calendar: 'History', study: 'Study', profile: 'Profile',
};
// The assistant button sits at the right of these.
const ASSISTANT_BUTTON: ScreenName[] = ['Study', 'AIInsights'];
// Entering or leaving these resets the history.
const AUTH: ScreenName[] = ['Onboarding', 'SignUp', 'Login', 'VerifyEmail', 'ForgotPassword', 'OnboardingScreenTime', 'OnboardingCalendar'];
// Dropped from the history when a session starts.
const SESSION_SETUP: ScreenName[] = ['CreateSession', 'NFCScan', 'SessionComplete', 'ActiveSession'];
const MAX_STACK = 20;
const SETTLE_MAX_MS = 1500;
const PILL_BOTTOM = 122;   // the session pill above the bar; without the bar it's 8 above the safe area
const SWIPE_SLOP = 14;  // a back swipe starts after this much
const BAR_AWAY = 120;   // how far the bottom bar moves down, plus the bottom inset

const SCREENS: Partial<Record<ScreenName, ComponentType<{ nav: NavProps }>>> = {
  Onboarding: OnboardingScreen, SignUp: SignUpScreen, Login: LoginScreen, VerifyEmail: VerifyEmailScreen,
  ForgotPassword: ForgotPasswordScreen, ChangePassword: ChangePasswordScreen,
  OnboardingScreenTime: OnboardingScreenTimeScreen, OnboardingCalendar: OnboardingCalendarScreen,
  Dashboard: DashboardScreen, Profile: ProfileScreen, Milestones: MilestonesScreen, Settings: SettingsScreen,
  NotificationSettings: NotificationSettingsScreen, CreateSession: CreateSessionScreen, NFCScan: NFCScreen,
  SessionComplete: SessionCompleteScreen, History: HistoryScreen, Analytics: AnalyticsScreen, AIInsights: AIInsightsScreen,
  Study: StudyScreen, Course: CourseScreen, CourseChat: CourseChatScreen, Quiz: QuizScreen, Memory: MemoryScreen,
  Assistant: AssistantChatScreen, Planner: PlannerScreen, PlanInput: PlanInputScreen, PlanReview: PlanReviewScreen,
  PlanPreview: PlanPreviewScreen, StudyHours: StudyHoursScreen, NFCSetup: NFCSetupScreen,
  ...(__DEV__ ? { PresenceTest: PresenceTestScreen, UiParts: ({ nav }) => <Gallery onClose={nav.goBack} /> } : {}),
};

/**
 * What a layer shows, with the screen's own params. Only the top screen (and the
 * one a back swipe uncovers) follows the app's state: the others keep what they
 * had, so a change doesn't redraw every screen that is mounted.
 */
const ScreenView = memo(function ScreenView({ entry, base, fresh, below, isTop, top, drawn }: {
  entry: NavEntry; base: BaseNav; fresh: boolean; below: boolean; isTop: (id: number) => boolean; top: boolean; drawn: boolean;
}) {
  const { id, screen, params } = entry;
  const session = screen === 'ActiveSession';   // runs while hidden, and may come to the front by itself
  const now = useMemo<NavProps>(() => {
    // A screen that isn't on top any more can't navigate: a second tap during a
    // slide, or an answer that comes after the user has left.
    const only = <A extends unknown[]>(go: (...a: A) => void) => (...a: A) => { if (session || isTop(id)) go(...a); };
    return {
      ...base, params, canGoBack: below,
      navigate: only(base.navigate), replace: only(base.replace), reset: only(base.reset),
      goBack: only(base.goBack), backTo: only(base.backTo),
    };
  }, [base, params, below, id, session, isTop]);
  const kept = useRef(now);
  if (fresh || session) kept.current = now;
  const nav = kept.current;
  const Screen = SCREENS[screen];
  const page = useMemo(() => Screen && <Screen nav={nav} />, [Screen, nav]);
  return session ? <ActiveSessionScreen nav={nav} visible={top} drawn={drawn} /> : page;
});

// TEMP — set to true to always open on the intro onboarding while developing.
// Resets the "seen" flag and ignores the saved session. Flip back to false
// (or leave it; it's a no-op) before shipping.
const FORCE_ONBOARDING = false;

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <MotionProvider>
          <Root />
        </MotionProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function Root() {
  const c = useUI();
  useClockSetting();
  const appearanceRead = useAppearance() !== null;   // nothing is drawn before it, so the colours don't flash
  const insets = useSafeAreaInsets();
  const [fontsLoaded, fontError] = useFonts({
    'Rubik-Light':   require('./assets/fonts/Rubik-Light.ttf'),
    'Rubik-Regular': require('./assets/fonts/Rubik-Regular.ttf'),
    'Rubik-Medium':  require('./assets/fonts/Rubik-Medium.ttf'),
  });
  const first = useRef<NavEntry>({ id: 0, screen: 'SignUp', params: {} }).current;
  const [view,       setView]       = useState<StackView<NavEntry>>({ stack: [first], shown: [first], moving: false, preview: false });
  const topEntry = view.stack[view.stack.length - 1];
  const current  = topEntry.screen;
  const [sessions,   setSessions]   = useState<SessionRecord[]>([]);
  const [user,       setUser]       = useState<UserProfile>(DEFAULT_USER);
  const [userTags,   setUserTags]   = useState<UserTag[]>([]);
  const [streak,     setStreak]     = useState<FocusStreak | null>(null);
  const [streakDay,  setStreakDay]  = useState<string | null>(null);   // the day the server sent it; null = the one kept on the device
  const [listReady,  setListReady]  = useState(false);                 // the sessions have been loaded from the server
  const [token,      setTokenState] = useState<string | null>(null);
  const [hydrated,   setHydrated]   = useState(false);

  // The running session. ActiveSessionScreen stays mounted (hidden when another
  // screen is showing) for as long as this is set, so its timer, breaks, app
  // blocking, notifications and Live Activity keep running. `params` is a
  // frozen copy taken when the session started, so later navigation can't
  // change what the session reads.
  const [liveSession, setLiveSession] = useState<LiveSession | null>(null);
  const [liveInfo,    setLiveInfo]    = useState<LiveSessionInfo | null>(null);
  const liveSessionRef = useRef<LiveSession | null>(null);
  const endingRef      = useRef(false);   // set by endLiveSession, applied on the next navigate
  const paramsRef      = useRef<NavParams>({});
  const currentRef     = useRef<ScreenName>(current);

  // A tap on a widget or the Start button that came before the saved sign-in
  // was loaded (see openLink).
  const waitingLink = useRef<AnchorLink | null>(null);
  const openLinkRef = useRef<(link: AnchorLink) => void>(link => { waitingLink.current = link; });

  // ── Opening scene ──
  // Plays over everything on a cold start. Not when a notification tap, a
  // widget or the open-session link started the app.
  const [scene, setScene] = useState<'wait' | 'play' | 'done'>('wait');
  const sceneOpacity = useRef(new Animated.Value(1)).current;
  const sceneEnding  = useRef(false);
  useEffect(() => {
    Linking.getInitialURL().catch(() => null).then(url => {
      let tapped = false;
      try { tapped = !!Notifications.getLastNotificationResponse(); } catch { /* not available */ }
      const link = anchorLink(url) ?? asAnchorLink(takeWidgetLink());
      if (link) openLinkRef.current(link);
      setScene(tapped || sceneEnding.current || link ? 'done' : 'play');
    });
  }, []);
  const finishScene = useCallback(() => {
    if (sceneEnding.current) return;
    sceneEnding.current = true;
    Animated.timing(sceneOpacity, { toValue: 0, duration: 220, useNativeDriver: true }).start(() => setScene('done'));
  }, [sceneOpacity]);
  // A session that is still running, or one that just ended, comes first.
  useEffect(() => {
    if (scene === 'play' && (current === 'ActiveSession' || current === 'SessionComplete')) finishScene();
  }, [scene, current, finishScene]);

  // ── The wave at the end of a session ──
  const waveRef = useRef<WaveCurtainHandle>(null);
  const waveTo  = useCallback(async (covered: () => void | Promise<void>) => {
    if (waveRef.current) await waveRef.current.run(covered);
    else await covered();
  }, []);

  // Token persistence lives in api/client (it owns the access+refresh pair and
  // the rotation logic). App only mirrors the access token into state to gate
  // screens and re-trigger data fetches.
  const setToken = useCallback((t: string) => {
    setTokenState(t);
  }, []);

  // Lock detection test recorder (Settings → Developer): development builds only.
  useEffect(() => { if (__DEV__) initPresenceRecorder().catch(() => {}); }, []);

  // Restore persisted tokens on app launch. A logged-out, first-time install
  // sees the intro onboarding before sign-up; everyone else lands as before.
  useEffect(() => {
    (async () => {
      try {
        if (FORCE_ONBOARDING) {
          await AsyncStorage.removeItem(INTRO_ONBOARDING_KEY).catch(() => {});
          reset('Onboarding');
          return;
        }
        const { accessToken } = await loadTokens();
        if (accessToken) {
          setTokenState(accessToken);
          reset('Dashboard');
        } else {
          const seen = await AsyncStorage.getItem(INTRO_ONBOARDING_KEY);
          if (!seen) reset('Onboarding');
        }
      } catch (e) {
        console.error(e);
      } finally {
        setHydrated(true);
      }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addSession = useCallback(
    (s: SessionRecord) => setSessions(prev => [s, ...prev]),
    [],
  );
  const deleteSession = useCallback(
    (id: string) => setSessions(prev => prev.filter(s => s.id !== id)),
    [],
  );
  const updateUser = useCallback(
    (updates: Partial<UserProfile>) => setUser(prev => ({ ...prev, ...updates })),
    [],
  );

  // ── Navigation history ──
  // A stack of { screen, params } entries, bottom first. Each entry keeps its
  // own params snapshot, so going back restores exactly what that screen had
  // (a later screen's params never leak back into it).
  // Screens stay mounted under the ones opened over them, and an opened tab stays
  // mounted, so going back or changing tabs shows them at once, where they were
  // left (components/ScreenLayer, utils/screenEvents).
  const { width } = useWindowDimensions();
  const widthRef = useRef(width);
  widthRef.current = width;
  const barAway  = BAR_AWAY + insets.bottom;
  const barOff   = useSharedValue(1);   // the bottom bar: 0 = in place, 1 = out of view below the edge
  const barMove  = useAnimatedStyle(() => ({ transform: [{ translateY: barOff.value * barAway }] }), [barAway]);
  const pillDrop = PILL_BOTTOM - insets.bottom - 8;
  const pillMove = useAnimatedStyle(() => ({ transform: [{ translateY: barOff.value * pillDrop }] }), [pillDrop]);
  const [barTab, setBarTab] = useState<TabId>('home');   // kept while the bar slides away
  const viewRef  = useRef(view);        // always the latest, also before the re-render
  const tabsRef  = useRef<Partial<Record<ScreenName, NavEntry>>>({});   // the first screen of each opened tab
  const slides   = useRef(new Map<number, Slide>()).current;
  const order    = useRef(new Map<number, number>()).current;   // what is drawn over what: last opened on top
  const lastId   = useRef(0);
  const lastZ    = useRef(0);
  const navSeq   = useRef(0);
  const startRef = useRef<(() => void) | null>(null);   // the slide to start once the screens are there
  const pulling  = useRef(false);       // a back swipe has hold of the top screen
  const pulledAt = useRef(0);           // when the finger last moved

  const slideOf = (e: NavEntry, x = 0): Slide => {
    let s = slides.get(e.id);
    if (!s) { s = newSlide(x); slides.set(e.id, s); }
    return s;
  };
  const isTop = useCallback((id: number) => {
    const { stack } = viewRef.current;
    return stack[stack.length - 1].id === id;
  }, []);
  const newEntry = (screen: ScreenName, p: NavParams): NavEntry => ({
    // The running session has one screen, however often it's opened.
    id: screen === 'ActiveSession' && liveSessionRef.current ? liveSessionRef.current.key : ++lastId.current,
    screen, params: p,
  });
  const apply = (v: StackView<NavEntry>) => { viewRef.current = v; setView(v); };
  useLayoutEffect(() => {
    const start = startRef.current;
    startRef.current = null;
    start?.();
  }, [view]);

  // A slide is over: what it covered or took away is no longer drawn.
  const settle = useCallback((seq: number) => {
    const v = viewRef.current;
    if (seq !== navSeq.current || !v.moving) return;
    apply({ stack: v.stack, shown: v.stack.slice(-1), moving: false, preview: false });
  }, []);
  const settler = (seq: number) => {
    setTimeout(() => settle(seq), SETTLE_MAX_MS);   // in case the animation never reports back
    return () => settle(seq);
  };

  // Params for a new entry: the current params merged with the ones passed,
  // minus keys that must not carry over.
  const paramsFor = (screen: ScreenName, p?: NavParams): NavParams => {
    // Params merge across navigations, so stale resume keys from an earlier
    // resumed session would make a brand-new session adopt the old session
    // id. Drop them on every ActiveSession entry unless explicitly passed.
    // Same for breakPlan: a plan from an earlier session must never carry
    // into a new session that has no breaks. It's cleared when setting up a
    // session and when entering it (CreateSession / NFCScan pass it again).
    // `from` (who opened the screen) is only ever about the screen it was passed to.
    const { from: _openedBy, ...prev } = paramsRef.current;
    let base: NavParams = prev;
    // Same for planBlockId / riskPredictionId (they'd link a later session to
    // the wrong block or prediction), for nfcTag (only a session started by a
    // scan has one: NFCScan passes it again), and for Create Session's
    // pre-fill keys, which only survive the round trip to NFC setup / NFC
    // scan and back.
    if (screen === 'ActiveSession') {
      const { resumeId, resumeStartedAt, resumeBreaks, breakPlan, planBlockId, riskPredictionId, nfcTag, ...rest } = prev;
      base = rest;
    } else if (screen === 'CreateSession') {
      const { breakPlan, ...rest } = prev;
      const from = currentRef.current;
      if (from === 'NFCSetup' || from === 'NFCScan') base = rest;
      else {
        const { categoryId, customName, minutes, planBlockId, planTime, prefillFrom, ...clean } = rest;
        base = clean;
      }
    }
    return p ? { ...base, ...p } : base;
  };

  // 'push' slides the new screen in from the right over the last one, 'back'
  // slides the top one out to the right; 'swap' (tabs, resets, replace) is
  // instant. The bottom bar comes or goes together with the slide.
  // `v`: the speed the finger left the screen with, in widths per second.
  const transition = useCallback((next: NavEntry[], kind: 'push' | 'back' | 'swap', v = 0) => {
    const seq  = ++navSeq.current;
    const was  = viewRef.current;
    const from = was.stack[was.stack.length - 1];
    const to   = next[next.length - 1];
    pulling.current = false;
    if (from.id !== to.id) Keyboard.dismiss();

    // An ended session is dropped as we leave it — that unmounts its screen,
    // which runs its usual cleanup (shield, alert, Live Activity) — and so is
    // its entry, so back never returns to a finished session.
    let stack = next;
    let shown = was.shown;
    if (endingRef.current && to.screen !== 'ActiveSession') {
      endingRef.current      = false;
      liveSessionRef.current = null;
      setLiveSession(null);
      setLiveInfo(null);
      stack = stack.filter(e => e.screen !== 'ActiveSession');
      shown = shown.filter(e => e.screen !== 'ActiveSession');
    }
    // Entering ActiveSession with no session running starts one with a frozen
    // copy of the params; with one running, it just brings it back on screen.
    if (to.screen === 'ActiveSession' && !liveSessionRef.current) {
      const ls = { key: to.id, params: to.params };
      liveSessionRef.current = ls;
      setLiveSession(ls);
    }
    stack = stack.slice(-MAX_STACK);
    if (stack.length === 1 && Object.values(TAB_SCREEN).includes(to.screen)) tabsRef.current[to.screen] = to;
    paramsRef.current  = to.params;
    currentRef.current = to.screen;   // before the re-render, for back-to-back navigates

    const tab   = TAB_OF[to.screen];
    const barTo = tab ? 0 : 1;
    if (tab) setBarTab(tab);

    if (kind === 'swap' || from.id === to.id) {
      if (kind === 'push') order.set(to.id, ++lastZ.current);
      if (!order.has(to.id)) order.set(to.id, ++lastZ.current);
      startRef.current = null;
      // The tabs that stay mounted wait in place for the next time.
      if (from.id !== to.id) place(slideOf(from), 0);
      place(slideOf(to), 0);
      barOff.value = barTo;
      apply({ stack, shown: [to], moving: false, preview: false });
      return;
    }

    const over = [...shown.filter(e => e.id !== to.id), to];
    if (kind === 'push') {
      order.set(to.id, ++lastZ.current);
      const isNew = !slides.has(to.id);
      const s = slideOf(to, 1);
      // The running session's screen, opened again: start at the right edge,
      // unless it's still sliding away (then it turns round where it is).
      if (!isNew && !shown.some(e => e.id === to.id)) place(s, 1);
      startRef.current = () => slideOver(s, slideOf(from), barOff, barTo, settler(seq));
    } else {
      if (!order.has(to.id)) order.set(to.id, -(++lastZ.current));
      startRef.current = () => slideAway(slideOf(from), slideOf(to), barOff, barTo, v, settler(seq));
    }
    apply({ stack, shown: over, moving: true, preview: false });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Entering or leaving the auth / onboarding screens resets the history;
   * navigating to the screen already on top replaces it; anything else pushes.
   */
  const navigate = useCallback((screen: ScreenName, p?: NavParams) => {
    const { stack } = viewRef.current;
    const from  = currentRef.current;
    const entry = newEntry(screen, paramsFor(screen, p));
    if (AUTH.includes(screen) || AUTH.includes(from)) {
      transition([entry], 'swap');
    } else if (screen === from) {
      transition([...stack.slice(0, -1), { ...entry, id: stack[stack.length - 1].id }], 'swap');
    } else {
      // A session that starts drops its setup screens (and a previous
      // summary, or an older entry for the session) from the history.
      const base = screen === 'ActiveSession'
        ? stack.filter(e => !SESSION_SETUP.includes(e.screen))
        : stack;
      transition([...base, entry], 'push');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transition]);

  const replace = useCallback((screen: ScreenName, p?: NavParams) => {
    transition([...viewRef.current.stack.slice(0, -1), newEntry(screen, paramsFor(screen, p))], 'swap');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transition]);

  const reset = useCallback((screen: ScreenName, p?: NavParams) => {
    const kept = tabsRef.current[screen];
    const params = paramsFor(screen, p);
    transition([kept ? { ...kept, params } : newEntry(screen, params)], 'swap');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transition]);

  // Pop one entry and restore the one below with its own params snapshot.
  const goBack = useCallback(() => {
    const { stack } = viewRef.current;
    if (stack.length <= 1) return;
    transition(stack.slice(0, -1), 'back');
  }, [transition]);

  // Back to the nearest `screen` in the history (a flow's finish, e.g. a saved
  // plan returning to the Planner), with `p` merged into its params; pushes it
  // if it isn't there.
  const backTo = useCallback((screen: ScreenName, p?: NavParams) => {
    const { stack } = viewRef.current;
    const i = stack.map(e => e.screen).lastIndexOf(screen);
    if (i < 0 || i === stack.length - 1) { navigate(screen, p); return; }
    const target = stack[i];
    transition([...stack.slice(0, i), { ...target, params: p ? { ...target.params, ...p } : target.params }], 'back');
  }, [navigate, transition]);

  // The bottom bar. A tab opens its first screen; on that screen already, its
  // tap does nothing. Start is pushed, so back returns to the tab it came from.
  const onTab = useCallback((id: TabId) => {
    const from = currentRef.current;
    if (!TAB_OF[from]) return;   // the bar is on its way out
    if (id === 'start') { hMedium(); navigate('CreateSession'); return; }
    if (from === TAB_SCREEN[id]) return;
    hSelection();
    reset(TAB_SCREEN[id]);
  }, [navigate, reset]);

  // Swipe from the left edge: the screen follows the finger, with the one below
  // coming back behind it. Let go far or fast enough and it's back; otherwise it
  // returns. The thin strip on the left claims the gesture only once it's a
  // clear rightward drag (so vertical scrolls and taps pass straight through
  // to the screen underneath).
  const pullTo = (dx: number) => {
    const { stack } = viewRef.current;
    const [under, over] = stack.slice(-2);
    const x = Math.min(1, Math.max(0, dx / widthRef.current));
    pull(slideOf(over), slideOf(under), barOff, TAB_OF[over.screen] ? 0 : 1, TAB_OF[under.screen] ? 0 : 1, x);
    return x;
  };
  const letGo = (dx: number, vx: number, cancelled = false) => {
    if (!pulling.current) return;
    pulling.current = false;
    // A finger that stopped before it let go has no speed (the last one is still reported).
    const v = Date.now() - pulledAt.current > 80 ? 0 : (vx * 1000) / widthRef.current;
    const { stack } = viewRef.current;
    if (!cancelled && swipeGoesBack(pullTo(dx), v)) {
      hLight();
      transition(stack.slice(0, -1), 'back', Math.max(0, v));
      return;
    }
    const [under, over] = stack.slice(-2);
    const tab = TAB_OF[over.screen];
    if (tab) setBarTab(tab);
    slideOver(slideOf(over), slideOf(under), barOff, tab ? 0 : 1, settler(++navSeq.current));
  };
  const edgeSwipe = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_e, g) =>
        g.dx > SWIPE_SLOP && Math.abs(g.dx) > Math.abs(g.dy) * 1.6,
      onPanResponderGrant: () => {
        const v = viewRef.current;
        if (v.stack.length < 2) return;
        Keyboard.dismiss();
        pulling.current = true;
        ++navSeq.current;   // a slide still ending doesn't take the screen below away
        const under = v.stack[v.stack.length - 2];
        if (!order.has(under.id)) order.set(under.id, -(++lastZ.current));
        const tab = TAB_OF[under.screen];
        if (tab) setBarTab(tab);
        apply({ stack: v.stack, shown: [...v.shown.filter(e => e.id !== under.id), under], moving: true, preview: true });
      },
      onPanResponderMove: (_e, g) => {
        if (!pulling.current) return;
        pulledAt.current = Date.now();
        pullTo(g.dx);
      },
      onPanResponderRelease: (_e, g) => letGo(g.dx, g.vx),
      onPanResponderTerminationRequest: () => false,
      onPanResponderTerminate: () => letGo(0, 0, true),
    }),
  ).current;

  // Android hardware back: the same as the edge swipe. With nothing to go back
  // to, the system handles it.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (viewRef.current.stack.length > 1) { goBack(); return true; }
      return false;
    });
    return () => sub.remove();
  }, [goBack]);

  const signOut = useCallback(() => {
    unregisterPush().catch(console.error);   // drop this device's push token (uses current token)
    clearAuth().catch(console.error);   // revoke refresh token server-side + clear local
    setTokenState(null);
    setSessions([]);
    setUser(DEFAULT_USER);
    setUserTags([]);
    setStreak(null);
    setStreakDay(null);
    setListReady(false);
    clearCachedStreak();
    paramsRef.current = {};
    tabsRef.current   = {};   // nothing of this account stays mounted
    // Forced sign-out ends any running session (unmounting it clears the shield).
    endingRef.current      = false;
    liveSessionRef.current = null;
    setLiveSession(null);
    setLiveInfo(null);
    clearApiCache();
    reset('Login');
  }, [reset]);

  // From the Sign Out buttons: never sign out from under a running session,
  // which would leave apps blocked.
  const requestSignOut = useCallback(() => {
    if (liveSessionRef.current) {
      Alert.alert('Session in progress', 'Stop your session before signing out.');
      return;
    }
    signOut();
  }, [signOut]);

  // When a refresh fails mid-session, the client gives up and calls this.
  useEffect(() => {
    setOnAuthExpired(signOut);
    return () => setOnAuthExpired(null);
  }, [signOut]);

  // Once authenticated, register this device for push (prompts for permission
  // on first grant, silent thereafter) and hand the token to the backend.
  // Also clear the legacy on-device daily nudge: it used to be a local
  // repeating notification, but it now comes from the backend cron (which can
  // check whether a session already exists that day).
  useEffect(() => {
    if (!token) return;
    registerForPush().catch(console.error);
    cancelLegacyDailyNudge().catch(() => {});
  }, [token]);

  // Handle taps on push notifications — navigate to Dashboard for any type,
  // but while a session is running, go back to it (in-session alerts are about it).
  useEffect(() => {
    const addNotificationResponseListener =
      (Notifications as any).addNotificationResponseReceivedListener ??
      (Notifications as any).addNotificationResponseListener;

    const sub = addNotificationResponseListener?.(() => {
      finishScene();
      if (liveSessionRef.current) {
        if (currentRef.current !== 'ActiveSession') navigate('ActiveSession');
        return;
      }
      reset('Dashboard');
    });
    return () => sub?.remove?.();
  }, [navigate, reset, finishScene]);

  // ── Focus Streak ──
  // The server decides it (docs/gamification.md); the app never counts it.
  // The last one it sent is kept on the device and shown while offline.
  const applyStreak = useCallback((s: FocusStreak) => {
    setStreak(s);
    setStreakDay(toDateStr(new Date()));
    saveCachedStreak(s);
  }, []);

  useEffect(() => {
    if (!token) return;
    loadCachedStreak().then(s => { if (s) setStreak(cur => cur ?? s); });
  }, [token]);

  // Launch work that ends sessions (offline ends, sessions that finished while
  // Anchor was closed). The streak is loaded only once it's done: before, the
  // server would see a missed day and could report a freeze as used.
  const launchEndsRef = useRef<Promise<unknown>>(Promise.resolve());

  const refreshStreak = useCallback(() => {
    if (!token) return;
    launchEndsRef.current
      .catch(() => {})
      .then(() => whenFlushed())
      .then(() => apiFetch<unknown>('/streak', token))
      .then(r => { if (isFocusStreak(r)) applyStreak(r); })
      .catch(() => {});   // offline: keep showing the last one
  }, [token, applyStreak]);

  const markFreezeNotesSeen = useCallback((through: string) => {
    if (!token) return;
    apiFetch<unknown>('/streak/freeze-notes/seen', token, { method: 'POST', body: JSON.stringify({ through }) })
      .then(r => { if (isFocusStreak(r)) applyStreak(r); })
      .catch(() => {});   // not sent: the note shows again next time, which is fine
  }, [token, applyStreak]);

  // Taps on the Live Activity (Lock Screen, Dynamic Island, Apple Watch), the
  // widgets and the Start button. Any app or web page can open these links too,
  // so they carry no data and only ever bring a screen to the front: none of
  // them starts, ends or changes anything.
  // A running session comes first: Start brings it back instead of a new one.
  // Cold launches: reconcileOrphans resumes the live session by itself, and
  // navigating to it before that would start a frozen one, so `session` does
  // nothing while none is live.
  const openLink = useCallback((link: AnchorLink) => {
    finishScene();
    const from = currentRef.current;
    if (!token || AUTH.includes(from)) return;
    if (link === 'session' || (liveSessionRef.current && (link === 'start' || link === 'next'))) {
      if (liveSessionRef.current && from !== 'ActiveSession') navigate('ActiveSession');
      return;
    }
    const settingUp = from === 'CreateSession' || from === 'NFCScan';
    switch (link) {
      case 'start':     if (!settingUp) navigate('CreateSession'); break;
      case 'home':      if (from !== 'Dashboard') reset('Dashboard'); break;
      case 'calendar':  if (from !== 'History')   reset('History');   break;
      case 'plan':      if (from !== 'Planner')   navigate('Planner');   break;
      case 'assistant': if (from !== 'Assistant') navigate('Assistant'); break;
      case 'next': {
        // The link says only "next": which block that is, the app works out itself.
        const today = toDateStr(new Date());
        const ahead = addDays(today, AHEAD_DAYS);
        const open  = (feed: Awaited<ReturnType<typeof getCalendar>> | undefined) => {
          if (liveSessionRef.current || AUTH.includes(currentRef.current)) return;
          const block = feed && nextBlock(feed.blocks, new Date());
          navigate('CreateSession', block ? blockSessionParams(block) : undefined);
        };
        const seen = peekCalendar(today, ahead, token);
        if (seen) open(seen);
        else getCalendar(today, ahead, token).then(open, () => open(undefined));
      }
    }
  }, [token, navigate, reset, finishScene]);

  // Until the saved sign-in is loaded, a tap waits; then it opens, or is
  // dropped when nobody is signed in.
  useEffect(() => {
    if (!hydrated) return;
    openLinkRef.current = openLink;
    const waiting = waitingLink.current;
    waitingLink.current = null;
    if (waiting) openLink(waiting);
  }, [hydrated, openLink]);

  useEffect(() => {
    const open = (link: AnchorLink | null) => { if (link) openLinkRef.current(link); };
    const url    = Linking.addEventListener('url', e => open(anchorLink(e.url)));
    // The Start button (Lock Screen, Control Center) can't open a link: it
    // leaves a word for the app. Usually the event comes; the check when the
    // app comes to the front is for when it was sent too early to be heard.
    const button = onWidgetLink(() => open(asAnchorLink(takeWidgetLink())));
    const front  = AppState.addEventListener('change', st => { if (st === 'active') open(asAnchorLink(takeWidgetLink())); });
    return () => { url.remove(); button.remove(); front.remove(); };
  }, []);

  useWidgets({ token, signedOut: hydrated && !token, ready: listReady, sessions, user, streak, streakDay, screen: current });

  const refreshSessions = useCallback(() => {
    if (!token) return;
    apiFetch<RawSessionRecord[]>('/sessions', token)
      .then(list => { setSessions(list.map(normalizeBreakFields)); setListReady(true); })
      .catch((e: any) => { if (e?.status === 401) signOut(); });
    refreshStreak();
  }, [token, signOut, refreshStreak]);

  // Session ends kept while offline (utils/pendingEnds): try again each
  // time the app comes to the foreground. Each is sent once. Then reload the
  // streak: the day may have changed (a freeze may have been used) and a
  // late end can change it.
  useEffect(() => {
    if (!token) return;
    const sub = AppState.addEventListener('change', st => {
      if (st !== 'active') return;
      flushPendingEnds(token)
        .then(done => { if (done.length) refreshSessions(); else refreshStreak(); })
        .catch(() => refreshStreak());
    });
    return () => sub.remove();
  }, [token, refreshSessions, refreshStreak]);

  // A session is orphaned when the app is killed mid-session: only
  // ActiveSessionScreen ever calls /end, so the session stays ACTIVE in the DB
  // forever ("Incomplete" in History). On launch, finalize any orphan whose
  // full timer window has passed — COMPLETED, since the timer ran its course
  // unattended — and drop back into the live screen for one still mid-window.
  // Returns what it put on screen ('resumed' / 'summary'), or null.
  const reconcileOrphans = useCallback(async (list: SessionRecord[]): Promise<'resumed' | 'summary' | null> => {
    if (!token) return null;

    // Wall-clock length of the whole session: Pomodoro alternates focus/break
    // phases (mirrors maxRounds in ActiveSessionScreen), countdown is planned.
    // Custom Breaks (Countdown with a plan): allow time for every planned break
    // plus the whole on-demand allowance, so a live session isn't closed early.
    const breakPlanOf = (s: SessionRecord) => (s.timerMode !== 'POMODORO' ? s.breakPlan : null);
    const wallMsOf = (s: SessionRecord) => {
      const planned = s.plannedDuration ?? s.duration;
      if (s.timerMode === 'POMODORO') {
        const work   = s.pomodoroWork  ?? 25;
        const brk    = s.pomodoroBreak ?? 5;
        const rounds = Math.max(Math.ceil(planned / work), 1);
        return rounds * (work + brk) * 60_000;
      }
      const plan = breakPlanOf(s);
      if (plan) {
        const plannedBreakMin = plan.planned.reduce((acc, b) => acc + b.duration, 0);
        const allowanceMin    = plan.allowance?.maxMinutes ?? 0;
        return (planned + plannedBreakMin + allowanceMin) * 60_000;
      }
      return planned * 60_000;
    };

    // A session whose end is still waiting to be sent (offline) is over: never
    // resume or complete it (utils/pendingEnds sends it once the server can be reached).
    const pendingEnds = await pendingEndIds();
    const orphans = list.filter(s => s.status === 'ACTIVE' && s.startedAtISO && !pendingEnds.has(s.id));
    let ended = false;
    let live: SessionRecord | null = null;
    // The latest orphan finalised here, with its /end reply, for the summary.
    type EndReply = {
      session: {
        status?: string; dateStr?: string; focusScore: number | null; actualDurationSec?: number | null; breaksTaken?: number; breakMinutes?: number;
        strike?: boolean; strikeReason?: StrikeReason | null;
      };
      streak?: number;
      focusStreak?: unknown;
      streakExtended?: boolean;
      milestonesEarned?: unknown;
    };
    let finished: { s: SessionRecord; res: EndReply; resisted: SessionTemptations | null; attempts: number; apps: AppCount[] } | null = null;
    // Milestones newly earned by every session ended here, in end order: the
    // one summary shown below lists them all.
    let earnedHere: EarnedMilestone[] = [];

    // Strict mode: the marker ActiveSessionScreen writes when the user leaves
    // the app. If it's still here the app never came back to the foreground
    // (killed from the switcher, or suspended and then terminated).
    type StrictAwayMarker = {
      sessionId: string; startedAtMs?: number; leftAtMs: number; focusSecs: number;
      freeUntilMs: number | null; focusEndsAtMs: number | null;
      lockSignal?: boolean; passcodeSet?: boolean | null;   // detector state when the user left
    };
    let strictAway: StrictAwayMarker | null = null;
    // Never while a session is running in this process: its screen owns the marker.
    if (!liveSessionRef.current) try {
      const raw = await AsyncStorage.getItem(STRICT_AWAY_STORAGE_KEY);
      strictAway = raw ? JSON.parse(raw) : null;
    } catch { /* ignore */ }
    if (strictAway) AsyncStorage.removeItem(STRICT_AWAY_STORAGE_KEY).catch(() => {});

    for (const s of orphans) {
      const startMs = new Date(s.startedAtISO!).getTime();
      const wallMs  = wallMsOf(s);

      // A Strict session Anchor was closed during: the same rules as when it
      // is open (utils/presence.ts decideStrictAbsence), with this launch as
      // the return. A strike only when the user left for sure; locked or
      // unknown carries on as below. It is never completed just because its
      // time ran out while the user was away for sure.
      if (s.focusMode === 'STRICT' && strictAway?.sessionId === s.id && typeof strictAway.leftAtMs === 'number') {
        const live = getPresenceFacts();
        const d = decideStrictAbsence({
          startedAtMs:   strictAway.startedAtMs ?? strictAway.leftAtMs,
          leftAtMs:      strictAway.leftAtMs,
          nowMs:         Date.now(),
          returnedAtMs:  null,
          closed:        true,
          freeUntilMs:   strictAway.freeUntilMs ?? null,
          focusEndsAtMs: strictAway.focusEndsAtMs ?? null,
          // Monitoring has only just restarted: use the detector state from when the user left.
          facts: { ...live, lockSignal: strictAway.lockSignal ?? false, passcodeSet: strictAway.passcodeSet ?? null },
        });
        if (d.kind === 'strike') {
          // Its "session complete" alert and Live Activity must not outlive it.
          cancelSessionAlert().catch(() => {});
          endLiveActivity().catch(() => {});
          const body = {
            status:            'ABANDONED',
            endReason:         'LEFT_APP',
            actualDurationSec: Math.max(0, Math.round(strictAway.focusSecs ?? 0)),
            endedAt:           new Date(d.endedAtMs).toISOString(),
          };
          try {
            const res = await apiFetch<EndReply>(`/sessions/${s.id}/end`, token, {
              method: 'PATCH',
              body: JSON.stringify(body),
            });
            ended = true;
            if (isFocusStreak(res.focusStreak)) applyStreak(res.focusStreak);
            earnedHere = mergeEarned(earnedHere, earnedFromEndReply(res));
            if (!finished || s.startedAtISO! > finished.s.startedAtISO!) finished = { s, res, resisted: null, attempts: 0, apps: [] };
          } catch (e) {
            // Offline: keep the strike and send it later; the session is over either way.
            if (isRetryable(e)) queueEnd(s.id, body).catch(() => {});
            console.warn('[sessions] failed to end left Strict session', e);
          }
          continue;
        }
      }

      if (Date.now() >= startMs + wallMs) {
        // Shield taps made while Anchor was closed. In Hard, 3 are a strike:
        // the phone decides it, and the server is told only that.
        const openBreaks = breakPlanOf(s)?.unlockAppsDuringBreak ? breakRanges(s.breaks) : [];
        const taps = shieldsApps(s.focusMode)
          ? await readAttempts(s.id, s.focusMode === 'HARD', s.focusMode === 'HARD' ? openBreaks : breakRanges(s.breaks))
          : null;
        const attempts = taps?.count ?? 0;
        // Break-plan sessions end when the focus would have, counting only the
        // breaks actually recorded; everything else ends at the window, as before.
        const endMs = breakPlanOf(s)
          ? startMs + (s.plannedDuration ?? s.duration) * 60_000 + recordedBreakMs(s.breaks, Date.now())
          : startMs + wallMs;
        try {
          const res = await apiFetch<EndReply>(`/sessions/${s.id}/end`, token, {
            method: 'PATCH',
            body: JSON.stringify({
              status:            taps?.limitReached ? 'ABANDONED' : 'COMPLETED',
              ...(taps?.limitReached ? { endReason: 'TOO_MANY_ATTEMPTS' } : {}),
              actualDurationSec: s.plannedDurationSec ?? (s.plannedDuration ?? s.duration) * 60,
              timerState:        { actualDuration: s.plannedDuration ?? s.duration },  // legacy backends
              endedAt:           new Date(endMs).toISOString(),
            }),
          });
          ended = true;
          if (isFocusStreak(res.focusStreak)) applyStreak(res.focusStreak);
          earnedHere = mergeEarned(earnedHere, earnedFromEndReply(res));
          // Temptations Resisted, before endAttempts clears the taps.
          const resisted = shieldsApps(s.focusMode) && !res.session.strike && (res.session.status ?? 'COMPLETED') === 'COMPLETED'
            ? await recordTemptations(s.id, token, breakRanges(s.breaks))
            : null;
          if (resisted) earnedHere = mergeEarned(earnedHere, resisted.earned);
          const apps = res.session.strike && taps?.limitReached ? await strikeApps(s.id, openBreaks) : [];
          if (shieldsApps(s.focusMode) && isHardLockReady() && !res.session.strike) {
            if (s.focusMode === 'HARD') endHardLock().catch(() => {});
            endAttempts().catch(() => {});
          }
          if (!finished || s.startedAtISO! > finished.s.startedAtISO!) finished = { s, res, resisted, attempts, apps };
        } catch (e) {
          console.warn('[sessions] failed to finalize orphaned session', e);
        }
      } else if (!live || s.startedAtISO! > live.startedAtISO!) {
        live = s;
      }
    }

    if (ended) refreshSessions();

    // The Screen Time shield persists across app kills (ManagedSettingsStore is
    // system-level). If no session is being resumed, any shield left behind by
    // a killed session would block apps forever — lift it.
    if (!live && screenTimeSupported()) {
      clearScreenTimeShield().catch(() => {});
    }

    if (live) {
      const plan = breakPlanOf(live);
      navigate('ActiveSession', {
        resumeId:        live.id,
        resumeStartedAt: live.startedAtISO!,
        // ActiveSession reads plannedDuration; `duration` alone made every
        // resumed session (Countdown and Pomodoro) run as the 45-min default.
        plannedDuration: String(live.plannedDuration ?? live.duration),
        duration:        String(live.plannedDuration ?? live.duration),
        ...(plan ? {
          breakPlan:    JSON.stringify(plan),
          resumeBreaks: JSON.stringify({ breaks: live.breaks, activeBreak: live.activeBreak }),
        } : {}),
        pomodoro:        live.timerMode === 'POMODORO' ? 'true' : 'false',
        pomodoroWork:    String(live.pomodoroWork  ?? 25),
        pomodoroBreak:   String(live.pomodoroBreak ?? 5),
        categoryId:      live.categoryId,
        customName:      live.title,
        // Always set: '' (no mode) must not inherit a mode from merged params.
        focusMode:       live.focusMode ?? '',
        sessionType:     live.sessionType ?? '',
        blockedApps:     (live.blockedApps ?? []).join(','),
        nfcTag:          '',
      });
      // A resumed session wins: the finished one's summary is skipped.
      return 'resumed';
    }

    // A session that ran out while the app was closed: show its summary once,
    // from the /end reply. Skipped if the user is already in the session flow.
    if (finished && !liveSessionRef.current
        && !['ActiveSession', 'NFCScan', 'CreateSession', 'SessionComplete'].includes(currentRef.current)) {
      const { s, res, resisted, attempts, apps } = finished;
      let shown: string[] = [];
      try { shown = JSON.parse((await AsyncStorage.getItem(ORPHAN_SUMMARY_KEY)) ?? '[]'); } catch { /* ignore */ }
      if (!shown.includes(s.id)) {
        AsyncStorage.setItem(ORPHAN_SUMMARY_KEY, JSON.stringify([...shown, s.id].slice(-20))).catch(() => {});
        const secs  = res.session.actualDurationSec ?? (s.plannedDuration ?? s.duration) * 60;
        const pomo  = s.timerMode === 'POMODORO';
        navigate('SessionComplete', {
          categoryId:      s.categoryId,
          customName:      s.title,
          actualMinutes:   String(Math.max(1, Math.round(secs / 60))),
          focusScore:      res.session.focusScore != null ? String(res.session.focusScore) : '—',
          blockedLabel:    '',
          blockedAttempts: String(attempts),
          // The streak and "extended" exactly as the server answered.
          ...streakParams(streakFromEndReply(res)),
          // Milestones newly earned by every session ended here, not only
          // this one.
          ...milestonesParam(earnedHere),
          ...recallParam(res.session),
          ...temptationsParam(resisted?.summary ?? null),
          ...strikeAppsParam(apps),
          breaksTaken:     String(pomo ? 0 : res.session.breaksTaken  ?? 0),
          breakMinutes:    String(pomo ? 0 : res.session.breakMinutes ?? 0),
          finishedWhileClosed: '1',
          focusMode:       s.focusMode ?? '',
          strike:          res.session.strike ? '1' : '',
          strikeReason:    res.session.strike ? (res.session.strikeReason ?? '') : '',
        });
        return 'summary';
      }
    }
    return null;
  }, [token, refreshSessions, navigate, applyStreak]);

  const refreshTags = useCallback(() => {
    if (!token) return;
    apiFetch<UserTag[]>('/user/nfc-tags', token)
      .then(setUserTags)
      .catch(console.error);
  }, [token]);

  // Re-fetch sessions and user profile from the API whenever the token changes.
  // On 401 (expired/invalid token), clear stored auth and bounce to Login.
  useEffect(() => {
    if (!token) {
      setSessions([]);
      return;
    }

    // Send any session end kept while offline first, so the list is current.
    const reconciled = flushPendingEnds(token).catch(() => [])
      .then(() => apiFetch<RawSessionRecord[]>('/sessions', token))
      .then(async raw => {
        const list = raw.map(normalizeBreakFields);
        setSessions(list);
        const shown = await reconcileOrphans(list);
        setListReady(true);
        return shown;
      })
      .catch((e: any): 'signedOut' | null => {
        if (e?.status === 401) { signOut(); return 'signedOut'; }
        setSessions([]);
        return null;
      });
    // The streak waits for every end above to reach the server (see refreshStreak).
    launchEndsRef.current = reconciled;
    refreshStreak();

    // Permission-priming onboarding chain (Screen Time → Calendar), each shown
    // at most once per device. nextOnboardingStep skips steps that don't apply /
    // were already handled and marks them seen, so this can never nag. It runs
    // after orphan reconciliation: a resumed session or a "finished while
    // closed" summary comes first, and onboarding waits for the next launch
    // (not called at all, so no step is marked seen).
    (async () => {
      if (await reconciled) return;
      const step = await nextOnboardingStep();
      // Re-check at navigate time: don't interrupt a session resumed mid-await.
      if (step && currentRef.current !== 'ActiveSession') navigate(step);
    })().catch(console.error);

    apiFetch<UserTag[]>('/user/nfc-tags', token)
      .then(setUserTags)
      .catch(console.error);

    // Load categories up front so any screen (History, Dashboard) can resolve a
    // session's categoryId → name without waiting for the Create screen to mount.
    apiFetch<SessionCategory[]>('/user/categories', token)
      .then(categories => updateUser({ categories }))
      .catch(console.error);

    apiFetch<{ name: string; email: string; createdAt?: string; hasPassword?: boolean; settings: Record<string, any> }>('/user/me', token)
      .then(me => {
        updateUser({
          name:                 me.name,
          email:                me.email,
          createdAt:            me.createdAt,
          hasPassword:          me.hasPassword,
          dailyGoalMinutes:     me.settings?.dailyGoalMinutes     ?? 120,
          weeklyGoalMinutes:    me.settings?.weeklyGoalMinutes     ?? 600,
          preferredDuration:    me.settings?.defaultDuration       ?? 25,
          pomodoroEnabled:      me.settings?.defaultTimerMode === 'POMODORO',
          streakMode:           me.settings?.streakMode === 'WEEKLY' ? 'WEEKLY' : 'DAILY',
          weeklyTarget:         me.settings?.weeklyTarget          ?? 5,
          notificationsEnabled: me.settings?.notificationsEnabled  ?? true,
          reminderHour:         me.settings?.reminderHour          ?? 20,
          nudgeHour:            me.settings?.nudgeHour             ?? 9,
          notify: {
            dailyNudge:      me.settings?.notify?.dailyNudge      ?? true,
            inSessionAlerts: me.settings?.notify?.inSessionAlerts ?? true,
            dailySummary:    me.settings?.notify?.dailySummary    ?? true,
            streakAlert:     me.settings?.notify?.streakAlert     ?? true,
            goalNudge:       me.settings?.notify?.goalNudge       ?? true,
            goalAchieved:    me.settings?.notify?.goalAchieved    ?? true,
          },
        });

        // Keep the backend's "today" boundary aligned with this device's local
        // calendar day (used to compute session dateStr) so analytics date-range
        // queries don't silently exclude sessions logged near midnight.
        const deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (deviceTz && me.settings?.timezone !== deviceTz) {
          apiFetch('/user/settings', token, {
            method: 'PATCH',
            body: JSON.stringify({ timezone: deviceTz }),
          }).catch(console.error);
        }
      })
      .catch((e: any) => {
        if (e?.status === 401) signOut();
        else console.error(e);
      });
  }, [token, updateUser, signOut, reconcileOrphans, refreshStreak]);

  const endLiveSession = useCallback(() => { endingRef.current = true; }, []);
  const hasLiveSession = !!liveSession;
  const base = useMemo<BaseNav>(() => ({
    navigate, replace, reset, goBack, backTo, waveTo,
    sessions, addSession, deleteSession, refreshSessions,
    streak, applyStreak, refreshStreak, markFreezeNotesSeen,
    user, updateUser, userTags, refreshTags,
    token, setToken, signOut, requestSignOut,
    hasLiveSession, endLiveSession, reportSession: setLiveInfo,
  }), [
    navigate, replace, reset, goBack, backTo, waveTo,
    sessions, addSession, deleteSession, refreshSessions,
    streak, applyStreak, refreshStreak, markFreezeNotesSeen,
    user, updateUser, userTags, refreshTags,
    token, setToken, signOut, requestSignOut,
    hasLiveSession, endLiveSession,
  ]);

  // The screens that are mounted, the last opened drawn on top. The running
  // session is always one of them: its screen keeps the session going.
  const live: NavEntry[] = liveSession ? [{ id: liveSession.key, screen: 'ActiveSession', params: liveSession.params }] : [];
  const mounted = mountedEntries(view, Object.values(tabsRef.current), [])
    .filter(e => e.screen !== 'ActiveSession')
    .concat(live)
    .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  const mountedIds = mounted.map(e => e.id).join();
  useEffect(() => {
    const { stack, shown } = viewRef.current;
    const used = new Set([...mounted, ...stack, ...shown].map(e => e.id));
    for (const id of slides.keys()) if (!used.has(id)) { slides.delete(id); order.delete(id); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mountedIds]);
  const canGoBack = view.stack.length > 1;
  const peeked    = view.preview ? view.stack[view.stack.length - 2] : null;

  // If the fonts fail to load, the app goes on with the system font.
  const fontsReady = fontsLoaded || !!fontError;
  // With the scene, its first layout takes the launch screen away (below).
  const plain = hydrated && fontsReady && appearanceRead && scene === 'done';
  useEffect(() => { if (plain) SplashScreen.hideAsync().catch(() => {}); }, [plain]);
  if (!fontsReady || !appearanceRead || scene === 'wait') return null;

  const barOn = !!TAB_OF[current];

  return (
    <View style={{ flex: 1, backgroundColor: c.bg.top }}>
      <StatusBar style={c.night ? 'light' : 'dark'} />

      {/* Shared background behind every screen, in day or night colours. */}
      <Backdrop />

      {hydrated && <>
      {mounted.map(e => {
        const top   = e.id === topEntry.id;
        const shown = view.shown.some(s => s.id === e.id);
        const at    = view.stack.findIndex(s => s.id === e.id);
        return (
          <ScreenLayer key={e.id} slide={slideOf(e)} width={width} top={top} shown={shown} moving={view.moving}>
            <ScreenView
              entry={e}
              base={base}
              fresh={top || e.id === peeked?.id}
              below={at < 0 ? canGoBack : at > 0}
              isTop={isTop}
              top={top}
              drawn={shown}
            />
          </ScreenLayer>
        );
      })}

      {canGoBack && (
        <View
          {...edgeSwipe.panHandlers}
          style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 24 }}
        />
      )}

      <Reanimated.View
        style={[StyleSheet.absoluteFill, barMove]}
        pointerEvents="box-none"
        accessibilityElementsHidden={!barOn}
        importantForAccessibility={barOn ? 'auto' : 'no-hide-descendants'}
      >
        <TabBar active={barTab} onPress={onTab} bottom={insets.bottom} />
      </Reanimated.View>

      {/* Way back to a session running in the background. */}
      {liveSession && current !== 'ActiveSession' && (
        <Reanimated.View style={[StyleSheet.absoluteFill, pillMove]} pointerEvents="box-none">
        <SessionPill
          info={liveInfo}
          bottom={PILL_BOTTOM}
          besideAssistant={ASSISTANT_BUTTON.includes(current)}
          onPress={() => { hLight(); navigate('ActiveSession'); }}
        />
        </Reanimated.View>
      )}

      <WaveCurtain ref={waveRef} />
      </>}

      {scene === 'play' && (
        <Animated.View
          style={[StyleSheet.absoluteFill, { opacity: sceneOpacity }]}
          accessibilityViewIsModal
          onLayout={() => { SplashScreen.hideAsync().catch(() => {}); }}
        >
          <SplashScene ready={hydrated} onDone={finishScene} />
        </Animated.View>
      )}
    </View>
  );
}

