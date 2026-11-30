// frontend/utils/blocked.ts
// What a session blocks, in words, and whether blocked attempts can be counted.
import type { ScreenTimeSelectionSummary } from 'anchor-screen-time';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * "1 category · 2 apps · 1 website" from the Screen Time selection, omitting
 * zero parts. '' when there's no summary or nothing is selected.
 */
export function describeBlocked(s: ScreenTimeSelectionSummary | null | undefined): string {
  if (!s) return '';
  const parts: string[] = [];
  if (s.categoryCount    > 0) parts.push(plural(s.categoryCount,    'category', 'categories'));
  if (s.applicationCount > 0) parts.push(plural(s.applicationCount, 'app',      'apps'));
  if (s.webDomainCount   > 0) parts.push(plural(s.webDomainCount,   'website',  'websites'));
  return parts.join(' · ');
}

/**
 * Whether the app can count blocked attempts (a shielded app opened during
 * focus). Nothing reports them yet — POST /sessions/:id/log is never called —
 * so the count would always be 0. A Screen Time shield extension will report
 * them; flip this to true then. While false, the "Blocked attempts" rows are
 * hidden rather than showing a misleading 0.
 */
export function blockedAttemptsSupported(): boolean {
  return false;
}
