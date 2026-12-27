// frontend/api/assistant.ts
// The app's assistant (docs/orchestrator.md, docs/study-frontend.md §6): one
// message in, one merged answer from the focus coach, the study planner and
// the study agent (course notes). Stateless: each message is answered on its own.
import { apiFetch } from './client';
import type { CoachSection } from './coach';
import type { DraftTask } from './planner';
import type { Citation } from './study';
import type { NextSession } from './sessionAI';

export type AssistantAgent = 'focus' | 'planner' | 'study';

export type UpcomingBlock = { id: string; dateStr: string; startMinute: number; durationMinutes: number; taskTitle: string | null };

export type StudyAnswerPart = {
  agent: 'study'; status: 'ok'; kind: 'answer';
  courseId?: string; courseName?: string;
  answerStatus: 'answered' | 'general' | 'not_found';
  text: string; citations: Citation[]; cached: boolean;
  notice?: string;   // with 'general' — must be shown
};

export type AssistantPart =
  | { agent: 'focus'; status: 'ok'; sections: CoachSection[]; dataGaps: string[] }
  | { agent: 'planner'; status: 'ok'; kind: 'review_tasks'; text: string; tasks: DraftTask[]; questions?: string[] }
  | { agent: 'planner'; status: 'ok'; kind: 'plan_status'; text: string; questions?: string[]; upcoming?: UpcomingBlock[] }
  // "What should I study now?" — the server's pick + one sentence why (see api/sessionAI.ts).
  | { agent: 'planner'; status: 'ok'; kind: 'session_suggestion'; text: string; suggestion: Omit<NextSession, 'source'>; questions?: string[] }
  | StudyAnswerPart
  | { agent: 'study'; status: 'ok'; kind: 'quiz_suggestion'; courseId: string; courseName: string; text: string }
  | {
      agent: AssistantAgent; status: 'unavailable';
      reason?: 'daily_limit' | 'timeout' | 'error' | 'service_unavailable' | 'no_courses' | 'course_not_found' | string;
      notice?: string;
    };

export type AssistantNudge = {
  code: 'MISSED_BLOCKS' | 'STOPPED_EARLY' | 'DEADLINE_SOON' | 'FOCUS_RISK' | 'WEAK_TOPIC' | string;
  text: string;
};

/** Action courseIds are study course ids (map to a category with GET /study/courses). */
export type AssistantAction =
  | { type: 'REVIEW_TASKS'; tasks: DraftTask[] }
  | { type: 'OPEN_PLAN' } | { type: 'REPLAN' } | { type: 'START_PLAN' }
  | { type: 'OPEN_STUDY' }
  | { type: 'OPEN_COURSE'; courseId: string }
  | { type: 'START_QUIZ'; courseId: string; topic: string | null }
  // Prefills Create Session; nothing starts until the student taps Start there.
  | { type: 'START_SESSION'; categoryId: string; minutes: number; title: string; planBlockId: string | null; routineId: string | null };

export type AssistantReply = {
  route: { agents: AssistantAgent[]; source: 'rules' | 'llm' | 'fallback' | string };
  parts: AssistantPart[];
  nudges: AssistantNudge[];
  actions: AssistantAction[];
  notice?: string;          // only when the message is off-topic
  latencyMs?: number;
};

/**
 * POST /ai/assistant { message, courseId? } (1–1000 chars). courseId is a study
 * course id; unrouted messages then go to the study agent. 429 = more than 10 a minute.
 */
export function askAssistant(message: string, token: string | null = null, courseId?: string): Promise<AssistantReply> {
  return apiFetch<AssistantReply>('/ai/assistant', token, {
    method: 'POST', body: JSON.stringify({ message, ...(courseId ? { courseId } : {}) }),
  });
}
