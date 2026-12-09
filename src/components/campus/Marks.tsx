// Campaign brand colors come from the database (admin-managed catalog), so they are applied as inline values.
export function CampaignMark({ mark, bg, fg }: { mark: string; bg: string; fg: string }) {
  return (
    <span className="grid h-8 w-[59px] flex-none place-items-center rounded-md text-[13px] font-extrabold tracking-tight" style={{ background: bg, color: fg }}>
      {mark}
    </span>
  );
}

const FLAGS: Record<string, string> = {
  CO: "linear-gradient(#ffcf00 0 50%,#003893 50% 75%,#ce1126 75%)",
  PE: "linear-gradient(90deg,#d91023 0 33.3%,#fff 33.3% 66.6%,#d91023 66.6%)",
  CL: "linear-gradient(#fff 0 50%,#d52b1e 50%)",
  CR: "linear-gradient(#002b7f 0 17%,#fff 17% 33%,#ce1126 33% 67%,#fff 67% 83%,#002b7f 83%)",
};

export function Flag({ code }: { code: string }) {
  return (
    <span className="relative inline-block h-[19px] w-7 flex-none overflow-hidden rounded-sm border border-border" style={{ background: FLAGS[code] }}>
      {code === "CL" && <span className="absolute left-0 top-0 h-[9px] w-[10px]" style={{ background: "#0039a6" }} />}
    </span>
  );
}
