"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { inquiryServices, inquiryTimelines } from "@/lib/inquiries/options";

export function ProjectInquiry() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reference, setReference] = useState("");
  const sending = useRef(false);
  const receipt = useRef<HTMLElement>(null);

  useEffect(() => {
    if (reference) receipt.current?.focus();
  }, [reference]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    const fields = new FormData(event.currentTarget);
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: fields.get("name"),
          email: fields.get("email"),
          company: fields.get("company"),
          service: fields.get("service"),
          details: fields.get("details"),
          budget: fields.get("budget"),
          timeline: fields.get("timeline"),
          website: fields.get("website"),
        }),
      });
      const body = await response.json().catch(() => null) as { data?: { reference?: string }; error?: string } | null;
      if (!response.ok || typeof body?.data?.reference !== "string" || !body.data.reference) {
        throw new Error(body?.error || "Your inquiry could not be saved. Please try again or email janna@geofoxapps.com.");
      }
      setReference(body.data.reference);
    } catch (reason) {
      setError(reason instanceof Error && reason.message !== "Failed to fetch"
        ? reason.message
        : "We couldn't connect. Your details are still here—please try again, or email janna@geofoxapps.com.");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  if (reference) {
    return (
      <section className="gf-inquiry-success" ref={receipt} tabIndex={-1} aria-labelledby="inquiry-received-title">
        <span className="gf-inquiry-success-icon" aria-hidden="true">✓</span>
        <h3 id="inquiry-received-title">Your idea is in good hands.</h3>
        <p>Your project inquiry has been received. Janna can review your details and follow up at the email address you provided.</p>
        <p>Keep this reference for your records:</p>
        <strong className="gf-inquiry-reference">{reference}</strong>
        <p>Have something to add? Email <a href="mailto:janna@geofoxapps.com">janna@geofoxapps.com</a> with your reference.</p>
        <button className="gf-button" type="button" onClick={() => setReference("")}>Send another inquiry</button>
      </section>
    );
  }

  return (
    <form className="gf-inquiry-form" onSubmit={submit} action="/api/inquiries" method="post" aria-label="Project inquiry" aria-busy={busy}>
      <noscript><p>Please email <a href="mailto:janna@geofoxapps.com">janna@geofoxapps.com</a> to discuss your project. This form requires JavaScript.</p></noscript>
      <fieldset className="gf-inquiry-fields" disabled={busy}>
        <legend className="gf-sr-only">Tell us about your project</legend>
        <div className="gf-inquiry-row">
          <label className="gf-inquiry-label" htmlFor="inquiry-name">Your name
            <input id="inquiry-name" name="name" autoComplete="name" maxLength={100} required placeholder="Full name" />
          </label>
          <label className="gf-inquiry-label" htmlFor="inquiry-email">Email address
            <input id="inquiry-email" name="email" type="email" autoComplete="email" maxLength={254} required placeholder="you@company.com" />
          </label>
        </div>
        <div className="gf-inquiry-row">
          <label className="gf-inquiry-label" htmlFor="inquiry-company">Company <span>(optional)</span>
            <input id="inquiry-company" name="company" autoComplete="organization" maxLength={160} placeholder="Your business or organization" />
          </label>
          <label className="gf-inquiry-label" htmlFor="inquiry-service">What do you have in mind?
            <select id="inquiry-service" name="service" defaultValue="" required>
              <option value="" disabled>Select a project type</option>
              {inquiryServices.map(item => <option value={item.value} key={item.value}>{item.label}</option>)}
            </select>
          </label>
        </div>
        <label className="gf-inquiry-label" htmlFor="inquiry-details">Tell me about your project
          <textarea id="inquiry-details" name="details" minLength={20} maxLength={9000} rows={5} required placeholder="What would you like to build or improve? Share your goals, ideas, and any details you already have." />
        </label>
        <div className="gf-inquiry-row">
          <label className="gf-inquiry-label" htmlFor="inquiry-budget">Budget <span>(optional)</span>
            <input id="inquiry-budget" name="budget" maxLength={120} placeholder="An estimate, or still exploring" />
          </label>
          <label className="gf-inquiry-label" htmlFor="inquiry-timeline">Ideal timing <span>(optional)</span>
            <select id="inquiry-timeline" name="timeline" defaultValue="">
              <option value="">No timeline yet</option>
              {inquiryTimelines.map(item => <option value={item} key={item}>{item}</option>)}
            </select>
          </label>
        </div>
        <label className="gf-inquiry-trap" hidden aria-hidden="true">Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
        <p className="gf-inquiry-privacy">Your details will only be used to review and respond to your inquiry. Please leave out passwords and payment information.</p>
        {error && <p className="gf-inquiry-error" role="alert">{error}</p>}
        <div className="gf-inquiry-footer">
          <button className="gf-button gf-inquiry-submit" type="submit">{busy ? "Sending your inquiry…" : "Send project inquiry"}</button>
          <a href="mailto:janna@geofoxapps.com">Prefer to email?</a>
        </div>
      </fieldset>
    </form>
  );
}
