import type { ChapterArt } from "@/lib/books/model";
import type { ReactNode } from "react";

export const motifNames: Record<ChapterArt["motif"], string> = {
  none: "No artwork", crescent: "Moonlit crescent", dragon: "Dragon sigil", vines: "Wild ivy", crystal: "Crystal light",
  gate: "Moon gate", rose: "Wild rose", mountains: "Alpine dusk", stars: "Constellation", sword: "Oathkeeper",
};

// Original, scalable chapter ornaments. A shared canvas and restrained stroke
// keep the collection consistent in the chooser, on paper and when printed.
const shapes: Record<Exclude<ChapterArt["motif"], "none">, ReactNode> = {
  crescent: <>
    <path d="M89 11a27 27 0 1 0 18 44A25 25 0 0 1 89 11Z" fill="currentColor" fillOpacity=".07"/>
    <path d="M78 17a22 22 0 0 0-10 36m4-33a23 23 0 0 0-8 24" strokeWidth=".65"/>
    <path d="M32 62c21 9 40 8 58-4M39 64c-3-8-1-13 5-17 2 8 0 13-5 17Zm12 2c0-9 4-14 11-15-1 8-5 13-11 15Zm13-1c4-8 9-10 16-8-4 6-9 9-16 8Z"/>
    <path d="m112 18 1.8 5.2 5.2 1.8-5.2 1.8-1.8 5.2-1.8-5.2-5.2-1.8 5.2-1.8Z" fill="currentColor" stroke="none"/>
    <circle cx="103" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="123" cy="39" r=".9" fill="currentColor" stroke="none"/>
    <path d="M25 38h13m84 17h13" strokeWidth=".65"/>
  </>,
  dragon: <>
    <path d="M76 43C65 26 51 15 26 16c10 6 18 13 22 23 9-3 16 0 22 10M84 43c11-17 25-28 50-27-10 6-18 13-22 23-9-3-16 0-22 10" fill="currentColor" fillOpacity=".055"/>
    <path d="M28 17c19 7 31 18 42 32M44 22l4 17m10-10 1 10M132 17c-19 7-31 18-42 32m26-27-4 17m-10-10-1 10" strokeWidth=".85"/>
    <path d="M74 48c-3-8-1-14 5-19l-1-8 6 4 6-3-2 7 5 4-7 3c-4 5-3 9 1 14 4 6 3 12-3 16-6 4-15 1-17-4-2-4 2-8 6-6m4-7c5 6 6 11 2 15"/>
    <path d="m77 36-4 1m3 5-5 2m13-17h1"/>
    <path d="M37 61c8 4 16 5 24 4m38 0c8 1 16-1 24-4" strokeWidth=".7"/>
    <path d="m80 7 2 4-2 4-2-4Z" fill="currentColor" stroke="none"/>
  </>,
  vines: <>
    <path d="M18 50c24 14 45 10 62-12 17 22 38 26 62 12M26 55c20-2 32-12 39-31m69 31c-20-2-32-12-39-31"/>
    <path d="M34 55c-8-1-12-6-13-13 8 0 13 4 13 13Zm13-5c-9-4-11-10-10-17 8 2 12 8 10 17Zm11-12c-5-6-5-13-1-19 6 5 6 12 1 19Zm3-5c5-8 11-10 17-7-3 7-9 9-17 7ZM126 55c8-1 12-6 13-13-8 0-13 4-13 13Zm-13-5c9-4 11-10 10-17-8 2-12 8-10 17Zm-11-12c5-6 5-13 1-19-6 5-6 12-1 19Zm-3-5c-5-8-11-10-17-7 3 7 9 9 17 7Z" fill="currentColor" fillOpacity=".045"/>
    <path d="M43 59c-2 7-8 10-15 8 3-6 8-9 15-8Zm17-7c1 8-3 13-10 15-1-8 2-13 10-15Zm57 7c2 7 8 10 15 8-3-6-8-9-15-8Zm-17-7c-1 8 3 13 10 15 1-8-2-13-10-15Z"/>
    <path d="m80 49 3 6-3 6-3-6Z" fill="currentColor" stroke="none"/><path d="M80 14v14" strokeWidth=".7"/>
  </>,
  crystal: <>
    <path d="m79 10 15 18-7 33-17 5-9-34Z" fill="currentColor" fillOpacity=".04"/>
    <path d="m79 10-4 24 12 27m7-33-19 6-14-2m14 2-5 32m24-38-7 6"/>
    <path d="m46 32 14 7 5 25-15-4-12-17Zm62-6 13 13-12 24-17 3 8-27Z"/>
    <path d="m46 32 7 14 7-7M38 43l15 3 12 18m-12-18-3 14m58-34-1 20 14-7m-14 7 2 17m-9-24 7 7-15 20" strokeWidth=".8"/>
    <path d="M29 66c30 6 72 6 102-1" strokeWidth=".65"/>
    <path d="m47 12 1.4 4.6L53 18l-4.6 1.4L47 24l-1.4-4.6L41 18l4.6-1.4Z" fill="currentColor" stroke="none"/>
    <circle cx="126" cy="21" r="1" fill="currentColor" stroke="none"/>
  </>,
  gate: <>
    <path d="M51 65V34C51 19 66 10 80 7c14 3 29 12 29 27v31M58 65V35c0-12 11-20 22-24 11 4 22 12 22 24v30"/>
    <path d="M65 64V36c0-9 7-15 15-19 8 4 15 10 15 19v28M44 65h72m-65-7h7m-7-13h7m-6-14 7 2m-1-15 5 4m39 36h7m-7-13h7m-8-12 7-2m-12-9 5-4M80 8v8" strokeWidth=".85"/>
    <path d="M83 29a9 9 0 1 0 5 16A9 9 0 0 1 83 29Z" fill="currentColor" fillOpacity=".08"/>
    <path d="M70 58h20m-24 4h28M37 66c2-7 0-14-5-20m2 9c-7-3-9-8-7-13 6 2 9 6 7 13m89 11c-2-7 0-14 5-20m-2 9c7-3 9-8 7-13-6 2-9 6-7 13"/>
    <circle cx="80" cy="53" r=".9" fill="currentColor" stroke="none"/>
  </>,
  rose: <>
    <path d="M79 43c-13 1-22-7-19-16-3-7 3-13 10-13 4-7 15-7 20-1 9-2 16 6 12 14 4 8-6 17-17 16Z"/>
    <path d="M70 14c-2 8 2 13 10 16-1-9 3-14 10-17m-30 14c5-4 11-3 16 3-8 1-10 6-6 10m32-13c-6-4-12-2-18 4 8 0 12 4 10 8M80 30c-4-5-4-9 0-11 5 0 8 5 4 12l-4 6-4-7m-7 10c6-3 13-4 21 1" strokeWidth=".95"/>
    <path d="M80 43c3 9 2 18-2 26m2-18c-10-10-19-10-25-6 8 9 16 12 25 6m0 10c11-11 21-11 28-7-9 9-18 12-28 7" fill="currentColor" fillOpacity=".04"/>
    <path d="M59 46c6 1 12 4 21 5m3 9c7-3 14-5 20-5M31 59c8 5 15 7 23 6m55 0c8 1 15-1 22-6" strokeWidth=".7"/>
    <path d="M34 60c-4-6-4-11-1-15 5 4 5 9 1 15m92 1c5-6 5-11 2-15-5 4-6 10-2 15"/>
  </>,
  mountains: <>
    <path d="m18 58 30-29 18 14L86 16l28 36 12-11 19 17"/>
    <path d="m48 29-7 19 10-5 15 11M86 16 75 45l11-7 13 14-13-36m40 25-4 13 7-5 9 9" strokeWidth=".9"/>
    <path d="M19 61c26-6 40 7 62 3 24-4 42-4 60 0M37 68c24-4 41 3 65 0m10-1 12 1" strokeWidth=".75"/>
    <path d="M110 22a8 8 0 1 0-13-9" strokeWidth=".9"/>
    <path d="M26 24h12m-3-3h12m82 8h10" strokeWidth=".65"/>
    <path d="m62 11 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z" fill="currentColor" stroke="none"/>
  </>,
  stars: <>
    <path d="m80 17 4 17 16 6-16 5-4 18-4-18-16-5 16-6Z" fill="currentColor" fillOpacity=".07"/>
    <path d="M80 22v35M65 40h30" strokeWidth=".65"/>
    <path d="M55 54c-18-3-25-10-20-16 8-11 42-18 72-14 23 3 30 10 21 18-7 6-16 9-29 12M55 20c16-12 40-11 52 3m3 32c-15 13-36 14-51 6" strokeWidth=".75"/>
    <path d="m45 28 1.4 4.6L51 34l-4.6 1.4L45 40l-1.4-4.6L39 34l4.6-1.4Zm70 17 1.4 4.6L121 51l-4.6 1.4L115 57l-1.4-4.6L109 51l4.6-1.4Z" fill="currentColor" stroke="none"/>
    <circle cx="57" cy="59" r="1.7" fill="currentColor" stroke="none"/><circle cx="111" cy="25" r="1.5" fill="currentColor" stroke="none"/>
    <circle cx="27" cy="52" r=".8" fill="currentColor" stroke="none"/><circle cx="133" cy="18" r=".8" fill="currentColor" stroke="none"/>
  </>,
  sword: <>
    <path d="m80 8 5 10-2 31h-6l-2-31Z" fill="currentColor" fillOpacity=".045"/>
    <path d="M80 16v31m-15 2c10 4 20 4 30 0l-3 6c-8-2-16-2-24 0Zm13 6v10m4-10v10m-6 0h8l-1 5h-6Z"/>
    <path d="M71 66C50 63 38 47 39 28m50 38c21-3 33-19 32-38"/>
    <path d="M44 46c-9-4-13-11-11-19 8 4 12 11 11 19m8 10c-10 0-16-4-18-11 9 0 15 4 18 11m11 7c-10 4-18 2-22-4 9-3 16-2 22 4M116 46c9-4 13-11 11-19-8 4-12 11-11 19m-8 10c10 0 16-4 18-11-9 0-15 4-18 11m-11 7c10 4 18 2 22-4-9-3-16-2-22 4" strokeWidth=".9"/>
    <path d="M56 19h6m-3-3v6m39-3h6m-3-3v6" strokeWidth=".75"/>
  </>,
};

export function BookOrnament({ motif, className }: { motif: ChapterArt["motif"]; className?: string }) {
  if (motif === "none") return null;
  return <svg className={className} viewBox="0 0 160 80" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {shapes[motif]}
  </svg>;
}
