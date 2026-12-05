import type { Chapter } from "./model";
export type TextStyle = NonNullable<Chapter["textStyles"]>[number];
export function runs(text:string, styles:TextStyle[]=[]){
 const valid=styles.filter(s=>s.end>s.start&&s.start<text.length&&s.end>0);
 const points=[...new Set([0,text.length,...valid.flatMap(s=>[Math.max(0,s.start),Math.min(text.length,s.end)])])].sort((a,b)=>a-b);
 return points.slice(0,-1).map((start,i)=>({text:text.slice(start,points[i+1]),kinds:valid.filter(s=>s.start<=start&&s.end>start).map(s=>s.kind)}));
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
export function styleRun(kinds:TextStyle["kind"][]){
 return {fontWeight:kinds.includes("bold")?"bold":undefined,fontStyle:kinds.includes("italic")||kinds.includes("message")?"italic":undefined,textDecoration:kinds.includes("underline")?"underline":undefined,fontFamily:kinds.includes("message")?"Arial, sans-serif":undefined,fontSize:kinds.includes("message")?".94em":undefined};
}
