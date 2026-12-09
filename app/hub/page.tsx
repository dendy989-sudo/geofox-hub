import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Icon } from "@/components/admin/icons";
import { InkfoxMark } from "@/components/books/inkfox-mark";
import { PortalHeader } from "@/components/portal/portal-header";
import { dashboardSummaries } from "@/lib/projects/dashboard";
import { getPortalContext } from "@/lib/projects/server";
import { HubError } from "@/lib/hub/server";
import "@/components/portal/portal.css";

export const metadata: Metadata = { title: "Your Hub", robots: { index: false, follow: false, nocache: true } };
export const dynamic = "force-dynamic";

export default async function HubPage() {
  let context;
  let problem = "";
  try { context = await getPortalContext(); }
  catch (error) {
    if (error instanceof HubError) {
      if (error.status === 401) redirect("/login");
      if (error.code === "MFA_REQUIRED") redirect("/login?next=/hub");
      if (error.code === "MFA_ENROLLMENT_REQUIRED") redirect("/admin/security");
      problem = error.message;
    } else problem = "We couldn’t open your Hub. Please try again in a moment.";
  }
  if (!context) return <div className="portal-root"><PortalHeader displayName="Geofox" /><main className="portal-main"><div className="portal-welcome"><div><h1>Let’s reconnect your Hub.</h1><p role="alert">{problem}</p><div className="portal-links"><Link className="portal-button" href="/hub">Try again</Link><Link href="/login">Sign in</Link></div></div></div></main></div>;
  const summaries = await dashboardSummaries(context);
  const notices = summaries.flatMap(s => s.notices.map(n => ({...n, app:s.name}))).sort((a,b)=>Number(!!b.urgent)-Number(!!a.urgent));
  const firstName = context.user.displayName.trim().split(/\s+/)[0] || "there";
  return (
    <div className="portal-root portal-dashboard">
      <a className="skip-link" href="#portal-content">Skip to your apps</a>
      <PortalHeader displayName={context.user.displayName} />
      <main id="portal-content" className="portal-main" tabIndex={-1}>
        <section className="portal-intro">
          <p className="portal-eyebrow">DASHBOARD</p>
          <h1>Welcome, {firstName}</h1>
          <p>{context.isOwner ? "Your clients, projects, and workspaces. All in one place." : "A shared space for your projects, conversations, and the next thing we’re building together."}</p>
        </section>
        {context.apps.length ? (
          <>
            <div className="portal-dashboard-layout">
              <div className="portal-dashboard-primary">
            <div className="portal-section-heading"><h2>Quick overview</h2><span>From your active apps</span></div>
            <div className="portal-metric-grid">{summaries.map(s => <Link key={s.name} href={s.href} className="portal-metric" data-app={s.name}><span>{s.name}</span><strong>{s.value}</strong><small>{s.label}</small></Link>)}</div>
            <div className="portal-section-heading"><h2>Your apps</h2><span>{context.apps.length} available {context.apps.length === 1 ? "workspace" : "workspaces"}</span></div>
            <div className="portal-app-grid">
              {context.apps.map(app => (
                <Link key={app.slug} href={app.href} className="portal-app-card" data-app={app.slug}>
                  {app.slug === "inkfox" ? <InkfoxMark size={44} /> : <span className="portal-app-card-icon"><Icon name={app.icon} size={23} /></span>}
                  <div className="portal-app-copy"><h3>{app.name}</h3><p>{app.description}</p></div>
                  <span className="portal-app-open" aria-hidden="true"><Icon name="arrow" size={17} /></span>
                </Link>
              ))}
            </div>
              </div>
              <aside className="portal-dashboard-sidebar" aria-label="Dashboard notifications">
            <div className="portal-section-heading"><h2>Notifications</h2><span>{notices.length} items</span></div>
            <section className="portal-notifications" aria-label="Notifications">
              {notices.length ? notices.slice(0,8).map((n,i)=><Link key={i} href={n.href} className="portal-notice"><span className={"portal-notice-dot"+(n.urgent?" urgent":"")} /><div><strong>{n.title}</strong><small>{n.app} · {n.detail}</small></div><Icon name="arrow" size={16}/></Link>) : <p className="portal-notice-empty">{summaries.some(s=>s.unavailable)?"No notifications from available data. Some apps could not be checked.":"No current alerts from connected notification sources."}</p>}
              {notices.length>8 && <details className="portal-more-notices"><summary>Show {notices.length-8} more</summary>{notices.slice(8).map((n,i)=><Link key={i} href={n.href} className="portal-notice"><span className={"portal-notice-dot"+(n.urgent?" urgent":"")} /><div><strong>{n.title}</strong><small>{n.app} · {n.detail}</small></div><Icon name="arrow" size={16}/></Link>)}</details>}
              {summaries.filter(s=>s.unavailable).map(s=><p className="portal-notice-empty" key={s.name}>{s.name}: updates unavailable. <Link href={s.href}>Open app</Link></p>)}
            </section>
              </aside>
            </div>
          </>
        ) : (
          <section className="portal-welcome">
            <span className="portal-app-card-icon"><Icon name="check" size={27} /></span>
            <div>
              <h2>Your account is ready.</h2>
              <p>Your approved apps will appear here. If you’ve already connected with Geofox about a project, we’ll add your project workspace once your access is approved.</p>
              <div className="portal-links"><Link className="portal-button" href="/#contact">Tell us about your project</Link><Link href="/hub">Check for access</Link></div>
            </div>
          </section>
        )}
        <footer className="portal-footer">
          <span><Icon name="lock" size={15} />Your workspace is private to your approved account.</span>
          <div className="portal-links"><Link href="/account/password">Account password</Link><Link href="/">Geofox website</Link></div>
        </footer>
      </main>
    </div>
  );
}
