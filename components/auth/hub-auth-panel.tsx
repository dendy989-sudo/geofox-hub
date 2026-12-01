"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { GeofoxMark, Icon } from "@/components/admin/icons";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { hubReturnPath } from "@/lib/auth/return-path";
import "./hub-auth.css";

type Mode = "login" | "signup" | "password";
type AuthProblem = { code?: string; status?: number } | null;

function emailProblem(problem: AuthProblem): string {
  if (problem?.status === 429 || problem?.code === "over_email_send_rate_limit" || problem?.code === "over_request_rate_limit") {
    return "Please wait a little before requesting another email, then try again.";
  }
  return "We couldn’t send the account email. Please try again shortly. You can still use the website’s contact form to get in touch.";
}

export function HubAuthPanel({ configured, mode = "login", nextPath = "/hub", linkExpired = false }: {
  configured: boolean; mode?: Mode; nextPath?: string; linkExpired?: boolean;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [code, setCode] = useState("");
  const [factorId, setFactorId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(linkExpired ? "That email link has expired or was already used. Sign in, request a password reset, or resend your confirmation below." : "");
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [signupSent, setSignupSent] = useState(false);
  const [passwordReady, setPasswordReady] = useState(false);
  const destination = hubReturnPath(nextPath);

  function continueToHub() {
    // A full navigation ensures the server sees the freshly written Auth cookies.
    window.location.assign(destination);
  }

  async function needsMfa(): Promise<boolean> {
    const client = createSupabaseBrowserClient();
    if (!client) throw new Error("Account sign-in is temporarily unavailable.");
    const level = await client.auth.mfa.getAuthenticatorAssuranceLevel();
    if (level.error) throw new Error("We couldn’t verify your session. Please sign in again.");
    if (level.data?.nextLevel !== "aal2" || level.data.currentLevel === "aal2") return false;
    const factors = await client.auth.mfa.listFactors();
    const totp = factors.data?.totp.find(item => item.status === "verified");
    if (factors.error || !totp) throw new Error("Please complete your account’s two-step verification to continue.");
    setFactorId(totp.id);
    setPassword("");
    setConfirmation("");
    setMessage("Enter the six-digit code from your authenticator app.");
    return true;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (signupSent) return;
    setBusy(true); setError(""); setMessage("");
    const client = createSupabaseBrowserClient();
    if (!client) { setError("Account sign-in is temporarily unavailable. Please try again shortly."); setBusy(false); return; }
    try {
      if (factorId) {
        const result = await client.auth.mfa.challengeAndVerify({ factorId, code });
        if (result.error) throw new Error("That code could not be verified. Enter the current code from your authenticator.");
        if (mode === "password") {
          setFactorId(null); setCode(""); setPasswordReady(true);
          setMessage("Identity verified. You can now choose your new password.");
          return;
        }
        continueToHub();
        return;
      }

      if (mode === "signup") {
        if (!name.trim() || name.trim().length > 100) throw new Error("Enter your name, using no more than 100 characters.");
        if (password.length < 12 || password !== confirmation) throw new Error("Use at least 12 characters and make sure both passwords match.");
        const result = await client.auth.signUp({
          email: email.trim(), password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback?next=/hub`,
            data: { display_name: name.trim() },
          },
        });
        if (result.error) {
          if (result.error.code === "weak_password") throw new Error("Choose a stronger password with at least 12 characters, including letters, numbers, and symbols.");
          throw new Error(emailProblem(result.error));
        }
        setPassword(""); setConfirmation(""); setSignupSent(true); setNeedsConfirmation(true);
        if (result.data.session) { continueToHub(); return; }
        setMessage("Check your inbox for a confirmation link. Once your email is verified, sign in to your Hub. Your approved projects will appear there.");
        return;
      }

      if (mode === "password") {
        const current = await client.auth.getUser();
        if (current.error || !current.data.user?.email_confirmed_at) throw new Error("Open the password-reset or invitation link from your email first. You can request a fresh link on the sign-in page.");
        if (!passwordReady && await needsMfa()) return;
        if (password.length < 12 || password !== confirmation) throw new Error("Use at least 12 characters and make sure both passwords match.");
        const result = await client.auth.updateUser({ password });
        if (result.error) throw new Error("Your password could not be updated. Choose a new password with at least 12 characters and try again.");
        continueToHub();
        return;
      }

      const result = await client.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) {
        if (result.error.code === "email_not_confirmed") {
          setNeedsConfirmation(true);
          throw new Error("Please confirm your email before signing in. You can resend the confirmation below.");
        }
        throw new Error("We couldn’t sign you in. Check your email and password, then try again.");
      }
      if (await needsMfa()) return;
      continueToHub();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Please try again in a moment.");
    } finally { setBusy(false); }
  }

  async function sendEmail(kind: "reset" | "confirmation") {
    const address = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) { setError("Enter your email address first."); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      const client = createSupabaseBrowserClient();
      if (!client) throw new Error("Account email is temporarily unavailable.");
      const result = kind === "reset"
        ? await client.auth.resetPasswordForEmail(address, { redirectTo: `${window.location.origin}/auth/callback?next=/account/password` })
        : await client.auth.resend({ type: "signup", email: address, options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=/hub` } });
      if (result.error) throw new Error(emailProblem(result.error));
      setMessage(kind === "reset"
        ? "If an account exists for this address, you’ll receive a password-reset email. Check your inbox and spam folder."
        : "If this address is waiting for confirmation, a new confirmation email is on its way. Check your inbox and spam folder.");
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Please try again shortly."); }
    finally { setBusy(false); }
  }

  const title = factorId ? "Verify it’s you" : mode === "signup" ? signupSent ? "Check your inbox" : "Create your account" : mode === "password" ? "Set your password" : "Welcome to your Hub";
  return <main className="gf-auth">
    <header className="gf-auth-header"><Link href="/" className="gf-auth-brand" aria-label="Geofox Apps home"><span><GeofoxMark /></span>geofox <em>hub</em></Link><Link href="/">Back to website</Link></header>
    <div className="gf-auth-layout">
      <section className="gf-auth-story"><p className="gf-auth-eyebrow">GOOD WORK STARTS HERE</p><h1>Your next chapter,<br /><span>all in one place.</span></h1><p>A shared space for your projects, conversations, and the details that bring your ideas to life.</p>
        <ul><li><Icon name="grid" size={21} /><span><strong>Your approved apps</strong>One account. Access to the spaces you need.</span></li><li><Icon name="layers" size={21} /><span><strong>Everything together</strong>Project updates, files, and feedback in one place.</span></li><li><Icon name="lock" size={21} /><span><strong>A space for your work</strong>Your project is shared only with its approved members.</span></li></ul>
        <p className="gf-auth-start">Have a project in mind? <Link href="/#contact">Let’s talk about it.</Link></p>
      </section>
      <section className="gf-auth-card" aria-labelledby="gf-auth-title"><span className="gf-auth-badge">GEOFOX HUB</span><h2 id="gf-auth-title">{title}</h2><p>{factorId ? "Keep your account protected with two-step verification." : mode === "signup" ? signupSent ? "You’re one step closer to your project workspace." : "Start with your details. Project access is approved by Geofox." : mode === "password" ? "Choose a strong password for your Geofox account." : "Sign in to see your apps and keep your projects moving."}</p>
        {!configured && <p className="gf-auth-message gf-auth-error" role="alert">Account sign-in is temporarily unavailable. Please try again shortly.</p>}
        <form onSubmit={submit}>
          {!factorId && mode === "signup" && !signupSent && <label>Your name<input name="name" value={name} onChange={e => setName(e.target.value)} autoComplete="name" maxLength={100} required disabled={busy || !configured} /></label>}
          {!factorId && mode !== "password" && <label>Email address<input name="email" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" maxLength={254} required disabled={busy || !configured} /></label>}
          {!factorId && !signupSent && <label>{mode === "password" ? "New password" : "Password"}<input name="password" type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "login" ? undefined : 12} maxLength={256} required disabled={busy || !configured} />{mode !== "login" && <span className="gf-auth-hint">Use at least 12 characters.</span>}</label>}
          {!factorId && mode !== "login" && !signupSent && <label>Confirm password<input name="confirm-password" type="password" value={confirmation} onChange={e => setConfirmation(e.target.value)} autoComplete="new-password" minLength={12} maxLength={256} required disabled={busy || !configured} /></label>}
          {factorId && <label>Authenticator code<input name="code" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required autoFocus disabled={busy} /></label>}
          {error && <p className="gf-auth-message gf-auth-error" role="alert">{error}</p>}
          {message && <p className="gf-auth-message gf-auth-success" role="status">{message}</p>}
          {!signupSent && <button className="gf-auth-primary" type="submit" disabled={busy || !configured}>{busy ? "Please wait…" : factorId ? "Verify and continue" : mode === "signup" ? "Create account" : mode === "password" ? "Save password" : "Sign in"}</button>}
        </form>
        {!factorId && mode === "login" && <button className="gf-auth-text-button" type="button" onClick={() => void sendEmail("reset")} disabled={busy || !configured}>Forgot your password?</button>}
        {!factorId && mode !== "password" && (needsConfirmation || mode === "login") && <button className="gf-auth-text-button" type="button" onClick={() => void sendEmail("confirmation")} disabled={busy || !configured}>{signupSent ? "Resend confirmation email" : "Resend email confirmation"}</button>}
        <div className="gf-auth-card-footer">{mode === "login" ? <p>New to Geofox? <Link href="/signup">Create your account</Link></p> : <p>{mode === "signup" ? "Already have an account?" : "Need a fresh reset link?"} <Link href="/login">Sign in</Link></p>}<Link href="/#contact">Questions about working together?</Link></div>
      </section>
    </div>
    <footer className="gf-auth-footer">GEOFOX APPS LLC <span>Thoughtful design. Useful technology.</span></footer>
  </main>;
}
