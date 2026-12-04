"use client";

import Image from "next/image";
import { useId } from "react";
import type { StoryVisual, Book } from "@/lib/books/model";
import { visualFor, visualNames } from "@/lib/books/story-flow";
import s from "./story-flow.module.css";

type Palette = readonly [string,string,string,string,string,string];
const palettes: Record<Exclude<StoryVisual,"auto">,Palette> = {
  earth:["#6d748b","#d8bdac","#c7a89e","#747184","#474555","#292e3c"],
  forest:["#57566e","#a6b4b3","#c7c9b5","#6c8581","#38534d","#1e353a"],
  garden:["#65617b","#b3acbd","#e5d3bf","#89809a","#535b65","#28353b"],
  castle:["#6c5d83","#c3b4ca","#e5cdb5","#9b8eab","#665b79","#332d48"],
  hall:["#28233b","#8b6b76","#d5b58c","#7c626b","#4e4157","#261f30"],
  road:["#76677d","#d3bac2","#e6c6a9","#a197a2","#726b7c","#3c3c52"],
  camp:["#51465c","#9e8798","#d3ad87","#817489","#554e66","#292b3a"],
  mountains:["#555d7c","#b0b7d0","#ece0dd","#a1a6c3","#65738f","#38465e"],
  waterfall:["#526379","#adc2c2","#ddd9c9","#8aa4ab","#496870","#293e4a"],
  islands:["#74638e","#c7bed9","#f0dfdb","#ad9bc3","#706c94","#3a405b"],
  crystal:["#373249","#777099","#c9c7e5","#8881ad","#565071","#28283d"],
  darkness:["#242436","#6d526e","#c7a3b1","#71546f","#46374f","#242333"],
  moon:["#373750","#807caa","#e7dbdf","#9b96b9","#5a577e","#2c2c49"],
  relic:["#373142","#8c7887","#e7cda9","#938091","#655065","#352d40"],
  battle:["#54445f","#af8994","#e7bda2","#897284","#695064","#372d43"],
};
function Pines({x,y,scale=1,fill}: {x:number;y:number;scale?:number;fill:string}) {
  return <g transform={"translate("+x+" "+y+") scale("+scale+")"} fill={fill}><path d="M0-56-9-34-5-34-16-18-9-18-21 0H21L9-18H16L5-34H9Z"/><path d="M-1.6-5h3.2v10h-3.2z"/></g>;
}
function Castle({x,y,scale=1,fill,light}: {x:number;y:number;scale?:number;fill:string;light:string}) {
  return <g transform={"translate("+x+" "+y+") scale("+scale+")"} fill={fill}>
    <path d="M-86 38v-23h12V-8h11v-17l7-12 7 12v17h11v22h10V-2h15v-39l9-17 9 17V-2h14v18h12v-29h9v-22l8-14 8 14v22h10v28h14v23Z"/>
    <path d="M-94 38h188v7H-94zM-70 8h14v-4h4v4h5v-4h4v4h5v17H-70zM-18 17h35V5h5v5h4v-5h5v20h-49z"/>
    <g fill={light} opacity=".75">{[-59,-50,-8,1,49,58].map((p,i)=><rect key={p} x={p} y={i===2||i===3?-24:1} width="2.8" height="5.5" rx="1"/>)}</g>
    <path d="M-3 45V31a6 6 0 0 1 12 0v14" fill="#241e35"/><path d="M-4-58v-11l12 4-12 4M48-49v-10l11 4-11 4" stroke={light} fill="none" strokeWidth=".8"/>
  </g>;
}
export function ScenicArt({visual="auto",context="",imageId,images=[],className}: {visual?:StoryVisual;context?:string;imageId?:string|null;images?:Book["images"];className?:string}) {
  const id=useId().replace(/[^a-zA-Z0-9_-]/g,"");
  const image=imageId?images.find(item=>item.id===imageId):undefined;
  const type=visual==="auto"?visualFor(context):visual;
  const [top,sky,light,far,mid,near]=palettes[type];
  const skyId=id+"sky", hazeId=id+"haze", glowId=id+"glow";
  return <div className={[s.scenic,className].filter(Boolean).join(" ")} data-visual={type}>
    {image ? <Image src={image.url} alt={image.title||"Vision board artwork"} fill sizes="(max-width: 700px) 90vw, 450px" unoptimized/> :
    <svg viewBox="0 0 520 176" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id={skyId} x2="0" y2="1"><stop stopColor={top}/><stop offset=".78" stopColor={sky}/><stop offset="1" stopColor={light}/></linearGradient>
        <linearGradient id={hazeId} x2="0" y2="1"><stop stopColor={light} stopOpacity=".03"/><stop offset=".55" stopColor={light} stopOpacity=".48"/><stop offset="1" stopColor={light} stopOpacity=".04"/></linearGradient>
        <radialGradient id={glowId}><stop stopColor={light} stopOpacity=".82"/><stop offset="1" stopColor={light} stopOpacity="0"/></radialGradient>
      </defs>
      <rect width="520" height="176" fill={"url(#"+skyId+")"}/>
      <circle cx="392" cy="35" r="59" fill={"url(#"+glowId+")"}/>
      <circle cx="392" cy="35" r="16" fill={light} opacity=".83"/>
      <g fill={light} opacity=".57">{Array.from({length:24},(_,i)=><circle key={i} cx={(i*83+17)%510} cy={(i*29+4)%69} r={i%5===0?1.3:.55}/>)}</g>
      <path d="M0 57 57 39 107 65 158 31 197 48 236 14 280 49 309 33 373 63 421 23 469 48 520 25V176H0Z" fill={far} opacity=".52"/>
      <path d="M0 83 63 55 108 83 162 62 217 92 261 46 318 81 363 50 407 88 470 65 520 83V176H0Z" fill={far} opacity=".88"/>
      <path d="M0 102Q79 80 156 107T315 98T520 104V176H0Z" fill={mid} opacity=".56"/>
      <path d="M0 111Q91 91 190 115T356 111T520 110V153H0Z" fill={"url(#"+hazeId+")"}/>
      {type==="castle"&&<><path d="M0 142Q146 108 232 127L276 107 361 106 390 125Q468 124 520 145V176H0Z" fill={near}/><Castle x={326} y={75} scale={1.12} fill={mid} light={light}/><path d="M0 160Q107 151 201 145T520 157V176H0Z" fill={near}/><path d="M315 174 335 144 328 133 324 136 318 143 303 176Z" fill={light} opacity=".22"/></>}
      {(type==="forest"||type==="garden"||type==="moon")&&<>
        <path d="M0 132Q100 107 177 134T340 127T520 131V176H0Z" fill={mid}/>
        {Array.from({length:19},(_,i)=><Pines key={i} x={i*30-12} y={130+(i%3)*5} scale={.45+(i%4)*.12} fill={mid}/>)}
        <path d="M0 176V141Q93 125 165 146T300 138T520 147V176Z" fill={near}/>
        <path d="M205 176Q251 152 254 138L265 136Q269 153 314 176Z" fill={light} opacity=".44"/>
        {[-8,29,83,448,486,526].map((x,i)=><g key={x} fill={near}><path d={"M"+(x-10)+" 176Q"+(x+2)+" 90 "+(x-7)+" -6h14Q"+(x+16)+" 85 "+(x+13)+" 176Z"}/><path d={"M"+x+" 40Q"+(x+(i<3?39:-39))+" 22 "+(x+(i<3?91:-91))+" 5L"+(x+(i<3?67:-67))+" 23 "+x+" 51Z"}/></g>)}
        {type==="garden"&&<g fill={light} opacity=".85">{Array.from({length:26},(_,i)=><circle key={i} cx={(i*43+11)%520} cy={147+(i*7)%25} r={i%3+1.6}/>)}</g>}
      </>}
      {type==="earth"&&<>
        <path d="M0 124Q140 117 240 130T520 121V176H0Z" fill={mid}/>
        {Array.from({length:10},(_,i)=><g key={i} transform={"translate("+(i*54-10)+" "+(118-(i%3)*9)+")"}><path d="M0 39V9L18-4 40 9V39Z" fill={i%2?mid:near}/><path d="M-3 11 18-8 43 11" fill="none" stroke={near} strokeWidth="4"/><rect x="8" y="17" width="7" height="9" fill={light} opacity=".68"/><rect x="24" y="17" width="6" height="8" fill={light} opacity=".5"/></g>)}
        <path d="M0 154Q196 145 360 156T520 153V176H0Z" fill={near}/><path d="M0 173H520" stroke={light} strokeOpacity=".3" strokeWidth="2"/>
      </>}
      {(type==="road"||type==="mountains"||type==="battle"||type==="camp")&&<>
        {type==="mountains"&&<><path d="m0 106 96-83 61 49 86-70 111 83 50-57 116 80v68H0Z" fill={mid}/><path d="m96 23-20 32 20-11 19 12Zm147-21-41 48 41-20 29 22Zm161 26-26 30 25-12 18 15Z" fill={light} opacity=".82"/></>}
        <path d="M0 141Q116 115 191 137T345 133T520 145V176H0Z" fill={near}/>
        <path d="M188 176Q230 153 273 137L284 137Q249 157 254 176Z" fill={light} opacity=".39"/>
        {type==="camp"&&<g fill={mid} stroke={near} strokeWidth="1.3"><path d="m73 143 35-49 38 49Z m118 5 31-40 32 40Z m239-8 37-56 42 56Z"/><path d="M108 94v49m114-35v40m245-64v56" fill="none"/></g>}
        {type==="battle"&&<g fill={near}>{[76,154,344,427].map((x,i)=><g key={x}><circle cx={x} cy={131-i%2*5} r="4.5"/><path d={"M"+(x-6)+" 158l3-22h6l6 22z"}/><path d={"M"+(x+4)+" 145l15-32"} stroke={near} strokeWidth="2"/></g>)}</g>}
        {(type==="camp"||type==="battle")&&<><ellipse cx="263" cy="150" rx="21" ry="14" fill={"url(#"+glowId+")"}/><path d="m263 134-6 10 7 8 7-8-5-11-2 10Z" fill={light}/></>}
      </>}
      {type==="waterfall"&&<><path d="M0 99 124 72 202 81 243 119 285 84 407 74 520 99V176H0Z" fill={mid}/><path d="M249 85h33l-7 63-8 15-16-7 5-24Z" fill={light} opacity=".87"/><path d="M0 147Q130 132 220 151T380 145T520 151V176H0Z" fill={near}/><path d="M194 155q94-15 159 0m-113 9h105" stroke={light} strokeOpacity=".65" strokeWidth="2" fill="none"/></>}
      {type==="islands"&&<>
        {[{x:99,y:97,w:88},{x:283,y:77,w:149},{x:450,y:110,w:70}].map(({x,y,w})=><g key={x}><path d={"M"+(x-w/2)+" "+y+"Q"+x+" "+(y-17)+" "+(x+w/2)+" "+y+"L"+(x+w*.21)+" "+(y+32)+" "+x+" "+(y+49)+" "+(x-w*.23)+" "+(y+29)+"Z"} fill={mid}/><path d={"M"+(x-w/2)+" "+y+"Q"+x+" "+(y-18)+" "+(x+w/2)+" "+y} stroke={light} strokeOpacity=".7" strokeWidth="2" fill="none"/><Castle x={x} y={y-15} scale={w/215} fill={near} light={light}/></g>)}
        <path d="M0 151q101-27 206-6t314-6v37H0Z" fill={light} opacity=".35"/>
      </>}
      {(type==="hall"||type==="darkness"||type==="relic"||type==="crystal")&&<>
        <path d="M0 0h48l26 64-11 112H0Zm520 0h-48l-26 64 11 112h63Z" fill={near} opacity=".95"/>
        {type==="hall"&&<><path d="M75 176V65a74 74 0 0 1 148 0v111M297 176V65a74 74 0 0 1 148 0v111" fill="none" stroke={near} strokeWidth="13"/><path d="M260 3v127m-29-87h58" stroke={light} strokeOpacity=".46" strokeWidth="2"/><ellipse cx="260" cy="139" rx="143" ry="13" fill={near}/>{[148,208,310,372].map(x=><g key={x}><rect x={x} y="113" width="3" height="20" fill={light}/><ellipse cx={x+1.5} cy="111" rx="3" ry="6" fill={light}/></g>)}</>}
        {type==="crystal"&&<><path d="M0 124 65 109 114 135 184 113 250 147 321 117 384 135 455 109 520 122v54H0Z" fill={near}/>
          {[{x:65,y:149,k:1.1},{x:141,y:162,k:.75},{x:245,y:154,k:1.55},{x:358,y:157,k:1.15},{x:442,y:151,k:.85}].map(({x,y,k})=><g key={x} transform={"translate("+x+" "+y+") scale("+k+")"}><path d="m0 0-19-39L0-83l21 44Z" fill={far} stroke={light} strokeWidth="1.1"/><path d="m0-83-5 44 5 39 7-39Z" fill={light} opacity=".54"/></g>)}</>}
        {type==="relic"&&<><ellipse cx="260" cy="147" rx="192" ry="24" fill={near}/><path d="M202 126Q218 114 260 126Q304 114 318 126v30q-34-12-58 0-24-12-58 0Z" fill={light} stroke={mid} strokeWidth="1.3"/><path d="M260 126v30m-42-22 28 3m28 0 28-3" stroke={mid} strokeWidth="1.3"/><ellipse cx="260" cy="96" rx="39" ry="39" fill={"url(#"+glowId+")"}/><path d="m260 70 13 20-13 27-13-27Z" fill="none" stroke={light} strokeWidth="2"/></>}
        {type==="darkness"&&<><path d="M207 156V63a53 53 0 0 1 106 0v93Z" fill={near} stroke={far} strokeWidth="3"/><path d="m260 32 13 23-13 23-13-23Z" fill={light} opacity=".45"/><path d="M260 81v75" stroke={light} strokeOpacity=".24"/><path d="M0 147q150-28 267 0t253 1v28H0Z" fill={near}/></>}
      </>}
      <rect width="520" height="176" fill={"url(#"+hazeId+")"} opacity=".11"/>
      <g fill={light} opacity=".18">{Array.from({length:34},(_,i)=><circle key={i} cx={(i*67+7)%520} cy={(i*37+13)%176} r={i%4===0?1.1:.45}/>)}</g>
    </svg>}
    <span className={s.artLabel}>{image?"Vision board":visualNames[type]}</span>
  </div>;
}
