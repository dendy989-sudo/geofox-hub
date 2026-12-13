import "server-only";

import { z } from "zod";
import { databaseError, getHubService, HubError, type HubContext } from "@/lib/hub/server";
import { LibrarySchema, type Library } from "./model";

export type InkfoxSnapshot = { revision: number; library: Library };

export const inkfoxRequestMaximumBytes = 4_000_000;
const maxRevision = 2_147_483_647;
const RevisionSchema = z.number().int().min(0).max(maxRevision);
const IdSchema = z.uuid();
const BookSchema = LibrarySchema.shape.books.element;
const SeriesSchema = LibrarySchema.shape.series.element;
const ManifestSchema = z.object({
  revision: RevisionSchema,
  bookIds: z.array(IdSchema),
  seriesIds: z.array(IdSchema),
});
const ChangesSchema = z.object({
  revision: RevisionSchema.max(maxRevision - 1),
  books: LibrarySchema.shape.books,
  series: LibrarySchema.shape.series,
  deletedBookIds: z.array(IdSchema).max(150),
  deletedSeriesIds: z.array(IdSchema).max(100),
});
type DocumentKind = "book" | "series";

function libraryError(error: { code?: string } | null, message: string): never {
  if (error?.code === "40001" || error?.code === "PT409") {
    throw new HubError(409, "INKFOX_CONFLICT", "This library changed in another tab or device. Reload the saved library before writing over those changes.");
  }
  if (error?.code === "P0002") throw new HubError(404, "INKFOX_DOCUMENT_NOT_FOUND", "This book or series could not be found.");
  return databaseError(error, message);
}

async function libraryRpc(name: string, params: Record<string, unknown>, message = "Inkfox could not load your library. Please try again.") {
  const { data, error } = await getHubService().rpc(name, params);
  if (error) libraryError(error, message);
  return data;
}

export async function loadInkfoxLibrary(context: HubContext, selection: { bookId: string; scope: "book" | "series" }): Promise<InkfoxSnapshot> {
  const data = await libraryRpc("hub_inkfox_load_scope", {
    p_actor: context.user.id,
    p_book: selection.bookId,
    p_scope: selection.scope,
  });
  const snapshot = z.object({ revision: RevisionSchema, library: LibrarySchema }).safeParse(data);
  if (!snapshot.success) throw new HubError(503, "INKFOX_LIBRARY_UNAVAILABLE", "Inkfox could not open your saved library. Your saved data was kept.");
  return snapshot.data;
}

export async function loadInkfoxManifest(context: HubContext) {
  const data = await libraryRpc("hub_inkfox_manifest", { p_actor: context.user.id });
  const manifest = ManifestSchema.safeParse(data);
  if (!manifest.success) throw new HubError(503, "INKFOX_LIBRARY_UNAVAILABLE", "Inkfox could not open your library index. Please try again.");
  return manifest.data;
}

export async function loadInkfoxDocument(context: HubContext, kind: DocumentKind, id: string, revisionValue: string | null) {
  const revision = RevisionSchema.safeParse(revisionValue && /^\d+$/.test(revisionValue) ? Number(revisionValue) : null);
  if (!revision.success || !IdSchema.safeParse(id).success) throw new HubError(400, "INVALID_INPUT", "Check the book or series ID and library revision.");
  const data = await libraryRpc("hub_inkfox_document", {
    p_actor: context.user.id,
    p_revision: revision.data,
    p_kind: kind,
    p_id: id,
  });
  const document = (kind === "book" ? BookSchema : SeriesSchema).safeParse(data);
  if (!document.success) throw new HubError(503, "INKFOX_LIBRARY_UNAVAILABLE", "Inkfox could not open this saved book or series. Your saved data was kept.");
  return { item: document.data };
}

function distinctIds(upserts: { id: string }[], deletions: string[]) {
  const ids = [...upserts.map((item) => item.id), ...deletions].map((id) => id.toLowerCase());
  return new Set(ids).size === ids.length;
}

export async function saveInkfoxLibrary(context: HubContext, input: Record<string, unknown>) {
  const changes = ChangesSchema.safeParse(input);
  if (!changes.success) {
    const issue = changes.error.issues[0];
    const field = issue?.path.join(" › ");
    throw new HubError(400, "INVALID_INPUT", field ? `Check the library field ${field}. ${issue.message}` : "Please check the library format and try again.");
  }
  const { revision, ...patch } = changes.data;
  if (!distinctIds(patch.books, patch.deletedBookIds) || !distinctIds(patch.series, patch.deletedSeriesIds)) {
    throw new HubError(400, "INVALID_INPUT", "A book or series can only be changed once per save.");
  }
  const data = await libraryRpc("hub_inkfox_save", {
    p_actor: context.user.id,
    p_revision: revision,
    p_changes: patch,
  }, "Inkfox could not save your library. Please try again.");
  const savedRevision = RevisionSchema.safeParse(data);
  if (!savedRevision.success || savedRevision.data !== revision + 1) {
    throw new HubError(503, "INKFOX_LIBRARY_UNAVAILABLE", "Inkfox could not confirm this save. Retry to confirm the latest revision.");
  }
  return { revision: savedRevision.data };
}
