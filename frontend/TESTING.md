# Frontend Manual QA Checklist — Anchor (Focus Ecosystem)

The backend is covered by an automated Vitest suite (`backend/test/`, run with `npm --prefix backend test`).
The React Native app uses a **custom dev client** with native modules (`anchor-screen-time`, NFC, Screen
Time / Family Controls), so it is verified **manually** against a development build — **never Expo Go**.
Pure view logic in `frontend/utils/*.test.ts` also has automated tests: `npm --prefix frontend test`
(Node 22.18+, no install needed).

## Setup

1. Start the backend: `npm --prefix backend run dev` (needs a populated `.env`; see `backend/.env.example`).
2. Point the app at your backend: set `EXPO_PUBLIC_API_URL` in `frontend/.env`
   (or edit the base URL in `frontend/api/client.ts`) to your machine's LAN IP,
   e.g. `http://192.168.1.95:5000/api`, so the iPhone can reach it over Wi-Fi.
3. Launch Metro against the installed dev build: `npx expo start --dev-client`, then open the app.
4. To exercise social sign-in, configure Google/Apple client IDs (see `backend/.env.example`).

## How to use this checklist

Run every section **once per account type** and record the result in the table at the bottom:

- **Password** — email + password sign-up
- **Google** — native Google sign-in
- **Apple** — native Apple sign-in
- **Email-linked** — sign up with password, then sign in with Google/Apple using the **same email**
  (should land on the *same* account, not a duplicate)

Mark each row ✅ pass / ❌ fail / — n/a, and note anything surprising.

---

## 1. Authentication (`LoginScreen`, `SignUpScreen`)
- [ ] Sign up / sign in succeeds and lands on the Dashboard.
- [ ] Email-linked: signing in with a social provider using an existing password email reuses the same
      account (same data, same history — no duplicate/empty account).
- [ ] Kill and relaunch the app → session is restored (token refresh), no re-login required.
- [ ] Log out → returns to Login; protected screens are no longer reachable.

## 2. Session loop (`CreateSessionScreen`, `ActiveSessionScreen`, `SessionCompleteScreen`)
- [ ] Create a session in each timer mode: **Countdown** and **Pomodoro**.
- [ ] Blocked-app / distraction events register during the session.
- [ ] NFC tag scan verifies presence (where a tag is registered).
- [ ] Complete a session → `SessionCompleteScreen` focus score matches the backend
      (cross-check `PATCH /api/sessions/:id/end` response).
- [ ] Abandon a session → it is recorded as abandoned with **no** focus score.
- [ ] Pomodoro completion shows the higher score (the +8 bonus is visible vs an equivalent countdown).

## 3. Dashboard & streaks (`DashboardScreen`)
- [ ] Completing a session of 15 minutes or more today shows/increments the streak.
- [ ] **Grace period:** on a day where you haven't started a session yet, the streak from previous days
      still shows (it is NOT reset to 0 just because today is idle so far).
- [ ] After a fully skipped day with no freeze, the next qualifying session resets the current streak to 1.
      (With a freeze, see section 13.)
- [ ] Longest streak never decreases.

## 4. Analytics (`AnalyticsScreen`)
- [ ] Day / Week / Month filter cards switch the data and the bar chart.
- [ ] Total focus minutes, completion rate, average focus score, and best hour look correct.
- [ ] Bar chart minutes reflect **completed** sessions only (abandoned sessions don't add bars).
- [ ] Health score and its breakdown (consistency / completion / volume) respond to your goals.
- [ ] Spot-check the screen against `GET /api/analytics/summary?period=week` for the same account.

## 5. History (`HistoryScreen`)
- [ ] Past sessions list newest-first.
- [ ] Filters (status / date) narrow the list correctly.
- [ ] Opening a past session shows its details and score.

## 6. AI insights (`AIInsightsScreen`)
- [ ] With < 3 completed sessions: a friendly "not enough data" empty state (no crash).
- [ ] With ≥ 3 sessions and AI configured: an insight/schedule renders.
- [ ] With AI not configured: a clean "AI unavailable" state (no crash).

## 7. Settings & NFC (`SettingsScreen`, `ProfileScreen`, `NFCScreen`, `NFCSetupScreen`)
- [ ] Change daily/weekly goals → Analytics health-score targets shift accordingly.
- [ ] Change timezone → "today"/streak boundaries follow the new zone.
- [ ] Change default timer mode/duration → reflected on the next Create Session.
- [ ] Register an NFC tag, see it listed, delete it.
- [ ] Verify a registered tag → valid; an unknown tag → invalid.

## 8. Cross-cutting
- [ ] No console/red-box errors during any flow.
- [ ] Screen transitions (fade animations) and the drawer overlay behave on all listed screens.
- [ ] Backgrounding the app mid-session and returning keeps the timer state sane.

## 9. Custom Breaks (Countdown only)

**Setup:** until the backend supports breaks, add `EXPO_PUBLIC_MOCK_BREAKS=1` to `frontend/.env` and
restart with `npx expo start --dev-client -c`. Metro should log `[mock-breaks] Custom Breaks mock is ON`.
Use short sessions to keep runs quick (e.g. 10 min, a planned break after 1 min that lasts 1 min).
On **Create Session**, Pomodoro must be **off** for the *Breaks* section to appear.

**Planned break**
- [ ] Add one planned break (after 1 min, 1 min long) and start. After 1 min of focus the break starts
      by itself: ring shows the break countdown labelled **BREAK**, and "Focus resumes with mm:ss left"
      shows the focus time that was left.
- [ ] Pausing during focus delays the break by the paused time (only focus time counts toward it).
- [ ] When the break runs out, focus resumes on its own with exactly that saved time.
- [ ] The planned break does not fire a second time.
- [ ] End the session: the summary shows **six** cards — **Focus Time**, **Break Time**, **Breaks Taken**
      (= 1), Focus Score, Apps Blocked, Distractions. Focus Time excludes the break.
- [ ] History shows the session with "· 1 break" on its row.

**On-demand breaks**
- [ ] Set *Max breaks* = 3 and *Max total* = 10 min. During focus, **Take a break** appears next to Pause.
- [ ] Tap it: the sheet offers 5 / 10 / 15 min + Custom, with 15 disabled (longer than the 10 min left).
      Take 5 min → the break starts only after the server confirms.
- [ ] Tap **End break** after about 1 min, open the sheet again: it says 9 min left (only the minute
      actually used counts), so 5 is still available. Take 5 min and let it run out.
- [ ] Open it once more: 4 min left, only Custom (1–4 min) works. Take 4 min and let it run out.
- [ ] Afterwards the button is gone and "You've used all your breaks for this session" shows.
- [ ] The button is hidden while paused and during a break.
- [ ] The summary counts all three breaks (Breaks Taken = 3).

**Ending a break early**
- [ ] Note "Focus resumes with mm:ss left", tap **End break** mid-break → focus resumes with exactly that
      time (not reduced by the break).
- [ ] An on-demand break ended early only uses the time it actually lasted from the allowance,
      rounded up to whole minutes (ended after 2 min 10 s → 3 min used); the rest is given back.
- [ ] Summary **Break Time** shows the actual time on break, not the lengths that were picked.

**App blocking** (needs Screen Time access and at least one app selected)
- [ ] Unlock setting **off**: blocked apps stay blocked during the break; top label reads "Break".
- [ ] Unlock setting **on**: blocked apps open during the break, and are blocked again as soon as focus
      resumes (both when the break runs out and after **End break**).
- [ ] Pausing during focus keeps apps blocked in both cases.

**Notifications & Live Activity** (lock the phone to check)
- [ ] During focus, the next alert is "Break starting" if a planned break comes before the session ends,
      otherwise "Session complete".
- [ ] During a break: "Break ends in 1 minute" (or "in 30 seconds" for breaks of 2 min or less).
- [ ] Live Activity shows **Break** with the break countdown, then switches back to **Focus**.

**Killing the app** (swipe it away from the app switcher, then reopen)
- [ ] Mid-break: reopening returns to the **same break** with the correct time left; afterwards focus
      resumes with the right time. With unlock **on**, apps are unblocked while still in the break.
- [ ] Mid-focus after a planned break: reopening resumes focus with the right time left, and the planned
      break does **not** fire again.
- [ ] Kill mid-break and wait past the break's end before reopening: focus resumes (no break).
- [ ] Notifications and Live Activity match whichever phase it reopens into.
- [ ] A resumed session keeps its real length (not 45 min).

**Pomodoro unchanged**
- [ ] Pomodoro on: no Breaks section on Create Session, no "Take a break" button.
- [ ] Focus/break rounds, app blocking (unblocked in Pomodoro breaks), notifications and Live Activity
      behave as before.
- [ ] Summary shows the usual four cards with **Duration**; History rows have no "· breaks".
- [ ] Killing and reopening mid-Pomodoro resumes the right round with its real number of rounds.

**If the break cards don't appear on the summary:** check the session's History row.
- Row shows "· N breaks" but the summary doesn't → bug in the end-of-session totals (note what you did).
- Row shows no breaks either → no break was recorded (check the mock is on, and that a break actually
  started before you ended the session).

## 10. Focus-Risk warning (`CreateSessionScreen`)

Automated: `npm --prefix frontend test` covers which state renders what (`utils/focusRisk.test.ts`).
Manually, check the real screen:

- [ ] **New account** (< 15 ended sessions): no warning appears, Start works immediately.
- [ ] **Loading:** changing the duration quickly shows no flicker or spinner; the warning (if any)
      appears ~1 s after you stop.
- [ ] **Backend down / airplane mode:** no warning and no error alert; Start still works.
- [ ] **Elevated risk** (an account where long sessions were often abandoned): a dark card appears above
      Start with the suggestion (e.g. "Try 25 minutes?"), the measured figure, and any confidence note.
- [ ] **Use N min** sets the duration to that value and hides the card. **Use Pomodoro** turns Pomodoro on.
- [ ] **Keep my plan** / ✕ hides the card for the rest of this visit to the screen.
- [ ] Start is never disabled or delayed by the warning, with or without NFC.
- [ ] After starting, `GET` the prediction in Mongo (`focusriskpredictions`): its `sessionId` is the new session.

---

## 11. Live Activity & Apple Watch (`ActiveSessionScreen`, `targets/widget`)

Needs a physical iPhone (iOS 18+) paired with an Apple Watch (watchOS 11+), on a development build.
The simulator can't show the Watch Smart Stack. Automated: `npm --prefix frontend test` covers the
tap-link check (`utils/deepLink.test.ts`).

- [ ] **Countdown:** the timer ticks on the Lock Screen, in the Dynamic Island and in the Watch Smart Stack.
- [ ] **Pause** in the app: all three freeze and show "Paused". **Resume:** they tick again.
- [ ] **Countdown runs out with the phone locked** (2-min session, app in the background): the Watch and
      Lock Screen switch to "Session complete" without opening the app.
- [ ] **Pomodoro phase runs out in the background** (1-min work): the card shows "Open Anchor to continue".
      Opening the app shows the right phase and the card ticks again.
- [ ] **Complete a session** in the app: "Session complete" stays on the Watch and Lock Screen for ~15 min.
- [ ] **Abandon a session:** the card disappears at once.
- [ ] **Tap** the card (Lock Screen, Dynamic Island) from the Dashboard or another screen: the app opens on
      the running session. No duplicate or frozen session.
- [ ] **Cold launch** from a tap (app killed mid-session): the session resumes as before.
- [ ] **Watch tap:** note what watchOS shows (full-screen view / "Open on iPhone").
- [ ] **Safari** with no live session: `anchor://session` does nothing. `anchor://session?id=x` and
      `anchor://other` are ignored even with a live session.
- [ ] **Settings → Privacy → Hide session names** on, then start a session: "Focus session" shows on every
      surface. Turning it on mid-session takes effect from the next session.
- [ ] **No buttons** on any Live Activity surface (a session can only be ended in the app).
- [ ] **iOS 16.2–17 device** (if available): Lock Screen and Dynamic Island still work; nothing crashes.

## 12. Focus Modes (`CreateSessionScreen`, `ActiveSessionScreen`, `anchor-app-presence`)

Rules: `docs/focus-modes.md`. **Rebuild the dev client first** (`npx expo run:ios`): Strict needs the new
native module `anchor-app-presence`. Allow notifications to see the Strict warning. Short sessions help
(e.g. 5 min, or Pomodoro 15 / 3). **The app must talk to a backend with Focus Modes** (this branch deployed,
or run locally): an older backend ignores the mode, so Strict never gets a strike there.

**Picking a mode**
- [ ] New Session shows Easy / Medium / Strict. Hard isn't shown.
- [ ] Fresh install, no blocked apps set up: New Session opens on Easy.
- [ ] Fresh install, with Screen Time access and blocked apps already chosen: New Session opens on Medium.
- [ ] Pick Strict, close New Session, open it again: it opens on Strict.
- [ ] Medium without Screen Time access: Start shows "Screen Time access needed"; "Allow access" opens the iOS prompt. The session doesn't start.
- [ ] Medium with access but no apps chosen: Start shows "Choose apps to block"; "Choose apps" opens the picker. The session doesn't start.
- [ ] Same two checks with "Start with NFC": the alert shows before the NFC scan.
- [ ] Medium with access and apps chosen: starts normally. Easy and Strict start without any Screen Time setup.
- [ ] The Screen Time card and "Unlock blocked apps during breaks" show only for Medium.

**Shield** (Screen Time access and at least one app selected)
- [ ] Medium, Countdown and Pomodoro: selected apps are shielded during focus. Top label "MEDIUM MODE", status "Locked".
- [ ] Easy and Strict: nothing is shielded. Status reads "Focusing".
- [ ] Easy and Medium: Stop early → the session is abandoned as before, with no strike in History.
- [ ] Easy and Strict: no blocked-apps card and no blocked-attempts row on the session screen or the summary.

**Stopping** (register an NFC tag first)
- [ ] Easy and Medium, with a tag: Stop early → "End Session?" → "End Session". No tag scan.
- [ ] Easy, Medium and Strict: let the timer finish, tap Stop → "View Summary" opens the summary. No tag scan.
- [ ] The session screen never says "NFC tag required to stop" for Easy, Medium or Strict.
- [ ] A session with no mode (started on an older build, then resumed): Stop still asks for the tag.
- [ ] Start with NFC still works in every mode.

**Summary**
- [ ] The summary shows "EASY MODE" / "MEDIUM MODE" / "STRICT MODE" above the title.
- [ ] Strict, airplane mode on, Stop early → "End anyway": the summary still shows the strike, score 0 and "This session doesn't count toward your streak."

**Strict: leaving and locking**
- [ ] Leave for about 5 s (home screen, or another app) and come back: the session continues, and the warning notification is removed.
- [ ] Leave for 15 s: a "Come back to Anchor" notification arrives. The session ends: the result screen says "Session ended: strike" and "You left Anchor for more than 10 seconds", score 0. History shows a **Strike** pill and "· Strict".
- [ ] Lock the phone for a minute, then unlock: the session continues, with no notification.
- [ ] Open another app, lock the phone within 5 s, unlock (you land in that app) and stay: the warning arrives, and the session ends with a strike 10 s after leaving.
- [ ] Pull down Control Center or Notification Center for 15 s: the session continues.
- [ ] Leave during a Pomodoro break or a Custom Break: allowed. Come back before it ends, or within 60 s after it ends: nothing happens.
- [ ] Start a Custom Break of 1 min, leave at once, stay away until about 2 min 30 s: a "Come back" notification arrives when the break ends. Come back: no strike yet ("unknown": Anchor was only watched for about 30 s). That's expected until late lock delivery is trusted (see below).
- [ ] Leave during focus for 15 s with the passcode **off**: no strike, no warning ("unknown").
- [ ] Pause, then leave for 15 s: a strike.
- [ ] Leave in the last few seconds of a Countdown: the session completes normally.

**Strict: in-app and ending**
- [ ] The minimise chevron is hidden during focus and shown during a break. Minimise during a break: when focus resumes, the session screen comes back by itself.
- [ ] Stop early: a warning about the strike appears. "Keep Going" cancels. "End anyway" gives a strike with "You ended a Strict session early".
- [ ] With an NFC tag: Stop early → warning, then "End anyway" ends it with a strike. No tag scan.
- [ ] Let a Strict session finish: completed, with a normal score and the streak updated.

**Strict: app killed**
- [ ] Mid-focus, swipe Anchor away in the app switcher, wait 15 s, relaunch: the strike summary shows once ("Finished while Anchor was closed"), and History shows the strike.
- [ ] Mid-focus, lock the phone, kill Anchor from Xcode, relaunch: the session resumes, with no strike.
- [ ] Mid-focus, swipe Anchor away and relaunch within 8 s: the session resumes, with no strike.
- [ ] A Strict strike from the app switcher: no "session complete" notification at the planned end, and no Live Activity left on the Lock Screen.

**Offline ends**
- [ ] Easy (or Medium), airplane mode on, Stop early → End: the summary shows. Kill Anchor, turn airplane mode off, relaunch: the session isn't resumed or completed; History shows it abandoned with its real time.

**Strict: offline strikes**
- [ ] Airplane mode on, Stop early → "End anyway": the summary shows the strike. Turn airplane mode off and bring Anchor back to the foreground: History shows the strike (once), not an active session.
- [ ] Airplane mode on, leave for 15 s, come back: the strike summary shows. Kill Anchor, turn airplane mode off, relaunch: the session isn't resumed or completed, and History shows the strike.

**Late lock delivery** (decides `TRUST_LOCK_DELIVERY_AFTER_PAUSE` in `utils/presence.ts`)
- [ ] Lock detection test screen, Record on: open another app for 2 min, lock the phone for 30 s, unlock, come back to Anchor. The timing line should show `lock +150 s (late, from +30 s)` or similar. If the lock shows up late like that every time, late delivery works and the flag can be turned on, so long absences after a break get decided too.

**Lock detection on a real iPhone** (dev build; Settings → Developer → Lock detection test → Record on)

Read the result in the test screen after each case. Note anything that isn't the expected result, with its "why" line and its timing line (`bg · lock · public lock · watched to · closed`, in seconds after leaving).
- [ ] Lock from Anchor for 5 s, then unlock → `LOCKED`.
- [ ] Lock for 30 s → `LOCKED`.
- [ ] Lock for 10 min → `LOCKED`.
- [ ] Open another app for 5 s, come back → `LEFT` (about 5 s).
- [ ] Open another app for 15 s → `LEFT`.
- [ ] Open another app for 60 s → `LEFT`.
- [ ] Open another app, lock the phone within 5 s, unlock, come back → `LEFT`, why "Left, then locked … later".
- [ ] Lock from Anchor several times: the timing line's `lock` is always within +3 s. If it's ever later, raise `LOCK_FROM_ANCHOR_MS` in `utils/presence.ts`.
- [ ] Pull down Notification Center for 15 s → `LOCKED` or `STAYED` (iPhone shows the Lock Screen there; either way, no strike).
- [ ] Open Control Center for 15 s → `STAYED`.
- [ ] Swipe Anchor away in the app switcher, then relaunch → `LEFT` ("swiped away"), with a `closed` time.
- [ ] Open another app, then swipe Anchor away within 5 s, then relaunch → `LEFT` ("swiped away").
- [ ] Leave the screen on in Anchor until auto-lock locks it, wait 1 min, unlock → `LOCKED`.
- [ ] Open another app for 3 min, then lock the phone, then come back → `LEFT` (the lock came after the window).
- [ ] **Turn the passcode off**, then repeat: lock for 30 s, and open another app for 15 s. Note whether the lock shows `LOCKED`. If it does, `TRUST_LOCK_WITHOUT_PASSCODE` can be turned on. Until then, the other app shows `UNKNOWN`.
- [ ] **Stop condition:** if locking the phone ever shows `LEFT`, stop. Send the log before Strict is changed to use it.
- [ ] In a release (TestFlight) build, Settings has no Developer section.

**Strikes elsewhere**
- [ ] After a strike, the Dashboard's today score and streak are unchanged. Analytics' average score ignores it.
- [ ] AI Insights' session list shows "strike" for it.
- [ ] A Strict session started from a Planner block or a Routine, ended with a strike: the block / routine isn't marked done.

**Compatibility** (before release)
- [ ] An older App Store build (no Focus Modes) against the new backend: start, block apps, stop with the tag, History and summary all work as before, with no strikes.
- [ ] Deploy the backend before the app build: the new app against the old backend still works, but Strict never strikes.
- [ ] Medium: after any end (Stop, strike in another session, kill and relaunch), no app stays shielded.

## 13. Gamification: Focus Streak, Milestones, Profile (`docs/gamification.md`)

The server decides all of these; the app only shows them. Several checks need past days. The server
uses its own clock and refuses backdated sessions, so neither changing the phone's date nor sending an
old `startedAt` works. On a test backend, insert finished sessions for past days straight into the
`sessions` collection (`status: 'COMPLETED'`, `dateStr`, `actualDurationSec`, `startedAt`, `endedAt`; see
`seed` in `backend/test/milestones.test.js`). Check each number against `GET /api/streak`.
Days before `STREAK_RELEASE_DATE` (`backend/constants/streak.js`) use the old rule: any completed
session counts, and there are no freezes.

**What counts as a focus day**
- [ ] A completed 15-minute Countdown makes today a focus day. The summary says "Day N. Streak extended."
- [ ] A completed 10-minute session counts in History, but the streak doesn't change and there is no "extended" line.
- [ ] A second qualifying session on the same day: the streak doesn't change and there is no "extended" line.
- [ ] Ending a 30-minute session early at 20 minutes: no streak change, no "extended" line.
- [ ] Easy and Medium: Stop at 20 of 30 minutes. History shows it as ended early (no score), not completed.
- [ ] Strict or Hard strike: "This session doesn't count toward your streak." The streak doesn't change.
- [ ] Easy, Medium, Strict and Hard sessions that complete each count.
- [ ] Pomodoro: 3 × 5 min focus (15 min focus in total) counts; 2 × 5 min doesn't. Breaks never count.
- [ ] Custom Breaks: 15 min focus plus a 10 min break counts; 10 min focus plus a 10 min break doesn't.
- [ ] A Study Planner session and a Routine session that complete both count.
- [ ] **Past midnight:** start a 20-minute session at 23:50 and finish it after midnight. Before it ends, the streak
      doesn't drop. After it ends, yesterday counts and today is still open.

**Freezes (Daily)**
- [ ] After 7 focus days in a row from the release day on, the Dashboard shows 1 freeze (snowflake), and the Profile shows "1 of 2 freezes".
- [ ] After 14 days, 2 freezes. After 21, still 2.
- [ ] Miss one day with a freeze: the next time the app opens, the Dashboard shows "A freeze kept your N-day streak alive."
      The streak hasn't grown. Freezes went down by 1.
- [ ] Leave the Dashboard and come back, then kill and relaunch the app: the note doesn't show again.
- [ ] Miss more days than you have freezes: the streak is 0, freezes are 0, no freeze note, and the Profile's best streak is unchanged.
- [ ] Streak-at-risk push (Notifications on, reminder hour + 1): sent with no focus day today and no freeze, not sent with a freeze.

**Goal modes (Settings → Streak goal)**
- [ ] The sheet shows what the streak will become and on which Saturday. Save is disabled for the current goal.
- [ ] Choose Weekly · 3. The row reads "Weekly · 3 days from <Saturday>". The Dashboard still shows days until that Saturday.
- [ ] Before Saturday, choose Weekly · 4: the waiting change is replaced. Choose Daily: "Keeps your current goal", and the change is cancelled.
- [ ] After the Saturday: the streak is in weeks on the Dashboard, the summary ("Week N. Streak extended." when the target is reached), the Profile and Analytics.
- [ ] In Weekly mode, the freezes still show on the Dashboard and the Profile ("Freezes are kept…"), and a missed day doesn't use one.
- [ ] Weekly streak-at-risk push: sent only when every day left this week is needed to reach the target.
- [ ] Calendars (History, Planner) start the week on Saturday.

**Offline and deleting**
- [ ] Airplane mode mid-session, finish it: the summary shows the last streak the server sent, with no "extended" line. Back online
      and foregrounded: the streak updates, and the Profile shows any milestone the session earned.
- [ ] Airplane mode **before** tapping Start (Countdown, no break plan): the session runs, but it is **not saved** and never counts.
      This is a known gap (see the review notes); note the result.
- [ ] Delete a completed session from the middle of the streak in History: the streak is recounted (it may drop, or use a freeze). Longest streak stays.
- [ ] Kill the app mid-session and relaunch after the planned end: the "finished while closed" summary shows the streak line and milestones.

**Time zones**
- [ ] Change the phone's time zone east (e.g. London → Tokyo), relaunch: Settings' timezone follows, and today's boundary moves with it at once.
- [ ] A session at 23:30 local counts for that day, not the next.
- [ ] After midnight, with yesterday missed, set the phone to a zone where it is still yesterday (Settings → General →
      Date & Time), with or without relaunching Anchor, and complete a session: it counts for **today**, not yesterday.
- [ ] Move the phone's zone west after a session in the old zone: for 24 hours sessions are dated by the old zone's
      day; after that, by the new zone's.
- [ ] A new account in the Americas: the first evening session counts for that local day (not the next UTC day).

**Milestones and Profile**
- [ ] Drawer → tap the name: the Profile opens (avatar, name, email, member since). Change password, sign out and delete account are only in Settings.
- [ ] Sessions and Total focus count completed sessions only; they match `GET /api/user/stats`, including accounts with more than 100 sessions.
- [ ] Best streak and the streak card match `GET /api/streak` (`longest`, `current`, `freezes`).
- [ ] An account with old history: the first Profile visit shows past milestones as earned, and no session summary announces them.
- [ ] First completed session of 15 minutes or more: the summary shows "Milestone: First Drop". No popup or animation.
      A completed 10-minute session earns nothing.
- [ ] Start a session by tapping your registered NFC tag and complete 15 minutes or more: "Milestone: Hands-On". A session with no tag doesn't earn it.
- [ ] Unbroken Chain: 10 completed sessions of 15+ minutes in a row. A completed shorter one doesn't count or break the chain; an early end restarts it.
- [ ] Weekly with a goal of 5+ days: Steady Week after the first week met, Moored after 5. With a goal of 1–4 days, the
      Profile shows them locked ("…with a goal of 5+ focus days a week"), however many weeks are met.
- [ ] A 90-minute session completed: "Milestone: Deep Dive". Ended early at 89 minutes: no milestone.
- [ ] Locked milestones are dimmed, with their requirement and progress ("6.5 of 10 hours"). Holding the Line and Iron Grip say "Not counted yet".
- [ ] Delete the sessions that earned a milestone: it stays earned.
- [ ] Two sessions finished while Anchor was closed, both earning milestones: the one summary lists both sets, each once.
- [ ] VoiceOver reads each milestone row and the freeze count.

**Compatibility** (before release)
- [ ] An older App Store build against the new backend: sessions start and end, the Dashboard and summary show a streak, Settings saves, and nothing errors.
- [ ] Each Focus Mode, Pomodoro, Custom Breaks, a Planner session and the Live Activity (Lock Screen, Dynamic Island, Watch) work as in sections 9, 11 and 12.
- [ ] Sign out and in as another account: the Dashboard never shows the previous account's streak.

---

## Results

| Feature area            | Password | Google | Apple | Email-linked | Notes |
|-------------------------|:--------:|:------:|:-----:|:------------:|-------|
| 1. Authentication       |          |        |       |              |       |
| 2. Session loop         |          |        |       |              |       |
| 3. Dashboard & streaks  |          |        |       |              |       |
| 4. Analytics            |          |        |       |              |       |
| 5. History              |          |        |       |              |       |
| 6. AI insights          |          |        |       |              |       |
| 7. Settings & NFC       |          |        |       |              |       |
| 8. Cross-cutting        |          |        |       |              |       |
| 9. Custom Breaks        |          |        |       |              |       |
| 10. Focus-Risk warning  |          |        |       |              |       |
| 11. Live Activity/Watch |          |        |       |              |       |
| 12. Focus Modes         |          |        |       |              |       |
| 13. Gamification        |          |        |       |              |       |

_Tester: _______  Device / OS: _______  Build: _______  Date: ________
