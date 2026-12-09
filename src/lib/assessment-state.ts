/** Practice is a separate response phase; only an explicit route grant enables either mode. */
export function assessmentState(routeOpen: boolean | undefined, passed: boolean, attemptsLeft: number, practicing: boolean) {
  const allowed = routeOpen === true;
  const formalClosed = passed || attemptsLeft <= 0;
  return { allowed, formalClosed, canStartPractice: allowed && formalClosed && !practicing, canAnswer: allowed && (!formalClosed || practicing) };
}