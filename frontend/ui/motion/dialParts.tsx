// The still drawing of the timer: ring, ticks and the anchor. Box: 310 × 354, viewBox "0 -32 310 354".
import React from 'react';
import { Circle, Defs, G, LinearGradient, Path, Stop } from 'react-native-svg';
import { useUI } from '../ThemeProvider';

export const DIAL_W = 310;
export const DIAL_H = 354;
export const DIAL_BOX = '0 -32 310 354';
/** The round water glass inside the box. */
export const GLASS = { left: 9, top: 58, size: 292 };
/** Water line, in the viewBox: 318 is empty, 40 is full. */
export const EMPTY = 318;
export const FULL = 40;
/** Where the water stands in a break, whatever the time: the boat needs that place. */
export const BREAK_LEVEL = 206;
export const levelFor = (done: number) => EMPTY - (EMPTY - FULL) * Math.min(1, Math.max(0, done));

export const RING = 'M174.4 27.3A146 146 0 1 1 135.6 27.3';
export const RING_GAP = 'M135.6 27.3A146 146 0 0 1 174.4 27.3';
export const TICK_RIGHT = 'M301 172L275 172';
export const TICKS = 'M228 45.6L221.5 56.8M281.4 99L270.2 105.5M281.4 245L270.2 238.5M228 298.4L221.5 287.2M155 318L155 292M82 298.4L88.5 287.2M28.6 245L39.8 238.5M9 172L35 172M28.6 99L39.8 105.5M82 45.6L88.5 56.8';

const ANCHOR = 'M511.5 220V872M340 440.7H683M249.5 616A262 262 0 0 0 773.5 616';

/** Hangs over the top of the ring. */
export function Anchor({ small }: { small?: boolean }) {
  const c = useUI();
  const id = c.night ? 'dialAnchorNight' : 'dialAnchorDay';
  const outline = c.night ? (small ? 118 : 106) : small ? 132 : 118;
  const layer = (stroke: string, width: number) => (
    <G stroke={stroke} strokeWidth={width}>
      <Circle cx={511.5} cy={122} r={98} />
      <Path d={ANCHOR} />
    </G>
  );
  return (
    <G transform="translate(155 26) scale(0.074) translate(-511.5 -616)" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <Defs>
        <LinearGradient id={id} gradientUnits="userSpaceOnUse" x1={250} y1={20} x2={780} y2={900}>
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={c.night ? 0.38 : 0.9} />
          <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={c.night ? 0.08 : 0.4} />
          <Stop offset="1" stopColor={c.night ? '#6E63B8' : '#B7A4F0'} stopOpacity={c.night ? 0.45 : 0.6} />
        </LinearGradient>
      </Defs>
      {layer(c.stickerLine, outline)}
      {layer(c.night ? '#86AAEC' : '#A9C5FA', 72)}
      {layer(`url(#${id})`, 72)}
    </G>
  );
}
