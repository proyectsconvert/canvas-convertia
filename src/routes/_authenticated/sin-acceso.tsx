import { createFileRoute, Link } from "@tanstack/react-router";
import { ShieldOff } from "lucide-react";

export const Route = createFileRoute("/_authenticated/sin-acceso")({
  head: () => ({
    meta: [
      { title: "Sin acceso · Campus Vivo" },
      { name: "description", content: "Tu rol no tiene permiso para este módulo del campus." },
      { property: "og:title", content: "Sin acceso · Campus Vivo" },
      { property: "og:description", content: "Módulo restringido por rol." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <div className="mx-auto my-16 max-w-md rounded-2xl border border-border bg-card p-8 text-center">
      <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-mint text-primary"><ShieldOff className="h-5 w-5" /></div>
      <h1 className="mt-4 text-xl font-semibold">No tienes acceso a este módulo</h1>
      <p className="mt-2 text-sm text-muted-foreground">Tu rol no incluye este permiso. Si lo necesitas, pídelo a un administrador.</p>
      <Link to="/inicio" className="mt-6 inline-flex rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground">Ir a la página principal</Link>
    </div>
  ),
});
