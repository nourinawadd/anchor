// Lock detection test recorder (development builds only; docs/focus-modes.md,
// "Lock detection"). While on, every time Anchor stops being active it is
// recorded as one absence and classified (utils/presence.ts) when Anchor comes
// back, or at the next launch if it was closed. The last 20 results are kept
// on the device for the test screen (screens/PresenceTestScreen.tsx).
//
// It only watches: it isn't connected to sessions.
import { AppState, type AppStateStatus, type NativeEventSubscription } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  startMonitoring, stopMonitoring, getFacts, type PresenceFacts as NativeFacts,
} from 'anchor-app-presence';
import { classifyAbsence, type AbsenceVerdict } from './presence';

const RECORDING_KEY = 'anchor.presence.recording';
const OPEN_KEY      = 'anchor.presence.open';
const LOG_KEY       = 'anchor.presence.log';
export const PRESENCE_LOG_LIMIT = 20;

export type PresenceLogEntry = AbsenceVerdict & {
  startedAtMs:  number;
  returnedAtMs: number | null;   // null: Anchor was closed before it came back
  checkedAtMs:  number;
  facts:        NativeFacts;     // as read when it was checked, for debugging
};

/** An absence still in progress, saved so the next launch can finish it. */
type OpenAbsence = { startedAtMs: number; lockSignal: boolean; passcodeSet: boolean | null };

let sub: NativeEventSubscription | null = null;
let open: OpenAbsence | null = null;
let lastState: AppStateStatus = AppState.currentState;
const listeners = new Set<() => void>();

export const onPresenceLogChange = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

export async function readPresenceLog(): Promise<PresenceLogEntry[]> {
  try { return JSON.parse((await AsyncStorage.getItem(LOG_KEY)) ?? '[]'); } catch { return []; }
}

export async function clearPresenceLog() {
  await AsyncStorage.removeItem(LOG_KEY).catch(() => {});
  listeners.forEach(fn => fn());
}

async function append(entry: PresenceLogEntry) {
  const log = await readPresenceLog();
  await AsyncStorage.setItem(LOG_KEY, JSON.stringify([entry, ...log].slice(0, PRESENCE_LOG_LIMIT))).catch(() => {});
  listeners.forEach(fn => fn());
}

/** Classify an absence and add it to the log. */
async function finish(a: OpenAbsence, returnedAtMs: number | null) {
  const now = Date.now();
  const live = getFacts();
  // lockSignal and the passcode are as they were when the absence started:
  // at a relaunch, monitoring has only just restarted.
  const facts: NativeFacts = { ...live, lockSignal: a.lockSignal, passcodeSet: a.passcodeSet };
  const verdict = classifyAbsence({
    startedAtMs: a.startedAtMs, returnedAtMs, closed: returnedAtMs == null, nowMs: now, facts,
  });
  await append({ ...verdict, startedAtMs: a.startedAtMs, returnedAtMs, checkedAtMs: now, facts });
}

function onChange(state: AppStateStatus) {
  const prev = lastState;
  lastState = state;
  if (state !== 'active' && prev === 'active' && !open) {
    const f = getFacts();
    open = { startedAtMs: Date.now(), lockSignal: f.lockSignal, passcodeSet: f.passcodeSet };
    AsyncStorage.setItem(OPEN_KEY, JSON.stringify(open)).catch(() => {});
  } else if (state === 'active' && open) {
    const a = open;
    open = null;
    AsyncStorage.removeItem(OPEN_KEY).catch(() => {});
    finish(a, Date.now()).catch(() => {});
  }
}

function start() {
  if (sub) return;
  startMonitoring();
  lastState = AppState.currentState;
  sub = AppState.addEventListener('change', onChange);
}

function stop() {
  if (!sub) return;
  sub.remove();
  sub = null;
  open = null;
  AsyncStorage.removeItem(OPEN_KEY).catch(() => {});
  stopMonitoring();
}

/** At launch: finish an absence the last run didn't (Anchor was closed), then resume recording if it was on. */
export async function initPresenceRecorder() {
  try {
    const raw = await AsyncStorage.getItem(OPEN_KEY);
    if (raw) {
      await AsyncStorage.removeItem(OPEN_KEY);
      await finish(JSON.parse(raw) as OpenAbsence, null);
    }
  } catch { /* ignore a bad record */ }
  if ((await AsyncStorage.getItem(RECORDING_KEY).catch(() => null)) === '1') start();
}

export async function isPresenceRecording(): Promise<boolean> {
  return (await AsyncStorage.getItem(RECORDING_KEY).catch(() => null)) === '1';
}

export async function setPresenceRecording(on: boolean) {
  await AsyncStorage.setItem(RECORDING_KEY, on ? '1' : '0').catch(() => {});
  if (on) start(); else stop();
}
