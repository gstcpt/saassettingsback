/** Roles allowed into the SaaS console (compared case-insensitively). */
export const ROLES_CONSOLE = ["root", "superadmin"] as const;

export function estRoleConsole(role: string | null | undefined): boolean {
  const r = (role ?? "").trim().toLowerCase();
  return (ROLES_CONSOLE as readonly string[]).includes(r);
}
