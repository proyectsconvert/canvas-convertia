import { createFileRoute, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Convertia · Campus Vivo" },
      { name: "description", content: "Campus de aprendizaje interactivo para los equipos de Convertia." },
      { property: "og:title", content: "Convertia · Campus Vivo" },
      { property: "og:description", content: "Descubre, practica y aplica lo que aprendes cada día." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  beforeLoad: async () => {
    const { data } = await supabase.auth.getSession();
    throw redirect({ to: data.session ? "/inicio" : "/auth" });
  },
});
