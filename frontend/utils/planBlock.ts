// What a planned block hands to New Session when it's started.
import type { PlanBlock } from '../api/planner';
import { clockText } from './clock';

export const blockSessionParams = (b: PlanBlock): Record<string, string> => ({
  categoryId:  b.categoryId,
  customName:  b.taskTitle ?? 'Study',
  minutes:     String(b.durationMinutes),
  planBlockId: b.id,
  planTime:    clockText(b.startTime),
});
