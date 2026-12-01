import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { emailReturnPath } from "@/lib/auth/return-path";
export async function GET(request: Request) {
  const url = new URL(request.url);
  const hashes = url.searchParams.getAll("token_hash");
  const types = url.searchParams.getAll("type");
  const hash = hashes.length === 1 ? hashes[0] : null;
  const type = types.length === 1 ? types[0] : null;
  try {
    const client = await createSupabaseServerClient();
    if (client && hash && hash.length < 4096 && type && ["invite", "recovery", "magiclink", "email", "signup", "email_change"].includes(type)) {
      const { error } = await client.auth.verifyOtp({ token_hash: hash, type: type as EmailOtpType });
      if (!error) return NextResponse.redirect(new URL(emailReturnPath(url.searchParams.get("next"), type), url.origin));
    }
  } catch { /* Expired links and provider failures share a safe recovery page. */ }
  return NextResponse.redirect(new URL("/login?error=link_expired", url.origin));
}
