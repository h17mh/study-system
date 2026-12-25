export function sectionProgress(
  lectures: { id: string }[],
  done: Record<string, boolean>,
): { done: number; total: number; complete: boolean; fraction: number } {
  const total = lectures.length;
  const count = lectures.filter((l) => done[l.id]).length;
  return {
    done: count,
    total,
    complete: total > 0 && count === total,
    fraction: total === 0 ? 0 : count / total,
  };
}
