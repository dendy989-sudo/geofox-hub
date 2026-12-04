import "server-only";

import { getHubContext, HubError } from "@/lib/hub/server";

export async function requireInkfoxOwner() {
  const context = await getHubContext();
  if (context.staff.role !== "owner") {
    throw new HubError(403, "INKFOX_OWNER_REQUIRED", "Inkfox is available to the Geofox owner.");
  }
  return context;
}
