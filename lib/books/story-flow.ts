import type { Book, Chapter, StoryBoard, StoryScene, StoryVisual, StoryReviewStatus } from "./model.ts";
import { revisionStats } from "./revision-notes.ts";

export const visualNames: Record<StoryVisual,string> = {
  auto:"Automatic",earth:"Earth / town",forest:"Enchanted forest",garden:"Moonlit garden",castle:"Castle skyline",hall:"Great hall",road:"Journey",camp:"Military camp",mountains:"Mountain pass",waterfall:"Waterfall",islands:"Floating islands",crystal:"Crystal cavern",darkness:"Shadow realm",moon:"Dream / night",relic:"Ancient relic",battle:"Conflict",
};
export const reviewNames: Record<StoryReviewStatus,string> = {unreviewed:"Not reviewed",works:"Works well",revise:"Needs change",consider:"Consider"};
export function visualFor(text:string): Exclude<StoryVisual,"auto"> {
  const t=text.toLowerCase();
  if (/\b(crystal|cavern|cave)\b/.test(t)) return "crystal";
  if (/\b(waterfall|stream|river)\b/.test(t)) return "waterfall";
  if (/\b(battle|attack|fight|soldiers|warg)\b/.test(t)) return "battle";
  if (/\b(dream|nightmare|moon blossoms|moonlit)\b/.test(t)) return "moon";
  if (/\b(mountain|mountains|peaks)\b/.test(t)) return "mountains";
  if (/\b(avium|floating islands|fairies)\b/.test(t)) return "islands";
  if (/\b(morin|vayne|darkness|shadow|prison)\b/.test(t)) return "darkness";
  if (/\b(garden|rose|flowers)\b/.test(t)) return "garden";
  if (/\b(forest|wood|woods|faywood|sylvanwood|portal)\b/.test(t)) return "forest";
  if (/\b(camp|tent)\b/.test(t)) return "camp";
  if (/\b(road|travel|journey|ride|dunmere)\b/.test(t)) return "road";
  if (/\b(hearing|feast|dance|court|archive|library|hall|masquerade)\b/.test(t)) return "hall";
  if (/\b(lorien|lunaris|castle|kingdom)\b/.test(t)) return "castle";
  if (/\b(earth|westlake|town)\b/.test(t)) return "earth";
  if (/\b(locket|mark|book|relic|bloodmark|magic)\b/.test(t)) return "relic";
  return "road";
}
export function newScene(title="", summary=""): StoryScene {
  return {id:crypto.randomUUID(),title,summary,setting:"",cast:"",emotion:"",role:"",review:"unreviewed",revision:"",visual:"auto",imageId:null};
}
export function concise(text:string,max=220):string {
  const s=text.replace(/\s+/g," ").trim();
  if(s.length<=max)return s;
  const cut=s.slice(0,max+1).lastIndexOf(" ");
  return s.slice(0,cut>max*.6?cut:max).trimEnd()+"…";
}
export function defaultBoard(chapter:Chapter):StoryBoard {
  return {part:"",headline:"",synopsis:concise(chapter.summary,500),tone:"",role:"",movement:"",pov:"",visual:"auto",imageId:null,review:"unreviewed",source:chapter.summary.trim()?"outline":"author",scenes:[],whatWorks:"",whatChanges:"",ideas:""};
}
export function boardFor(chapter:Chapter):StoryBoard {
  return chapter.storyboard ?? defaultBoard(chapter);
}
export function reviewInfo(chapter:Chapter) {
  return revisionStats(chapter.changes??"",chapter.reviewedChanges??[]);
}
export function chapterThreads(chapter:Chapter): string[] {
  return reviewInfo(chapter).sections.filter(section=>section.kind==="note").map(section=>section.title);
}
export function groupStory<T extends {chapter:Chapter; position:number}>(rows:T[]): {label:string;rows:T[]}[] {
  const groups:{label:string;rows:T[]}[]=[];
  for (const row of rows) {
    const label=row.chapter.storyboard?.part.trim() || "Sequence "+String(Math.floor(row.position/6)+1).padStart(2,"0");
    const last=groups.at(-1);
    if(last?.label===label)last.rows.push(row);
    else groups.push({label,rows:[row]});
  }
  return groups;
}
export function lookupStoryNames(book:Book,shared:Book["entries"]=[]) {
  return new Map([...shared,...book.entries].map(entry=>[entry.id,entry.title]));
}
export function suggestedBeats(chapter:Chapter):StoryScene[] {
  // Explicit outline text, not fabricated scenes. Separate authored arrows or paragraphs;
  // sentence grouping is merely a draft of a scene plan.
  const summary=chapter.summary.trim();
  if(!summary)return [];
  const source=summary.replace(/\r\n?/g,"\n");
  const blocks=source.split(/\s*→\s*|\n\s*\n/).map(block=>block.replace(/\s+/g," ").trim()).filter(Boolean);
  const lines=blocks.length>1?blocks:source.replace(/\s+/g," ").match(/[^.!?]+(?:[.!?]+|$)/g)?.map(x=>x.trim()).filter(Boolean)??[source];
  const picked=lines.slice(0,8);
  return picked.map((line,index)=>newScene("Outline beat "+(index+1),concise(line,4000)));
}
