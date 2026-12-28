// NFC tags: one place for reading a tag UID from a request and checking that
// it belongs to the user. Used by the tag routes (routes/user.js) and by
// session start/end (routes/sessions.js).
//
// A tag UID is what the phone reads (the app upper-cases it). It is a fixed
// value that can be copied, so a match proves the user knows a UID registered
// to their account, not that the tag was physically tapped.
import NFCTag from '../models/NFCTag.js';
import UserTag from '../models/UserTag.js';
import { badRequest } from '../middleware/validate.js';

export const MAX_UID_LEN   = 64;
export const MAX_LABEL_LEN = 32;
const UID_RE = /^[0-9A-Z:-]+$/;

/**
 * A UID from the request body, trimmed and upper-cased. null when absent
 * (undefined, null or ''); 400 when it isn't a string of letters, digits, ':'
 * or '-' up to MAX_UID_LEN characters.
 */
export function readTagUid(v, { field = 'uid' } = {}) {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') throw badRequest(`${field} must be a string`);
  const uid = v.trim().toUpperCase();
  if (!uid) return null;
  if (uid.length > MAX_UID_LEN) throw badRequest(`${field} must be at most ${MAX_UID_LEN} characters`);
  if (!UID_RE.test(uid)) throw badRequest(`${field} may only contain letters, digits, ':' and '-'`);
  return uid;
}

/** The user's registration of this UID (with tagId populated), or null. */
export async function findUserTag(userId, uid) {
  if (!uid) return null;
  const tag = await NFCTag.findOne({ uid });
  if (!tag) return null;
  return UserTag.findOne({ userId, tagId: tag._id }).populate('tagId');
}
