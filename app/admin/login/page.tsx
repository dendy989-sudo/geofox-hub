import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { hubReturnPath } from "@/lib/auth/return-path";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign in to your Hub", robots: { index: false, follow: false } };
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const query = await searchParams;
  redirect(`/login?${new URLSearchParams({ next: hubReturnPath(query.next) })}`);
}
