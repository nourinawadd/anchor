// Which colour a subject gets: by its place in the user's list (there are at most 3).
import type { SubjectColor } from './theme';

const ORDER: SubjectColor[] = ['sea', 'foam', 'urchin'];

export function subjectColor(categoryId: string | null | undefined, categories: { id: string }[] | undefined): SubjectColor {
  const i = (categories ?? []).findIndex(c => c.id === categoryId);
  return ORDER[i < 0 ? 0 : i % ORDER.length];
}
