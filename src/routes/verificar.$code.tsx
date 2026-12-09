import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Award } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { CertificateDocument } from "@/components/campus/CertificateCanvas";
import { readDetails, readSignatures } from "@/lib/certificates";

export const Route = createFileRoute("/verificar/$code")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Verificar certificado · Campus Vivo" },
      { name: "description", content: "Verifica la autenticidad de un certificado de Campus Vivo." },
      { property: "og:title", content: "Verificar certificado · Campus Vivo" },
      { property: "og:description", content: "Comprueba un certificado emitido por Convertia." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Verify,
});

function Verify() {
  const { code } = Route.useParams();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["verify", code],
    queryFn: async () => { const res = await supabase.rpc("verify_certificate", { _code: code }); if (res.error) throw res.error; return res.data as { name: string; course: string; issued_at: string; code: string; snapshot: unknown; signatures?: unknown; participant_signed?: boolean; responsible_signed?: boolean; status?: "vigente" | "revocado" | "vencido" } | null; },
  });
  return (
    <div className="min-h-screen px-4 py-8 md:px-8">
      <div className="mx-auto w-full max-w-5xl">
        <img src="/convertia-logo.png" alt="Convertia" className="mx-auto mb-6 h-9" />
        <Award className="mx-auto h-12 w-12 text-gold" />
        {isLoading ? (
          <p className="mt-4 text-muted-foreground">Verificando…</p>
        ) : isError ? (
          <div className="mt-4"><h1 className="text-xl font-bold">No pudimos verificar en este momento</h1><p className="text-muted-foreground">El servicio no respondió. Esto no significa que el certificado no exista.</p><button onClick={() => refetch()} className="mt-3 text-xs font-semibold text-primary">Reintentar</button></div>
        ) : data ? (
          <>
            <h1 className={`mt-4 text-2xl font-bold ${data.status && data.status !== "vigente" ? "text-destructive" : ""}`}>
              {data.status === "revocado" ? "Certificado revocado · no es válido" : data.status === "vencido" ? "Certificado vencido" : data.participant_signed ? (data.responsible_signed ? "Certificado válido y firmado" : "Certificado válido · firma del responsable pendiente") : "Certificado emitido · firma del participante pendiente"}
            </h1>
            <p className="mb-6 mt-2 text-muted-foreground">Otorgado a <b>{data.name}</b> por aprobar <b>{data.course}</b></p>
            {(() => { const d = readDetails(data.snapshot, { name: data.name, course: data.course, issued_at: data.issued_at, code: data.code }); return <CertificateDocument design={d.design} details={{ ...d.details, signatures: readSignatures(data.signatures) }} downloadable={false} />; })()}
          </>
        ) : (
          <h1 className="mt-4 text-xl font-bold">No encontramos este certificado</h1>
        )}
        <Link to="/" className="mt-6 inline-block text-xs font-semibold text-primary">Ir al campus</Link>
      </div>
    </div>
  );
}
