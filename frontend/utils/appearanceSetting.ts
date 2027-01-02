// The Appearance choice, kept on the device: it applies before sign-in and offline.
import { useSyncExternalStore } from 'react';
import { Appearance as PhoneAppearance, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setShieldAppearance } from 'anchor-screen-time';
import { setActivityAppearance } from 'anchor-live-activity';
import { forcedLook, parseAppearance, type Appearance } from './appearance';

const KEY = 'anchor.appearance';

let choice: Appearance | null = null;   // null until it has been read
let forcing = false;
const listeners = new Set<() => void>();

function apply(next: Appearance) {
  choice = next;
  const look = forcedLook(next);
  // What iOS draws inside the app: alerts, menus, the app picker. Left alone
  // when nothing was ever forced. The web preview has no such setting.
  if (Platform.OS !== 'web' && (look || forcing)) PhoneAppearance.setColorScheme(look);
  forcing = !!look;
  listeners.forEach(l => l());
  // What iOS draws outside the app. Does nothing in a build without it.
  setShieldAppearance(look).catch(() => {});
  setActivityAppearance(look).catch(() => {});
}

AsyncStorage.getItem(KEY).catch(() => null).then(saved => {
  if (choice === null) apply(parseAppearance(saved));
});

export function setAppearance(next: Appearance) {
  if (next === choice) return;
  apply(next);
  AsyncStorage.setItem(KEY, next).catch(() => {});
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** The choice, or null while it's still being read at launch. */
export const useAppearance = (): Appearance | null => useSyncExternalStore(subscribe, () => choice, () => choice);
