// Deep links the app accepts. Any app or web page can open an anchor:// URL,
// so each one is matched exactly and carries no data: it only brings a screen
// of Anchor to the front. None of them starts, ends or changes anything.

/** What a tap opens: `session` on the Live Activity (`openSessionURL` in
 *  targets/widget/AnchorSessionLiveActivity.swift), all of them on the widgets
 *  (`AnchorLink` in targets/widget/HomeWidgets.swift). */
export const ANCHOR_LINKS = ['session', 'home', 'start', 'next', 'calendar', 'plan', 'assistant'] as const;
export type AnchorLink = (typeof ANCHOR_LINKS)[number];

/** One of the words above, or null. */
export function asAnchorLink(word: string | null | undefined): AnchorLink | null {
  return ANCHOR_LINKS.find(link => link === word) ?? null;
}

/** Which link a URL is (a trailing slash is allowed). null for anything else:
 *  a query, fragment, other path or other scheme is rejected. */
export function anchorLink(url: string | null | undefined): AnchorLink | null {
  if (typeof url !== 'string') return null;
  return ANCHOR_LINKS.find(link => url === `anchor://${link}` || url === `anchor://${link}/`) ?? null;
}
