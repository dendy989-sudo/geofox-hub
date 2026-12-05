"use client";
import {useLayoutEffect,useRef,useState} from "react";
import type {Chapter} from "@/lib/books/model";
import {runs,styleRun,adjustStyles,type TextStyle} from "@/lib/books/text-styles";
import s from "./workspace.module.css";
export function StyledText({text,styles}:{text:string;styles?:TextStyle[]}){
 return <>{runs(text,styles).map((r,i)=><span key={i} style={styleRun(r.kinds)}>{r.text}</span>)}</>;
}
export function ManuscriptFormat({chapter,onChange}:{chapter:Chapter;onChange:(c:Chapter)=>void}){
 const editor=useRef<HTMLDivElement>(null);
 const selection=useRef<[number,number]>([0,0]);
 const [selected,setSelected]=useState(false);
 const snapshot=useRef("");
 function remember(){
  const el=editor.current,sel=window.getSelection();
  if(!el||!sel?.rangeCount||!el.contains(sel.anchorNode)||!el.contains(sel.focusNode))return;
  const range=sel.getRangeAt(0),before=range.cloneRange();before.selectNodeContents(el);before.setEnd(range.startContainer,range.startOffset);
  const start=before.toString().length;selection.current=[start,start+range.toString().length];setSelected(!range.collapsed);
 }
 useLayoutEffect(()=>{
  const el=editor.current;if(!el)return;
  const key=JSON.stringify([chapter.id,chapter.body,chapter.textStyles]);
  if(snapshot.current===key)return;
  const focused=document.activeElement===el;
  el.replaceChildren(...runs(chapter.body,chapter.textStyles).map(r=>{const span=document.createElement("span");Object.assign(span.style,styleRun(r.kinds));span.textContent=r.text;return span;}));
  snapshot.current=key;
  if(focused){const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let n:Node|null,offset=0;const range=document.createRange();let started=false;while((n=walker.nextNode())){const len=n.textContent?.length??0;if(!started&&selection.current[0]<=offset+len){range.setStart(n,Math.max(0,selection.current[0]-offset));started=true;}if(started&&selection.current[1]<=offset+len){range.setEnd(n,Math.max(0,selection.current[1]-offset));window.getSelection()?.removeAllRanges();window.getSelection()?.addRange(range);break;}offset+=len;}}
 },[chapter.id,chapter.body,chapter.textStyles]);
 function apply(kind:TextStyle["kind"]|"clear"){
  const [start,end]=selection.current;if(start===end)return;
  const old=chapter.textStyles??[];
  const remove=kind==="clear"||old.some(x=>x.kind===kind&&x.start<=start&&x.end>=end);
  const next=old.flatMap(x=>{if((kind!=="clear"&&x.kind!==kind)||x.end<=start||x.start>=end)return [x];return [...(x.start<start?[{...x,end:start}]:[]),...(x.end>end?[{...x,start:end}]:[])];});
  if(!remove&&kind!=="clear")next.push({start,end,kind});
  if(next.length<=10000)onChange({...chapter,textStyles:next});
 }
 function input(){
  const el=editor.current;if(!el)return;remember();
  const body=el.innerText.replace(/\r\n?/g,"\n").slice(0,500000);
  const textStyles=adjustStyles(chapter.body,body,chapter.textStyles);
  onChange({...chapter,body,textStyles});
 }
 return <><div className={s.formatBar} aria-label="Text formatting">{([["bold","B","Bold"],["italic","I","Italic"],["underline","U","Underline"],["message","Text message","Text message"],["clear","Clear","Clear formatting"]] as const).map(([kind,label,title])=><button type="button" key={kind} title={title} aria-label={title} disabled={!selected} data-format={kind} onMouseDown={e=>e.preventDefault()} onClick={()=>apply(kind)}>{label}</button>)}<small>Highlight text to format</small></div><div ref={editor} className={s.richDraft} contentEditable suppressContentEditableWarning role="textbox" aria-label="Chapter draft" aria-multiline="true" onMouseUp={remember} onKeyUp={remember} onInput={input} onPaste={e=>{e.preventDefault();document.execCommand("insertText",false,e.clipboardData.getData("text/plain"));}} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();document.execCommand("insertText",false,"\n");}}}/></>;
}
