// Deep links the app accepts. Any app or web page can open an anchor:// URL,
// so each one is matched exactly and carries no data.

/** The URL the Live Activity opens when tapped (Lock Screen, Dynamic Island,
 *  Apple Watch). Must match `openSessionURL` in
 *  targets/widget/AnchorSessionLiveActivity.swift. */
export const OPEN_SESSION_URL = 'anchor://session';

/** True only for the open-session link itself (a trailing slash is allowed).
 *  A query, fragment, other path or other scheme is rejected. */
export function isOpenSessionUrl(url: string | null | undefined): boolean {
  if (typeof url !== 'string') return false;
  return url === OPEN_SESSION_URL || url === `${OPEN_SESSION_URL}/`;
}
