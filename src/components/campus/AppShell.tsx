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
  Globe2,
  GraduationCap,
  Grid3x3,
  Home,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Moon,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
  X,
  type LucideIcon,
  Layers,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Server,
  BellRing,
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { applyInstitutionTheme, useInstitution } from "@/lib/institution";
import { useTheme } from "@/lib/theme";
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
    icon: Globe2,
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
  const { isDark, setTheme, toggle: toggleThemeMode } = useTheme();
  useEffect(() => {
    applyInstitutionTheme(identity);
  }, [identity.primary, identity.secondary, identity.ink, identity.font, isDark]);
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
          className={`flex h-16 shrink-0 items-center border-b border-border ${collapsed ? "justify-center px-2" : "justify-between px-4"}`}
        >
          {!collapsed && (
            <Link to="/inicio" className="min-w-0 rounded-lg px-1.5 py-1 transition dark:bg-white/95">
              <img src={identity.logo} alt={tenant?.name ?? "Convertia"} className="h-6 w-auto" />
            </Link>
          )}
          <button
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expandir menú" : "Contraer menú"}
            title={collapsed ? "Expandir menú" : "Contraer menú"}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2.5 py-4">
          {navList(undefined, collapsed)}
        </div>
        <div className={`border-t border-border ${collapsed ? "p-2" : "p-3"}`}>
          {collapsed ? (
            <button
              type="button"
              onClick={toggleThemeMode}
              title={isDark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
              aria-label={isDark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
              className="mx-auto grid h-9 w-9 place-items-center rounded-xl border border-border bg-card text-muted-foreground transition hover:border-primary/40 hover:text-foreground"
            >
              {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-primary" />}
            </button>
          ) : (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-card/70 px-3 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="h-2 w-2 shrink-0 rounded-full bg-success" />
                <span className="truncate text-[11px] font-semibold text-foreground">
                  {tenant?.name ?? "Convertia"}
                </span>
              </div>
              <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 font-mono-ui text-[9px] font-medium uppercase tracking-wider text-muted-foreground">
                {isDark ? "Oscuro" : "Claro"}
              </span>
            </div>
          )}
        </div>
      </aside>

      <div className={`transition-[padding] duration-200 ${collapsed ? "lg:pl-16" : "lg:pl-60"}`}>
        <header className="sticky top-0 z-30 border-b border-border/80 bg-background/85 backdrop-blur-xl">
          <div className="mx-auto flex h-16 items-center gap-2.5 px-4 sm:gap-3 md:px-8">
            <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
              <SheetTrigger asChild>
                <button
                  aria-label="Abrir menú"
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-border bg-card text-foreground shadow-xs transition hover:border-primary/40 lg:hidden"
                >
                  <Menu className="h-4 w-4" />
                </button>
              </SheetTrigger>
              <SheetContent side="left" className="w-72 overflow-y-auto p-0">
                <SheetTitle className="sr-only">Menú</SheetTitle>
                <div className="flex h-16 items-center justify-between border-b border-border px-5">
                  <div className="rounded-lg px-1.5 py-1 dark:bg-white/95">
                    <img
                      src={identity.logo}
                      alt={tenant?.name ?? "Convertia"}
                      className="h-6 w-auto"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={toggleThemeMode}
                    aria-label={isDark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
                    className="grid h-8 w-8 place-items-center rounded-lg border border-border bg-card"
                  >
                    {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-primary" />}
                  </button>
                </div>
                <div className="px-3 py-4">{navList(() => setMenuOpen(false))}</div>
              </SheetContent>
            </Sheet>
            <Link to="/inicio" className="shrink-0 rounded-lg px-1.5 py-0.5 dark:bg-white/95 lg:hidden">
              <img src={identity.logo} alt={tenant?.name ?? "Convertia"} className="h-5 w-auto" />
            </Link>

            {/* Sleek Command Search Trigger */}
            <button
              onClick={() => setSearchOpen(true)}
              className="group hidden h-10 min-w-0 flex-1 items-center gap-2.5 rounded-full border border-border/90 bg-card/90 px-4 text-xs text-muted-foreground shadow-xs transition-all hover:border-primary/45 hover:bg-card hover:text-foreground md:flex md:max-w-sm"
            >
              <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />
              <span className="truncate">Buscar sección, curso o campaña…</span>
              <kbd className="ml-auto rounded-md border border-border bg-muted/80 px-1.5 py-0.5 font-mono-ui text-[10px] font-medium text-muted-foreground">
                Ctrl K
              </kbd>
            </button>

            {/* Unified Right Utility Dock */}
            <div className="ml-auto flex min-w-0 items-center gap-2">
              <button
                onClick={() => setSearchOpen(true)}
                aria-label="Buscar"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-border bg-card text-muted-foreground transition hover:border-primary/40 hover:text-foreground md:hidden"
              >
                <Search className="h-4 w-4" />
              </button>

              {/* Campaign Filter Pill */}
              {campaigns.length > 0 && (
                <div className="flex items-center gap-1">
                  <Select
                    value={active || "__all__"}
                    onValueChange={(v) => setActiveCampaign(v === "__all__" ? "" : v)}
                  >
                    <SelectTrigger
                      aria-label="Campaña activa"
                      className={`h-9 min-w-[145px] max-w-[225px] rounded-full px-3.5 text-[12px] font-medium shadow-xs transition-colors ${
                        active
                          ? "border-primary/45 bg-mint text-foreground"
                          : "border-border/90 bg-card text-foreground hover:border-primary/35"
                      }`}
                    >
                      <span className="mr-1.5 inline-flex shrink-0 text-primary">
                        <Globe2 className="h-3.5 w-3.5" />
                      </span>
                      <SelectValue
                        placeholder={
                          campaigns.length > 1
                            ? `Todas (${campaigns.length})`
                            : "Todas las campañas"
                        }
                      />
                    </SelectTrigger>
                    <SelectContent align="end" className="max-h-80">
                      <SelectItem value="__all__">
                        {campaigns.length > 1
                          ? `Todas mis campañas (${campaigns.length})`
                          : "Todas las campañas"}
                      </SelectItem>
                      {(camp?.countries ?? []).map((c) => {
                        const list = campaigns.filter((k) => k.country_code === c.code);
                        if (!list.length) return null;
                        return (
                          <SelectGroup key={c.code}>
                            <SelectLabel>{c.name}</SelectLabel>
                            {list.map((k) => (
                              <SelectItem key={k.id} value={k.id}>
                                {k.name}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        );
                      })}
                    </SelectContent>
                  </Select>
                  {active && (
                    <button
                      type="button"
                      onClick={() => setActiveCampaign("")}
                      title="Ver todas las campañas"
                      aria-label="Limpiar filtro de campaña"
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-border bg-card text-muted-foreground transition-colors hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}

              {/* Light / Dark Segmented Switcher */}
              <div
                role="group"
                aria-label="Tema de apariencia"
                className="flex h-9 shrink-0 items-center rounded-full border border-border/90 bg-card p-0.5 shadow-xs"
              >
                <button
                  type="button"
                  onClick={() => setTheme("light")}
                  title="Modo claro"
                  aria-label="Activar modo claro"
                  aria-pressed={!isDark}
                  className={`grid h-7 w-7 place-items-center rounded-full transition-all ${
                    !isDark
                      ? "bg-amber-400/20 text-amber-600 shadow-xs ring-1 ring-amber-400/40"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Sun className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setTheme("dark")}
                  title="Modo oscuro"
                  aria-label="Activar modo oscuro"
                  aria-pressed={isDark}
                  className={`grid h-7 w-7 place-items-center rounded-full transition-all ${
                    isDark
                      ? "bg-primary/20 text-primary shadow-xs ring-1 ring-primary/40"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Moon className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="hidden h-5 w-px bg-border sm:block" aria-hidden />

              {/* Profile Pill Dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger className="flex h-10 shrink-0 items-center gap-2.5 rounded-full border border-border/90 bg-card py-1 pl-1.5 pr-3 shadow-xs outline-hidden transition-all hover:border-primary/40 hover:bg-card focus-visible:ring-2 focus-visible:ring-ring">
                  <div className="grid h-7 w-7 place-items-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
                    {initials(name)}
                  </div>
                  <div className="hidden max-w-[140px] text-left leading-tight xl:block">
                    <div className="truncate text-[12px] font-semibold text-foreground">{name}</div>
                    <small className="block truncate text-[10px] font-medium text-muted-foreground">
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
                  <DropdownMenuItem onSelect={toggleThemeMode}>
                    {isDark ? <Sun className="mr-2 h-4 w-4 text-amber-400" /> : <Moon className="mr-2 h-4 w-4 text-primary" />}
                    {isDark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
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
    <div className="mx-auto my-16 flex max-w-md flex-col items-center rounded-2xl border border-border bg-card p-8 text-center shadow-soft">
      <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-muted text-muted-foreground">
        <ShieldCheck className="h-6 w-6" />
      </div>
      <h2 className="text-base font-semibold text-foreground">Acceso restringido</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        No tienes permiso para ver esta sección. Si necesitas acceso, solicítalo a un administrador.
      </p>
      <Link
        to="/inicio"
        className="mt-5 inline-flex items-center rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
      >
        Volver al inicio
      </Link>
    </div>
  );
}
