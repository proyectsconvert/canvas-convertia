/**
 * Deterministic, fair variant distribution across agents + fresh rotation when a learner returns.
 * Given N pre-generated variants (e.g. 3 or 4), different learners get different starting variants,
 * and once a learner completes one variant, returning picks a different variant.
 */
export function hashUserCourse(userId: string, courseId: string): number {
  const key = `${userId}:${courseId}`;
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function pickNextVariantForUser(
  userId: string,
  courseId: string,
  availableVariants: number[],
  completedHistoryNewestFirst: number[],
): number {
  const sorted = [...new Set(availableVariants)].sort((a, b) => a - b);
  if (sorted.length === 0) return 1;
  if (sorted.length === 1) return sorted[0]!;

  const startOffset = hashUserCourse(userId, courseId) % sorted.length;
  const orderedForUser = [...sorted.slice(startOffset), ...sorted.slice(0, startOffset)];

  // 1) Prefer any variant the user hasn't completed yet
  const completedSet = new Set(completedHistoryNewestFirst);
  const unseen = orderedForUser.find((v) => !completedSet.has(v));
  if (unseen !== undefined) return unseen;

  // 2) User has completed all variants at least once → rotate to the next variant different from the last completed
  const lastPlayed = completedHistoryNewestFirst[0];
  if (lastPlayed !== undefined) {
    const lastIdx = orderedForUser.indexOf(lastPlayed);
    if (lastIdx >= 0) {
      return orderedForUser[(lastIdx + 1) % orderedForUser.length]!;
    }
  }
  return orderedForUser[0]!;
}
