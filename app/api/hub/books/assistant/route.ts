import { requireInkfoxOwner } from "@/lib/books/access";
import { askInkfox } from "@/lib/books/assistant";
import { apiError, json, readJson, sameOrigin } from "@/lib/security/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const context = await requireInkfoxOwner();
    const input = await readJson(request, 135_000);
    return json(await askInkfox(context, input, request.signal));
  } catch (error) {
    return apiError(error);
  }
}
