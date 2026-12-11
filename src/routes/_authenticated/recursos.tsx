import { useInstitution } from "@/lib/institution";
import { requirePerm, warm } from "@/lib/guard";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { useState } from "react";
import { FolderOpen, PlayCircle, Search, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { documentsQuery } from "@/lib/campus";
import { matchesCampaign, useActiveCampaign } from "@/lib/active-campaign";
import { docCategory, docExtBadge, DocIcon, openDocument, type DocCategory } from "./contenidos";
import { openViewer } from "@/components/campus/MediaViewer";
import { PageHead } from "@/components/campus/AppShell";
import { EmptyState } from "@/components/campus/UiPrimitives";

export const Route = createFileRoute("/_authenticated/recursos")({
  beforeLoad: requirePerm("tab_recursos"),
  loader: warm(() => [documentsQuery]),
  head: () => ({
    meta: [
      { title: "Mis recursos · Campus Vivo" },
      { name: "description", content: "Documentos, presentaciones, videos y audios de tus campañas." },
      { property: "og:title", content: "Mis recursos · Campus Vivo" },
      { property: "og:description", content: "Material de apoyo de tus campañas." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Resources,
});

const FILTER_TABS: { id: "all" | DocCategory; label: string }[] = [
  { id: "all", label: "Todos" },
  { id: "documento", label: "Documentos" },
  { id: "presentacion", label: "Presentaciones" },
  { id: "hoja", label: "Hojas" },
  { id: "video", label: "Videos" },
  { id: "audio", label: "Audios" },
  { id: "imagen", label: "Imágenes" },
  { id: "web", label: "Enlaces" },
];

function Resources() {
  const { data: docs = [] } = useQuery(documentsQuery);
  const { data: videos = [] } = useQuery({
    queryKey: ["lesson-videos", "scoped"],
    queryFn: async () => {
      const r = await supabase
        .from("lessons")
        .select("id, title, video_url, course_modules(course_id, courses(title, status, campaign_id, tenant_id))")
        .not("video_url", "is", null);
      if (r.error) throw r.error;
      return r.data;
    },
  });
  const active = useActiveCampaign();
  const { tenantId } = useInstitution();
  const [q, setQ] = useState("");
  const [type, setType] = useState<"all" | DocCategory>("all");

  const shownDocs = docs.filter(
    (d) =>
      matchesCampaign(active, d.campaign_id) &&
      (!active || d.tenant_id === tenantId) &&
      (type === "all" || docCategory(d) === type) &&
      `${d.title} ${d.topic} ${d.campaigns?.name ?? ""}`.toLowerCase().includes(q.toLowerCase()),
  );
  const shownVideos =
    type === "all" || type === "video"
      ? videos.filter(
          (v) =>
            v.course_modules?.courses?.status === "published" &&
            matchesCampaign(active, v.course_modules.courses.campaign_id) &&
            (!active || v.course_modules.courses.tenant_id === tenantId) &&
            `${v.title} ${v.course_modules.courses.title}`.toLowerCase().includes(q.toLowerCase()),
        )
      : [];

  return (
    <div>
      <PageHead
        eyebrow="Para leer y practicar"
        title="Mis recursos"
        sub="Documentos, presentaciones, videos y audios de las campañas a las que tienes acceso."
      />

      <div className="mb-5 space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar documento, presentación, video o tema…"
            className="h-10 w-full rounded-xl border border-border bg-card pl-9 pr-9 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          />
          {q && (
            <button
              onClick={() => setQ("")}
              aria-label="Limpiar búsqueda"
              className="absolute right-2.5 top-2.5 grid h-5 w-5 place-items-center rounded-full text-muted-foreground hover:bg-muted"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {FILTER_TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setType(t.id)}
              className={`rounded-full px-3.5 py-1 text-xs font-semibold transition-colors ${
                type === t.id
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {shownDocs.length + shownVideos.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title={q || type !== "all" ? "Sin recursos que coincidan con el filtro" : "Aún no hay recursos disponibles"}
          description={
            q || type !== "all"
              ? "Prueba cambiando el tipo de archivo o el texto de búsqueda."
              : "Cuando tu equipo cargue documentos, presentaciones o videos aparecerán aquí."
          }
          action={
            q || type !== "all" ? (
              <button
                onClick={() => {
                  setQ("");
                  setType("all");
                }}
                className="rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold text-primary hover:bg-mint"
              >
                Ver todos los recursos
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shownDocs.map((d, i) => {
            const badge = docExtBadge(d);
            return (
              <motion.button
                key={d.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i * 0.02, 0.2) }}
                onClick={() => openDocument(d)}
                className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-5 text-left shadow-soft transition-all hover:-translate-y-0.5 hover:border-primary/40"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <DocIcon d={d} />
                    <span className={`rounded-full px-2.5 py-0.5 font-mono-ui text-[10px] font-semibold ${badge.tone}`}>
                      {badge.label}
                    </span>
                  </div>
                  <div className="mt-3 line-clamp-2 font-semibold text-foreground transition-colors group-hover:text-primary">
                    {d.title}
                  </div>
                </div>
                <small className="mt-3 block text-muted-foreground">
                  {d.campaigns?.name ?? "Global"} · {d.topic}
                </small>
              </motion.button>
            );
          })}

          {shownVideos.map((v) => (
            <button
              key={v.id}
              onClick={() => openViewer({ title: v.title, url: v.video_url })}
              className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-5 text-left shadow-soft transition-all hover:-translate-y-0.5 hover:border-primary/40"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="grid h-10 w-10 place-items-center rounded-xl bg-sky text-info">
                    <PlayCircle className="h-5 w-5" />
                  </div>
                  <span className="rounded-full bg-primary/15 px-2.5 py-0.5 font-mono-ui text-[10px] font-semibold text-primary">
                    VIDEO
                  </span>
                </div>
                <div className="mt-3 line-clamp-2 font-semibold text-foreground transition-colors group-hover:text-primary">
                  {v.title}
                </div>
              </div>
              <small className="mt-3 block text-muted-foreground">Curso · {v.course_modules?.courses?.title}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
