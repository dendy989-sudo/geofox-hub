import type { Metadata } from "next";
import { HubAuthPanel } from "@/components/auth/hub-auth-panel";
import { getSupabaseConfig } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Create your Geofox account", robots: { index: false, follow: false } };
export default function SignupPage() {
  return <HubAuthPanel configured={Boolean(getSupabaseConfig())} mode="signup" />;
}
