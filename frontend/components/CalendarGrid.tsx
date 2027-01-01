// The calendar's pieces: the weekday letters, day cells (a glass that fills up
// with that day's focus, and a dot under it for a deadline or planned study),
// week / month rows, and the legend.
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { DayDrop, SmallRound, Txt, useUI } from '../ui';
import { firstOfMonth, lastOfMonth, addDays, monthLabel, parseDay, longDay, weekStartOf, WEEK_START_DAY } from '../utils/dates';

export type DayMarks = { due?: boolean; plan?: boolean };

// Sunday-first letters, rotated so the week starts on WEEK_START_DAY (Saturday).
const WEEK_LETTERS = Array.from({ length: 7 }, (_, i) => 'SMTWTFS'[(WEEK_START_DAY + i) % 7]);

/** S S M T W T F, Saturday first (utils/dates WEEK_START_DAY), over 7 equal columns. */
export function WeekdayHeader() {
  return (
    <View style={styles.row}>
      {WEEK_LETTERS.map((l, i) => (
        <Txt key={i} t="tiny12" tone="muted" center allowFontScaling={false} style={styles.letter}>{l}</Txt>
      ))}
    </View>
  );
}

type CellProps = {
  day: string;
  isToday: boolean;
  goal: number | null;   // percent of the daily goal; null = number only
  ring: boolean;
  due?: boolean;
  plan?: boolean;
  selected: boolean;
  outside: boolean;      // not in the month shown: muted number only
  disabled: boolean;
  onPick: (dateStr: string) => void;
};

/**
 * One day: DayDrop with a 6-pt dot under it. Dot: deadline wins, else planned,
 * else none. Memoised: a month is up to 42 of these.
 */
const DayCell = React.memo(function DayCell({ day, isToday, goal, ring, due, plan, selected, outside, disabled, onPick }: CellProps) {
  const c = useUI();
  const dot = disabled || outside ? undefined : due ? c.dotDue : plan ? c.primary : undefined;
  return (
    <Pressable
      style={styles.cell}
      onPress={() => onPick(day)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${longDay(day)}${goal === null ? '' : `, ${goal}% of goal`}`}
      accessibilityState={{ selected, disabled }}
    >
      <DayDrop
        size={DAY}
        day={parseDay(day).getDate()}
        goal={goal}
        today={isToday && !outside}
        ring={ring}
        selected={selected}
        outside={outside || disabled}
      />
      <View style={[styles.dot, dot ? { backgroundColor: dot } : null]} />
    </Pressable>
  );
});

type SharedProps = {
  today: string;                        // YYYY-MM-DD
  selected?: string | null;
  minDate?: string;                     // days before this are disabled
  marks?: (dateStr: string) => DayMarks;
  /** Percent of the daily goal reached that day; null = number only. Leave out for a grid without water. */
  goal?: (dateStr: string) => number | null;
  onPick: (dateStr: string) => void;
};

type RowProps = SharedProps & {
  days: string[];                       // 7 days, Saturday first
  month?: number;                       // 0–11: days of other months are muted
};

/** A row of 7 day cells (the Week view, or one week of the month grid). */
export function DayRow({ days, today, selected, minDate, month, marks, goal, onPick }: RowProps) {
  return (
    <View style={styles.row}>
      {days.map(d => {
        const outside = month !== undefined && parseDay(d).getMonth() !== month;
        const m = marks?.(d);
        return (
          <DayCell
            key={d}
            day={d}
            isToday={d === today}
            goal={outside || !goal ? null : goal(d)}
            ring={!!goal}
            due={m?.due}
            plan={m?.plan}
            selected={d === selected}
            outside={outside}
            disabled={!!minDate && d < minDate}
            onPick={onPick}
          />
        );
      })}
    </View>
  );
}

type MonthGridProps = SharedProps & {
  year: number;
  month: number;                 // 0–11
};

/** The month's 4–6 weeks, each 7 days from Saturday. */
export function monthWeeks(year: number, month: number): string[][] {
  const last = lastOfMonth(year, month);
  const weeks: string[][] = [];
  for (let start = weekStartOf(firstOfMonth(year, month)); start <= last; start = addDays(start, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(start, i)));
  }
  return weeks;
}

/** Height of this many DayRows with the grid's gap between them. */
export const weeksHeight = (n: number) => n * CELL_H + (n - 1) * WEEK_GAP;

/** Weekday header + the month's 4–6 weeks; neighbouring months' days are muted. */
export function MonthGrid({ year, month, ...rest }: MonthGridProps) {
  return (
    <View style={styles.grid}>
      <WeekdayHeader />
      {monthWeeks(year, month).map(w => <DayRow key={w[0]} days={w} month={month} {...rest} />)}
    </View>
  );
}

export type MonthView = { y: number; m: number };   // m: 0–11
/** The month a day is in. */
export const monthOf = (dateStr: string): MonthView => { const d = parseDay(dateStr); return { y: d.getFullYear(), m: d.getMonth() }; };

/** Pick a day, today or later, in a sheet: the month with an arrow on each side, and its grid. */
export function MonthPicker({ view, onView, today, selected, marks, onPick }: {
  view: MonthView; onView: (view: MonthView) => void;
  today: string; selected: string; marks?: (dateStr: string) => DayMarks; onPick: (dateStr: string) => void;
}) {
  const first = monthOf(today);   // months before it have nothing to pick
  const shift = (n: number) => onView(monthOf(firstOfMonth(view.y, view.m + n)));
  return (
    <View style={styles.picker}>
      <View style={styles.pickerNav}>
        <SmallRound icon="back" label="Previous month" onPress={() => shift(-1)} disabled={view.y === first.y && view.m === first.m} />
        <Txt t="body15" center style={styles.letter}>{monthLabel(view.y, view.m)}</Txt>
        <SmallRound icon="next" label="Next month" onPress={() => shift(1)} />
      </View>
      <MonthGrid year={view.y} month={view.m} today={today} selected={selected} minDate={today} marks={marks} onPick={onPick} />
    </View>
  );
}

/** What the water and the dots mean, shown under the calendar card. */
export function CalendarLegend() {
  const c = useUI();
  return (
    <View style={styles.legend}>
      <View style={styles.legendItem}>
        <View style={[styles.legendDrop, { borderColor: c.line, backgroundColor: c.water }]} />
        <Txt t="tiny12" tone="muted">Goal reached</Txt>
      </View>
      <View style={styles.legendItem}>
        <View style={[styles.legendDot, { backgroundColor: c.primary }]} />
        <Txt t="tiny12" tone="muted">Planned</Txt>
      </View>
      <View style={styles.legendItem}>
        <View style={[styles.legendDot, { backgroundColor: c.dotDue }]} />
        <Txt t="tiny12" tone="muted">Deadline</Txt>
      </View>
    </View>
  );
}

const DAY = 42, DOT = 6;
const CELL_H = DAY + 1 + DOT;
const WEEK_GAP = 3;

const styles = StyleSheet.create({
  picker:    { gap: 4 },
  pickerNav: { flexDirection: 'row', alignItems: 'center' },

  grid:   { gap: WEEK_GAP },
  row:    { flexDirection: 'row' },
  letter: { flex: 1 },
  cell:   { flex: 1, height: CELL_H, alignItems: 'center', gap: 1 },
  dot:    { width: DOT, height: DOT, borderRadius: DOT / 2 },

  legend:     { flexDirection: 'row', flexWrap: 'wrap', rowGap: 6, columnGap: 16 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDrop: { width: 12, height: 12, borderWidth: 1, borderRadius: 6 },
  legendDot:  { width: 7, height: 7, borderRadius: 3.5 },
});
