import { ReviewReminder } from "@/components/campus/ReviewReminder";
import { Link, useNavigate, useRouter, type AnyRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  Award,
  BarChart3,
  BookOpen,
  ChevronDown,
  FileText,
  FolderOpen,
  GraduationCap,
  Grid3x3,
  Home,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  type LucideIcon,
  Layers,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Server,
  BellRing,
} from "lucide-react";
import { ForcePasswordChange, PasswordNotice } from "@/components/campus/PasswordGuard";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useEffect, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  certificateTemplatesQuery,
  campaignsQuery,
  coursesQuery,
  documentsQuery,
  eventsQuery,
  meQuery,
  peopleQuery,
  ROLE_LABEL,
  initials,
  type Me,
} from "@/lib/campus";
import { useInstitution } from "@/lib/institution";
import { setActiveCampaign, useActiveCampaign } from "@/lib/active-campaign";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { ViewerHost } from "@/components/campus/MediaViewer";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type Tab = {
  group: string;
  to: string;
  label: string;
  icon: LucideIcon;
  hint: string;
  show: (me: Me) => boolean;
  prefetch?: (qc: QueryClient) => void;
};

const pf =
  (...qs: any[]) =>
  (qc: QueryClient) =>
    qs.forEach((q) => qc.prefetchQuery(q));

// Grouped by purpose: learn → create content → analyze → administer.
export const TABS: Tab[] = [
  {
    group: "learn",
    to: "/inicio",
    label: "Página principal",
    icon: Home,
    hint: "Tu resumen y siguiente paso",
    show: () => true,
    prefetch: pf(coursesQuery, eventsQuery),
  },
  {
    group: "learn",
    to: "/campanas",
    label: "Campañas",
    icon: Grid3x3,
    hint: "Operaciones por país",
    show: (m) => m.permissions.has("tab_campanas"),
  },
  {
    group: "learn",
    to: "/aprendizaje",
    label: "Mi aprendizaje",
    icon: GraduationCap,
    hint: "Tus cursos y certificados",
    show: (m) => m.permissions.has("tab_aprendizaje"),
    prefetch: pf(coursesQuery, eventsQuery),
  },
  {
    group: "learn",
    to: "/repaso",
    label: "Repaso",
    icon: Layers,
    hint: "Tarjetas y preguntas difíciles",
    show: (m) => m.permissions.has("tab_aprendizaje"),
  },
  {
    group: "learn",
    to: "/recursos",
    label: "Mis recursos",
    icon: FolderOpen,
    hint: "Documentos y videos",
    show: (m) => m.permissions.has("tab_recursos"),
    prefetch: pf(documentsQuery),
  },
  {
    group: "content",
    to: "/contenidos",
    label: "Documentos",
    icon: FileText,
    hint: "Subir y organizar archivos",
    show: (m) => m.permissions.has("tab_contenidos"),
    prefetch: pf(documentsQuery),
  },
  {
    group: "content",
    to: "/estudio",
    label: "Estudio de contenidos",
    icon: Sparkles,
    hint: "Generar contenido con IA",
    show: (m) => m.permissions.has("tab_estudio"),
    prefetch: pf(documentsQuery),
  },
  {
    group: "content",
    to: "/creador",
    label: "Cursos y quizzes",
    icon: BookOpen,
    hint: "Crear, publicar y asignar",
    show: (m) => m.permissions.has("tab_creador"),
    prefetch: pf(coursesQuery),
  },
  {
    group: "content",
    to: "/certificaciones",
    label: "Certificaciones",
    icon: Award,
    hint: "Diseños de certificados",
    show: (m) => m.permissions.has("tab_certificaciones"),
    prefetch: pf(certificateTemplatesQuery),
  },
  {
    group: "analytics",
    to: "/reportes",
    label: "Reportes",
    icon: BarChart3,
    hint: "Avance y resultados del equipo",
    show: (m) => m.permissions.has("tab_reportes"),
    prefetch: pf(peopleQuery, coursesQuery),
  },
  {
    group: "analytics",
    to: "/dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    hint: "Indicadores por persona",
    show: (m) => m.permissions.has("tab_dashboard"),
    prefetch: pf(peopleQuery, coursesQuery),
  },
  {
    group: "admin",
    to: "/usuarios",
    label: "Usuarios",
    icon: Users,
    hint: "Crear, editar y dar acceso a personas",
    show: (m) => m.permissions.has("tab_usuarios"),
    prefetch: pf(peopleQuery),
  },
  {
    group: "admin",
    to: "/paises",
    label: "Países y cuentas",
    icon: Grid3x3,
    hint: "Cuentas e identidad institucional",
    show: (m) => m.permissions.has("tab_paises"),
  },
  {
    group: "admin",
    to: "/permisos",
    label: "Permisos por rol",
    icon: ShieldCheck,
    hint: "Qué puede hacer cada rol",
    show: (m) => m.permissions.has("tab_permisos"),
  },
  {
    group: "admin",
    to: "/contrasenas",
    label: "Contraseñas",
    icon: KeyRound,
    hint: "Solicitudes y restablecimiento de contraseñas",
    show: (m) => m.permissions.has("manage_passwords"),
  },
  {
    group: "admin",
    to: "/plataforma",
    label: "Plataforma",
    icon: Server,
    hint: "Accesos, errores, correo y configuración global",
    show: (m) => m.permissions.has("owner_platform"),
  },
];

/** Pending password requests the person can act on (RLS limits them to their scope). */
function usePendingPasswordRequests(me: Me | undefined) {
  const enabled = !!me?.permissions.has("manage_passwords");
  const { data } = useQuery({
    queryKey: ["password-requests-pending"],
    enabled,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const r = await supabase
        .from("password_reset_requests")
        .select("id, email_status")
        .eq("status", "pending");
      if (r.error) throw r.error;
      return {
        total: r.data.length,
        failed: r.data.filter((x) => x.email_status === "failed").length,
      };
    },
  });
  return enabled ? (data ?? { total: 0, failed: 0 }) : { total: 0, failed: 0 };
}

export function AppShell({ children }: { children: ReactNode }) {
  const { data: me } = useQuery({ ...meQuery, throwOnError: false });
  const pending = usePendingPasswordRequests(me);
  const { tenant: brand } = useInstitution();
  // Page titles are static per route; swap in the account's own system name.
  useEffect(() => {
    const name = brand?.system_name?.trim();
    if (!name || name === "Campus Vivo") return;
    // Only write when the text actually changes: assigning document.title re-triggers the observer.
    const apply = () => {
      if (!document.title.includes("Campus Vivo") || document.title.includes(name)) return;
      const next = document.title.replaceAll("Campus Vivo", name);
      if (next !== document.title) document.title = next;
    };
    apply();
    const obs = new MutationObserver(apply);
    obs.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => obs.disconnect();
  }, [brand?.system_name]);
  const { data: camp } = useQuery({ ...campaignsQuery, throwOnError: false });
  const qc = useQueryClient();
  const navigate = useNavigate();
  const router = useRouter();
  const active = useActiveCampaign();
  const { tenant, identity } = useInstitution();
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    setCollapsed(localStorage.getItem("sidebar-collapsed") === "1");
  }, []);
  const toggleCollapsed = () =>
    setCollapsed((c) => {
      localStorage.setItem("sidebar-collapsed", c ? "0" : "1");
      return !c;
    });
  const name = me?.profile?.full_name || me?.email || "";
  const campaigns = camp?.campaigns ?? [];
  const tabs = me ? TABS.filter((t) => t.show(me)) : [];

  // Drop a stored campaign the person no longer has access to.
  useEffect(() => {
    if (camp && active && !campaigns.some((c) => c.id === active)) setActiveCampaign("");
  }, [camp, active, campaigns]);

  // Once the shell is idle, download the code of every tab the person can open (no data),
  // so switching modules never waits for a page bundle — also on touch screens without hover.
  const tabKey = tabs.map((t) => t.to).join("|");
  useEffect(() => {
    if (!tabKey) return;
    const w = window as Window & typeof globalThis;
    const idle = (cb: () => void) =>
      typeof w.requestIdleCallback === "function"
        ? w.requestIdleCallback(cb, { timeout: 2500 })
        : w.setTimeout(cb, 1200);
    const handle = idle(() => {
      for (const to of tabKey.split("|")) {
        const byId = router.routesById as unknown as Record<string, AnyRoute | undefined>;
        const route = byId[`/_authenticated${to}`] ?? byId[`/_authenticated${to}/`];
        if (route) void router.loadRouteChunk(route)?.catch(() => undefined);
      }
    });
    return () => {
      if (typeof w.cancelIdleCallback === "function") w.cancelIdleCallback(handle);
      else w.clearTimeout(handle);
    };
  }, [tabKey, router]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  const go = (to: string) => {
    setSearchOpen(false);
    navigate({ to });
  };

  const GROUP_LABEL: Record<string, string> = {
    learn: "Aprender",
    content: "Contenido",
    analytics: "Análisis",
    admin: "Administración",
  };
  const navList = (onPick?: () => void, mini = false) => (
    <nav aria-label="Secciones" className="flex flex-col gap-0.5">
      {tabs.map((n, i) => (
        <div key={n.to}>
          {(i === 0 || tabs[i - 1]?.group !== n.group) &&
            (mini ? (
              i > 0 && <div className="mx-3 my-3 border-t border-border" />
            ) : (
              <p className={`eyebrow px-3 pb-1.5 ${i === 0 ? "pt-1" : "pt-5"}`}>
                {GROUP_LABEL[n.group] ?? n.group}
              </p>
            ))}
          <Link
            to={n.to}
            onClick={onPick}
            onMouseEnter={() => n.prefetch?.(qc)}
            onFocus={() => n.prefetch?.(qc)}
            title={mini ? n.label : undefined}
            aria-label={mini ? n.label : undefined}
            className={`relative flex items-center gap-2.5 rounded-md py-2 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground ${mini ? "justify-center px-0" : "px-3"}`}
            activeProps={{ className: "bg-accent text-accent-foreground" }}
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <motion.span
                    layoutId={onPick ? "nav-dot-m" : "nav-dot"}
                    className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-primary"
                  />
                )}
                <n.icon className="h-4 w-4 shrink-0" />
                {!mini && <span className="min-w-0 truncate">{n.label}</span>}
                {n.to === "/contrasenas" && pending.total > 0 && (
                  <span
                    aria-label={`${pending.total} solicitudes pendientes`}
                    className={`${mini ? "absolute right-1 top-0.5" : "ml-auto"} grid h-5 min-w-5 place-items-center rounded-full bg-destructive px-1.5 text-[10px] font-bold text-white`}
                  >
                    {pending.total}
                  </span>
                )}
              </>
            )}
          </Link>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen bg-background">
      <aside
        className={`fixed inset-y-0 left-0 z-40 hidden ${collapsed ? "w-16" : "w-60"} flex-col transition-[width] duration-200 border-r border-border bg-(--sidebar-bg) lg:flex`}
      >
        <div
          className={`flex h-16 shrink-0 items-center border-b border-border ${collapsed ? "justify-center px-2" : "justify-between px-5"}`}
        >
          {!collapsed && (
            <Link to="/inicio" className="min-w-0">
              <img src={identity.logo} alt={tenant?.name ?? "Convertia"} className="h-7 w-auto" />
            </Link>
          )}
          <button
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expandir menú" : "Contraer menú"}
            title={collapsed ? "Expandir menú" : "Contraer menú"}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 py-4">
          {navList(undefined, collapsed)}
        </div>
        <div
          className={`border-t border-border px-5 py-3 text-[11px] text-muted-foreground ${collapsed ? "hidden" : ""}`}
        >
          <div className="truncate font-medium text-foreground">{tenant?.system_name ?? ""}</div>
          <div className="truncate">{tenant?.tagline ?? "Descubre tu siguiente paso"}</div>
        </div>
      </aside>

      <div className={`transition-[padding] duration-200 ${collapsed ? "lg:pl-16" : "lg:pl-60"}`}>
        <header className="sticky top-0 z-30 border-b border-border bg-background/85 backdrop-blur-md">
          <div className="mx-auto flex h-16 items-center gap-2 px-4 sm:gap-3 md:px-8">
            <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
              <SheetTrigger asChild>
                <button
                  aria-label="Abrir menú"
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-border bg-card lg:hidden"
                >
                  <Menu className="h-4 w-4" />
                </button>
              </SheetTrigger>
              <SheetContent side="left" className="w-72 overflow-y-auto p-0">
                <SheetTitle className="sr-only">Menú</SheetTitle>
                <div className="flex h-16 items-center border-b border-border px-5">
                  <img
                    src={identity.logo}
                    alt={tenant?.name ?? "Convertia"}
                    className="h-7 w-auto"
                  />
                </div>
                <div className="px-3 py-4">{navList(() => setMenuOpen(false))}</div>
              </SheetContent>
            </Sheet>
            <Link to="/inicio" className="shrink-0 lg:hidden">
              <img src={identity.logo} alt={tenant?.name ?? "Convertia"} className="h-6 w-auto" />
            </Link>
            <button
              onClick={() => setSearchOpen(true)}
              className="hidden h-9 min-w-0 flex-1 items-center gap-2 rounded-md border border-border bg-card px-3 text-xs text-muted-foreground transition-colors hover:border-ring md:flex md:max-w-xs"
            >
              <Search className="h-3.5 w-3.5 shrink-0" />{" "}
              <span className="truncate">Buscar sección o campaña</span>
              <kbd className="ml-auto rounded border border-border bg-muted px-1.5 font-mono-ui text-[10px]">
                Ctrl K
              </kbd>
            </button>
            <div className="ml-auto flex min-w-0 items-center gap-2">
              <button
                onClick={() => setSearchOpen(true)}
                aria-label="Buscar"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-border bg-card md:hidden"
              >
                <Search className="h-4 w-4" />
              </button>
              {campaigns.length > 0 ? (
                <select
                  aria-label="Campaña activa"
                  value={active}
                  onChange={(e) => setActiveCampaign(e.target.value)}
                  className="h-9 min-w-0 max-w-[140px] truncate rounded-md border border-border bg-card px-2.5 text-[12px] font-medium text-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-ring sm:max-w-[220px]"
                >
                  <option value="">
                    {campaigns.length > 1
                      ? `Todas mis campañas (${campaigns.length})`
                      : "Campus LATAM"}
                  </option>
                  {(camp?.countries ?? []).map((c) => {
                    const list = campaigns.filter((k) => k.country_code === c.code);
                    if (!list.length) return null;
                    return (
                      <optgroup key={c.code} label={c.name}>
                        {list.map((k) => (
                          <option key={k.id} value={k.id}>
                            {k.name}
                          </option>
                        ))}
                      </optgroup>
                    );
                  })}
                </select>
              ) : (
                <span className="hidden rounded-md border border-border px-2.5 py-1 text-[11px] font-medium sm:inline">
                  Campus LATAM
                </span>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger className="flex shrink-0 items-center gap-2 rounded-md p-1 pr-1.5 outline-hidden transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
                  <div className="grid h-8 w-8 place-items-center rounded-md bg-primary text-xs font-semibold text-primary-foreground">
                    {initials(name)}
                  </div>
                  <div className="hidden max-w-[160px] text-left leading-tight xl:block">
                    <div className="truncate text-[13px] font-medium">{name}</div>
                    <small className="block truncate text-[11px] text-muted-foreground">
                      {me ? (ROLE_LABEL[me.roles[0] ?? ""] ?? "Colaborador") : ""}
                    </small>
                  </div>
                  <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                  <DropdownMenuLabel className="font-normal">
                    <div className="truncate font-semibold">{name}</div>
                    <div className="truncate text-xs text-muted-foreground">{me?.email}</div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => navigate({ to: "/perfil" })}>
                    <Settings className="mr-2 h-4 w-4" /> Configuración del perfil
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => navigate({ to: "/perfil", hash: "contrasena" })}
                  >
                    <KeyRound className="mr-2 h-4 w-4" /> Cambiar contraseña
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={signOut}>
                    <LogOut className="mr-2 h-4 w-4" /> Cerrar sesión
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </header>
        <main className="mx-auto min-h-[70vh] px-4 py-6 md:px-8 md:py-8">
          {me?.mustChangePassword ? (
            <ForcePasswordChange email={me.email} />
          ) : (
            <>
              {pending.total > 0 && (
                <Link
                  to="/contrasenas"
                  className="mb-5 flex items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm"
                >
                  <BellRing className="h-4 w-4 shrink-0 text-destructive" />
                  <span>
                    <b>
                      {pending.total} {pending.total === 1 ? "solicitud" : "solicitudes"} de cambio
                      de contraseña
                    </b>
                    {pending.failed > 0 ? ` · ${pending.failed} sin correo entregado` : ""}.
                    Revísalas y restablece el acceso.
                  </span>
                  <span className="ml-auto font-semibold text-destructive">Atender →</span>
                </Link>
              )}
              <ReviewReminder />
              {children}
            </>
          )}
        </main>
        <PasswordNotice />
        <footer className="mx-auto flex flex-col justify-between gap-2 border-t border-border px-4 py-5 text-[11px] text-muted-foreground sm:flex-row md:px-8">
          <span className="font-mono-ui">
            © {tenant?.name ?? "Convertia"} · {tenant?.system_name ?? ""}
          </span>
          <span>Tu avance se guarda de forma segura en tu cuenta</span>
        </footer>
      </div>

      <ViewerHost />
      <CommandDialog open={searchOpen} onOpenChange={setSearchOpen}>
        <CommandInput placeholder="¿A dónde quieres ir? Sección o campaña…" />
        <CommandList>
          <CommandEmpty>Sin resultados.</CommandEmpty>
          <CommandGroup heading="Secciones">
            {tabs.map((t) => (
              <CommandItem key={t.to} value={`${t.label} ${t.hint}`} onSelect={() => go(t.to)}>
                <t.icon className="mr-2 h-4 w-4 text-primary" />
                <span>{t.label}</span>
                <span className="ml-auto text-xs text-muted-foreground">{t.hint}</span>
              </CommandItem>
            ))}
            <CommandItem
              value="Mi perfil configuración contraseña nombre"
              onSelect={() => go("/perfil")}
            >
              <Settings className="mr-2 h-4 w-4 text-primary" /> Mi perfil
            </CommandItem>
          </CommandGroup>
          {campaigns.length > 0 && (
            <CommandGroup heading="Campañas">
              {campaigns.map((k) => (
                <CommandItem
                  key={k.id}
                  value={`campaña ${k.name}`}
                  onSelect={() => {
                    setSearchOpen(false);
                    navigate({ to: "/campanas/$slug", params: { slug: k.slug } });
                  }}
                >
                  <Grid3x3 className="mr-2 h-4 w-4 text-primary" /> {k.name}
                </CommandItem>
              ))}
            </CommandGroup>
          )}
        </CommandList>
      </CommandDialog>
    </div>
  );
}

export function PageHead({
  eyebrow,
  title,
  sub,
  children,
}: {
  eyebrow: string;
  title: string;
  sub?: string;
  children?: ReactNode;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="mb-6 flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between"
    >
      <div className="min-w-0">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight sm:text-[28px]">{title}</h1>
        {sub && <p className="mt-1 max-w-2xl text-muted-foreground">{sub}</p>}
      </div>
      {children && <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>}
    </motion.div>
  );
}

export function NoAccess() {
  return (
    <p className="py-20 text-center text-muted-foreground">
      No tienes permiso para ver esta sección.
    </p>
  );
}
