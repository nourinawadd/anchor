// Grouped settings: a label, a card of rows with lines between them, and an
// optional footnote under the card. Used by Settings and the screens it opens.
import React, { createContext, useContext } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';
import { Card, Icon, Pick, Section, SettingRow, Switch, Tag, Txt } from '../ui';
import { hLight, hSelection } from '../utils/haptics';

// The first row of a card has no line above it. A row outside a SettingsSection is alone in its card.
const First = createContext(true);

/** A label (optional), one card, and a footnote (optional). Falsy children are skipped. */
export function SettingsSection({ label, footnote, children }: {
  label?: string; footnote?: string; children: React.ReactNode;
}) {
  const rows = React.Children.toArray(children).filter(Boolean);
  return (
    <Section title={label} foot={footnote}>
      <Card>
        {rows.map((row, i) => <First.Provider key={i} value={i === 0}>{row}</First.Provider>)}
      </Card>
    </Section>
  );
}

/**
 * One row: label on the left; on the right a muted value and an arrow when
 * it opens something (onPress), or any control (`right`).
 */
export function SettingsRow({ label, labelStyle, value, onPress, right, badge, chevron, accessibilityLabel }: {
  label: string;
  labelStyle?: StyleProp<TextStyle>;
  value?: string;
  onPress?: () => void;
  right?: React.ReactNode;
  badge?: string;            // small "New" tag before the control
  chevron?: boolean;         // default: shown when the row opens something (onPress, no control)
  accessibilityLabel?: string;
}) {
  const first = useContext(First);
  const arrow = chevron ?? (!!onPress && !right);
  return (
    <SettingRow
      first={first}
      label={label}
      labelStyle={labelStyle}
      value={value}
      onPress={onPress && (() => { hSelection(); onPress(); })}
      accessibilityLabel={onPress && (accessibilityLabel ?? (value ? `${label}, ${value}` : label))}
      end={<>{!!badge && <Tag label={badge} color="sea" />}{right}{arrow && <Icon name="next" size={16} />}</>}
    />
  );
}

/** A row with a switch. `detail` is the small line under the label. */
export function SwitchRow({ label, value, onChange, disabled, detail, badge }: {
  label: string; value: boolean; onChange: (v: boolean) => void;
  disabled?: boolean; detail?: string; badge?: string;
}) {
  return (
    <SettingRow
      first={useContext(First)}
      label={label}
      small={detail}
      end={<>
        {!!badge && <Tag label={badge} color="sea" />}
        <Switch on={value} onChange={v => { hLight(); onChange(v); }} label={label} disabled={disabled} />
      </>}
    />
  );
}

/** Equal columns of choices; the selected one is dark. Used inside the settings sheets. */
export function ChipRow<T extends string | number>({ options, active, onSelect, labelOf, columns = 3 }: {
  options: T[]; active: T; onSelect: (v: T) => void; labelOf?: (v: T) => string; columns?: number;
}) {
  const lines: T[][] = [];
  for (let i = 0; i < options.length; i += columns) lines.push(options.slice(i, i + columns));
  return (
    <View style={styles.grid}>
      {lines.map((line, i) => (
        <View key={i} style={styles.line}>
          {line.map(opt => (
            <Pick
              key={String(opt)}
              label={labelOf ? labelOf(opt) : String(opt)}
              on={opt === active}
              onPress={() => { hSelection(); onSelect(opt); }}
              style={styles.cell}
            />
          ))}
          {/* Keeps the last line's columns as wide as the others. */}
          {Array.from({ length: columns - line.length }, (_, n) => <View key={`empty-${n}`} style={styles.gap} />)}
        </View>
      ))}
    </View>
  );
}

/** Muted lines under a sheet's title (the setting's description). */
export function SheetSubtitle({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Txt t="body14" tone="muted" style={[styles.subtitle, style]}>{children}</Txt>;
}

/** A label above the choices inside a sheet that holds more than one setting. */
export function SheetFieldLabel({ children }: { children: React.ReactNode }) {
  return <Txt t="label13" style={styles.fieldLabel}>{children}</Txt>;
}

const styles = StyleSheet.create({
  grid:       { gap: 8 },
  line:       { flexDirection: 'row', gap: 8 },
  cell:       { flex: 1, paddingHorizontal: 4 },
  gap:        { flex: 1 },
  // The sheet leaves 16 between its parts.
  subtitle:   { lineHeight: 20, marginTop: -10 },
  fieldLabel: { marginBottom: -8 },
});
