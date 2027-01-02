// Settings → Appearance: follow the phone, or always the day or the night look.
// Only the rules, so they can be tested. Saving and applying: appearanceSetting.ts.
export type Appearance = 'auto' | 'light' | 'dark';

export const APPEARANCES: { id: Appearance; label: string; accessibilityLabel?: string }[] = [
  { id: 'auto',  label: 'Auto', accessibilityLabel: 'Auto, same as your phone' },
  { id: 'light', label: 'Light' },
  { id: 'dark',  label: 'Dark' },
];

/** What was saved on the device; anything else means Auto. */
export function parseAppearance(saved: string | null | undefined): Appearance {
  return saved === 'light' || saved === 'dark' ? saved : 'auto';
}

/** Whether to use the night colours. `scheme` is the phone's own setting. */
export function isNightLook(choice: Appearance, scheme: string | null | undefined): boolean {
  return choice === 'auto' ? scheme === 'dark' : choice === 'dark';
}

/** The look to force outside our own screens, or null to follow the phone. */
export function forcedLook(choice: Appearance): 'light' | 'dark' | null {
  return choice === 'auto' ? null : choice;
}
