import { useInstitution } from "@/lib/institution";
import { requirePerm, warm } from "@/lib/guard";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { useState } from "react";
import { FileText, PlayCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { documentsQuery } from "@/lib/campus";
import { matchesCampaign, useActiveCampaign } from "@/lib/active-campaign";
import { DocIcon, openDocument } from "./contenidos";
import { openViewer } from "@/components/campus/MediaViewer";
import { PageHead } from "@/components/campus/AppShell";

export const Route = createFileRoute("/_authenticated/recursos")({
  beforeLoad: requirePerm("tab_recursos"),
  loader: warm(() => [documentsQuery]),
  head: () => ({
    meta: [
      { title: "Mis recursos · Campus Vivo" },
      { name: "description", content: "Documentos y videos de tus campañas para leer y practicar." },
      { property: "og:title", content: "Mis recursos · Campus Vivo" },
      { property: "og:description", content: "Material de apoyo de tus campañas." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Resources,
});

function Resources() {
  const { data: docs = [] } = useQuery(documentsQuery);
  const { data: videos = [] } = useQuery({
    queryKey: ["lesson-videos", "scoped"],
    queryFn: async () => { const r=await supabase.from("lessons").select("id, title, video_url, course_modules(course_id, courses(title, status, campaign_id, tenant_id))").not("video_url", "is", null); if(r.error) throw r.error; return r.data; },
  });
  const active = useActiveCampaign();
  const {tenantId} = useInstitution();
  const [q, setQ] = useState("");
  const shownDocs = docs.filter((d) => matchesCampaign(active, d.campaign_id) && (!active || d.tenant_id===tenantId) && `${d.title} ${d.topic}`.toLowerCase().includes(q.toLowerCase()));
  const shownVideos = videos.filter((v) => v.course_modules?.courses?.status === "published" && matchesCampaign(active,v.course_modules.courses.campaign_id) && (!active || v.course_modules.courses.tenant_id===tenantId) && v.title.toLowerCase().includes(q.toLowerCase()));

  return (
    <div>
      <PageHead eyebrow="Para leer y practicar" title="Mis recursos" sub="Material de las campañas a las que tienes acceso." />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar recurso" className="mb-5 h-11 w-full rounded-lg border border-border bg-card px-3" />
      <div className="grid gap-4 md:grid-cols-3">
        {shownDocs.map((d, i) => (
          <motion.button key={d.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }} whileHover={{ y: -3 }} onClick={() => openDocument(d)} className="rounded-2xl border border-border bg-card p-5 text-left">
            <DocIcon d={d} />
            <div className="mt-3 font-semibold">{d.title}</div>
            <small className="text-muted-foreground">{d.campaigns?.name ?? "Global"} · {d.topic}</small>
          </motion.button>
        ))}
        {shownVideos.map((v) => (
          <button key={v.id} onClick={() => openViewer({ title: v.title, url: v.video_url })} className="rounded-2xl border border-border bg-card p-5 text-left transition hover:-translate-y-0.5">
            <div className="grid h-10 w-10 place-items-center rounded-lg bg-sky text-primary"><PlayCircle className="h-4 w-4" /></div>
            <div className="mt-3 font-semibold">{v.title}</div>
            <small className="text-muted-foreground">Video · {v.course_modules?.courses?.title}</small>
          </button>
        ))}
      </div>
      {shownDocs.length + shownVideos.length === 0 && <p className="py-16 text-center text-muted-foreground">Aún no hay recursos disponibles para ti.</p>}
    </div>
  );
}
