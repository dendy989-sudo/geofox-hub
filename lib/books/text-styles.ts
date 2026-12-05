import type { Chapter } from "./model";
export type TextStyle = NonNullable<Chapter["textStyles"]>[number];
export function runs(text:string, styles:TextStyle[]=[]){
 const valid=styles.filter(s=>s.end>s.start&&s.start<text.length&&s.end>0);
 const points=[...new Set([0,text.length,...valid.flatMap(s=>[Math.max(0,s.start),Math.min(text.length,s.end)])])].sort((a,b)=>a-b);
 return points.slice(0,-1).flatMap((start,i)=>{
  const value=text.slice(start,points[i+1]);
  const kinds=valid.filter(s=>s.start<=start&&s.end>start).map(s=>s.kind);
  return kinds.includes("message") ? value.split(/(\r?\n+)/).filter(Boolean).map(part=>({text:part,kinds:/^\s*$/.test(part)?kinds.filter(k=>k!=="message"):kinds})) : [{text:value,kinds}];
 });
}
export function sliceStyles(styles:TextStyle[]|undefined,start:number,end:number){
 return (styles??[]).filter(s=>s.start<end&&s.end>start).map(s=>({...s,start:Math.max(start,s.start)-start,end:Math.min(end,s.end)-start}));
}
export function adjustStyles(old:string,next:string,styles:TextStyle[]=[]){
 let a=0;while(a<old.length&&a<next.length&&old[a]===next[a])a++;
 let b=old.length,c=next.length;while(b>a&&c>a&&old[b-1]===next[c-1]){b--;c--;}
 const delta=c-b;
 return styles.map(s=>({...s,start:s.start<=a?s.start:s.start>=b?s.start+delta:a,end:s.end<=a?s.end:s.end>=b?s.end+delta:c})).filter(s=>s.end>s.start);
}
export function isMessageHeader(text:string){
 return /^\s*[^\n]{1,80}\s+[—–-]\s+\d{1,2}:\d{2}\s*(?:[ap]\.?m\.?)?\s*$/i.test(text);
}
export function messageRole(text:string,styles:TextStyle[]=[]):"header"|"body"|undefined{
 const first=text.search(/\S/);
 if(first<0)return;
 const end=text.trimEnd().length;
 if(!styles.some(s=>s.kind==="message"&&s.start<=first&&s.end>=end))return;
 return isMessageHeader(text)?"header":"body";
}
export function messageParagraphStyle(role:"header"|"body"|undefined){
 return role ? {textAlign:"left" as const,textIndent:0,marginLeft:"1em",marginRight:"1em",borderLeft:"1px solid #b9b7bf",paddingLeft:".75em",...(role==="header"?{marginTop:".65em",marginBottom:0,breakAfter:"avoid" as const}:{marginTop:".12em",marginBottom:".65em"})} : {};
}
export function styleRun(kinds:TextStyle["kind"][],text=""){
 const message=kinds.includes("message");
 const header=message&&isMessageHeader(text);
 return {fontWeight:kinds.includes("bold")||header?"600":undefined,fontStyle:kinds.includes("italic")?"italic":undefined,textDecoration:kinds.includes("underline")?"underline":undefined,fontFamily:message?"Arial, sans-serif":undefined,fontSize:message?(header?".76em":".90em"):undefined,color:message?(header?"#625f69":"#303039"):undefined,letterSpacing:header?".02em":undefined};
}
