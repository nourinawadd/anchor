import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, Platform,
  Alert, Animated, Modal, Easing, AppState,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NavProps } from '../App';
import {
  toDateStr, fmtHHMM, normalizeBreakState, recordedBreakMs,
  type BreakPlan, type BreakRecord, type RawBreakState, type SessionBreakState,
} from '../store/sessions';
import CircularProgress from '../components/CircularProgress';
import { colors, spacing, radii, fontSize } from '../constants/theme';
import { apiFetch } from '../api/client';
import { startBreak, endBreak, BreakError } from '../api/breaks';
import { hLight, hMedium, hSuccess } from '../utils/haptics';
import { initNFC, readTag, cancelScan, isNFCSupported } from '../utils/nfc';
import { isPadDevice, useResponsive } from '../utils/responsive';
import { addSessionEvent } from '../utils/calendar';
import {
  scheduleSessionAlert, cancelSessionAlert, scheduleStrictWarning, cancelStrictWarning,
} from '../notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  parseFocusMode, shieldsApps, modeLabel, tagNeededToStop, localStrike,
  STRICT_AWAY_STORAGE_KEY, type StrikeReason,
} from '../utils/focusMode';
import { decideStrictAbsence, strictDeadline, LOCK_FROM_ANCHOR_MS } from '../utils/presence';
import { queueEnd, isRetryable } from '../utils/pendingEnds';
import { streakFromEndReply, streakParams } from '../utils/streak';
import { earnedFromEndReply, mergeEarned, milestonesParam, type EarnedMilestone } from '../utils/milestones';
import { recallParam } from '../utils/recall';
import { breakRanges, temptationsParam } from '../utils/temptations';
import { recordTemptations } from '../utils/temptationStore';
import { hardLockPlan, HARD_MAX_ATTEMPTS } from '../utils/hardLock';
import { rememberStrikeLock } from '../utils/strikeLock';
import { readAttempts } from '../utils/shieldAttempts';
import {
  startMonitoring as startLockMonitoring,
  stopMonitoring as stopLockMonitoring,
  getFacts as getPresenceFacts,
  beginBackgroundTask,
  endBackgroundTask,
} from 'anchor-app-presence';
import {
  isSupported as screenTimeSupported,
  hasSelection as screenTimeHasSelection,
  applyShield as applyScreenTimeShield,
  clearShield as clearScreenTimeShield,
  getSelectionSummary,
  isHardLockReady, setHardLock, endHardLock, beginAttempts, endAttempts,
} from 'anchor-screen-time';
import { describeBlocked, blockedAttemptsSupported } from '../utils/blocked';
import {
  isSupported as liveActivitySupported,
  startActivity as startLiveActivity,
  updateActivity as updateLiveActivity,
  endActivity as endLiveActivity,
} from 'anchor-live-activity';
import { liveActivityName } from '../utils/liveActivityPrivacy';

// Slate background of the focus screen (matches the dark blue-grey mockup).
const SLATE      = '#313852';
const RING_TRACK = 'rgba(255,255,255,0.12)';
const RING_ARC   = 'rgba(255,255,255,0.92)';

function fmt(secs: number) {
  const m = Math.floor(secs / 60).toString().padStart(2, '0');
  const s = (secs % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

type NfcModalPhase = 'scanning' | 'unregistered';

/** A Custom Break in progress on this screen (Countdown only). */
type CustomBreak = {
  type: 'PLANNED' | 'ON_DEMAND';
  plannedIndex: number | null;
  duration: number;         // minutes
  savedFocusSecs: number;   // focus time left when the break started; restored after
  startedAtMs: number;      // wall-clock start (for the local break-time fallback)
  synced: boolean;          // server confirmed the start (set later for planned breaks)
};
type NewBreak = Omit<CustomBreak, 'savedFocusSecs' | 'startedAtMs'>;

const ON_DEMAND_PRESETS = [5, 10, 15];

/** The Custom Breaks plan passed by CreateSession as JSON, or null if none/invalid. */
function parseBreakPlanParam(raw: string | undefined): BreakPlan | null {
  if (!raw) return null;
  try {
    return normalizeBreakState({ breakPlan: JSON.parse(raw) }).breakPlan;
  } catch {
    console.warn('[breaks] ignoring malformed breakPlan param');
    return null;
  }
}

// The screen stays mounted for the whole session (App hides it while the user
// is elsewhere); `visible` is false then, and its popups stay hidden.
export default function ActiveSessionScreen({ nav, visible = true }: { nav: NavProps; visible?: boolean }) {
  const { isWide } = useResponsive();
  const ringSize    = isWide ? 320 : 250;
  const totalSecs   = parseInt(nav.params.plannedDuration ?? '45') * 60;
  const isPomo      = nav.params.pomodoro === 'true';
  const pomoWork    = parseInt(nav.params.pomodoroWork  ?? '25');
  const pomoBreak   = parseInt(nav.params.pomodoroBreak ?? '5');
  const blockedApps = (nav.params.blockedApps ?? '').split(',').filter(Boolean);
  const sessionName = nav.params.customName || 'Untitled';
  // Focus Modes (docs/focus-modes.md). null = no mode (a session resumed from
  // before Focus Modes): shielded as before, never a strike.
  const focusMode   = parseFocusMode(nav.params.focusMode);
  const isStrict    = focusMode === 'STRICT';
  const isHard      = focusMode === 'HARD';
  const shields     = shieldsApps(focusMode);

  const FOCUS_SECS = isPomo ? pomoWork  * 60 : totalSecs;
  const BREAK_SECS = isPomo ? pomoBreak * 60 : 0;
  const maxRounds  = isPomo ? Math.max(Math.ceil(totalSecs / (pomoWork * 60)), 1) : 1;

  // Resuming a session that survived an app kill: App passes the existing
  // session id + original start so we adopt it instead of creating a new one.
  const resumeId        = nav.params.resumeId || null;
  const resumeStartedAt = resumeId && nav.params.resumeStartedAt
    ? new Date(nav.params.resumeStartedAt)
    : null;

  // Custom Breaks — Countdown only; Pomodoro never sends or reads a plan.
  const breakPlan = isPomo ? null : parseBreakPlanParam(nav.params.breakPlan);
  // A new session with a plan waits for the server to accept it before the
  // timer, shield and Live Activity start; a rejected plan means no session.
  // Hard waits too: the server checks the tag and counts the attempts.
  const awaitsServer = (!!breakPlan || isHard) && !resumeId && !!nav.token;

  // Resuming a Custom Breaks session after an app kill: App passes the recorded
  // breaks. Read once at mount. `open` is a break still running; `expiredOpen`
  // one that was open but whose time ran out while the app was dead.
  const [resumeBreakInfo] = useState(() => {
    if (isPomo || !breakPlan || !resumeStartedAt) return null;
    let raw: any = null;
    try { raw = nav.params.resumeBreaks ? JSON.parse(nav.params.resumeBreaks) : null; } catch { /* ignore */ }
    const breaks: BreakRecord[] = Array.isArray(raw?.breaks) ? raw.breaks : [];
    const active: BreakRecord | null = raw?.activeBreak ?? breaks.find(b => b.endedAtISO === null) ?? null;
    const list = active && !breaks.some(b => b.startedAtISO === active.startedAtISO)
      ? [...breaks, active]
      : breaks;
    const nowMs     = Date.now();
    const openCapMs = active ? Date.parse(active.startedAtISO) + active.duration * 60_000 : 0;
    const isOpen    = !!active && nowMs < openCapMs;
    const closed    = isOpen ? list.filter(b => b.startedAtISO !== active!.startedAtISO) : list;
    return {
      list,
      breakMs:     recordedBreakMs(list, nowMs),     // all break time so far (open one up to now)
      closedMs:    recordedBreakMs(closed, nowMs),   // excluding a still-running break
      open:        isOpen ? active : null,
      openCapMs,
      expiredOpen: !!active && !isOpen,
    };
  });

  // Fast-forward the timer to where it would be had the app stayed alive:
  // walk the elapsed wall-clock time through the phase sequence (same scheme
  // as reconcilePomodoro below), banking focus time for finished phases.
  const initialState = (() => {
    if (!resumeStartedAt) {
      return { phase: 'focus' as const, round: 1, remaining: FOCUS_SECS, banked: 0 };
    }
    let over = (Date.now() - resumeStartedAt.getTime()) / 1000;
    if (!isPomo && resumeBreakInfo) {
      // Custom Breaks: focus done = time elapsed − time spent in breaks (pauses
      // are ignored, exactly like the plan-less recovery below).
      const focusDone = Math.min(totalSecs, Math.max(0, over - resumeBreakInfo.breakMs / 1000));
      return {
        phase:     'focus' as const,
        round:     1,
        remaining: Math.max(0, Math.round(totalSecs - focusDone)),
        banked:    focusDone,
      };
    }
    if (!isPomo) {
      return {
        phase:     'focus' as const,
        round:     1,
        remaining: Math.max(0, Math.round(totalSecs - over)),
        banked:    Math.min(totalSecs, over),
      };
    }
    let p: 'focus' | 'break' = 'focus';
    let r = 1;
    let banked = 0;
    for (;;) {
      const dur = p === 'focus' ? FOCUS_SECS : BREAK_SECS;
      if (over < dur) {
        if (p === 'focus') banked += over;
        return { phase: p, round: r, remaining: Math.max(1, Math.round(dur - over)), banked };
      }
      over -= dur;
      if (p === 'focus') {
        banked += FOCUS_SECS;
        p = 'break';
      } else {
        if (r + 1 > maxRounds) return { phase: p, round: r, remaining: 0, banked };
        r += 1;
        p = 'focus';
      }
    }
  })();

  const [phase,        setPhase]        = useState<'focus' | 'break'>(initialState.phase);
  const [round,        setRound]        = useState(initialState.round);
  const [remaining,    setRemaining]    = useState(initialState.remaining);
  const [running,      setRunning]      = useState(initialState.remaining > 0 && !awaitsServer);
  const [creating,     setCreating]     = useState(awaitsServer);  // waiting on POST /sessions
  // Break info as last returned by the server (or the mock). Countdown only;
  // a resumed session starts from the record App already loaded.
  const [breakState,   setBreakState]   = useState<SessionBreakState | null>(() => {
    if (isPomo || !resumeId) return null;
    const rec = nav.sessions.find(s => s.id === resumeId);
    return rec ? normalizeBreakState(rec) : null;
  });
  const [nfcModal,     setNfcModal]     = useState(false);
  const [nfcPhase,     setNfcPhase]     = useState<NfcModalPhase>('scanning');
  const [stLabel,      setStLabel]      = useState('');  // "1 category · 2 apps" shielded by Screen Time
  // Taps on the blocked-app shield this session, read when Anchor comes back.
  const [blockedAttempts, setBlockedAttempts] = useState(0);
  // Hard, but the native lock couldn't be set: use the normal shield instead.
  const [hardFallback, setHardFallback] = useState(false);

  const startedAt      = useRef(resumeStartedAt ?? new Date());
  const sessionIdRef   = useRef<string | null>(null);
  const shieldAppliedRef = useRef(false);

  // Wall-clock timer anchoring — so backgrounding can't freeze the countdown.
  const deadlineRef      = useRef(0);                   // ms timestamp the phase ends
  const focusAccumRef    = useRef(initialState.banked); // committed focus seconds
  const focusRunStartRef = useRef<number | null>(null); // start of the live focus run
  // Custom Breaks: a focus run never counts past this instant — the moment the
  // next planned break is due. Always Infinity for Pomodoro / plan-less sessions.
  const focusCapMsRef    = useRef(Infinity);

  // ── Custom Breaks (Countdown only) ──
  // A resumed session whose break is still running starts inside that break.
  const [customBreak,        setCustomBreak]        = useState<CustomBreak | null>(() => {
    const open = resumeBreakInfo?.open;
    if (!open || initialState.remaining <= 0) return null;
    return {
      type:           open.type,
      plannedIndex:   open.plannedIndex,
      duration:       open.duration,
      savedFocusSecs: initialState.remaining,
      startedAtMs:    Date.parse(open.startedAtISO),
      synced:         true,   // the server recorded it
    };
  });
  const [breakRemaining,     setBreakRemaining]     = useState(() =>   // seconds
    resumeBreakInfo?.open ? Math.max(1, Math.round((resumeBreakInfo.openCapMs - Date.now()) / 1000)) : 0);
  const [breakSheet,         setBreakSheet]         = useState(false);
  const [breakBusy,          setBreakBusy]          = useState(false);  // waiting on the server
  const [customPick,         setCustomPick]         = useState<number | null>(null);
  const [allowanceExhausted, setAllowanceExhausted] = useState(false);
  const customBreakRef   = useRef<CustomBreak | null>(customBreak);
  const breakDeadlineRef = useRef(0);
  const breakOpsRef      = useRef<Promise<unknown>>(Promise.resolve());
  // Local tally of breaks taken on this screen — the fallback for the summary
  // when the server's /end reply has no break totals.
  // A resumed session starts from its recorded breaks.
  const localBreaksRef   = useRef({
    count:    resumeBreakInfo?.list.length ?? 0,
    closedMs: resumeBreakInfo?.closedMs ?? 0,
  });
  // When each Custom Break ran: shield taps during one aren't temptations.
  const breakTimesRef    = useRef<[number, number][]>(breakRanges(resumeBreakInfo?.list ?? []));
  // Planned breaks already taken (each happens once); seeded from a resumed record.
  const takenPlannedRef  = useRef<Set<number>>(new Set(
    [...(resumeBreakInfo?.list ?? []), ...(breakState?.breaks ?? [])]
      .filter(b => b.type === 'PLANNED' && b.plannedIndex != null)
      .map(b => b.plannedIndex as number),
  ));
  // The plan in force: the one passed in, else the one the server returned.
  const plan    = isPomo ? null : (breakPlan ?? breakState?.breakPlan ?? null);
  const planRef = useRef(plan);
  planRef.current = plan;
  // The focus countdown runs only when not paused and not on a Custom Break.
  // Pomodoro never has a customBreak, so for it this is exactly `running`.
  const focusRunning = running && !customBreak;
  // Apps unblock during a Custom Break only if the plan says so (never for Pomodoro).
  const breakUnlocks = !!customBreak && !!plan?.unlockAppsDuringBreak;
  // Bumped on foreground (plan sessions only) so the phase alert is rescheduled.
  const [alertNonce, setAlertNonce] = useState(0);
  // Shield calls run one at a time, so a quick block→unblock→block can't land out of order.
  const shieldOpsRef = useRef<Promise<void>>(Promise.resolve());
  const unmountedRef = useRef(false);

  const phaseRef = useRef(phase);
  const roundRef = useRef(round);
  useEffect(() => { phaseRef.current = phase; }, [phase]);
  useEffect(() => { roundRef.current = round; }, [round]);
  // Read at end time: the NFC end path awaits a tag scan, so its closure's
  // `remaining` can be stale by then.
  const remainingRef = useRef(remaining);
  useEffect(() => { remainingRef.current = remaining; }, [remaining]);

  // NFC pulse refs for the end-session modal
  const nfcPulse1   = useRef(new Animated.Value(1)).current;
  const nfcPulse2   = useRef(new Animated.Value(1)).current;
  const nfcOpacity1 = useRef(new Animated.Value(0.45)).current;
  const nfcOpacity2 = useRef(new Animated.Value(0.25)).current;

  const startNfcPulse = () => {
    const ring = (scale: Animated.Value, op: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.parallel([
            Animated.timing(scale, { toValue: 1.9, duration: 1500, easing: Easing.out(Easing.ease), useNativeDriver: true }),
            Animated.timing(op,    { toValue: 0,   duration: 1500, easing: Easing.out(Easing.ease), useNativeDriver: true }),
          ]),
          Animated.parallel([
            Animated.timing(scale, { toValue: 1, duration: 0, useNativeDriver: true }),
            Animated.timing(op,    { toValue: delay === 0 ? 0.45 : 0.25, duration: 0, useNativeDriver: true }),
          ]),
        ])
      );
    ring(nfcPulse1, nfcOpacity1, 0).start();
    ring(nfcPulse2, nfcOpacity2, 750).start();
  };

  const stopNfcPulse = () => {
    nfcPulse1.stopAnimation(); nfcPulse1.setValue(1); nfcOpacity1.setValue(0.45);
    nfcPulse2.stopAnimation(); nfcPulse2.setValue(1); nfcOpacity2.setValue(0.25);
  };

  useEffect(() => {
    // Resumed sessions already exist server-side — adopt the id, don't re-create.
    if (resumeId) {
      sessionIdRef.current = resumeId;
      startCountingAttempts(resumeId);
      // A break that ran out while the app was dead: close it (the server may
      // already have, hence NO_OPEN_BREAK is fine). Focus resumes meanwhile.
      if (resumeBreakInfo?.expiredOpen) {
        enqueueBreakOp(() => endBreak(resumeId, nav.token))
          .then(setBreakState)
          .catch(e => {
            if (!(e instanceof BreakError && e.code === 'NO_OPEN_BREAK')) {
              console.warn('[breaks] failed to close expired break on resume', e);
            }
          });
      }
      return;
    }
    if (!nav.token) return;
    const now = startedAt.current;
    const nfcTag = nav.params.nfcTag || null;
    apiFetch<{ id: string } & RawBreakState>('/sessions', nav.token, {
      method: 'POST',
      body: JSON.stringify({
        categoryId:   nav.params.categoryId || 'uncategorized',
        customName:   nav.params.customName || 'Untitled',
        timerMode:   isPomo ? 'POMODORO' : 'COUNTDOWN',
        // Planned focus time in seconds; the legacy minutes field is kept
        // so this build also works against a not-yet-upgraded backend.
        plannedDurationSec: parseInt(nav.params.plannedDuration ?? '45') * 60,
        timerConfig: {
          plannedDuration: parseInt(nav.params.plannedDuration ?? '45'),
          pomodoroWork:    pomoWork,
          pomodoroBreak:   pomoBreak,
        },
        blockedApps,
        // The mode decides blocking on the server too; blockApps is what an
        // older backend (no Focus Modes) reads.
        ...(focusMode ? { focusMode } : {}),
        blockApps:   shields,
        // Study or Other (Recall Cards). '' when resumed from an older session.
        ...(nav.params.sessionType ? { sessionType: nav.params.sessionType } : {}),
        // The server derives the session's day from startedAt in this zone;
        // dateStr is still sent for older backends.
        timezone:    Intl.DateTimeFormat().resolvedOptions().timeZone,
        dateStr:     toDateStr(now),
        startedAt:   now.toISOString(),
        nfcTagUid:   nfcTag,
        ...(breakPlan ? { breakPlan } : {}),
        // Focus-Risk prediction shown on setup (optional; server ignores bad ids).
        ...(nav.params.riskPredictionId ? { riskPredictionId: nav.params.riskPredictionId } : {}),
        // Started from a Study Planner block (optional): links the session to it.
        ...(nav.params.planBlockId ? { planBlockId: nav.params.planBlockId } : {}),
      }),
    })
      .then(data => {
        sessionIdRef.current = data.id;
        startCountingAttempts(data.id);
        if (!isPomo) setBreakState(normalizeBreakState(data));
        if (awaitsServer) { setCreating(false); setRunning(true); }
      })
      .catch((err: any) => {
        console.error(err);
        if (!awaitsServer) return;   // unchanged: plan-less sessions carry on offline
        if (typeof err?.status === 'number' || isHard) {
          // The server answered and refused (e.g. an invalid break plan): no
          // session exists, so don't start one. Leaving unmounts this screen.
          // Hard never runs without the server.
          Alert.alert(
            "Couldn't start session",
            typeof err?.status !== 'number'
              ? 'Hard mode needs an internet connection to start.'
              : err.message || 'The server rejected this session’s break plan.',
            [{ text: 'OK', onPress: () => { nav.endLiveSession(); nav.navigate('CreateSession'); } }],
            { cancelable: false },
          );
        } else {
          // Network failure — same as today: run the session locally.
          setCreating(false);
          setRunning(true);
        }
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The shield follows the phase: apps blocked during focus, unblocked during
  // breaks. Pausing mid-focus keeps the block (a pause is not a break). Round
  // is a dep so a background catch-up that lands on the same phase value (e.g.
  // focus→break→focus) still re-asserts the shield on foreground.
  // Custom Breaks: apps stay blocked during a break unless the plan unlocks them
  // (breakUnlocks); they're blocked again as soon as focus resumes.
  // Focus Modes: this shield is for Medium (or a session with no mode); Easy
  // and Strict never apply it (and clear any one left behind). Hard has its own
  // lock (below) and uses this one only if that couldn't be set.
  useEffect(() => {
    if (!screenTimeSupported() || creating) return;   // nothing is blocked until the server accepts
    const block = shields && (!isHard || hardFallback) && phase === 'focus' && !breakUnlocks;
    shieldOpsRef.current = shieldOpsRef.current.then(async () => {
      if (unmountedRef.current) return;   // session over — never re-block after leaving
      try {
        if (block) {
          if (!shieldAppliedRef.current && await screenTimeHasSelection()) {
            await applyScreenTimeShield();
            shieldAppliedRef.current = true;
          }
        } else {
          // Unconditional: a resumed session runs in a fresh process whose ref
          // is false, but the previous process's shield persists system-wide.
          await clearScreenTimeShield();
          shieldAppliedRef.current = false;
        }
      } catch {
        // Authorization revoked or no selection — silently skip, session continues
      }
    });
  }, [phase, round, creating, breakUnlocks, hardFallback]);

  // What the user has shielded (for the blocked card and the summary).
  useEffect(() => {
    if (!screenTimeSupported()) return;
    getSelectionSummary().then(s => setStLabel(describeBlocked(s))).catch(() => {});
  }, []);

  // Always lift the shield when the screen unmounts (session ended).
  // Queued behind any pending shield call, so an in-flight block can't outlive the session.
  useEffect(() => () => {
    unmountedRef.current = true;
    if (shieldAppliedRef.current) {
      clearScreenTimeShield().catch(() => {});
      shieldAppliedRef.current = false;
    }
    shieldOpsRef.current = shieldOpsRef.current.then(async () => {
      if (shieldAppliedRef.current) {
        await clearScreenTimeShield().catch(() => {});
        shieldAppliedRef.current = false;
      }
    });
  }, []);

  // Set once doEnd has ended the Live Activity, so unmount doesn't dismiss it again.
  const liveActivityEndedRef = useRef(false);

  /** Whether the phase now running is the session's last, i.e. the session is
   *  complete when it runs out. The widget uses it to show "Session complete"
   *  by itself if the app is suspended at that moment. Pomodoro ends after the
   *  final round's break; Countdown ends with focus once no planned break is
   *  still to come; a Custom Break is never last. */
  const phaseEndsSession = (p: 'focus' | 'break', r: number, inCustomBreak: boolean): boolean => {
    if (inCustomBreak) return false;
    if (isPomo) return p === 'break' && r >= maxRounds;
    return nextPlannedIndex() === null;
  };

  // Live Activity (Lock Screen / Dynamic Island timer): started once per mount
  // — which covers resumes too, since a resumed session re-mounts this screen —
  // and ended on unmount. The countdown ticks natively off endDateMs; the sync
  // effect below only sends updates at phase/round/pause transitions.
  // A session awaiting server acceptance starts it once `creating` clears.
  // The name is replaced by a generic one when the user hides session names
  // (Settings), since the activity is readable on the Lock Screen and Watch.
  useEffect(() => {
    if (!liveActivitySupported() || initialState.remaining <= 0 || creating) return;
    let cancelled = false;
    // Resumed inside a Custom Break: start in the break phase, not focus.
    const inBreak  = !!customBreakRef.current;
    const phase0   = inBreak ? 'break' : initialState.phase;
    const left     = inBreak ? breakRemaining : initialState.remaining;
    const length0  = customBreakRef.current ? customBreakRef.current.duration * 60 : phase0 === 'focus' ? FOCUS_SECS : BREAK_SECS;
    const endDateMs = Date.now() + left * 1000;
    liveActivityName(sessionName).then(name => {
      if (cancelled) return;
      return startLiveActivity({
        sessionName:   name,
        isPomo,
        maxRounds,
        phase:         phase0,
        round:         initialState.round,
        endDateMs,
        paused:        false,
        remainingSecs: left,
        totalSecs:     length0,
        endsSession:   phaseEndsSession(phase0, initialState.round, inBreak),
      });
    }).catch(() => {});
    return () => {
      cancelled = true;
      // doEnd already ended it — a completed session's "Session complete" card
      // must stay up, so don't dismiss it here.
      if (!liveActivityEndedRef.current) endLiveActivity().catch(() => {});
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creating]);

  const tickAnim = useRef(new Animated.Value(1)).current;
  const pulseTick = () =>
    Animated.sequence([
      Animated.timing(tickAnim, { toValue: 1.024, duration: 70,  useNativeDriver: true }),
      Animated.timing(tickAnim, { toValue: 1,     duration: 180, useNativeDriver: true }),
    ]).start();

  // Total focus seconds = banked runs + the in-flight run (if currently focusing).
  // A live run never counts past its phase deadline: if the timer expired while
  // the app was backgrounded/locked, the overshoot until the user comes back is
  // idle time, not focus — without the cap a 45-min session left to ring would
  // be recorded with however long it took to return to the app.
  const liveRunSecs = () => {
    if (focusRunStartRef.current == null) return 0;
    const end = Math.min(Date.now(), deadlineRef.current, focusCapMsRef.current);
    return Math.max(0, (end - focusRunStartRef.current) / 1000);
  };
  const commitFocus = () => {
    focusAccumRef.current += liveRunSecs();
    focusRunStartRef.current = null;
  };
  const focusElapsedSecs = () => Math.round(focusAccumRef.current + liveRunSecs());

  // ─── Custom Breaks (Countdown only — every helper is a no-op for Pomodoro) ────
  // Server calls run one at a time, so an "end" can never overtake its "start".
  const enqueueBreakOp = <T,>(fn: () => Promise<T>): Promise<T> => {
    const run = breakOpsRef.current.then(fn, fn);
    breakOpsRef.current = run.catch(() => {});
    return run;
  };

  /** Index of the earliest planned break not yet taken, or null. */
  const nextPlannedIndex = (): number | null => {
    const list = planRef.current?.planned ?? [];
    let best: number | null = null;
    list.forEach((b, i) => {
      if (takenPlannedRef.current.has(i)) return;
      if (best === null || b.startAfter < list[best].startAfter) best = i;
    });
    return best;
  };

  /** Wall-clock instant the next planned break falls due, for a focus run starting now. */
  const plannedCapMs = (): number => {
    if (isPomo) return Infinity;
    const i = nextPlannedIndex();
    if (i === null) return Infinity;
    const thresholdSecs = planRef.current!.planned[i].startAfter * 60;
    return Date.now() + Math.max(0, thresholdSecs - focusAccumRef.current) * 1000;
  };

  /** Switch to a break: freeze the focus time left at exactly where it stands. */
  const beginBreak = (b: NewBreak): CustomBreak => {
    // Focus ends now — or at the planned break's due time if that passed while
    // the app was backgrounded (the gap counts as neither focus nor break).
    const endMs = Math.min(Date.now(), focusCapMsRef.current, deadlineRef.current);
    const saved = Math.max(0, Math.round((deadlineRef.current - endMs) / 1000));
    focusCapMsRef.current = endMs;   // the focus run is banked up to endMs exactly
    const cb: CustomBreak = { ...b, savedFocusSecs: saved, startedAtMs: Date.now() };
    if (cb.type === 'PLANNED' && cb.plannedIndex !== null) takenPlannedRef.current.add(cb.plannedIndex);
    localBreaksRef.current.count += 1;
    breakTimesRef.current.push([cb.startedAtMs, cb.startedAtMs + cb.duration * 60_000]);
    customBreakRef.current = cb;
    setCustomBreak(cb);
    setBreakRemaining(cb.duration * 60);
    setRemaining(saved);
    hLight();
    return cb;
  };

  /** Tell the server a planned break started; one retry, then carry on locally. */
  const syncPlannedStart = (cb: CustomBreak) => {
    const id = sessionIdRef.current;
    if (!id || cb.plannedIndex === null) return;
    enqueueBreakOp(async () => {
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          setBreakState(await startBreak(id, { type: 'PLANNED', plannedIndex: cb.plannedIndex! }, nav.token));
          cb.synced = true;   // read by syncEnd; not rendered
          return;
        } catch (e) {
          if (attempt === 2) console.warn('[breaks] server did not record planned break; continuing locally', e);
        }
      }
    });
  };

  /** Tell the server the break ended. It caps breaks itself, so NO_OPEN_BREAK is fine. */
  const syncEnd = (cb: CustomBreak) => {
    const id = sessionIdRef.current;
    if (!id) return;
    enqueueBreakOp(async () => {
      if (!cb.synced) return;   // the server never knew about this break
      try {
        setBreakState(await endBreak(id, nav.token));
      } catch (e) {
        if (!(e instanceof BreakError && e.code === 'NO_OPEN_BREAK')) {
          console.warn('[breaks] failed to end break on server', e);
        }
      }
    });
  };

  /** Start the next planned break if focus time has reached it. True if it did. */
  const startDuePlannedBreak = (): boolean => {
    if (isPomo || customBreakRef.current || focusRunStartRef.current == null) return false;
    if (Date.now() < focusCapMsRef.current) return false;
    const i = nextPlannedIndex();
    if (i === null) return false;
    const cb = beginBreak({
      type: 'PLANNED', plannedIndex: i, duration: planRef.current!.planned[i].duration, synced: false,
    });
    syncPlannedStart(cb);
    return true;
  };

  /** Time spent on a break so far — wall clock, capped at its length (as the server counts it). */
  const breakSpentMs = (cb: CustomBreak) =>
    Math.max(0, Math.min(Date.now() - cb.startedAtMs, cb.duration * 60_000));

  /** End the open break and resume focus with exactly the time that was left. */
  const finishBreak = () => {
    const cb = customBreakRef.current;
    if (!cb) return;
    customBreakRef.current = null;
    localBreaksRef.current.closedMs += breakSpentMs(cb);
    const times = breakTimesRef.current[breakTimesRef.current.length - 1];
    if (times) times[1] = Math.min(times[1], Date.now());
    setCustomBreak(null);
    setBreakRemaining(0);
    setRemaining(cb.savedFocusSecs);
    hLight();
    syncEnd(cb);
    // The focus timer effect restarts now; a planned break already due fires on its first tick.
  };

  /** On-demand break: starts only once the server confirms it. */
  const takeOnDemandBreak = async (minutes: number) => {
    const id = sessionIdRef.current;
    if (!id) {
      Alert.alert("Can't take a break right now", "This session isn't connected to the server yet. Try again in a moment.");
      return;
    }
    setBreakBusy(true);
    try {
      const state = await enqueueBreakOp(() =>
        startBreak(id, { type: 'ON_DEMAND', duration: minutes }, nav.token));
      setBreakState(state);
      setBreakSheet(false);
      setCustomPick(null);
      const cb: NewBreak = { type: 'ON_DEMAND', plannedIndex: null, duration: minutes, synced: true };
      if (!customBreakRef.current && focusRunStartRef.current != null) {
        beginBreak(cb);
      } else {
        // Focus stopped while we waited (rare) — don't leave the server's break open.
        syncEnd({ ...cb, savedFocusSecs: 0, startedAtMs: Date.now() });
      }
    } catch (e) {
      const err = e instanceof BreakError ? e : new BreakError('UNKNOWN');
      if (err.code === 'ALLOWANCE_EXCEEDED') {
        setAllowanceExhausted(true);
        setBreakSheet(false);
        setCustomPick(null);
        Alert.alert('No breaks left', "You've used all your breaks for this session. You're doing great, keep going!");
      } else {
        Alert.alert("Couldn't start your break", err.message);
      }
    } finally {
      setBreakBusy(false);
    }
  };

  // Catch up the Pomodoro state when one or more phase deadlines passed while
  // backgrounded — a long absence can skip a whole focus+break (or more), not
  // just one phase. Walks forward through phases consuming the overflow, banking
  // focus time for the ended/skipped focus phases, and lands on the right
  // phase/round/remaining (or finishes). Returns true if it advanced the state.
  const reconcilePomodoro = () => {
    let over = (Date.now() - deadlineRef.current) / 1000;
    if (over <= 0) return false;                 // current phase still running

    // The current phase fully elapsed. If it was focus, bank it up to its end
    // (commitFocus caps the run at the deadline — the overflow belongs to later
    // phases) and close the run.
    if (phaseRef.current === 'focus') commitFocus();

    let p = phaseRef.current;
    let r = roundRef.current;
    for (;;) {
      if (p === 'focus') {
        p = 'break';                             // focus → break
        if (over < BREAK_SECS) break;
        over -= BREAK_SECS;                      // break fully skipped (not focus, not banked)
      } else {
        if (r + 1 > maxRounds) {                 // break → done
          setRunning(false);
          setRemaining(0);
          return true;
        }
        r += 1;
        p = 'focus';                             // break → next round's focus
        if (over < FOCUS_SECS) {
          focusAccumRef.current += over;         // landed mid-focus: bank elapsed part
          break;                                 // the live run (set by the timer effect) covers the rest
        }
        focusAccumRef.current += FOCUS_SECS;     // focus phase fully skipped → counts in full
        over -= FOCUS_SECS;
      }
    }

    const landedDur = p === 'focus' ? FOCUS_SECS : BREAK_SECS;
    setPhase(p);
    setRound(r);
    setRemaining(Math.max(1, Math.round(landedDur - over)));
    return true;
  };

  // Drive the countdown from a wall-clock deadline rather than counting ticks.
  // setInterval is suspended while the app is backgrounded, so tick-counting
  // would freeze and undercount. Anchoring to Date.now() means the timer
  // reflects real elapsed time the moment we recompute (next tick / foreground).
  // Custom Breaks: this runs only while `focusRunning` (not on a break); each
  // tick first checks whether a planned break is due (always false for Pomodoro).
  useEffect(() => {
    if (!focusRunning) return;
    deadlineRef.current = Date.now() + remaining * 1000;
    if (phase === 'focus') {
      focusRunStartRef.current = Date.now();
      focusCapMsRef.current    = plannedCapMs();
    }
    const id = setInterval(() => {
      if (startDuePlannedBreak()) { clearInterval(id); return; }
      const left = Math.max(0, Math.round((deadlineRef.current - Date.now()) / 1000));
      setRemaining(prev => {
        if (left < prev) pulseTick();
        return left;
      });
      if (left <= 0) clearInterval(id);
    }, 250);
    // Cleanup ends the active segment (pause / phase change / unmount): stop the
    // ticker and bank the focus time accrued during it.
    return () => { clearInterval(id); commitFocus(); };
  // `round` is included so a catch-up that lands on the same phase value (e.g.
  // focus→break→focus) still re-anchors the deadline for the new phase.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRunning, phase, round]);

  // Custom Break countdown — wall-clock anchored like the focus timer. Pausing
  // (running=false) stops it and keeps breakRemaining frozen; resuming re-anchors.
  useEffect(() => {
    if (!customBreak || !running) return;
    breakDeadlineRef.current = Date.now() + breakRemaining * 1000;
    const id = setInterval(() => {
      const left = Math.max(0, Math.round((breakDeadlineRef.current - Date.now()) / 1000));
      setBreakRemaining(left);
      if (left <= 0) { clearInterval(id); finishBreak(); }
    }, 250);
    return () => clearInterval(id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customBreak, running]);

  // What the user should be told when the current phase's deadline arrives.
  const nextPhaseAlert = (): { title: string; body: string } | null => {
    if (!isPomo) {
      return phase === 'focus'
        ? { title: 'Session complete! 🎯', body: 'Great work — tap to see your results.' }
        : null;
    }
    if (phase === 'focus') {
      return { title: 'Time for a break 🌿', body: `Round ${round} done. Step away for ${pomoBreak} min.` };
    }
    return round < maxRounds
      ? { title: 'Break over — back to focus 💪', body: `Starting round ${round + 1} of ${maxRounds}.` }
      : { title: 'Session complete! 🎯', body: 'You finished all your rounds — tap to see your results.' };
  };

  // The single alert to hold right now. Pomodoro / plan-less: the phase-deadline
  // alert, exactly as before. Custom Breaks (Countdown): during focus, whichever
  // comes first of "Break starting" and session complete; during a break, a
  // heads-up 1 min before it ends (30 s for breaks of 2 min or less).
  const nextAlert = (): { date: Date; title: string; body: string } | null => {
    const cb = customBreakRef.current;
    if (cb) {
      const leadSecs = cb.duration <= 2 ? 30 : 60;
      return {
        date:  new Date(breakDeadlineRef.current - leadSecs * 1000),
        title: leadSecs === 60 ? 'Break ends in 1 minute ⏳' : 'Break ends in 30 seconds ⏳',
        body:  'Get ready to jump back into focus.',
      };
    }
    if (!isPomo && phase === 'focus' && focusCapMsRef.current < deadlineRef.current) {
      const i = nextPlannedIndex();
      if (i !== null) {
        const mins = planRef.current!.planned[i].duration;
        return {
          date:  new Date(focusCapMsRef.current),
          title: 'Break starting 🌿',
          body:  `Your ${mins}-min break starts now. Open Anchor to begin it.`,
        };
      }
    }
    const msg = nextPhaseAlert();
    return msg ? { date: new Date(deadlineRef.current), ...msg } : null;
  };

  // Schedule a local notification so a break / resume / completion still alerts
  // the user while the app is backgrounded. There's one slot, so it's replaced
  // at every change. The timer and break effects above re-anchor their deadlines
  // first (declared earlier, overlapping deps). For Pomodoro `focusRunning` is
  // `running`, customBreak stays null and alertNonce never changes, so it
  // fires exactly as before.
  useEffect(() => {
    if (running && (focusRunning || customBreak) && nav.user.notificationsEnabled) {
      const a = nextAlert();
      if (a) scheduleSessionAlert(a.date, a.title, a.body);
      else cancelSessionAlert();
    } else {
      cancelSessionAlert();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, focusRunning, phase, round, customBreak, alertNonce, nav.user.notificationsEnabled]);

  // Cancel any pending phase alert when leaving the screen (session ended/unmounted).
  useEffect(() => () => { cancelSessionAlert(); }, []);

  // Keep the Live Activity in sync at every phase/round/pause transition — the
  // same triggers that reschedule the local notification above. The timer
  // effect re-anchors deadlineRef first (declared earlier with the same deps),
  // so a running update always carries a fresh deadline. Pausing — and
  // completion, which lands here as running=false with remaining 0 — freezes
  // the widget on remainingSecs.
  // Custom Break: the widget shows the break phase counting down to the break's
  // end (frozen while paused), and switches back to focus when it ends. For
  // Pomodoro customBreak is always null and focusRunning === running.
  useEffect(() => {
    if (!liveActivitySupported() || creating) return;
    if (customBreak) {
      updateLiveActivity({
        phase:         'break',
        round,
        endDateMs:     running ? breakDeadlineRef.current : Date.now() + breakRemaining * 1000,
        paused:        !running,
        remainingSecs: breakRemaining,
        totalSecs:     customBreak.duration * 60,
        endsSession:   false,
      }).catch(() => {});
      return;
    }
    updateLiveActivity({
      phase,
      round,
      endDateMs:     focusRunning ? deadlineRef.current : Date.now() + remaining * 1000,
      paused:        !focusRunning,
      remainingSecs: remaining,
      totalSecs:     phase === 'focus' ? FOCUS_SECS : BREAK_SECS,
      endsSession:   phaseEndsSession(phase, round, false),
    }).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, focusRunning, phase, round, customBreak]);

  // Report the timer to App for the floating "session in progress" pill, at the
  // same transitions as the Live Activity (the deadlines above are fresh by now).
  useEffect(() => {
    const frozen = (label: 'Paused' | 'Starting…' | 'Complete', secs: number) =>
      nav.reportSession({ name: sessionName, label, endsAtMs: null, frozenSecs: secs });
    if (creating)            frozen('Starting…', remaining);
    else if (remaining <= 0 && !customBreak) frozen('Complete', 0);
    else if (!running)       frozen('Paused', customBreak ? breakRemaining : remaining);
    else if (customBreak)    nav.reportSession({ name: sessionName, label: 'Break', endsAtMs: breakDeadlineRef.current, frozenSecs: 0 });
    else nav.reportSession({
      name: sessionName,
      label: phase === 'break' ? 'Break' : 'Focus',   // Pomodoro break phase too
      endsAtMs: deadlineRef.current,
      frozenSecs: 0,
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, focusRunning, phase, round, customBreak, creating, remaining <= 0]);

  // Snap the timer to real elapsed time the instant we return to foreground
  // (don't wait for the next tick). For Pomodoro, reconcile any phases that
  // elapsed while away; otherwise just recompute remaining (0 → complete).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !running) return;
      // Plan sessions: reschedule the alert on return (batched with the updates below).
      if (planRef.current) setAlertNonce(n => n + 1);
      // Custom Break open: catch its countdown up (it may have run out while away).
      if (customBreakRef.current) {
        const left = Math.max(0, Math.round((breakDeadlineRef.current - Date.now()) / 1000));
        setBreakRemaining(left);
        if (left <= 0) finishBreak();
        return;
      }
      if (isPomo && reconcilePomodoro()) return;
      if (startDuePlannedBreak()) return;   // Countdown: a planned break fell due while away
      setRemaining(Math.max(0, Math.round((deadlineRef.current - Date.now()) / 1000)));
    });
    return () => sub.remove();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  useEffect(() => {
    if (remaining !== 0) return;
    if (!isPomo) { setRunning(false); return; }
    const t = setTimeout(() => {
      if (phaseRef.current === 'focus') {
        setPhase('break');
        setRemaining(BREAK_SECS);
      } else {
        const next = roundRef.current + 1;
        if (next > maxRounds) { setRunning(false); return; }
        setPhase('focus');
        setRound(next);
        setRemaining(FOCUS_SECS);
      }
    }, 1200);
    return () => clearTimeout(t);
  }, [remaining]);

  // All focus is done: the timer ran out, or a Pomodoro is in the break after
  // its last round (that break used to have to run out too, so ending during
  // it counted as ABANDONED: no score, no streak).
  const focusDone = () =>
    remainingRef.current === 0 || (isPomo && phaseRef.current === 'break' && roundRef.current >= maxRounds);

  // ─── Strict mode guard (docs/focus-modes.md) ──────────────────────────────
  // The user must stay in Anchor. Going to the background starts a 10 s grace
  // (from the end of the break, if they left during one); a device lock means
  // the phone was locked, not left. Past the grace the session ends with a
  // strike, from the background if iOS still lets JS run (a short background
  // task), else when the app comes back, else at the next launch
  // (App.reconcileOrphans reads the marker written here).
  type StrictAway = {
    startedAtMs: number;            // when Anchor stopped being active ('inactive' or 'background')
    leftAtMs: number;               // when it went to the background (the grace counts from here)
    focusSecs: number;              // focus time when the user left
    freeUntilMs: number | null;     // end of the break they left during
    focusEndsAtMs: number | null;   // all focus done by then: leaving after is fine
  };
  const endStartedRef    = useRef(false);
  const strictAwayRef    = useRef<StrictAway | null>(null);
  const strictTimerRef   = useRef<ReturnType<typeof setTimeout> | null>(null);
  const strictWarnRef    = useRef<ReturnType<typeof setTimeout> | null>(null);
  const runningRef       = useRef(running);
  runningRef.current     = running;
  const inactiveAtRef    = useRef<number | null>(null);   // start of the current non-active spell

  /** Forget the current absence: timers, warning, marker and (unless kept,
   *  e.g. while /end is still in flight) the background task. */
  const clearStrictAway = ({ keepTask = false }: { keepTask?: boolean } = {}) => {
    if (strictTimerRef.current) { clearTimeout(strictTimerRef.current); strictTimerRef.current = null; }
    if (strictWarnRef.current)  { clearTimeout(strictWarnRef.current);  strictWarnRef.current  = null; }
    strictAwayRef.current = null;
    if (!isStrict) return;
    cancelStrictWarning().catch(() => {});
    AsyncStorage.removeItem(STRICT_AWAY_STORAGE_KEY).catch(() => {});
    if (!keepTask) endBackgroundTask();
  };

  // Core end logic — called after NFC scan (with uid) or directly (without).
  // `left` is set when a Strict session ends because the user left the app:
  // it carries when the 10 s ran out and the focus time at the moment they left.
  // `outOfAttempts` is set when a Hard session ends at the attempt limit.
  const doEnd = async (
    nfcTagUid: string | null,
    left?: { endedAt: Date; focusSecs: number },
    outOfAttempts = false,
  ) => {
    // Once only: the Strict timer, a foreground check and the Stop button can race.
    if (endStartedRef.current) return;
    endStartedRef.current = true;
    // Ending from the background (Strict): keep running until /end is sent.
    clearStrictAway({ keepTask: true });
    // Not in Hard: the server may still refuse the end (no tag).
    if (shieldAppliedRef.current && !isHard) {
      clearScreenTimeShield().catch(() => {});
      shieldAppliedRef.current = false;
    }
    const elapsed         = left ? left.focusSecs : focusElapsedSecs();
    const actualMinutes   = Math.max(1, Math.round(elapsed / 60));
    const completionRatio = Math.min(1, elapsed / Math.max(1, totalSecs));
    // Distractions are counted server-side from the DISTRACTION
    // focus-log events and returned by /end. This local score is only the
    // offline fallback, so it assumes none were recorded.
    let blockedAttemptsVal = blockedAttempts;
    const pomoBon = isPomo ? 8 : 0;
    const score   = Math.min(
      99,
      Math.max(20, Math.round(completionRatio * 80) + pomoBon + 12),
    );
    const endedAt = left ? left.endedAt : new Date();
    const allFocusDone = focusDone();
    // The latest taps. In Hard, the 3rd is a strike.
    if (shields && sessionIdRef.current) {
      const a = await readAttempts(sessionIdRef.current, isHard, unlockedBreaks());
      blockedAttemptsVal = a.count;
      if (a.limitReached) outOfAttempts = true;
    }
    const finalStatus = !left && !outOfAttempts && allFocusDone ? 'COMPLETED' : 'ABANDONED';
    // The server decides Strict's strike; Hard's is decided here, because the
    // attempts never leave the phone.
    const endReason: StrikeReason | null = outOfAttempts ? 'TOO_MANY_ATTEMPTS'
      : !isStrict || finalStatus === 'COMPLETED' ? null
      : left ? 'LEFT_APP' : 'ENDED_EARLY';
    // Completed: leave a "Session complete" card up (Lock Screen, Watch) for a
    // while. Abandoned: remove it at once.
    // Hard: only once the server hasn't refused.
    const closeLiveActivity = () => {
      liveActivityEndedRef.current = true;
      endLiveActivity({ completed: finalStatus === 'COMPLETED' }).catch(() => {});
    };
    if (!isHard) closeLiveActivity();

    // Custom Breaks. Ending mid-break just ends the session — the server closes
    // the break itself, so no endBreak call. Clearing the ref stops the break
    // countdown / foreground handler from ending it during the request below.
    const openBreak = customBreakRef.current;
    if (!isHard) customBreakRef.current = null;   // Hard: a refused end leaves the break running
    const local = localBreaksRef.current;
    let breaksTaken  = local.count;
    let breakMinutes = Math.round((local.closedMs + (openBreak ? breakSpentMs(openBreak) : 0)) / 60_000);

    let finalScore = score;
    // The streak as the server answered (docs/gamification.md). No answer
    // (offline / not created): the summary shows the last streak the server
    // sent, with no "extended" line. The app never counts it itself.
    let streakInfo: ReturnType<typeof streakFromEndReply> = null;
    // Milestones this session newly earned, as the server answered. An end
    // sent later (offline) shows them only on the Profile.
    let milestonesEarned: EarnedMilestone[] = [];
    // Set when the server stored a completed Study session (Recall Cards).
    let recall = recallParam(null);
    let strike: { reason: StrikeReason | null } | null = null;
    let serverAnswered = false;
    // The server may store an end the app reports as completed as ended early.
    let storedCompleted = finalStatus === 'COMPLETED';

    const endBody = {
      status:            finalStatus,
      actualDurationSec: Math.round(elapsed),
      timerState:        { actualDuration: actualMinutes },   // legacy backends
      endedAt:           endedAt.toISOString(),
      nfcTagUid,
      ...(endReason ? { endReason } : {}),
    };
    // A strike must reach the server: cancel the "session complete" alert now
    // (the screen may stay mounted in the background while /end is in flight).
    if (endReason) cancelSessionAlert();

    if (nav.token && sessionIdRef.current) {
      try {
        const res = await apiFetch<{
          session: {
            id?: string; status?: string; dateStr?: string; focusScore: number | null; breakMinutes?: number; breaksTaken?: number;
            strike?: boolean; strikeReason?: StrikeReason | null;
          };
          streak?: number;
          focusStreak?: unknown;
          streakExtended?: boolean;
          milestonesEarned?: unknown;
          distractionCount?: number;
          detectedDistractions?: number;
        }>(
          `/sessions/${sessionIdRef.current}/end`, nav.token, {
            method: 'PATCH',
            body: JSON.stringify(endBody),
          },
        );
        finalScore      = res.session.focusScore ?? score;
        if (res.session.strike) strike = { reason: res.session.strikeReason ?? null };
        streakInfo         = streakFromEndReply(res);
        if (streakInfo?.focusStreak) nav.applyStreak(streakInfo.focusStreak);
        milestonesEarned   = earnedFromEndReply(res);
        recall             = recallParam(res.session);
        if (res.session.status) storedCompleted = res.session.status === 'COMPLETED';
        // Server's break totals win; a server without break support omits them.
        if (typeof res.session.breaksTaken  === 'number') breaksTaken  = res.session.breaksTaken;
        if (typeof res.session.breakMinutes === 'number') breakMinutes = res.session.breakMinutes;
        serverAnswered = true;
        nav.refreshSessions();
      } catch (e) {
        // Hard: refused without the user's tag, and the session keeps running.
        if (isHard && (e as { status?: number }).status === 403) {
          endStartedRef.current = false;
          if (!outOfAttempts) Alert.alert("Session still running", 'Scan your NFC tag to end a Hard session early.');
          return;
        }
        // Network failure — continue with local values. The end is kept and
        // sent once the server can be reached (utils/pendingEnds), in every
        // mode: otherwise the next launch would resume the session or mark it
        // completed with its full time.
        if (isRetryable(e)) queueEnd(sessionIdRef.current, endBody).catch(() => {});
      }
    }

    // No answer from the server (offline, or the session never reached it):
    // show the strike the server would give, so the summary matches.
    if (!serverAnswered) {
      strike = localStrike(focusMode, finalStatus, endReason);
      if (strike) finalScore = 0;
    }

    if (isHard) {
      customBreakRef.current = null;
      closeLiveActivity();
    }
    // After a Hard strike the apps stay blocked until the planned end or a scan
    // of the user's tag (utils/strikeLock), and the shield keeps saying why.
    if (isHard && strike && sessionIdRef.current) await rememberStrikeLock(sessionIdRef.current);
    // Temptations Resisted: completed sessions that block apps, counted and kept
    // on the phone. Before endAttempts below, which clears the taps.
    const resisted = shields && storedCompleted && !strike && sessionIdRef.current
      ? await recordTemptations(sessionIdRef.current, nav.token, breakTimesRef.current)
      : null;
    if (resisted) milestonesEarned = mergeEarned(milestonesEarned, resisted.earned);
    // Otherwise the session's lock and count are over.
    // Queued behind any lock call still running, so it can't be set again.
    if (shields && !strike) {
      shieldOpsRef.current = shieldOpsRef.current.then(async () => {
        if (isHard) await endHardLock().catch(() => {});
        if (isHardLockReady()) await endAttempts().catch(() => {});
      });
    }

    const completed = finalStatus === 'COMPLETED' && !strike;
    if (completed) {
      addSessionEvent({
        title:     sessionName,
        startDate: new Date(endedAt.getTime() - actualMinutes * 60_000),
        endDate:   endedAt,
        notes:     `Focus score: ${finalScore}/100`,
      }).catch(() => {});
    }

    completed ? hSuccess() : hMedium();
    nav.endLiveSession();   // the session is over: App unmounts this screen as we leave
    nav.navigate('SessionComplete', {
      ...nav.params,
      actualMinutes: String(actualMinutes),
      focusScore:    String(finalScore),
      // Only a shielded session (Medium, Hard, or no mode) has blocked apps to report.
      blockedLabel:    shields ? blockedLabel : '',
      blockedAttempts: String(blockedAttemptsVal),
      ...streakParams(streakInfo),
      ...milestonesParam(milestonesEarned),
      ...recall,
      ...temptationsParam(resisted?.summary ?? null),
      finishedWhileClosed: '',
      // Always set (0 when none) so a previous session's values can't carry over
      // through the merged nav params. Pomodoro breaks aren't Custom Breaks.
      breaksTaken:   String(isPomo ? 0 : breaksTaken),
      breakMinutes:  String(isPomo ? 0 : breakMinutes),
      // Always set, so a previous session's strike can't carry over.
      strike:        strike ? '1' : '',
      strikeReason:  strike?.reason ?? '',
    });
    if (isStrict) endBackgroundTask();
  };
  // The Strict guard's listeners outlive renders; they call the latest doEnd.
  const doEndRef = useRef(doEnd);
  doEndRef.current = doEnd;

  // ─── Hard mode (docs/focus-modes.md) ──────────────────────────────────────
  // The native lock blocks the apps until the planned end, even if Anchor is
  // closed. It gets the whole plan again at every change: a phase, a break, a
  // pause. Declared after the timer effects, so their deadlines are fresh.
  useEffect(() => {
    const id = sessionIdRef.current;
    if (!isHard || creating || !id) return;
    if (!isHardLockReady()) { setHardFallback(true); return; }
    const nowMs    = Date.now();
    const leftTo   = (deadlineMs: number) => Math.max(0, (deadlineMs - nowMs) / 1000);
    const phaseLeft = focusRunning ? leftTo(deadlineRef.current) : remaining;
    const plan = hardLockPlan({
      nowMs,
      running,
      focusLeftSecs: customBreak ? customBreak.savedFocusSecs : phaseLeft,
      ...(isPomo ? {
        pomo: { phase, breakLeftSecs: phaseLeft, round, maxRounds, focusSecs: FOCUS_SECS, breakSecs: BREAK_SECS },
      } : {
        customBreak: customBreak && {
          leftSecs: running ? leftTo(breakDeadlineRef.current) : breakRemaining,
          unlocks:  breakUnlocks,
        },
        plannedBreakSecs: (planRef.current?.planned ?? [])
          .reduce((sum, b, i) => sum + (takenPlannedRef.current.has(i) ? 0 : b.duration * 60), 0),
      }),
    });
    shieldOpsRef.current = shieldOpsRef.current.then(async () => {
      if (endStartedRef.current || unmountedRef.current) return;
      try {
        if (plan) await setHardLock(id, plan.endsAtMs, plan.breaks);
        else await endHardLock();
        setHardFallback(false);
      } catch (e) {
        console.warn('[hard] could not set the lock; using the normal shield', e);
        setHardFallback(true);
      }
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creating, running, focusRunning, phase, round, customBreak]);

  /** Breaks that unlocked the apps: Hard doesn't count a tap made in one. */
  const unlockedBreaks = (): [number, number][] =>
    planRef.current?.unlockAppsDuringBreak ? breakTimesRef.current : [];

  /** Count the shield taps; at the Hard limit, end with a strike. */
  const checkAttempts = async () => {
    const id = sessionIdRef.current;
    if (!shields || !id || endStartedRef.current) return;
    const a = await readAttempts(id, isHard, unlockedBreaks());
    if (unmountedRef.current || endStartedRef.current) return;
    setBlockedAttempts(a.count);
    if (a.limitReached) doEndRef.current(null, undefined, true);
  };

  /** Count this session's taps from now on (a resumed session keeps its count). */
  function startCountingAttempts(id: string) {
    if (!shields || !isHardLockReady()) return;
    beginAttempts(id, isHard ? HARD_MAX_ATTEMPTS : null).then(checkAttempts).catch(() => {});
  }

  // Taps happen while the user is in another app: look when they come back.
  useEffect(() => {
    if (!shields) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') checkAttempts();
    });
    return () => sub.remove();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Snapshot of where the session stands as the user leaves (Strict). */
  const strictAwayNow = (nowMs: number, startedAtMs: number = nowMs): StrictAway | null => {
    if (focusDone()) return null;   // all focus done: leaving is fine
    const running = runningRef.current;
    const cb = customBreakRef.current;
    const pomoBreak = isPomo && phaseRef.current === 'break';
    // Leaving is allowed until the running break ends. A paused break never
    // ends, so pausing gives no free time (leaving while paused is a strike).
    const freeUntilMs = !running ? null
      : cb ? breakDeadlineRef.current
      : pomoBreak ? deadlineRef.current
      : null;
    // When focus runs out by itself during the absence, the session completes:
    // Countdown at its deadline (once no planned break is left), Pomodoro at
    // the end of the last round's focus (its final break needs no presence).
    const lastFocus = isPomo ? roundRef.current >= maxRounds : nextPlannedIndex() === null;
    const focusEndsAtMs = running && !cb && !pomoBreak && lastFocus ? deadlineRef.current : null;
    return { startedAtMs: Math.min(startedAtMs, nowMs), leftAtMs: nowMs, focusSecs: focusElapsedSecs(), freeUntilMs, focusEndsAtMs };
  };

  /** The rules (utils/presence.ts decideStrictAbsence) applied to an absence now. */
  const decideAway = (away: StrictAway, returnedAtMs: number | null) =>
    decideStrictAbsence({ ...away, nowMs: Date.now(), returnedAtMs, closed: false, facts: getPresenceFacts() });

  /** Check the absence now; end with a strike or wait for the deadline. */
  const checkStrictAway = () => {
    strictTimerRef.current = null;
    const away = strictAwayRef.current;
    if (!away || endStartedRef.current) return;
    const d = decideAway(away, null);
    if (d.kind === 'strike') {
      doEndRef.current(null, { endedAt: new Date(d.endedAtMs), focusSecs: away.focusSecs });
    } else if (d.kind === 'wait') {
      strictTimerRef.current = setTimeout(checkStrictAway, Math.max(0, d.untilMs - Date.now()) + 250);
    } else {
      // Locked, unknown, or focus done in time: nothing more to watch. The
      // absence is checked once more when the user comes back.
      endBackgroundTask();
    }
  };

  // Lock detection runs for the whole Strict session.
  useEffect(() => {
    if (!isStrict) return;
    startLockMonitoring();
    return () => {
      stopLockMonitoring();
      clearStrictAway();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStrict]);

  /** Persist the away marker read by App.reconcileOrphans after a kill. */
  // Also keeps whether lock detection was running and the passcode state,
  // since at the next launch monitoring has only just restarted.
  const writeStrictMarker = (away: StrictAway) => {
    const f = getPresenceFacts();
    return AsyncStorage.setItem(STRICT_AWAY_STORAGE_KEY, JSON.stringify({
      sessionId: sessionIdRef.current, ...away, focusSecs: Math.round(away.focusSecs),
      lockSignal: f.lockSignal, passcodeSet: f.passcodeSet,
    })).catch(() => {});
  };
  const inactiveMarkerRef = useRef(false);

  // Only 'background' is leaving. 'inactive' (Control Center, Notification
  // Center, Face ID, the app switcher being opened) is not, but it still writes
  // the marker: swiping Anchor away in the app switcher kills it straight from
  // 'inactive', with no 'background' event.
  useEffect(() => {
    if (!isStrict) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (endStartedRef.current) return;
      if (state === 'inactive') {
        if (inactiveAtRef.current == null) inactiveAtRef.current = Date.now();
        if (!sessionIdRef.current || strictAwayRef.current) return;
        const away = strictAwayNow(Date.now());
        if (!away) return;
        inactiveMarkerRef.current = true;
        writeStrictMarker(away);
      } else if (state === 'background') {
        // Not before the server has the session (nothing to strike), and once per absence.
        if (!sessionIdRef.current || strictAwayRef.current) return;
        const now = Date.now();
        const away = strictAwayNow(now, inactiveAtRef.current ?? now);
        if (!away) return;
        strictAwayRef.current = away;
        beginBackgroundTask();
        inactiveMarkerRef.current = false;
        writeStrictMarker(away);   // replaces the 'inactive' one with the real leaving time
        checkStrictAway();
        // Warn once it's clear this isn't a lock from Anchor (iOS reports it
        // within LOCK_FROM_ANCHOR_MS of the background switch), and only when a
        // strike would follow (not when the detector can't tell). The warning
        // goes off when the grace starts: now, or when the break the user left
        // in ends. It says how many seconds are actually left.
        const { deadlineMs, graceMs } = strictDeadline(away.leftAtMs, away.freeUntilMs);
        strictWarnRef.current = setTimeout(() => {
          strictWarnRef.current = null;
          const a = strictAwayRef.current;
          if (!a || endStartedRef.current || !nav.user.notificationsEnabled) return;
          const d = decideAway(a, null);
          if (d.kind !== 'wait' || !d.wouldStrike) return;
          const warnAtMs = Math.max(Date.now(), deadlineMs - graceMs);
          const secsLeft = Math.max(1, Math.round((deadlineMs - warnAtMs) / 1000));
          scheduleStrictWarning(new Date(deadlineMs - graceMs), secsLeft).catch(() => {});
        }, LOCK_FROM_ANCHOR_MS + 500);
      } else if (state === 'active') {
        inactiveAtRef.current = null;
        const away = strictAwayRef.current;
        if (!away) {
          // Back from 'inactive' only (Control Center, …): drop its marker.
          if (inactiveMarkerRef.current) {
            inactiveMarkerRef.current = false;
            AsyncStorage.removeItem(STRICT_AWAY_STORAGE_KEY).catch(() => {});
          }
          return;
        }
        const d = decideAway(away, Date.now());
        if (d.kind === 'strike') {
          // The app was paused before its timer could fire.
          doEndRef.current(null, { endedAt: new Date(d.endedAtMs), focusSecs: away.focusSecs });
        } else {
          clearStrictAway();
        }
      }
    });
    return () => sub.remove();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStrict]);

  // Strict: the user may browse Anchor during a break, but must be back on
  // this screen when focus resumes.
  const onBreak = !!customBreak || (isPomo && phase === 'break');
  useEffect(() => {
    if (isStrict && !visible && !onBreak && !endStartedRef.current) nav.navigate('ActiveSession');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStrict, visible, onBreak]);

  const STRIKE_WARNING = 'Ending now counts as a strike: score 0 and no streak for this session.';

  // Stop button. Easy, Medium and Strict stop without the tag: a confirmation,
  // then end. Strict ended early warns about the strike instead. Hard needs the
  // tag until all focus is done. A session with no mode (from before Focus Modes) still
  // needs the registered tag, as before.
  const onStop = () => {
    if (isStrict && !focusDone()) {
      Alert.alert(
        'End Strict session?',
        STRIKE_WARNING,
        [
          { text: 'Keep Going', style: 'cancel' },
          { text: 'End anyway', style: 'destructive', onPress: () => doEnd(null) },
        ],
        { cancelable: true },
      );
      return;
    }
    if (tagToStop && !(isHard && focusDone())) openNfcEndModal(); else confirmEnd();
  };

  // End button: shows Alert, then ends without NFC.
  const confirmEnd = () => {
    const isComplete = focusDone();
    Alert.alert(
      isComplete ? 'Session Complete!' : 'End Session?',
      isComplete ? 'Ready to see your results?' : 'Your progress will be saved.',
      [
        { text: 'Keep Going', style: 'cancel' },
        {
          text:  isComplete ? 'View Summary' : 'End Session',
          style: isComplete ? 'default'      : 'destructive',
          onPress: () => doEnd(null),
        },
      ],
      { cancelable: true },
    );
  };

  // NFC row: scans first, then ends with the verified UID.
  const openNfcEndModal = async () => {
    setNfcModal(true);
    setNfcPhase('scanning');
    startNfcPulse();
    try {
      await initNFC();
      const uid = await readTag();
      stopNfcPulse();

      const match = nav.userTags.find(t => t.tagId.uid === uid);
      if (!match) {
        setNfcPhase('unregistered');
        return;
      }

      setNfcModal(false);
      doEnd(uid);
    } catch {
      // User cancelled the iOS sheet — dismiss modal silently
      stopNfcPulse();
      setNfcModal(false);
    }
  };

  const dismissNfcModal = () => {
    cancelScan();
    stopNfcPulse();
    setNfcModal(false);
  };

  const phaseDuration = phase === 'focus' ? FOCUS_SECS : BREAK_SECS;
  const progress      = customBreak
    ? breakRemaining / Math.max(1, customBreak.duration * 60)
    : phaseDuration > 0 ? remaining / phaseDuration : 0;

  // Top-right lock indicator: green while focus apps are shielded, otherwise
  // reflects the paused / break state. (A Custom Break counts as a break.)
  const locked    = focusRunning && phase === 'focus';
  // Easy / Strict shield nothing, so focus reads "Focusing" rather than "Locked".
  const lockLabel = creating ? 'Starting…' : locked ? (shields ? 'Locked' : 'Focusing') : !running ? 'Paused' : 'Break';
  const lockColor = locked ? colors.success : !running ? colors.mutedLight : colors.amber;

  // On-demand allowance. Values come from the server's last reply; before the
  // first reply the full allowance from the plan applies. null = no limit.
  const allowance     = plan?.allowance ?? null;
  const allowanceLeft = allowance
    ? (breakState?.allowanceRemaining ?? { breaks: allowance.maxBreaks, minutes: allowance.maxMinutes })
    : null;
  const odMinutesLeft = allowanceLeft ? Math.min(60, allowanceLeft.minutes ?? 60) : 0;   // one break ≤ 60
  const odBreaksLeft  = allowanceLeft ? (allowanceLeft.breaks ?? Infinity) : 0;
  const allowanceUsedUp = !!allowance && (allowanceExhausted || odBreaksLeft <= 0 || odMinutesLeft < 1);
  const showTakeBreak = !!allowance && !allowanceUsedUp && !customBreak
    && focusRunning && phase === 'focus' && remaining > 0 && !creating;
  const customValue = customPick ?? Math.min(5, odMinutesLeft);

  // Meta line under the session name, e.g. "Study · 45 min · Pomodoro 2/3".
  const categoryName = nav.user.categories?.find(c => c.id === nav.params.categoryId)?.name || 'Focus';
  const plannedMin   = parseInt(nav.params.plannedDuration ?? '45');
  const metaLine     = [
    categoryName,
    `${plannedMin} min`,
    isPomo ? `Pomodoro ${round}/${maxRounds}` : 'Countdown',
  ].join('  ·  ');

  // "1 category · 2 apps"; the old count when the summary isn't available.
  const blockedLabel = stLabel || (blockedApps.length > 0 ? `${blockedApps.length} apps` : '');
  // iPads have no NFC hardware, so they can never be gated on a tag to stop.
  const hasNfc       = nav.userTags.length > 0 && !isPadDevice;
  const tagToStop    = tagNeededToStop(focusMode, hasNfc);


  return (
    <View style={styles.screen}>

      <View style={styles.topBar}>
        <View style={styles.topLeft}>
          {/* Minimise: browse the app while the session keeps running. Strict
              keeps the user here, except during a break. */}
          {(!isStrict || onBreak) && (
            <TouchableOpacity
              onPress={() => { hLight(); if (nav.canGoBack) nav.goBack(); else nav.reset('Dashboard'); }}
              hitSlop={10}
              accessibilityLabel="Minimise session"
            >
              <Ionicons name="chevron-down" size={22} color="rgba(255,255,255,0.75)" />
            </TouchableOpacity>
          )}
          <Text style={styles.modeLabel}>
            {focusMode ? `${modeLabel(focusMode).toUpperCase()} MODE` : 'FOCUS MODE'}
          </Text>
        </View>
        <View style={styles.lockWrap}>
          <View style={[styles.lockDot, { backgroundColor: lockColor }]} />
          <Text style={[styles.lockLabel, { color: lockColor }]}>{lockLabel}</Text>
        </View>
      </View>

      <View style={styles.center}>
        <CircularProgress
          progress={progress}
          size={ringSize}
          strokeWidth={4}
          color={RING_ARC}
          trackColor={RING_TRACK}
          style={styles.ring}
        >
          <Animated.Text style={[styles.timerText, { transform: [{ scale: tickAnim }] }]}>
            {fmt(customBreak ? breakRemaining : remaining)}
          </Animated.Text>
          <Text style={styles.timerSub}>
            {customBreak ? 'BREAK' : remaining === 0 ? 'COMPLETE' : phase === 'break' ? 'BREAK' : 'REMAINING'}
          </Text>
        </CircularProgress>

        <Text style={styles.sessionName} numberOfLines={2} ellipsizeMode="tail">{sessionName}</Text>
        <Text style={styles.metaLine}>{metaLine}</Text>
        {customBreak && (
          <Text style={styles.metaLine}>Focus resumes with {fmt(customBreak.savedFocusSecs)} left</Text>
        )}

        {isPomo && maxRounds > 1 && (
          <View style={styles.dotsRow}>
            {Array.from({ length: maxRounds }).map((_, i) => (
              <View key={i} style={[styles.dot, i < round ? styles.dotFilled : styles.dotEmpty]} />
            ))}
          </View>
        )}
      </View>

      <View style={styles.bottom}>
        <View style={styles.controlRow}>
          <TouchableOpacity
            style={styles.pausePill}
            onPress={() => { hLight(); setRunning(r => !r); }}
            activeOpacity={0.8}
            disabled={remaining === 0 || creating}
          >
            <Ionicons name={running ? 'pause' : 'play'} size={13} color={colors.white} />
            <Text style={styles.pausePillText}>{running ? 'Pause' : 'Resume'}</Text>
          </TouchableOpacity>

          {customBreak && (
            <TouchableOpacity
              style={styles.pausePill}
              onPress={finishBreak}
              activeOpacity={0.8}
            >
              <Ionicons name="play-skip-forward" size={13} color={colors.white} />
              <Text style={styles.pausePillText}>End break</Text>
            </TouchableOpacity>
          )}

          {showTakeBreak && (
            <TouchableOpacity
              style={styles.pausePill}
              onPress={() => { hLight(); setCustomPick(null); setBreakSheet(true); }}
              activeOpacity={0.8}
            >
              <Ionicons name="cafe-outline" size={13} color={colors.white} />
              <Text style={styles.pausePillText}>Take a break</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.stopPill}
            onPress={() => { hMedium(); onStop(); }}
            activeOpacity={0.8}
            disabled={creating}
          >
            <Ionicons name="stop" size={13} color={colors.danger} />
            <Text style={styles.stopPillText}>Stop</Text>
          </TouchableOpacity>
        </View>

        {allowance && allowanceUsedUp && !customBreak && remaining > 0 && (
          <Text style={styles.breakNote}>You've used all your breaks for this session. Keep it up!</Text>
        )}

        {/* Blocked apps: Medium, Hard, or a session with no mode. */}
        {shields && (
          <View style={styles.blockedCard}>
            <Ionicons name="lock-closed-outline" size={18} color={colors.mutedLight} style={styles.blockedIcon} />
            <View style={{ flex: 1 }}>
              <Text style={styles.blockedTitle}>
                {blockedLabel ? `${blockedLabel} blocked` : 'Screen Time shield'}
              </Text>
              <Text style={styles.blockedSub}>
                {isHard ? 'Until the end. Only your NFC tag ends it early'
                  : tagToStop ? 'NFC tag required to stop' : 'Shielded during focus'}
              </Text>
            </View>
          </View>
        )}

        {shields && blockedAttemptsSupported() && (
          <View style={styles.riskRow}>
            <Text style={styles.riskLabel}>BLOCKED ATTEMPTS</Text>
            <Text style={styles.riskValue}>
              {isHard ? `${blockedAttempts} of ${HARD_MAX_ATTEMPTS}` : blockedAttempts}
            </Text>
          </View>
        )}
      </View>

      {/* Take-a-break sheet (on-demand Custom Break) */}
      <Modal
        visible={breakSheet && visible}
        transparent
        animationType="fade"
        onRequestClose={() => { if (!breakBusy) setBreakSheet(false); }}
      >
        <View style={styles.sheetOverlay}>
          <View style={styles.sheetCard}>
            <Text style={styles.modalTitle}>Take a break</Text>
            <Text style={styles.modalSub}>
              {allowanceLeft?.minutes == null
                ? 'How long do you need?'
                : `${allowanceLeft.minutes} break minute${allowanceLeft.minutes === 1 ? '' : 's'} left`}
              {allowanceLeft?.breaks != null
                ? ` · ${allowanceLeft.breaks} break${allowanceLeft.breaks === 1 ? '' : 's'} left`
                : ''}
            </Text>

            <View style={styles.sheetOptions}>
              {ON_DEMAND_PRESETS.map(m => {
                const off = m > odMinutesLeft || breakBusy;
                return (
                  <TouchableOpacity
                    key={m}
                    style={[styles.sheetChip, off && styles.sheetChipDisabled]}
                    onPress={() => { hLight(); takeOnDemandBreak(m); }}
                    disabled={off}
                    activeOpacity={0.75}
                  >
                    <Text style={styles.sheetChipText}>{m} min</Text>
                  </TouchableOpacity>
                );
              })}
              <TouchableOpacity
                style={[
                  styles.sheetChip,
                  customPick !== null && styles.sheetChipActive,
                  breakBusy && styles.sheetChipDisabled,
                ]}
                onPress={() => { hLight(); setCustomPick(customPick === null ? customValue : null); }}
                disabled={breakBusy}
                activeOpacity={0.75}
              >
                <Text style={[styles.sheetChipText, customPick !== null && styles.sheetChipTextActive]}>Custom</Text>
              </TouchableOpacity>
            </View>

            {customPick !== null && (
              <View style={styles.sheetStepper}>
                <TouchableOpacity
                  style={[styles.sheetStepBtn, (customValue <= 1 || breakBusy) && styles.sheetChipDisabled]}
                  onPress={() => { hLight(); setCustomPick(Math.max(1, customValue - 1)); }}
                  disabled={customValue <= 1 || breakBusy}
                  hitSlop={6}
                  accessibilityLabel="Shorter break"
                >
                  <Ionicons name="remove" size={18} color={colors.ink} />
                </TouchableOpacity>
                <Text style={styles.sheetStepValue}>{customValue} min</Text>
                <TouchableOpacity
                  style={[styles.sheetStepBtn, (customValue >= odMinutesLeft || breakBusy) && styles.sheetChipDisabled]}
                  onPress={() => { hLight(); setCustomPick(Math.min(odMinutesLeft, customValue + 1)); }}
                  disabled={customValue >= odMinutesLeft || breakBusy}
                  hitSlop={6}
                  accessibilityLabel="Longer break"
                >
                  <Ionicons name="add" size={18} color={colors.ink} />
                </TouchableOpacity>
              </View>
            )}

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => { setBreakSheet(false); setCustomPick(null); }}
                disabled={breakBusy}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              {customPick !== null && (
                <TouchableOpacity
                  style={[styles.modalSkipBtn, (breakBusy || customValue < 1) && { opacity: 0.6 }]}
                  onPress={() => takeOnDemandBreak(customValue)}
                  disabled={breakBusy || customValue < 1}
                >
                  <Text style={styles.modalSkipText}>{breakBusy ? 'Starting…' : `Start ${customValue} min`}</Text>
                </TouchableOpacity>
              )}
            </View>
            {breakBusy && customPick === null && (
              <Text style={styles.sheetBusy}>Starting your break…</Text>
            )}
          </View>
        </View>
      </Modal>

      {/* NFC end-session modal */}
      <Modal visible={nfcModal && visible} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            {nfcPhase === 'scanning' && (
              <>
                <View style={styles.nfcRingContainer}>
                  <Animated.View style={[styles.nfcRing, { transform: [{ scale: nfcPulse1 }], opacity: nfcOpacity1 }]} />
                  <Animated.View style={[styles.nfcRing, { transform: [{ scale: nfcPulse2 }], opacity: nfcOpacity2 }]} />
                  <View style={styles.nfcCenter}>
                    <Ionicons name="radio-outline" size={28} color="#fff" />
                  </View>
                </View>
                <Text style={styles.modalTitle}>Hold tag to end session</Text>
                <Text style={styles.modalSub}>Scan your registered NFC tag to end this session.</Text>
                <View style={styles.modalActions}>
                  <TouchableOpacity style={styles.modalCancelBtn} onPress={dismissNfcModal}>
                    <Text style={styles.modalCancelText}>Cancel</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            {nfcPhase === 'unregistered' && (
              <>
                <View style={styles.modalWarnIcon}>
                  <Ionicons name="alert-circle" size={48} color="#313852" />
                </View>
                <Text style={styles.modalTitle}>Unknown Tag</Text>
                <Text style={styles.modalSub}>
                  This tag isn't registered to your account.
                </Text>
                <View style={styles.modalActions}>
                  <TouchableOpacity style={styles.modalCancelBtn} onPress={dismissNfcModal}>
                    <Text style={styles.modalCancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.modalSkipBtn} onPress={() => { setNfcPhase('scanning'); openNfcEndModal(); }}>
                    <Text style={styles.modalSkipText}>Try Again</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>

    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1, backgroundColor: SLATE,
    paddingTop: Platform.OS === 'ios' ? 60 : 44,
    paddingBottom: Platform.OS === 'ios' ? 40 : 28,
    paddingHorizontal: spacing.xl,
  },

  topBar:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  topLeft:    { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  modeLabel:  { fontSize: fontSize.xs, fontWeight: '600', color: 'rgba(255,255,255,0.55)', letterSpacing: 1.5 },
  lockWrap:   { flexDirection: 'row', alignItems: 'center', gap: 6 },
  lockDot:    { width: 7, height: 7, borderRadius: 4 },
  lockLabel:  { fontSize: fontSize.sm, fontWeight: '500' },

  center:     { flex: 1, alignItems: 'center', justifyContent: 'center' },
  ring:       { marginBottom: spacing.xxxl },
  timerText:  { fontSize: 52, fontWeight: '700', color: colors.white, letterSpacing: 1 },
  timerSub:   { fontSize: fontSize.xs, color: 'rgba(255,255,255,0.5)', letterSpacing: 2, marginTop: 6 },

  sessionName:{ fontSize: fontSize.xxl, fontWeight: '700', color: colors.white, marginTop: spacing.xs, textAlign: 'center', paddingHorizontal: spacing.md },
  metaLine:   { fontSize: fontSize.sm, color: 'rgba(255,255,255,0.55)', marginTop: spacing.sm },

  dotsRow:    { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.lg },
  dot:        { width: 9, height: 9, borderRadius: 5 },
  dotFilled:  { backgroundColor: colors.white },
  dotEmpty:   { borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.35)' },

  bottom:     { alignSelf: 'center', width: '100%', maxWidth: 460 },
  controlRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.md, marginBottom: spacing.xl },
  breakNote:  { fontSize: fontSize.sm, color: 'rgba(255,255,255,0.6)', textAlign: 'center', marginTop: -spacing.md, marginBottom: spacing.lg },
  pausePill:  {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingVertical: 9, paddingHorizontal: spacing.xl,
    borderRadius: radii.full, borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)',
  },
  pausePillText: { color: colors.white, fontSize: fontSize.sm, fontWeight: '600' },
  stopPill:  {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingVertical: 9, paddingHorizontal: spacing.xl,
    borderRadius: radii.full, borderWidth: 1, borderColor: '#ff0000',
  },
  stopPillText: { color: "#ff0000", fontSize: fontSize.sm, fontWeight: '600' },

  blockedCard: {
    flexDirection: 'row', alignItems: 'center',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)', borderRadius: radii.lg,
    paddingVertical: spacing.lg, paddingHorizontal: spacing.lg,
  },
  blockedIcon:  { marginRight: spacing.md },
  blockedTitle: { fontSize: fontSize.md, fontWeight: '600', color: colors.white },
  blockedSub:   { fontSize: fontSize.sm, color: 'rgba(255,255,255,0.5)', marginTop: 3 },

  riskRow:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.xl },
  riskLabel: { fontSize: fontSize.xs, fontWeight: '600', color: 'rgba(255,255,255,0.45)', letterSpacing: 1.2 },
  riskValue: { fontSize: fontSize.xs, fontWeight: '700', color: 'rgba(255,255,255,0.7)', letterSpacing: 1.2 },

  // NFC end modal
  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center', justifyContent: 'center', padding: 32,
  },
  modalCard: {
    backgroundColor: colors.white, borderRadius: radii.xl,
    padding: 28, alignItems: 'center', width: '100%', maxWidth: 340,
  },
  nfcRingContainer: {
    width: 130, height: 130,
    alignItems: 'center', justifyContent: 'center', marginBottom: 20,
  },
  nfcRing: {
    position: 'absolute', width: 100, height: 100, borderRadius: 50,
    backgroundColor: colors.ink,
  },
  nfcCenter: {
    width: 66, height: 66, borderRadius: 33,
    backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center',
  },
  modalWarnIcon: { marginBottom: 12 },
  modalTitle:    { fontSize: fontSize.xl - 1, fontWeight: '700', color: colors.ink, marginBottom: 8, textAlign: 'center' },
  modalSub:      { fontSize: fontSize.sm, color: colors.muted, textAlign: 'center', lineHeight: 20, marginBottom: 20 },
  modalActions:  { flexDirection: 'row', gap: 12, width: '100%' },
  modalCancelBtn: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: radii.md, backgroundColor: colors.border },
  modalCancelText: { fontSize: fontSize.md, fontWeight: '600', color: colors.inkSoft },
  modalSkipBtn:   { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: radii.md, backgroundColor: colors.ink },
  modalSkipText:  { fontSize: fontSize.md, fontWeight: '700', color: colors.white },

  // Take-a-break sheet — the end-session modal's card, docked to the bottom.
  sheetOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
  sheetCard: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl,
    padding: 28, paddingBottom: Platform.OS === 'ios' ? 44 : 28,
    alignItems: 'center', width: '100%', maxWidth: 520, alignSelf: 'center',
  },
  sheetOptions:      { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.sm + 2, marginBottom: spacing.lg },
  sheetChip:         { paddingVertical: spacing.sm, paddingHorizontal: 18, borderRadius: radii.full, backgroundColor: colors.border },
  sheetChipActive:   { backgroundColor: colors.ink },
  sheetChipDisabled: { opacity: 0.4 },
  sheetChipText:     { fontSize: fontSize.sm + 1, fontWeight: '600', color: colors.inkSoft },
  sheetChipTextActive: { color: colors.white },
  sheetStepper:      { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, marginBottom: spacing.lg },
  sheetStepBtn:      {
    width: 36, height: 36, borderRadius: radii.full, backgroundColor: colors.border,
    alignItems: 'center', justifyContent: 'center',
  },
  sheetStepValue:    { minWidth: 72, textAlign: 'center', fontSize: fontSize.lg, fontWeight: '700', color: colors.ink },
  sheetBusy:         { fontSize: fontSize.sm, color: colors.muted, marginTop: spacing.md },
});
