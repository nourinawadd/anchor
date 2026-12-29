// A fixed clock for tests about "today" (Date only; it keeps ticking), so they
// don't depend on the time of day they run at: e.g. a session "today at 09:00"
// is in the past, and today has room for a 30-minute session.
import { beforeEach, afterEach, vi } from 'vitest';

/** Call at the top of a file or describe; restored after each test. */
export function useFixedClock(iso = '2027-01-13T15:00:00Z') {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
    vi.setSystemTime(new Date(iso));
  });
  afterEach(() => { vi.useRealTimers(); });
}
