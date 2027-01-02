# Study Companion: frontend handoff

The backend is in `main` (PRs #12, #14):
- course notes (RAG) with page citations
- quizzes and flashcards
- learning memory
- the study agent in the assistant

This file maps **which existing screens to connect, what each shows, and which endpoint each action calls.**

Most screens already exist and say *"coming soon"*:
- `StudyScreen` (the Study tab; it replaced `SubjectsScreen`)
- `CourseScreen` (Chats / Materials / Quizzes tabs)
- `CourseChatScreen`

The work is mostly replacing those placeholders. It doesn't set any design: keep the current AI Insights + Study look.

All calls go through `apiFetch` in `frontend/api/client.ts`, with paths relative to `/api`. All study endpoints need the Bearer token.

---

## 0. Checklist

| # | Where | What | Size |
|---|---|---|---|
| 1 | `api/client.ts` | Don't force `Content-Type: application/json` when the body is `FormData` (needed for uploads, §2) | tiny |
| 2 | **new** `api/study.ts` | Typed functions for the endpoints below (§9) | small |
| 3 | `CourseScreen.tsx` | Get the course id from the category (§1). Materials tab (§3), Quizzes tab (§5), Chats tab (§4). | main work |
| 4 | `CourseChatScreen.tsx` | Send to the **course chat** instead of the general assistant. Show page citations and the "Not from your notes" label (§4). | medium |
| 5 | **new** `QuizScreen.tsx` | Take a quiz, get it scored, see the results (§5) | medium |
| 6 | Assistant chat (AI Insights) | Handle study answers, the new actions, the nudges, and an "Add to calendar" confirm card (§6) | medium |
| 7 | **new** `MemoryScreen.tsx` + Settings or Profile entry | "My memory": on/off switch, list, edit, delete (§7) | small |
| 8 | `StudyScreen.tsx` | Done: remove the "coming soon" text; optionally show file and page counts per course (§1) | tiny |

---

## 1. Course id: always start here

The screens use a **category id** as the course id. The study endpoints use their own **course id**. One call links them, and it creates the course the first time:

```
GET /study/courses/by-category/:categoryId
→ 201 { course, created: true }    first time (course named after the category)
→ 200 { course, created: false }   every time after
course = { id, name, categoryId, createdAt, materialCount, pageCount }
400 → the category isn't the user's
```

In `CourseScreen` and `CourseChatScreen`: on mount, call it with `nav.params.courseId` (the category id) and keep `course.id` as **`studyCourseId`** for every call below. Call it **once per screen open**, not before every request.

`StudyScreen` can show `materialCount` and `pageCount` per course ("2 files · 30 pages") by calling it per category, or `GET /study/courses` (which lists `categoryId` for each course).

---

## 2. Upload fix in `api/client.ts` (do first)

`realApiFetch` always sends `Content-Type: application/json`. A file upload must let `fetch` set `multipart/form-data` with its boundary, so skip the header for `FormData`:

```ts
const isForm = typeof FormData !== 'undefined' && options.body instanceof FormData;
headers: {
  ...(isForm ? {} : { 'Content-Type': 'application/json' }),
  ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
  ...((options.headers as Record<string, string>) ?? {}),
},
```

---

## 3. Materials tab (`CourseScreen`)

| Action | Call |
|---|---|
| List | `GET /study/courses/:studyCourseId/materials` → `{ materials: Material[] }` |
| Upload | `POST /study/courses/:studyCourseId/materials`, `FormData` with field **`file`** → **202** `{ material }` with `status: 'PROCESSING'` |
| Poll | `GET /study/materials/:id` every 2–3 s until `status` is `READY` or `FAILED` |
| Delete | `DELETE /study/materials/:id` → `{ deleted: true }` (confirm first) |
| View a page | `GET /study/materials/:id/pages?from=14&to=14` → `{ pages: [{ page, text, source }] }` |

**Picking a file:**
- PDFs: `expo-document-picker`, `type: 'application/pdf'`.
- Photos of notes: `expo-image-picker` (JPEG, PNG or WebP).

```ts
const form = new FormData();
form.append('file', { uri: asset.uri, name: asset.name ?? 'notes.pdf', type: asset.mimeType ?? 'application/pdf' } as any);
```

The server checks the real file type from its bytes. The upload responses are:
- `413`: the file is over 20 MB
- `400`: the type isn't supported (only PDF, JPEG, PNG and WebP)
- `409`: the account already has 50 files

Too many pages (over 300 in the file, or over 2,000 across the account) doesn't fail the upload. The material ends as `FAILED` with an `error` message to show.

**Row states:**

| `status` | Show |
|---|---|
| `PROCESSING` | spinner, "Reading…" |
| `READY` | "Ready · 24 pages". Scanned pages are read automatically (`ocrPages`). |
| `FAILED` | the `error` text, plus Delete |

Empty state: *"Upload lecture PDFs or photos. Answers will come from your own notes, with page numbers."*

---

## 4. Course chat (`CourseChatScreen` + Chats tab)

Course chats are **saved**: the user can come back to them. Use these endpoints instead of `/ai/assistant` inside a course.

| Action | Call |
|---|---|
| Chats tab list | `GET /study/courses/:studyCourseId/chats` → `{ chats: [{ id, title, messageCount, preview, updatedAt }] }` |
| New chat | `POST /study/courses/:studyCourseId/chats` `{}` → 201 `{ chat }` (the first question becomes the title) |
| Open a chat | `GET /study/chats/:chatId` → `{ chat: { …, messages: Message[] } }` |
| Send | `POST /study/chats/:chatId/messages` `{ message }` (1–1000 chars) → 201 `{ reply: Message, cached }` |
| 👍 / 👎 | `PUT /study/chats/:chatId/messages/:messageId/feedback` `{ rating: 'up' \| 'down' \| null }` |
| Delete chat | `DELETE /study/chats/:chatId` |

```ts
type Message = {
  id: string; role: 'user' | 'assistant'; content: string;
  // assistant only:
  status?: 'answered' | 'general' | 'not_found' | 'unavailable';
  source?: 'llm' | 'fallback' | 'cache' | 'none';
  citations?: { n: number; materialId: string; fileName: string | null; page: number; quote: string }[];
  notice?: string;            // only when status === 'general'
  feedback?: 'up' | 'down' | null;
};
```

**How to show an answer:**

| `status` | Show |
|---|---|
| `answered` | The text contains markers like `[p. 4]` or `[lecture.pdf, p. 4]`. Make them tappable chips, and list `citations` under the answer ("lecture, p. 4"). Tapping opens that page (§3, *View a page*). Pill: **"From your notes"**. |
| `general` | The text with the pill **"General explanation"**, and *"Not from your notes."* under it (the app's own words, not `notice`). No citations. **The line is required:** it tells the student this answer didn't come from their notes. |
| `not_found` | The text as is (*"I couldn't find this in your notes…"* or *"…outside what I can help with here"*), plus an "Upload notes" button. |

- `cached: true` needs nothing special; it just means the answer cost no AI tokens.
- **Errors:** `409` means the chat is full (100 messages), so offer "New chat". `429` means too many messages a minute.

---

## 5. Quizzes and flashcards (Quizzes tab + new `QuizScreen`)

| Action | Call |
|---|---|
| List | `GET /study/courses/:studyCourseId/study-sets` → `{ sets: [{ id, kind, title, topic, count, attempts, bestScore }] }` |
| Create | `POST /study/courses/:studyCourseId/study-sets` `{ kind: 'quiz' \| 'flashcards', topic?, count? (3–15, default 5) }` → 201 `{ set, usedWeakTopic }` |
| Open | `GET /study/study-sets/:id` (quiz answers hidden) |
| Submit a quiz | `POST /study/study-sets/:id/attempts` `{ answers: [0-3 per question] }` |
| Save a flashcard score | `POST /study/study-sets/:id/attempts` `{ marks: ['right' \| 'wrong' \| 'skipped' per card] }` → 201 `{ correct, total }` |
| Delete | `DELETE /study/study-sets/:id` |

- **Create** takes 5–20 s. Show "Making your quiz from your notes…".
- **Create errors:**
  - `409 NO_MATERIALS`: "Upload notes first"
  - `404 TOPIC_NOT_FOUND`: "Couldn't find that topic in your notes"
  - `503 UNAVAILABLE` or `DAILY_LIMIT`: try again later
- **No topic given:** the server picks the student's weak topic, if memory is on. `usedWeakTopic: true` → show *"“Linking words” was added because you found it hard."* under the list.
- **Every question and card has `page` and `fileName`.** Show "lecture, p. 4" so the student can go back to the notes.
- **The attempt response:**
  ```
  { correct, total,
    results: [{ correct, chosen, answerIndex, explanation, page, fileName }],
    review: { status: 'queued' | 'none' | 'failed', queued },
    memoryUpdated: { kind, text } | null }
  ```
  - Show the score, then each question with the right answer, its explanation and its page.
  - `review.queued > 0` → *"3 missed questions added to your review"*. They go into the spaced-repetition queue at `/api/review`.
  - `memoryUpdated` → a small note, e.g. *"Noted: you find 'joins' hard"*.
- **Flashcards:** `cards: [{ front, back, page, fileName }]` → a flip card, front then back.
  - After the flip the student taps "I was right" or "I was wrong". **Skip** moves on and counts as missed.
  - The score is out of the whole set. It sets `attempts` and `bestScore`, as for a quiz.
  - Students mark themselves, so a flashcard score never changes My memory or the review queue.
  - **Practice missed** repeats the wrong and skipped cards in the app only. It isn't sent to the server.

---

## 6. Assistant chat (AI Insights → assistant)

`POST /ai/assistant` now accepts an optional `courseId` (a **study course id**). It returns new fields that `api/assistant.ts` should add:

```ts
// new study part
| { agent: 'study'; status: 'ok'; kind: 'answer'; courseId?: string; courseName?: string;
    answerStatus: 'answered' | 'general' | 'not_found'; text: string;
    citations: Citation[]; cached: boolean; notice?: string }
| { agent: 'study'; status: 'ok'; kind: 'quiz_suggestion'; courseId: string; courseName: string; text: string }
// unavailable reasons now also: 'no_courses' | 'course_not_found'

// new nudges
code: … | 'FOCUS_RISK' | 'WEAK_TOPIC'

// new actions
| { type: 'OPEN_STUDY' }                                     // → StudyScreen
| { type: 'OPEN_COURSE'; courseId: string }                  // → CourseScreen for that course*
| { type: 'START_QUIZ'; courseId: string; topic: string | null }  // → POST study-sets { kind: 'quiz', topic } → QuizScreen
```

\* Action `courseId`s are **study course ids**. To open the matching `CourseScreen`, use that course's `categoryId` from `GET /study/courses`.

- **Study answers:** show them like §4: page chips for `answered`, the `notice` label for `general`.
- **"Add to calendar" from chat** (*"I have a quiz Friday at 8 pm"*):
  - The planner part returns `kind: 'review_tasks'` and the action `{ type: 'REVIEW_TASKS', tasks: DraftTask[] }`.
  - Show a **confirm card** in the chat with each task (title · type · date and time), plus **[Add to calendar]** and **[Edit]**.
  - **Add:** call `createTasks()` (`POST /planner/tasks`, already in `api/planner.ts`), then *"Added. Want a study plan for it?"* → `PlanPreview`.
  - **Edit:** go to `PlanReview` with `reviewParams({ tasks, questions })`, the same flow as `PlanInput`.
  - **Never save without the tap.** The AI can misread a date, and this confirmation is a product requirement.

---

## 7. "My memory" (new `MemoryScreen`, linked from Settings or Profile)

Memory is **off by default**. Show a one-line explanation next to the switch: *"Let Anchor remember topics you find hard and how you like to study, to personalize answers, quizzes and plans. Only from quiz scores and sessions, never from your chats."*

| Action | Call |
|---|---|
| Load | `GET /memory` → `{ enabled, items: Item[] }` |
| Switch | `PUT /memory/settings` `{ enabled: boolean }` |
| Add | `POST /memory` `{ kind, text, topic?, courseId? }` (`topic` required for `weak_topic` and `mastered_topic`) |
| Edit | `PATCH /memory/:id` `{ text?, topic? }` |
| Delete one | `DELETE /memory/:id` → 204 |
| Delete all | `DELETE /memory` → `{ deleted }` (confirm first) |

```ts
type Item = { id: string; kind: 'preference' | 'goal' | 'weak_topic' | 'mastered_topic'; text: string;
  topic: string | null; courseId: string | null; source: 'inferred' | 'user';
  evidence: string | null; updatedAt: string; expiresAt: string | null };
```

- Group the list by kind: **Finds hard** / **Knows well** / **Preferences** / **Goals**.
- Under inferred items, show `evidence` (*"Based on: Quiz on 2026-12-01: 1/3"*).
- Inferred items expire after 180 days. Edited or added items are the user's own and never expire.

---

## 8. Not in scope for this handoff

The spaced-repetition review screens for `/api/review` are a separate feature (see `spaced-repetition.md`). Missed AI quiz questions already appear in that queue.

---

## 9. `api/study.ts` (suggested signatures)

```ts
courseForCategory(categoryId, token)            // GET  /study/courses/by-category/:categoryId
listMaterials(courseId, token)                  // GET  /study/courses/:id/materials
uploadMaterial(courseId, file, token)           // POST /study/courses/:id/materials (FormData 'file')
getMaterial(id, token)                          // GET  /study/materials/:id
deleteMaterial(id, token)                       // DELETE /study/materials/:id
getPages(id, from, to, token)                   // GET  /study/materials/:id/pages?from&to
listChats(courseId, token) / createChat(courseId, token) / getChat(id, token)
sendMessage(chatId, message, token)             // POST /study/chats/:id/messages
rateMessage(chatId, messageId, rating, token) / deleteChat(id, token)
listSets(courseId, token) / createSet(courseId, { kind, topic?, count? }, token)
getSet(id, token) / submitAttempt(id, answers, token) / deleteSet(id, token)
getMemory(token) / setMemoryEnabled(enabled, token) / addMemory(item, token)
editMemory(id, patch, token) / deleteMemory(id, token) / deleteAllMemory(token)
```

Every endpoint is described in the sections above. The full backend reference is in the code comments of `backend/routes/study.js` and `backend/routes/memory.js`.
