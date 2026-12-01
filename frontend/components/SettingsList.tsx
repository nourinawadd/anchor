// iOS-style grouped settings: a caps label, a solid white card of rows with
// hairline separators (none after the last), and an optional footnote under
// the card. Used by Settings and Notification settings.
import React from 'react';
import {
  View, Text, TouchableOpacity, Switch, StyleSheet, type StyleProp, type TextStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Card from './Card';
import { ui } from '../constants/theme';
import { hLight, hSelection } from '../utils/haptics';
import { GlassButton } from './Glass';

const C = ui.color;

/** A label (optional), one card, and a footnote (optional). Falsy children are skipped. */
export function SettingsSection({ label, footnote, children }: {
  label?: string; footnote?: string; children: React.ReactNode;
}) {
  const rows = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={[styles.section, !!label && styles.sectionLabelled]}>
      {!!label && <Text style={styles.label}>{label}</Text>}
      <Card flat padding={0} style={styles.card}>
        {rows.map((row, i) => (
          <React.Fragment key={i}>
            {i > 0 && <View style={styles.separator} />}
            {row}
          </React.Fragment>
        ))}
      </Card>
      {!!footnote && <Text style={styles.footnote}>{footnote}</Text>}
    </View>
  );
}

/**
 * One row: label on the left; on the right a muted value and a chevron when
 * it opens something (onPress), or any control (`right`).
 */
export function SettingsRow({ label, labelStyle, value, onPress, right, badge, chevron, accessibilityLabel }: {
  label: string;
  labelStyle?: StyleProp<TextStyle>;
  value?: string;
  onPress?: () => void;
  right?: React.ReactNode;
  badge?: string;            // small "New" chip next to the label
  chevron?: boolean;         // default: shown when the row opens something (onPress, no control)
  accessibilityLabel?: string;
}) {
  const body = (
    <>
      <View style={styles.labelWrap}>
        <Text style={[styles.rowLabel, labelStyle]} numberOfLines={1}>{label}</Text>
        {!!badge && <View style={styles.badge}><Text style={styles.badgeText}>{badge}</Text></View>}
      </View>
      {!!value && <Text style={styles.value} numberOfLines={1}>{value}</Text>}
      {right}
      {(chevron ?? (!!onPress && !right)) && <Ionicons name="chevron-forward" size={16} color={C.textMuted} />}
    </>
  );
  if (!onPress) return <View style={styles.row}>{body}</View>;
  return (
    <TouchableOpacity
      style={styles.row}
      onPress={() => { hSelection(); onPress(); }}
      activeOpacity={0.6}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (value ? `${label}, ${value}` : label)}
    >
      {body}
    </TouchableOpacity>
  );
}

/** A row with a native switch. */
export function SwitchRow({ label, value, onChange, disabled, detail, badge }: {
  label: string; value: boolean; onChange: (v: boolean) => void;
  disabled?: boolean; detail?: string; badge?: string;
}) {
  return (
    <SettingsRow
      label={label}
      value={detail}
      badge={badge}
      right={
        <Switch
          value={value}
          onValueChange={v => { hLight(); onChange(v); }}
          disabled={disabled}
          trackColor={{ false: C.border, true: C.inkStrong }}
          thumbColor={C.onDark}
          accessibilityLabel={label}
        />
      }
    />
  );
}

/** Wrapping chips; the selected one is filled. Used inside the settings sheets. */
export function ChipRow<T extends string | number>({ options, active, onSelect, labelOf }: {
  options: T[]; active: T; onSelect: (v: T) => void; labelOf?: (v: T) => string;
}) {
  return (
    <View style={styles.chips}>
      {options.map(opt => {
        const on = opt === active;
        return (
          <GlassButton
            key={String(opt)}
            style={[styles.chip, on && styles.chipOn]}
            onPress={() => { hSelection(); onSelect(opt); }}
            activeOpacity={0.75}
            accessibilityState={{ selected: on }}
          >
            <Text style={[styles.chipText, on && styles.chipTextOn]}>{labelOf ? labelOf(opt) : String(opt)}</Text>
          </GlassButton>
        );
      })}
    </View>
  );
}

/** Muted line under a sheet's title (the setting's description). */
export function SheetSubtitle({ children }: { children: React.ReactNode }) {
  return <Text style={styles.subtitle}>{children}</Text>;
}

/** A label above a chip row inside a sheet that holds more than one setting. */
export function SheetFieldLabel({ children }: { children: React.ReactNode }) {
  return <Text style={styles.fieldLabel}>{children}</Text>;
}

const styles = StyleSheet.create({
  section:   { gap: ui.space.md },
  sectionLabelled: { marginTop: ui.space.md },   // a little more room above a labelled group
  label:     { ...ui.type.capsLabel, color: C.textMuted, paddingLeft: ui.space.xs },
  card:      { borderRadius: ui.radius.xl, overflow: 'hidden' },
  footnote:  { ...ui.type.caption, color: C.textMuted, paddingHorizontal: ui.space.xs, lineHeight: 17 },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: C.ground, marginLeft: ui.space.xxl },

  row: {
    minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: ui.space.md,
    paddingHorizontal: ui.space.xxl, paddingVertical: ui.space.md,
  },
  labelWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: ui.space.md, minWidth: 0 },
  rowLabel:  { fontSize: 14, fontWeight: '400', color: C.ink, flexShrink: 1 },
  value:     { fontSize: 14, color: C.textMuted, flexShrink: 0 },
  badge:     { paddingHorizontal: 7, paddingVertical: 2, borderRadius: ui.radius.pill, backgroundColor: C.plan.bg },
  badgeText: { fontSize: 11, fontWeight: '600', color: C.plan.text },

  chips:      { flexDirection: 'row', flexWrap: 'wrap', gap: ui.space.md },
  chip: {
    height: 38, paddingHorizontal: ui.space.xxl, borderRadius: ui.radius.pill,
    borderWidth: 1, borderColor: C.border, backgroundColor: C.surface, justifyContent: 'center',
  },
  chipOn:     { backgroundColor: C.inkStrong, borderColor: C.inkStrong },
  chipText:   { ...ui.type.buttonSm, color: C.ink },
  chipTextOn: { color: C.onDark },

  subtitle:   { ...ui.type.bodySm, color: C.textMuted, marginTop: -ui.space.md },
  fieldLabel: { fontSize: 12, fontWeight: '600', color: C.textMuted, marginBottom: -ui.space.sm },
});
