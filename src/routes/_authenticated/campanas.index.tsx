import { requirePerm } from "@/lib/guard";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { useState } from "react";
import { ArrowRight, Filter, Grid3x3, Search, X } from "lucide-react";
import { campaignsQuery } from "@/lib/campus";
import { matchesCampaign, setActiveCampaign, useActiveCampaign } from "@/lib/active-campaign";
import { CampaignMark, Flag } from "@/components/campus/Marks";
import { PageHead } from "@/components/campus/AppShell";
import { EmptyState, PageSkeleton } from "@/components/campus/UiPrimitives";

export const Route = createFileRoute("/_authenticated/campanas/")({
  beforeLoad: requirePerm("tab_campanas"),
  head: () => ({
    meta: [
      { title: "Campañas · Campus Vivo" },
      { name: "description", content: "Elige la operación de tu país para ingresar a su formación." },
      { property: "og:title", content: "Campañas · Campus Vivo" },
      { property: "og:description", content: "Campañas de Convertia por país." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Campaigns,
});

function Campaigns() {
  const { data, isLoading } = useQuery(campaignsQuery);
  const active = useActiveCampaign();
  const [q, setQ] = useState("");
  const [country, setCountry] = useState("all");

  const countries = (data?.countries ?? []).filter((c) => country === "all" || c.code === country);
  const activeCamp = data?.campaigns.find((k) => k.id === active);

  const grouped = countries
    .map((c) => ({
      country: c,
      list: (data?.campaigns ?? []).filter(
        (k) => k.country_code === c.code && matchesCampaign(active, k.id) && k.name.toLowerCase().includes(q.toLowerCase()),
      ),
    }))
    .filter((g) => g.list.length > 0);

  return (
    <div>
      <PageHead
        eyebrow="Elige la operación"
        title="Campañas"
        sub="Ingresa a cada operación para revisar su ruta de formación, cursos y avances."
      />

      {activeCamp && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/25 bg-mint/60 px-4 py-2.5 text-xs">
          <span className="flex items-center gap-2 text-deep">
            <Filter className="h-3.5 w-3.5 text-primary" />
            Mostrando solo la campaña activa: <b>{activeCamp.name}</b>
          </span>
          <button onClick={() => setActiveCampaign("")} className="font-semibold text-primary underline">
            Ver todas mis campañas
          </button>
        </div>
      )}

      <div className="mb-6 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar campaña…"
            className="h-10 w-full rounded-xl border border-border bg-card pl-9 pr-8 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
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
        <select
          value={country}
          onChange={(e) => setCountry(e.target.value)}
          aria-label="Filtrar por país"
          className="h-10 rounded-xl border border-border bg-card px-3 text-sm"
        >
          <option value="all">Todos los países ({data?.countries.length ?? 0})</option>
          {data?.countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {isLoading ? (
        <PageSkeleton cards={0} rows={4} />
      ) : grouped.length === 0 ? (
        <EmptyState
          icon={Grid3x3}
          title={data?.campaigns.length ? "Ninguna campaña coincide con los filtros" : "Aún no tienes campañas asignadas"}
          description={
            data?.campaigns.length
              ? "Prueba limpiando la búsqueda, el filtro de país o la campaña activa."
              : "Cuando te asignen a una operación aparecerá aquí."
          }
          action={
            data?.campaigns.length ? (
              <button
                onClick={() => {
                  setQ("");
                  setCountry("all");
                  setActiveCampaign("");
                }}
                className="rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold text-primary hover:bg-mint"
              >
                Mostrar todas las campañas
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid items-start gap-5 md:grid-cols-2 lg:grid-cols-3">
          {grouped.map(({ country: c, list }, ci) => (
            <motion.section
              key={c.code}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: ci * 0.05 }}
              className="rounded-2xl border border-border bg-card p-5 shadow-soft"
            >
              <h2 className="mb-4 flex items-center gap-3 text-base font-semibold">
                <Flag code={c.code} logoUrl={(c as any).logo_url} icon={(c as any).icon} /> {c.name}
                <span className="ml-auto rounded-full bg-band px-2.5 py-0.5 font-mono-ui text-[11px] font-medium text-muted-foreground">
                  {list.length}
                </span>
              </h2>
              <div className="space-y-2.5">
                {list.map((k) => (
                  <Link
                    key={k.id}
                    to="/campanas/$slug"
                    params={{ slug: k.slug }}
                    className="group flex items-center gap-3 rounded-xl border border-transparent bg-mint/55 px-3.5 py-3.5 transition-all hover:-translate-y-0.5 hover:border-primary/35 hover:bg-mint"
                  >
                    <CampaignMark
                      mark={k.mark}
                      bg={k.mark_bg}
                      fg={k.mark_fg}
                      logoUrl={(k as any).logo_url}
                      icon={(k as any).icon}
                    />
                    <span className="min-w-0 flex-1 truncate font-semibold text-foreground">{k.name}</span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-primary transition-transform group-hover:translate-x-0.5" />
                  </Link>
                ))}
              </div>
            </motion.section>
          ))}
        </div>
      )}
    </div>
  );
}
