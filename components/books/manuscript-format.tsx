"use client";
import {useLayoutEffect,useRef,useState} from "react";
import type {Chapter} from "@/lib/books/model";
import {runs,styleRun,adjustStyles,insertSceneBreak,type TextStyle} from "@/lib/books/text-styles";
import s from "./workspace.module.css";
export function StyledText({text,styles}:{text:string;styles?:TextStyle[]}){
 return <>{runs(text,styles).map((r,i)=><span key={i} style={styleRun(r.kinds,r.text)}>{r.text}</span>)}</>;
}
export function ManuscriptFormat({chapter,onChange}:{chapter:Chapter;onChange:(c:Chapter)=>void}){
 const editor=useRef<HTMLDivElement>(null);
 const selection=useRef<[number,number]>([0,0]);
 const [selected,setSelected]=useState(false);
 const [hasCaret,setHasCaret]=useState(false);
 const [insertError,setInsertError]=useState("");
 const snapshot=useRef("");
 function liveSelection(): [number,number] | null {
  const el=editor.current,sel=window.getSelection();
  if(!el||!sel||sel.rangeCount!==1||!el.contains(sel.anchorNode)||!el.contains(sel.focusNode))return null;
  // Offsets must use the same UTF-16 text as the stored manuscript, never a guessed range.
  if(el.textContent!==chapter.body)return null;
  const range=sel.getRangeAt(0);
  const prefix=range.cloneRange();prefix.selectNodeContents(el);prefix.setEnd(range.startContainer,range.startOffset);
  const start=(prefix.cloneContents().textContent??"").length;
  const picked=range.cloneContents().textContent??"";
  const end=start+picked.length;
  if(start<0||end>chapter.body.length||chapter.body.slice(start,end)!==picked)return null;
  return [start,end];
 }
 function remember(){
  const range=liveSelection();
  if(range){selection.current=range;setHasCaret(true);setSelected(range[0]!==range[1]);}
  else {setHasCaret(false);setSelected(false);}
 }
 const pending=useRef<{body:string;range:[number,number]}|null>(null);
 const lastFormatting=useRef<{body:string;styles:TextStyle[]}|null>(null);
 useLayoutEffect(()=>{
  const track=()=>remember();
  document.addEventListener("selectionchange",track);
  return ()=>document.removeEventListener("selectionchange",track);
 },[chapter.body]);
 useLayoutEffect(()=>{
  const el=editor.current;if(!el)return;
  const key=JSON.stringify([chapter.id,chapter.body,chapter.textStyles]);
  if(snapshot.current===key)return;
  const focused=document.activeElement===el;
  el.replaceChildren(...runs(chapter.body,chapter.textStyles).map(r=>{const span=document.createElement("span");Object.assign(span.style,styleRun(r.kinds,r.text));span.textContent=r.text;return span;}));
  snapshot.current=key;
  if(focused){const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let n:Node|null,offset=0;const range=document.createRange();let started=false;while((n=walker.nextNode())){const len=n.textContent?.length??0;if(!started&&selection.current[0]<=offset+len){range.setStart(n,Math.max(0,selection.current[0]-offset));started=true;}if(started&&selection.current[1]<=offset+len){range.setEnd(n,Math.max(0,selection.current[1]-offset));window.getSelection()?.removeAllRanges();window.getSelection()?.addRange(range);break;}offset+=len;}}
 },[chapter.id,chapter.body,chapter.textStyles]);
 function apply(kind:TextStyle["kind"]|"clear"){
  const captured=pending.current;pending.current=null;
  const range=liveSelection()??(captured?.body===chapter.body?captured.range:null);
  if(!range)return;
  const [start,end]=range;if(start===end)return;
  selection.current=range;
  const old=chapter.textStyles??[];
  const remove=kind==="clear"||old.some(x=>x.kind===kind&&x.start<=start&&x.end>=end);
  const next=old.flatMap(x=>{if((kind!=="clear"&&x.kind!==kind)||x.end<=start||x.start>=end)return [x];return [...(x.start<start?[{...x,end:start}]:[]),...(x.end>end?[{...x,start:end}]:[])];});
  if(kind!=="clear"&&!remove)next.push({start,end,kind});
  if(next.length<=10000){lastFormatting.current={body:chapter.body,styles:old};onChange({...chapter,textStyles:next});}
 }
 function addSceneBreak(){
  const captured=pending.current;pending.current=null;
  const range=liveSelection()??(captured?.body===chapter.body?captured.range:null);
  if(!range)return;
  // Insert after the selection, rather than replacing any highlighted prose.
  const next=insertSceneBreak(chapter.body,range[1],chapter.textStyles);
  if(next.body.length>500000||next.textStyles.length>10000){setInsertError("This chapter has reached its editing limit.");return;}
  setInsertError("");
  lastFormatting.current=null;
  editor.current?.focus({preventScroll:true});
  selection.current=[next.caret,next.caret];
  onChange({...chapter,body:next.body,textStyles:next.textStyles});
 }
 function input(){
  const el=editor.current;if(!el)return;
  pending.current=null;
  const sel=window.getSelection();if(sel?.rangeCount&&el.contains(sel.anchorNode)&&el.contains(sel.focusNode)){const range=sel.getRangeAt(0),before=range.cloneRange();before.selectNodeContents(el);before.setEnd(range.startContainer,range.startOffset);const start=(before.cloneContents().textContent??"").length;selection.current=[start,start+(range.cloneContents().textContent??"").length];}
  const body=el.innerText.replace(/\r\n?/g,"\n").slice(0,500000);
  const textStyles=adjustStyles(chapter.body,body,chapter.textStyles);
  onChange({...chapter,body,textStyles});
 }
 return <><div className={s.formatBar} aria-label="Text formatting">{([["bold","B","Bold"],["italic","I","Italic"],["underline","U","Underline"],["message","Text message","Text message"],["clear","Clear","Clear formatting"]] as const).map(([kind,label,title])=><button type="button" key={kind} title={title} aria-label={title} disabled={!selected} data-format={kind} onMouseDown={e=>{const range=liveSelection();pending.current=range?{body:chapter.body,range}:null;e.preventDefault();}} onClick={()=>apply(kind)}>{label}</button>)}<button type="button" className={s.sceneBreakAction} title="Insert a scene break at the cursor or after selected text" disabled={!hasCaret} onMouseDown={e=>{const range=liveSelection();pending.current=range?{body:chapter.body,range}:null;e.preventDefault();}} onClick={addSceneBreak}><span aria-hidden="true">◇</span> Scene break</button><button type="button" disabled={!lastFormatting.current||lastFormatting.current.body!==chapter.body} onMouseDown={e=>e.preventDefault()} onClick={()=>{const old=lastFormatting.current;if(old?.body===chapter.body){lastFormatting.current=null;onChange({...chapter,textStyles:old.styles});}}}>Undo format</button><small>Highlight text to format</small></div>{insertError&&<p role="alert" className={s.sceneInsertError}>{insertError}</p>}<div ref={editor} className={s.richDraft} contentEditable suppressContentEditableWarning role="textbox" aria-label="Chapter draft" aria-multiline="true" onMouseUp={remember} onKeyUp={remember} onInput={input} onPaste={e=>{e.preventDefault();document.execCommand("insertText",false,e.clipboardData.getData("text/plain"));}} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();document.execCommand("insertText",false,"\n");}}}/></>;
}
