import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import InkfoxWorkspace from "@/components/books/workspace";
import { requireInkfoxOwner } from "@/lib/books/access";
import { HubError } from "@/lib/hub/server";
import "@/components/portal/portal.css";

export const metadata: Metadata = {
  title: "Writing workspace",
  robots: { index: false, follow: false, nocache: true },
};

export const dynamic = "force-dynamic";

export default async function BooksPage() {
  try {
    await requireInkfoxOwner();
  } catch (error) {
    if (error instanceof HubError) {
      if (error.status === 401 || error.code === "MFA_REQUIRED") redirect("/login?next=/hub/books");
      if (error.code === "MFA_ENROLLMENT_REQUIRED") redirect("/admin/security");
      if (error.status === 403) notFound();
    }

    return (
      <div className="portal-root">
        <main className="portal-main">
          <section className="portal-welcome">
            <div>
              <h1>We couldn’t open your workspace.</h1>
              <p role="alert">Your session could not be verified. Try again in a moment.</p>
              <div className="portal-links">
                <Link className="portal-button" href="/hub/books">Try again</Link>
                <Link href="/hub">Return to Geofox Hub</Link>
              </div>
            </div>
          </section>
        </main>
      </div>
    );
  }

  return <InkfoxWorkspace />;
}
