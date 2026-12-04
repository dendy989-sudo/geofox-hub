import { requireInkfoxOwner } from "@/lib/books/access";
import { extractImportDocument, ImportDocumentError, readImportBody, readImportFilename } from "@/lib/books/import-documents";
import { apiError, json, RequestError, sameOrigin } from "@/lib/security/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    await requireInkfoxOwner();
    const filename = readImportFilename(request.headers.get("x-inkfox-filename"));
    const bytes = await readImportBody(request);
    return json(await extractImportDocument(filename, bytes, request.signal));
  } catch (error) {
    if (error instanceof ImportDocumentError) return apiError(new RequestError(error.status, error.code, error.message));
    return apiError(error);
  }
}
