// Reads whether the phone shows 24-hour or 12-hour time, for utils/clock.
import { useEffect, useState } from 'react';
import { AppState, Platform, Settings } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { setUses24Hour } from './clock';

// Asked for by name, not through `import 'expo-localization'`: that import
// throws in a build made before the package was added.
const Localization = requireOptionalNativeModule<{ getCalendars(): { uses24hourClock: boolean | null }[] }>('ExpoLocalization');

// The 24-Hour Time switch as iOS stores it. The keys are there only when the
// switch differs from what the region uses. Not documented by Apple, and React
// Native reads them when the app starts: only for a build without the package.
const isOn = (key: string) => { const v = Settings.get(key); return v === true || v === 1 || v === '1'; };
function storedSwitch(): boolean | null {
  if (Platform.OS !== 'ios') return null;
  if (isOn('AppleICUForce24HourTime')) return true;
  if (isOn('AppleICUForce12HourTime')) return false;
  return null;
}

function read(): boolean {
  const on = Localization?.getCalendars()[0]?.uses24hourClock;
  if (typeof on === 'boolean') return on;
  const stored = storedSwitch();
  if (stored !== null) return stored;
  // Otherwise what the phone's language and region normally use.
  return new Date(2026, 0, 1, 13).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).includes('13');
}

/** Once, at the top of the app: every screen draws again when the setting has changed. */
export function useClockSetting(): void {
  const [on, setOn] = useState(read);
  setUses24Hour(on);   // before the screens below draw
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => { if (state === 'active') setOn(read()); });
    return () => sub.remove();
  }, []);
}
