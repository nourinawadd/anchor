// Calendar pieces from the "AI Insights + Study" design: the weekday header,
// day cells (a done day fills its number; a dot under it marks a deadline or
// planned study; today has a blue ring), week / month rows, and the legend.
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { ui } from '../constants/theme';
import { firstOfMonth, lastOfMonth, addDays, parseDay, longDay, weekStartOf, WEEK_START_DAY } from '../utils/dates';

export type DayMarks = { done?: boolean; due?: boolean; plan?: boolean };

// Sunday-first letters, rotated so the week starts on WEEK_START_DAY (Saturday).
const WEEK_LETTERS = Array.from({ length: 7 }, (_, i) => 'SMTWTFS'[(WEEK_START_DAY + i) % 7]);

/** S S M T W T F, Saturday first (utils/dates WEEK_START_DAY), over 7 equal columns. */
export function WeekdayHeader() {
  return (
    <View style={styles.weekHead}>
      {WEEK_LETTERS.map((l, i) => <Text key={i} style={styles.weekHeadText}>{l}</Text>)}
    </View>
  );
}

type CellProps = {
  day: string;
  today: string;
  marks: DayMarks;
  selected?: boolean;
  outside?: boolean;     // not in the month shown: muted number
  disabled?: boolean;
  onPick: (dateStr: string) => void;
};

/**
 * One 46-px day cell: a 30×30 circle with the number and a 5-px dot under it.
 * Done → dark fill, white bold number (no dot). Today → 2-px blue ring with a
 * 2-px gap. Selected → light blue circle (unless done). Dot: deadline wins,
 * else planned, else none.
 */
function DayCell({ day, today, marks, selected, outside, disabled, onPick }: CellProps) {
  const done    = !!marks.done && !disabled;
  const isToday = day === today;
  const dot     = disabled ? null : marks.due ? C.due.mark : marks.plan ? C.plan.mark : null;
  return (
    <TouchableOpacity
      style={styles.cell}
      onPress={() => onPick(day)}
      disabled={disabled}
      accessibilityLabel={longDay(day)}
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
    >
      {/* 38-px ring holder (2-px border + 2-px gap) so the ring never reaches the dot. */}
      <View style={[styles.ring, isToday && styles.ringToday]}>
      <View style={[styles.circle, done ? styles.circleDone : selected && styles.circleSel]}>
        <Text
          style={[
            styles.num,
            done && styles.numDone,
            !done && (outside || disabled) && styles.numMuted,
          ]}
        >
          {parseDay(day).getDate()}
        </Text>
      </View>
      </View>
      <View style={[styles.dot, dot ? { backgroundColor: dot } : null]} />
    </TouchableOpacity>
  );
}

type RowProps = {
  days: string[];                       // 7 days, Saturday first
  today: string;
  selected?: string | null;
  minDate?: string;                     // days before this are disabled
  month?: number;                       // 0–11: days of other months are muted
  marks?: (dateStr: string) => DayMarks;
  onPick: (dateStr: string) => void;
};

/** A row of 7 day cells (the Week view, or one week of the month grid). */
export function DayRow({ days, today, selected, minDate, month, marks, onPick }: RowProps) {
  return (
    <View style={styles.row}>
      {days.map(d => (
        <DayCell
          key={d}
          day={d}
          today={today}
          marks={marks ? marks(d) : {}}
          selected={d === selected}
          outside={month !== undefined && parseDay(d).getMonth() !== month}
          disabled={!!minDate && d < minDate}
          onPick={onPick}
        />
      ))}
    </View>
  );
}

type MonthGridProps = {
  year: number;
  month: number;                 // 0–11
  today: string;                 // YYYY-MM-DD
  selected?: string | null;
  minDate?: string;              // days before this are disabled
  marks?: (dateStr: string) => DayMarks;
  onPick: (dateStr: string) => void;
};

/** Weekday header + the month's 5–6 weeks; neighbouring months' days are muted. */
export function MonthGrid({ year, month, today, selected, minDate, marks, onPick }: MonthGridProps) {
  const last  = lastOfMonth(year, month);
  const weeks: string[][] = [];
  for (let start = weekStartOf(firstOfMonth(year, month)); start <= last; start = addDays(start, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(start, i)));
  }
  return (
    <View>
      <WeekdayHeader />
      {weeks.map(w => (
        <DayRow
          key={w[0]}
          days={w}
          today={today}
          selected={selected}
          minDate={minDate}
          month={month}
          marks={marks}
          onPick={onPick}
        />
      ))}
    </View>
  );
}

const LEGEND: { label: string; bg: string; fg: string }[] = [
  { label: 'Done day',             bg: ui.color.inkStrong,  fg: ui.color.onDark },
  { label: 'Planned',              bg: ui.color.plan.bg,    fg: ui.color.plan.text },
  { label: 'Deadline',             bg: ui.color.due.bg,     fg: ui.color.due.text },
  { label: 'Apple / Google event', bg: ui.color.neutral.bg, fg: ui.color.neutral.text },
];

/** Wrapping row of legend chips, shown under the calendar card. */
export function CalendarLegend() {
  return (
    <View style={styles.legend}>
      {LEGEND.map(l => (
        <View key={l.label} style={[styles.chip, { backgroundColor: l.bg }]}>
          <Text style={[styles.chipText, { color: l.fg }]}>{l.label}</Text>
        </View>
      ))}
    </View>
  );
}

const C = ui.color;

const styles = StyleSheet.create({
  weekHead:     { flexDirection: 'row', paddingTop: ui.space.md, paddingBottom: ui.space.xs },
  weekHeadText: { flex: 1, textAlign: 'center', fontSize: 11, fontWeight: '600', color: C.textMuted },

  row:  { flexDirection: 'row' },
  // 38-px ring holder + 1-px gap + 5-px dot = 44, inside a 46-px cell.
  cell: { flex: 1, height: 46, alignItems: 'center', justifyContent: 'center', gap: 1 },
  // Today: 2-px blue ring with a 2-px white gap (border + inner padding).
  ring: {
    width: 38, height: 38, borderRadius: 19, padding: 2,
    borderWidth: 2, borderColor: 'transparent',
  },
  ringToday: { borderColor: C.plan.mark },
  circle: {
    width: 30, height: 30, borderRadius: 15,
    alignItems: 'center', justifyContent: 'center',
  },
  circleDone: { backgroundColor: C.inkStrong },
  circleSel:  { backgroundColor: C.plan.bg },
  num:      { fontSize: 13, fontWeight: '500', color: C.ink },
  numDone:  { color: C.onDark, fontWeight: '700' },
  numMuted: { color: C.textDisabled },
  dot:      { width: 5, height: 5, borderRadius: 2.5 },

  legend:   { flexDirection: 'row', flexWrap: 'wrap', gap: ui.space.sm },
  chip:     { paddingVertical: 4, paddingHorizontal: 10, borderRadius: ui.radius.pill },
  chipText: { fontSize: 11, fontWeight: '600' },
});
