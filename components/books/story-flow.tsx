"use client";

import { useMemo, useState } from "react";
import { sectionLabel, storyReviewStatuses, storyVisuals, wordCount, type Book, type Chapter, type StoryBoard, type StoryScene, type Series, type StoryReviewStatus, type StoryVisual } from "@/lib/books/model";
import { boardFor, concise, groupStory, lookupStoryNames, newScene, reviewInfo, reviewNames, suggestedBeats, visualNames } from "@/lib/books/story-flow";
import { revisionItems } from "@/lib/books/revision-notes";
import { Icon } from "./icons";
import { ScenicArt } from "./story-scenery";
import { ReadableText, type ChapterMode } from "./editorial-workspace";
import s from "./story-flow.module.css";

const statusNames = {outline:"Outline",draft:"Draft",revision:"In revision",finished:"Finished"} as const;
const sourceNames = {outline:"Proposed outline",draft:"Draft-based plan",author:"Author storyboard"} as const;

function Search({value,onChange,placeholder}: {value:string;onChange:(s:string)=>void;placeholder:string}) {
  return <label className={s.search}><Icon name="search"/><input type="search" value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder}/></label>;
}
function ReviewTag({review}: {review:StoryReviewStatus}) {
  return <span className={s.reviewTag} data-review={review}>{review==="works"&&<Icon name="check"/>}{reviewNames[review]}</span>;
}
function Status({chapter}: {chapter:Chapter}) {
  return <span className={s.status} data-status={chapter.status}>{statusNames[chapter.status]}</span>;
}
function ArtFields({visual,imageId,images,onChange}: {visual:StoryVisual;imageId:string|null;images:Book["images"];onChange:(change:{visual?:StoryVisual;imageId?:string|null})=>void}) {
  return <div className={s.fields}>
    <label>Illustration<select value={visual} onChange={e=>onChange({visual:e.target.value as StoryVisual})}>{storyVisuals.map(value=><option key={value} value={value}>{visualNames[value]}</option>)}</select></label>
    <label>Private reference image<select value={imageId??""} onChange={e=>onChange({imageId:e.target.value||null})}><option value="">Use illustrated scenery</option>{imageId&&!images.some(image=>image.id===imageId)&&<option value={imageId}>Unavailable reference</option>}{images.map(image=><option key={image.id} value={image.id}>{image.title||"Untitled image"}</option>)}</select></label>
  </div>;
}
function ReviewField({value,onChange}: {value:StoryReviewStatus;onChange:(value:StoryReviewStatus)=>void}) {
  return <select aria-label="Editorial assessment" className={s.select} value={value} onChange={event=>onChange(event.target.value as StoryReviewStatus)}>{storyReviewStatuses.map(status=><option key={status} value={status}>{reviewNames[status]}</option>)}</select>;
}

type Row = { chapter:Chapter;position:number;label:string;board:StoryBoard;location:string;pov:string;stats:ReturnType<typeof reviewInfo>;threads:string[] };
function rowsFor(book:Book,series:Series|null):Row[] {
  const names=lookupStoryNames(book,series?.entries);
  return book.chapters.map((chapter,position)=>{
    const board=boardFor(chapter),stats=reviewInfo(chapter);
    return {chapter,position,label:sectionLabel(book.chapters,position),board,location:names.get(chapter.locationId??"")??"",pov:board.pov||names.get(chapter.povId??"")||"",stats,threads:stats.sections.filter(x=>x.kind==="note").map(x=>x.title)};
  });
}

export function StoryFlow({book,series,onOpen,onChapterChange}: {book:Book;series:Series|null;onOpen:(id:string)=>void;onChapterChange:(chapter:Chapter)=>void}) {
  const [mode,setMode]=useState<"map"|"timeline"|"list">("map");
  const [filter,setFilter]=useState<"all"|"written"|"outline"|"review"|"decision">("all");
  const [query,setQuery]=useState("");
  const [part,setPart]=useState("");
  const [thread,setThread]=useState("");
  const rows=useMemo(()=>rowsFor(book,series),[book,series]);
  const groups=useMemo(()=>groupStory(rows),[rows]);
  const parts=Array.from(new Set(groups.map(g=>g.label)));
  const threads=Array.from(new Set(rows.flatMap(row=>row.threads))).sort((a,b)=>a.localeCompare(b));
  const written=rows.filter(row=>row.chapter.body.trim()).length;
  const decisions=rows.filter(row=>row.stats.decisions.length>0).length;
  const pending=rows.filter(row=>row.board.review==="revise"||row.board.review==="consider").length;
  const sceneCount=rows.reduce((total,row)=>total+row.board.scenes.length,0);
  const q=query.trim().toLocaleLowerCase();
  const visible=(row:Row)=>{
    if(filter==="written"&&!row.chapter.body.trim())return false;
    if(filter==="outline"&&row.chapter.body.trim())return false;
    if(filter==="review"&&!(row.board.review==="revise"||row.board.review==="consider"||row.stats.notes>row.stats.reviewed))return false;
    if(filter==="decision"&&!row.stats.decisions.length)return false;
    if(thread&&!row.threads.includes(thread))return false;
    return !q||[row.chapter.title,row.label,row.chapter.date,row.location,row.pov,row.board.headline,row.board.synopsis,row.board.tone,row.board.movement,...row.threads,...row.board.scenes.map(scene=>scene.title+" "+scene.summary)].some(value=>value.toLowerCase().includes(q));
  };
  const shown=groups.filter(g=>!part||g.label===part).map(g=>({...g,rows:g.rows.filter(visible)})).filter(g=>g.rows.length);
  const visibleCount=shown.reduce((total,g)=>total+g.rows.length,0);
  return <section className={s.flow} aria-label="Story Flow">
    <header className={s.hero}><ScenicArt className={s.heroArt} visual="castle"/><div className={s.heroShade}/><div className={s.heroText}><span className={s.eyebrow}>The novel, unfolding</span><h1>Story Flow</h1><p>Follow {book.title||"your story"} from its first promise to its final consequence.</p><div className={s.heroRule}><i/>✦<i/></div></div></header>
    <div className={s.metrics}>
      <button type="button" aria-pressed={filter==="all"} onClick={()=>setFilter("all")}><span>Story sections</span><strong>{rows.length}</strong><small>{sceneCount} saved story beats</small></button>
      <button type="button" aria-pressed={filter==="written"} onClick={()=>setFilter("written")}><span>Written sections</span><strong>{written}<small> / {rows.length}</small></strong><div className={s.progress}><i style={{width:(rows.length?written/rows.length*100:0)+"%"}}/></div></button>
      <button type="button" aria-pressed={filter==="review"} onClick={()=>setFilter("review")}><span>Marked for review</span><strong>{pending}</strong><small>Plus outstanding revision notes</small></button>
      <button type="button" aria-pressed={filter==="decision"} onClick={()=>setFilter("decision")}><span>Decision chapters</span><strong>{decisions}</strong><small>Author direction needed</small></button>
    </div>
    <div className={s.toolbar}>
      <nav className={s.segments} aria-label="Story display">{([["map","Visual map","grid"],["timeline","Timeline","calendar"],["list","List","file"]] as const).map(([key,label,icon])=><button key={key} type="button" aria-pressed={mode===key} onClick={()=>setMode(key)}><Icon name={icon}/>{label}</button>)}</nav>
      <Search value={query} onChange={setQuery} placeholder="Find a chapter or story beat…"/>
      <div className={s.filters}><select aria-label="Filter chapters" value={filter} onChange={e=>setFilter(e.target.value as typeof filter)}><option value="all">All chapters</option><option value="written">Written</option><option value="outline">Outline only</option><option value="review">Needs review</option><option value="decision">Open decisions</option></select><select aria-label="Story sequence" value={part} onChange={e=>setPart(e.target.value)}><option value="">All story sections</option>{parts.map(value=><option key={value} value={value}>{value}</option>)}</select><select aria-label="Follow a plot thread" value={thread} onChange={e=>setThread(e.target.value)}><option value="">All plot threads</option>{threads.map(value=><option key={value} value={value}>{value}</option>)}</select></div>
    </div>
    <div className={s.results}><span>{visibleCount} of {rows.length} sections · reading order</span><span>Illustrations are atmospheric references; chapter plans are not final canon.</span>{(query||part||thread||filter!=="all")&&<button type="button" className={s.textButton} onClick={()=>{setQuery("");setPart("");setThread("");setFilter("all");}}>Clear filters</button>}</div>
    {shown.map((group,index)=><section className={s.sequence} key={group.label+"/"+index}><div className={s.sequenceHead}><span className={s.partMark}><Icon name="route"/></span><div><span className={s.eyebrow}>Story section</span><h2>{group.label}</h2></div><span className={s.sequenceCount}>{group.rows.length} section{group.rows.length===1?"":"s"}</span></div>
      <div className={s.chapterGrid} data-mode={mode}>{group.rows.map(row=><article key={row.chapter.id} className={s.chapterCard}>
        <button type="button" className={s.openCard} onClick={()=>onOpen(row.chapter.id)} aria-label={"Unfold "+(row.chapter.title||row.label)}>
          <ScenicArt visual={row.board.visual} context={row.location+" "+row.board.headline+" "+row.board.synopsis} imageId={row.board.imageId} images={book.images}/>
          <div className={s.cardBody}><div className={s.cardKicker}><span>{row.chapter.title||row.label}</span><Status chapter={row.chapter}/></div><h3>{row.board.headline||row.chapter.title||row.label}</h3><p>{row.board.synopsis||concise(row.chapter.summary,260)||"No chapter plan yet."}</p>
            <div className={s.metadata}><span><Icon name="people"/>{row.pov||"POV not set"}</span><span><Icon name="pin"/>{row.location||"Setting not set"}</span>{row.chapter.date&&<span><Icon name="calendar"/>{row.chapter.date}</span>}{row.board.tone&&<span><Icon name="spark"/>{row.board.tone}</span>}</div>
          </div>
        </button>
        <footer className={s.cardFoot}><ReviewTag review={row.board.review}/>{row.stats.decisions.length>0&&<span className={s.decisionCount}>{row.stats.decisions.length} to decide</span>}<span className={s.beatCount}>{row.board.scenes.length} beats</span><button type="button" className={s.arrowButton} aria-label={"Open "+row.label} onClick={()=>onOpen(row.chapter.id)}><Icon name="arrow"/></button></footer>
        <details className={s.quickReview}><summary>Editorial status <Icon name="down"/></summary><ReviewField value={row.board.review} onChange={review=>onChapterChange({...row.chapter,storyboard:{...row.board,review}})}/></details>
      </article>)}</div></section>)}
    {!shown.length&&<div className={s.empty}>No chapters match this view. Clear the search or filters.</div>}
  </section>;
}

function TextField({label,value,onChange,multi=false,max=180,placeholder}: {label:string;value:string;onChange:(value:string)=>void;multi?:boolean;max?:number;placeholder?:string}) {
  return <label className={multi?s.wide:undefined}>{label}{multi?<textarea rows={3} maxLength={max} value={value} placeholder={placeholder} onChange={e=>onChange(e.target.value)}/>:<input value={value} maxLength={max} placeholder={placeholder} onChange={e=>onChange(e.target.value)}/>}</label>;
}
function NoteEditor({title,value,placeholder,onChange}: {title:string;value:string;placeholder:string;onChange:(value:string)=>void}) {
  const [edit,setEdit]=useState(false);
  return <div className={s.sideNote}><div className={s.noteHeader}><h3>{title}</h3><button type="button" className={s.textButton} onClick={()=>setEdit(!edit)}>{edit?"Done":"Edit"}</button></div>{edit?<textarea aria-label={title} value={value} rows={4} maxLength={8000} placeholder={placeholder} onChange={e=>onChange(e.target.value)}/>:<ReadableText value={value} empty={placeholder}/>}</div>;
}
function SceneCard({scene,index,total,book,location,onChange,onMove,onDelete}: {scene:StoryScene;index:number;total:number;book:Book;location:string;onChange:(scene:StoryScene)=>void;onMove:(delta:number)=>void;onDelete:()=>void}) {
  const [edit,setEdit]=useState(!scene.title.trim());
  const patch=(changes:Partial<StoryScene>)=>onChange({...scene,...changes});
  return <article className={s.sceneCard}>
    <span className={s.sceneNumber}>{String(index+1).padStart(2,"0")}</span>
    <div className={s.sceneMain}><ScenicArt visual={scene.visual} context={scene.setting+" "+location+" "+scene.title+" "+scene.summary} imageId={scene.imageId} images={book.images}/>
      <div className={s.sceneBody}><div className={s.sceneTop}><div><span className={s.eyebrow}>{scene.role||"Story beat"}</span><h3>{scene.title||"Untitled beat"}</h3></div><ReviewTag review={scene.review}/></div><p>{scene.summary||"Add what happens in this beat."}</p>
      <div className={s.metadata}>{scene.cast&&<span><Icon name="people"/>{scene.cast}</span>}{(scene.setting||location)&&<span><Icon name="pin"/>{scene.setting||location}</span>}{scene.emotion&&<span><Icon name="spark"/>{scene.emotion}</span>}</div>
      {scene.revision&&<p className={s.sceneRevision}><strong>Revision:</strong> {scene.revision}</p>}
      <div className={s.sceneActions}><button type="button" onClick={()=>setEdit(!edit)} className={s.textButton}><Icon name="pen"/>{edit?"Close editor":"Edit beat"}</button><button type="button" className={s.arrowButton} title="Move earlier" aria-label={"Move beat "+(index+1)+" earlier"} disabled={index===0} onClick={()=>onMove(-1)}><Icon name="up"/></button><button type="button" className={s.arrowButton} title="Move later" aria-label={"Move beat "+(index+1)+" later"} disabled={index===total-1} onClick={()=>onMove(1)}><Icon name="down"/></button></div>
      </div>
    </div>
    {edit&&<div className={s.sceneEditor}><div className={s.fields}>
      <TextField label="Beat title" value={scene.title} onChange={title=>patch({title})}/>
      <TextField label="Scene role" value={scene.role} onChange={role=>patch({role})} placeholder="Setup, turn, consequence…"/>
      <TextField label="What happens" value={scene.summary} onChange={summary=>patch({summary})} multi max={4000}/>
      <TextField label="Setting" value={scene.setting} onChange={setting=>patch({setting})}/>
      <TextField label="Characters" value={scene.cast} onChange={cast=>patch({cast})} max={300}/>
      <TextField label="Emotional shift" value={scene.emotion} onChange={emotion=>patch({emotion})} placeholder="Unease → trust"/>
      <label>Editorial assessment<ReviewField value={scene.review} onChange={review=>patch({review})}/></label>
      <TextField label="Scene revision note" value={scene.revision} onChange={revision=>patch({revision})} multi max={4000}/>
    </div><ArtFields visual={scene.visual} imageId={scene.imageId} images={book.images} onChange={patch}/><div className={s.sceneActions}><button type="button" className={s.danger} onClick={()=>{if(window.confirm("Remove this storyboard beat? The manuscript is not affected."))onDelete();}}><Icon name="trash"/> Remove beat</button><button type="button" className={s.primary} onClick={()=>setEdit(false)}>Done</button></div></div>}
  </article>;
}
function ReviewSidebar({chapter,board,onChange,onOpen}: {chapter:Chapter;board:StoryBoard;onChange:(chapter:Chapter)=>void;onOpen:(id:string,mode:ChapterMode)=>void}) {
  const [tab,setTab]=useState<"overview"|"notes"|"compare">("overview");
  const stats=reviewInfo(chapter);
  const reviewed=new Set(chapter.reviewedChanges??[]);
  const topics=stats.sections.filter(section=>section.kind==="note");
  const patch=(changes:Partial<StoryBoard>)=>onChange({...chapter,storyboard:{...board,...changes}});
  function toggle(key:string){const valid=new Set(topics.map(t=>t.reviewKey));const next=new Set([...reviewed].filter(x=>valid.has(x)));if(next.has(key))next.delete(key);else next.add(key);onChange({...chapter,reviewedChanges:[...next]});}
  return <aside className={s.reviewPanel} aria-label="Chapter revisions"><div className={s.reviewHead}><Icon name="note"/><div><span className={s.eyebrow}>Revision desk</span><h2>What changes?</h2></div></div>
    <nav className={s.segments} aria-label="Revision view">{([["overview","At a glance"],["notes","Source notes"],["compare","Compare"]] as const).map(([key,label])=><button type="button" key={key} aria-pressed={tab===key} onClick={()=>setTab(key)}>{label}</button>)}</nav>
    {tab==="overview"&&<>
      <div className={s.reviewDecision}><span className={s.eyebrow}>Your assessment</span><ReviewField value={board.review} onChange={review=>patch({review})}/><p>Mark your own editorial judgment; this does not change chapter status or canon.</p></div>
      {stats.decisions.length>0&&<section className={s.decisionBox}><h3><Icon name="eye"/> Needs author decision</h3>{stats.decisions.map((text,i)=><details key={i}><summary>{concise(text.split(":")[0],95)||"Decision "+(i+1)}</summary><p>{text}</p></details>)}</section>}
      <NoteEditor title="What works" value={board.whatWorks} placeholder="Record the parts you want to keep." onChange={whatWorks=>patch({whatWorks})}/>
      <NoteEditor title="What to change" value={board.whatChanges} placeholder="Record scene or pacing changes as you review." onChange={whatChanges=>patch({whatChanges})}/>
      <section className={s.checklist}><h3>Revision to-do</h3><div className={s.checkProgress}><span>{stats.reviewed} of {stats.notes} source topics reviewed</span><div className={s.progress}><i style={{width:(stats.notes?stats.reviewed/stats.notes*100:0)+"%"}}/></div></div>
      {topics.length?topics.map(topic=><label key={topic.id} className={s.checkRow}><input type="checkbox" checked={reviewed.has(topic.reviewKey)} onChange={()=>toggle(topic.reviewKey)}/><span>{topic.title}</span></label>):<p className={s.muted}>No source revision topics yet.</p>}</section>
      <NoteEditor title="Optional ideas" value={board.ideas} placeholder="Capture alternatives without committing to them." onChange={ideas=>patch({ideas})}/>
    </>}
    {tab==="notes"&&<div className={s.sourceNotes}><p>Original chapter changes are shown here without rewriting them.</p>{stats.sections.filter(section=>section.kind!=="context").map(section=><details key={section.id}><summary>{section.title}</summary>{revisionItems(section.body).map((item,i)=><p key={i}>{item}</p>)}</details>)}{!stats.sections.length&&<p>No source notes yet.</p>}</div>}
    {tab==="compare"&&<div className={s.sourceNotes}><p>The storyboard describes a plan. Compare it to your current draft before editing prose.</p><details open><summary>Saved chapter plan</summary><ReadableText value={chapter.summary} empty="No plan yet."/></details><details><summary>Current manuscript · {wordCount(chapter.body).toLocaleString()} words</summary><ReadableText value={chapter.body} empty="No draft written yet."/></details></div>}
    <button type="button" className={s.secondary} onClick={()=>onOpen(chapter.id,"changes")}><Icon name="note"/> Open full revision workspace</button>
  </aside>;
}

export function ChapterUnfolding({book,chapter,series,onSelect,onBack,onChange,onOpen}: {book:Book;chapter?:Chapter;series:Series|null;onSelect:(id:string)=>void;onBack:()=>void;onChange:(chapter:Chapter)=>void;onOpen:(id:string,mode:ChapterMode)=>void}) {
  const [edit,setEdit]=useState(false);
  const [mode,setMode]=useState<"storyboard"|"beats">("storyboard");
  if(!chapter)return <section className={s.flow}><button className={s.secondary} type="button" onClick={onBack}>Back to Story Flow</button><div className={s.empty}>Add a chapter to begin.</div></section>;
  const board=boardFor(chapter),position=book.chapters.findIndex(c=>c.id===chapter.id);
  const names=lookupStoryNames(book,series?.entries);
  const location=names.get(chapter.locationId??"")??"";
  const pov=board.pov||names.get(chapter.povId??"")||"";
  const patch=(changes:Partial<StoryBoard>)=>onChange({...chapter,storyboard:{...board,...changes}});
  const setScenes=(scenes:StoryScene[])=>patch({scenes});
  function move(index:number,delta:number){const target=index+delta;if(target<0||target>=board.scenes.length)return;const scenes=[...board.scenes];[scenes[index],scenes[target]]=[scenes[target],scenes[index]];setScenes(scenes);}
  return <section className={s.flow} aria-label="Chapter Unfolding">
    <header className={s.detailHero}><ScenicArt visual={board.visual} context={location+" "+board.headline+" "+board.synopsis} imageId={board.imageId} images={book.images} className={s.heroArt}/><div className={s.heroShade}/><div className={s.heroText}><span className={s.eyebrow}>Scene storyboard &amp; revision map</span><h1>Chapter Unfolding</h1><p>{board.part||book.title}</p></div></header>
    <div className={s.detailNav}><button type="button" className={s.secondary} onClick={onBack}><Icon name="back"/> Story Flow</button><div className={s.chapterChooser}><button type="button" className={s.arrowButton} disabled={position<=0} aria-label="Previous chapter" onClick={()=>onSelect(book.chapters[position-1].id)}><Icon name="left"/></button><select aria-label="Select storyboard chapter" value={chapter.id} onChange={e=>onSelect(e.target.value)}>{book.chapters.map((item,i)=><option key={item.id} value={item.id}>{item.title||sectionLabel(book.chapters,i)}</option>)}</select><button type="button" className={s.arrowButton} disabled={position===book.chapters.length-1} aria-label="Next chapter" onClick={()=>onSelect(book.chapters[position+1].id)}><Icon name="right"/></button></div><Status chapter={chapter}/><button type="button" className={s.secondary} onClick={()=>onOpen(chapter.id,"write")}><Icon name="pen"/> Manuscript</button></div>
    <section className={s.chapterOverview}><div className={s.overviewTop}><div><span className={s.eyebrow}>{chapter.title||sectionLabel(book.chapters,position)} · {sourceNames[board.source]}</span><h2>{board.headline||chapter.title||"Untitled chapter"}</h2></div><button type="button" className={s.secondary} onClick={()=>setEdit(!edit)}><Icon name={edit?"check":"pen"}/>{edit?"Done":"Edit overview"}</button></div><p>{board.synopsis||"No synopsis yet."}</p>
    <div className={s.chapterFacts}><div><Icon name="book"/><span><small>Chapter role</small><strong>{board.role||"Not set"}</strong></span></div><div><Icon name="route"/><span><small>Plot movement</small><strong>{board.movement||"Not set"}</strong></span></div><div><Icon name="spark"/><span><small>Emotional arc</small><strong>{board.tone||"Not set"}</strong></span></div></div>
    <div className={s.metadata}><span><Icon name="people"/>{pov||"POV not set"}</span><span><Icon name="pin"/>{location||"Setting not set"}</span>{chapter.date&&<span><Icon name="calendar"/>{chapter.date}</span>}<span><Icon name="file"/>{wordCount(chapter.body).toLocaleString()} drafted words</span></div>
    {edit&&<div className={s.overviewEditor}><div className={s.fields}><TextField label="Story section" value={board.part} onChange={part=>patch({part})}/><TextField label="Storyboard headline" value={board.headline} onChange={headline=>patch({headline})}/><TextField label="Synopsis" value={board.synopsis} onChange={synopsis=>patch({synopsis})} multi max={1800}/><TextField label="Point of view (storyboard)" value={board.pov} onChange={pov=>patch({pov})}/><TextField label="Chapter role" value={board.role} onChange={role=>patch({role})}/><TextField label="Emotional arc" value={board.tone} onChange={tone=>patch({tone})}/><TextField label="Plot movement" value={board.movement} onChange={movement=>patch({movement})} multi max={500}/><label>Storyboard basis<select value={board.source} onChange={e=>patch({source:e.target.value as StoryBoard["source"]})}>{Object.entries(sourceNames).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></label></div><ArtFields visual={board.visual} imageId={board.imageId} images={book.images} onChange={patch}/></div>}
    </section>
    <div className={s.detailGrid}><section className={s.scenes}><div className={s.sceneHeader}><div><h2>The chapter unfolds</h2><p>{board.scenes.length} planned beats · edit and reorder without changing the draft</p></div><nav className={s.segments} aria-label="Scene view"><button type="button" aria-pressed={mode==="storyboard"} onClick={()=>setMode("storyboard")}><Icon name="image"/> Storyboard</button><button type="button" aria-pressed={mode==="beats"} onClick={()=>setMode("beats")}><Icon name="route"/> Beat map</button></nav></div>
    {board.scenes.length? <div className={s.sceneList} data-mode={mode}>{board.scenes.map((scene,index)=><SceneCard key={scene.id} scene={scene} index={index} total={board.scenes.length} book={book} location={location} onChange={next=>setScenes(board.scenes.map(item=>item.id===next.id?next:item))} onMove={delta=>move(index,delta)} onDelete={()=>setScenes(board.scenes.filter(item=>item.id!==scene.id))}/>)}</div>:<div className={s.empty}><h3>No story beats yet</h3><p>Build a starter beat map from your saved chapter plan, or add beats manually.</p>{chapter.summary.trim()&&<button type="button" className={s.primary} onClick={()=>patch({source:"outline",scenes:suggestedBeats(chapter)})}>Build beats from chapter plan</button>}</div>}
    <button type="button" className={s.addScene} disabled={board.scenes.length>=100} onClick={()=>setScenes([...board.scenes,newScene()])}><Icon name="plus"/> Add story beat</button>
    {board.scenes.length>0&&<section className={s.arcStrip}><h3>Chapter flow at a glance</h3><div>{board.scenes.map((scene,index)=><span key={scene.id} data-review={scene.review}><i>{index+1}</i><small>{scene.role||scene.title||"Beat"}</small></span>)}</div></section>}
    </section><ReviewSidebar key={chapter.id} chapter={chapter} board={board} onChange={onChange} onOpen={onOpen}/></div>
  </section>;
}
