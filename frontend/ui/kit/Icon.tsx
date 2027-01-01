// The line icons of the design: 24 × 24, 1.8 pt lines, round ends.
import React from 'react';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { useUI } from '../ThemeProvider';

const paths = {
  anchor: c => <><G strokeWidth={1.8}><Circle cx={12} cy={5} r={2.5} /><Path d="M12 7.5V21M8 11h8M4 13.5c0 4.5 3.5 7.5 8 7.5s8-3 8-7.5" /></G></>,
  arrow: c => <><Path d="M19 12H5M11 5.5L4.5 12l6.5 6.5" /></>,
  back: c => <><Path d="M15 5l-7 7 7 7" /></>,
  bell: c => <><Path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 20.5h4" /></>,
  book: c => <><Path d="M12 6.5C10 5 7 4.5 4 5v13.5c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5V20" /></>,
  bulb: c => <><Path d="M9 17.5h6M10 20.5h4M12 3.5a6 6 0 0 0-3.5 10.9c.4.3.5.8.5 1.1v2h6v-2c0-.3.1-.8.5-1.1A6 6 0 0 0 12 3.5z" /></>,
  cal: c => <><Rect x={4} y={5.5} width={16} height={15} rx={3} /><Path d="M4 10.5h16M8.5 3v4M15.5 3v4" /></>,
  cards: c => <><Rect x={4} y={8} width={13} height={12} rx={2.5} /><Path d="M8 5h9.5A2.5 2.5 0 0 1 20 7.5V16" /></>,
  chart: c => <><Path d="M5 20v-7M12 20V5M19 20v-10" /></>,
  chat: c => <><Path d="M5 5.5h14A1.5 1.5 0 0 1 20.5 7v8.5A1.5 1.5 0 0 1 19 17h-7l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5z" /></>,
  check: c => <><Path d="M5 12.5l4.5 4.5L19 7.5" /></>,
  clock: c => <><Circle cx={12} cy={12} r={9} /><Path d="M12 7v5l3.5 2" /></>,
  cup: c => <><Path d="M5 9h11v5.5A4.5 4.5 0 0 1 11.5 19h-2A4.5 4.5 0 0 1 5 14.5zM16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M8.5 3.5v2M12.5 3.5v2" /></>,
  dots: c => <><Path d="M6 12h.01M12 12h.01M18 12h.01" strokeWidth={3} /></>,
  down: c => <><Path d="M5 9l7 7 7-7" /></>,
  file: c => <><Path d="M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z" /><Path d="M9 12h6M9 15.5h6" /></>,
  folder: c => <><Path d="M3.5 7.5A1.5 1.5 0 0 1 5 6h4.5l2 2.5H19a1.5 1.5 0 0 1 1.5 1.5v7.5A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z" /></>,
  gear: c => <><Path d="M5 7h8M17 7h2M5 12h2M11 12h8M5 17h8M17 17h2" /><Circle cx={15} cy={7} r={2} /><Circle cx={9} cy={12} r={2} /><Circle cx={15} cy={17} r={2} /></>,
  home: c => <><Path d="M4 11.5L12 4.5l8 7V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z" /><Path d="M9.5 20.5v-6h5v6" /></>,
  image: c => <><Rect x={4} y={5} width={16} height={14} rx={3} /><Path d="M4.5 16l4.5-4.5 4 4 2.5-2.5 4 4" /><Circle cx={15.5} cy={9.5} r={1.2} /></>,
  lock: c => <><Rect x={5} y={10.5} width={14} height={10} rx={3} /><Path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></>,
  menu: c => <><Path d="M4 7h16M4 12h16M4 17h16" /></>,
  minus: c => <><Path d="M6 12h12" /></>,
  next: c => <><Path d="M9 5l7 7-7 7" /></>,
  nfc: c => <><Path d="M7 15.5q2-3.5 0-7M11 18q3.5-6 0-12M15 20.5q5-8.5 0-17" /></>,
  pause: c => <><Path d="M8.5 6v12M15.5 6v12" strokeWidth={3} /></>,
  play: c => <><Path d="M8 5.5l10.5 6.5L8 18.5z" fill={c} /></>,
  plus: c => <><Path d="M12 5v14M5 12h14" /></>,
  quiz: c => <><Circle cx={12} cy={12} r={9} /><Path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 16.5v.01" /></>,
  redo: c => <><Path d="M19 12a7 7 0 1 1-2-5M19 4v4h-4" /></>,
  send: c => <><Path d="M12 19V5M6 11l6-6 6 6" /></>,
  shield: c => <><Path d="M12 3.5l7.5 3v5.5c0 4.5-3.2 7.5-7.5 8.7C7.7 19.5 4.5 16.5 4.5 12V6.5z" /><Path d="M9 12l2.2 2.2L15.2 10" /></>,
  skip: c => <><Path d="M7 6l8 6-8 6z" fill={c} /><Path d="M17.5 6v12" /></>,
  stop: c => <><Rect x={6.5} y={6.5} width={11} height={11} rx={2} fill={c} /></>,
  trash: c => <><Path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13" /></>,
  up: c => <><Path d="M12 16V5M7.5 9L12 4.5 16.5 9M5 15.5V18a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 18v-2.5" /></>,
  user: c => <><Circle cx={12} cy={8.5} r={4} /><Path d="M4.5 20c1-4 4-5.5 7.5-5.5s6.5 1.5 7.5 5.5" /></>,
  x: c => <><Path d="M6 6l12 12M18 6L6 18" /></>,
  // Not on a board: drawn in the same style for things the app has and the boards don't show.
  pencil: c => <><Path d="M4.5 19.5l1-4L16 5l3 3L8.5 18.5zM13.5 7.5l3 3" /></>,
  thumbUp: c => <><Path d="M7.5 20.5H5A1.5 1.5 0 0 1 3.5 19v-7A1.5 1.5 0 0 1 5 10.5h2.5zM7.5 10.5l4-7a2.3 2.3 0 0 1 2.3 2.7L13 9.5h5.2a2 2 0 0 1 2 2.4l-1.3 7a2 2 0 0 1-2 1.6H7.5" /></>,
  thumbDown: c => <><Path d="M16.5 3.5H19A1.5 1.5 0 0 1 20.5 5v7a1.5 1.5 0 0 1-1.5 1.5h-2.5zM16.5 13.5l-4 7a2.3 2.3 0 0 1-2.3-2.7l.8-3.3H5.8a2 2 0 0 1-2-2.4l1.3-7a2 2 0 0 1 2-1.6h9.4" /></>,
  alert: c => <><Path d="M12 4l9 15.5H3zM12 10v4.5M12 17h.01" /></>,
  info: c => <><Circle cx={12} cy={12} r={9} /><Path d="M12 11v5M12 8h.01" /></>,
} satisfies Record<string, (c: string) => React.ReactNode>;

export type IconName = keyof typeof paths;

/** Decorative: the button around it carries the label. */
export function Icon({ name, size = 20, color, weight = 1.8 }: { name: IconName; size?: number; color?: string; weight?: number }) {
  const ui = useUI();
  const c = color ?? ui.ink;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {paths[name](c)}
    </Svg>
  );
}
