# NFC tags

A user registers one or more Anchor NFC tags, then can tap one to start a session and to stop it. Backend: `backend/utils/nfc.js`, `backend/routes/user.js` (tag routes) and `backend/routes/sessions.js` (start and end). Tests: `backend/test/nfc.test.js`.

## Tag UID
- The UID is what the phone reads from the tag. The app sends it upper case. The server trims it and upper-cases it again.
- **Allowed:** letters, digits, `:` and `-`, at most 64 characters. Anything else is a 400 (`readTagUid`).
- A UID is fixed and can be copied. A match proves the user knows a UID registered to their account, not that the tag was physically tapped.

## Tag routes (`/api/user`)
| Route | What it does |
|---|---|
| `GET /nfc-tags` | The user's tags, newest first. |
| `POST /nfc-tags` | `{ uid, label? }`. Registers a tag. `label` is at most 32 characters, and `My Tag` when empty. 409 if the user already has it. |
| `PATCH /nfc-tags/:userTagId` | `{ label }`. Renames a tag (1–32 characters). |
| `DELETE /nfc-tags/:userTagId` | Removes the tag from the user's account. |
| `POST /nfc-verify` | `{ uid }`. `{ valid, tag }`: whether the tag is registered to the user. |

A physical tag (`NFCTag`) is stored once. Each user's registration of it is a `UserTag`, so two users can register the same tag.

## Sessions
The server checks every tag sent with a session against the user's tags (`findUserTag`).

- **Start** (`POST /api/sessions`, `nfcTagUid`): a tag registered to the user is kept on the session (`nfcTagUid`) and logged as `NFC_VERIFIED`. Any other tag is logged as `NFC_REJECTED` and not kept. The session starts either way.
- **End** (`PATCH /api/sessions/:id/end`, `nfcTagUid`): logged as `NFC_VERIFIED` or `NFC_REJECTED` the same way. The reply's `nfcVerified` is `true`, `false`, or `null` when no tag was sent. The session ends either way, except an early end of a Hard session (below).
- A malformed `nfcTagUid` is a 400. At the end, the session keeps running.
- The NFC event is logged just before `SESSION_STARTED` or `SESSION_ENDED`, with the same time.

**Why an unregistered tag doesn't block the start or end:** the app checks the tag against its own list first. A mismatch on the server means that list is out of date (for example, the tag was deleted on another device). Blocking would leave the user unable to start or stop. Hard mode is the exception for ending: an early end of a Hard session without the user's own tag is refused with 403 `HARD_NEEDS_TAG` (see `focus-modes.md`).

Before this check, the server saved any start tag without checking it (and the session model dropped it), and logged `NFC_VERIFIED` for any tag sent at the end.
