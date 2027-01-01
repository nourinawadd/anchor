// The mascot in its four moods. Times and distances are the design's.
import React from 'react';
import Animated, { useAnimatedProps, useAnimatedStyle } from 'react-native-reanimated';
import { Circle, ClipPath, Defs, G, Path } from 'react-native-svg';
import { useUI } from '../ThemeProvider';
import { useMotion } from './clock';
import { loop, mix, swing, track } from './curves';
import { Draw, fill, Frame, Layer, OCTO, originAt, Picture, type StickerProps } from './parts';

const APath = Animated.createAnimatedComponent(Path);
const round = { strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** Sways, with two stars that twinkle. Session complete, tag connected, good quiz result. */
export function OctoHappy(p: StickerProps) {
  const c = useUI();
  const { clock, still } = useMotion();
  const body = useAnimatedStyle(() => ({
    transform: [{ rotate: `${still ? 0 : mix(-3, 3, swing(clock.value, 1800))}deg` }],
  }));
  const star = (t: number) => {
    'worklet';
    const k = loop(t, 2800);
    return {
      opacity: track(k, [0, 0.12, 0.4, 0.62, 0.9, 1], [0, 0, 1, 1, 0, 0]),
      transform: [
        { scale: track(k, [0, 0.12, 0.4, 0.62, 0.9, 1], [0.3, 0.3, 1, 1, 0.3, 0.3]) },
        { rotate: `${track(k, [0, 0.12, 0.4, 0.62, 0.9, 1], [-20, -20, 0, 0, 20, 20])}deg` },
      ],
    };
  };
  const one = useAnimatedStyle(() => (still ? { opacity: 1, transform: [{ scale: 1 }, { rotate: '0deg' }] } : star(clock.value)));
  const two = useAnimatedStyle(() => (still ? { opacity: 1, transform: [{ scale: 1 }, { rotate: '0deg' }] } : star(clock.value + 2800 * 0.464)));
  return (
    <Frame {...p}>
      <Layer style={[{ width: p.size, height: p.size, transformOrigin: ['50%', '88%', 0] }, body]}>
        <Picture name="octo-happy" size={p.size} />
      </Layer>
      <Layer style={[fill, { transformOrigin: originAt(OCTO, 12, 30) }, one]}>
        <Draw box={OCTO}>
          <Path d="M12 22Q14 28 20 30Q14 32 12 38Q10 32 4 30Q10 28 12 22Z" fill="#FFFFFF" stroke={c.stickerLine} strokeWidth={2} {...round} />
        </Draw>
      </Layer>
      <Layer style={[fill, { transformOrigin: originAt(OCTO, 106, 20) }, two]}>
        <Draw box={OCTO}>
          <Path d="M106 14Q107.5 18.5 112 20Q107.5 21.5 106 26Q104.5 21.5 100 20Q104.5 18.5 106 14Z" fill="#FFFFFF" stroke={c.stickerLine} strokeWidth={2} {...round} />
        </Draw>
      </Layer>
    </Frame>
  );
}

const MOUTH = 'M39 66Q42.5 62 46 66T53 66T60 66T67 66';
const MOUTH_LEN = 33.25; // length of the path above

/** The mouth wobbles and a drop runs down. Strike, scan failed. */
export function OctoWorried(p: StickerProps) {
  const c = useUI();
  const { clock, still } = useMotion();
  const u = p.size / OCTO.w;
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateX: still ? 0 : 7 * u * swing(clock.value, 1100) }],
  }), [u, still]);
  const mouth = useAnimatedProps(() => ({
    strokeDashoffset: (still ? -1 : mix(-1, -0.5, swing(clock.value, 1100))) * (MOUTH_LEN / 2),
  }));
  const drop = useAnimatedStyle(() => {
    if (still) return { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] };
    const k = loop(clock.value, 3200);
    const s = [0, 0.18, 0.45, 0.85, 1];
    return {
      opacity: track(k, s, [0, 1, 1, 1, 0]),
      transform: [{ translateY: u * track(k, s, [-3, 0, 1, 6, 8]) }, { scale: track(k, s, [0.6, 1, 1, 1, 0.9]) }],
    };
  }, [u, still]);
  return (
    <Frame {...p}>
      <Picture name="octo-worry" size={p.size} />
      <Layer style={[fill, slide]}>
        <Draw box={OCTO}>
          <APath d={MOUTH} stroke="#1C2030" strokeWidth={2} {...round} strokeDasharray={[MOUTH_LEN / 2, MOUTH_LEN * 4.5]} animatedProps={mouth} />
        </Draw>
      </Layer>
      <Layer style={[fill, { transformOrigin: originAt(OCTO, 98, 26) }, drop]}>
        <Draw box={OCTO}>
          <Path d="M98 26Q104 35 98 38Q92 35 98 26Z" fill="#6B9CF2" stroke={c.stickerLine} strokeWidth={2} {...round} />
        </Draw>
      </Layer>
    </Frame>
  );
}

const HEAD = 'M60 10C84 10 97 28 95 48C94 60 89 66 89 76Q89 84 80 84H40Q31 84 31 76C31 66 26 60 25 48C23 28 36 10 60 10Z';
function hand(x: number, y: number): string {
  'worklet';
  return `M${84 + x} ${80 + y}C${96 + x} ${86 + y} ${98 + x} ${76 + y} ${87 + x} ${73 + y}C${82 + x} ${71.5 + y} ${78 + x} ${71 + y} ${75 + x} ${72 + y}`;
}

/** Taps its chin while two bubbles come and go. Assistant, coach, unknown tag. */
export function OctoThinking(p: StickerProps) {
  const c = useUI();
  const { clock, still } = useMotion();
  const u = p.size / OCTO.w;
  const move = useAnimatedProps(() => {
    const k = still ? 0 : swing(clock.value, 1800);
    return still ? { d: hand(0, 0) } : { d: hand(mix(1, -3.5, k), mix(0.5, -2.45, k)) };
  });
  const small = useAnimatedStyle(() => {
    if (still) return { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] };
    const k = loop(clock.value, 3600), s = [0, 0.04, 0.16, 0.72, 0.86, 1];
    return { opacity: track(k, s, [0, 0, 1, 1, 0, 0]), transform: [{ translateY: u * track(k, s, [3, 3, 0, 0, -3, -3]) }, { scale: track(k, s, [0.2, 0.2, 1, 1, 1, 1]) }] };
  }, [u, still]);
  const big = useAnimatedStyle(() => {
    if (still) return { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] };
    const k = loop(clock.value, 3600), s = [0, 0.22, 0.36, 0.78, 0.92, 1];
    return { opacity: track(k, s, [0, 0, 1, 1, 0, 0]), transform: [{ translateY: u * track(k, s, [4, 4, 0, 0, -4, -4]) }, { scale: track(k, s, [0.2, 0.2, 1, 1, 1, 1]) }] };
  }, [u, still]);
  return (
    <Frame {...p}>
      <Picture name="octo-think" size={p.size} />
      <Draw box={OCTO}>
        <APath animatedProps={move} stroke={c.stickerLine} strokeWidth={14} {...round} />
        <APath animatedProps={move} stroke="#A9C7F9" strokeWidth={10} {...round} />
        {c.night && (
          <>
            <Defs><ClipPath id="octoHead"><Path d={HEAD} /></ClipPath></Defs>
            <G clipPath="url(#octoHead)">
              <APath animatedProps={move} stroke="#1C2030" strokeWidth={14} {...round} />
              <APath animatedProps={move} stroke="#A9C7F9" strokeWidth={10} {...round} />
            </G>
          </>
        )}
      </Draw>
      <Layer style={[fill, { transformOrigin: originAt(OCTO, 101, 30) }, small]}>
        <Draw box={OCTO}><Circle cx={101} cy={30} r={3} fill="#FFFFFF" stroke={c.stickerLine} strokeWidth={2} /></Draw>
      </Layer>
      <Layer style={[fill, { transformOrigin: originAt(OCTO, 108, 17) }, big]}>
        <Draw box={OCTO}><Circle cx={108} cy={17} r={5} fill="#FFFFFF" stroke={c.stickerLine} strokeWidth={2} /></Draw>
      </Layer>
    </Frame>
  );
}

/** Breathes and blinks. Splash, Ask anything. */
export function OctoReady(p: StickerProps) {
  const { clock, still } = useMotion();
  const body = useAnimatedStyle(() => {
    const k = still ? 0 : swing(clock.value, 1800);
    return { transform: [{ scaleX: 1 - 0.015 * k }, { scaleY: 1 + 0.03 * k }] };
  });
  const eyes = useAnimatedStyle(() => ({
    transform: [{ scaleY: still ? 1 : track(loop(clock.value, 5200), [0, 0.87, 0.895, 0.925, 0.955, 0.98, 1], [1, 1, 0.17, 1, 0.17, 1, 1]) }],
  }));
  return (
    <Frame {...p}>
      <Layer style={[fill, { transformOrigin: ['47%', '86%', 0] }, body]}>
        <Picture name="octo-ready-face" size={p.size} />
        <Layer style={[fill, { transformOrigin: originAt(OCTO, 60, 54) }, eyes]}>
          <Draw box={OCTO}>
            <Circle cx={48} cy={54} r={3.8} fill="#1C2030" /><Circle cx={72} cy={54} r={3.8} fill="#1C2030" />
            <Circle cx={49.3} cy={52.6} r={1.2} fill="#FFFFFF" /><Circle cx={73.3} cy={52.6} r={1.2} fill="#FFFFFF" />
          </Draw>
        </Layer>
      </Layer>
    </Frame>
  );
}
