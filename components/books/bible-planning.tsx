"use client";
import { useState } from "react";
import { sectionLabel, makeEntry, type Book, type Chapter, type Series } from "@/lib/books/model";
import s from "./bible-planning.module.css";
export const revisionOptions = [["","Not assessed"],["finalized","Finalized"],["redo","Remove or redo"],["work","Needs work"],["good","Good, not finalized"]] as const;
export function RevisionSelect({chapter,onChange}:{chapter:Chapter;onChange:(chapter:Chapter)=>void}) {
 return <select aria-label="Chapter revision status" value={chapter.revisionStatus??""} onChange={e=>onChange({...chapter,revisionStatus:(e.target.value||undefined) as Chapter["revisionStatus"]})}>{revisionOptions.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>;
}
export function RevisionGrid({book,onChange}:{book:Book;onChange:(book:Book)=>void}) {
 return <section className={s.card}><h3>Chapter revision progress</h3><div className={s.legend}>{revisionOptions.map(([v,l])=><span key={v} data-status={v}>{l}</span>)}</div><div className={s.blocks}>{book.chapters.map((c,i)=><div key={c.id} data-status={c.revisionStatus??""}><strong>{sectionLabel(book.chapters,i)}</strong><small>{c.title}</small><RevisionSelect chapter={c} onChange={next=>onChange({...book,chapters:book.chapters.map(x=>x.id===c.id?next:x)})}/></div>)}</div></section>;
}
type Props={book:Book;series:Series|null;onBookChange:(book:Book)=>void;onSeriesChange:(series:Series)=>void;onOpenChapter?:(id:string)=>void};
export function PlotPlanning({book,series,onBookChange}:Props){
 const [mode,setMode]=useState<"grid"|"chapter">("grid");
 const [selected,setSelected]=useState(book.chapters[0]?.id??"");
 const [cell,setCell]=useState<{chapter:string;thread:string}|null>(null);
 const [draft,setDraft]=useState("");
 const threads=[...book.entries,...(series?.entries??[])].filter(x=>x.kind==="plot");
 const chapter=book.chapters.find(x=>x.id===selected)??book.chapters[0];
 function beat(c:Chapter,t:typeof threads[number]){
  if(c.plotBeats && Object.prototype.hasOwnProperty.call(c.plotBeats,t.id))return c.plotBeats[t.id];
  const appearances=(t.fields["Chapter appearances"]??"").split(",").map(x=>x.trim().toLowerCase());
  const label=sectionLabel(book.chapters,book.chapters.indexOf(c)).toLowerCase();
  return t.fields.chapterId===c.id||appearances.includes(label)||appearances.includes(c.title.toLowerCase())?t.summary:"";
 }
 function open(c:Chapter,t:typeof threads[number]){setDraft(beat(c,t));setCell({chapter:c.id,thread:t.id});}
 function save(){if(!cell)return;onBookChange({...book,chapters:book.chapters.map(c=>c.id===cell.chapter?{...c,plotBeats:{...c.plotBeats,[cell.thread]:draft}}:c)});setCell(null);}
 return <section className={s.page}><header><h2>Plot</h2><p>Follow each story thread across chapters, or focus on one chapter at a time.</p></header><div className={s.tabs}><button aria-pressed={mode==="grid"} onClick={()=>setMode("grid")}>Plot grid</button><button aria-pressed={mode==="chapter"} onClick={()=>setMode("chapter")}>By chapter</button><button onClick={()=>{const title=window.prompt("Plot thread name");if(title?.trim())onBookChange({...book,entries:[...book.entries,{...makeEntry("plot"),title:title.trim().slice(0,180)}]});}}>+ Plot thread</button></div>
 {!threads.length&&<p>No plot threads yet. Add one to begin.</p>}
 {mode==="grid"?<div className={s.matrix}><table><thead><tr><th>Plot thread</th>{book.chapters.map((c,i)=><th key={c.id}>{sectionLabel(book.chapters,i)}</th>)}</tr></thead><tbody>{threads.map(t=><tr key={t.id}><th>{t.title||"Untitled thread"}</th>{book.chapters.map(c=><td key={c.id}><button data-filled={!!beat(c,t)} onClick={()=>open(c,t)}>{beat(c,t).slice(0,100)||"+ Add beat"}{beat(c,t).length>100?"…":""}</button></td>)}</tr>)}</tbody></table></div>:<><select aria-label="Select chapter" value={chapter?.id??""} onChange={e=>setSelected(e.target.value)}>{book.chapters.map((c,i)=><option key={c.id} value={c.id}>{sectionLabel(book.chapters,i)} · {c.title}</option>)}</select>{chapter&&threads.map(t=><article className={s.card} key={t.id}><h3>{t.title}</h3><p>{beat(chapter,t)||"No beat recorded."}</p><button onClick={()=>open(chapter,t)}>Edit beat</button></article>)}</>}
 {cell&&<div className={s.overlay} onKeyDown={e=>{if(e.key==="Escape")setCell(null)}}><section role="dialog" aria-modal="true" aria-label="Plot beat" className={s.dialog}><h3>{threads.find(t=>t.id===cell.thread)?.title}</h3><p>{book.chapters.find(c=>c.id===cell.chapter)?.title}</p><textarea autoFocus rows={9} maxLength={8000} value={draft} onChange={e=>setDraft(e.target.value)}/><div className={s.tabs}><button onClick={()=>setCell(null)}>Cancel</button><button onClick={save}>Save beat</button></div></section></div>}</section>;
}
export function StructurePlanning({book,onBookChange,onOpenChapter}:Props){
 const [selected,setSelected]=useState(book.chapters[0]?.id??"");
 const c=book.chapters.find(x=>x.id===selected)??book.chapters[0];
 function update(next:Chapter){onBookChange({...book,chapters:book.chapters.map(x=>x.id===next.id?next:x)});}
 return <section className={s.page}><header><h2>Structure</h2><p>Full outline, chapter synopsis and existing scene breakdown.</p></header><div className={s.structure}><nav>{book.chapters.map((x,i)=><button key={x.id} aria-pressed={x.id===c?.id} onClick={()=>setSelected(x.id)}>{sectionLabel(book.chapters,i)}<small>{x.title}</small></button>)}</nav>{c&&<div className={s.page}><article className={s.card}><h3>{c.title}</h3><label>Chapter synopsis<textarea rows={7} maxLength={32000} value={c.summary} onChange={e=>update({...c,summary:e.target.value})}/></label>{c.storyboard?.synopsis&&<p>{c.storyboard.synopsis}</p>}<p>{[c.date,c.time,c.weather].filter(Boolean).join(" · ")}</p><button onClick={()=>onOpenChapter?.(c.id)}>Open chapter plan</button></article><article className={s.card}><h3>Scene breakdown</h3>{c.storyboard?.scenes.length?c.storyboard.scenes.map((scene,i)=><details key={scene.id}><summary>{i+1}. {scene.title}</summary><p>{scene.summary}</p><small>{[scene.setting,scene.cast,scene.role].filter(Boolean).join(" · ")}</small></details>):<p>No saved scenes yet. Use Chapter Unfolding to develop scenes.</p>}</article></div>}</div></section>;
}
export function HistoryPlanning({book,series,onBookChange,onSeriesChange}:Props){
 return <section className={s.page}><header><h2>History</h2><p>Keep established lore separate from working ideas and unanswered questions.</p></header>{series&&<article className={s.card}><h3>Series history</h3><textarea rows={14} maxLength={32000} value={series.historyNotes??""} placeholder="Confirmed history, working ideas, contradictions and open questions…" onChange={e=>onSeriesChange({...series,historyNotes:e.target.value})}/></article>}<article className={s.card}><h3>Book history</h3><textarea rows={14} maxLength={32000} value={book.historyNotes??""} placeholder="Historical events and continuity relevant to this book…" onChange={e=>onBookChange({...book,historyNotes:e.target.value})}/></article>{[...book.entries,...(series?.entries??[])].filter(x=>x.kind==="timeline"||x.fields.history||x.kind==="magic").map(x=><details className={s.card} key={x.id}><summary>{x.title}</summary><p>{x.summary}</p>{x.fields.history&&<p>{x.fields.history}</p>}</details>)}</section>;
}
