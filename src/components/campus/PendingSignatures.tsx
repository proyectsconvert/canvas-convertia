import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { PenLine } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { readDetails } from "@/lib/certificates";
import { CertificateDocument } from "@/components/campus/CertificateCanvas";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

const PAGE = 25;
type Filter = "pendientes" | "todos" | "revocados";

/** Issued certificates the signed-in trainer/coordinator/manager can see (RLS), co-sign, revoke or restore. */
export function PendingSignatures() {
  const qc = useQueryClient();
  const [open, setOpen] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState<Filter>("pendientes");
  const { data } = useQuery({
    queryKey: ["certificates-to-sign", page, filter],
    queryFn: async () => {
      const { data: auth } = await supabase.auth.getSession();
      const me = auth.session?.user.id ?? "";
      let q = supabase.from("certificates").select("*, courses(title), certificate_signatures(signer_id, kind)", { count: "exact" }).neq("user_id", me).order("issued_at", { ascending: false });
      if (filter === "revocados") q = q.eq("status", "revocado");
      else q = q.eq("status", "vigente");
      const certs = await q.range(page * PAGE, page * PAGE + PAGE - 1);
      if (certs.error) throw certs.error;
      const people = certs.data.length ? await supabase.from("profiles").select("id, full_name").in("id", [...new Set(certs.data.map((c) => c.user_id))]) : { data: [], error: null };
      if (people.error) throw people.error;
      const names = new Map(people.data.map((p) => [p.id, p.full_name]));
      let rows = certs.data.map((c) => ({ ...c, person: names.get(c.user_id) ?? "Participante", signedByMe: c.certificate_signatures.some((s) => s.signer_id === me) }));
      if (filter === "pendientes") rows = rows.filter((r) => !r.signedByMe);
      return { rows, total: certs.count ?? 0 };
    },
  });
  const rows = data?.rows ?? [];
  const total = data?.total ?? 0;
  const current = rows.find((c) => c.id === open);

  async function revoke(id: string, restore: boolean) {
    const reason = restore ? "" : window.prompt("Motivo de la revocación (queda registrado):") ?? "";
    if (!restore && !reason.trim()) return;
    const r = await supabase.rpc("revoke_certificate", { _certificate: id, _reason: reason, _restore: restore });
    if (r.error) { toast.error(r.error.message); return; }
    toast.success(restore ? "Certificado restablecido" : "Certificado revocado");
    qc.invalidateQueries({ queryKey: ["certificates-to-sign"] });
  }

  return (
    <section className="mb-8 rounded-lg border border-border bg-card p-4">
      <h2 className="mb-1 flex items-center gap-2 font-semibold"><PenLine className="h-4 w-4 text-primary" />Gestión de certificados emitidos</h2>
      <p className="mb-3 text-sm text-muted-foreground">Firma como formador, coordinador o gerente los certificados de tu equipo, o revócalos con un motivo registrado.</p>
      <div className="mb-3 flex flex-wrap gap-2">
        {(["pendientes", "todos", "revocados"] as Filter[]).map((f) => (
          <Button key={f} size="sm" variant={filter === f ? "default" : "outline"} onClick={() => { setFilter(f); setPage(0); }}>
            {f === "pendientes" ? "Sin mi firma" : f === "todos" ? "Vigentes" : "Revocados"}
          </Button>
        ))}
      </div>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">No hay certificados en esta vista.</p> : (
        <div className="divide-y divide-border">
          {rows.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
              <span className="font-semibold">{c.person}</span>
              <span className="text-muted-foreground">{c.courses?.title}</span>
              <span className="text-xs text-muted-foreground">{c.code}</span>
              {c.status === "revocado" && <span className="text-xs font-semibold text-destructive">Revocado{c.revoked_reason ? `: ${c.revoked_reason}` : ""}</span>}
              <div className="ml-auto flex gap-2">
                {c.status === "vigente" && <Button size="sm" variant={c.signedByMe ? "ghost" : "outline"} onClick={() => setOpen(c.id)}>{c.signedByMe ? "Ver firmado" : "Firmar"}</Button>}
                <Button size="sm" variant="ghost" onClick={() => revoke(c.id, c.status === "revocado")}>{c.status === "revocado" ? "Restablecer" : "Revocar"}</Button>
              </div>
            </div>
          ))}
        </div>
      )}
      {total > PAGE && (
        <div className="mt-3 flex items-center gap-3 text-xs text-muted-foreground">
          <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</Button>
          <span>Página {page + 1} de {Math.ceil(total / PAGE)}</span>
          <Button size="sm" variant="outline" disabled={(page + 1) * PAGE >= total} onClick={() => setPage(page + 1)}>Siguiente</Button>
        </div>
      )}
      {current && (
        <Dialog open onOpenChange={(o) => !o && setOpen(null)}>
          <DialogContent className="max-h-[90vh] w-[96vw] max-w-5xl overflow-auto">
            <DialogTitle>{current.courses?.title}</DialogTitle>
            <CertificateDocument {...readDetails(current.design_snapshot, { name: current.person, course: current.courses?.title ?? "", code: current.code, issued_at: current.issued_at })} certificateId={current.id} signAs="responsable" />
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
