import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getPortalContext } from "@/lib/projects/server";
import { HubError } from "@/lib/hub/server";
import { ProjectsWorkspace } from "@/components/projects/projects-workspace";
import { PortalHeader } from "@/components/portal/portal-header";
import "@/components/portal/portal.css";
import "@/components/projects/projects.css";

export const metadata: Metadata = { title: "Projects", robots: { index: false, follow: false, nocache: true } };
export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
  let context;
  let problem = "";
  try { context = await getPortalContext(); }
  catch (error) {
    if (error instanceof HubError) {
      if (error.status === 401) redirect("/login?next=/projects");
      if (error.code === "MFA_REQUIRED") redirect("/login?next=/projects");
      if (error.code === "MFA_ENROLLMENT_REQUIRED") redirect("/admin/security");
      problem = error.message;
    } else problem = "We couldn’t open Projects. Please try again in a moment.";
  }
  if (!context || !context.projectsAccess) return <div className="portal-root"><PortalHeader displayName={context?.user.displayName || "Geofox"} active="Projects" /><main className="portal-main"><section className="portal-welcome"><div><h1>{problem ? "Let’s reconnect your workspace." : "Your project space is on its way."}</h1><p>{problem || "Projects will be available once Geofox approves access for your account. You can check your available apps in the Hub."}</p><Link className="portal-button" href="/hub">Return to your Hub</Link></div></section></main></div>;
  return <ProjectsWorkspace initialContext={context} />;
}
