import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  Award,
  Ban,
  CheckCircle2,
  CheckSquare,
  Clock,
  Eye,
  PenLine,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { SIGNER_ROLE_SUGGESTIONS, readDetails } from "@/lib/certificates";
import { fetchSavedSignatures } from "@/lib/saved-signatures";
import { CertificateDocument } from "@/components/campus/CertificateCanvas";
import { SavedSignaturesManager } from "@/components/campus/SavedSignaturesManager";
import { EmptyState, PageSkeleton, StatCard } from "@/components/campus/UiPrimitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

const PAGE = 20;
type Filter = "pendientes" | "todos" | "revocados";

/** Issued certificates workspace: Sin mi firma, Vigentes, Revocados, individual & bulk signing. */
export function PendingSignatures({ onGoSignatures }: { onGoSignatures?: () => void }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState<Filter>("pendientes");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkSigId, setBulkSigId] = useState("");
  const [bulkName, setBulkName] = useState("");
  const [bulkRole, setBulkRole] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<{ id: string; person: string; restore: boolean } | null>(null);
  const [revokeReason, setRevokeReason] = useState("");
  const [revokeBusy, setRevokeBusy] = useState(false);

  const { data: savedSigs = [] } = useQuery({
    queryKey: ["user-signatures"],
    queryFn: fetchSavedSignatures,
  });

  // Load up to 400 issued certificates in scope so Sin mi firma / Vigentes / Revocados counts and pagination stay exact.
  const { data, isLoading } = useQuery({
    queryKey: ["certificates-to-sign"],
    queryFn: async () => {
      const { data: auth } = await supabase.auth.getSession();
      const me = auth.session?.user.id ?? "";
      const certs = await supabase
        .from("certificates")
        .select("*, courses(title), certificate_signatures(signer_id, signer_name, signer_role, kind)")
        .neq("user_id", me)
        .order("issued_at", { ascending: false })
        .limit(400);
      if (certs.error) throw certs.error;
      const userIds = [...new Set(certs.data.map((c) => c.user_id))];
      const people = userIds.length
        ? await supabase.from("profiles").select("id, full_name").in("id", userIds)
        : { data: [], error: null };
      if (people.error) throw people.error;
      const names = new Map(people.data.map((p) => [p.id, p.full_name]));
      return certs.data.map((c) => {
        const sigs = c.certificate_signatures ?? [];
        const respSigs = sigs.filter((s) => s.kind === "responsable");
        const partSigned = sigs.some((s) => s.kind === "participante");
        return {
          ...c,
          person: names.get(c.user_id) ?? "Participante",
          signedByMe: sigs.some((s) => s.signer_id === me),
          respCount: respSigs.length,
          partSigned,
          signerSummary: respSigs.map((s) => `${s.signer_name} (${s.signer_role})`),
        };
      });
    },
  });

  const all = data ?? [];
  const counts = useMemo(
    () => ({
      pendientes: all.filter((c) => c.status === "vigente" && !c.signedByMe).length,
      vigentes: all.filter((c) => c.status === "vigente").length,
      revocados: all.filter((c) => c.status === "revocado").length,
      firmadosPorMi: all.filter((c) => c.status === "vigente" && c.signedByMe).length,
    }),
    [all],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all
      .filter((c) => {
        if (filter === "pendientes") return c.status === "vigente" && !c.signedByMe;
        if (filter === "revocados") return c.status === "revocado";
        return c.status === "vigente";
      })
      .filter(
        (c) =>
          !q ||
          `${c.person} ${c.courses?.title ?? ""} ${c.code}`.toLowerCase().includes(q),
      );
  }, [all, filter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const safePage = Math.min(page, totalPages - 1);
  const rows = filtered.slice(safePage * PAGE, (safePage + 1) * PAGE);
  const current = all.find((c) => c.id === open);

  const selectableRows = rows.filter((r) => r.status === "vigente" && !r.signedByMe);
  const allVisibleSelected =
    selectableRows.length > 0 && selectableRows.every((r) => selectedIds.has(r.id));

  function toggleOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllVisible() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        selectableRows.forEach((r) => next.delete(r.id));
      } else {
        selectableRows.forEach((r) => next.add(r.id));
      }
      return next;
    });
  }

  function selectAllPending() {
    const pendingIds = filtered.filter((r) => r.status === "vigente" && !r.signedByMe).map((r) => r.id);
    setSelectedIds(new Set(pendingIds));
  }

  function openBulkModal() {
    const def = savedSigs.find((s) => s.is_default) ?? savedSigs[0];
    if (def) {
      setBulkSigId(def.id);
      setBulkName(def.signer_name);
      setBulkRole(def.signer_role);
    }
    setBulkOpen(true);
  }

  async function executeBulkSign() {
    const sig = savedSigs.find((s) => s.id === bulkSigId) ?? savedSigs[0];
    if (!sig) {
      toast.error("Crea o selecciona una firma guardada primero");
      return;
    }
    const ids = [...selectedIds];
    if (!ids.length) return;
    setBulkBusy(true);
    try {
      const finalName = bulkName.trim() || sig.signer_name;
      const finalRole = bulkRole.trim() || sig.signer_role;
      const sb = supabase as any;
      const rpc = await sb.rpc("bulk_sign_certificates", {
        _certificate_ids: ids,
        _image: sig.image,
        _signer_name: finalName,
        _signer_role: finalRole,
      });

      let signedCount = 0;
      if (!rpc.error) {
        signedCount = Number(rpc.data) || ids.length;
      } else {
        // Fallback when migration 0038 hasn't been applied to the remote DB yet
        const { data: auth } = await supabase.auth.getUser();
        const uid = auth.user?.id ?? "";
        for (const cid of ids) {
          const ins = await supabase.from("certificate_signatures").insert({
            certificate_id: cid,
            signer_id: uid,
            signer_name: finalName,
            signer_role: finalRole,
            kind: "responsable",
            image: sig.image,
          });
          if (!ins.error) signedCount++;
        }
      }

      toast.success(
        `${signedCount} certificado${signedCount === 1 ? "" : "s"} firmado${signedCount === 1 ? "" : "s"} con éxito`,
      );
      setSelectedIds(new Set());
      setBulkOpen(false);
      qc.invalidateQueries({ queryKey: ["certificates-to-sign"] });
      qc.invalidateQueries({ queryKey: ["signatures"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo completar la firma masiva");
    } finally {
      setBulkBusy(false);
    }
  }

  async function confirmRevoke() {
    if (!revokeTarget) return;
    if (!revokeTarget.restore && revokeReason.trim().length < 5) {
      toast.error("Describe el motivo de la revocación (al menos 5 caracteres)");
      return;
    }
    setRevokeBusy(true);
    try {
      const r = await supabase.rpc("revoke_certificate", {
        _certificate: revokeTarget.id,
        _reason: revokeTarget.restore ? "" : revokeReason.trim(),
        _restore: revokeTarget.restore,
      });
      if (r.error) {
        toast.error(r.error.message);
        return;
      }
      toast.success(revokeTarget.restore ? "Certificado restablecido" : "Certificado revocado");
      setRevokeTarget(null);
      setRevokeReason("");
      qc.invalidateQueries({ queryKey: ["certificates-to-sign"] });
    } finally {
      setRevokeBusy(false);
    }
  }

  return (
    <section className="space-y-5">
      {/* KPI Summary Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Sin mi firma"
          value={counts.pendientes}
          hint="Listos para revisar o firmar en lote"
          icon={Clock}
          tone={counts.pendientes > 0 ? "warning" : "default"}
          active={filter === "pendientes"}
          onClick={() => {
            setFilter("pendientes");
            setPage(0);
          }}
        />
        <StatCard
          label="Vigentes"
          value={counts.vigentes}
          hint="Certificados activos en tu alcance"
          icon={Award}
          tone="primary"
          active={filter === "todos"}
          onClick={() => {
            setFilter("todos");
            setPage(0);
          }}
        />
        <StatCard
          label="Firmados por mí"
          value={counts.firmadosPorMi}
          hint="Con tu respaldo institucional"
          icon={CheckCircle2}
          tone="success"
        />
        <StatCard
          label="Revocados"
          value={counts.revocados}
          hint="Anulados con motivo registrado"
          icon={Ban}
          tone={counts.revocados > 0 ? "destructive" : "default"}
          active={filter === "revocados"}
          onClick={() => {
            setFilter("revocados");
            setPage(0);
          }}
        />
      </div>

      {/* Filter Toolbar */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: "pendientes", label: "Sin mi firma", count: counts.pendientes },
                { id: "todos", label: "Vigentes", count: counts.vigentes },
                { id: "revocados", label: "Revocados", count: counts.revocados },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => {
                  setFilter(tab.id);
                  setPage(0);
                  setSelectedIds(new Set());
                }}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
                  filter === tab.id
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "border border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground"
                }`}
              >
                {tab.label}
                <span
                  className={`rounded-full px-1.5 py-0.2 font-mono-ui text-[10px] ${
                    filter === tab.id ? "bg-white/20 text-white" : "bg-muted text-foreground"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder="Buscar participante, curso o código…"
              className="h-9 w-full rounded-xl border border-border bg-background pl-9 pr-8 text-xs outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            />
            {search && (
              <button
                onClick={() => setSearch("")}
                aria-label="Limpiar búsqueda"
                className="absolute right-2 top-2 grid h-5 w-5 place-items-center rounded-full text-muted-foreground hover:bg-muted"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {/* Bulk Action Bar */}
        {filter === "pendientes" && filtered.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/25 bg-mint/60 px-4 py-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <button
                type="button"
                onClick={toggleAllVisible}
                className="inline-flex items-center gap-1.5 font-semibold text-deep hover:text-primary"
              >
                {allVisibleSelected ? (
                  <CheckSquare className="h-4 w-4 text-primary" />
                ) : (
                  <Square className="h-4 w-4 text-primary" />
                )}
                {allVisibleSelected ? "Quitar selección de esta página" : `Seleccionar página (${selectableRows.length})`}
              </button>
              {filtered.length > selectableRows.length && (
                <button
                  type="button"
                  onClick={selectAllPending}
                  className="font-medium text-primary underline underline-offset-2"
                >
                  Seleccionar todos los pendientes ({filtered.length})
                </button>
              )}
              {selectedIds.size > 0 && (
                <span className="rounded-full bg-primary px-2.5 py-0.5 font-semibold text-primary-foreground">
                  {selectedIds.size} seleccionado{selectedIds.size === 1 ? "" : "s"}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {selectedIds.size > 0 && (
                <Button size="sm" variant="ghost" onClick={() => setSelectedIds(new Set())}>
                  Limpiar
                </Button>
              )}
              <Button size="sm" disabled={selectedIds.size === 0} onClick={openBulkModal}>
                <Sparkles className="h-3.5 w-3.5" />
                Firmar masivamente ({selectedIds.size})
              </Button>
            </div>
          </div>
        )}

        {/* List */}
        {isLoading ? (
          <PageSkeleton cards={0} rows={5} />
        ) : rows.length === 0 ? (
          <EmptyState
            compact
            icon={filter === "pendientes" ? CheckCircle2 : Award}
            title={
              filter === "pendientes"
                ? "¡Todo al día! No tienes certificados pendientes por firmar"
                : filter === "revocados"
                  ? "No hay certificados revocados"
                  : "No hay certificados vigentes en esta vista"
            }
            description={
              search
                ? "Prueba quitando el filtro de búsqueda."
                : filter === "pendientes"
                  ? "Cuando un colaborador apruebe un curso con certificación, aparecerá aquí listo para tu firma."
                  : undefined
            }
          />
        ) : (
          <div className="space-y-2.5">
            {rows.map((c) => {
              const selectable = c.status === "vigente" && !c.signedByMe;
              const isSelected = selectedIds.has(c.id);
              return (
                <div
                  key={c.id}
                  className={`flex flex-wrap items-center gap-3 rounded-xl border p-4 transition-all ${
                    isSelected
                      ? "border-primary bg-mint/45"
                      : c.status === "revocado"
                        ? "border-destructive/20 bg-destructive/[0.03]"
                        : "border-border bg-background/60 hover:border-primary/30 hover:bg-card"
                  }`}
                >
                  {selectable && (
                    <button
                      type="button"
                      onClick={() => toggleOne(c.id)}
                      aria-label={`Seleccionar certificado de ${c.person}`}
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-primary hover:bg-mint"
                    >
                      {isSelected ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4 text-muted-foreground" />}
                    </button>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">{c.person}</span>
                      <span className="rounded-full bg-band px-2 py-0.5 font-mono-ui text-[10px] font-medium text-muted-foreground">
                        {c.code}
                      </span>
                      {c.status === "vigente" && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            c.signedByMe
                              ? "bg-success-soft text-success"
                              : "bg-warning-soft text-warning-foreground"
                          }`}
                        >
                          {c.signedByMe ? "Firmado por mí" : "Pendiente mi firma"}
                        </span>
                      )}
                      {c.status === "revocado" && (
                        <span className="rounded-full bg-destructive/10 px-2.5 py-0.5 text-[11px] font-semibold text-destructive">
                          Revocado
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      <b className="font-medium text-foreground/90">{c.courses?.title ?? "Curso"}</b> · Emitido el{" "}
                      {new Date(c.issued_at).toLocaleDateString("es")}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5">
                        <Users className="h-3 w-3" />
                        {c.respCount} firma{c.respCount === 1 ? "" : "s"} responsable{c.respCount === 1 ? "" : "s"}
                        {c.partSigned ? " + participante" : ""}
                      </span>
                      {c.signerSummary.length > 0 && (
                        <span className="truncate">Firmantes: {c.signerSummary.join(" · ")}</span>
                      )}
                      {c.status === "revocado" && c.revoked_reason && (
                        <span className="font-medium text-destructive">Motivo: {c.revoked_reason}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {c.status === "vigente" && (
                      <Button
                        size="sm"
                        variant={c.signedByMe ? "outline" : "default"}
                        onClick={() => setOpen(c.id)}
                      >
                        {c.signedByMe ? (
                          <>
                            <Eye className="h-3.5 w-3.5" /> Ver certificado
                          </>
                        ) : (
                          <>
                            <PenLine className="h-3.5 w-3.5" /> Revisar y firmar
                          </>
                        )}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      className={c.status === "revocado" ? "text-primary" : "text-destructive hover:bg-destructive/10 hover:text-destructive"}
                      onClick={() => {
                        setRevokeTarget({ id: c.id, person: c.person, restore: c.status === "revocado" });
                        setRevokeReason("");
                      }}
                    >
                      {c.status === "revocado" ? (
                        <>
                          <RotateCcw className="h-3.5 w-3.5" /> Restablecer
                        </>
                      ) : (
                        <>
                          <Ban className="h-3.5 w-3.5" /> Revocar
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground">
            <span>
              Mostrando {safePage * PAGE + 1}–{Math.min((safePage + 1) * PAGE, filtered.length)} de {filtered.length}
            </span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>
                Anterior
              </Button>
              <span className="font-mono-ui">
                {safePage + 1} / {totalPages}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={safePage + 1 >= totalPages}
                onClick={() => setPage(safePage + 1)}
              >
                Siguiente
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Individual Certificate Viewer / Signer */}
      {current && (
        <Dialog open onOpenChange={(o) => !o && setOpen(null)}>
          <DialogContent className="max-h-[92vh] w-[96vw] max-w-5xl overflow-auto">
            <DialogTitle>{current.courses?.title ?? "Certificado"}</DialogTitle>
            <DialogDescription>
              {current.person} · Código {current.code}
            </DialogDescription>
            <CertificateDocument
              {...readDetails(current.design_snapshot, {
                name: current.person,
                course: current.courses?.title ?? "",
                code: current.code,
                issued_at: current.issued_at,
              })}
              certificateId={current.id}
              signAs="responsable"
            />
          </DialogContent>
        </Dialog>
      )}

      {/* Bulk Sign Dialog */}
      <Dialog open={bulkOpen} onOpenChange={(o) => !bulkBusy && setBulkOpen(o)}>
        <DialogContent className="max-h-[90vh] w-[95vw] max-w-2xl overflow-auto">
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            Firma masiva ({selectedIds.size} certificado{selectedIds.size === 1 ? "" : "s"})
          </DialogTitle>
          <DialogDescription>
            Selecciona una de tus firmas guardadas y verifica el nombre y cargo institucional que se estamparán en todos los certificados seleccionados.
          </DialogDescription>

          {savedSigs.length === 0 ? (
            <div className="space-y-3">
              <p className="rounded-xl bg-warning-soft px-3.5 py-2.5 text-xs text-warning-foreground">
                Aún no tienes una firma guardada en tu biblioteca. Crea o sube una aquí mismo para firmar masivamente:
              </p>
              <SavedSignaturesManager
                compact
                onSelect={(sig) => {
                  setBulkSigId(sig.id);
                  setBulkName(sig.signer_name);
                  setBulkRole(sig.signer_role);
                }}
              />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-2.5 sm:grid-cols-2">
                {savedSigs.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setBulkSigId(s.id);
                      setBulkName(s.signer_name);
                      setBulkRole(s.signer_role);
                    }}
                    className={`rounded-xl border p-3 text-left transition-all ${
                      (bulkSigId || savedSigs[0]?.id) === s.id
                        ? "border-primary bg-mint/50 ring-2 ring-primary/30"
                        : "border-border hover:border-primary/40"
                    }`}
                  >
                    <div className="text-xs font-semibold">{s.label}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {s.signer_name} · {s.signer_role}
                    </div>
                    <div className="mt-2 rounded-lg border border-border bg-white p-1.5">
                      <img src={s.image} alt={s.label} className="mx-auto h-12 object-contain" />
                    </div>
                  </button>
                ))}
              </div>

              <div className="grid gap-3 rounded-xl border border-border bg-band/40 p-3.5 sm:grid-cols-2">
                <label className="block text-xs font-semibold">
                  Nombre a estampar
                  <Input className="mt-1 bg-card" value={bulkName} onChange={(e) => setBulkName(e.target.value)} />
                </label>
                <label className="block text-xs font-semibold">
                  Cargo / Rol institucional
                  <Input className="mt-1 bg-card" value={bulkRole} onChange={(e) => setBulkRole(e.target.value)} />
                </label>
                <div className="flex flex-wrap gap-1 sm:col-span-2">
                  {SIGNER_ROLE_SUGGESTIONS.slice(0, 6).map((role) => (
                    <button
                      key={role}
                      type="button"
                      onClick={() => setBulkRole(role)}
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        bulkRole === role ? "bg-primary text-primary-foreground" : "border border-border bg-card text-muted-foreground"
                      }`}
                    >
                      {role}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                {onGoSignatures && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setBulkOpen(false);
                      onGoSignatures();
                    }}
                  >
                    Administrar mis firmas
                  </Button>
                )}
                <div className="ml-auto flex gap-2">
                  <Button variant="outline" disabled={bulkBusy} onClick={() => setBulkOpen(false)}>
                    Cancelar
                  </Button>
                  <Button disabled={bulkBusy} onClick={executeBulkSign}>
                    <PenLine className="h-4 w-4" />
                    {bulkBusy ? "Firmando lote…" : `Firmar ${selectedIds.size} certificados`}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Revoke / Restore Dialog */}
      <Dialog open={!!revokeTarget} onOpenChange={(o) => !revokeBusy && !o && setRevokeTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogTitle>
            {revokeTarget?.restore ? "Restablecer certificado" : "Revocar certificado"}
          </DialogTitle>
          <DialogDescription>
            {revokeTarget?.restore
              ? `El certificado de ${revokeTarget.person} volverá a estado vigente y verificable.`
              : `Indica el motivo por el cual se revoca el certificado de ${revokeTarget?.person}. Quedará registrado para auditoría.`}
          </DialogDescription>
          {!revokeTarget?.restore && (
            <Textarea
              value={revokeReason}
              onChange={(e) => setRevokeReason(e.target.value)}
              placeholder="Ej. Actualización obligatoria de protocolo / error en emisión…"
              className="min-h-24"
              maxLength={400}
            />
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={revokeBusy} onClick={() => setRevokeTarget(null)}>
              Cancelar
            </Button>
            <Button
              variant={revokeTarget?.restore ? "default" : "destructive"}
              disabled={revokeBusy}
              onClick={confirmRevoke}
            >
              {revokeBusy ? "Procesando…" : revokeTarget?.restore ? "Restablecer" : "Confirmar revocación"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
