import { redirect } from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import { meQuery, type Me } from "@/lib/campus";

/**
 * Route-level module gate: blocks direct links to a tab the person's role cannot use.
 * The database policies enforce the same permissions on the data itself.
 */
export function requirePerm(perm: string) {
  return async ({ context }: { context: { queryClient: QueryClient } }) => {
    const me = await context.queryClient.ensureQueryData(meQuery);
    if (!me.permissions.has(perm)) throw redirect({ to: "/sin-acceso" });
  };
}

/**
 * Non-blocking route loader: starts the page's queries during hover/touch preload and
 * in parallel with the page code, so the screen paints with data instead of waiting.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function warm(pick: (me: Me) => any[]) {
  return ({ context }: { context: { queryClient: QueryClient } }) => {
    const me = context.queryClient.getQueryData<Me>(meQuery.queryKey);
    if (!me) return;
    for (const q of pick(me)) void context.queryClient.prefetchQuery(q);
  };
}
