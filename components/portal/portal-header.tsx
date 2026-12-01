"use client";

import Link from "next/link";
import { useState } from "react";
import { GeofoxMark, Icon } from "@/components/admin/icons";

export function PortalHeader({ displayName, active = "Hub" }: { displayName: string; active?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function signOut() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
      if (!response.ok) throw new Error("We couldn’t sign you out. Please try again.");
      window.location.assign("/login");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Please try again."); setBusy(false); }
  }
  return <><header className="portal-header"><Link href="/hub" className="portal-brand" aria-label="Geofox Hub"><span className="portal-mark"><GeofoxMark /></span><strong>geofox<span>hub</span></strong></Link><nav aria-label="Hub navigation"><Link href="/hub" aria-current={active === "Hub" ? "page" : undefined}>Your apps</Link>{active === "Projects" ? <Link href="/projects" aria-current="page">Projects</Link> : null}</nav><div className="portal-account"><span className="portal-avatar" aria-hidden="true">{displayName.slice(0, 1).toUpperCase() || "G"}</span><span className="portal-account-name">{displayName}</span><button type="button" className="portal-icon-button" onClick={signOut} disabled={busy} title="Sign out" aria-label={busy ? "Signing out" : "Sign out"}><Icon name="logout" size={19} /></button></div></header>{error ? <p role="alert" className="portal-global-error">{error}</p> : null}</>;
}
