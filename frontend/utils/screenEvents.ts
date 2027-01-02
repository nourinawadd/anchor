// Screens stay mounted under the ones opened over them, and a tab stays mounted
// while another is open (components/ScreenLayer). So "on mount" happens once:
// what must run again when the user comes back goes here.
import { createContext, useContext, useEffect, useRef } from 'react';

export type ScreenEvents = {
  /** Another screen starts to cover this one, or it starts to leave. */
  onLeave?: () => void;
  /** No part of it can be seen any more. Not called for a screen that left for good. */
  onHidden?: () => void;
  /** It's the top screen again, and the slide is over: refresh what may have changed. */
  onReturn?: () => void;
};

export type ScreenState = {
  /** It's the top screen. */
  top: boolean;
  listeners: Set<{ current: ScreenEvents }>;
};

/** Outside a screen layer, everything counts as on top. */
export const ScreenContext = createContext<ScreenState | null>(null);

export const useIsTopScreen = () => useContext(ScreenContext)?.top ?? true;

export function useScreenEvents(events: ScreenEvents) {
  const listeners = useContext(ScreenContext)?.listeners;
  const latest = useRef(events);
  latest.current = events;
  useEffect(() => {
    if (!listeners) return;
    listeners.add(latest);
    return () => { listeners.delete(latest); };
  }, [listeners]);
}
