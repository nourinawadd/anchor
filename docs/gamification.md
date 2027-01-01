## Gamification Layer

Anchor’s gamification rewards time spent away from distractions, not time spent inside the app. Every feature here follows the same principles:

- **Quiet by default.** No popups, confetti, feeds or extra notifications. Progress shows up where the user already looks: the session summary, home screen and profile.
- **Rewards real behavior.** Only completed, verified focus earns progress. Opening the app doesn’t.
- **Forgiving, not punishing.** One bad day shouldn’t wipe out weeks of effort.
- **No shame.** Slips are framed as information, never as failure.

### 1. Focus Streak

#### Overview

The Focus Streak counts how many consecutive days (or weeks) the user has kept up their focus habit. Built-in protection stops a single missed day from undoing their progress.

#### What counts as a “focus day”

- The user completes at least one session of 15 minutes or longer.
- The session must not be ended early. Early-ended sessions still appear in the user’s history but don’t count toward the streak.
- Days follow the user’s local time zone, so a session at 11:30 PM counts for that day.

#### Streak Freezes

- The user earns 1 freeze for every 7 consecutive focus days.
- They can hold up to 2 freezes at once.
- If they miss a day and have a freeze, it’s used automatically and the streak continues. The next time they open the app, they see a short note: *“A freeze kept your 12-day streak alive.”*
- If they miss a day with no freezes left, the streak resets to 0. Their longest streak is kept permanently.

#### Goal modes

Users choose the mode that fits their life:

| Mode | A streak unit counts when… | Streak measured in |
| --- | --- | --- |
| **Daily** (default) | The user has a focus day | Days |
| **Weekly** | The user hits their chosen number of focus days in a week (e.g. 5 of 7) | Weeks |
- Weekly mode suits students with exam periods, labs or irregular schedules, because the flexibility is built in.
- A mode change takes effect at the start of the next week, so it can’t be used to rescue a streak that’s about to break.

#### What the user sees

- The current streak and available freezes on the home screen.
- Current and longest streak on the profile.
- A one-line streak update on the session summary when a session qualifies (e.g. *“Day 8. Streak extended.”*).

#### Why it matters

Streaks build habits through consistency. Freezes and the weekly mode tackle the main reason streaks fail: one missed day makes users feel they’ve “lost everything”, and they quit.

---

### 2. Temptations Resisted

#### Overview

During a session, every attempt to open a blocked app is quietly counted. When the session ends, the user sees how many times they reached for a distraction and stayed focused anyway.

#### How it behaves

- It counts only during an active focus session, when blocked apps show the shield screen.
- Each time the user opens a blocked app and is stopped by the shield, the count goes up by one.
- Repeated attempts on the same app within a few seconds count once, so mashing the icon doesn’t inflate the number.
- The count is tracked per blocked app.

#### What the user sees

- **Session summary:** a single line such as *“You reached for Instagram 6 times and stayed anchored.”* When several apps were attempted, the summary shows the total with a breakdown by app.
- **Zero attempts:** its own positive message, e.g. *“Not a single reach. Fully anchored.”*
- **Stats:** a running lifetime total, plus the most-attempted apps over the past week. This helps users see which apps pull at them most.

#### Tone

Never judgmental. The count shows the user how often their brain looks for a dopamine hit, and that they resisted it. Higher numbers are presented as resilience, not weakness.

#### Why it matters

This is the feature most directly tied to Anchor’s mission. Brainrot is mostly invisible because the reflex to check a phone happens without thinking. Turning those reflexes into a number makes the habit visible and gives the user a concrete win every session.

---

### 3. Recall Cards (study sessions only)

#### Overview

After a study session, the user can save one thing they learned. Anchor turns it into a short question and asks it back over the following days. This builds long-term memory through retrieval practice and spacing.

#### Session type

- A new step comes before the existing session details screen: **“What kind of session is this?”**
    - **Study**
    - **Other** (work, reading, chores, creative work, etc.)
- After the user picks a type, the flow continues to the session details screen as it does today. The type is saved with the session.
- Recall Cards are offered only for **Study** sessions, so general productivity sessions stay free of prompts that don’t apply to them.
- The session type also lets the stats screen separate study time from other focus time.

#### Capturing what was learned

- At the end of a completed Study session, the summary asks one optional question: **“What’s one thing you learned?”**
- The user writes a single line, e.g. *“TCP uses a three-way handshake: SYN, SYN-ACK, ACK.”*
- This step can always be skipped with one tap (Done leaves the summary), and skipping has no penalty.

#### Creating the card

- Anchor’s AI turns the note into a short recall question, e.g. *“What are the three steps of the TCP handshake?”*
- The user can accept the question, edit it, or keep their original note as the card.

#### Review schedule

- Each card comes back **1, 3 and 7 days** after it was created.
- Cards appear **before the user starts their next session**, as a short warm-up: *“Quick recall from Tuesday: …”*
- At most 3 cards are shown at a time, so the warm-up never feels like homework.
- The user thinks of the answer, reveals it, and marks **Got it** or **Forgot**.
    - **Got it:** the card moves on to its next scheduled review.
    - **Forgot:** the card comes back the next day before continuing its schedule.
- After a successful 7-day review, the card is retired and counted as remembered.
- The whole warm-up can be skipped with one tap.

#### What the user sees

- Recall warm-up cards before sessions, when any are due.
- On the stats screen: cards created, cards remembered, and recall accuracy over time.

#### Why it matters

Focus time is only valuable if the learning sticks. Retrieval practice (actively recalling information instead of rereading it) and spaced repetition are two of the most strongly supported findings in learning science. Recall Cards connect the hours a student spends in Anchor to what they actually remember, and that directly fights the shallow, scattered attention that comes with brainrot.

---

### 4. Milestones

#### Overview

A small set of meaningful badges marks real achievements in the user’s focus journey. There are deliberately few of them, and they never interrupt.

#### Rules

- Each milestone is earned once and never expires.
- Milestones are checked when a session ends.
- A newly earned milestone appears as one quiet line on the session summary, with no popup or animation takeover.
- All milestones are visible on the profile. Locked ones appear dimmed, with their requirement shown so users know what to aim for.

#### Milestone list

| Milestone | How to earn it |
| --- | --- |
| **First Drop** | Complete your first full session |
| **Hands-On** | Start a session by tapping your Anchor NFC tag |
| **Deep Dive** | Complete a 90-minute session without ending early |
| **Unbroken Chain** | Complete 10 sessions in a row without ending any early |
| **Steady Week** | Reach a 7-day streak |
| **Moored** | Reach a 30-day streak |
| **Back in the Water** | Rebuild a 3-day streak after losing one |
| **Ten Fathoms** | Reach 10 total hours of focus |
| **Hundred Fathoms** | Reach 100 total hours of focus |
| **Holding the Line** | Resist 50 temptations |
| **Iron Grip** | Resist 250 temptations |
| **Sharp Memory** | Remember 25 Recall Cards |

#### Why it matters

Milestones give longer-term goals that sit above day-to-day streaks. Every badge maps to a behavior Anchor wants to encourage: finishing sessions, going deeper, staying consistent, resisting distraction and retaining what was learned. None of them reward simply opening the app. **Back in the Water** specifically rewards recovering after a broken streak, so losing a streak becomes a fresh start instead of a reason to quit.

---

## Build decisions

The spec above doesn't settle these points, and the code needs an answer for each. If the team changes one, change it here first, then in the code. Where this section and the spec differ, this section wins.

### All features

- **What counts:** only sessions the server stores as completed, in any focus mode. Abandoned and strike sessions never count.
- **The server checks every session**, so a changed app or a direct API call can't earn progress:
    - A session is completed only when its focus time reaches the plan (with the 60-second tolerance), in every mode. An earlier end the app reports as completed is stored as ended early (Easy, Medium, no mode) or as a strike (Strict, already the rule).
    - Focus time can't exceed the time the server saw the session run (from the start request to the end), in every mode.
    - A start time more than 5 minutes before the server received the start is replaced by the server's time, so a session can't be dated on a past day. This also means a session started with no internet is not saved yet (a known gap: saving offline sessions needs its own design).
- **Time zone changes:** a session's day and the streak's "today" follow the user's time zone, but are never earlier than the day in the Settings time zone, nor, for 24 hours after the Settings time zone changes, the day in the zone it changed from. Moving west can't turn today back into a missed yesterday; moving east is followed at once.
- **Focus time** means real focus time. Pauses and breaks are not included. The clock can report a few seconds less than planned, so use the server's existing 60-second tolerance: a completed 15- or 90-minute session always reaches its limit.
- **The server decides** streaks, freezes, milestones and cards. The app only shows them. Temptations Resisted is the exception: it stays on the phone (see below). When offline, the app shows the last streak the server sent.
- **Release day:** one constant holds the date these rules start. Earlier days keep the old rule (any completed session counts, no freezes), so nobody's streak drops when this ships. The 15-minute minimum and freezes apply from that day on.
- **Profile:** bring back the Profile screen that was removed on 1 December 2026. It opens from the name at the top of the drawer, as it did before.
    - It shows the avatar, name, email and member since, then the stats it had before (sessions, total focus, best streak), then the current streak, freezes, milestones, Recall Cards stats and Temptations stats.
    - Change password, sign out and delete account stay in Settings, where they are now, so nothing appears twice.
    - Every number comes from the server (`GET /api/user/stats`, `GET /api/milestones`). The app loads only the last 100 sessions, so it never counts them itself. Sessions and total focus count completed sessions only; best streak is `focusStreak.longest` in the current unit.
    - Recall Cards stats are at the bottom, under the milestones. Temptations stats follow them, where shield taps can be counted.

### Focus Streak

- **Source of truth:** the streak, freezes and freeze uses are worked out from the session history, never kept as a running counter. Deleting a session or sending an offline one late then corrects everything.
- **Weeks** run Saturday to Friday. Keep this in one constant.
- **Weekly target** is 1 to 7 focus days, 5 by default.
- **Today and this week stay open** until they end. A week counts as soon as its target is reached.
- **Sessions past midnight:** yesterday is not a missed day while a session that started yesterday is still running.
- **Freezes** work in Daily mode only.
    - A freeze day keeps the streak alive but adds no day to it.
    - It doesn't count toward the 7 days that earn the next freeze, and doesn't restart that count.
    - At 2 freezes, no more are earned until one is used.
    - If the user misses more days than they have freezes, the freezes are used and the streak resets.
    - The "A freeze kept your streak alive" note is shown once, and only if the streak is still alive.
- **Longest streak** is never lowered. Days and weeks each have their own longest.
- **Changing mode or weekly target** starts on the next Saturday.
    - Each past week is judged by the rule it had at the time. Lowering the target never revives a broken streak.
    - If the streak is alive when a new mode starts, it is recounted in the new unit: weeks in a row that met the new target, or focus days in a row. If it was already broken, it starts at 0.
    - The settings sheet shows what the streak will become before the user confirms.
    - Changing again before Saturday replaces the waiting change. Changing back cancels it.
- **Streak-at-risk notification:** keep the existing one and add no new ones.
    - Daily: send it only when today isn't a focus day yet and the user has no freeze.
    - Weekly: send it only when every day left in the week is needed to reach the target.
- **Release day** is 1 December 2026 (`STREAK_RELEASE_DATE`). Focus days before it don't count toward earning a freeze. It's in the past on purpose: there are no users yet, so the new rules apply to the test history at once. With real users it must be on or after the day the backend is deployed.
- **The 15-minute minimum** with the 60-second tolerance: a completed session counts when its focus time is 14 minutes or more.
- **Daily → Weekly recount** counts back only through weeks that overlap the current daily run, so weeks before a missed day that broke the daily streak aren't added back.
- **Freezes in Weekly mode** are kept: shown, not earned or used, and they work again after switching back to Daily. Switching to Daily starts the count toward the next freeze from 0.
- **A target-only change** in Weekly mode keeps the weeks already counted. In Daily mode the target changes nothing until Weekly is chosen.
- **The preview** assumes the user keeps having a focus day every day until the change starts.

#### Backend API

The streak is worked out from session history (`backend/services/streak/`). Wherever it's returned, `focusStreak` has:

| Field | Meaning |
| --- | --- |
| `current`, `unit` | The streak, in `days` or `weeks` |
| `mode`, `weeklyTarget` | The rule in effect today |
| `longest`, `longestDays`, `longestWeeks` | Longest in the current unit, and in each unit. Never lowered |
| `freezes`, `maxFreezes` | Freezes held (max 2) |
| `freezeUsesUnseen` | `[{ date, streak }]`: freezes used in the live streak that the app hasn't marked seen. Empty when the streak is 0 |
| `todayIsFocusDay`, `week` | Today's state, and `{ start, end, focusDays, target, daysLeft }` for this week |
| `pendingChange` | `{ mode, weeklyTarget, startsOn }` for a change waiting for Saturday, or `null` |

- `PATCH /api/sessions/:id/end` returns `streak` (number, as before), `focusStreak` and `streakExtended` (this session made the streak go up).
- `GET /api/analytics/summary` keeps `currentStreak` and `longestStreak` and adds `focusStreak`. `DELETE /api/sessions` keeps `streak` and `longestStreak` and adds `focusStreak`. `DELETE /api/sessions/:id` adds `focusStreak`.
- `GET /api/streak` returns `focusStreak`.
- `GET /api/streak/preview?mode=&weeklyTarget=` returns `{ change, startsOn, current, unit, mode, weeklyTarget }`. `change` is `NEW`, `REPLACED`, `CANCELLED` or `NONE`.
- `POST /api/streak/freeze-notes/seen` (body `{ through? }`) marks the freeze notes seen and returns `focusStreak`.
- `PATCH /api/user/settings` accepts `streakMode` (`DAILY`/`WEEKLY`) and `weeklyTarget` (1–7). `settings` holds the latest choice. `streakRuleHistory` holds the dated rules, each with `effectiveFrom`, a Saturday.

### Temptations Resisted

- Counted only in sessions that block apps: Medium, Hard once it exists, and sessions from older app versions with no mode.
- Attempts on the same app within 5 seconds count once.
- Attempts during a Custom Break don't count, as today.
- The summary line shows on completed sessions only. The lifetime total and the milestones also use completed sessions only.
- **A Hard strike lists its apps too:** the summary shows what the 3 attempts were on ("What you tried to open"), each with its count. They are not temptations resisted: they don't count toward the total, the past week's apps or the milestones. They aren't saved anywhere and, like the rest, never leave the phone.
- Attempts never lower the focus score (already the rule).
- **Everything stays on the phone:** counts, times and app names are never sent to our server. Section 3.3.3(P) of Apple's Developer Program License Agreement doesn't allow sharing data from the Family Controls framework beyond the user and their device, and our privacy policy makes the same promise.
    - The session breakdown, lifetime total, most-attempted apps of the past week, and the Holding the Line and Iron Grip milestones are all worked out on the phone.
    - They start again from 0 on a new phone or after reinstalling the app.
- **App names:** iOS never gives Anchor a blocked app's name, only an opaque token that a native label can draw. So the line always says "blocked apps" (*"Reached for blocked apps 6 times, stayed anchored."*), and the breakdown under it lists each app's icon and name with its count.
    - An app blocked through its category may be reported by iOS as the category, and is then listed as the category (e.g. Social).
    - The breakdown needs a build with the label (`AnchorBlockedLabel`). An older build shows only the total.
- **An attempt** is one tap on the shield's button, as in Hard mode. Hard's own count (3 is a strike) keeps its own rules.
- **5 seconds** runs from the last attempt on that app, so tapping again and again counts once.
- Counts are kept per account on the phone. Deleting sessions doesn't lower them; deleting the account removes them.
- **Most-attempted apps** covers the last 7 days, at most 3 apps, on Analytics.
- Code: `frontend/utils/temptations.ts` (rules), `utils/temptationStore.ts` (storage), `components/TemptationsCard.tsx`, and `AttemptTarget` in `AnchorShieldState.swift`.
- **No attempt is ever sent to the server**, in any mode, so History, AI Insights, the AI coach and Focus-Risk don't know about them. Hard's 3-attempt strike is worked out on the phone (`utils/shieldAttempts.ts`); the server is told only that the session ended with a strike, and why (`TOO_MANY_ATTEMPTS`).
- **Older app versions** still send attempts until they are updated. The server ignores Medium's, and keeps Hard's because those versions need it to give the strike.

### Recall Cards

- **Session type** is Study or Other. Sessions from older app versions have none. Sessions started from the Study Planner are Study and skip the question.
- **Study / Other** are two buttons at the top of New Session, which opens straight on the session details. The last choice is already selected (Study the first time), so most sessions need no extra tap. This replaces the separate step in the spec. Study Planner sessions don't show them.
- **Order when starting:** the session details, then Start, then the warm-up for Study sessions with cards due, then the NFC scan or the session. The warm-up comes after Start because the choice between Study and Other is only final then.
- **An AI suggestion** from the Dashboard has no warm-up.
- **Coming back within 10 minutes** of a finished or skipped warm-up (e.g. from a cancelled NFC scan) doesn't show it again.
- **The note is offered** only when the server has answered that the session is a completed Study session. A session whose end is sent later from offline gets no note.
- **One card per session**, with a note of up to 300 characters. The card stays if its session is deleted.
- **Language:** the question is in the language of the note.
- **Keeping the original note:** the front of the card is *"What did you learn in [session name] on [day]?"* and the answer is the note. Showing the note on the front would give the answer away. This is also the fallback when the AI isn't available.
- **Schedule**, in the user's local days:
    - Got it: moves to the next step (3 or 7 days after creation). If that day is today or has already passed, it's due tomorrow.
    - Forgot: the same step again tomorrow.
    - Got it on the 7-day step: retired and counted as remembered, even if it was forgotten before.
    - Skipped cards stay due.
- **Warm-up** shows only before Study sessions, never for Other.
- **Accuracy** is Got it answers divided by all answers.
- **Separate from the quiz review system** (SM-2), which doesn't change.

#### Backend API

The schedule rules live in `backend/services/recall/schedule.js` and the card logic in `backend/services/recall/cardService.js`. Cards (`RecallCard`, unique per user and session) and answers (`RecallReview`) are deleted with the account.

- `POST /api/sessions` accepts `sessionType` (`STUDY`/`OTHER`). Older app versions send none and the session is saved with `null`. Sessions started from a Study Planner block are always `STUDY`. Session records have `sessionType`.
- `GET /api/analytics/summary` adds `studyFocusMinutes` and `otherFocusMinutes` (completed sessions). Sessions with no type count in neither.
- `POST /api/recall/cards` `{ sessionId, note }` (note up to 300 characters, one line) returns `201 { card, aiQuestion }`. The session must be the user's own, completed and Study. A second card for the same session is `409` `CARD_EXISTS` with the existing `card`.
    - The note is sent to the AI as data, never as instructions, through the shared LLM layer and the user's daily AI limit. `card.front` starts as the AI's question. When the AI isn't available, `aiQuestion` is `null` and the front is *"What did you learn in [session name] on [day]?"*.
- `PATCH /api/recall/cards/:id` `{ choice: AI | EDIT | NOTE, front? }` sets the front: the AI's question, the user's edit, or the note prompt.
- `GET /api/recall/cards/due` returns `{ today, total, cards }`: at most 3, due today or earlier, oldest due first.
- `POST /api/recall/cards/:id/answers` `{ answerId, result: GOT_IT | FORGOT }`. `answerId` (8–64 characters) is the app's idempotency key: sending it again returns the same result with `answer.duplicate: true` and counts once. A card that isn't due is `409` `NOT_DUE`.
- `GET /api/recall/stats` returns `{ created, remembered, answers, gotIt, accuracy, accuracyByWeek }`. `accuracy` is a whole percent, `null` with no answers. `accuracyByWeek` covers the last 8 weeks (Saturday to Friday), oldest first.
- A card is `{ id, sessionId, sessionName, sessionDay, front, back, frontSource, aiQuestion, step, createdDay, dueDay, retired, remembered }`. `back` is the note.
- Another user's card or session is always `404`.

### Milestones

- **Past history** unlocks milestones quietly. Only ones earned after release appear on a session summary.
- A milestone is never taken away, even if its sessions are deleted.
- **Full session:** First Drop, Hands-On and Unbroken Chain count only completed sessions of 15 minutes or more of focus time (the streak's minimum, with its tolerance). A shorter completed session neither counts nor breaks the chain.
- **Hands-On:** the tag must be registered to the user, and the session completed.
- **Deep Dive:** 90 minutes or more of focus time.
- **Unbroken Chain:** any session ended early breaks the run, in every mode.
- **Back in the Water:** the lost streak must have been at least 3 days (or 1 week).
- **Weekly mode equivalents:** Steady Week is 1 week, Moored is 5 weeks, Back in the Water is 1 week. Only weeks whose goal is 5 or more focus days count (`MILESTONE_MIN_WEEKLY_TARGET`), for both the lost and the rebuilt streak; a week met with a lower goal restarts the count. The streak itself still counts every week that met its goal.
- **Sharp Memory:** cards are reviewed before a session, so it appears on that session's summary.
- **Holding the Line** and **Iron Grip** are worked out on the phone. Where shield taps can't be counted (not an iPhone, or an older build), they show locked, with no progress.
- **Past history's date:** milestones unlocked from past history are dated the day of the user's first check.
- **Losing a streak** for Back in the Water means a missed day or week reset it (freezes used up included). A Daily ↔ Weekly recount to 0 is not a loss.

#### Backend API

The list lives in one place (`backend/services/milestones/definitions.js`). Each milestone is saved once per user (`Milestone`, unique per user and key) and is deleted with the account.

- `POST /api/sessions` keeps `nfcTagUid` only if the tag is registered to the user. Session records have `startedWithTag`.
- `PATCH /api/sessions/:id/end` adds `milestonesEarned`: `[{ key, title, earnedAt }]`, only the ones this session newly earned.
- `GET /api/milestones` returns `{ milestones: [{ key, title, requirement, earned, earnedAt, fromHistory, progress }] }`. `progress` is `{ current, target, unit }` while locked (e.g. `6.5` of `10` `hours`), `null` once earned.
- The first check for a user (a session end or `GET /api/milestones`) unlocks what earlier sessions already earned, with `fromHistory: true`. These are never in `milestonesEarned`.
- `GET /api/user/stats` returns `{ sessions, totalFocusSec, focusStreak }` for the Profile, from the whole history.
- The app adds Holding the Line and Iron Grip itself (`phoneMilestones` in `frontend/utils/milestones.ts`).
- The session summary shows one line per entry of `milestonesEarned` ("Milestone: Deep Dive"), including a session that finished while Anchor was closed. When several sessions are ended at launch, the one summary shown lists the milestones of all of them, each once. An end sent later from offline shows its milestones on the Profile only.
- Sharp Memory reads `countRememberedCards` in `backend/services/milestones/recallCards.js`, which counts the user's remembered Recall Cards.
