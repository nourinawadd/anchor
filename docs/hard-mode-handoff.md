# Hard mode handoff

Where the Focus Modes / Hard mode work stands, so it can continue on another device or in a new Claude Code chat. Branch: `feature/hard-mode-groundwork` (from `main` at `9678577`). The full rules are in `focus-modes.md` and `nfc.md`; this file is the to-do list and the context around it.

## Working rules for Claude
- **Never run `git commit` or `git push`.** The user runs git. When work is ready, give the `git add` commands and the commit message.
- **Commit messages are one line**, with no body and no `Co-Authored-By` or other attribution line.
- **Split into focused commits** when the work covers separate things. If one file holds changes for two commits, prepare the split (for example a patch for `git apply --cached`) and test each commit's state on its own.
- Temporary files go in the session scratchpad, not the repo.
- Before a big change, check the decisions below; they were made by the user and aren't open questions.

## Done (steps 0–3)
Two commits: `79f312f` (steps 0–2) and `8ff834c` (step 3). Tests at `8ff834c`: backend 669/669 (`cd backend && npm test`, about 10 minutes), frontend 73/73 (`cd frontend && npm test`).

- **Step 0: Stopwatch removed.** The app only ever offered Countdown and Pomodoro. `STOPWATCH` is now a 400 for `timerMode` and `defaultTimerMode`. Custom Breaks are Countdown-only. Migration `002-remove-stopwatch.js` turns any stored value into `COUNTDOWN`. Focus-Risk dropped `is_stopwatch` (`focus-risk-logreg@2`).
- **Step 1: NFC checked on the server** (`backend/utils/nfc.js`, `docs/nfc.md`, `test/nfc.test.js`).
  - Start and end tags are checked against the user's own tags, and logged `NFC_VERIFIED` or `NFC_REJECTED`.
  - Only a verified start tag is saved. Before, the session model had no field for it, so it was dropped.
  - `/end` returns `nfcVerified`. UIDs and labels are validated.
- **Step 2: Strict strike bypass closed.** A future `startedAt` or `endedAt` becomes the server's now. For Strict and Hard, focus time is also capped by the time since the server created the session (`routes/sessions.js`, `clampToNow`). Before, a backdated start or a future end turned an early stop into a completed session with no strike.
- **Step 3: Hard mode on the backend** (`constants/focusModes.js`, `decideHardEnd` in `routes/sessions.js`, `FocusLog.countHardAttempts`, `test/hardMode.test.js`).
  - `HARD` blocks apps and needs a registered NFC tag to start.
  - Each `APP_BLOCKED` log is one attempt. `POST /:id/log` returns `hardAttempts` (`attempts`, `maxAttempts`, `attemptsLeft`, `limitReached`).
  - `/end`: 3 attempts give a strike `TOO_MANY_ATTEMPTS` (score 0). The planned time reached gives `COMPLETED`. An early end with the user's own tag is `ABANDONED` with no strike. An early end without it is refused with 403 `HARD_NEEDS_TAG` and the session keeps running.

## Decisions (made by the user)
1. **An attempt** is one tap on the blocked-app shield's button. Counting each time the shield is drawn is unreliable.
2. **Attempt counts come from the app.** It's accepted that a modified app could hide them, the same limit as Strict's "left the app".
3. **Hide Hard** in the app when the user has no registered tag or the phone has no NFC. **No emergency end**: the tag is the only early way out (from the spec).
4. **Attempts during a break that unlocks apps don't count.** In a break that keeps apps blocked, they do.
5. **Android:** hide Hard for now. The Android app will be built after these features.

## To do
### Step 4: native iOS (code written, never compiled or run)
Written on Windows, so it still needs an EAS build and an iPhone. How it works: `focus-modes.md`, "Hard lock (native)".
- **Before the build, in the Apple Developer account:** App Groups and Family Controls (Distribution) must be switched on (Identifiers → the App ID → Capabilities) for `dev.gradproject.anchor`, `dev.gradproject.anchor.shieldconfig`, `dev.gradproject.anchor.shieldaction` and `dev.gradproject.anchor.activitymonitor`. Our `development` profile needs it too, not only TestFlight: it uses `distribution: internal`, which signs with an ad hoc (distribution) profile. Apple already shows it as Assigned for `shieldconfig`; check the others under Capability Requests.
- **Build:** `npx eas-cli@latest build -p ios --profile development` from `frontend/`, run interactively so EAS can create the new bundle IDs, the App Group and the profiles.
- **Nothing calls the lock yet.** Step 5 does. Check on the phone then: the shield text updates after each tap, and the apps unblock at the planned end with Anchor killed.

### Step 5: app (frontend)
- **Lock calls** (`modules/anchor-screen-time/src/index.ts`; offer Hard only when `isHardLockReady()`):
  - Start and resume: `beginAttempts(key, 3)`, then `startHardLock(key, plannedEndMs)`. Use a key that's the same after a resume.
  - A break that unlocks apps: `openHardLock(breakEndMs, plannedEndMs)`, with the end including the break. When focus resumes: `startHardLock` again with the new end.
  - Tag end or completed: `endHardLock()` and `endAttempts()`. After a strike: neither.
  - `ERR_LOCK_ACTIVE`: an earlier Hard session's apps are still blocked, so a new one can't start yet.
  - The lock must end less than 23 hours away.
  - Don't also call `applyShield()` for Hard: `clearShield()` doesn't lift the Hard lock.
  - Medium: `beginAttempts(key, null)`, and `endAttempts()` at the end.
  - Keep how many attempts were already sent, so a relaunch doesn't send them twice.
- `utils/focusMode.ts`:
  - Add `HARD` to the types and the picker. Hide it without a registered tag, without NFC, and on Android.
  - `shieldsApps`: Hard shields apps.
  - `tagNeededToStop`: Hard needs the tag to stop early.
  - `strikeMessage`: add `TOO_MANY_ATTEMPTS`.
  - `localStrike`: handle Hard.
- **Attempt sync:** send the App Group's attempts as `APP_BLOCKED` logs (with their times). At `limitReached`, end the session (`endReason: 'TOO_MANY_ATTEMPTS'`, no tag needed) and keep the shield until the planned end.
- **Stopping early:** only with a tag scan. Never queue a Hard early end without a tag: `utils/pendingEnds.ts` drops a request the server refused (403).
- **Screens:** the summary, History and the result screen show the Hard mode label, the attempt count and the strike text. Turn on `blockedAttemptsSupported()` once the shield extension reports attempts (Medium gets "Blocked attempts" then too).

### Step 6: QA
- Add a Hard section to `frontend/TESTING.md`:
  - The 3rd attempt gives a strike, and the apps stay blocked until the planned end.
  - Ending with the tag works; ending without it is refused.
  - Killing the app mid-session keeps the apps blocked.
  - Breaks that unlock apps don't count attempts.
- Then a TestFlight build.

## Known gaps (not in this work)
- No milestone system and no weekly recap exist, so the spec's mode milestones and "strikes in the weekly recap" aren't built.
- Routines don't store a focus mode.
- Easy, Medium and no-mode sessions aren't capped by the server's clock the way Strict and Hard are: a backdated `startedAt` can still inflate their score and streak.
- Strict: no server job closes a Strict session that's never ended (app deleted), so it never gets a strike. Strike sessions can be deleted from History.
- Strict lock detection follow-ups (unlock tracking, phone calls) are listed in `focus-modes.md`.
