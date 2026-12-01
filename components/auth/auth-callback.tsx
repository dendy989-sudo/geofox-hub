"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { emailReturnPath } from "@/lib/auth/return-path";
import "./auth.css";

/** Supports PKCE, token-hash links, and Supabase's default email fragment flow. */
export function AuthCallback() {
  const started = useRef(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const url = new URL(window.location.href);
    const fragment = new URLSearchParams(url.hash.slice(1));
    const next = emailReturnPath(url.searchParams.get("next"), fragment.get("type") || url.searchParams.get("type"));
    const code = url.searchParams.getAll("code");
    const hash = url.searchParams.getAll("token_hash");
    // Clear private query strings and fragments before verification or navigation.
    window.history.replaceState(null, "", "/auth/callback");
    if (code.length === 1 && code[0] && code[0].length < 2048 && !fragment.has("error") && !url.searchParams.has("error")) {
      const value = code[0];
      window.location.replace(`/auth/exchange?${new URLSearchParams({ code: value, next })}`);
      return;
    }
    const type = url.searchParams.get("type");
    if (hash.length === 1 && hash[0] && hash[0].length < 4096 && type && ["invite", "recovery", "email", "signup", "magiclink", "email_change"].includes(type)) {
      window.location.replace(`/auth/confirm?${new URLSearchParams({ token_hash: hash[0], type, next })}`);
      return;
    }
    const access = fragment.getAll("access_token");
    const refresh = fragment.getAll("refresh_token");
    const client = createSupabaseBrowserClient();
    if (!client || code.length || hash.length || access.length !== 1 || refresh.length !== 1 || !access[0] || !refresh[0] || access[0].length > 16384 || refresh[0].length > 4096 || fragment.has("error") || url.searchParams.has("error")) { setError("This link could not be verified. It may have expired or already been used. Return to sign-in to request a fresh email."); return; }
    void (async () => {
      try {
        const session = await client.auth.setSession({ access_token: access[0], refresh_token: refresh[0] });
        if (session.error) throw new Error();
        const verified = await client.auth.getUser();
        if (verified.error || !verified.data.user) throw new Error();
        window.location.replace(next);
      } catch { setError("The email link could not be verified. Request a fresh link and try again."); }
    })();
  }, []);
  return <div className="auth-surface"><Link href="/" className="auth-brand"><span>g</span> geofox <em>secure sign-in</em></Link><section className="auth-setup"><span className="auth-chip">GEOFOX ACCOUNT</span><h1>{error ? "Let’s try a fresh link." : "Checking your email link…"}</h1>{error ? <><p className="auth-error" role="alert">{error}</p><Link className="auth-primary" href="/login?error=link_expired">Return to sign-in</Link></> : <p role="status">Your account is being verified. This page will continue automatically.</p>}</section></div>;
}
