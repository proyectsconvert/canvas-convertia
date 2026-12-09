import { requirePerm } from "@/lib/guard";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { useState } from "react";
import { ArrowRight, Search } from "lucide-react";
import { campaignsQuery } from "@/lib/campus";
import { matchesCampaign, useActiveCampaign } from "@/lib/active-campaign";
import { CampaignMark, Flag } from "@/components/campus/Marks";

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
  const { data } = useQuery(campaignsQuery);
  const active = useActiveCampaign();
  const [q, setQ] = useState("");
  const [country, setCountry] = useState("all");
  const countries = (data?.countries ?? []).filter((c) => country === "all" || c.code === country);

  return (
    <div>
      <div className="mb-6">
        <p className="eyebrow">Elige la operación</p>
        <h1 className="mt-2 text-3xl font-bold">Campañas</h1>
        <p className="text-muted-foreground">Solo ves las campañas que tienes autorizadas.</p>
      </div>
      <div className="mb-6 flex flex-wrap gap-3">
        <div className="flex flex-1 items-center gap-2 rounded-lg border border-border bg-card px-3">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar campaña" className="h-11 flex-1 bg-transparent outline-none" />
        </div>
        <select value={country} onChange={(e) => setCountry(e.target.value)} className="h-11 rounded-lg border border-border bg-card px-3">
          <option value="all">Todos los países</option>
          {data?.countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select>
      </div>
      <div className="grid items-start gap-5 md:grid-cols-2 lg:grid-cols-3">
        {countries.map((c, ci) => {
          const list = (data?.campaigns ?? []).filter((k) => k.country_code === c.code && matchesCampaign(active, k.id) && k.name.toLowerCase().includes(q.toLowerCase()));
          if (!list.length) return null;
          return (
            <motion.section key={c.code} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: ci * 0.08 }} className="rounded-2xl border border-border bg-card p-6">
              <h2 className="mb-4 flex items-center gap-3 text-lg font-semibold">
                <Flag code={c.code} /> {c.name}
                <small className="ml-auto text-xs font-normal text-muted-foreground">{list.length} campañas</small>
              </h2>
              {list.map((k) => (
                <motion.div key={k.id} whileHover={{ y: -2 }}>
                  <Link to="/campanas/$slug" params={{ slug: k.slug }} className="my-2.5 flex items-center gap-3 rounded-lg border border-transparent bg-mint/60 px-3 py-4 transition hover:border-leaf">
                    <CampaignMark mark={k.mark} bg={k.mark_bg} fg={k.mark_fg} />
                    <span className="font-medium">{k.name}</span>
                    <ArrowRight className="ml-auto h-4 w-4 text-primary" />
                  </Link>
                </motion.div>
              ))}
            </motion.section>
          );
        })}
      </div>
      {data && data.campaigns.length === 0 && <p className="py-16 text-center text-muted-foreground">Aún no tienes campañas asignadas.</p>}
    </div>
  );
}
