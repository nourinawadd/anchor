// A row with − value + that stays between `min` and `max`. Used in the Breaks sheet.
import React from 'react';
import { StepperRow } from '../../ui';
import { hSelection } from '../../utils/haptics';

export default function Stepper({ label, value, min, max, step = 1, unit, small, first, onChange }: {
  label: string; value: number; min: number; max: number; step?: number; unit?: string;
  /** Small line under the label. */
  small?: string;
  /** The first row of its card: no line above it. */
  first?: boolean;
  onChange: (v: number) => void;
}) {
  return (
    <StepperRow
      label={label}
      small={small}
      first={first}
      value={`${value}${unit ? ` ${unit}` : ''}`}
      canLess={value > min}
      canMore={value < max}
      onLess={() => { hSelection(); onChange(Math.max(min, value - step)); }}
      onMore={() => { hSelection(); onChange(Math.min(max, value + step)); }}
    />
  );
}
