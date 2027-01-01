// The moving sea objects. Times and distances are the design's.
import React from 'react';
import Animated, { useAnimatedProps, useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, G, LinearGradient, Path, Stop } from 'react-native-svg';
import { useUI } from '../ThemeProvider';
import { useMotion } from './clock';
import { easeInOut, loop, mix, swing, track } from './curves';
import { Draw, fill, Frame, Layer, originAt, Picture, THING, type StickerProps } from './parts';

const APath = Animated.createAnimatedComponent(Path);
const round = { strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** Rocks around one point. */
function useRock(deg: number, half: number, bob = 0, bobDelay = 0) {
  const { clock, still } = useMotion();
  return useAnimatedStyle(() => ({
    transform: [
      { translateY: still ? 0 : mix(bob, -bob, swing(clock.value, half, bobDelay)) },
      { rotate: `${still ? 0 : mix(-deg, deg, swing(clock.value, half))}deg` },
    ],
  }), [still, deg, half, bob, bobDelay]);
}

/** The needle sways 3.5° each way. */
export function Compass(p: StickerProps) {
  const { clock, still } = useMotion();
  const needle = useAnimatedStyle(() => {
    const k = loop(clock.value, 3200);
    const s = still ? 0 : k < 0.5 ? mix(-1, 1, easeInOut(k * 2)) : mix(1, -1, easeInOut(k * 2 - 1));
    return { transform: [{ rotate: `${38 + 3.5 * s}deg` }] };
  });
  return (
    <Frame {...p}>
      <Picture name="compass-face" size={p.size} />
      <Layer style={[fill, { transformOrigin: originAt(THING, 48, 51) }, needle]}>
        <Draw box={THING}>
          <G stroke="#1C2030" strokeWidth={2} {...round}>
            <Path d="M48 31L54 51H42Z" fill="#F47C66" />
            <Path d="M48 71L54 51H42Z" fill="#6B9CF2" />
            <Circle cx={48} cy={51} r={2} fill="#FFFFFF" fillOpacity={0.82} />
          </G>
        </Draw>
      </Layer>
    </Frame>
  );
}

const RAY = 14.95;
/** The lamp and its beams pulse. They never turn. */
export function Lighthouse(p: StickerProps) {
  const c = useUI();
  const { clock, still } = useMotion();
  const beam = useAnimatedStyle(() => {
    const k = swing(clock.value, 1800);
    return { opacity: still ? 0 : mix(0.1, 0.6, k), transform: [{ scaleX: still ? 1 : mix(0.8, 1, k) }] };
  });
  const lamp = useAnimatedStyle(() => ({ opacity: still ? 0 : mix(0.2, 0.8, swing(clock.value, 1800)) }));
  const rays = useAnimatedStyle(() => ({ opacity: still ? 1 : mix(0.55, 1, swing(clock.value, 1800)) }));
  const ray = useAnimatedProps(() => ({ strokeDashoffset: still ? 0 : RAY * mix(0.25, 0, swing(clock.value, 1800)) }));
  return (
    <Frame {...p}>
      <Picture name="lighthouse-tower" size={p.size} />
      <Layer style={[fill, { transformOrigin: originAt(THING, 62, 22) }, beam]}>
        <Draw box={THING}>
          <Defs><LinearGradient id="beamR" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor="#FFC2B2" stopOpacity={1} /><Stop offset="1" stopColor="#FFC2B2" stopOpacity={0} /></LinearGradient></Defs>
          <Path d="M62 19L92 9V27L62 24Z" fill="url(#beamR)" />
        </Draw>
      </Layer>
      <Layer style={[fill, { transformOrigin: originAt(THING, 34, 22) }, beam]}>
        <Draw box={THING}>
          <Defs><LinearGradient id="beamL" x1="1" y1="0" x2="0" y2="0"><Stop offset="0" stopColor="#FFC2B2" stopOpacity={1} /><Stop offset="1" stopColor="#FFC2B2" stopOpacity={0} /></LinearGradient></Defs>
          <Path d="M34 19L4 9V27L34 24Z" fill="url(#beamL)" />
        </Draw>
      </Layer>
      <Layer style={[fill, lamp]}>
        <Draw box={THING}><Path d="M39 19H57V30H39Z" fill="#FFD3C7" /></Draw>
      </Layer>
      <Draw box={THING}><Path d="M48 18V31" stroke="#1C2030" strokeWidth={2} {...round} /></Draw>
      <Layer style={[fill, rays]}>
        <Draw box={THING}>
          {['M70 18L84 13', 'M70 25H85', 'M26 18L12 13', 'M26 25H11'].map(d => (
            <APath key={d} d={d} stroke={c.stickerLine} strokeWidth={2} {...round} strokeDasharray={[RAY, RAY * 2]} animatedProps={ray} />
          ))}
        </Draw>
      </Layer>
    </Frame>
  );
}

/** Rocks 3° in its own bit of sea. */
export function Buoy(p: StickerProps) {
  const bob = useBob(p.size * 0.01);
  const rock = useRock(3, 2000);
  return (
    <Frame {...p}>
      <Layer style={[fill, bob]}>
        <Layer style={[fill, { transformOrigin: ['50.2%', '71.6%', 0] }, rock]}><Picture name="buoy-cut" size={p.size} /></Layer>
      </Layer>
      <Picture name="buoy-base" size={p.size} style={fill} />
    </Frame>
  );
}

function useBob(px: number) {
  const { clock, still } = useMotion();
  return useAnimatedStyle(() => ({ transform: [{ translateY: still ? 0 : mix(px, -px, swing(clock.value, 2000, -1000)) }] }), [px, still]);
}

/** Streak freeze. `dry` leaves its sea out, to stand in a card's own water. */
export function Iceberg({ dry, ...p }: StickerProps & { dry?: boolean }) {
  const bob = useBob(p.size * 0.01);
  const rock = useRock(1.6, 2000);
  return (
    <Frame {...p}>
      <Layer style={[fill, bob]}>
        <Layer style={[fill, { transformOrigin: ['50%', '72%', 0] }, rock]}>
          <Picture name={dry ? 'iceberg-top' : 'iceberg-cut'} size={p.size} />
        </Layer>
      </Layer>
      {!dry && <Picture name="iceberg-sea" size={p.size} style={fill} />}
    </Frame>
  );
}

export function Shell(p: StickerProps) {
  const sway = useRock(2.5, 2200);
  return (
    <Frame {...p}>
      <Layer style={[fill, { transformOrigin: ['43%', '82.7%', 0] }, sway]}><Picture name="shell" size={p.size} /></Layer>
    </Frame>
  );
}

/** Message in a bottle: Recall Cards. */
export function Bottle(p: StickerProps) {
  const rock = useRock(2.4, 2200, p.size * 0.01);
  return (
    <Frame {...p}>
      <Layer style={[fill, { transformOrigin: ['50%', '78%', 0] }, rock]}><Picture name="bottle" size={p.size} /></Layer>
    </Frame>
  );
}

/** Ship's lantern: the streak. It swings, the flame flickers. */
export function Lantern(p: StickerProps) {
  const { clock, still } = useMotion();
  const swingStyle = useRock(1.6, 2500);
  const flame = useAnimatedStyle(() => {
    if (still) return { transform: [{ scaleX: 1 }, { scaleY: 1 }, { skewX: '0deg' }] };
    const k = loop(clock.value, 2400), s = [0, 0.2, 0.42, 0.64, 0.82, 1];
    return {
      transform: [
        { scaleX: track(k, s, [1, 0.97, 1.02, 0.98, 1.01, 1]) },
        { scaleY: track(k, s, [1, 1.06, 0.96, 1.04, 0.98, 1]) },
        { skewX: `${track(k, s, [0, -1.5, 1, 1.5, -1, 0])}deg` },
      ],
    };
  });
  return (
    <Frame {...p}>
      <Layer style={[fill, { transformOrigin: ['43.5%', '9.7%', 0] }, swingStyle]}>
        <Picture name="lantern-case" size={p.size} />
        <Animated.View style={[fill, { transformOrigin: originAt(THING, 48, 48), transform: [{ rotate: '-7deg' }] }]}>
          <Layer style={[fill, { transformOrigin: originAt(THING, 48, 71) }, flame]}>
            <Draw box={THING}>
              <Path d="M48 42C51 50 58 54 58 61A10 10 0 0 1 38 61C38 55 45 51 48 42Z" fill="#F47C66" stroke="#1C2030" strokeWidth={2} {...round} />
              <Path d="M48 55C50 58 53 60 53 63A5 5 0 0 1 43 63C43 60 46 58 48 55Z" fill="#FFD3C7" stroke="#1C2030" strokeWidth={2} {...round} />
            </Draw>
          </Layer>
        </Animated.View>
      </Layer>
    </Frame>
  );
}

const SHIELD_CUT = 'M45 11.5L58.7 16.9L73.1 18.5L75.2 42.9L73.5 56.3L67.1 69.2L51.3 83.8L33.3 72.1L24.7 60.6L20.7 47.7L18.6 23.2L32.4 19.2Z';
/** Temptations resisted: a light passes over it every 6 seconds. */
export function Shield(p: StickerProps) {
  const { clock, still } = useMotion();
  const glint = useAnimatedProps(() => {
    // a 30%-wide band, leaning 18°, from left of the shield to right of it
    const k = loop(clock.value, 6000);
    const x = still ? -39 : track(k, [0, 0.08, 0.3, 1], [-39, -39, 99, 99]);
    const lean = 16.25;
    return { d: `M${x + lean} 0L${x + 30 + lean} 0L${x + 30 - lean} 100L${x - lean} 100Z` };
  });
  return (
    <Frame {...p}>
      <Picture name="shield" size={p.size} />
      <Draw box={{ x: 0, y: 0, w: 100 }}>
        <Defs>
          <ClipPath id="shieldCut"><Path d={SHIELD_CUT} /></ClipPath>
          <LinearGradient id="glint" x1="0.26" y1="0.5" x2="0.694" y2="0.588">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0} />
            <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={0.75} />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <G clipPath="url(#shieldCut)"><APath animatedProps={glint} fill="url(#glint)" /></G>
      </Draw>
    </Frame>
  );
}

const BADGE = { x: 0, y: 0, w: 80 };
const DOME = 'M40 6C55 6 63 17 62 31C61.5 40 59 44 59 56H21C21 44 18.5 40 18 31C17 17 25 6 40 6Z';
/** The octopus in a porthole. Only the drawing: wrap it in a Pressable. */
export function AssistantMark(p: StickerProps) {
  const c = useUI();
  const { clock, still } = useMotion();
  const u = p.size / 80;
  const line = c.stickerLine;
  const bob = useAnimatedStyle(() => {
    const k = swing(clock.value, 2000);
    return { transform: [{ translateY: still ? 0 : u * mix(1.2, -1.2, k) }, { rotate: `${still ? 0 : mix(-0.8, 0.8, k)}deg` }] };
  }, [u, still]);
  const eyes = useAnimatedStyle(() => ({ transform: [{ scaleY: still ? 1 : track(loop(clock.value, 5500), [0, 0.93, 0.96, 1], [1, 1, 0.14, 1]) }] }));
  const sea = useAnimatedStyle(() => ({ transform: [{ translateX: still ? 0 : -24 * u * loop(clock.value, 4000) }] }), [u, still]);
  return (
    <Frame {...p}>
      <Draw box={BADGE}>
        <Circle cx={43.5} cy={47.5} r={31} fill={c.night ? 'rgba(169,199,249,0.35)' : 'rgba(28,32,48,0.26)'} />
        <Circle cx={40} cy={44} r={30} fill={c.night ? '#2C437F' : '#EAF1FE'} stroke={line} strokeWidth={2} />
      </Draw>
      <Layer style={[fill, { transformOrigin: originAt(BADGE, 40, 56) }, bob]}>
        <Draw box={BADGE}>
          <Defs>
            <LinearGradient id="helperShine" x1="0.15" y1="0" x2="0.8" y2="1">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.92} /><Stop offset="0.5" stopColor="#A9C7F9" stopOpacity={0.85} /><Stop offset="1" stopColor="#B7A3F0" stopOpacity={0.85} />
            </LinearGradient>
          </Defs>
          <Path d="M21 55H59V60H21Z" fill="#B9B9F2" />
          <Path d={DOME} fill="#DCE8FD" />
          <Path d={DOME} fill="url(#helperShine)" />
          <Path d="M21 60V56C21 44 18.5 40 18 31C17 17 25 6 40 6C55 6 63 17 62 31C61.5 40 59 44 59 56V60" stroke={line} strokeWidth={2} />
          <Path d="M24 27C24.5 18 30 13 36.5 12" stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round" />
          <Path d="M22.3 40a4.2 2.9 0 1 0 8.4 0a4.2 2.9 0 1 0 -8.4 0ZM49.3 40a4.2 2.9 0 1 0 8.4 0a4.2 2.9 0 1 0 -8.4 0Z" fill="#FFB5A6" />
          <Path d="M36.5 39.5Q40 43 43.5 39.5" stroke="#1C2030" strokeWidth={2} strokeLinecap="round" />
        </Draw>
        <Layer style={[fill, { transformOrigin: originAt(BADGE, 40, 34) }, eyes]}>
          <Draw box={BADGE}>
            <Circle cx={32.5} cy={34} r={2.7} fill="#1C2030" /><Circle cx={47.5} cy={34} r={2.7} fill="#1C2030" />
            <Circle cx={33.4} cy={33} r={0.9} fill="#FFFFFF" /><Circle cx={48.4} cy={33} r={0.9} fill="#FFFFFF" />
          </Draw>
        </Layer>
      </Layer>
      <Animated.View style={{ position: 'absolute', left: 10 * u, top: 14 * u, width: 60 * u, height: 60 * u, borderRadius: 30 * u, overflow: 'hidden' }}>
        <Layer style={[{ position: 'absolute', left: -10 * u, top: -14 * u, width: 120 * u, height: 80 * u }, sea]}>
          <Svg width="100%" height="100%" viewBox="0 0 120 80" fill="none">
            <Path d={`M4 53q6-5 12 0${'t12 0'.repeat(8)}V80H4Z`} fill="#3461C9" fillOpacity={0.86} stroke={line} strokeWidth={2} />
          </Svg>
        </Layer>
      </Animated.View>
      <Draw box={BADGE}>
        <Path d="M26 63H36M46 62H53" stroke="#A9C7F9" strokeWidth={2} strokeLinecap="round" />
        <Circle cx={40} cy={44} r={30} stroke={line} strokeWidth={2} strokeDasharray={[0.66 * 188.5, 0.34 * 188.5]} strokeDashoffset={0.085 * 188.5} />
        <G {...round}>
          <Path d="M20 60C14 60 11 54 12 48C13 42 20 43 19 48M60 60C66 60 69 54 68 48C67 42 60 43 61 48" stroke={line} strokeWidth={10.5} />
          <Path d="M20 60C14 60 11 54 12 48C13 42 20 43 19 48M60 60C66 60 69 54 68 48C67 42 60 43 61 48" stroke="#A9C7F9" strokeWidth={6.5} />
        </G>
        <Circle cx={12.5} cy={55} r={1.3} fill="#E6EEFC" /><Circle cx={67.5} cy={55} r={1.3} fill="#E6EEFC" />
      </Draw>
    </Frame>
  );
}
