// Cards, rows, headers, sheets and the bottom bar. Sizes are the design's.
import React from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View, type AccessibilityProps, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { fonts, gloss, GUTTER, lift, radius, type BadgeColor, type SubjectColor } from '../theme';
import { useUI } from '../ThemeProvider';
import { RoundButton, SmallRound } from './controls';
import { Icon, type IconName } from './Icon';
import { Txt } from './Txt';

/** Glass card. Children go edge to edge (rows, water); give text its own padding. */
export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useUI();
  return <View style={[s.card, { borderColor: c.line, backgroundColor: c.glass, boxShadow: gloss(c) }, style]}>{children}</View>;
}

/** 13 pt label over a card, with an optional link at the right. */
export function Section({ title, end, foot, gap = 8, children }: { title?: string; end?: React.ReactNode; foot?: string; gap?: number; children: React.ReactNode }) {
  return (
    <View style={{ gap }}>
      {title && <View style={s.sectionHead}><Txt t="label13" accessibilityRole="header" style={{ flex: 1 }}>{title}</Txt>{end}</View>}
      {children}
      {foot && <Txt t="tiny12" tone="muted" style={{ paddingHorizontal: 4 }}>{foot}</Txt>}
    </View>
  );
}

type RowProps = Pick<AccessibilityProps, 'accessibilityActions' | 'onAccessibilityAction'> & {
  title: string; detail?: string; icon?: IconName; lead?: React.ReactNode; end?: React.ReactNode; first?: boolean;
  /** Under the detail: a Tag, when there is no room for it at the end. */
  under?: React.ReactNode;
  onPress?: () => void; onLongPress?: () => void; tone?: 'ink' | 'danger'; accessibilityLabel?: string; accessibilityHint?: string;
};
/**
 * A 56 pt row in a card: something on a list. The first row has no line above it.
 * A row that does nothing itself isn't one VoiceOver element, so the button in its `end` can be reached.
 */
export function Row({ title, detail, icon, lead, end, under, first, onPress, onLongPress, tone = 'ink', accessibilityLabel, accessibilityHint, accessibilityActions, onAccessibilityAction }: RowProps) {
  const c = useUI(), touch = !!(onPress || onLongPress);
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} disabled={!touch} accessible={touch || !!accessibilityLabel} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={accessibilityLabel} accessibilityHint={accessibilityHint} accessibilityActions={accessibilityActions} onAccessibilityAction={onAccessibilityAction} style={({ pressed }) => [s.row, !first && { borderTopWidth: 1, borderTopColor: c.hair }, pressed && { opacity: 0.7 }]}>
      {lead ?? (icon && <View style={s.mark}><Icon name={icon} size={20} weight={1.6} /></View>)}
      <View style={s.grow}>
        <Txt t="body15" tone={tone} numberOfLines={1}>{title}</Txt>
        {!!detail && <Txt t="small13" tone="muted" numberOfLines={2}>{detail}</Txt>}
        {under && <View style={s.under}>{under}</View>}
      </View>
      {end}
    </Pressable>
  );
}

/**
 * A 50 pt settings row: label, value, arrow. `tall` is the 52 pt one on New session, or 56 for My memory.
 * Like Row: without onPress it isn't one VoiceOver element, so a switch or button in its `end` can be reached.
 */
export function SettingRow({ label, labelStyle, value, small, smallTone = 'muted', icon, end, first, tall, onPress, tone = 'ink', accessibilityLabel }: { label: string; labelStyle?: StyleProp<TextStyle>; value?: string; small?: string; smallTone?: 'muted' | 'danger'; icon?: IconName; end?: React.ReactNode; first?: boolean; tall?: boolean | 56; onPress?: () => void; tone?: 'ink' | 'danger'; accessibilityLabel?: string }) {
  const c = useUI();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessible={!!onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={accessibilityLabel} style={({ pressed }) => [s.setting, !!tall && { minHeight: tall === 56 ? 56 : 52 }, !!icon && { gap: 12 }, !first && { borderTopWidth: 1, borderTopColor: c.hair }, pressed && { opacity: 0.7 }]}>
      {icon && <Icon name={icon} size={18} weight={1.6} />}
      <View style={s.grow}><Txt t="body15" tone={tone} style={labelStyle}>{label}</Txt>{!!small && <Txt t="tiny12" tone={smallTone}>{small}</Txt>}</View>
      {!!value && <Txt t="body14" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>{value}</Txt>}
      {end ?? (onPress && <Icon name="next" size={16} />)}
    </Pressable>
  );
}

/** A 52 pt row with − value +. */
export function StepperRow({ label, value, small, onLess, onMore, canLess = true, canMore = true, first }: { label: string; value: string; small?: string; onLess: () => void; onMore: () => void; canLess?: boolean; canMore?: boolean; first?: boolean }) {
  const c = useUI();
  return (
    <View style={[s.stepper, !first && { borderTopWidth: 1, borderTopColor: c.hair }]}>
      <View style={{ flex: 1 }}><Txt t="body15">{label}</Txt>{!!small && <Txt t="tiny12" tone="muted">{small}</Txt>}</View>
      <SmallRound icon="minus" label={`Less: ${label}`} onPress={onLess} disabled={!canLess} />
      <Txt t="body14" center style={{ minWidth: 62 }}>{value}</Txt>
      <SmallRound icon="plus" label={`More: ${label}`} onPress={onMore} disabled={!canMore} />
    </View>
  );
}

/** A subject's letter in its colour. 38 in lists, 40 in a header. */
export function LetterTile({ letter, color, size = 38 }: { letter: string; color: SubjectColor; size?: number }) {
  const c = useUI();
  return <View style={[s.tile, { width: size, height: size, borderColor: c.line, backgroundColor: c.subject[color].tile }]} accessibilityElementsHidden><Txt t="head17" allowFontScaling={false} style={{ color: '#1C2030', fontSize: size < 40 ? 17 : 18 }}>{letter.charAt(0).toUpperCase()}</Txt></View>;
}

/** 24 pt label: Quiz, Google, In progress. In a column, give its parent alignItems: 'flex-start'. */
export function Tag({ label, icon, color, accessibilityLabel }: { label: string; icon?: IconName; color?: BadgeColor; accessibilityLabel?: string }) {
  const c = useUI(), fg = color ? c.badge[color].fg : c.ink;
  return (
    <View accessible accessibilityLabel={accessibilityLabel ?? label} style={[s.tag, { borderColor: color ? c.hair : c.line, backgroundColor: color ? c.badge[color].bg : c.solid }]}>
      {icon && <Icon name={icon} size={13} color={fg} />}
      <Txt t="tiny12" style={{ color: fg }} numberOfLines={1}>{label}</Txt>
    </View>
  );
}

/** A message in a frame: a tip, a warning (coral), the coach's words (sea). */
export function Note({ icon, children, tone }: { icon: IconName; children: React.ReactNode; tone?: 'coral' | 'sea' }) {
  const c = useUI();
  return (
    <View style={[s.note, { borderColor: c.line, backgroundColor: tone ? c.badge[tone].bg : c.glass }]}>
      <View style={{ paddingTop: 1 }}><Icon name={icon} size={18} weight={1.6} /></View>
      <View style={{ flex: 1 }}>{typeof children === 'string' ? <Txt t="body14">{children}</Txt> : children}</View>
    </View>
  );
}

/** A bar that fills with water. 14 high; 10 in tight rows. */
export function ProgressBar({ value, height = 14, label }: { value: number; height?: number; label: string }) {
  const c = useUI(), pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: pct }} style={{ height, borderWidth: 1, borderColor: c.line, borderRadius: 999, backgroundColor: c.solid, overflow: 'hidden' }}>
      {pct > 0 && <View style={{ width: `${pct}%`, height: '100%', borderRightWidth: pct < 100 ? 1 : 0, borderColor: c.line, backgroundColor: c.water }} />}
    </View>
  );
}

/** Shown, muted, for a number there is no data for. */
export const NONE = '—';

/**
 * A row that opens something, with an icon or a sticker and an optional number.
 * 52 pt with an icon; 54 pt with a 40 pt sticker.
 */
export function LinkRow({ title, value, icon, sticker, first, onPress }: { title: string; value?: string; icon?: IconName; sticker?: React.ReactNode; first?: boolean; onPress: () => void }) {
  const c = useUI();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={value === undefined ? title : `${title}: ${value === NONE ? 'no data yet' : value}`} style={({ pressed }) => [s.link, !!sticker && s.linkSticker, !first && { borderTopWidth: 1, borderTopColor: c.hair }, pressed && { opacity: 0.7 }]}>
      {sticker ? <View style={s.sticker40}>{sticker}</View> : icon && <View style={s.mark}><Icon name={icon} size={20} weight={1.6} /></View>}
      <Txt t="body15" numberOfLines={1} style={{ flex: 1 }}>{title}</Txt>
      {value !== undefined && <Txt t="number18" tone={value === NONE ? 'muted' : 'ink'}>{value}</Txt>}
      <Icon name="next" size={16} />
    </Pressable>
  );
}

type Stat = { value: string; label: string };
/** Two or three numbers side by side in one card. `more` is a second line of them. */
export function Stats({ items, more }: { items: Stat[]; more?: Stat[] }) {
  const c = useUI();
  const line = (list: Stat[], under?: boolean) => (
    <View style={[{ flexDirection: 'row' }, under && { borderTopWidth: 1, borderTopColor: c.hair }]}>
      {list.map((i, n) => (
        <View key={i.label} style={[s.stat, n > 0 && { borderLeftWidth: 1, borderLeftColor: c.hair }]} accessible accessibilityLabel={`${i.label}: ${i.value === NONE ? 'no data yet' : i.value}`}>
          <Txt t="number24" tone={i.value === NONE ? 'muted' : 'ink'} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{i.value}</Txt>
          <Txt t="tiny12" tone="muted" center>{i.label}</Txt>
        </View>
      ))}
    </View>
  );
  return <Card>{line(items)}{!!more?.length && line(more, true)}</Card>;
}

/** Chat bubbles. Yours: water, right. Theirs: glass, left. */
export function Bubble({ mine, children }: { mine?: boolean; children: React.ReactNode }) {
  const c = useUI();
  return <View style={[mine ? s.mine : s.theirs, { borderColor: c.line, backgroundColor: mine ? c.water : c.glass }]}>{typeof children === 'string' ? <Txt t="body15" style={mine ? null : { lineHeight: 21 }}>{children}</Txt> : children}</View>;
}

/** Header of one of the five tabs. `top` is the safe area's top inset: the design is drawn for 47. `onBack` only when another screen opened this one. `center`: the button at the right is level with the title. */
export function TabHeader({ title, small, right, onBack, center, top }: { title: string; small?: string; right?: React.ReactNode; onBack?: () => void; center?: boolean; top: number }) {
  return (
    <View style={{ paddingTop: top + 13, paddingHorizontal: GUTTER, flexDirection: 'row', alignItems: center ? 'center' : 'flex-end', gap: 12 }}>
      {onBack && <RoundButton icon="back" label="Back" onPress={onBack} />}
      <View style={{ flex: 1 }}>{!!small && <Txt t="body14" tone="muted" style={{ lineHeight: 20 }}>{small}</Txt>}<Txt t="title30" accessibilityRole="header">{title}</Txt></View>
      {right}
    </View>
  );
}

/** Header of a screen you reach from another: round back button, then the title under it. `inline` puts the title next to the button; `big` is for a screen with the bottom bar. */
export function SubHeader({ title, small, right, onBack, icon = 'back', label = 'Back', inline, big, top }: { title: string; small?: string; right?: React.ReactNode; onBack: () => void; icon?: IconName; label?: string; inline?: boolean; big?: boolean; top: number }) {
  const name = <Txt t={big ? 'title30' : 'title26'} accessibilityRole="header" numberOfLines={inline ? 1 : 2} style={inline && { flex: 1 }}>{title}</Txt>;
  return (
    <View style={{ paddingTop: top + 9, paddingHorizontal: GUTTER }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: inline ? 12 : 8, minHeight: 44 }}><RoundButton icon={icon} label={label} onPress={onBack} />{inline ? name : <View style={{ flex: 1 }} />}{right}</View>
      {!inline && <View style={{ paddingTop: 12 }}>{!!small && <Txt t="body14" tone="muted" style={{ lineHeight: 20 }}>{small}</Txt>}{name}</View>}
    </View>
  );
}

/** The frame of a bottom sheet: colours, outline, top corners. At most 640 wide, centred. */
export function useSheetFrame(): ViewStyle {
  const c = useUI();
  const wide = useWindowDimensions().width > 640;
  return { ...s.sheet, borderColor: c.line, backgroundColor: c.sheet, ...(wide && { width: 640, marginHorizontal: 0, alignSelf: 'center' }) };
}

/** The top of a sheet: handle, title, close. `handle` takes the drag handlers; `children` go under the title. */
export function SheetHead({ title, onClose, closeLabel = 'Close', handle, children }: { title?: string; onClose: () => void; closeLabel?: string; handle?: object; children?: React.ReactNode }) {
  const c = useUI();
  return (
    <View style={s.sheetTop} {...handle}>
      <View style={[s.handle, { backgroundColor: c.hair }]} />
      <View style={s.sheetHead}><Txt t="sheet22" accessibilityRole="header" style={{ flex: 1 }}>{title}</Txt><SmallRound icon="x" label={closeLabel} onPress={onClose} /></View>
      {children}
    </View>
  );
}

/** Around the content of a sheet. `bottom` is the safe area's bottom inset. */
export const sheetBody = (bottom: number): ViewStyle => ({ gap: 16, paddingTop: 8, paddingHorizontal: GUTTER, paddingBottom: Math.max(34, bottom + 12) });

/** A whole bottom sheet that doesn't move. The sliding, dragging and keyboard are in components/BottomSheet.tsx. */
export function SheetSurface({ title, onClose, bottom, handle, children }: { title?: string; onClose: () => void; bottom: number; handle?: object; children: React.ReactNode }) {
  return (
    <View style={useSheetFrame()}>
      <SheetHead title={title} onClose={onClose} handle={handle} />
      <View style={sheetBody(bottom)}>{children}</View>
    </View>
  );
}

/** Centred question with two buttons: delete a course, delete the account. Put it in a Modal over the scrim. */
export function DialogSurface({ children }: { children: React.ReactNode }) {
  const c = useUI();
  return <View style={[s.dialog, { borderColor: c.line, backgroundColor: c.sheet }]} accessibilityViewIsModal>{children}</View>;
}

export type TabId = 'home' | 'calendar' | 'start' | 'study' | 'profile';
const TABS: { id: TabId; label: string; icon: IconName }[] = [
  { id: 'home', label: 'Home', icon: 'home' }, { id: 'calendar', label: 'Calendar', icon: 'cal' }, { id: 'start', label: 'Start', icon: 'anchor' },
  { id: 'study', label: 'Study', icon: 'book' }, { id: 'profile', label: 'Profile', icon: 'user' },
];
/** 70 pt bar, 12 from the sides, 22 from the bottom edge (on an iPad: 576 wide, centred). Start is the raised blue button. */
export function TabBar({ active, onPress, bottom }: { active: TabId | null; onPress: (id: TabId) => void; bottom: number }) {
  const c = useUI();
  const side = Math.max(12, (useWindowDimensions().width - 576) / 2);
  return (
    <View style={[s.barPlace, { left: side, right: side, bottom: Math.max(12, bottom - 12) }]} accessibilityRole="tablist" pointerEvents="box-none">
      <View style={[s.bar, { borderColor: c.line, backgroundColor: Platform.OS === 'ios' ? 'transparent' : c.bar }]}>
        {Platform.OS === 'ios' && <BlurView intensity={40} tint={c.night ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: c.bar, boxShadow: gloss(c) }]} />
      </View>
      <View style={s.barRow}>
        {TABS.map(t => {
          const on = t.id === active, start = t.id === 'start';
          return (
            <Pressable key={t.id} onPress={() => onPress(t.id)} accessibilityRole={start ? 'button' : 'tab'} accessibilityLabel={start ? 'Start a session' : t.label} accessibilityState={{ selected: on }} style={[s.tab, start && { marginTop: -30 }]}>
              {start
                ? <View style={[s.start, { borderColor: c.line, backgroundColor: c.primary, boxShadow: lift(c) }]}><Icon name="anchor" size={32} color={c.onPrimary} /></View>
                : <View style={[s.pill, on ? { borderColor: c.line, backgroundColor: c.water } : { borderColor: 'transparent' }]}><Icon name={t.icon} size={20} weight={1.7} color={on ? c.ink : c.muted} /></View>}
              <Txt t="tab12" allowFontScaling={false} tone={on || start ? 'ink' : 'muted'} style={!on && !start && { fontFamily: fonts.regular }}>{t.label}</Txt>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8, paddingHorizontal: 16 },
  setting: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingVertical: 4, paddingHorizontal: 16 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 52, paddingVertical: 2, paddingLeft: 16, paddingRight: 8 },
  under: { flexDirection: 'row', marginTop: 4 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 4, paddingHorizontal: 16 },
  linkSticker: { minHeight: 54, paddingVertical: 3, paddingLeft: 12 }, sticker40: { width: 40, height: 40 },
  mark: { width: 24, alignItems: 'center' }, grow: { flex: 1, minWidth: 0 },
  tile: { borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 24, paddingHorizontal: 9, borderWidth: 1, borderRadius: 999 },
  note: { flexDirection: 'row', gap: 10, paddingVertical: 12, paddingHorizontal: 14, borderWidth: 1, borderRadius: 16 },
  stat: { flex: 1, paddingTop: 11, paddingBottom: 10, paddingHorizontal: 6, alignItems: 'center' },
  mine: { alignSelf: 'flex-end', maxWidth: 270, paddingVertical: 10, paddingHorizontal: 14, borderWidth: 1, borderRadius: 18, borderBottomRightRadius: 6 },
  theirs: { alignSelf: 'stretch', marginRight: 24, paddingVertical: 12, paddingHorizontal: 14, borderWidth: 1, borderRadius: 18, borderBottomLeftRadius: 6, gap: 10 },
  sheet: { marginHorizontal: -1, marginBottom: -1, borderWidth: 1, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet },
  sheetTop: { paddingTop: 10, paddingHorizontal: GUTTER },
  handle: { alignSelf: 'center', width: 40, height: 4, marginBottom: 10, borderRadius: 2 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', minHeight: 44, marginRight: -6 },
  dialog: { marginHorizontal: 28, paddingTop: 24, paddingHorizontal: 20, paddingBottom: 20, borderWidth: 1, borderRadius: 26, gap: 14 },
  barPlace: { position: 'absolute', height: 70 },
  bar: { ...StyleSheet.absoluteFillObject, borderWidth: 1, borderRadius: 24, overflow: 'hidden' },
  barRow: { flexDirection: 'row', height: 70, paddingTop: 11, paddingHorizontal: 7 },
  tab: { flex: 1, alignItems: 'center', gap: 3 },
  pill: { width: 52, height: 30, borderWidth: 1, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  start: { width: 60, height: 60, borderWidth: 1, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
});
