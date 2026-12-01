import type { Metadata } from "next";
import { AuthCallback } from "@/components/auth/auth-callback";

export const metadata: Metadata = { title: "Verify your account", robots: { index: false, follow: false } };
export default function CallbackPage() { return <AuthCallback />; }
