import { useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Download, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { FONT_OPTIONS } from "@/lib/institution";
import { Button } from "@/components/ui/button";
import { SignaturePad } from "@/components/campus/SignaturePad";
import {
  computeSignatureLayout,
  designBlocks,
  readSignatures,
  resolveText,
  wrapCertificateText,
  type CertificateBlock,
  type CertificateDesign,
  type CertificateDetails,
} from "@/lib/certificates";

export function CertificateCanvas({
  design,
  details,
  selected,
  onSelect,
  onMove,
  showSignatureGuides = false,
  svgRef,
}: {
  design: CertificateDesign;
  details: CertificateDetails;
  selected?: string;
  onSelect?: (id: string) => void;
  onMove?: ((id: string, x: number, y: number) => void) | undefined;
  showSignatureGuides?: boolean;
  svgRef?: React.Ref<SVGSVGElement>;
}) {
  const identity = design.identity;
  const applyIdentityColors = !!(identity && design.useIdentityColors);
  const drag = useRef<{ id: string; x: number; y: number; startX: number; startY: number } | null>(null);

  const hasRealSignatures = (details.signatures?.length ?? 0) > 0;
  const placements = computeSignatureLayout(
    details.signatures,
    design.signatureSlots ?? 2,
    showSignatureGuides || !hasRealSignatures,
  );

  // When real signatures or multi-signature guides are active, suppress legacy bottom static signer blocks
  // so they never collide with the clean multi-signature band.
  const visibleBlocks = designBlocks(design).filter((b) => {
    if (onMove) return true; // Keep editable in template editor
    if ((hasRealSignatures || showSignatureGuides) && (b.id === "signature" || b.id === "role" || b.y >= 575)) {
      return false;
    }
    return true;
  });

  const lines = (block: CertificateBlock) =>
    wrapCertificateText(
      resolveText(block.text, details),
      block.size,
      Math.min(
        880,
        block.align === "middle"
          ? 2 * Math.min(block.x - 50, 1070 - block.x)
          : block.align === "start"
            ? 1040 - block.x
            : block.x - 50,
      ),
    );

  const isModernLeft = design.layout === "modern" && visibleBlocks.some((b) => b.align === "start" && b.x < 300);

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 1120 790"
      style={
        applyIdentityColors
          ? ({
              "--cert-accent": identity.primary,
              "--cert-secondary": identity.secondary,
              "--cert-ink": identity.ink,
            } as React.CSSProperties)
          : undefined
      }
      role="img"
      aria-label={`Certificado de ${details.name}`}
      className={`certificate-canvas certificate-${design.layout} palette-${design.palette} w-full select-none ${onMove ? "touch-none" : ""}`}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || !onMove) return;
        const r = e.currentTarget.getBoundingClientRect();
        onMove(
          d.id,
          Math.max(60, Math.min(1060, d.x + ((e.clientX - d.startX) * 1120) / r.width)),
          Math.max(170, Math.min(670, d.y + ((e.clientY - d.startY) * 790) / r.height)),
        );
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
    >
      <rect width="1120" height="790" fill="var(--cert-paper)" />

      {/* Decorative Layouts */}
      {design.layout === "classic" && (
        <>
          <rect x="24" y="24" width="1072" height="742" fill="none" stroke="var(--cert-accent)" strokeWidth="3.5" />
          <rect x="35" y="35" width="1050" height="720" fill="none" stroke="var(--cert-secondary)" strokeWidth="1.2" />
          <circle cx="56" cy="56" r="5" fill="var(--cert-accent)" />
          <circle cx="1064" cy="56" r="5" fill="var(--cert-accent)" />
          <circle cx="56" cy="734" r="5" fill="var(--cert-accent)" />
          <circle cx="1064" cy="734" r="5" fill="var(--cert-accent)" />
        </>
      )}
      {design.layout === "modern" && (
        <>
          <rect width="34" height="790" fill="var(--cert-accent)" />
          <rect x="34" y="0" width="1086" height="10" fill="var(--cert-secondary)" />
          <path d="M900 0H1120V195Z" fill="var(--cert-wash)" />
          <path d="M980 0H1120V120Z" fill="var(--cert-secondary)" opacity="0.28" />
          <rect x="34" y="776" width="1086" height="14" fill="var(--cert-wash)" />
        </>
      )}
      {design.layout === "elegant" && (
        <>
          <rect x="28" y="28" width="1064" height="734" fill="none" stroke="var(--cert-accent)" strokeWidth="4" />
          <rect x="40" y="40" width="1040" height="710" fill="none" stroke="var(--cert-wash)" strokeWidth="6" />
          <path
            d="M28 135V28H135M985 28H1092V135M28 655V762H135M985 762H1092V655"
            fill="none"
            stroke="var(--cert-secondary)"
            strokeWidth="10"
          />
        </>
      )}
      {design.layout === "geometric" && (
        <>
          <path d="M0 0H225L0 225Z M1120 790H895L1120 565Z" fill="var(--cert-accent)" />
          <path d="M0 242L242 0H278L0 278Z M1120 548L878 790H842L1120 512Z" fill="var(--cert-secondary)" />
          <rect x="36" y="36" width="1048" height="718" fill="none" stroke="var(--cert-wash)" strokeWidth="2" />
        </>
      )}
      {design.layout === "minimal" && (
        <>
          <rect x="44" y="44" width="1032" height="702" rx="14" fill="none" stroke="var(--cert-wash)" strokeWidth="3" />
          <line x1="90" y1="162" x2="1030" y2="162" stroke="var(--cert-accent)" strokeWidth="1.5" opacity="0.55" />
          <line x1="90" y1="696" x2="1030" y2="696" stroke="var(--cert-accent)" strokeWidth="1.5" opacity="0.55" />
        </>
      )}

      {/* Institution Logo — safely padded inside canvas so it never clips */}
      <image
        href={identity?.logo ?? "/convertia-logo.png"}
        x={isModernLeft ? 108 : 450}
        y="52"
        width="220"
        height="62"
        preserveAspectRatio={isModernLeft ? "xMinYMid meet" : "xMidYMid meet"}
      />
      <text
        x={isModernLeft ? 110 : 560}
        y="140"
        textAnchor={isModernLeft ? "start" : "middle"}
        fontSize="13"
        letterSpacing="2"
        fontFamily="Arial, sans-serif"
        fontWeight="600"
        fill="var(--cert-accent)"
      >
        {(design.institutionName ?? "CAMPUS VIVO").toUpperCase()} · FORMACIÓN Y DESARROLLO
      </text>

      {/* Editable / Resolved Text Blocks */}
      {visibleBlocks.map((b) => (
        <g
          key={b.id}
          className={onMove ? "cursor-move" : ""}
          onPointerDown={(e) => {
            if (!onMove) return;
            onSelect?.(b.id);
            e.currentTarget.ownerSVGElement?.setPointerCapture(e.pointerId);
            drag.current = { id: b.id, x: b.x, y: b.y, startX: e.clientX, startY: e.clientY };
          }}
        >
          {selected === b.id && (
            <rect
              x={b.align === "middle" ? b.x - 420 : b.align === "start" ? b.x - 8 : b.x - 840}
              y={b.y - b.size}
              width="840"
              height={lines(b).length * b.size * 1.2 + 12}
              fill="none"
              stroke="var(--cert-secondary)"
              strokeWidth="1.5"
              strokeDasharray="6 4"
            />
          )}
          <text
            x={b.x}
            y={b.y}
            textAnchor={b.align}
            fontFamily={
              identity?.font && applyIdentityColors
                ? FONT_OPTIONS[identity.font]
                : design.font === "serif"
                  ? "Georgia, serif"
                  : "Inter, Arial, sans-serif"
            }
            fontSize={b.size}
            fontWeight={b.bold ? 700 : 400}
            fontStyle={b.italic ? "italic" : "normal"}
            fill="var(--cert-ink)"
          >
            {lines(b).map((line, i) => (
              <tspan key={i} x={b.x} dy={i ? b.size * 1.2 : 0}>
                {line}
              </tspan>
            ))}
          </text>
        </g>
      ))}

      {/* Course Metadata Pill Line */}
      <text
        x={isModernLeft ? 110 : 560}
        y="522"
        textAnchor={isModernLeft ? "start" : "middle"}
        fontFamily="Arial, sans-serif"
        fontSize="15"
        fontWeight="500"
        fill="var(--cert-accent)"
      >
        {[
          details.campaign,
          details.hours ? `${details.hours} horas` : null,
          details.score != null ? `Calificación: ${details.score}%` : null,
        ]
          .filter(Boolean)
          .join("  ·  ")}
      </text>

      {/* Clean Multi-Signature Band (1, 2, 3 responsables + optional participant) */}
      {placements.map((slot) => {
        const cx = slot.x + slot.width / 2;
        if (slot.signature) {
          return (
            <g key={slot.key}>
              <image
                href={slot.signature.image}
                x={slot.x + 10}
                y="562"
                width={slot.width - 20}
                height="72"
                preserveAspectRatio="xMidYMid meet"
              />
              <line x1={slot.x} y1="640" x2={slot.x + slot.width} y2="640" stroke="var(--cert-accent)" strokeWidth="1.4" />
              <text
                x={cx}
                y="660"
                textAnchor="middle"
                fontFamily="Arial, sans-serif"
                fontSize="13.5"
                fontWeight="700"
                fill="var(--cert-ink)"
              >
                {slot.signature.name}
              </text>
              <text
                x={cx}
                y="677"
                textAnchor="middle"
                fontFamily="Arial, sans-serif"
                fontSize="11.5"
                fill="var(--cert-accent)"
              >
                {slot.signature.role}
              </text>
            </g>
          );
        }

        return (
          <g key={slot.key} opacity="0.65">
            <rect
              x={slot.x + 18}
              y="578"
              width={slot.width - 36}
              height="48"
              rx="8"
              fill="var(--cert-wash)"
              stroke="var(--cert-secondary)"
              strokeDasharray="4 4"
            />
            <line x1={slot.x} y1="640" x2={slot.x + slot.width} y2="640" stroke="var(--cert-accent)" strokeWidth="1.2" />
            <text
              x={cx}
              y="660"
              textAnchor="middle"
              fontFamily="Arial, sans-serif"
              fontSize="13"
              fontWeight="600"
              fill="var(--cert-ink)"
            >
              {slot.placeholderLabel}
            </text>
            <text
              x={cx}
              y="677"
              textAnchor="middle"
              fontFamily="Arial, sans-serif"
              fontSize="11"
              fill="var(--cert-accent)"
            >
              {slot.placeholderRole}
            </text>
          </g>
        );
      })}

      {/* Verification Footer */}
      <text
        x="560"
        y="718"
        textAnchor="middle"
        fontFamily="Arial, sans-serif"
        fontSize="13"
        fill="var(--cert-ink)"
      >
        {details.issued_at
          ? new Date(details.issued_at).toLocaleDateString("es", {
              day: "numeric",
              month: "long",
              year: "numeric",
            })
          : "Fecha de emisión"}{" "}
        · {details.code || "CÓDIGO DE VERIFICACIÓN"}
      </text>
      <text
        x="560"
        y="742"
        textAnchor="middle"
        fontFamily="Arial, sans-serif"
        fontSize="11.5"
        fill="var(--cert-accent)"
      >
        Documento verificable · {design.institutionName ?? "Convertia"}
      </text>
    </svg>
  );
}

export function CertificateDocument({
  design,
  details: baseDetails,
  certificateId,
  signAs,
  downloadable = true,
}: {
  design: CertificateDesign;
  details: CertificateDetails;
  certificateId?: string;
  signAs?: "participante" | "responsable";
  downloadable?: boolean;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const qc = useQueryClient();
  const sigs = useQuery({
    queryKey: ["signatures", certificateId],
    enabled: !!certificateId,
    queryFn: async () => {
      const r = await supabase
        .from("certificate_signatures")
        .select("*")
        .eq("certificate_id", certificateId!)
        .order("signed_at");
      if (r.error) throw r.error;
      const { data: auth } = await supabase.auth.getUser();
      return {
        mine: r.data.some((s) => s.signer_id === auth.user?.id),
        list: readSignatures(
          r.data.map((s) => ({
            name: s.signer_name,
            role: s.signer_role,
            kind: s.kind,
            image: s.image,
            signed_at: s.signed_at,
          })),
        ),
      };
    },
  });

  const details = certificateId ? { ...baseDetails, signatures: sigs.data?.list ?? [] } : baseDetails;
  const needsOwnSignature = signAs === "participante" && !details.signatures?.some((s) => s.kind === "participante");
  const respCount = (details.signatures ?? []).filter((s) => s.kind === "responsable").length;
  const expectedResp = design.signatureSlots ?? 2;

  const download = async () => {
    if (!ref.current) return;
    try {
      const { jsPDF } = await import("jspdf");
      const clone = ref.current.cloneNode(true) as SVGSVGElement;
      const style = getComputedStyle(ref.current);
      let xml = new XMLSerializer().serializeToString(clone);
      for (const name of ["paper", "ink", "accent", "secondary", "wash"]) {
        xml = xml.replaceAll(`var(--cert-${name})`, style.getPropertyValue(`--cert-${name}`).trim());
      }
      const logoUrl = design.identity?.logo ?? "/convertia-logo.png";
      try {
        const logo = await fetch(logoUrl).then((r) => r.blob());
        const logoData = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = reject;
          reader.readAsDataURL(logo);
        });
        xml = xml.replaceAll(logoUrl, logoData);
      } catch {
        // Keep logo reference if already data URL
      }
      const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml;charset=utf-8" }));
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = 2240;
        canvas.height = 1580;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("No se pudo crear el PDF");
        ctx.drawImage(img, 0, 0, 2240, 1580);
        const pdf = new jsPDF({
          orientation: "landscape",
          unit: "mm",
          format: "a4",
          compress: true,
        });
        pdf.addImage(canvas.toDataURL("image/jpeg", 0.94), "JPEG", 0, 0, 297, 210);
        if (details.code)
          pdf.link(15, 182, 267, 15, {
            url: `${window.location.origin}/verificar/${encodeURIComponent(details.code)}`,
          });
        pdf.save(`Certificado-${details.code || "vista-previa"}.pdf`);
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo descargar");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="flex items-center gap-2 font-semibold text-primary">
            <Award className="h-5 w-5" />
            Certificado de aprobación
          </span>
          {certificateId && (
            <span className="inline-flex items-center gap-1 rounded-full bg-mint px-2.5 py-0.5 text-xs font-medium text-primary">
              <Users className="h-3 w-3" />
              {respCount}/{expectedResp} firma{expectedResp === 1 ? "" : "s"} responsable{expectedResp === 1 ? "" : "s"}
            </span>
          )}
        </div>
        {downloadable && (
          <Button
            onClick={download}
            disabled={needsOwnSignature}
            title={needsOwnSignature ? "Firma el certificado antes de descargarlo" : undefined}
          >
            <Download className="h-4 w-4" />
            {needsOwnSignature ? "Firma para descargar" : "Descargar PDF"}
          </Button>
        )}
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-white shadow-soft">
        <CertificateCanvas design={design} details={details} svgRef={ref} />
      </div>
      {certificateId && signAs && sigs.data && !sigs.data.mine && (
        <SignaturePad
          certificateId={certificateId}
          kind={signAs}
          {...(baseDetails.code ? { code: baseDetails.code } : {})}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ["signatures", certificateId] });
            qc.invalidateQueries({ queryKey: ["certificates-to-sign"] });
          }}
        />
      )}
    </div>
  );
}
