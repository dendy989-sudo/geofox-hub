import { requireInkfoxOwner } from "@/lib/books/access";
import { inkfoxRequestMaximumBytes, loadInkfoxDocument, loadInkfoxManifest, saveInkfoxLibrary } from "@/lib/books/storage";
import { apiError, json, readJson, RequestError, sameOrigin } from "@/lib/security/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const context = await requireInkfoxOwner();
    const query = new URL(request.url).searchParams;
    const book = query.get("book");
    const series = query.get("series");
    if (book !== null && series !== null) throw new RequestError(400, "INVALID_INPUT", "Open one book or series at a time.");
    if (book !== null) return json(await loadInkfoxDocument(context, "book", book, query.get("revision")));
    if (series !== null) return json(await loadInkfoxDocument(context, "series", series, query.get("revision")));
    return json(await loadInkfoxManifest(context));
  } catch (error) {
    return apiError(error);
  }
}

export async function PUT(request: Request) {
  try {
    sameOrigin(request);
    const context = await requireInkfoxOwner();
    return json(await saveInkfoxLibrary(context, await readJson(request, inkfoxRequestMaximumBytes)));
  } catch (error) {
    if (error instanceof RequestError && error.code === "REQUEST_TOO_LARGE") {
      return apiError(new RequestError(413, "INKFOX_CHANGE_TOO_LARGE", "These changes exceed the 4 MB save limit per request. Download a copy to keep your current work."));
    }
    return apiError(error);
  }
}
