// Session recap (GET /api/ai/sessions/:id/recap), smart next-session
// suggestion (GET /api/ai/next-session), and the assistant's calendar /
// "what should I study" handling. Only the provider network is faked.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import User from '../models/User.js';
import Session from '../models/Session.js';
import FocusLog from '../models/FocusLog.js';
import StudyTask from '../models/StudyTask.js';
import StudyPlan from '../models/StudyPlan.js';
import { resetLimiters } from '../llm/rateLimiter.js';
import { routeByRules } from '../services/orchestrator/router.js';
import { ruleBasedRecap } from '../services/sessions/recap.js';
import { clearNextSessionCache } from '../services/sessions/nextSession.js';
import { userTodayStr, shiftDateStr, toUserDate } from '../utils/datetime.js';

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

const app = createApp();
const today = userTodayStr('UTC');
const day = (n) => shiftDateStr(today, n);

const okResponse = (obj) => ({
  ok: true, status: 200, headers: { get: () => null },
  json: async () => ({ choices: [{ message: { content: JSON.stringify(obj) } }], usage: { prompt_tokens: 10, completion_tokens: 10 } }),
});
const kindOf = (system) => (system.includes('2-sentence recap') ? 'recap'
  : system.includes('why the app suggests this focus session') ? 'reason'
  : system.includes("turn a student's description") ? 'parse'
  : system.includes('You route a student') ? 'router'
  : 'other');
const callsOf = (kind) => fetchMock.mock.calls.filter(([, o]) => kindOf(JSON.parse(o.body).messages[0].content) === kind);
let replies;

beforeEach(() => {
  fetchMock.mockReset();
  resetLimiters();
  clearNextSessionCache();
  for (const k of ['LLM_API_KEY', 'LLM_PROVIDER', 'LLM_FALLBACKS', 'GEMINI_API_KEY', 'AI_DAILY_LIMIT', 'LLM_MAX_RETRIES']) delete process.env[k];
  process.env.LLM_API_KEY = 'test-pat';
  process.env.LLM_MAX_RETRIES = '0';
  replies = {
    recap: { recap: 'Nice steady session. Keep it going tomorrow.' },
    reason: { text: 'This is a good moment to make progress.' },
    parse: { tasks: [], questions: [] },
    router: { focus: false, planner: true, study: false, offTopic: false },
  };
  fetchMock.mockImplementation(async (_url, opts) => okResponse(replies[kindOf(JSON.parse(opts.body).messages[0].content)] ?? {}));
});

let seq = 0;
async function makeUser() {
  const reg = await request(app).post('/api/auth/register')
    .send({ name: 'Session AI User', email: `session-ai-${seq++}@example.test`, password: 'sup3rsecret' });
  const token = reg.body.accessToken;
  const user = await User.findById(reg.body.user.id);
  return { token, user, userId: user._id, cats: user.categories };
}

const minutesAgo = (m) => new Date(Date.now() - m * 60_000);
async function endedSession(userId, categoryId, { minutes = 45, planned = minutes, status = 'COMPLETED', score = 90, dateStr = today, startedAt = minutesAgo(minutes + 5), extra = {} } = {}) {
  return Session.create({
    userId, categoryId, status, dateStr, timezone: 'UTC', startedAt,
    endedAt: new Date(startedAt.getTime() + minutes * 60_000),
    plannedDurationSec: planned * 60, actualDurationSec: minutes * 60,
    focusScore: status === 'COMPLETED' ? score : null, ...extra,
  });
}
const auth = (token) => ({ Authorization: `Bearer ${token}` });

// ─── Session recap ───────────────────────────────────────────────────────────
describe('session recap', () => {
  it('needs an ended session of your own', async () => {
    const a = await makeUser();
    const b = await makeUser();
    const running = await Session.create({ userId: a.userId, categoryId: a.cats[0].id, status: 'ACTIVE', dateStr: today, startedAt: new Date() });
    expect((await request(app).get(`/api/ai/sessions/${running._id}/recap`).set(auth(a.token))).status).toBe(409);
    const done = await endedSession(a.userId, a.cats[0].id);
    expect((await request(app).get(`/api/ai/sessions/${done._id}/recap`).set(auth(b.token))).status).toBe(404);
    expect((await request(app).get('/api/ai/sessions/nope/recap').set(auth(a.token))).status).toBe(400);
  });

  it('writes the recap once from real facts, then serves it saved', async () => {
    const { token, userId, cats } = await makeUser();
    await User.updateOne({ _id: userId }, { $set: { 'settings.dailyGoalMinutes': 60 } });
    await endedSession(userId, cats[0].id, { minutes: 30, score: 70, startedAt: minutesAgo(200) });
    const s = await endedSession(userId, cats[0].id, { minutes: 45, score: 95 });
    await FocusLog.create({ sessionId: s._id, userId, event: 'DISTRACTION', timestamp: minutesAgo(20) });
    replies.recap = { recap: '45 minutes with a focus score of 95. You passed your 60-minute goal with 75 minutes today.' };

    const r1 = await request(app).get(`/api/ai/sessions/${s._id}/recap`).set(auth(token));
    expect(r1.status).toBe(200);
    expect(r1.body.recap).toEqual({ text: replies.recap.recap, source: 'llm', cached: false });
    expect(r1.body.facts).toMatchObject({
      subject: cats[0].name, outcome: 'completed', focusedMinutes: 45, focusScore: 95, distractions: 1,
      todayFocusedMinutes: 75, dailyGoalMinutes: 60, dailyGoalReached: true,
    });

    const r2 = await request(app).get(`/api/ai/sessions/${s._id}/recap`).set(auth(token));
    expect(r2.body.recap).toMatchObject({ text: replies.recap.recap, cached: true });
    expect(callsOf('recap')).toHaveLength(1);
  });

  it('rejects made-up numbers and uses the rule-based recap', async () => {
    const { token, userId, cats } = await makeUser();
    const s = await endedSession(userId, cats[0].id, { minutes: 25, score: 80 });
    replies.recap = { recap: 'You focused for 50 minutes, your best in 12 days!' };
    const r = await request(app).get(`/api/ai/sessions/${s._id}/recap`).set(auth(token));
    expect(r.body.recap.source).toBe('fallback');
    expect(r.body.recap.text).toBe(ruleBasedRecap(r.body.facts));
    expect(r.body.recap.text).toContain('25 minutes');
    // A rule-based recap is saved, but the AI is retried later.
    expect((await Session.findById(s._id)).aiRecap.source).toBe('fallback');
  });

  it('is kind about a stopped session and suggests a shorter one', async () => {
    const { token, userId, cats } = await makeUser();
    const s = await endedSession(userId, cats[0].id, { minutes: 10, planned: 60, status: 'ABANDONED' });
    const r = await request(app).get(`/api/ai/sessions/${s._id}/recap`).set(auth(token));
    expect(r.body.facts).toMatchObject({ outcome: 'stopped_early', focusedMinutes: 10, plannedMinutes: 60, focusScore: null });
    expect(r.body.next).toMatchObject({ code: 'SHORTER_SESSION', action: { type: 'START_SESSION', minutes: 30 } });
  });

  it('points to a close deadline as the next step', async () => {
    const { token, userId, cats } = await makeUser();
    await StudyTask.create({ userId, categoryId: cats[0].id, title: 'Physics quiz', kind: 'QUIZ', deadline: day(1), estimatedMinutes: 120, completedMinutes: 30 });
    const s = await endedSession(userId, cats[0].id);
    const r = await request(app).get(`/api/ai/sessions/${s._id}/recap`).set(auth(token));
    expect(r.body.next).toEqual({ code: 'DEADLINE_SOON', text: 'Physics quiz is due tomorrow and still needs about 90 minutes.', action: { type: 'OPEN_PLAN' } });
  });
});

// ─── Next-session suggestion ─────────────────────────────────────────────────
describe('next-session suggestion', () => {
  const suggest = (token) => request(app).get('/api/ai/next-session').set(auth(token));

  it('suggests the usual subject with a default length for a new student', async () => {
    const { token, cats } = await makeUser();
    const r = await suggest(token);
    expect(r.status).toBe(200);
    expect(r.body.suggestion).toMatchObject({
      kind: 'USUAL', categoryId: cats[0].id, minutes: 25, startAt: 'now', goodTimeNow: true,
      text: 'This is a good moment to make progress.', source: 'llm',
    });
  });

  it('uses the length the student usually finishes, on their most used subject', async () => {
    const { token, userId, cats } = await makeUser();
    for (let i = 0; i < 3; i++) await endedSession(userId, cats[1].id, { minutes: 40, startedAt: minutesAgo(60 * 24 * (i + 1)), dateStr: day(-(i + 1)) });
    const r = await suggest(token);
    expect(r.body.suggestion).toMatchObject({ kind: 'USUAL', categoryId: cats[1].id, minutes: 40 });
  });

  it('suggests a shorter session when many were stopped early', async () => {
    const { token, userId, cats } = await makeUser();
    for (let i = 0; i < 3; i++) await endedSession(userId, cats[0].id, { minutes: 40, startedAt: minutesAgo(60 * 24 * (i + 4)), dateStr: day(-(i + 4)) });
    for (let i = 0; i < 3; i++) await endedSession(userId, cats[0].id, { minutes: 10, planned: 40, status: 'ABANDONED', startedAt: minutesAgo(60 * (i + 2)) });
    const r = await suggest(token);
    expect(r.body.suggestion).toMatchObject({ minutes: 30, minutesBasis: 'shorter' });
  });

  it('picks the closest deadline with work left', async () => {
    const { token, userId, cats } = await makeUser();
    await StudyTask.create({ userId, categoryId: cats[0].id, title: 'Later essay', kind: 'ASSIGNMENT', deadline: day(6), estimatedMinutes: 120 });
    const t = await StudyTask.create({ userId, categoryId: cats[1].id, title: 'Databases quiz', kind: 'QUIZ', deadline: day(2), estimatedMinutes: 90 });
    const r = await suggest(token);
    expect(r.body.suggestion).toMatchObject({ kind: 'DEADLINE', categoryId: cats[1].id, title: 'Databases quiz', taskId: String(t._id), minutes: 25, remainingMinutes: 90, daysLeft: 2 });
  });

  it('starts the plan block that is running now', async () => {
    const { token, userId, cats } = await makeUser();
    const task = await StudyTask.create({ userId, categoryId: cats[0].id, title: 'Physics exam', kind: 'EXAM', deadline: day(3), estimatedMinutes: 240 });
    const now = toUserDate(new Date(), 'UTC');
    const nowMinute = now.hour * 60 + now.minute;
    const plan = await StudyPlan.create({
      userId, status: 'ACTIVE', timezone: 'UTC',
      blocks: [{ taskId: task._id, categoryId: cats[0].id, dateStr: today, startMinute: Math.max(0, nowMinute - 5), durationMinutes: 60 }],
    });
    const r = await suggest(token);
    expect(r.body.suggestion).toMatchObject({ kind: 'PLAN_BLOCK', title: 'Physics exam', startAt: 'now', planBlockId: String(plan.blocks[0]._id) });
    expect(r.body.suggestion.minutes).toBeGreaterThanOrEqual(50);
  });

  it('reuses the sentence while nothing changes', async () => {
    const { token } = await makeUser();
    await suggest(token);
    await suggest(token);
    expect(callsOf('reason')).toHaveLength(1);
  });

  it('falls back to a rule-based reason when the AI invents numbers', async () => {
    const { token, userId, cats } = await makeUser();
    await StudyTask.create({ userId, categoryId: cats[0].id, title: 'Chem test', kind: 'QUIZ', deadline: day(1), estimatedMinutes: 60 });
    replies.reason = { text: 'You have 7 chapters left, start now!' };
    const r = await suggest(token);
    expect(r.body.suggestion).toMatchObject({ source: 'fallback', text: 'Chem test is due tomorrow and still needs about 60 minutes.' });
  });
});

// ─── Assistant: calendar + "what should I study" ────────────────────────────
describe('assistant', () => {
  const ask = (token, message) => request(app).post('/api/ai/assistant').set(auth(token)).send({ message });

  it('routes calendar and test wording to the planner without a model', () => {
    expect(routeByRules('Test on Monday at 9, put it in my calendar')).toEqual({ agents: ['planner'], decided: true });
    expect(routeByRules('Remind me about my project due Sunday')).toEqual({ agents: ['planner'], decided: true });
    expect(routeByRules('What should I study now?')).toEqual({ agents: ['planner'], decided: true });
    expect(routeByRules('Test me on joins')).toEqual({ agents: ['study'], decided: true });
  });

  it('does not offer a quiz that is already in the calendar', async () => {
    const { token, userId, cats } = await makeUser();
    await StudyTask.create({ userId, categoryId: cats[0].id, title: 'Physics quiz', kind: 'QUIZ', deadline: day(2), deadlineTime: '20:00', estimatedMinutes: 120 });
    replies.parse = { tasks: [
      { title: 'Physics quiz', courseName: cats[0].name, kind: 'QUIZ', deadline: day(2), deadlineTime: '20:00', difficulty: 2, estimatedMinutes: 0 },
    ], questions: [] };
    const r = await ask(token, 'I have a quiz in 2 days at 8 pm, mark it');
    const part = r.body.parts.find(p => p.agent === 'planner');
    expect(part.kind).toBe('plan_status');
    expect(part.text).toContain('already in your calendar');
    expect(part.alreadyAdded[0]).toMatchObject({ title: 'Physics quiz', existingTitle: 'Physics quiz' });
    expect(r.body.actions.map(a => a.type)).not.toContain('REVIEW_TASKS');
  });

  it('offers only the new task when one of two is already there', async () => {
    const { token, userId, cats } = await makeUser();
    await StudyTask.create({ userId, categoryId: cats[0].id, title: 'Physics quiz', kind: 'QUIZ', deadline: day(2), estimatedMinutes: 120 });
    replies.parse = { tasks: [
      { title: 'Physics quiz', courseName: cats[0].name, kind: 'QUIZ', deadline: day(2), deadlineTime: '', difficulty: 2, estimatedMinutes: 0 },
      { title: 'Math exam', courseName: '', kind: 'EXAM', deadline: day(5), deadlineTime: '09:00', difficulty: 2, estimatedMinutes: 0 },
    ], questions: [] };
    const r = await ask(token, 'Physics quiz in 2 days and a math exam in 5 days, add them to my calendar');
    const review = r.body.actions.find(a => a.type === 'REVIEW_TASKS');
    expect(review.tasks.map(t => t.title)).toEqual(['Math exam']);
    expect(review.tasks[0].deadlineTime).toBe('09:00');
  });

  it('answers "what should I study now?" with a session to start', async () => {
    const { token, userId, cats } = await makeUser();
    await StudyTask.create({ userId, categoryId: cats[1].id, title: 'Databases quiz', kind: 'QUIZ', deadline: day(2), estimatedMinutes: 90 });
    const r = await ask(token, 'What should I study now?');
    const part = r.body.parts.find(p => p.agent === 'planner');
    expect(part.kind).toBe('session_suggestion');
    expect(part.text).toMatch(/^Databases quiz · 25 min · now\./);
    expect(part.suggestion).toMatchObject({ kind: 'DEADLINE', categoryId: cats[1].id });
    expect(r.body.actions).toContainEqual({ type: 'START_SESSION', categoryId: cats[1].id, minutes: 25, title: 'Databases quiz', planBlockId: null, routineId: null });
    expect(callsOf('router')).toHaveLength(0);
  });
});
