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

Go through the whole list once by day and once at night (the phone's Dark setting), see section 16.

Mark each row ✅ pass / ❌ fail / — n/a, and note anything surprising.

---

## 1. Authentication (`LoginScreen`, `SignUpScreen`)
- [ ] Sign up / sign in succeeds and lands on the Dashboard.
- [ ] Email-linked: signing in with a social provider using an existing password email reuses the same
      account (same data, same history — no duplicate/empty account).
- [ ] Kill and relaunch the app → session is restored (token refresh), no re-login required.
- [ ] Log out → returns to Login; protected screens are no longer reachable.

## 2. Session loop (`CreateSessionScreen`, `ActiveSessionScreen`, `SessionCompleteScreen`)
**New Session** (automated: `utils/sessionSetup.test.ts` covers the duration steps, breaks summary and category choice)
- [ ] The main screen shows the subject pills, the ring, three rows and Start. Without the warning card it fits a normal
      iPhone without scrolling. On a small phone or with large text it scrolls and Start stays visible.
- [ ] No categories yet: the category step opens first. Creating one goes to New Session.
- [ ] Start a session, then open New Session again: the same category is selected.
- [ ] Type a name, then tap another subject: the name stays.
- [ ] "+" opens the category step; back returns to New Session. Deleting the selected category selects another.
- [ ] Start from a planner block and from a Dashboard suggestion: the banner, category, name and length are pre-filled.
- [ ] − / + go to the previous or next multiple of 5 and stop at 5 min and 8 h 55. The ring is full from 60 min.
- [ ] Tap the ring: the Time sheet opens with the wheels on the current duration, every time it's opened.
- [ ] Drag a wheel down slowly and fast: the sheet doesn't move or close. Dragging the title down still closes it.
- [ ] Done saves the time and is disabled at 0 min. Closing the sheet another way keeps the old time.
- [ ] Every other sheet (Settings, Notifications, Memory, Planner, Study, a course, Breaks, Focus mode, Focus Coach) closes with a swipe down that starts anywhere on it. One too tall for the screen scrolls first, and closes from its top.
- [ ] Session defaults with Pomodoro on: New Session opens on Pomodoro, except when a length is pre-filled.

**Session**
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
- [ ] With Apple Calendar on, finish a session, then delete it in Calendar or with Settings → Delete all sessions: it isn't under Today on the Dashboard. Your own calendar events still are.
- [ ] Delete one session in the Calendar tab: its copy stays in the Anchor calendar in Apple Calendar.
- [ ] Settings → Delete all sessions: the alert says how many copies go from Apple Calendar. Cancel keeps everything. Delete all removes them, also copies of sessions deleted earlier, and keeps an event you added to the Anchor calendar yourself. With no copies or no Calendar access, the alert doesn't mention them.
- [ ] Delete the whole Anchor calendar in Apple Calendar, then finish a session: a new Anchor calendar with the copy appears.

## 4. Analytics (`AnalyticsScreen`)
- [ ] Day / Week / Month switch the data and the bars. Tapping them quickly ends on the last one tapped. The bars grow only the first time a period loads.
- [ ] Week ends with "Today". Day names its hours in the phone's 12-hour or 24-hour format.
- [ ] The three rows open Focus health, Recall Cards and Temptations. A new account shows "0 hours", "—" in the numbers and no bars.
- [ ] Airplane mode, a period not opened before: "Couldn't load your focus time. Tap to try again."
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
- [ ] Change default timer mode/duration → reflected on the next Create Session. A time set on the dial lasts only for that visit, and survives going to "Add an NFC tag" or the scan and back.
- [ ] Register an NFC tag, see it listed, delete it.
- [ ] Verify a registered tag → valid; an unknown tag → invalid.

## 8. Cross-cutting
- [ ] No console/red-box errors during any flow.
- [ ] The bottom bar (Home, Calendar, Start, Study, Profile) opens the first screen of each tab. There is no drawer and no menu button.
- [ ] The bar shows on Home, Calendar, Study, Study Planner, Profile, Milestones, Analytics, AI Insights and Settings, with the right tab on. Other screens have no bar and a back button.
- [ ] Opening a screen slides it in from the right over the one before, which moves a little left and darkens. Back does the same the other way. No blank frame, flash or jump.
- [ ] Swipe from the left edge: the screen follows the finger, with the one below behind it. Let go early and it returns; past the middle, or with a flick, it goes back.
- [ ] Tap quickly: a double tap opens a screen once, and Back in the middle of a slide turns it round.
- [ ] Scroll a page, open something from it and go back, or change tabs and return: it is where you left it, and new data (a finished session, a saved plan) shows.
- [ ] Scroll down on a tab, then tap the iPhone's status bar: the page goes to the top.
- [ ] New session → Start with NFC → back: the setup is as you left it. Study session with Recall Cards: back from the scan shows the setup, not the cards.
- [ ] Plan my study → make a plan → back: the tasks open for editing, and continuing does not add them twice.
- [ ] Reduce Motion on: screens change without a slide.
- [ ] Minimise a session: the pill sits above the bar on every screen, and the last item of a page can still be scrolled clear of it.
- [ ] Backgrounding the app mid-session and returning keeps the timer state sane.

## 9. Custom Breaks (Countdown only)

**Setup:** until the backend supports breaks, add `EXPO_PUBLIC_MOCK_BREAKS=1` to `frontend/.env` and
restart with `npx expo start --dev-client -c`. Metro should log `[mock-breaks] Custom Breaks mock is ON`.
Use short sessions to keep runs quick (e.g. 10 min, a planned break after 1 min that lasts 1 min).
On **New Session**, open **Breaks** and choose **My own**.

**Breaks sheet**
- [ ] "Add a break" shows the two steppers only when tapped. The On-demand steppers show only with the switch on,
      starting at 2 breaks and 10 min.
- [ ] The Breaks row reads "None", "Pomodoro, 25 / 5", "1 planned", "When I ask" or "1 planned, when I ask".
- [ ] Set up breaks, switch to Pomodoro or None, then back to My own: the breaks are still there.
- [ ] Shorten the session below a planned break: the row reads "Check your breaks" and Start explains the problem.

**Planned break**
- [ ] Add one planned break (after 1 min, 1 min long) and start. After 1 min of focus the break starts
      by itself: the boat sails in, the dial shows the break countdown over the word "break", and "Focus resumes with mm:ss left"
      shows the focus time that was left.
- [ ] Pausing during focus delays the break by the paused time (only focus time counts toward it).
- [ ] When the break runs out, focus resumes on its own with exactly that saved time. The boat sails away, the water rises, and the focus time fades in. The countdown doesn't wait for it.
- [ ] The planned break does not fire a second time.
- [ ] End the session: the summary shows two lines of numbers: **Focus time** and **Focus score**, then **Breaks taken** (= 1) and **Break time**.
      Focus time excludes the break.
- [ ] History shows the session with "1 break" on its row.

**On-demand breaks**
- [ ] Turn **On-demand breaks** on and set *Max breaks* = 3 and *Max total* = 10 min. During focus, **Take a break** appears above Pause.
- [ ] Tap it: the sheet offers 5 / 10 min + Custom, and no 15 (longer than the 10 min left).
      Choose 5 min and tap "Start 5 min break" → the break starts only after the server confirms.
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
- [ ] During focus, the next alert is "Time to come up for air" if a planned break comes before the session ends,
      otherwise "Session complete".
- [ ] During a break: "1 minute of break left" (or "30 seconds of break left" for breaks of 2 min or less).
- [ ] Settings → Notifications → "Alerts during a session" off: none of these arrive, also when it is turned
      off during the session. The Strict warning still does.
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
- [ ] Breaks set to Pomodoro: the ring shows the total focus time, − / + change the rounds (1–4) and tapping the ring
      opens the Breaks sheet. The session has no "Take a break" button.
- [ ] Focus/break rounds, app blocking (unblocked in Pomodoro breaks), notifications and Live Activity
      behave as before.
- [ ] Summary shows one line of numbers (**Focus time**, **Focus score**) and no break numbers; History rows say nothing about breaks.
- [ ] Killing and reopening mid-Pomodoro resumes the right round with its real number of rounds.

**If the break numbers don't appear on the summary:** check the session's History row.
- Row shows "N breaks" but the summary doesn't → bug in the end-of-session totals (note what you did).
- Row shows no breaks either → no break was recorded (check the mock is on, and that a break actually
  started before you ended the session).

## 10. Focus-Risk warning (`CreateSessionScreen`)

Automated: `npm --prefix frontend test` covers which state renders what (`utils/focusRisk.test.ts`).
Manually, check the real screen:

- [ ] **New account** (< 15 ended sessions): no warning appears, Start works immediately.
- [ ] **Loading:** changing the duration quickly shows no flicker or spinner; the warning (if any)
      appears ~1 s after you stop.
- [ ] **Backend down / airplane mode:** no warning and no error alert; Start still works.
- [ ] **Elevated risk** (an account where long sessions were often abandoned): a coral note appears above
      Start with the suggestion (e.g. "Try 25 minutes?"), the measured figure, and any confidence note.
- [ ] **Use N min** sets the duration to that value and hides the note. **Use Pomodoro** sets Breaks to Pomodoro.
- [ ] **Keep my plan** / ✕ hides the note for the rest of this visit to the screen.
- [ ] Start is never disabled or delayed by the warning, with or without NFC.
- [ ] After starting, `GET` the prediction in Mongo (`focusriskpredictions`): its `sessionId` is the new session.

---

## 11. Live Activity & Apple Watch (`ActiveSessionScreen`, `targets/widget`)

Needs a physical iPhone (iOS 18+) paired with an Apple Watch (watchOS 11+), on a development build.
The simulator can't show the Watch Smart Stack. Automated: `npm --prefix frontend test` covers the
tap-link check (`utils/deepLink.test.ts`).

- [ ] **Countdown:** the timer ticks on the Lock Screen, in the Dynamic Island and in the Watch Smart Stack.
- [ ] **Pause** in the app: all three freeze and show "Paused". **Resume:** they tick again.
- [ ] **The water after a pause:** pause halfway through, wait a minute, resume. The water on the Lock Screen and the bar in the open Dynamic Island carry on from where they stood. They don't jump back or start again. The same after a break, for the focus time that is left.
- [ ] The card is light by day and dark at night, or as chosen in Settings → Appearance (new build). The Dynamic Island and the Watch are always dark.
- [ ] Break: the boat sits on the wave. Pomodoro: one circle for each round, the running one half full.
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
- [ ] The Focus mode row opens a sheet with Easy / Medium / Strict, each with its description. Hard shows only with a
      registered tag, on a phone with NFC and a build with the shield extensions.
- [ ] Fresh install, no blocked apps set up: New Session opens on Easy.
- [ ] Fresh install, with Screen Time access and blocked apps already chosen: New Session opens on Medium.
- [ ] Pick Strict, close New Session, open it again: it opens on Strict.
- [ ] Medium without Screen Time access: Start shows "Screen Time access needed"; "Allow access" opens the iOS prompt. The session doesn't start.
- [ ] Medium with access but no apps chosen: Start shows "Choose apps to block"; "Choose apps" opens the picker. The session doesn't start.
- [ ] Same two checks with "Start with NFC": the alert shows before the NFC scan.
- [ ] Medium with access and apps chosen: starts normally. Easy and Strict start without any Screen Time setup.
- [ ] Tap "Blocked apps": the picker opens with its categories. Swipe it away or cancel, then tap again: it opens every time.
- [ ] "Blocked apps" (Focus mode sheet) and "Unlock apps during breaks" (Breaks sheet, My own) show only for Medium and Hard.
- [ ] Tap "Blocked apps": the sheet closes, then the Screen Time picker opens. The row shows the new selection afterwards.

**Shield** (Screen Time access and at least one app selected)
- [ ] Medium, Countdown and Pomodoro: selected apps are shielded during focus. Top label "Medium mode", status "Locked".
- [ ] Easy and Strict: nothing is shielded. Status reads "Focusing".
- [ ] Easy and Medium: Stop early → the session is abandoned as before, with no strike in History.
- [ ] Easy and Strict: no blocked-apps card and no blocked-attempts row on the session screen or the summary.

**Stopping** (register an NFC tag first)
- [ ] Easy and Medium, with a tag: Stop early → "End Session?" → "End Session". No tag scan.
- [ ] Every mode: let the timer finish. The anchor drops, the wave crosses the screen and the summary opens by itself. No tag scan.
- [ ] Airplane mode on just before the end: the wave waits, then the summary opens.
- [ ] Pomodoro with two rounds: it finishes after the last focus round, without a last break. Also with the phone locked through the end: the scene plays after unlocking.
- [ ] Minimise and let it end: the pill says "Complete", and tapping it plays the scene.
- [ ] Reduce Motion on: 00:00 for a moment, then the summary.
- [ ] The session screen never says "NFC tag required to stop" for Easy, Medium or Strict.
- [ ] A session with no mode (started on an older build, then resumed): Stop still asks for the tag.
- [ ] Start with NFC still works in every mode.

**Summary**
- [ ] The summary shows the session name and the mode under the title ("IELTS writing, Hard mode").
- [ ] Strict, airplane mode on, Stop early → "End anyway": the summary still shows the strike, score 0 and "This session doesn't count toward your streak."

**Strict: leaving and locking**
- [ ] Leave for about 5 s (home screen, or another app) and come back: the session continues, and the warning notification is removed.
- [ ] Leave for 15 s: a "You're drifting" notification arrives. The session ends: the result screen says "Session ended: strike" and "You left Anchor for more than 10 seconds", score 0. History shows a **Strike** pill and "Strict" on its row.
- [ ] Lock the phone for a minute, then unlock: the session continues, with no notification.
- [ ] Open another app, lock the phone within 5 s, unlock (you land in that app) and stay: the warning arrives, and the session ends with a strike 10 s after leaving.
- [ ] Pull down Control Center or Notification Center for 15 s: the session continues.
- [ ] Leave during a Pomodoro break or a Custom Break: allowed. Come back before it ends, or within 60 s after it ends: nothing happens.
- [ ] Start a Custom Break of 1 min, leave at once, stay away until about 2 min 30 s: a "You're drifting" notification arrives when the break ends. Come back: no strike yet ("unknown": Anchor was only watched for about 30 s). That's expected until late lock delivery is trusted (see below).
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
- [ ] After 7 focus days in a row from the release day on, the Dashboard shows 1 freeze (an iceberg), and the Profile shows "1 of 2 freezes".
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

**Calendar paging (like Apple Calendar)**
- [ ] Week: drag the day numbers slowly. They follow the finger with the next week attached; the title and the weekday letters stay put. Let go before half way: they go back. Past half way, or a flick: the title changes at once, the days settle, and the list below pages across after them.
- [ ] Drag the list below instead: it follows the finger, and the days page after it. The ‹ › buttons move both together.
- [ ] Month: the same, and the card's height eases between months of 5 and 6 weeks. Tap a muted day of the next month: it pages there with that day selected.
- [ ] Day: the title changes and the list pages.
- [ ] Flick several times quickly, and grab a page in the middle of its slide: no jump, no flicker, no blank page.
- [ ] Swiping left on a session row still shows Delete, scrolling up and down still works, and a swipe from the left edge still goes back.
- [ ] Reduce Motion on: the range changes without a slide.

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
- [ ] Profile tab: the Profile opens (initial, name, "Since September 2026"). Its card shows the newest four milestones and the next one. Change password, sign out and delete account are only in Settings.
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
- [ ] Milestones screen: earned ones show their picture and date, locked ones a padlock and their progress ("6.5 of 10 h"). A tap opens the requirement. Holding the Line and Iron Grip say "Not counted yet" where shield taps can't be counted.
- [ ] Delete the sessions that earned a milestone: it stays earned.
- [ ] Two sessions finished while Anchor was closed, both earning milestones: the one summary lists both sets, each once.
- [ ] VoiceOver reads each milestone and the freeze count.

**Temptations Resisted** (iPhone; the app names need a new EAS build)
- [ ] Medium: open a blocked app 3 times (more than 5 s apart, tapping OK each time) and finish the session: "You reached for blocked apps 3 times and stayed anchored."
- [ ] Tapping OK, reopening the app and tapping again within 5 seconds counts once. Two different apps count separately.
- [ ] Medium: after quick repeat taps and a Custom Break with taps in it, "Blocked attempts" on the session screen and the total on the summary are the same. Also when ended early.
- [ ] No attempts: "Not a single reach. Fully anchored."
- [ ] Easy, Strict, a session ended early and a strike show no line, and don't change the total.
- [ ] Attempts during a Custom Break that keeps apps blocked don't count.
- [ ] New build: the summary lists each app with its icon, name and count. An app blocked through a category may show the category. Websites show too.
- [ ] Analytics shows the total and the past week's top 3 apps. Milestones shows the progress on Holding the Line and Iron Grip ("3 of 50").
- [ ] Kill Anchor mid-session, make attempts, relaunch after the end: the summary counts them, once.
- [ ] Airplane mode at the end: the line shows, and reconnecting doesn't count the session again.
- [ ] Another account on the same phone starts from its own total.
- [ ] Hard still gives a strike on the 3rd attempt.
- [ ] Hard strike, 3 tries on one app: the summary lists that app with "3 times" under "What you tried to open". One try on each of 3 apps: all three, "1 time" each. Also when Anchor was closed past the end. The total in Analytics doesn't change. A strike in Strict shows no list.
- [ ] Hard strike with Anchor closed until after the planned end, and offline: the strike is still given.
- [ ] Hard: a tap during a Custom Break that unlocks apps doesn't count; in one that keeps them blocked it does.
- [ ] Medium and Hard with attempts: the session screen counts them, but the server gets no `POST /sessions/:id/log`, and History shows no blocked attempts.

**Recall Cards** (needs a backend with `/api/recall`)
- [ ] New Session shows Study / Other at the top, Study the first time and then the last choice. Not shown for a Study Planner block.
- [ ] Complete a Study session: the summary asks "What's one thing you learned?". Other, ended early, a strike or an offline end: it doesn't.
- [ ] The keyboard doesn't cover the input or Save. Return closes the keyboard. Done leaves without a card.
- [ ] Save a note: an AI question appears. Try "Use this question", "Edit question" and "Keep my note" on three sessions.
- [ ] An Arabic note gets an Arabic question, shown right to left.
- [ ] With no `GEMINI_API_KEY`: the question is "What did you learn in … on …?" and can still be edited.
- [ ] Airplane mode, then Save: an error shows, the note is kept, and saving works once back online.
- [ ] The next day, start a Study session: the warm-up shows the card before the NFC scan. An Other session or an AI suggestion shows none.
- [ ] Got it: due again 3 days after it was created. Forgot: due again tomorrow. Skip: still due.
- [ ] With 5 cards due, the warm-up shows 3. The back arrow returns to New Session with the setup kept.
- [ ] Airplane mode in the warm-up: "Couldn't save your answer". Retrying online counts once; skipping starts the session.
- [ ] Analytics shows Study and Other time, and its Recall accuracy row opens the totals with accuracy by week.
- [ ] Against an older backend: no note, no warm-up, no stats card, and sessions start and end as before.

**Compatibility** (before release)
- [ ] An older App Store build against the new backend: sessions start and end, the Dashboard and summary show a streak, Settings saves, and nothing errors.
- [ ] Each Focus Mode, Pomodoro, Custom Breaks, a Planner session and the Live Activity (Lock Screen, Dynamic Island, Watch) work as in sections 9, 11 and 12.
- [ ] Sign out and in as another account: the Dashboard never shows the previous account's streak.

## 14. Study and the planner (`StudyScreen`, `PlannerScreen`, `PlanInputScreen`, `PlanReviewScreen`, `PlanPreviewScreen`, `StudyHoursScreen`)
(automated: `utils/plan.test.ts` covers the next block, what is left and the next deadline)
- [ ] Study with no course: the sentence and "Add a course". One course: one wide tile. Two: side by side. Three: the third under them, and no "Add a course".
- [ ] Add a course: the keyboard doesn't cover the button, and the new tile shows at once. The count says "1 of 3", "2 of 3".
- [ ] No plan: "No study plan yet", no Start and no "Open plan". Every session done or skipped: "Nothing left to study" and "Open plan".
- [ ] With a plan: "Up next" is the same session as the first one left on the Planner. Start opens New Session filled in with it.
- [ ] While a planned session runs, "Up next" and its Planner row show "Open", which returns to it.
- [ ] Airplane mode, first open: "Couldn't load your plan. Tap to try again." and "Tasks unavailable" on the tiles. Pulling down once online fixes both.
- [ ] "Next deadline" on Study and on Home is the same task (Home only looks 14 days ahead).
- [ ] Swipe down on any part of the octopus's sheet, also on a row and near the bottom: it follows the finger and closes, and no row opens. A short pull springs back. A tap on a row still works.
- [ ] The octopus on Study and AI Insights: Focus Coach opens the coach, Ask anything opens the chat. Your courses opens Study from AI Insights. On Study it opens the course; with two or three it lists them first; with none it opens Add a course.
- [ ] Tap the octopus many times quickly, and a row of its sheet many times: one sheet or screen opens, and the app still answers. The same for opening and closing any sheet quickly.
- [ ] Focus Coach: swipe down on a message, on the empty space and on the title closes it. So it does on plain text in the other sheets (Focus health, a milestone). In the coach, the conversation closes it while it fits, also after the keyboard was open. A long one first scrolls to its top; the header always closes it.
- [ ] Every wait shows the porthole with the sea in it: Analytics periods, pull to refresh, buttons that are working.
- [ ] Plan from a sentence: Continue shows "Reading your tasks…", then the tasks. Add manually opens one empty task.
- [ ] Check your tasks: taps change the subject and type, the date sheet has no past days, − and + step 15 minutes. A task without a subject or name blocks "Make my plan", and the button says why.
- [ ] Edit tasks from the draft opens the saved tasks, and Make my plan returns to the new draft. Approve returns to the Planner with "Plan saved".
- [ ] Move and skip a session: it gets the tag Moved or Skipped. Moving it into the past or over another one shows why it can't.
- [ ] A missed session: the "See updated plan" note opens a new draft; "Not now" hides it.
- [ ] Study hours: opened from Study, Save returns to Study; opened from the Planner, it returns there. All days off: Save is off.
- [ ] A phone set to 12-hour time: the hours, the rows and the move sheet show AM and PM, and nothing is cut off.
- [ ] The assistant's "Do you want me to add this?": Add saves the task, Edit opens it in Check your tasks.

## 15. A course, its chats, quizzes and cards (`CourseScreen`, `CourseChatScreen`, `QuizScreen`)
(automated: `utils/plan.test.ts` covers the line under the course's name)
- [ ] Each tab empty, full, and in airplane mode ("Tap to try again."). The line under the name says "1 open task, exam on 9 Jan" or "No open tasks".
- [ ] ⋯ opens the menu under the button; a tap outside closes it. Rename: the keyboard doesn't cover Save. Delete asks first.
- [ ] Upload a PDF and a photo: "Reading…", then "Ready, 24 pages". A file that can't be read says why in red.
- [ ] A new chat: the suggestions wrap above the input and disappear after the first question.
- [ ] Ask something from the notes: "From your notes", and (p. N) in the text and the page chips open the page. Ask something else: "General explanation" and "Not from your notes."
- [ ] While an answer is on its way, three dots rise one after the other in a glass bubble. With Reduce Motion they stay still.
- [ ] Type with the keyboard open: the input sits right above it and the last message can still be reached.
- [ ] Thumbs up, then down, then off: the circle follows, and it's still there after reopening the chat.
- [ ] New quiz: Quiz / Flashcards changes the title and the button; − and + stop at 3 and 15. The sheet can't be closed while it's made: swiped down, it comes back up.
- [ ] A quiz without a topic, with a weak topic in My memory: back on Quizzes, the note says which one was added.
- [ ] Take a quiz: Next needs an answer, Previous keeps the answers, Submit needs all of them. 60% or more shows the happy octopus, less the thinking one. Missed questions come first.
- [ ] Flashcards: a tap or Show answer shows the answer, then "I was wrong" and "I was right" appear. Each goes to the question side of the next card. A long answer makes the card taller.
- [ ] Flashcards: Previous card goes back and the mark can be changed, or kept with the link on the right. Skip counts as missed.
- [ ] After the last card: the score, wrong cards first, then skipped. Back on Quizzes, the set says "best 4 of 5"; a new set says "not studied yet".
- [ ] Practice missed shows only the wrong and skipped cards, and the score stays the same. With none left, the button says Start again.
- [ ] Airplane mode at the last card: the score shows with "Your score wasn't saved." Try again saves it once online.
- [ ] While a session runs, the session pill covers neither the chat input nor the quiz buttons.

## 16. The look: day and night, motion, sizes, VoiceOver
**Day and night**
- [ ] On Auto (Settings → Appearance), switch the phone between Light and Dark with Anchor open: every screen, sheet, sticker and the status bar change at once, also in the middle of a session.
- [ ] Night: stars twinkle on the cards with water (Home, Study, Planner, New plan, Profile, quiz result). By day there are none.
- [ ] Night: the app names in Temptations resisted and on the summary stand on a light tile and can be read.
- [ ] The app icon follows Light, Dark and Tinted on the Home Screen.
- [ ] Settings → Appearance, phone on Light: Dark changes the whole app at once, with the status bar, keyboard and alerts ("Delete all sessions", then Cancel). Then Light with the phone on Dark.
- [ ] Back to Auto: the app takes the phone's look at once, and follows the phone again.
- [ ] Kill and relaunch with a look different from the phone's: the opening scene and first screen have the chosen look. Only the launch screen before them follows the phone. Signing out keeps the choice.
- [ ] Change it in the middle of a session: the timer, breaks and blocking go on.
- [ ] New build: the blocked-app screen and the Lock Screen card have the chosen look, also when it changes during a session. On Auto they follow the phone. The Dynamic Island and the Watch stay dark.
- [ ] A build without this (62 or older): the setting works in the app; the blocked-app screen and the Lock Screen card follow the phone.

**Opening and ending**
- [ ] Cold start: the octopus comes up, the anchor goes down, both leave, and the app is there. A tap skips it once the app is ready.
- [ ] A session ends: the anchor tugs, drops and lands, the wave crosses the screen, and the summary is behind it. Nothing has to be tapped.

**Reduce Motion** (Settings → Accessibility → Motion, on)
- [ ] The opening is a still picture for about a second.
- [ ] Water, boats, stars and stickers stand still on every screen. The water in the timer still rises with the time.
- [ ] A break starts and ends without a scene. A session ends with 00:00 for a moment, then the summary.
- [ ] Turning it on and off with Anchor open works at once.

**Sizes**
- [ ] Largest text size: nothing is cut off or overlaps on Home, New session, a running session, Profile and Settings. Long pages scroll.
- [ ] A small iPhone (SE): the last button of every page, sheet and form can be reached, also with the keyboard open.
- [ ] iPad: pages stand in one column in the middle; the bar, the pill, sheets and dialogs are centred too.

**VoiceOver**
- [ ] Every button says what it does. Stickers, water and stars are skipped.
- [ ] The timer is read as one thing, for example "24 minutes 10 seconds remaining", with "paused" or "of the break" when that is so.
- [ ] Calendar: on a finished session, swipe up or down to "Delete" and double-tap. The row goes, and Undo is offered.
- [ ] Notification hours: swipe up or down on the wheel changes the hour.

---

## 17. Widgets and the Start button (`targets/widget`, `modules/anchor-widgets`)

Needs a new build on a physical iPhone. The Start button needs iOS 18. Automated: `npm test` covers the
data (`utils/widgetData.test.ts`), the links (`utils/deepLink.test.ts`), and that the Swift and the app use
the same names (`utils/widgets.test.ts`).

To add them: hold an empty place on the Home Screen → Edit → Add Widget → Anchor. For the Lock Screen: hold
it → Customize → Lock Screen → tap the row under the clock, or one of the two buttons at the bottom.

- [ ] **The gallery** lists Today's goal, Streak, Start a session, Up next, Your week and Ask the assistant.
- [ ] **Today's goal:** the number matches Home. Finish a session: the water and the boat are higher within a few seconds.
- [ ] **Goal reached:** the boat is at the top and "Goal reached" is in the water.
- [ ] **Streak:** the number matches Home. The lantern is lit once today counts. Freezes show only when there are any.
- [ ] **Up next:** today's blocks and events in order, and the next deadline. A block leaves the list when its time is over, without opening the app.
- [ ] **Start on Up next** opens New session filled in with that block. Anywhere else on it opens the calendar.
- [ ] **Your week:** seven drops, today last. They match Analytics.
- [ ] **A running session** replaces Today's goal and Start with the timer. It ticks. Pause, resume and breaks show too. At the end: "Session complete" until the app is opened.
- [ ] **Start a session** opens New session, never a running session by itself. With a session running it opens that one.
- [ ] **Lock Screen circles:** the goal ring, the lantern with the number, and the octopus. The octopus opens the chat.
- [ ] **The Start button** (Lock Screen corner, Control Center, Action button): shows the anchor, not a question mark. Opens New session with the app open, in the background, and closed.
- [ ] **Cold launch** from each widget: the right screen, without the opening scene.
- [ ] **Midnight:** the minutes are back to 0 and the lantern is off the next morning, before the app is opened.
- [ ] **Sign out:** every widget says "Open Anchor". Nothing of the account stays. Tapping one opens the sign-in screen.
- [ ] **Another account** signs in: the widgets show its numbers, never the old ones.
- [ ] **Night:** dark widgets, with a few stars over the water. **Tinted and clear Home Screens:** everything can be read, the pictures keep their shades.
- [ ] **Airplane mode:** the widgets keep what they have.
- [ ] **Safari:** `anchor://start` opens New session and starts nothing. `anchor://start?minutes=600` is ignored.
- [ ] **iOS 16.2–17 device** (if available): the widgets are there, only the Start button is missing.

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
| 14. Study & planner     |          |        |       |              |       |
| 15. Course, chat, quiz  |          |        |       |              |       |
| 16. Look, by day        |          |        |       |              |       |
| 16. Look, at night      |          |        |       |              |       |
| 17. Widgets             |          |        |       |              |       |

_Tester: _______  Device / OS: _______  Build: _______  Date: ________
