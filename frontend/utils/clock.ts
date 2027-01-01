// Every time of day the app shows: "16:30" or "4:30 PM", as the phone is set
// (Settings > General > Date & Time > 24-Hour Time). utils/clockSetting reads
// that setting. Times are kept and sent as "HH:MM" everywhere else: these are
// only for showing them.
// Pure (no React Native imports), so `npm test` covers it.

let h24 = true;
export const setUses24Hour = (on: boolean): void => { h24 = on; };

const pad = (n: number) => String(n).padStart(2, '0');
const half = (h: number) => (h % 24 < 12 ? 'AM' : 'PM');

/** "16:30" → "16:30" or "4:30 PM". Anything that isn't a time comes back as it is. */
export function clockText(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  if (!hhmm || !Number.isFinite(h)) return hhmm;
  return h24 ? `${pad(h)}:${pad(m || 0)}` : `${h % 12 || 12}:${pad(m || 0)} ${half(h)}`;
}

/** "16:00–16:45" or "4:00–4:45 PM"; "11:30 AM–12:15 PM" when it crosses noon. */
export function clockRange(from: string, to: string): string {
  const a = clockText(from), b = clockText(to);
  const sameHalf = !h24 && a.slice(-3) === b.slice(-3);
  return `${sameHalf ? a.slice(0, -3) : a}–${b}`;
}

/** Minutes since midnight → "16:30" or "4:30 PM". */
export const clockOfMinutes = (min: number): string => clockText(`${Math.floor(min / 60)}:${min % 60}`);

/** A Date, or milliseconds → "16:30" or "4:30 PM". */
export function clockTime(at: Date | number): string {
  const d = new Date(at);
  return clockText(`${d.getHours()}:${d.getMinutes()}`);
}

/** A whole hour, 0–23 → "16:00" or "4 PM". */
export const clockHour = (h: number): string => (h24 ? `${pad(h)}:00` : `${h % 12 || 12} ${half(h)}`);
