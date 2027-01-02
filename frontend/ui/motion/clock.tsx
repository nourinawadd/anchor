// One clock for everything that moves. Every loop reads the time of day from it,
// so all water, boats and stickers stay in step whenever a screen opens.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';

type Motion = {
  /** Time of day in ms, updated on the UI thread every frame while something uses it. */
  clock: SharedValue<number>;
  /** Reduce Motion is on: draw the resting picture. */
  still: boolean;
  retain: () => () => void;
};

const Ctx = createContext<Motion | null>(null);

/** Put once around the app. `at` freezes the clock (tests); `still` forces Reduce Motion. */
export function MotionProvider({ at, still: forced, children }: { at?: number; still?: boolean; children: React.ReactNode }) {
  const clock = useSharedValue(at ?? Date.now());
  const [reduced, setReduced] = useState(false);
  const users = useRef(0);
  const frame = useFrameCallback(() => { clock.value = Date.now(); }, false);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then(v => { if (alive) setReduced(v); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { alive = false; sub.remove(); };
  }, []);

  const still = forced ?? reduced;
  const running = at === undefined && !still;
  const runningRef = useRef(running);
  runningRef.current = running;

  useEffect(() => { frame.setActive(running && users.current > 0); }, [running, frame]);
  useEffect(() => { if (at !== undefined) clock.value = at; }, [at, clock]);

  // The clock runs only while something on screen moves.
  const retain = useCallback(() => {
    users.current += 1;
    if (users.current === 1) frame.setActive(runningRef.current);
    return () => {
      users.current -= 1;
      if (users.current === 0) frame.setActive(false);
    };
  }, [frame]);

  const value = useMemo(() => ({ clock, still, retain }), [clock, still, retain]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/**
 * A screen's own clock, in step with the others. It stops while the screen can't be seen,
 * so the pictures of the screens below the top one cost nothing.
 */
export function MotionLayer({ active, children }: { active: boolean; children: React.ReactNode }) {
  const parent = useContext(Ctx);
  if (!parent) throw new Error('MotionLayer needs <MotionProvider> around the app');
  const { still } = parent;
  const clock = useSharedValue(Date.now());
  const users = useRef(0);
  const frame = useFrameCallback(() => { clock.value = Date.now(); }, false);
  const running = active && !still;
  const runningRef = useRef(running);
  runningRef.current = running;

  useEffect(() => { frame.setActive(running && users.current > 0); }, [running, frame]);

  const retain = useCallback(() => {
    users.current += 1;
    if (users.current === 1) frame.setActive(runningRef.current);
    return () => {
      users.current -= 1;
      if (users.current === 0) frame.setActive(false);
    };
  }, [frame]);

  const value = useMemo(() => ({ clock, still, retain }), [clock, still, retain]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useMotion(): { clock: SharedValue<number>; still: boolean } {
  const m = useContext(Ctx);
  if (!m) throw new Error('useMotion needs <MotionProvider> around the app');
  const { retain } = m;
  useEffect(() => retain(), [retain]);
  return m;
}
