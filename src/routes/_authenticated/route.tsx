import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/campus/AppShell";
import { RouteError } from "@/components/campus/RouteError";
import { campaignsQuery, meQuery } from "@/lib/campus";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    // Local session read (no network round trip on every tab change). The database
    // verifies the token on each request, and expired sessions emit SIGNED_OUT.
    const { data } = await supabase.auth.getSession();
    if (!data.session?.user) throw redirect({ to: "/auth" });
    return { user: data.session.user };
  },
  loader: ({ context }) => {
    // Warm the data every page needs while the shell renders.
    context.queryClient.prefetchQuery(meQuery);
    context.queryClient.prefetchQuery(campaignsQuery);
  },
  component: () => (
    <AppShell>
      <Outlet />
    </AppShell>
  ),
  errorComponent: (props) => (
    <AppShell>
      <RouteError {...props} />
    </AppShell>
  ),
  notFoundComponent: () => <p className="py-20 text-center text-muted-foreground">Esta sección no existe.</p>,
});
