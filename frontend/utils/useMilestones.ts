// The 12 milestones, for the Profile and the Milestones screen: the server's
// list (GET /milestones) with the phone's own two in their place.
import { useCallback, useMemo, useState } from 'react';
import { cachedFetch, peekCached } from '../api/client';
import { allMilestones, parseMilestones, phoneMilestones, type Milestone } from './milestones';
import { whenFlushed } from './pendingEnds';
import { useTemptations } from './temptationStore';

const PATH = '/milestones';

/**
 * `milestones` is undefined until the server's list is there; the last one shows
 * at once (api/client cache). `load` refreshes it and rejects when it can't.
 */
export function useMilestones(token: string | null): { milestones: Milestone[] | undefined; load: () => Promise<void> } {
  const [server, setServer] = useState<Milestone[] | undefined>(() => {
    const cached = peekCached<unknown>(PATH, token);
    return cached === undefined ? undefined : parseMilestones(cached);
  });
  const temptations = useTemptations(token);

  const load = useCallback(async () => {
    // Offline ends go first, so their milestones are counted.
    await whenFlushed();
    setServer(parseMilestones(await cachedFetch<unknown>(PATH, token)));
  }, [token]);

  const milestones = useMemo(() => server && allMilestones(server, phoneMilestones(temptations)), [server, temptations]);
  return { milestones, load };
}
