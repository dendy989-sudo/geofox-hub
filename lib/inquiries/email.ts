import "server-only";

type Inquiry = { id: string; email: string; subject: string; details: string };
type Delivery = "accepted" | "failed" | "not_configured";

function address(value: string | undefined): string | null {
  const email = value?.trim();
  return email && /^[^\s@<>(),;:\\"]+@[^\s@<>(),;:\\"]+\.[^\s@<>(),;:\\"]+$/.test(email) ? email : null;
}

export async function sendInquiryEmails(inquiry: Inquiry): Promise<{ notification: Delivery; acknowledgment: Delivery }> {
  const key = process.env.RESEND_API_KEY?.trim();
  const sender = address(process.env.INQUIRY_FROM_EMAIL);
  const owner = address(process.env.INQUIRY_TO_EMAIL);
  if (!key || !sender || !owner) {
    console.warn("Geofox inquiry email is not configured");
    return { notification: "not_configured", acknowledgment: "not_configured" };
  }
  const from = `Geofox Apps <${sender}>`;
  async function send(kind: "notification" | "acknowledgment", to: string, subject: string, text: string, replyTo?: string): Promise<Delivery> {
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `geofox-inquiry-${kind}-${inquiry.id}` },
        body: JSON.stringify({ from, to: [to], subject, text, ...(replyTo ? { reply_to: replyTo } : {}), tags: [{ name: "kind", value: `inquiry-${kind}` }] }),
        signal: AbortSignal.timeout(10_000),
        cache: "no-store",
      });
      if (response.ok) {
        const receipt = await response.json() as { id?: unknown };
        if (typeof receipt.id === "string" && receipt.id) return "accepted";
      }
      console.warn("Geofox inquiry email failed", { kind, status: response.status });
    } catch {
      console.warn("Geofox inquiry email request failed", { kind });
    }
    return "failed";
  }
  // The notification recipient is server-configured, never taken from form input.
  // The public acknowledgment contains only fixed text, not submitter-controlled content.
  const notification = await send("notification", owner, inquiry.subject, inquiry.details, address(inquiry.email) || undefined);
  const acknowledgment = await send("acknowledgment", inquiry.email, "Thank you for contacting Geofox Apps", "Thank you for reaching out!\n\nYour inquiry has been received. We look forward to connecting with you and will be in touch soon.\n\nGeofox Apps", owner);
  return { notification, acknowledgment };
}
