/**
 * Single learning-progress rule shared by Inicio, Mi aprendizaje, Campañas, Dashboard and Reportes.
 * Units = unique lessons + 1 if the course has a quiz. A course with no lessons and no quiz is never complete.
 * Only canonical evidence counts: lesson_progress rows and passed quiz_attempts (never module:* events or client XP).
 */
export type ProgressCourse = { id: string; lessonIds: string[]; questionCount: number };

export function courseProgress(c: ProgressCourse, doneLessons: Set<string>, passedCourses: Set<string>) {
  const lessons = [...new Set(c.lessonIds)];
  const hasQuiz = c.questionCount > 0;
  const units = lessons.length + (hasQuiz ? 1 : 0);
  if (!units) return { pct: 0, complete: false, units: 0, done: 0 };
  const done = lessons.filter((l) => doneLessons.has(l)).length + (hasQuiz && passedCourses.has(c.id) ? 1 : 0);
  return { pct: Math.round((done / units) * 100), complete: done === units, units, done };
}

/** Text that a spreadsheet would interpret as a formula is prefixed with an apostrophe. */
export function csvCell(v: string | number) {
  if (typeof v === "number") return String(v);
  const s = String(v);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}
