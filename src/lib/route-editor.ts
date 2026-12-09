import type { StageDraft } from "@/lib/campaign-route";

/** Pure helpers for the campaign route editor (tested in src/test/route-editor.test.ts). */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from < 0 || to < 0 || from >= list.length || to >= list.length || from === to) return list;
  const n = [...list];
  const [x] = n.splice(from, 1);
  n.splice(to, 0, x!);
  return n;
}

const norm = (s: StageDraft) => [s.id, s.title, s.description, s.kind, s.required, s.archived, s.declaration_text, s.courses.join(",")];

export function stagesEqual(a: StageDraft[], b: StageDraft[]) {
  return a.length === b.length && a.every((s, i) => JSON.stringify(norm(s)) === JSON.stringify(norm(b[i]!)));
}

export const isRouteConflict = (msg: string) => /otra persona guard/i.test(msg);
