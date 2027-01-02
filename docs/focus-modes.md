# Focus Modes

The user picks a **focus mode** when creating a session. The mode decides whether apps are blocked and what counts as breaking the session. It works with both timer types (Countdown and Pomodoro). Later work on Focus Modes follows this doc.

Backend: `backend/constants/focusModes.js` and `backend/routes/sessions.js`. Tests: `backend/test/focusModes.test.js`.

**Status:** all four modes are built in the backend and the iOS app (see [In the app](#in-the-app)). Hard hasn't run on an iPhone yet: it needs a new EAS build.

## Modes

| Mode | Blocked apps | Leaving the app | Ending early | Status |
|---|---|---|---|---|
| **Easy** | No | Allowed | Allowed, no strike | Built |
| **Medium** | Yes | Allowed | Allowed, no strike | Built |
| **Hard** | Yes, until the planned end | n/a (apps stay blocked) | Only with the NFC tag | Built, not tested on a phone |
| **Strict** | No | More than 10 s is a **strike** | **Strike** | Built |

### Strict
- There are no blocked apps, but the user must stay on the session screen.
- Leaving the app for **more than 10 seconds** ends the session with a strike.
- **Locking the phone is not leaving.**
- **Leaving during a break is allowed** (Pomodoro breaks and Custom Breaks).
- Ending the session early is also a strike.

### Hard
- Needs at least one **NFC tag registered** to the user, else the start is refused. The app hides Hard without a tag, without NFC, and on Android.
- Apps stay blocked until the **planned end**.
- Only the user's own **NFC tag** can end the session early. That early end is not a strike: like Medium, the session is `ABANDONED` with no score and no streak. There is no emergency end without the tag.
- **An attempt** is one tap on the button of the blocked-app shield ("Attempt 2 of 3"). They are counted on the phone and never sent to the server (`gamification.md`, "Temptations Resisted").
- The **3rd attempt** fails the session with a strike (`TOO_MANY_ATTEMPTS`). **The apps stay blocked until the planned end, or until the user scans their own NFC tag.** Without that, three taps would be a way out without the tag. The scan only unblocks the apps: the strike stays.
- Attempts during a Custom Break that unlocks apps don't count. In a break that keeps apps blocked, they do. Pomodoro breaks always unlock apps.
- Attempts below the limit cost nothing: they don't lower the score.
- The phone counts the attempts and decides this strike, so a modified app could hide them (accepted, the same limit as Strict's "left the app").

#### Hard lock (native)
Code: `frontend/modules/anchor-screen-time` (app side) and three extensions in `frontend/targets`. They share state through the App Group `group.dev.gradproject.anchor`.

| Extension | Does |
|---|---|
| `activity-monitor` | Unblocks the apps for a break, blocks them again after it, and unblocks them at the planned end, even if Anchor is closed. |
| `shield-config` | The shield's text: "Attempt 2 of 3", or "Strike" after the last one. |
| `shield-action` | Saves each tap on the button as an attempt, with its time. |

- **The app sends the whole plan** (`hardLockPlan` in `utils/hardLock.ts`: the end and the breaks) at every phase change, break and pause.
  - Pomodoro breaks are known in advance, so they open and close with Anchor in the background. Up to 8 are scheduled at a time.
  - A Custom Break opens the lock when it starts in Anchor. A planned one that falls due in the background starts when the user opens Anchor, as in Medium.
  - Pausing during a break blocks the apps again: a paused break never ends.
- **If the lock can't be set,** the session uses the normal shield (Medium's) instead.
- **Its own shield.** The Hard lock uses a separate `ManagedSettingsStore`, so `clearShield()` (Medium, launch cleanup, sign-out) never lifts it.
- **One rule for every callback.** `AnchorShieldState.reconcile()` makes the shield match the saved lock. iOS can wake the monitor late, twice, or because a schedule was replaced, so every callback just calls it.
- **Schedules start at the moment that matters.** iOS rejects intervals under 15 minutes, so the interval starts at the planned end (or a break's start or end) and lasts 16 minutes. Its end is a second chance if the start was missed.
- **If the monitor never runs,** opening Anchor or tapping the shield's button after the end unblocks the apps.
- **The selection is copied when the lock starts,** so changing the blocked apps mid-session doesn't weaken it.
- `AnchorShieldState.swift` exists four times and must stay identical (`utils/shieldState.test.ts`).
- **After a strike,** the app saves the session's id (AsyncStorage `anchor.strikeLock`), and only that session's lock can be lifted with the tag (`utils/strikeLock.ts`). A lock with no recorded strike belongs to a session that's still running, so the scan isn't offered for it. The tag is checked on the phone against the user's own tags, so it works offline once they're loaded.
- **Can't be prevented:** turning off Anchor's Screen Time access or deleting Anchor lifts the block. Moving the phone's clock forward can end it early, but the server still won't complete the session.

## Strikes
- A session with a strike gets a **focus score of 0**.
- It **doesn't count toward the streak**.
- A strike **doesn't break the streak by itself**: the streak only needs a focus day (one completed session of 15 minutes or more, see `gamification.md` §1), and today stays open until it ends.
- A strike's score of 0 **never lowers an average**: daily focus score, the analytics average, AI insights, AI suggestions, the AI coach and Study Planner hour scores all use completed sessions only, and a strike session is never completed.

## Scoring (all sessions, with or without a mode)
- Only **detected distractions** (`DISTRACTION`) lower the focus score: −4 each, at most −24.
- **Blocked-app attempts** (`APP_BLOCKED`) no longer lower it, since the shield did its job. They are counted on the phone only (`gamification.md`, "Temptations Resisted").
- Both are still recorded and reported. `/end` returns the total plus the split.
- Events inside a Custom Break still don't count at all (see `custom-breaks.md`).

## Backend contract

### Create: `POST /api/sessions`
`focusMode` is optional: `EASY`, `MEDIUM`, `STRICT` or `HARD`.

- **Not sent (or `null`):** for older app versions. The session is saved with `focusMode: null`, and behaviour stays exactly as before: `blockApps` is taken from the request (default `true`), and a session never gets a strike.
- **`HARD` with no NFC tag registered to the user:** 400, `"Hard mode needs an NFC tag. Register one in Settings first."`
- **Anything else:** 400, `"focusMode must be one of: EASY, MEDIUM, STRICT, HARD"`. Values are upper case.
- **The mode decides blocking:** `blockApps` is `true` for `MEDIUM` and `HARD`. A `blockApps` sent with a mode is ignored.

### End: `PATCH /api/sessions/:id/end`
**The server decides Strict's strikes; the phone decides Hard's** and reports it with `endReason`. Only `STRICT` and `HARD` sessions can get one.

`endReason` is optional: `LEFT_APP`, `ENDED_EARLY` or `TOO_MANY_ATTEMPTS`. Strict uses `LEFT_APP`, and defaults to `ENDED_EARLY`. Hard uses `TOO_MANY_ATTEMPTS`. Any other combination is ignored. Any other value is a 400.

| Strict session ends with | Result |
|---|---|
| `status: 'ABANDONED'` (or a missing or unknown status) | Strike. Reason = `endReason`, or `ENDED_EARLY` when not sent. |
| `status: 'COMPLETED'`, focus time within 60 s of planned | Completed, normal score. |
| `status: 'COMPLETED'`, focus time more than 60 s short of planned | Strike, reason `ENDED_EARLY`. |

- "Focus time" is the server-clamped `actualDurationSec` (never more than wall-clock time minus break time, plus 60 s). The 60 s is the existing clock tolerance, `CLOCK_SKEW_TOLERANCE_SEC`.
- **The server's clock bounds the app's times.** An `endedAt` or `startedAt` more than 60 s in the future becomes the server's now (every mode). For Strict and Hard, wall-clock time is also never more than the time from when the server created the session to the `/end` request. The app creates the session the moment Start is tapped, so this costs nothing to an honest session. Without it, a backdated `startedAt` or a future `endedAt` turned an early stop into a completed session with no strike.

| Hard session ends with | Result |
|---|---|
| `endReason: 'TOO_MANY_ATTEMPTS'` (any status, tag or not), or 3 attempts logged by an older app | Strike, reason `TOO_MANY_ATTEMPTS`. |
| `status: 'COMPLETED'`, focus time within 60 s of planned | Completed, normal score. Attempts don't lower it. |
| Anything earlier, with the user's own tag (`nfcTagUid`) | `ABANDONED`, no strike, score `null`. |
| Anything earlier, without it (no tag, or one that isn't theirs) | **403** `{ code: 'HARD_NEEDS_TAG' }`. Nothing is saved; the session keeps running. |

- `FocusLog.countHardAttempts` counts the `APP_BLOCKED` logs older app versions send. **Deploy this backend before releasing the app:** an older backend refuses a strike it has no logs for (403).
- A refused end is still an answer, so the app's offline queue drops it (`utils/pendingEnds.ts`). The app must only send a Hard early end with a scanned tag.
- A strike session is stored as **`ABANDONED`** (no new status), with `focusScore: 0`, `strike: true` and `strikeReason`.
- Easy, Medium and no-mode sessions keep the usual rules: ABANDONED gets score `null` and no strike; COMPLETED gets the normal score.

The `/end` response adds the distraction split (and, since the Focus Streak, `focusStreak` and `streakExtended`; see `gamification.md`):

```json
{
  "session": { "...": "...", "focusMode": "STRICT", "strike": true, "strikeReason": "LEFT_APP", "focusScore": 0 },
  "streak": 3,
  "focusStreak": { "current": 3, "unit": "days", "...": "..." },
  "streakExtended": false,
  "distractionCount": 4,
  "blockedAppAttempts": 3,
  "detectedDistractions": 1,
  "nfcVerified": null,
  "hardAttempts": null
}
```

`distractionCount` is the total, unchanged in meaning. `nfcVerified` is `true` or `false` when a tag was sent (see `nfc.md`), else `null`. `hardAttempts` is set only for a Hard session whose attempts were logged by an older app (below).

### Attempts: `POST /api/sessions/:id/log` (older app versions)
Current versions never send attempts. For a Medium session, an `APP_BLOCKED` is not stored: the reply is 200 `{ "ignored": true }`. For a Hard session, the reply to an `APP_BLOCKED` log adds the count so far:

```json
{ "...": "the log", "hardAttempts": { "attempts": 2, "maxAttempts": 3, "attemptsLeft": 1, "limitReached": false } }
```

An `APP_BLOCKED` sent again with the same `timestamp` is the same attempt: it isn't counted twice (every mode).

When `limitReached` is true, that app ends the session (`/end` gives the strike, no tag needed) and keeps the apps blocked until the planned end or a scan of the tag.

### Session records
Every session record (create, list, end, breaks) has:

| Field | Type | Notes |
|---|---|---|
| `focusMode` | `'EASY' \| 'MEDIUM' \| 'STRICT' \| 'HARD' \| null` | `null` for sessions without a mode |
| `strike` | boolean | `false` unless the server gave a strike |
| `strikeReason` | `'LEFT_APP' \| 'ENDED_EARLY' \| 'TOO_MANY_ATTEMPTS' \| null` | Set only with a strike |
| `blockedAttempts` | number or `null` | From attempts an older app logged. `null` when there are none, as with every current version |

No migration is needed: older rows read as `focusMode: null, strike: false, strikeReason: null`.

The AI coach's `getSessionsByRange` tool returns the same three fields, so it doesn't read a strike's 0 as a real score.

## In the app
Code: `frontend/utils/focusMode.ts` and `utils/presence.ts` (pure rules, tested by `utils/focusMode.test.ts` and `utils/presence.test.ts`), `utils/pendingEnds.ts` (offline ends), `screens/CreateSessionScreen.tsx`, `screens/ActiveSessionScreen.tsx`, `App.tsx` (`reconcileOrphans`) and the native module `modules/anchor-app-presence`. Manual checks: `frontend/TESTING.md` §12.

### Picking a mode
- New Session has a **Focus mode** row with the current mode. It opens a sheet (`components/session/FocusModeSheet.tsx`) that lists Easy, Medium, Hard and Strict, each with its description. Hard shows only with a registered tag, on a phone with NFC, in a build with the shield extensions (`hardAvailable`).
- The default is the last mode the user picked on this device (AsyncStorage `anchor.focusMode`). The first time, it's **Medium** when blocked apps are already set up (Screen Time access plus at least one app, category or site), otherwise **Easy**. Only a mode the user taps is saved (`initialFocusMode` in `utils/focusMode.ts`).
- **Hard** also needs the server to start, and can't start while an earlier Hard strike still blocks the apps. The alert offers the tag scan that unblocks them.
- **Medium and Hard need their setup:** Start (and Start with NFC) checks Screen Time access and that at least one app, category or site is selected. If either is missing, an alert explains it and opens the Screen Time setup instead of starting (`mediumStartIssue`). Where Screen Time doesn't exist (not iOS), Medium isn't held back.
- The sheet's **Blocked apps** row, which opens the Screen Time picker, and "Unlock apps during breaks" in the Breaks sheet (**My own** breaks) only show for Medium and Hard. Other modes send `unlockAppsDuringBreak: false`.
- iOS won't present the Screen Time picker while a sheet is closing, so the app closes the sheet and opens the picker once the sheet reports it has closed.
- The app sends `focusMode` and `blockApps` (true for Medium and Hard).

### During a session
- Medium applies the Screen Time shield, and Hard its own lock (see [Hard lock](#hard-lock-native)). A session with no mode (resumed from before Focus Modes) is still shielded, as before.
- The top label shows the mode ("Strict mode"). In Easy and Strict the status reads "Focusing", not "Locked".
- The blocked-apps card and the blocked-attempts row show only when apps are shielded (Medium, Hard, or a session with no mode). Hard shows "1 of 3".

### Stopping
- **Easy and Medium:** Stop asks "End Session?" and ends the session. No NFC tag is needed, even with one registered.
- **Strict:** Stop before the end shows the strike warning (below), then ends. No NFC tag is needed.
- **Hard:** Stop before the end needs the tag scan. If the server refuses the end (403), the session keeps running.
- **Timer finished:** in every mode, the session ends by itself with no tag: the anchor drops, a wave crosses the screen and the summary is under it (`finishWithScene` in `ActiveSessionScreen`).
  - `/end` is sent as the scene starts. The wave stays over the screen until the server has answered (or the request has failed, which is an offline end).
  - It only starts while the session is on screen and Anchor is active. If the session ended while minimised, the pill says "Complete" and the scene plays once the user opens it. If the phone was locked, it plays on return.
  - A Pomodoro ends after the focus of its last round. The last break is skipped.
  - Three attempts found at that moment (Hard) end the session with the strike, with no scene. Stopping early and strikes open the summary as before.
  - If the server refuses the end, the session is still there and Stop works.
- **No mode** (a session from before Focus Modes): unchanged. With a registered tag, Stop needs the tag scan, also when the time is over.
- Starting with NFC is unchanged. Only Hard needs the tag to stop early (`tagNeededToStop` in `utils/focusMode.ts`).

### Summary
- The summary shows the mode after the session name ("IELTS writing, Hard mode"). Sessions with no mode show none. A strike shows its reason there instead.
- "Blocked attempts" shows only for shielded sessions (Medium, Hard, or no mode).
- A Hard strike from 3 attempts also lists the apps they were on, with a count each (`strikeApps` in `utils/temptationStore.ts`). It needs a build with the label, and stays on the phone.
- The strike comes from the server's `/end` reply. When there's no reply (offline, or the session never reached the server), the app works out the same result locally (`localStrike`): a Strict session that isn't completed is a strike with score 0, and so is a Hard one with 3 attempts.

- While a Hard strike still blocks the apps, the summary and the Dashboard show "Apps blocked until 3:45 PM" with an "Unblock with NFC tag" button (`components/StrikeLockCard.tsx`).

### Attempts
Code: `utils/shieldAttempts.ts` and `hardAttempts` in `utils/hardLock.ts`.
- The shield extension saves each tap. The app counts them when it opens or comes back, and just before `/end`. Nothing about them is sent.
- Outside Hard, the session screen and the summary both count by the Temptations Resisted rules (`countedAttempts`): repeats on the same app within 5 seconds count once, and taps during a Custom Break don't count. So they always show the same number. Hard shows every tap that counts toward its strike, like the shield.
- At the limit the app ends the Hard session with the strike as soon as it's opened. The shield already says "Strike".
- **Offline:** the queued end carries the strike, so it isn't lost.
- **Anchor was closed past the end:** the next launch counts the attempts, then ends the session, with the strike if there were 3.

### Strict
- **Minimise** (the chevron) is hidden, except during a Pomodoro or Custom Break. If the user browsed Anchor during a break, the session screen comes back when focus resumes.
- **Stop** before the end asks first: "Ending now counts as a strike: score 0 and no streak for this session." "End anyway" ends it, with no tag scan. The app sends `endReason: 'ENDED_EARLY'`.
- **Pause** works, but leaving while paused still counts: a paused break never ends, so it gives no free time.
- **Leaving** means the app went to the `background`. `inactive` (Control Center, Notification Center, Face ID, opening the app switcher) is not leaving.
- **The rules** are `decideStrictAbsence` in `utils/presence.ts`, built on the lock detection below:
  - **Deadline:** left during focus → 10 s after leaving. Left during a running break (Pomodoro or Custom) → **60 s after that break ends** (`strictDeadline`). Leaving while paused gets the 10 s: a paused break never ends, so it gives no free time.
  - **Back before the deadline:** the session continues.
  - **Phone locked from Anchor** (the lock comes within 3 s of leaving): the session continues, and the locked time counts as focus. **Leaving for another app and then locking doesn't count**, even within the 10 s: unlocking would land the user straight back in that app, so it's a strike unless they come back in time. Left during a break: a lock any time before the deadline counts (anything goes during the break).
  - **Unknown** (the detector can't tell, see "Lock detection"): the session continues, **no strike**, and no warning.
  - **All focus done** before the deadline: no strike (the session completes by itself).
  - **Left past the deadline:** the session ends with `status: 'ABANDONED', endReason: 'LEFT_APP'`, `endedAt` = the deadline, and the focus time from when the user left.
- **Warning:** after about 3.5 s away (past the 3 s in which a lock from Anchor is reported), if the user has left as far as can be seen (not locked, not unknown), a local notification says "You're drifting. Come back within N seconds, or this session ends with a strike.", with the seconds actually left (about 7 during focus, 60 after a break). It is scheduled for when the grace starts: at once, or when the break ends. It is removed when the user comes back.
- **Where the strike is sent from:** iOS pauses a backgrounded app quickly. The native module keeps Anchor running for about 30 s (a background task), so the deadline check can run from the background.
  - If iOS pauses Anchor before the deadline (for example, a long break), the check runs again when the user comes back.
  - If Anchor was closed (swiped away, or killed by iOS), the next launch finds the marker `anchor.strictAway` and applies the same rules, with the launch as the return. Swiping Anchor away gives a strike; being killed by iOS while away with no lock seen is unknown (no strike). The marker is written on `inactive` too, because swiping Anchor away straight from the app switcher sends no `background` event in JS. It also keeps whether lock detection was running and the passcode state.
  - A Strict session that was closed with no marker (a crash while on screen) is resumed or completed as before.
- **On a strike** the "session complete" notification is cancelled, and the Live Activity is removed at once. This applies whether the strike happens in the app or at the next launch.
- **Offline ends** (`utils/pendingEnds.ts`): if `/end` can't reach the server (no network, a 5xx, or 401 before sign-in), the request is kept on the device. This applies in every mode: a Strict strike, and also an Easy or Medium session stopped while offline, which the next launch would otherwise resume or mark completed with its full time. It is sent at the next launch or sign-in (before the session list loads) and every time the app comes to the foreground. It is sent exactly once: any answer from the server removes it, and the server refuses to end a session twice. Until then, the session is never resumed or completed at launch.

### Lock detection
iOS has no documented API for "the screen locked". Locking the phone and switching to another app both send Anchor to the background.

**Native side (`modules/anchor-app-presence`, Swift) only records facts.** It keeps them in UserDefaults, so a fresh launch can still read them after Anchor was killed:
- **Fast lock signal:** SpringBoard's `com.apple.springboard.lockcomplete` Darwin notification, which fires as the screen locks. It is not a documented Apple API, so **App Store review may question it**. We decided to keep it and send a TestFlight build early to find out.
- **Public lock signal:** `protectedDataWillBecomeUnavailable`. Documented, but it only fires with a passcode set, and about 10 s after the lock. It's the fallback if review rejects the fast signal.
- **Background and foreground times,** from UIApplication's notifications.
- **Coverage:** while monitoring, Anchor asks for iOS's short background task (about 30 s) and ticks once a second. "Observed until" is the last tick before iOS paused Anchor. A Darwin notification sent while Anchor is paused is only delivered when it wakes, so its time is late. The tick gap reveals this, and such a lock is saved with the earliest moment it can have happened.
- **Passcode set or not,** from `LAContext.canEvaluatePolicy(.deviceOwnerAuthentication)`.
- **Closed by the user:** `UIApplication.willTerminateNotification`. iOS sends it when a running app is swiped away in the app switcher. While its background task lasts, Anchor is running. iOS doesn't send it when it kills a paused app or the app crashes.
- Monitoring is counted, so a Strict session and the test recorder can both use it.

**The decision is in JS:** `classifyAbsence` in `utils/presence.ts`, tested by `utils/presence.test.ts`. It gives one of four results, plus the time the user left:

| Result | When |
|---|---|
| `stayed` | Anchor never went to the background: Control Center, Notification Center, Face ID, or a glance at the app switcher. |
| `locked` | A lock signal came between 3 s before and 3 s after Anchor went to the background (`LOCK_FROM_ANCHOR_MS`): the phone was locked from Anchor. A later lock means the user left for another app first, so it doesn't count (the "why" line says "Left, then locked N s later"). Strict passes a longer window when the user left during a break. The public signal may come up to 15 s after that, and is only used when the fast signal saw no lock at all. |
| `left` | Anchor went to the background, no lock came in the window, a passcode is set, and Anchor was watching for the whole window. Also: the user swiped Anchor away (iOS's close signal) with no lock before it, whether from Anchor itself or from another app. |
| `unknown` | Anything else. Examples: the native module is missing, no passcode (or iOS won't say), iOS paused or killed Anchor (no close signal) before the window ended, Anchor crashed, or a lock was reported late and may have been in time. **Never "left" by guesswork.** |

`TRUST_LOCK_WITHOUT_PASSCODE` (in `utils/presence.ts`) is off. If the iPhone test shows the fast signal also fires on a phone with no passcode, turn it on, so those phones can get `left` too.

**Used by Strict sessions** through `decideStrictAbsence` (see Strict above), where `unknown` never gives a strike. `TRUST_LOCK_DELIVERY_AFTER_PAUSE` (off) decides whether coming back from a long absence with no lock delivered proves there was no lock. Until it's tested on an iPhone, staying away more than about 30 s past a break's end (60 s grace included) is `unknown`, so no strike. Leaving during focus is always decided while Anchor is still watched.

**Test screen (development builds only):** Settings → Developer → Lock detection test (`screens/PresenceTestScreen.tsx`). Turn on **Record**. Every absence is then classified when Anchor comes back (or at the next launch if it was closed). The last 20 results are kept on the device (`utils/presenceRecorder.ts`). `__DEV__` hides both the row and the screen in release builds.

The module needs a dev build (`npx expo run:ios`). Without it, every result is `unknown`.

#### What can't be detected reliably
- **Phones with no passcode:** the public signal never fires there, and whether the fast one fires has to be tested. Until then, such phones give `unknown`.
- **After iOS pauses Anchor** (the background task runs out after about 30 s, or sooner under load), nothing is watched. A lock in that time is only seen late, or not at all if Anchor was killed. Results that depend on that time are `unknown`.
- **Anchor killed by iOS** (for memory, or after it was paused) before the 10 s window was watched: `unknown`. A lock after the kill can't be seen. Swiping Anchor away is different: iOS sends a close signal, so it's `left`.
- **Swiping Anchor away after iOS has paused it** (more than about 30 s after leaving) sends no close signal. By then the window was watched, so it's decided by the lock signal as usual.
- **Notification Center counts as `locked`** (found in testing). On iPhone, pulling it down shows the Lock Screen over the app, and iOS sends the lock signal. For Strict this gives the fair outcome (no strike). Tapping a notification from there into another app also stays `locked`, the same as unlocking straight into another app.
- **Unlocking straight into another app** (from a notification, or the Lock Screen camera) after locking within Anchor counts as `locked`, because the lock came first. Fix planned: see "Follow-ups".
- **Without the fast signal** (if review rejects it), the public signal comes about 10 s after the lock, so a lock up to about 8 s after leaving can't be told apart from a lock from Anchor.
- **Phone calls** send Anchor to the background with no lock, so they count as `left`. Fix planned: see "Follow-ups".
- **The fast signal itself** is undocumented. Apple could change or remove it in any iOS update, and App Store review may reject it.

### Known edge cases
- Unlocking the phone straight into another app (from a notification, or the camera on the Lock Screen) after locking it within Anchor is treated as locked for that absence.
- Answering a phone call sends the app to the background, so it counts as leaving.
- Offline: the summary shows the strike worked out locally, and the strike is kept and sent later (see "Offline ends").
- Showing strikes:
  - The result screen says "Session ended: strike" with the reason, a score of 0, and "This session doesn't count toward your streak."
  - History shows a "Strike" pill instead of a score and adds the mode to the row.
  - AI Insights lists it as "strike".
- Routines don't store a mode yet. A session started from a routine goes through New Session, so it gets a mode there.

## Follow-ups
Decided in the final review (Dec 2026) to do after the Focus Modes PR, in one native change to `modules/anchor-app-presence` (needs a new EAS build and a retest of the lock detection checklist). Also noted in `frontend/utils/presence.ts` above `classifyAbsence`.
- **Unlock tracking (Strict loophole).** Today a lock covers the whole absence. Locking from Anchor, then unlocking straight into another app (a notification, the Lock Screen camera, or a notification tapped in Notification Center) never gives a strike. Record unlocks natively (for example `protectedDataDidBecomeAvailable`, or the `com.apple.springboard.lockstate` Darwin notification), so that a lock only lasts until the next unlock. After the unlock, the usual 10 s grace applies. The same fix closes the remaining break case: leaving during a break, locking before the deadline, and unlocking into another app.
- **Phone calls (unfair strike).** Use CallKit's `CXCallObserver` (public API) to see whether a call is in progress. Time on a call should count as `unknown` (no strike), and the user must come back once the call ends.
