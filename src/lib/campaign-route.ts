import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type StageDraft = {
  id: string | null; title: string; description: string; kind: "course" | "declaration"; required: boolean; archived: boolean;
  declaration_text: string; declaration_version: number; courses: string[];
};

type Snap = Omit<StageDraft, "archived">;

/**
 * Campaign route. `stages` is the editable working copy (configurators); `published` is the frozen
 * snapshot participants follow, so saving a draft never changes the live route. `accepted` only
 * holds the signed-in person's own acceptances.
 */
export const routeQuery = (campaignId: string) => queryOptions({
  queryKey: ["campaign-route", campaignId],
  queryFn: async () => {
    const { data: auth } = await supabase.auth.getSession();
    const uid = auth.session?.user.id ?? "";
    const [r, s, acc] = await Promise.all([
      supabase.from("campaign_routes").select("*").eq("campaign_id", campaignId).maybeSingle(),
      supabase.from("campaign_stages").select("*, campaign_stage_courses(course_id, position)").eq("campaign_id", campaignId).order("position"),
      supabase.from("stage_acceptances").select("stage_id, version").eq("user_id", uid),
    ]);
    for (const x of [r, s, acc]) if (x.error) throw new Error(x.error.message);
    const stages: StageDraft[] = (s.data ?? []).map((x) => ({
      id: x.id, title: x.title, description: x.description, kind: x.kind as StageDraft["kind"], required: x.required, archived: x.archived,
      declaration_text: x.declaration_text, declaration_version: x.declaration_version,
      courses: [...(x.campaign_stage_courses ?? [])].sort((a, b) => a.position - b.position).map((c) => c.course_id),
    }));
    const snap = (r.data?.status === "published" ? (r.data?.published_snapshot as Snap[] | null) : null) ?? [];
    return {
      status: r.data?.status ?? "draft", version: r.data?.version ?? 0, hasDraft: !!r.data?.has_draft,
      stages, published: snap.map((x) => ({ ...x, archived: false })) as StageDraft[],
      accepted: new Set((acc.data ?? []).map((a) => `${a.stage_id}:${a.version}`)),
    };
  },
});
