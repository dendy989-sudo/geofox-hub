"use client";

import Image from "next/image";
import { useState } from "react";

type Screen = { label: string; src: string; width: number; height: number; alt: string; caption: string; kind: "desktop" | "mobile" };

export function ProjectGallery({ id, screens }: { id: string; screens: Screen[] }) {
  const [selected, setSelected] = useState(0);
  const screen = screens[selected];
  return <div className={`gf-gallery gf-gallery-${id}`}><div className="gf-gallery-controls" role="group" aria-label={id === "club" ? "Round Rock SC project screenshots" : "NovaNook project screenshots"}>{screens.map((item, index) => <button key={item.src} type="button" aria-pressed={selected === index} aria-controls={`gf-gallery-${id}-figure`} onClick={() => setSelected(index)}>{item.label}</button>)}</div><figure id={`gf-gallery-${id}-figure`}><div className={`gf-gallery-stage gf-gallery-stage-${screen.kind}`}><Image key={screen.src} src={screen.src} width={screen.width} height={screen.height} alt={screen.alt} sizes="(max-width: 800px) 95vw, 660px" unoptimized /></div><figcaption aria-live="polite">{screen.caption}</figcaption></figure></div>;
}
