"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { emptyLibrary, type Book, type Library, type Series } from "@/lib/books/model";

type SaveStatus = "loading" | "load-error" | "saved" | "pending" | "saving" | "error" | "conflict";
type Manifest = { revision: number; bookIds: string[]; seriesIds: string[] };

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
  const endpoint = "/api/hub/books";
  let lastConflict: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const manifest = await request<Manifest>(endpoint, { signal });
    const library: Library = { books: [], series: [] };
    const items = [
      ...manifest.bookIds.map(id => ({ kind: "book" as const, id })),
      ...manifest.seriesIds.map(id => ({ kind: "series" as const, id })),
    ];

    try {
      for (let page = 0; page < items.length; page += 6) {
        const batch = await Promise.all(items.slice(page, page + 6).map(async ({ kind, id }) => {
          const params = new URLSearchParams({ [kind]: id, revision: String(manifest.revision) });
          const { item } = await request<{ item: Book | Series }>(`${endpoint}?${params}`, { signal });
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

export function useLibrary() {
  const [library, setLibrary] = useState<Library>(emptyLibrary);
  const [status, setStatus] = useState<SaveStatus>("loading");
  const [error, setError] = useState("");
  const latest = useRef<Library>(emptyLibrary);
  const saved = useRef<Library>(emptyLibrary);
  const revision = useRef<number | null>(null);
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

    const flush = async () => {
      while (saved.current !== latest.current) {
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
        if (mounted.current) setStatus("saving");
        try {
          const result = await request<{ revision: number }>("/api/hub/books", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(patch),
          });
          revision.current = result.revision;
          saved.current = after;
        } catch (cause) {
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

  return { library, status, error, update, save, load };
}
