import { isIP } from "node:net";
import { createTicket } from "@/lib/hub/data";
import { sendInquiryEmails } from "@/lib/inquiries/email";
import { inquiryServices, inquiryTimelines } from "@/lib/inquiries/options";
import { apiError, json, readJson, RequestError, sameOrigin, textValue } from "@/lib/security/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function singleLine(value: unknown, max: number, required = false) {
  const text = textValue(value, max, required);
  if (/[\u0000-\u001f\u007f]/.test(text)) {
    throw new RequestError(400, "INVALID_INPUT", "Please keep contact details on a single line.");
  }
  return text;
}

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const input = await readJson(request, 48_000);
    if (input.website) throw new RequestError(400, "REQUEST_REJECTED", "This request could not be submitted.");

    const name = singleLine(input.name, 100, true);
    const email = singleLine(input.email, 254, true).toLowerCase();
    const company = singleLine(input.company, 160);
    const budget = singleLine(input.budget, 120);
    const timeline = singleLine(input.timeline, 80);
    const service = inquiryServices.find(item => item.value === input.service);
    const details = textValue(input.details, 9000, true);

    if (!service) throw new RequestError(400, "INVALID_INPUT", "Choose the kind of project you have in mind.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new RequestError(400, "INVALID_INPUT", "Enter a valid email address so we can reply.");
    }
    if (timeline && !inquiryTimelines.some(option => option === timeline)) {
      throw new RequestError(400, "INVALID_INPUT", "Choose one of the timing options, or leave it blank.");
    }
    if (details.length < 20 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(details)) {
      throw new RequestError(400, "INVALID_INPUT", "Tell us a little more about your project (at least 20 characters).");
    }

    // Vercel supplies this trusted header. Never accept an IP or app destination from the form.
    const ip = process.env.VERCEL
      ? (request.headers.get("x-vercel-forwarded-for") || "").split(",")[0].trim()
      : process.env.NODE_ENV === "development" ? "127.0.0.1" : "";
    if (!isIP(ip)) {
      throw new RequestError(503, "REQUEST_UNVERIFIED", "Your request could not be verified. Please try again.");
    }

    const subject = `Project inquiry · ${service.label} · ${name}`;
    const body = [
      "PROJECT INQUIRY",
      `Name: ${name}`,
      `Email: ${email}`,
      `Company or organization: ${company || "Not provided"}`,
      `Project type: ${service.label}`,
      `Budget: ${budget || "Not provided"}`,
      `Ideal timing: ${timeline || "Not provided"}`,
      "",
      "PROJECT DETAILS",
      details,
    ].join("\n");
    const result = await createTicket({
      appSlug: "geofox-services",
      email,
      subject,
      category: "general",
      customerId: null,
      body,
    }, { ip });

    // The inquiry is already durably saved. A mail failure must not invite duplicate submissions.
    try {
      await sendInquiryEmails({ id: result.id, email, subject, details: body });
    } catch {
      console.warn("Geofox inquiry email delivery failed after persistence");
    }
    return json({ received: true }, 201);
  } catch (error) {
    return apiError(error);
  }
}
