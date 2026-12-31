// The timer of a running session, with its two scenes:
//   a break ends:   the boat sails away (2.1 s), the water rises (1.4 s), focus is back
//   a session ends: the anchor lets go and drops to the bottom (1.5 s), then the wave (WaveCurtain) crosses the screen
// The times, distances and curves are the design's (boards BreakFlow and SessionFlow).
import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import Animated, {
  Easing, runOnJS, useAnimatedProps, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming, cancelAnimation,
} from 'react-native-reanimated';
import Svg, { G, Path } from 'react-native-svg';
import { type } from '../theme';
import { useUI } from '../ThemeProvider';
import { useMotion } from './clock';
import { clamp01 } from './curves';
import { Anchor, BREAK_LEVEL, DIAL_BOX, DIAL_H, DIAL_W, GLASS, levelFor, RING, RING_GAP, TICK_RIGHT, TICKS } from './dialParts';
import { fill, Layer, Picture } from './parts';
import { wavePath } from './Water';

const APath = Animated.createAnimatedComponent(Path);

/** Break ends: ms after the boat leaves. */
export const BREAK_END_MS = 2900;
/** Break starts: the same scene the other way round. */
const BREAK_START_MS = 2100;
/** Session ends: ms after 00:00 until the wave starts. The wave itself takes 2400 more. */
export const DROP_MS = 2500;

export type SessionDialHandle = {
  /** 00:00: the anchor tugs, drops and lands. Resolves when the wave should start. */
  playEnd: () => Promise<void>;
};

type Props = {
  mode: 'focus' | 'break';
  /** Share of the focus time that is done, 0–1. Update it every second. */
  done: number;
  /** "24:10" */
  clock: string;
  /** Under the clock in focus: remaining, paused, complete. A break always says "break". */
  label: string;
  /** Read out instead of the clock and label, e.g. "24 minutes remaining". */
  accessibilityLabel?: string;
};

function soft(v: number): number { 'worklet'; return 0.5 - Math.cos(clamp01(v) * Math.PI) / 2; }

export const SessionDial = forwardRef<SessionDialHandle, Props>(function SessionDial({ mode, done, clock: time, label, accessibilityLabel }, ref) {
  const c = useUI();
  const { clock, still } = useMotion();

  const level = useSharedValue(levelFor(done));
  // 0 = focus, 1 = break. While they change over, `t` runs in ms.
  const kind = useSharedValue<0 | 1 | 2 | 3>(mode === 'break' ? 1 : 0); // 0 focus · 1 break · 2 break ending · 3 break starting
  const t = useSharedValue(0);
  const end = useSharedValue(-1); // ms since 00:00, -1 = not playing

  const ending = useRef(false);
  // The water rises smoothly between two seconds.
  useEffect(() => {
    if (ending.current) return;
    level.value = still ? levelFor(done) : withTiming(levelFor(done), { duration: 1000, easing: Easing.linear });
  }, [done, still, level]);

  // While one clock fades out it keeps its last text; the other one is already counting.
  const texts = useRef({ break: mode === 'break' ? time : '', focus: mode === 'focus' ? time : '', label });
  if (mode === 'break') texts.current.break = time;
  else { texts.current.focus = time; texts.current.label = label; }

  const was = useRef(mode);
  useEffect(() => {
    if (was.current === mode || ending.current) return;
    was.current = mode;
    const to = mode === 'break' ? 1 : 0;
    if (still) { cancelAnimation(t); kind.value = to; return; }
    const ms = mode === 'break' ? BREAK_START_MS : BREAK_END_MS;
    kind.value = mode === 'break' ? 3 : 2;
    t.value = 0;
    t.value = withTiming(ms, { duration: ms, easing: Easing.linear }, ok => { if (ok) kind.value = to; });
  }, [mode, still, kind, t]);

  useImperativeHandle(ref, () => ({
    playEnd: () => new Promise<void>(resolve => {
      ending.current = true; // from here on a change of mode or time doesn't move the dial
      cancelAnimation(t);
      kind.value = 0;
      level.value = still ? levelFor(1) : withTiming(levelFor(1), { duration: 300, easing: Easing.linear });
      if (still) { setTimeout(resolve, 1500); return; } // Reduce Motion: 00:00 stands for a moment, then the summary
      end.value = 0;
      end.value = withTiming(DROP_MS, { duration: DROP_MS, easing: Easing.linear }, () => { runOnJS(resolve)(); });
    }),
  }), [still, end, kind, level, t]);

  /** Everything the layers need, worked out once per frame. */
  const scene = useDerivedValue(() => {
    const k = kind.value, now = still ? 0 : clock.value;
    // Break: how much of the change to focus is behind us, and where the boat is
    let rise = k === 0 ? 1 : 0, u = k === 0 ? 1 : 0, wordsA = k === 1 ? 1 : 0, wordsB = k === 0 ? 1 : 0;
    if (k === 2) {
      rise = soft((t.value - 1500) / 1400);
      u = clamp01(t.value / 2100);
      wordsA = 1 - clamp01((t.value - 100) / 450);
      wordsB = clamp01((t.value - 2900 + 550) / 550);
    } else if (k === 3) {
      rise = 1 - soft(t.value / 1400);
      u = 1 - clamp01(t.value / 2100);
      wordsB = 1 - clamp01((t.value - 100) / 450);
      wordsA = clamp01((t.value - 2100 + 550) / 550);
    }
    let y = BREAK_LEVEL + (level.value - BREAK_LEVEL) * rise;

    // Session ends
    let dy = 0, tilt = 0, splash = 1;
    if (end.value >= 0) {
      const d = (end.value - 700) / 1000; // the anchor lets go 0.7 s after 00:00
      if (d <= 0) dy = 1.6 * Math.sin((end.value / 700) * Math.PI * 2);
      else {
        const f = clamp01((d - 0.18) / 0.82), b = Math.max(0, d - 1);
        if (d < 0.18) dy = -5 * Math.sin((d / 0.18) * (Math.PI / 2));
        else if (d < 1) { dy = -5 + 268 * Math.pow(f, 2.1); tilt = 6 * Math.sin(f * Math.PI * 2) * (1 - f * 0.4); }
        else { dy = 263 - 8 * Math.exp(-5 * b) * Math.abs(Math.sin(b * 9)); tilt = 9 * (1 - Math.exp(-5 * b) * Math.cos(b * 9)); }
        if (d > 0.18) splash = 1 + 1.1 * Math.exp(-2.6 * (d - 0.18)) * Math.sin(Math.min(1, (d - 0.18) / 0.25) * (Math.PI / 2));
        wordsB *= 1 - clamp01(d / 0.25);
      }
    }

    // The boat rides the wave under it, then sails off to the right (and comes in from the left)
    const off = ((now + 3750) / 50) % 80, off2 = ((now + 3750) / 87.5) % 80;
    const way = 196 * u * u * (1.35 - 0.35 * u) * (k === 3 ? -1 : 1);
    const calmer = 1 - 0.6 * u;
    const p = (((155 + way + off + 110) % 80) + 80) % 80;
    const v = p < 40 ? (p - 20) / 20 : (p - 60) / 20, side = p < 40 ? -1 : 1;
    const lean = k === 2 ? 5 * Math.sin(Math.PI * Math.min(1, u * 1.4)) : 0;
    return {
      y, off, off2, back: k === 0 ? 2 : 3, splash, dy, tilt, wordsA, wordsB,
      boatX: way, boatY: 5 + (still ? 0 : side * 5 * (1 - v * v) * calmer) + y - BREAK_LEVEL,
      roll: still ? 0 : (p < 40 ? v : -v) * 6 * calmer - lean,
      boat: u < 1 ? 1 : 0,
      // the tick on the right steps aside while the boat passes it
      tick: k === 2 ? (u >= 1 ? clamp01((t.value - 2100) / 300) : 1 - clamp01((u - 0.5) / 0.15)) : 1,
      ring: -14 + dy, // top of the falling anchor
    };
  }, [still]);

  const TOP = 40; // room above the wave line, for the splash
  const water = useMemo(() => wavePath(-110, TOP, 450, TOP + 400), []);
  const sheet = { position: 'absolute', left: -110 - GLASS.left, top: -26 - TOP, width: 560, height: TOP + 400, transformOrigin: [0, TOP, 0] } satisfies ViewStyle;
  const front = useAnimatedStyle(() => ({ transform: [{ translateX: -scene.value.off }, { translateY: scene.value.y }, { scaleY: scene.value.splash }] }));
  const back = useAnimatedStyle(() => ({ transform: [{ translateX: scene.value.off2 - 80 }, { translateY: scene.value.y - scene.value.back }] }));
  const boat = useAnimatedStyle(() => ({
    opacity: scene.value.boat,
    transform: [{ translateX: scene.value.boatX }, { translateY: scene.value.boatY }, { rotate: `${scene.value.roll}deg` }],
  }));
  const anchor = useAnimatedStyle(() => ({ transform: [{ translateY: scene.value.dy }, { rotate: `${scene.value.tilt}deg` }] }));
  const wordsA = useAnimatedStyle(() => ({ opacity: scene.value.wordsA }));
  const wordsB = useAnimatedStyle(() => ({ opacity: scene.value.wordsB }));
  const tick = useAnimatedProps(() => ({ opacity: scene.value.tick }));
  const gap = useAnimatedProps(() => ({ opacity: clamp01((scene.value.dy - 20) / 40) }));
  const rope = useAnimatedProps(() => {
    const r = scene.value.ring, x = 155 + 44 * Math.sin((scene.value.tilt * Math.PI) / 180), b = Math.max(26, r);
    return { opacity: r > 26 ? 1 : 0, d: `M155 26Q155 ${(26 + r) / 2} ${x} ${b}` };
  });

  const glass = { position: 'absolute', left: GLASS.left, top: GLASS.top, width: GLASS.size, height: GLASS.size, borderRadius: GLASS.size / 2, overflow: 'hidden' } as const;
  const sea = (d: string, color: string, line?: string) => (
    <Svg width={560} height={TOP + 400} viewBox={`-110 0 560 ${TOP + 400}`} fill="none"><Path d={d} fill={color} stroke={line} strokeWidth={line ? 1.2 : 0} /></Svg>
  );

  return (
    <View
      style={{ width: DIAL_W, height: DIAL_H }}
      accessible
      accessibilityRole="timer"
      accessibilityLabel={accessibilityLabel ?? (mode === 'break' ? `${time}, break` : `${time} ${label}`)}
    >
      <View style={[glass, { backgroundColor: c.glass }]}>
        <Layer style={[sheet, back]}>{sea(water, c.waterBack)}</Layer>
        <Layer style={[{ position: 'absolute', left: 107, top: 117, width: 78, height: 78, transformOrigin: ['50%', '76%', 0] }, boat]}><Picture name="boat-dry" size={78} /></Layer>
        <Layer style={[sheet, front]}>{sea(water, c.waterBase)}</Layer>
      </View>
      <Svg style={fill} width={DIAL_W} height={DIAL_H} viewBox={DIAL_BOX} fill="none">
        <G stroke={c.line} strokeLinecap="round">
          <Path d={RING} strokeWidth={2.5} />
          <APath d={RING_GAP} strokeWidth={2.5} animatedProps={gap} />
          <Path d={TICKS} strokeWidth={1.5} />
          <APath d={TICK_RIGHT} strokeWidth={1.5} animatedProps={tick} />
          <APath strokeWidth={1.6} animatedProps={rope} />
        </G>
      </Svg>
      <Layer style={[fill, { transformOrigin: [155, 62, 0] }, anchor]}>
        <Svg style={{ overflow: 'visible' }} width={DIAL_W} height={DIAL_H} viewBox={DIAL_BOX} fill="none"><Anchor /></Svg>
      </Layer>
      {/* A thin layer of the same water over the anchor, so it is seen through the sea once it falls in. */}
      <View style={glass} pointerEvents="none">
        <Layer style={[sheet, front]}>{sea(water, c.waterOver, c.line)}</Layer>
      </View>
      <Layer style={[styles.words, { top: 116 }, wordsA]}>
        <Text allowFontScaling={false} style={[type.timer52, styles.digits, { color: c.ink }]}>{texts.current.break}</Text>
        <Text allowFontScaling={false} style={[type.body15, { lineHeight: 21, color: c.ink, marginTop: 88 }]}>break</Text>
      </Layer>
      <Layer style={[styles.words, { top: 152 }, wordsB]}>
        <Text allowFontScaling={false} style={[type.timer60, styles.digits, { color: c.ink }]}>{texts.current.focus}</Text>
        <Text allowFontScaling={false} style={[type.body15, { lineHeight: 21, color: c.ink, marginTop: 13 }]}>{texts.current.label}</Text>
      </Layer>
    </View>
  );
});

const styles = StyleSheet.create({
  words: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  digits: { fontVariant: ['tabular-nums'] },
});
