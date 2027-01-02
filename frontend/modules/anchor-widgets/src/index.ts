import { requireNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

// Hands the Home Screen and Lock Screen widgets their data (see ios/AnchorWidgetsModule.swift).

interface AnchorWidgetsNativeModule {
  save(json: string): Promise<void>;
  clear():            Promise<void>;
  takeLink():         string | null;
  addListener(event: 'onLink', listener: () => void): { remove(): void };
}

const noopModule: AnchorWidgetsNativeModule = {
  save:        async () => {},
  clear:       async () => {},
  takeLink:    () => null,
  addListener: () => ({ remove() {} }),
};

function loadNative(): AnchorWidgetsNativeModule {
  if (Platform.OS !== 'ios') return noopModule;
  try {
    return requireNativeModule<AnchorWidgetsNativeModule>('AnchorWidgets');
  } catch (err) {
    console.warn(
      '[anchor-widgets] native module not available — the widgets are not updated.',
      err instanceof Error ? err.message : String(err),
    );
    return noopModule;
  }
}

const native: AnchorWidgetsNativeModule = loadNative();

/** Saves what the widgets show. iOS draws them again only if it changed. */
export const saveWidgets  = (json: string) => native.save(json);
/** Signed out: the widgets go back to "Open Anchor". */
export const clearWidgets = () => native.clear();
/** The word the Start button left ("start"), once. null when there is none. */
export const takeWidgetLink = (): string | null => {
  try { return native.takeLink(); } catch { return null; }
};
/** The Start button was tapped: call takeWidgetLink. */
export const onWidgetLink = (listener: () => void) => native.addListener('onLink', listener);
