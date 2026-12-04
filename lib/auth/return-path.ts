/** A closed allowlist prevents sign-in query parameters becoming open redirects. */
export function staffReturnPath(value: unknown): "/admin" | "/apps" | "/finance" | "/taxes" {
  return value === "/apps" || value === "/finance" || value === "/taxes" ? value : "/admin";
}

const hubPaths = ["/hub", "/hub/books", "/projects", "/admin", "/apps", "/finance", "/taxes"] as const;
export type HubReturnPath = (typeof hubPaths)[number];
export type EmailReturnPath = HubReturnPath | "/account/password" | "/admin/password";

/** Authentication changes identity only. Each destination independently checks access. */
export function hubReturnPath(value: unknown): HubReturnPath {
  return typeof value === "string" && (hubPaths as readonly string[]).includes(value)
    ? value as HubReturnPath : "/hub";
}

/** Reset and invitation links need a password screen; all other flows open the launcher. */
export function emailReturnPath(value: unknown, type?: string | null): EmailReturnPath {
  if (value === "/account/password" || value === "/admin/password") return value;
  if (typeof value === "string" && (hubPaths as readonly string[]).includes(value)) return value as HubReturnPath;
  return type === "invite" || type === "recovery" ? "/account/password" : "/hub";
}
