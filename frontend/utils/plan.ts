// The study plan and its deadlines: which block and which deadline come next,
// and what is left. Used by Study, the Planner and Home.
// Pure (no React Native imports), so `npm test` covers it.
import type { PlanBlock, StudyTask, TaskKind } from '../api/planner';

export const KIND_LABEL: Record<TaskKind, string> = { EXAM: 'Exam', QUIZ: 'Quiz', ASSIGNMENT: 'Assignment', STUDY: 'Study' };

/** The blocks still to study, in order. */
export function blocksLeft(blocks: PlanBlock[]): PlanBlock[] {
  return blocks
    .filter(b => b.status === 'PLANNED' || b.status === 'IN_PROGRESS')
    .sort((a, b) => a.dateStr.localeCompare(b.dateStr) || a.startMinute - b.startMinute);
}

export const minutesOf = (blocks: PlanBlock[]): number => blocks.reduce((sum, b) => sum + b.durationMinutes, 0);

/** Start shows on a planned block of today or later. */
export const canStartBlock = (b: PlanBlock, today: string): boolean => b.status === 'PLANNED' && b.dateStr >= today;

/** Blocks by day, in order. */
export function blocksByDay(blocks: PlanBlock[]): { day: string; blocks: PlanBlock[] }[] {
  const byDay: Record<string, PlanBlock[]> = {};
  blocks.forEach(b => { (byDay[b.dateStr] ??= []).push(b); });
  return Object.keys(byDay).sort().map(day => ({
    day,
    blocks: byDay[day].sort((a, b) => a.startMinute - b.startMinute),
  }));
}

/** The earliest open deadline, today or later. On the same day, one with a time comes first. */
export function nextDeadline(tasks: StudyTask[], today: string): StudyTask | undefined {
  const key = (t: StudyTask) => t.deadline + (t.deadlineTime ?? '24:00');
  return tasks
    .filter(t => t.status === 'OPEN' && t.deadline >= today)
    .sort((a, b) => key(a).localeCompare(key(b)))[0];
}

/**
 * The line under a course's name: "1 open task, exam on 9 Jan". `day` writes the date.
 * Takes the course's open tasks.
 */
export function openTasksLine(open: StudyTask[], today: string, day: (dateStr: string) => string): string {
  if (open.length === 0) return 'No open tasks';
  const count = `${open.length} open task${open.length === 1 ? '' : 's'}`;
  const due = nextDeadline(open, today);
  if (!due) return count;
  return `${count}, ${due.kind === 'STUDY' ? 'due' : KIND_LABEL[due.kind].toLowerCase()} on ${day(due.deadline)}`;
}

/** Days until a deadline → "Today", "Tomorrow", "In 3 days". */
export const dueWords = (days: number): string => (days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`);
