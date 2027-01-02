// One mounted screen, and how screens move: a new one slides in from the right
// over the one before, which moves a little to the left and darkens. Back is the
// same the other way, by button or with the finger.
//
// Each screen has its own position, which only ever goes on from where it is:
// nothing is put back in place after a slide, so there is no flicker and a slide
// can be interrupted. Everything runs on the UI thread.
import React, { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { makeMutable, runOnJS, runOnUI, useAnimatedStyle, withSpring, type SharedValue } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Backdrop, MotionLayer } from '../ui';
import { ScreenContext, type ScreenEvents, type ScreenState } from '../utils/screenEvents';

// x: 0 in place, 1 just off the right edge (in widths of the screen). dim: 0 to 1.
export type Slide = { x: SharedValue<number>; dim: SharedValue<number> };
export const newSlide = (x: number): Slide => ({ x: makeMutable(x), dim: makeMutable(0) });

const BEHIND = -0.3;      // where a covered screen waits
const DIM = 0.12;
const SHADE = 16;         // the soft shadow at the left edge

// No bounce, about 0.4 s. Jumps to the end when Reduce Motion is on (Reanimated's default).
const SPRING = { mass: 1, stiffness: 300, damping: 34.7, overshootClamping: true, energyThreshold: 1e-6 };

/** Puts a screen somewhere at once. */
export function place(s: Slide, x: number) {
  runOnUI(() => { 'worklet'; s.x.value = x; s.dim.value = 0; })();
}

/** `v`: the finger's speed in widths per second. `bar` is the bottom bar (0 in place, 1 away). */
export function slideOver(over: Slide, under: Slide, bar: SharedValue<number>, barTo: number, done: () => void) {
  runOnUI(() => {
    'worklet';
    over.x.value = withSpring(0, SPRING, ok => { if (ok) runOnJS(done)(); });
    over.dim.value = withSpring(0, SPRING);
    under.x.value = withSpring(BEHIND, SPRING);
    under.dim.value = withSpring(1, SPRING);
    bar.value = withSpring(barTo, SPRING);
  })();
}

export function slideAway(over: Slide, under: Slide, bar: SharedValue<number>, barTo: number, v: number, done: () => void) {
  runOnUI(() => {
    'worklet';
    over.x.value = withSpring(1, { ...SPRING, velocity: v }, ok => { if (ok) runOnJS(done)(); });
    under.x.value = withSpring(0, { ...SPRING, velocity: -BEHIND * v });
    under.dim.value = withSpring(0, { ...SPRING, velocity: -v });
    bar.value = withSpring(barTo, SPRING);
  })();
}

/** The finger holds the top screen at `x`. */
export function pull(over: Slide, under: Slide, bar: SharedValue<number>, barFrom: number, barTo: number, x: number) {
  runOnUI(() => {
    'worklet';
    over.x.value = x;
    under.x.value = BEHIND * (1 - x);
    under.dim.value = 1 - x;
    bar.value = barFrom + (barTo - barFrom) * x;
  })();
}

type Props = {
  slide: Slide;
  width: number;
  /** The top of the history: it gets the touches. */
  top: boolean;
  /** Some of it can be seen. */
  shown: boolean;
  /** A slide is going on. */
  moving: boolean;
  children: React.ReactNode;
};

export const ScreenLayer = memo(function ScreenLayer({ slide, width, top, shown, moving, children }: Props) {
  const listeners = useRef<ScreenState['listeners']>(new Set()).current;
  const state = useMemo(() => ({ top, listeners }), [top, listeners]);

  const tell = (what: keyof ScreenEvents) => [...listeners].forEach(l => l.current[what]?.());
  const left = useRef(!top);
  const hidden = useRef(!shown);
  useLayoutEffect(() => {
    if (!top && !left.current) { left.current = true; tell('onLeave'); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [top]);
  useEffect(() => {
    if (!shown && !hidden.current) { hidden.current = true; tell('onHidden'); }
    if (shown) hidden.current = false;
    if (top && !moving && left.current) { left.current = false; tell('onReturn'); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [top, shown, moving]);

  const move = useAnimatedStyle(() => ({ transform: [{ translateX: slide.x.value * width }] }), [slide, width]);
  const dark = useAnimatedStyle(() => ({ opacity: slide.dim.value * DIM }), [slide]);

  // Out of sight is opacity 0, not display none: it keeps its layout and its
  // scroll position, so it's there at once when it's needed.
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { opacity: shown ? 1 : 0 }, move]}
      pointerEvents={top ? 'auto' : 'none'}
      accessibilityElementsHidden={!top}
      importantForAccessibility={top ? 'auto' : 'no-hide-descendants'}
    >
      <View style={styles.shade} pointerEvents="none"><Shade /></View>
      <View style={styles.page}>
        <Backdrop soft />
        <MotionLayer active={shown}>
          <ScreenContext.Provider value={state}>{children}</ScreenContext.Provider>
        </MotionLayer>
      </View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.dark, dark]} pointerEvents="none" />
    </Animated.View>
  );
});

const Shade = memo(function Shade() {
  return (
    <Svg width="100%" height="100%">
      <Defs>
        <LinearGradient id="edge" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#0E1220" stopOpacity={0} />
          <Stop offset="1" stopColor="#0E1220" stopOpacity={0.14} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#edge)" />
    </Svg>
  );
});

const styles = StyleSheet.create({
  page:  { flex: 1, overflow: 'hidden' },
  shade: { position: 'absolute', left: -SHADE, top: 0, bottom: 0, width: SHADE },
  dark:  { backgroundColor: '#0E1220' },
});
