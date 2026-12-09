import { useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Download } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { FONT_OPTIONS } from "@/lib/institution";
import { Button } from "@/components/ui/button";
import { SignaturePad } from "@/components/campus/SignaturePad";
import {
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
  svgRef,
}: {
  design: CertificateDesign;
  details: CertificateDetails;
  selected?: string;
  onSelect?: (id: string) => void;
  onMove?: ((id: string, x: number, y: number) => void) | undefined;
  svgRef?: React.Ref<SVGSVGElement>;
}) {
  const identity = design.identity;
  const drag = useRef<{ id: string; x: number; y: number; startX: number; startY: number } | null>(
    null,
  );
  const lines = (block: CertificateBlock) =>
    wrapCertificateText(
      resolveText(block.text, details),
      block.size,
      Math.min(
        880,
        block.align === "middle"
          ? 2 * Math.min(block.x - 50, 1070 - block.x)
          : block.align === "start"
            ? 1070 - block.x
            : block.x - 50,
      ),
    );
  return (
    <svg
      ref={svgRef}
      viewBox="0 0 1120 790"
      style={identity ? { "--cert-accent": identity.primary, "--cert-secondary": identity.secondary, "--cert-ink": identity.ink } as React.CSSProperties : undefined}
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
      {design.layout === "classic" && (
        <>
          <rect
            x="22"
            y="22"
            width="1076"
            height="746"
            fill="none"
            stroke="var(--cert-accent)"
            strokeWidth="3"
          />
          <rect x="32" y="32" width="1056" height="726" fill="none" stroke="var(--cert-accent)" />
        </>
      )}
      {design.layout === "modern" && (
        <>
          <rect width="28" height="790" fill="var(--cert-accent)" />
          <rect x="28" y="0" width="1092" height="13" fill="var(--cert-secondary)" />
          <path d="M940 0H1120V170Z" fill="var(--cert-wash)" />
        </>
      )}
      {design.layout === "elegant" && (
        <>
          <rect
            x="30"
            y="30"
            width="1060"
            height="730"
            fill="none"
            stroke="var(--cert-accent)"
            strokeWidth="5"
          />
          <path
            d="M30 145V30H145M975 30H1090V145M30 645V760H145M975 760H1090V645"
            fill="none"
            stroke="var(--cert-secondary)"
            strokeWidth="12"
          />
        </>
      )}
      {design.layout === "geometric" && (
        <>
          <path d="M0 0H235L0 235Z M1120 790H885L1120 555Z" fill="var(--cert-accent)" />
          <path
            d="M0 250L250 0H290L0 290Z M1120 540L870 790H830L1120 500Z"
            fill="var(--cert-secondary)"
          />
        </>
      )}
      {design.layout === "minimal" && (
        <>
          <line x1="70" y1="190" x2="1050" y2="190" stroke="var(--cert-accent)" />
          <line x1="70" y1="685" x2="1050" y2="685" stroke="var(--cert-accent)" />
        </>
      )}
      <image
        href={identity?.logo ?? "/convertia-logo.png"}
        x="455"
        y="70"
        width="210"
        height="65"
        preserveAspectRatio="xMidYMid meet"
      />
      <text
        x="560"
        y="163"
        textAnchor="middle"
        fontSize="14"
        fontFamily="Arial"
        fill="var(--cert-accent)"
      >
        {design.institutionName ?? "CAMPUS"} · FORMACIÓN Y DESARROLLO
      </text>
      {designBlocks(design).map((b) => (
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
              x={b.align === "middle" ? b.x - 450 : b.align === "start" ? b.x : b.x - 900}
              y={b.y - b.size}
              width="900"
              height={lines(b).length * b.size * 1.2 + 12}
              fill="none"
              stroke="var(--cert-secondary)"
              strokeDasharray="6 4"
            />
          )}
          <text
            x={b.x}
            y={b.y}
            textAnchor={b.align}
            fontFamily={identity ? FONT_OPTIONS[identity.font] : design.font === "serif" ? "Georgia, serif" : "Arial, sans-serif"}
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
      <line x1="405" y1="570" x2="715" y2="570" stroke="var(--cert-accent)" />
      {[
        details.signatures?.find((s) => s.kind === "participante"),
        details.signatures?.find((s) => s.kind === "responsable"),
      ].map((s, i) => {
        if (!s) return null;
        const x = i === 0 ? 85 : 815;
        return (
          <g key={s.kind}>
            <image href={s.image} x={x} y="585" width="220" height="70" preserveAspectRatio="xMidYMid meet" />
            <line x1={x} y1="658" x2={x + 220} y2="658" stroke="var(--cert-accent)" />
            <text x={x + 110} y="676" textAnchor="middle" fontFamily="Arial" fontSize="13" fill="var(--cert-ink)">
              {s.name}
            </text>
            <text x={x + 110} y="692" textAnchor="middle" fontFamily="Arial" fontSize="11" fill="var(--cert-accent)">
              {s.role}
            </text>
          </g>
        );
      })}
      <text
        x="560"
        y="548"
        textAnchor="middle"
        fontFamily="Arial"
        fontSize="16"
        fill="var(--cert-accent)"
      >
        {[
          details.campaign,
          details.hours ? `${details.hours} horas` : null,
          details.score != null ? `Calificación: ${details.score}%` : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      </text>
      <text
        x="560"
        y="710"
        textAnchor="middle"
        fontFamily="Arial"
        fontSize="14"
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
        y="737"
        textAnchor="middle"
        fontFamily="Arial"
        fontSize="12"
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
      const r = await supabase.from("certificate_signatures").select("*").eq("certificate_id", certificateId!).order("signed_at");
      if (r.error) throw r.error;
      const { data: auth } = await supabase.auth.getUser();
      return {
        mine: r.data.some((s) => s.signer_id === auth.user?.id),
        list: readSignatures(r.data.map((s) => ({ name: s.signer_name, role: s.signer_role, kind: s.kind, image: s.image, signed_at: s.signed_at }))),
      };
    },
  });
  const details = certificateId ? { ...baseDetails, signatures: sigs.data?.list ?? [] } : baseDetails;
  const needsOwnSignature = signAs === "participante" && !details.signatures?.some((s) => s.kind === "participante");
  const download = async () => {
    if (!ref.current) return;
    try {
      const { jsPDF } = await import("jspdf");
      const clone = ref.current.cloneNode(true) as SVGSVGElement;
      const style = getComputedStyle(ref.current);
      let xml = new XMLSerializer().serializeToString(clone);
      for (const name of ["paper", "ink", "accent", "secondary", "wash"])
        xml = xml.replaceAll(
          `var(--cert-${name})`,
          style.getPropertyValue(`--cert-${name}`).trim(),
        );
      const logoUrl = design.identity?.logo ?? "/convertia-logo.png";
      const logo = await fetch(logoUrl).then((r) => r.blob());
      const logoData = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(logo);
      });
      xml = xml.replace(logoUrl, logoData);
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
        <span className="flex items-center gap-2 font-semibold text-primary">
          <Award className="h-5 w-5" />
          Certificado de aprobación
        </span>
        {downloadable && <Button onClick={download} disabled={needsOwnSignature} title={needsOwnSignature ? "Firma el certificado antes de descargarlo" : undefined}>
          <Download />
          {needsOwnSignature ? "Firma para descargar" : "Descargar PDF"}
        </Button>}
      </div>
      <CertificateCanvas design={design} details={details} svgRef={ref} />
      {certificateId && signAs && sigs.data && !sigs.data.mine && (
        <SignaturePad
          certificateId={certificateId}
          kind={signAs}
          {...(baseDetails.code ? { code: baseDetails.code } : {})}
          onSaved={() => qc.invalidateQueries({ queryKey: ["signatures", certificateId] })}
        />
      )}
    </div>
  );
}
