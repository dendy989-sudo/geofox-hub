import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { emailReturnPath } from "@/lib/auth/return-path";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const next = emailReturnPath(url.searchParams.get("next"));
  const codes = url.searchParams.getAll("code");
  const code = codes.length === 1 ? codes[0] : null;
  try {
    const client = await createSupabaseServerClient();
    if (client && code && code.length < 2048) {
      const { error } = await client.auth.exchangeCodeForSession(code);
      if (!error) return NextResponse.redirect(new URL(next, url.origin));
    }
  } catch { /* Keep provider errors and any account data out of the redirect. */ }
  return NextResponse.redirect(new URL("/login?error=link_expired", url.origin));
}
