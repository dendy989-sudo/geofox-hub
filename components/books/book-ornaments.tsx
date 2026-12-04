import type { ChapterArt } from "@/lib/books/model";
import type { ReactNode } from "react";

export const motifNames: Record<ChapterArt["motif"], string> = {
  none: "No artwork", crescent: "Silver crescent", dragon: "Dragon wings", vines: "Twining vines", crystal: "Crystal shard",
  gate: "Ancient gate", rose: "Winter rose", mountains: "Mountain crest", stars: "Celestial stars", sword: "Silver blade",
};

const shapes: Record<Exclude<ChapterArt["motif"], "none">, ReactNode> = {
  crescent: <><path d="M58 8C41 8 30 19 30 33s11 25 28 25c7 0 13-3 17-7-19 2-32-13-28-29 1-6 5-11 11-14Z"/><path d="m72 11 2.5 7 7 2.5-7 2.5-2.5 7-2.5-7-7-2.5 7-2.5Z"/><path d="m82 38 1.4 4.6L88 44l-4.6 1.4L82 50l-1.4-4.6L76 44l4.6-1.4ZM21 14v8m-4-4h8M22 48v5m-2.5-2.5h5"/><path d="M20 32h4m63-5h3"/></>,
  dragon: <><path d="M50 41C41 15 24 6 8 12c11 6 15 13 12 25 8-5 14-1 18 6 4-4 8-4 12-2Zm0 0C59 15 76 6 92 12c-11 6-15 13-12 25-8-5-14-1-18 6-4-4-8-4-12-2Z"/><path d="M9 12c14 6 25 16 29 31M91 12C77 18 66 28 62 43M50 41c7 7 7 14 0 17-7 3-15-2-11-8m11-9c-4-4-4-9 0-14l5-6 1 6-4 7 3 4"/><path d="m50 12 2 4-2 4-2-4Z"/></>,
  vines: <><path d="M7 48C29 55 44 30 50 15 56 30 71 55 93 48M7 48c16-7 18-20 23-24 6-4 12 0 10 6s-10 8-11 3M93 48c-16-7-18-20-23-24-6-4-12 0-10 6s10 8 11 3M50 15v39"/><path d="M25 40c-10 1-13-7-14-13 8 2 15 5 14 13Zm12-10c-1-11-7-15-13-17 1 8 5 15 13 17Zm38 10c10 1 13-7 14-13-8 2-15 5-14 13ZM63 30c1-11 7-15 13-17-1 8-5 15-13 17ZM50 43c-8 0-10 4-11 10 7 1 10-3 11-10Zm0 0c8 0 10 4 11 10-7 1-10-3-11-10Z"/></>,
  crystal: <><path d="m50 5 17 23-17 31-17-31L50 5ZM50 5l-5 23 5 31 5-31-5-23ZM33 28h34M26 22l10 14-10 20-12-14 12-20ZM74 22 64 36l10 20 12-14-12-20ZM14 42l12-3 10-3M64 36l10 3 12 3M26 22v34m48-34v34"/><path d="m17 7 2 5 5 2-5 2-2 5-2-5-5-2 5-2Zm67 0 2 5 5 2-5 2-2 5-2-5-5-2 5-2Z"/></>,
  gate: <><path d="M23 57V31a27 27 0 0 1 54 0v26M31 57V31a19 19 0 0 1 38 0v26M17 57h66M24 27h7m38 0h7M26 15l7 5m34 0 7-5M50 4v8M32 41h36M50 14v43"/><path d="m50 23 4 8-4 8-4-8Z M12 44l4 4-4 4-4-4Zm76 0 4 4-4 4-4-4Z"/><path d="M39 57V39m22 18V39"/></>,
  rose: <><path d="M49 36c-18 5-28-8-21-20 2-4 7-5 13-2-1-6 4-10 9-10 6 0 10 4 9 10 6-3 11-2 13 2 7 12-3 25-23 20Z"/><path d="M40 15c5 0 8 3 10 9 2-6 5-9 10-9m-22 5c-6 8 4 14 12 8 8 6 18 0 12-8M50 28v30M50 48c-10-15-22-13-29-8 11 9 19 11 29 8Zm0 4c10-15 22-13 29-8-11 9-19 11-29 8Z"/><path d="m50 39 4 3-4 3"/></>,
  mountains: <><path d="m6 50 21-25 10 10L55 8l19 29 10-10 10 23ZM27 25l6 14 4-4M55 8l-8 25 8-4 8 6-8-27M84 27l-5 13-5-3M12 56h76"/><path d="M17 10v8m-4-4h8m60-5v8m-4-4h8M8 23h5m76-3h5"/></>,
  stars: <><path d="m50 6 5 17 17 5-17 5-5 17-5-17-17-5 17-5Z"/><path d="m23 11 2.5 8 8 2.5-8 2.5-2.5 8-2.5-8-8-2.5 8-2.5Zm54 14 2.5 8 8 2.5-8 2.5-2.5 8-2.5-8-8-2.5 8-2.5ZM18 43l2 6 6 2-6 2-2 6-2-6-6-2 6-2Zm63-33 2 6 6 2-6 2-2 6-2-6-6-2 6-2Z"/><path d="M36 54h7m-3.5-3.5v7M62 53h4"/></>,
  sword: <><path d="m50 4 5 11-2 28h-6l-2-28 5-11Zm0 11v26M37 44h26l-5 5H42l-5-5Zm10 5h6v8l-3 3-3-3v-8Z"/><path d="M20 44c9-20 8-26 17-30-3 13 0 22-10 29m53 1c-9-20-8-26-17-30 3 13 0 22 10 29M19 44l-8 4 12 2m58-6 8 4-12 2M25 20v8m-4-4h8m46-4v8m-4-4h8"/></>,
};

export function BookOrnament({ motif, className }: { motif: ChapterArt["motif"]; className?: string }) {
  if (motif === "none") return null;
  return <svg className={className} viewBox="0 0 100 64" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {shapes[motif]}
  </svg>;
}
