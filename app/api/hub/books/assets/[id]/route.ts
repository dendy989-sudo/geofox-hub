import { requireInkfoxOwner } from "@/lib/books/access";
import { loadInkfoxImage } from "@/lib/books/assets";
import { apiError } from "@/lib/security/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const context = await requireInkfoxOwner();
    const { id } = await params;
    const image = await loadInkfoxImage(context, id);
    return new Response(image, {
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
        "Content-Type": image.type,
        "Cross-Origin-Resource-Policy": "same-origin",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex, nofollow, noarchive",
      },
    });
  } catch (error) {
    return apiError(error);
  }
}
