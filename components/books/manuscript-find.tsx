"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { findManuscriptMatches, manuscriptRangeMap } from "@/lib/books/manuscript-search";
import { Icon } from "./icons";
import type { Chapter } from "@/lib/books/model";
import styles from "./workspace.module.css";

type HighlightRegistry = { get(name: string): unknown; set(name: string, highlight: unknown): unknown; delete(name: string): boolean };
type HighlightAPI = { CSS?: { highlights?: HighlightRegistry }; Highlight?: new (...ranges: Range[]) => unknown };

function revealRange(range: Range) {
  const rect = range.getClientRects()[0] ?? range.getBoundingClientRect();
  if (!rect.width && !rect.height) return;
  let parent = range.startContainer.parentElement;
  while (parent && parent !== document.body && parent !== document.documentElement) {
    const overflow = getComputedStyle(parent).overflowY;
    if (/(auto|scroll|overlay)/.test(overflow) && parent.scrollHeight > parent.clientHeight + 1) {
      const viewport = parent.getBoundingClientRect();
      parent.scrollBy({ top: rect.top - viewport.top - parent.clientHeight * .45, behavior: "instant" });
      return;
    }
    parent = parent.parentElement;
  }
  window.scrollBy({ top: rect.top - window.innerHeight * .45, behavior: "instant" });
}

export function ManuscriptFind({ body, children, actions, textStyles, mode = "reading", variant = "manuscript" }: {
  body: string; children: ReactNode; actions?: ReactNode; textStyles?: Chapter["textStyles"];
  mode?: "reading" | "editing"; variant?: "manuscript" | "preview";
}) {
  const root = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const matches = useMemo(() => findManuscriptMatches(body, query), [body, query]);
  const active = matches.length ? Math.min(index, matches.length - 1) : 0;
  const lastJump = useRef("");
  const names = variant === "preview" ? ["inkfox-preview-find", "inkfox-preview-active"] : ["inkfox-find", "inkfox-find-active"];

  function navigate(delta: number) {
    if (matches.length) setIndex((active + delta + matches.length) % matches.length);
  }

  useEffect(() => {
    const node = root.current, toolbar = bar.current;
    if (!node || !toolbar) return;
    const header = variant === "preview" ? node.closest("aside")?.querySelector<HTMLElement>(":scope > header") : null;
    function measure() {
      node!.style.setProperty("--find-offset", (header?.offsetHeight ?? 0) + "px");
      node!.style.setProperty("--find-height", toolbar!.offsetHeight + "px");
    }
    const observer = new ResizeObserver(measure);
    observer.observe(toolbar);
    if (header) observer.observe(header);
    measure();
    return () => observer.disconnect();
  }, [variant]);

  useEffect(() => {
    const onFind = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== "f") return;
      const node = root.current;
      if (!node?.getClientRects().length || document.querySelector("dialog[open]")) return;
      if (document.activeElement !== document.body && !node.contains(document.activeElement)) return;
      event.preventDefault();
      input.current?.focus({ preventScroll: true });
      input.current?.select();
    };
    document.addEventListener("keydown", onFind);
    return () => document.removeEventListener("keydown", onFind);
  }, []);

  useEffect(() => {
    const api = window as unknown as HighlightAPI;
    const registry = api.CSS?.highlights, Highlight = api.Highlight;
    const [allName, activeName] = names;
    let allHighlight: unknown, activeHighlight: unknown;
    const frame = requestAnimationFrame(() => {
      const node = content.current;
      if (!node || !matches.length) { lastJump.current = ""; return; }
      const rangeFor = manuscriptRangeMap(node, body);
      const current = rangeFor(matches[active]);
      if (registry && Highlight) {
        // Keep highlights ephemeral; never insert markup into the manuscript editor.
        const others: Range[] = [];
        for (let i = 0; i < Math.min(matches.length, 2000); i++) {
          if (i === active) continue;
          const range = rangeFor(matches[i]);
          if (range) others.push(range);
        }
        allHighlight = new Highlight(...others);
        registry.set(allName, allHighlight);
        if (current) {
          activeHighlight = new Highlight(current);
          registry.set(activeName, activeHighlight);
        }
      }
      const jump = JSON.stringify([query, active, mode]);
      if (current && jump !== lastJump.current && root.current?.getClientRects().length) {
        lastJump.current = jump;
        revealRange(current);
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      if (registry && allHighlight && registry.get(allName) === allHighlight) registry.delete(allName);
      if (registry && activeHighlight && registry.get(activeName) === activeHighlight) registry.delete(activeName);
    };
  // The two registry names are fixed for each variant.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [body, query, matches, active, mode, variant, textStyles]);

  return <div className={styles.manuscriptFind} data-find-variant={variant} ref={root}>
    <div className={styles.findBar} ref={bar}>
      <div className={styles.findControls}>
        <label className={styles.findField}>
          <Icon name="search"/>
          <input ref={input} type="search" aria-label="Find in current chapter" placeholder="Find in chapter…" title="Find in chapter (Ctrl+F / Cmd+F)" maxLength={200} value={query} onChange={event=>{setQuery(event.target.value);setIndex(0);}} onKeyDown={event=>{
            if(event.key==="Enter"){event.preventDefault();navigate(event.shiftKey?-1:1);}
            if(event.key==="Escape"){event.stopPropagation();setQuery("");setIndex(0);}
          }}/>
        </label>
        {query.trim() && <div className={styles.findNavigation}>
          <span role="status" className={styles.findCount}>{matches.length ? (active+1)+" of "+matches.length : "No matches"}</span>
          <button type="button" className={styles.findButton} title="Previous match (Shift+Enter)" aria-label="Previous match" disabled={!matches.length} onClick={()=>navigate(-1)}><Icon name="up"/></button>
          <button type="button" className={styles.findButton} title="Next match (Enter)" aria-label="Next match" disabled={!matches.length} onClick={()=>navigate(1)}><Icon name="down"/></button>
          <button type="button" className={styles.findButton} title="Clear search" aria-label="Clear search" onClick={()=>{setQuery("");setIndex(0);input.current?.focus({preventScroll:true});}}><Icon name="close"/></button>
        </div>}
      </div>
      {actions && <div className={styles.findActions}>{actions}</div>}
    </div>
    <div ref={content} className={styles.findContent}>{children}</div>
  </div>;
}
