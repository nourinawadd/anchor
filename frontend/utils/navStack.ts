// Which screens stay mounted, and when a back swipe goes through. Pure: no React.

export type Entry<S extends string = string> = {
  /** Identity: the same id is the same mounted screen. */
  id: number;
  screen: S;
  params: Record<string, string>;
};

export type View<E extends Entry = Entry> = {
  /** The history, bottom first. The last one is on top. */
  stack: E[];
  /** On screen now: the top, and while something slides also what it slides over. */
  shown: E[];
  /** A slide or a back swipe is going on. */
  moving: boolean;
  /** The finger is pulling the top away: the one below is being looked at. */
  preview: boolean;
};

/** This many from the top of the history stay mounted. Older ones are built again once they get near. */
export const KEEP = 5;

/** The screens to keep mounted, each once: the near history, the tabs already opened, and all on screen. */
export function mountedEntries<E extends Entry>(view: View<E>, tabs: E[], extra: E[] = []): E[] {
  const byId = new Map<number, E>();
  for (const e of [...view.shown, ...tabs, ...extra, ...view.stack.slice(-KEEP)]) byId.set(e.id, e);
  return [...byId.values()];
}

/** Letting go of a back swipe: `x` is how far the screen is (0 to 1), `v` its speed in widths per second. */
export function swipeGoesBack(x: number, v: number): boolean {
  if (v < -0.3) return false;      // flicked back to the left
  return x + v * 0.2 > 0.45;
}
