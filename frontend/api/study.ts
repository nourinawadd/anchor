// frontend/api/study.ts
// Typed calls for the Study Companion backend (docs/study-frontend.md):
// courses, materials (notes), course chats, quizzes/flashcards and "My memory".
// Paths are relative to /api; every call needs the Bearer token.
//
// Course ids: the screens are keyed by category id. Call courseForCategory()
// once per screen open and use the returned course.id for everything else.

import { apiFetch } from './client';

// ─── Types ────────────────────────────────────────────────────────────────────

export type StudyCourse = {
  id: string; name: string; categoryId: string | null; createdAt: string;
  materialCount?: number; pageCount?: number;
};

export type MaterialStatus = 'PROCESSING' | 'READY' | 'FAILED';

export type Material = {
  id: string; courseId: string; fileName: string; mimeType: string; sizeBytes: number;
  status: MaterialStatus; error: string | null;
  pageCount: number; textPages: number; ocrPages: number; emptyPages: number;
  chunkCount: number; embeddedChunks: number;
  createdAt: string; processedAt: string | null;
};

export type MaterialPage = { page: number; text: string; source: string };

export type Citation = { n: number; materialId: string; fileName: string | null; page: number; quote: string };

export type AnswerStatus = 'answered' | 'general' | 'not_found' | 'unavailable';
export type Rating = 'up' | 'down' | null;

export type ChatMessage = {
  id: string; role: 'user' | 'assistant'; content: string; createdAt: string;
  // assistant only:
  status?: AnswerStatus;
  source?: 'llm' | 'fallback' | 'cache' | 'none';
  citations?: Citation[];
  notice?: string;            // only when status === 'general' — must be shown
  feedback?: Rating;
};

export type ChatSummary = {
  id: string; courseId: string; title: string; messageCount: number; preview: string; updatedAt: string;
};
export type Chat = ChatSummary & { messages: ChatMessage[] };

export type SetKind = 'quiz' | 'flashcards';
export type SourceRef = { materialId: string; fileName: string | null; page: number };

export type QuizQuestion = SourceRef & {
  question: string; options: string[];
  answerIndex?: number; explanation?: string;   // only when revealed
};
export type Flashcard = SourceRef & { front: string; back: string };

export type BestScore = { correct: number; total: number } | null;

export type StudySetSummary = {
  id: string; kind: SetKind; title: string; topic: string | null; createdAt: string;
  count: number; attempts: number; bestScore: BestScore;
};

export type StudySet = {
  id: string; courseId: string; kind: SetKind; title: string; topic: string | null; createdAt: string;
  attempts: number; bestScore: BestScore;
  questions?: QuizQuestion[];   // kind === 'quiz'
  cards?: Flashcard[];          // kind === 'flashcards'
};

export type AttemptResult = {
  correct: number; total: number;
  results: { correct: boolean; chosen: number; answerIndex: number; explanation: string; page: number; fileName: string | null }[];
  review: { status: 'queued' | 'none' | 'failed'; queued: number };
  memoryUpdated: { kind: MemoryKind; text: string } | null;
};

export type MemoryKind = 'preference' | 'goal' | 'weak_topic' | 'mastered_topic';

export type MemoryItem = {
  id: string; kind: MemoryKind; text: string;
  topic: string | null; courseId: string | null; source: 'inferred' | 'user';
  evidence: string | null; updatedAt: string; expiresAt: string | null;
};

/** A file to upload, e.g. from expo-document-picker or expo-image-picker. */
export type UploadFile = { uri: string; name?: string | null; mimeType?: string | null };

const json = (method: string, body?: unknown): RequestInit =>
  ({ method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

// ─── Courses ──────────────────────────────────────────────────────────────────

/** The study course for a category, created on first use. 400 = not the user's category. */
export function courseForCategory(categoryId: string, token: string | null = null): Promise<{ course: StudyCourse; created: boolean }> {
  return apiFetch(`/study/courses/by-category/${encodeURIComponent(categoryId)}`, token);
}

/** All study courses, with materialCount and pageCount. */
export function listCourses(token: string | null = null): Promise<{ courses: StudyCourse[] }> {
  return apiFetch(`/study/courses`, token);
}

/** Deletes the course with all its materials, chats and quizzes. */
export function deleteStudyCourse(courseId: string, token: string | null = null): Promise<{ deleted: true }> {
  return apiFetch(`/study/courses/${courseId}`, token, json('DELETE'));
}

// ─── Materials ────────────────────────────────────────────────────────────────

export function listMaterials(courseId: string, token: string | null = null): Promise<{ materials: Material[] }> {
  return apiFetch(`/study/courses/${courseId}/materials`, token);
}

/**
 * Upload a PDF or a photo (JPEG, PNG, WebP). Answers 202 with status PROCESSING;
 * poll getMaterial() until READY or FAILED.
 * 413 = over 20 MB, 400 = unsupported type, 409 = already 50 files.
 */
export function uploadMaterial(courseId: string, file: UploadFile, token: string | null = null): Promise<{ material: Material }> {
  const form = new FormData();
  form.append('file', {
    uri:  file.uri,
    name: file.name ?? 'notes.pdf',
    type: file.mimeType ?? 'application/pdf',
  } as any);   // React Native's FormData file shape
  return apiFetch(`/study/courses/${courseId}/materials`, token, { method: 'POST', body: form });
}

export function getMaterial(id: string, token: string | null = null): Promise<{ material: Material }> {
  return apiFetch(`/study/materials/${id}`, token);
}

export function deleteMaterial(id: string, token: string | null = null): Promise<{ deleted: true }> {
  return apiFetch(`/study/materials/${id}`, token, json('DELETE'));
}

/** Extracted text of pages from..to (at most 20 pages per call). */
export function getPages(id: string, from: number, to: number = from, token: string | null = null): Promise<{ pages: MaterialPage[] }> {
  return apiFetch(`/study/materials/${id}/pages?from=${from}&to=${to}`, token);
}

// ─── Course chats ─────────────────────────────────────────────────────────────

export function listChats(courseId: string, token: string | null = null): Promise<{ chats: ChatSummary[] }> {
  return apiFetch(`/study/courses/${courseId}/chats`, token);
}

/** New empty chat; the first question becomes its title. 409 = too many chats in this course. */
export function createChat(courseId: string, token: string | null = null): Promise<{ chat: Chat }> {
  return apiFetch(`/study/courses/${courseId}/chats`, token, json('POST', {}));
}

export function getChat(id: string, token: string | null = null): Promise<{ chat: Chat }> {
  return apiFetch(`/study/chats/${id}`, token);
}

/** Ask a question (1–1000 chars). 409 = chat full (100 messages), 429 = too many a minute. */
export function sendMessage(chatId: string, message: string, token: string | null = null): Promise<{ reply: ChatMessage; cached: boolean }> {
  return apiFetch(`/study/chats/${chatId}/messages`, token, json('POST', { message }));
}

/**
 * Ask about a photo of a question (JPEG, PNG, WebP, ≤ 8 MB) with an optional
 * note ("explain step 2"). The server reads the text, then answers from the notes.
 * 422 PHOTO_UNREADABLE = no text found, 503 OCR_UNAVAILABLE, 413 = too large.
 */
export function sendPhotoMessage(chatId: string, photo: UploadFile, note: string, token: string | null = null): Promise<{ reply: ChatMessage; cached: boolean; photoText: string }> {
  const form = new FormData();
  form.append('image', {
    uri:  photo.uri,
    name: photo.name ?? 'question.jpg',
    type: photo.mimeType ?? 'image/jpeg',
  } as any);   // React Native's FormData file shape
  if (note.trim()) form.append('message', note.trim());
  return apiFetch(`/study/chats/${chatId}/photo-messages`, token, { method: 'POST', body: form });
}

export function rateMessage(chatId: string, messageId: string, rating: Rating, token: string | null = null): Promise<{ id: string; feedback: Rating }> {
  return apiFetch(`/study/chats/${chatId}/messages/${messageId}/feedback`, token, json('PUT', { rating }));
}

export function deleteChat(id: string, token: string | null = null): Promise<{ deleted: true }> {
  return apiFetch(`/study/chats/${id}`, token, json('DELETE'));
}

// ─── Quizzes and flashcards ───────────────────────────────────────────────────

export function listSets(courseId: string, token: string | null = null): Promise<{ sets: StudySetSummary[] }> {
  return apiFetch(`/study/courses/${courseId}/study-sets`, token);
}

/**
 * Make a quiz or flashcards from the course notes (takes 5–20 s). count 3–15, default 5.
 * No topic → the server may pick a weak topic (usedWeakTopic: true).
 * Errors (err.code): 409 NO_MATERIALS, 404 TOPIC_NOT_FOUND, 503 UNAVAILABLE / DAILY_LIMIT.
 */
export function createSet(
  courseId: string,
  opts: { kind: SetKind; topic?: string; count?: number },
  token: string | null = null,
): Promise<{ set: StudySet; usedWeakTopic: boolean }> {
  return apiFetch(`/study/courses/${courseId}/study-sets`, token, json('POST', opts));
}

/** Quiz answers are hidden unless reveal is true. */
export function getSet(id: string, token: string | null = null, reveal = false): Promise<{ set: StudySet }> {
  return apiFetch(`/study/study-sets/${id}${reveal ? '?reveal=true' : ''}`, token);
}

/** Submit one answer index (0–3) per question; scored on the server. */
export function submitAttempt(id: string, answers: number[], token: string | null = null): Promise<AttemptResult> {
  return apiFetch(`/study/study-sets/${id}/attempts`, token, json('POST', { answers }));
}

export function deleteSet(id: string, token: string | null = null): Promise<{ deleted: true }> {
  return apiFetch(`/study/study-sets/${id}`, token, json('DELETE'));
}

// ─── My memory ────────────────────────────────────────────────────────────────

export function getMemory(token: string | null = null): Promise<{ enabled: boolean; items: MemoryItem[] }> {
  return apiFetch(`/memory`, token);
}

export function setMemoryEnabled(enabled: boolean, token: string | null = null): Promise<{ enabled: boolean }> {
  return apiFetch(`/memory/settings`, token, json('PUT', { enabled }));
}

/** topic is required for weak_topic and mastered_topic. */
export function addMemory(
  item: { kind: MemoryKind; text: string; topic?: string | null; courseId?: string | null },
  token: string | null = null,
): Promise<{ item: MemoryItem }> {
  return apiFetch(`/memory`, token, json('POST', item));
}

/** An edited item becomes the user's own and never expires. */
export function editMemory(id: string, patch: { text?: string; topic?: string | null }, token: string | null = null): Promise<{ item: MemoryItem }> {
  return apiFetch(`/memory/${id}`, token, json('PATCH', patch));
}

/** 204, no body. */
export function deleteMemory(id: string, token: string | null = null): Promise<unknown> {
  return apiFetch(`/memory/${id}`, token, json('DELETE'));
}

export function deleteAllMemory(token: string | null = null): Promise<{ deleted: number }> {
  return apiFetch(`/memory`, token, json('DELETE'));
}
