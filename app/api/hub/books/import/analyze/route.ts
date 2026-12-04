import { requireInkfoxOwner } from "@/lib/books/access";
import { analyzeInkfoxImport } from "@/lib/books/import-analysis";
import { apiError, json, readJson, sameOrigin } from "@/lib/security/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 100;

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const context = await requireInkfoxOwner();
    const input = await readJson(request, 285_000);
    return json(await analyzeInkfoxImport(context, input, request.signal));
  } catch (error) {
    return apiError(error);
  }
}
