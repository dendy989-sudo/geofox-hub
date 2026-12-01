import type { Metadata } from "next";
import { HubAuthPanel } from "@/components/auth/hub-auth-panel";
import { hubReturnPath } from "@/lib/auth/return-path";
import { getSupabaseConfig } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign in to your Hub", robots: { index: false, follow: false } };
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const query = await searchParams;
  return <HubAuthPanel configured={Boolean(getSupabaseConfig())} nextPath={hubReturnPath(query.next)} linkExpired={query.error === "link_expired"} />;
}
