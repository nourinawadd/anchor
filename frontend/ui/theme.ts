// Anchor "Inked glass": every colour, text style and size of the new design.
// Values are copied from the design boards. Change them here only.

const day = {
  night: false,
  ink: '#1C2030',            // text, icons
  muted: '#434A5E',          // second line of text, captions
  line: '#1C2030',           // 1 pt outlines
  hair: 'rgba(28,32,48,0.16)', // dividers inside a card
  link: '#23489A',
  glass: 'rgba(255,255,255,0.48)',  // cards
  gloss: 'rgba(255,255,255,0.9)',   // 1 pt light edge inside the top of a card
  solid: 'rgba(255,255,255,0.72)',  // inputs, chips, secondary buttons
  water: 'rgba(90,146,245,0.55)',
  waterBack: 'rgba(90,146,245,0.22)',
  waterBase: 'rgba(90,146,245,0.5)',  // session dial only: under the anchor
  waterOver: 'rgba(90,146,245,0.1)',  // session dial only: over the anchor
  dayFill: 'rgba(255,255,255,0.6)',   // empty day circle
  shadow: 'rgba(28,32,48,0.28)',      // the 3 pt offset shadow
  primary: '#3461C9', onPrimary: '#FFFFFF',
  dark: '#232838',    onDark: '#FFFFFF',
  coral: '#FFB5A6',   onCoral: '#1C2030',
  danger: '#8A1A10',                  // error text, destructive rows
  dotDue: '#D6503A',                  // calendar dot: quiz, exam, assignment
  sheet: '#EFF1FE',
  scrim: 'rgba(14,18,32,0.38)',
  bar: 'rgba(248,249,255,0.9)',       // bottom bar
  focusRing: 'rgba(52,97,201,0.55)',
  pulse: '#5A92F5',                   // NFC scan rings
  stickerLine: '#1C2030',             // lines drawn on top of stickers
  star: '#E6EEFC',
  knob: '#FFFFFF',
  curtain: ['#CBBDF7', '#A9C7FC', '#86AFF8'] as [string, string, string],
  bg: {
    top: '#E2EBFE', bottom: '#E8E6FC',
    a: { x: 1.04, y: -0.02, rx: 520, ry: 460, color: '#CBBDF7' },
    b: { x: -0.06, y: 0.46, rx: 560, ry: 540, color: '#A9C7FC' },
  },
  // Subject colours. tile: the letter square. tint: soft fill behind a row or a bar.
  subject: {
    sea:    { tile: '#A9C7F9', tint: 'rgba(107,156,242,0.3)' },
    foam:   { tile: '#9FE0C8', tint: 'rgba(79,195,161,0.3)' },
    urchin: { tile: '#C8B8F5', tint: 'rgba(155,130,230,0.26)' },
  },
  // Small labels.
  badge: {
    foam:   { bg: 'rgba(159,224,200,0.55)', fg: '#0F5238' },
    urchin: { bg: 'rgba(200,184,245,0.6)',  fg: '#43308A' },
    coral:  { bg: 'rgba(255,181,166,0.55)', fg: '#8A1A10' },
    sea:    { bg: 'rgba(169,199,249,0.6)',  fg: '#1E3F88' },
  },
};

export type Palette = typeof day;

const night: Palette = {
  night: true,
  ink: '#EDF0F7',
  muted: '#C6CDDC',
  line: '#BCC7DC',
  hair: 'rgba(188,199,220,0.2)',
  link: '#C3D3F2',
  glass: 'rgba(214,224,242,0.08)',
  gloss: 'rgba(255,255,255,0.08)',
  solid: 'rgba(214,224,242,0.12)',
  water: 'rgba(76,106,164,0.82)',
  waterBack: 'rgba(76,106,164,0.4)',
  waterBase: 'rgba(76,106,164,0.77)',
  waterOver: 'rgba(76,106,164,0.2)',
  dayFill: 'rgba(214,224,242,0.1)',
  shadow: 'rgba(139,160,200,0.38)',
  primary: '#AFC4EA', onPrimary: '#1C2030',
  dark: '#E6EBF5',    onDark: '#1C2030',
  coral: '#F2B3A6',   onCoral: '#1C2030',
  danger: '#FFDAD2',
  dotDue: '#F2B3A6',
  sheet: '#2C364F',
  scrim: 'rgba(14,18,32,0.55)',
  bar: 'rgba(46,57,84,0.94)',
  focusRing: 'rgba(175,196,234,0.7)',
  pulse: '#6F8FCB',
  stickerLine: '#E6EEFC',
  star: '#E6EEFC',
  knob: '#1C2030',
  curtain: ['#454567', '#36486E', '#465F92'],
  bg: {
    top: '#263049', bottom: '#1E2639',
    a: { x: 1.04, y: -0.02, rx: 520, ry: 420, color: '#415176' },
    b: { x: -0.06, y: 0.88, rx: 560, ry: 480, color: '#3A3B5E' },
  },
  subject: {
    sea:    { tile: '#9DB9EC', tint: 'rgba(107,156,242,0.2)' },
    foam:   { tile: '#93CDB9', tint: 'rgba(79,195,161,0.2)' },
    urchin: { tile: '#B9ABE6', tint: 'rgba(155,130,230,0.24)' },
  },
  badge: {
    foam:   { bg: 'rgba(79,195,161,0.24)',  fg: '#BFF0DD' },
    urchin: { bg: 'rgba(155,130,230,0.3)',  fg: '#F3EFFF' },
    coral:  { bg: 'rgba(244,124,102,0.3)',  fg: '#FFDAD2' },
    sea:    { bg: 'rgba(107,156,242,0.3)',  fg: '#DCE8FD' },
  },
};

export const palettes = { day, night };

export type SubjectColor = keyof Palette['subject'];
export type BadgeColor = keyof Palette['badge'];

/** Loaded in App.tsx with useFonts. The keys are the names used below. */
export const fonts = { light: 'Rubik-Light', regular: 'Rubik-Regular', medium: 'Rubik-Medium' } as const;

const t = (fontFamily: string, fontSize: number, lineHeight: number, letterSpacing = 0) =>
  ({ fontFamily, fontSize, lineHeight, letterSpacing });

/** Every text style in the design. The number is the font size. */
export const type = {
  timer60:   t(fonts.light, 60, 69, -1.8),   // running session
  timer58:   t(fonts.light, 58, 64, -1.74),  // New session dial
  timer52:   t(fonts.light, 52, 60, -1.56),  // break
  brand56:   t(fonts.light, 56, 64, -1.68),  // splash name
  number48:  t(fonts.light, 48, 52, -0.96),
  number40:  t(fonts.light, 40, 43, -0.8),   // Today's goal
  title30:   t(fonts.light, 30, 35, -0.6),   // main screen title
  title28:   t(fonts.light, 28, 34, -0.56),  // Session complete
  auth27:    t(fonts.regular, 27, 32, -0.54), // sign-in screens
  title26:   t(fonts.light, 26, 32, -0.52),  // title of a screen you reach from another
  number24:  t(fonts.light, 24, 29, -0.48),  // stat cards
  sheet22:   t(fonts.light, 22, 28, -0.22),  // sheet title
  head21:    t(fonts.light, 21, 27, -0.21),
  chat18:    t(fonts.regular, 18, 23, -0.18), // chat header
  number18:  t(fonts.light, 18, 24),
  head17:    t(fonts.regular, 17, 22),
  body16:    t(fonts.regular, 16, 21),
  body15:    t(fonts.regular, 15, 20),
  strong15:  t(fonts.medium, 15, 20),        // buttons
  body14:    t(fonts.regular, 14, 19),
  strong14:  t(fonts.medium, 14, 19),
  small13:   t(fonts.regular, 13, 18),
  label13:   t(fonts.medium, 13, 18),        // section labels, links, small buttons
  tiny12:    t(fonts.regular, 12, 16),
  tab12:     t(fonts.medium, 12, 15),
} as const;

export type TypeName = keyof typeof type;

export const radius = { card: 20, button: 16, field: 14, tile: 12, dialog: 26, sheet: 28, bar: 24, pill: 999 } as const;
/** Space left and right of every screen. */
export const GUTTER = 20;
/** Room a scroll view leaves at its end for the bottom bar (70 high, 22 above the edge). */
export const TAB_BAR_SPACE = 130;
export const lift = (c: Palette) => `3px 3px 0px ${c.shadow}`;
export const gloss = (c: Palette) => `inset 0px 1px 0px ${c.gloss}`;
