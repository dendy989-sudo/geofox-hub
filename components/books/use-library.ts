"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { emptyLibrary, type Book, type Library, type Series } from "@/lib/books/model";

type SaveStatus = "loading" | "load-error" | "saved" | "pending" | "saving" | "error" | "conflict";
type Manifest = { revision: number; bookIds: string[]; seriesIds: string[] };
type LibraryWrite = { after: Library; body: string };
const libraryEndpoint = "/api/hub/books";

class LibraryError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload) {
    const fallback = response.status === 413 ? "This book or series is too large to save in a single update." : "Inkfox couldn’t reach the library. Please try again.";
    throw new LibraryError(payload?.error || fallback, response.status);
  }
  return payload.data as T;
}

async function readSnapshot(signal?: AbortSignal) {
  let lastConflict: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const manifest = await request<Manifest>(libraryEndpoint, { signal });
    const library: Library = { books: [], series: [] };
    const items = [
      ...manifest.bookIds.map(id => ({ kind: "book" as const, id })),
      ...manifest.seriesIds.map(id => ({ kind: "series" as const, id })),
    ];

    try {
      for (let page = 0; page < items.length; page += 6) {
        const batch = await Promise.all(items.slice(page, page + 6).map(async ({ kind, id }) => {
          const params = new URLSearchParams({ [kind]: id, revision: String(manifest.revision) });
          const { item } = await request<{ item: Book | Series }>(`${libraryEndpoint}?${params}`, { signal });
          return { kind, item };
        }));
        for (const entry of batch) {
          if (entry.kind === "book") library.books.push(entry.item as Book);
          else library.series.push(entry.item as Series);
        }
      }
      return { library, revision: manifest.revision };
    } catch (cause) {
      if (!(cause instanceof LibraryError) || cause.status !== 409) throw cause;
      lastConflict = cause;
    }
  }
  throw lastConflict;
}

function changed<T extends { id: string }>(after: T[], before: T[]) {
  const previous = new Map(before.map(item => [item.id, item]));
  return after.filter(item => item !== previous.get(item.id));
}

function removed<T extends { id: string }>(after: T[], before: T[]) {
  const currentIds = new Set(after.map(item => item.id));
  return before.filter(item => !currentIds.has(item.id)).map(item => item.id);
}

function writeLibrary(body: string) {
  return request<{ revision: number }>(libraryEndpoint, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body,
  });
}

function ambiguousSave(error: unknown) {
  return !(error instanceof LibraryError) || error.status >= 500;
}

export function useLibrary() {
  const [library, setLibrary] = useState<Library>(emptyLibrary);
  const [status, setStatus] = useState<SaveStatus>("loading");
  const [error, setError] = useState("");
  const latest = useRef<Library>(emptyLibrary);
  const saved = useRef<Library>(emptyLibrary);
  const revision = useRef<number | null>(null);
  const pendingWrite = useRef<LibraryWrite | null>(null);
  const unconfirmedImport = useRef<string | null>(null);
  const inFlight = useRef<Promise<number | null> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const conflict = useRef(false);
  const mounted = useRef(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    setStatus("loading");
    setError("");
    try {
      const snapshot = await readSnapshot(signal);
      if (signal?.aborted || !mounted.current) return;
      latest.current = snapshot.library;
      saved.current = snapshot.library;
      revision.current = snapshot.revision;
      pendingWrite.current = null;
      unconfirmedImport.current = null;
      conflict.current = false;
      setLibrary(snapshot.library);
      setStatus("saved");
    } catch (cause) {
      if (signal?.aborted || !mounted.current) return;
      setError(cause instanceof Error ? cause.message : "The library could not be opened.");
      setStatus("load-error");
    }
  }, []);

  const save = useCallback(async (): Promise<number | null> => {
    clearTimeout(timer.current);
    if (inFlight.current) return inFlight.current;
    if (revision.current === null || conflict.current) return null;
    if (unconfirmedImport.current && latest.current !== saved.current) {
      conflict.current = true;
      if (mounted.current) {
        setStatus("conflict");
        setError("The import save could not be confirmed. Reload the saved library before editing it.");
      }
      return null;
    }

    const flush = async () => {
      while (saved.current !== latest.current) {
        if (!pendingWrite.current) {
          const after = latest.current;
          const before = saved.current;
          const patch = {
            revision: revision.current,
            books: changed(after.books, before.books),
            series: changed(after.series, before.series),
            deletedBookIds: removed(after.books, before.books),
            deletedSeriesIds: removed(after.series, before.series),
          };
          if (!patch.books.length && !patch.series.length && !patch.deletedBookIds.length && !patch.deletedSeriesIds.length) {
            saved.current = after;
            continue;
          }
          pendingWrite.current = { after, body: JSON.stringify(patch) };
        }

        const write = pendingWrite.current;
        if (mounted.current) setStatus("saving");
        try {
          const result = await writeLibrary(write.body);
          revision.current = result.revision;
          saved.current = write.after;
          pendingWrite.current = null;
        } catch (cause) {
          if (!ambiguousSave(cause)) pendingWrite.current = null;
          if (cause instanceof LibraryError && cause.status === 409) conflict.current = true;
          if (mounted.current) {
            setError(cause instanceof Error ? cause.message : "Changes could not be saved.");
            setStatus(conflict.current ? "conflict" : "error");
          }
          return null;
        }
      }
      if (mounted.current) {
        setStatus("saved");
        setError("");
      }
      return revision.current;
    };

    inFlight.current = flush();
    try {
      return await inFlight.current;
    } finally {
      inFlight.current = null;
    }
  }, []);

  const applyImportedBook = useCallback(async (next: Book, expectedRevision: number) => {
    const syncedRevision = await save();
    if (syncedRevision === null) throw Error("Finish saving or resolving the current library changes before importing.");
    if (syncedRevision !== expectedRevision || latest.current !== saved.current || inFlight.current) {
      throw Error("The library changed during review. Review the import again against the current saved book.");
    }

    const before = saved.current;
    const destination = before.books.find(book => book.id === next.id);
    if (!destination) throw Error("The destination book is no longer available.");
    const updated = { ...destination, chapters: next.chapters, entries: next.entries, updatedAt: next.updatedAt };
    const body = JSON.stringify({
      revision: expectedRevision, books: [updated], series: [], deletedBookIds: [], deletedSeriesIds: [],
    });
    if (unconfirmedImport.current && unconfirmedImport.current !== body) {
      throw Error("An earlier import may already have saved. Retry the same review, or reload Inkfox before applying a different selection.");
    }
    if (new TextEncoder().encode(body).byteLength > 4_000_000) {
      throw Error("This book would exceed the 4 MB save limit. Keep a copy of the source files and import into smaller book volumes.");
    }

    if (mounted.current) setStatus("saving");
    let failure: unknown;
    const write = async () => {
      try {
        let result: { revision: number };
        try {
          result = await writeLibrary(body);
        } catch (cause) {
          if (!ambiguousSave(cause)) throw cause;
          result = await writeLibrary(body);
        }
        revision.current = result.revision;
        unconfirmedImport.current = null;
        saved.current = { ...before, books: before.books.map(book => book.id === next.id ? updated : book) };

        const current = latest.current;
        latest.current = current === before ? saved.current : {
          ...current,
          books: current.books.map(book => book.id === next.id
            ? { ...book, chapters: next.chapters, entries: next.entries, updatedAt: book.updatedAt > next.updatedAt ? book.updatedAt : next.updatedAt }
            : book),
        };
        if (mounted.current) {
          setLibrary(latest.current);
          setError("");
        }
        return result.revision;
      } catch (cause) {
        failure = cause;
        unconfirmedImport.current = ambiguousSave(cause) ? body : null;
        return null;
      }
    };

    inFlight.current = write();
    const appliedRevision = await inFlight.current;
    inFlight.current = null;
    const changedElsewhere = failure instanceof LibraryError && failure.status === 409;
    if (changedElsewhere) conflict.current = true;
    if (mounted.current) {
      const pending = latest.current !== saved.current;
      setStatus(changedElsewhere ? "conflict" : pending ? "pending" : "saved");
      if (changedElsewhere) setError("The saved library changed in another tab or device.");
      if (pending && !changedElsewhere) {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => void save(), 650);
      }
    }
    if (appliedRevision !== null) return;
    if (changedElsewhere) throw Error("The saved library changed in another tab. Close the import, reload Inkfox, and review your files again.");
    throw failure instanceof Error ? failure : Error("The import could not be saved. Your source files are still available in this review.");
  }, [save]);

  useEffect(() => {
    const controller = new AbortController();
    mounted.current = true;
    void load(controller.signal);
    const guard = (event: BeforeUnloadEvent) => {
      if (latest.current !== saved.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    const saveShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void save();
      }
    };
    window.addEventListener("beforeunload", guard);
    window.addEventListener("keydown", saveShortcut);
    return () => {
      mounted.current = false;
      controller.abort();
      clearTimeout(timer.current);
      window.removeEventListener("beforeunload", guard);
      window.removeEventListener("keydown", saveShortcut);
    };
  }, [load, save]);

  const update = useCallback((change: (value: Library) => Library) => {
    if (revision.current === null) return;
    latest.current = change(latest.current);
    setLibrary(latest.current);
    if (conflict.current) return;
    setStatus("pending");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), 650);
  }, [save]);

  return { library, status, error, update, save, load, applyImportedBook };
}
