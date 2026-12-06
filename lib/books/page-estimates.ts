export function estimateFinalPages(currentPages: number, writtenWords: number, writtenChapters: number, plannedChapters: number, targetWords?: number): number | null {
  if (currentPages <= 0 || writtenWords <= 0 || writtenChapters <= 0) return null;
  if (targetWords && Number.isFinite(targetWords) && targetWords > 0) {
    return Math.max(1, Math.ceil(currentPages * targetWords / writtenWords));
  }
  return Math.ceil(currentPages * Math.max(writtenChapters, plannedChapters) / writtenChapters);
}
