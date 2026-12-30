/** Database errors are plain objects with `message`, not Error instances: always show the real reason. */
export function errorMessage(e: unknown, fallback: string): string {
  const m = typeof e === "object" && e !== null && "message" in e ? (e as { message: unknown }).message : null;
  return typeof m === "string" && m.trim() ? m : fallback;
}
