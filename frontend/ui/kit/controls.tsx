// Buttons, chips, inputs, switches. Sizes are the design's.
import React from 'react';
import {
  Pressable, StyleSheet, TextInput, View,
  type StyleProp, type TextInputProps, type ViewStyle,
} from 'react-native';
import { fonts, gloss, lift, radius, type Palette, type SubjectColor } from '../theme';
import { useUI } from '../ThemeProvider';
import { Spinner } from '../motion/Spinner';
import { Icon, type IconName } from './Icon';
import { Txt } from './Txt';

const press = (pressed: boolean, off?: boolean | null) => ({ opacity: off ? 0.45 : pressed ? 0.8 : 1 });
type Kind = 'primary' | 'secondary' | 'dark' | 'coral';
const look = (c: Palette, kind: Kind) => ({
  primary: { bg: c.primary, fg: c.onPrimary }, secondary: { bg: c.solid, fg: c.ink },
  dark: { bg: c.dark, fg: c.onDark }, coral: { bg: c.coral, fg: c.onCoral },
}[kind]);

type ButtonProps = {
  label: string; onPress: () => void; kind?: Kind; icon?: IconName; busy?: boolean; disabled?: boolean;
  /** Words next to the spinner while busy: Making your plan… */
  busyLabel?: string;
  /** 48 for the main button of a screen, 44 for a pair inside a card or the sign-in providers. */
  height?: 48 | 44; accessibilityLabel?: string; style?: StyleProp<ViewStyle>;
};
/** Full width, 1 pt outline, 3 pt offset shadow. */
export function Button({ label, onPress, kind = 'primary', icon, busy, busyLabel, disabled, height = 48, accessibilityLabel, style }: ButtonProps) {
  const c = useUI(), l = look(c, kind);
  return (
    <Pressable
      onPress={onPress} disabled={disabled || busy} accessibilityRole="button" accessibilityLabel={(busy && busyLabel) || (accessibilityLabel ?? label)}
      accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      style={({ pressed }) => [s.button, { height, borderRadius: height === 44 ? radius.field : radius.button, borderColor: c.line, backgroundColor: l.bg, boxShadow: lift(c) }, press(pressed, disabled), style]}
    >
      {busy ? <><Spinner size={20} color={l.fg} />{busyLabel && <Txt t="strong15" style={{ color: l.fg }} numberOfLines={1}>{busyLabel}</Txt>}</> : <>{icon && <Icon name={icon} size={18} color={l.fg} />}<Txt t="strong15" style={{ color: l.fg }} numberOfLines={1}>{label}</Txt></>}
    </Pressable>
  );
}

/** 52 pt, dashed outline, no fill: adds one more to a list. Add a course, Add task. */
export function AddButton({ label, onPress, disabled, corner = radius.card }: { label: string; onPress: () => void; disabled?: boolean; corner?: number }) {
  const c = useUI();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} style={({ pressed }) => [s.add, { borderColor: c.line, borderRadius: corner }, press(pressed, disabled)]}>
      <Icon name="plus" size={18} />
      <Txt t="strong15" numberOfLines={1}>{label}</Txt>
    </Pressable>
  );
}

/** The 34 pt pill inside a row: Start, Try again. Reaches 44 pt with hitSlop. */
export function SmallButton({ label, onPress, kind = 'dark', icon, busy, disabled, accessibilityLabel }: Omit<ButtonProps, 'height' | 'style' | 'busyLabel'>) {
  const c = useUI(), l = look(c, kind);
  return (
    <Pressable
      onPress={onPress} disabled={disabled || busy} hitSlop={5} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label}
      style={({ pressed }) => [s.small, { borderColor: c.line, backgroundColor: l.bg }, press(pressed, disabled)]}
    >
      {busy ? <Spinner size={18} color={l.fg} /> : <>{icon && <Icon name={icon} size={11} color={l.fg} />}<Txt t="label13" style={{ color: l.fg }} numberOfLines={1}>{label}</Txt></>}
    </Pressable>
  );
}

/** Blue words that do something: Open calendar, Forgot password? */
export function LinkButton({ label, onPress, tone = 'link', disabled, accessibilityLabel }: { label: string; onPress: () => void; tone?: 'link' | 'ink' | 'danger'; disabled?: boolean; accessibilityLabel?: string }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={13} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} style={({ pressed }) => press(pressed, disabled)}>
      <Txt t="label13" tone={tone} style={{ textDecorationLine: 'underline' }}>{label}</Txt>
    </Pressable>
  );
}

/** The 44 pt glass circle in a header: back, close, add, settings. `lifted` is the 48 pt one with a shadow: − and + of the dial. */
export function RoundButton({ icon, label, onPress, disabled, lifted }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean; lifted?: boolean }) {
  const c = useUI();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} style={({ pressed }) => [s.round, { borderColor: c.line, backgroundColor: c.glass, boxShadow: gloss(c) }, lifted && { ...s.lifted, backgroundColor: c.solid, boxShadow: lift(c) }, press(pressed, disabled)]}>
      <Icon name={icon} size={20} />
    </Pressable>
  );
}

/** 34 pt circle in a 44 pt target: close a sheet, − and + of a stepper. */
export function SmallRound({ icon, label, onPress, disabled }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean }) {
  const c = useUI();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [s.target, press(pressed, disabled)]}>
      <View style={[s.small34, { borderColor: c.line, backgroundColor: c.solid }]}><Icon name={icon} size={16} /></View>
    </Pressable>
  );
}

/** One choice of a group, 44 pt high. On = dark. */
export function Pick({ label, on, onPress, disabled, style }: { label: string; on: boolean; onPress: () => void; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  const c = useUI();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected: on, disabled: !!disabled }} style={({ pressed }) => [s.pick, { borderColor: c.line, backgroundColor: on ? c.dark : c.solid }, press(pressed, disabled), style]}>
      <Txt t={on ? 'strong14' : 'body14'} tone={on ? 'onDark' : 'ink'} numberOfLines={1}>{label}</Txt>
    </Pressable>
  );
}

/** 34 pt pill. `subject` paints it in the subject's colour; `on` makes it dark; `tall` is the 44 pt one of the Focus Coach. */
export function Chip({ label, on, subject, icon, tall, disabled, onPress }: { label: string; on?: boolean; subject?: SubjectColor; icon?: IconName; tall?: boolean; disabled?: boolean; onPress?: () => void }) {
  const c = useUI();
  const bg = on ? c.dark : subject ? c.subject[subject].tile : c.solid, fg = on ? c.onDark : subject ? '#1C2030' : c.ink;
  return (
    <Pressable onPress={onPress} disabled={!onPress || disabled} hitSlop={tall ? 0 : 5} accessibilityRole={onPress ? 'button' : 'text'} accessibilityState={{ selected: !!on, disabled: !!disabled }} style={({ pressed }) => [s.chip, tall && { height: 44 }, { borderColor: c.line, backgroundColor: bg }, press(pressed, disabled)]}>
      {icon && <Icon name={icon} size={14} weight={2.2} color={fg} />}
      <Txt t="small13" style={{ color: fg }} numberOfLines={1}>{label}</Txt>
    </Pressable>
  );
}

/** 32 pt pill in a 44 pt target: a page of the notes. A long file name is cut in the middle, so the page number stays. */
export function PageChip({ label, onPress, accessibilityLabel }: { label: string; onPress: () => void; accessibilityLabel?: string }) {
  const c = useUI();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} style={({ pressed }) => [s.pageTarget, press(pressed)]}>
      <View style={[s.page, { borderColor: c.line, backgroundColor: c.solid }]}>
        <Icon name="file" size={14} weight={1.6} />
        <Txt t="small13" numberOfLines={1} ellipsizeMode="middle" style={{ flexShrink: 1 }}>{label}</Txt>
      </View>
    </Pressable>
  );
}

/** 44 pt pill of a subject on New session. Chosen: filled with its colour, with a check. Otherwise glass, with a dot. */
export function SubjectPill({ label, color, on, onPress }: { label: string; color: SubjectColor; on: boolean; onPress: () => void }) {
  const c = useUI(), tile = c.subject[color].tile, fg = on ? '#1C2030' : c.ink;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} style={({ pressed }) => [s.subject, { borderColor: c.line, backgroundColor: on ? tile : c.glass }, press(pressed)]}>
      {on ? <Icon name="check" size={16} weight={2.2} color={fg} /> : <View style={[s.dot, { borderColor: c.line, backgroundColor: tile }]} />}
      <Txt t={on ? 'strong15' : 'body15'} style={{ color: fg, flexShrink: 1 }} numberOfLines={1}>{label}</Txt>
    </Pressable>
  );
}

/** Tabs in one frame: Day / Week / Month, Materials / Quizzes / Plan. */
export function Segmented<T extends string>({ items, value, onChange }: { items: { id: T; label: string; accessibilityLabel?: string }[]; value: T; onChange: (id: T) => void }) {
  const c = useUI();
  return (
    <View style={[s.seg, { borderColor: c.line, backgroundColor: c.glass }]} accessibilityRole="tablist">
      {items.map(i => {
        const on = i.id === value;
        return (
          <Pressable key={i.id} onPress={() => onChange(i.id)} accessibilityRole="tab" accessibilityLabel={i.accessibilityLabel ?? i.label} accessibilityState={{ selected: on }} style={[s.segItem, on && { backgroundColor: c.dark }]}>
            <Txt t={on ? 'strong14' : 'body14'} tone={on ? 'onDark' : 'ink'} numberOfLines={1}>{i.label}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean }) {
  const c = useUI();
  return (
    <Pressable onPress={() => onChange(!on)} disabled={disabled} accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: on, disabled: !!disabled }} style={[s.switchTarget, press(false, disabled)]}>
      <View style={[s.switch, { borderColor: c.line, backgroundColor: on ? c.primary : c.solid, justifyContent: on ? 'flex-end' : 'flex-start' }]}>
        <View style={[s.knob, { borderColor: c.night && on ? '#1C2030' : c.line, backgroundColor: c.night ? (on ? '#1C2030' : c.line) : '#FFFFFF' }]} />
      </View>
    </Pressable>
  );
}

type FieldProps = TextInputProps & { label?: string; error?: boolean; tall?: number };
/** Label over a 46 pt input. `tall` makes it a text area of that height. */
export const Field = React.forwardRef<TextInput, FieldProps>(function Field({ label, error, tall, style, onFocus, onBlur, ...rest }, ref) {
  const c = useUI();
  const [on, setOn] = React.useState(false);
  return (
    <View style={{ gap: 6 }}>
      {label && <Txt t="label13">{label}</Txt>}
      <TextInput
        ref={ref} accessibilityLabel={label} placeholderTextColor={c.night ? 'rgba(237,240,247,0.78)' : 'rgba(28,32,48,0.78)'} maxFontSizeMultiplier={1.3}
        keyboardAppearance={c.night ? 'dark' : 'light'} selectionColor={c.primary} multiline={!!tall}
        onFocus={e => { setOn(true); onFocus?.(e); }} onBlur={e => { setOn(false); onBlur?.(e); }}
        {...rest}
        style={[
          s.input, { borderColor: error ? c.danger : c.line, backgroundColor: c.solid, color: c.ink },
          tall ? { height: tall, paddingVertical: 12, lineHeight: 21, textAlignVertical: 'top' } : null,
          on && { boxShadow: `0px 0px 0px 3px ${c.focusRing}` }, style,
        ]}
      />
    </View>
  );
});

/** Bottom of a chat: a round input and the send button. */
export const Composer = React.forwardRef<TextInput, TextInputProps & { onSend: () => void; canSend: boolean }>(function Composer({ onSend, canSend, style, ...rest }, ref) {
  const c = useUI();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
      <TextInput ref={ref} accessibilityLabel={rest.placeholder} placeholderTextColor={c.night ? 'rgba(237,240,247,0.78)' : 'rgba(28,32,48,0.78)'} keyboardAppearance={c.night ? 'dark' : 'light'} maxFontSizeMultiplier={1.3} {...rest}
        style={[s.input, { flex: 1, minHeight: 48, height: undefined, maxHeight: 120, borderRadius: 24, paddingHorizontal: 16, paddingVertical: 13, borderColor: c.line, backgroundColor: c.solid, color: c.ink }, style]} />
      <Pressable onPress={onSend} disabled={!canSend} accessibilityRole="button" accessibilityLabel="Send" style={({ pressed }) => [s.send, { borderColor: c.line, backgroundColor: c.primary, boxShadow: lift(c) }, press(pressed, !canSend)]}>
        <Icon name="send" size={20} weight={2} color={c.onPrimary} />
      </Pressable>
    </View>
  );
});

const s = StyleSheet.create({
  button: { borderWidth: 1, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  add: { height: 52, borderWidth: 1, borderStyle: 'dashed', paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  small: { height: 34, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  round: { width: 44, height: 44, borderWidth: 1, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  lifted: { width: 48, height: 48, borderRadius: 24 },
  target: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  small34: { width: 34, height: 34, borderWidth: 1, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  pick: { height: 44, borderWidth: 1, borderRadius: 14, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  chip: { height: 34, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6 },
  pageTarget: { height: 44, maxWidth: '100%', alignSelf: 'flex-start', justifyContent: 'center' },
  page: { height: 32, borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  subject: { height: 44, maxWidth: '100%', borderWidth: 1, borderRadius: 999, paddingLeft: 14, paddingRight: 16, flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 10, height: 10, borderWidth: 1, borderRadius: 5 },
  seg: { flexDirection: 'row', gap: 4, padding: 3, borderWidth: 1, borderRadius: 16 },
  segItem: { flex: 1, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  switchTarget: { width: 50, height: 44, justifyContent: 'center' },
  switch: { width: 50, height: 30, borderWidth: 1, borderRadius: 15, padding: 3, flexDirection: 'row', alignItems: 'center' },
  knob: { width: 22, height: 22, borderWidth: 1, borderRadius: 11 },
  input: { height: 46, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, fontFamily: fonts.regular, fontSize: 15 },
  send: { width: 48, height: 48, borderWidth: 1, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});
