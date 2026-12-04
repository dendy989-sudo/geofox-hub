import { requireInkfoxOwner } from "@/lib/books/access";
import { uploadInkfoxImage } from "@/lib/books/assets";
import { apiError, json, sameOrigin } from "@/lib/security/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const context = await requireInkfoxOwner();
    return json(await uploadInkfoxImage(context, request), 201);
  } catch (error) {
    return apiError(error);
  }
}
