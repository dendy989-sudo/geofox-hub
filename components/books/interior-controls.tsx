"use client";

import { useState } from "react";
import { fonts, ornamentMotifs, type BookFormat, type Chapter, type ChapterArt, type InteriorDesign } from "@/lib/books/model";
import { applyInteriorPreset, bookTrims, defaultArt, findInteriorPreset, interiorPresets, resolveChapterArt, type PresetId } from "@/lib/books/interior-design";
import { BookOrnament, motifNames } from "./book-ornaments";
import previewStyles from "./book-preview.module.css";
import styles from "./interior-controls.module.css";

export const fontOptions = {
  garamond: { label: "Garamond", family: 'Garamond, "EB Garamond", "Latin Modern Roman", serif' },
  georgia: { label: "Georgia", family: 'Georgia, "Bitstream Charter", "DejaVu Serif", serif' },
  baskerville: { label: "Baskerville", family: 'Baskerville, "Baskerville Old Face", "Libre Baskerville", C059, serif' },
  palatino: { label: "Palatino", family: 'Palatino, "Palatino Linotype", "Book Antiqua", P052, serif' },
  times: { label: "Times New Roman", family: '"Times New Roman", "Liberation Serif", Times, serif' },
} satisfies Record<BookFormat["font"], { label: string; family: string }>;

function NumberField({ label, value, options, suffix = "", onChange }: { label: string; value: number; options: number[]; suffix?: string; onChange: (value: number) => void }) {
  return <label>{label}<select value={value} onChange={event => onChange(Number(event.target.value))}>
    {[...new Set([...options, value])].sort((a,b) => a-b).map(item => <option key={item} value={item}>{Number(item.toFixed(3))}{suffix}</option>)}
  </select></label>;
}
function FontField({ label, value, onChange }: { label: string; value: BookFormat["font"]; onChange: (value: BookFormat["font"]) => void }) {
  return <label>{label}<select value={value} onChange={event => onChange(event.target.value as BookFormat["font"])}>{fonts.map(font => <option key={font} value={font}>{fontOptions[font].label}</option>)}</select></label>;
}
function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return <label className={styles.designToggle}><input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} /><span>{label}</span></label>;
}

export function InteriorControls({ format, design, chapter, onChange }: { format: BookFormat; design: InteriorDesign; chapter?: Chapter; onChange: (format: BookFormat) => void }) {
  const [tab, setTab] = useState<"presets" | "type" | "art">("presets");
  const [artScope, setArtScope] = useState<"book" | "chapter">("book");
  const chapterMode = artScope === "chapter" && Boolean(chapter);
  const hasOverride = chapter ? Boolean(design.chapterArt[chapter.id]) : false;
  const art = chapterMode && chapter ? resolveChapterArt(design, chapter.id) : design.art;
  const patch = (changes: Partial<InteriorDesign>) => onChange({ ...format, design: { ...design, ...changes } });
  const changeFormat = (changes: Partial<BookFormat>) => onChange({ ...format, design, ...changes });
  function updateArt(changes: Partial<ChapterArt>) {
    const next = { ...defaultArt, ...art, ...changes };
    if (chapterMode && chapter) patch({ chapterArt: { ...design.chapterArt, [chapter.id]: next } });
    else patch({ art: { ...next, hint: "" } });
  }
  function resetChapter() {
    if (!chapter) return;
    const next = { ...design.chapterArt };
    delete next[chapter.id];
    patch({ chapterArt: next });
  }
  const activePreset = findInteriorPreset(format);
  const currentName = activePreset ? interiorPresets[activePreset].label : "Custom layout";
  const trim = bookTrims[format.trim];
  const customChapterCount = Object.keys(design.chapterArt).length;
  return <aside className={previewStyles.designer + " " + styles.designer} aria-label="Interior design settings">
    <div className={styles.designerHead}>
      <span className={styles.eyebrow}>Book design</span><h3>Make it yours</h3>
      <div className={styles.currentDesign} role="status" aria-live="polite">
        <span className={styles.currentLabel}><span aria-hidden="true">✓</span> Current design</span>
        <strong>{currentName}</strong>
        <small>{trim.width} × {trim.height} in · {fontOptions[format.font].label} · {format.size} pt</small>
      </div>
    </div>
    <nav className={styles.designTabs} aria-label="Interior design options">
      {([["presets","Presets"],["type","Format"],["art","Artwork"]] as const).map(([id,label]) => <button key={id} type="button" aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}</button>)}
    </nav>
    <div className={styles.designContent}>
      {tab === "presets" && <>
        <div className={styles.designIntro}><h4>Choose a book style</h4><p>Set the page size, type and chapter openings together. Fine-tune your choice in Format.</p></div>
        {!activePreset && <div className={styles.customNotice}><strong>Your custom layout is in use</strong><p>Choose a preset to replace these settings. Your artwork stays in place.</p></div>}
        <div className={styles.presetList}>{(Object.keys(interiorPresets) as PresetId[]).map(id => {
          const preset=interiorPresets[id];
          return <button type="button" key={id} aria-pressed={activePreset===id} className={styles.presetCard} onClick={()=>onChange(applyInteriorPreset(format,id))}>
            <span className={styles.presetMini} data-preset={id} style={{fontFamily:fontOptions[preset.font].family}} aria-hidden="true"><b>Aa</b><i/><i/><i/></span>
            <span className={styles.presetCopy}><strong>{preset.label}</strong><small>{preset.description}</small>{activePreset===id && <span className={styles.currentBadge}><span aria-hidden="true">✓</span> Current</span>}</span>
          </button>;
        })}</div>
        <p className={styles.designHelp}>Layout changes update your preview automatically. Your manuscript text stays as written.</p>
      </>}
      {tab === "type" && <>
        <div className={styles.designIntro}><h4>Page &amp; typography</h4><p>Every setting reflows the preview automatically.</p></div>
        <div className={styles.designFields}>
          <label className={styles.full}>Book size<select value={format.trim} onChange={event=>{const trim=event.target.value as BookFormat["trim"];const m=bookTrims[trim].margin;changeFormat({trim, design:{...design, marginTop:m,marginBottom:m,marginInside:m+.1,marginOutside:m}});}}>{Object.entries(bookTrims).map(([id,t])=><option key={id} value={id}>{t.label} ({t.width} × {t.height})</option>)}</select></label>
          <div className={styles.full}><FontField label="Body typeface" value={format.font} onChange={font=>changeFormat({font})}/></div>
          <NumberField label="Body size" value={format.size} options={[8,9,10,10.5,11,11.5,12,12.5,13,14,16,18,20]} suffix=" pt" onChange={size=>changeFormat({size})}/>
          <NumberField label="Line spacing" value={format.leading} options={[1,1.15,1.2,1.25,1.3,1.4,1.45,1.5,1.75,2,2.25]} suffix="×" onChange={leading=>changeFormat({leading})}/>
          <label>Alignment<select value={design.alignment} onChange={event=>patch({alignment:event.target.value as InteriorDesign["alignment"]})}><option value="justify">Justified</option><option value="left">Left aligned</option></select></label>
          <label>Paper<select value={design.paper} onChange={event=>patch({paper:event.target.value as InteriorDesign["paper"]})}><option value="cream">Warm cream</option><option value="white">White</option></select></label>
          <NumberField label="Paragraph indent" value={design.indent} options={[0,.15,.18,.2,.22,.23,.25,.3,.4,.5]} suffix=" in" onChange={indent=>patch({indent})}/>
          <NumberField label="Paragraph spacing" value={design.paragraphGap} options={[0,2,3,4,6,8,10,12,15,18]} suffix=" pt" onChange={paragraphGap=>patch({paragraphGap})}/>
          <div className={styles.full}><Toggle label="Indent the first paragraph after a heading or scene break" checked={design.openingIndent} onChange={openingIndent=>patch({openingIndent})}/></div>
          <div className={styles.full}><Toggle label="Auto-format paragraphs" checked={design.autoFormat} onChange={autoFormat=>patch({autoFormat})}/><p className={styles.designHelp}>Treat line breaks as paragraphs and clean up pasted whitespace in the preview only. Existing manuscript text is unchanged.</p></div>
          <label className={styles.full}>Scene break style<select value={design.sceneBreaks} onChange={event=>patch({sceneBreaks:event.target.value as InteriorDesign["sceneBreaks"]})}><option value="original">Original text</option><option value="stars">✦ ✦ ✦</option><option value="diamond">◇</option></select></label>
        </div>
        <div className={styles.designIntro}><h4>Chapter opening</h4></div>
        <div className={styles.designFields}>
          <div className={styles.full}><FontField label="Chapter title typeface" value={design.headingFont} onChange={headingFont=>patch({headingFont})}/></div>
          <NumberField label="Title size" value={design.headingSize} options={[10,12,14,16,18,19,20,21,22,23,24,25,26,28,30,32,36]} suffix=" pt" onChange={headingSize=>patch({headingSize})}/>
          <label>Space above title<select value={design.chapterDrop} onChange={event=>patch({chapterDrop:Number(event.target.value)})}>{[...new Set([0,.05,.08,.1,.12,.13,.14,.15,.18,.2,.22,design.chapterDrop])].sort((a,b)=>a-b).map(value=><option key={value} value={value}>{Math.round(value*100)}% of page</option>)}</select></label>
          <div className={styles.full}><Toggle label="Start each chapter on a right-hand page" checked={design.rectoStart} onChange={rectoStart=>patch({rectoStart})}/></div>
        </div>
        <div className={styles.designIntro}><h4>Margins</h4><p>Inside and outside margins mirror across facing pages.</p></div>
        <div className={styles.designFields}>
          {([["marginInside","Inside / gutter"],["marginOutside","Outside"],["marginTop","Top"],["marginBottom","Bottom"]] as const).map(([key,label])=><NumberField key={key} label={label} value={design[key]} options={[.35,.4,.45,.5,.55,.6,.65,.7,.72,.75,.8,.85,.9,.95,1,1.1,1.25,1.5]} suffix=" in" onChange={value=>patch({[key]:value})}/>)}
        </div>
        <p className={styles.designHelp}>Typeface appearance depends on the fonts installed on your device. Preview pagination is an estimate, not a print-ready file.</p>
      </>}
      {tab === "art" && <>
        <div className={styles.designIntro}><h4>The finishing touch</h4><p>Choose an illustration for your book, or give this chapter its own detail.</p></div>
        <div className={styles.designTabs} aria-label="Artwork scope"><button type="button" aria-pressed={!chapterMode} onClick={()=>setArtScope("book")}>Entire book</button><button type="button" aria-pressed={chapterMode} disabled={!chapter} onClick={()=>setArtScope("chapter")}>This chapter</button></div>
        <div className={styles.chapterArtScope}>
          <span className={styles.scopeLabel}>{chapterMode ? "Editing this chapter" : "Editing the book default"}</span>
          <strong>{chapterMode && chapter ? chapter.title || "Untitled chapter" : motifNames[art.motif]}</strong>
          <small>{chapterMode ? hasOverride ? "Custom artwork for this chapter" : "Inherits the book artwork" : customChapterCount ? `${customChapterCount} ${customChapterCount===1?"chapter has":"chapters have"} separate artwork.` : "Applies to every chapter."}</small>
          {chapterMode && hasOverride && <button type="button" onClick={resetChapter}>Use book default</button>}
        </div>
        <div className={styles.motifGrid}>{ornamentMotifs.map(motif=><button type="button" key={motif} title={motifNames[motif]} aria-label={motifNames[motif]} aria-pressed={art.motif===motif} onClick={()=>updateArt({motif})}>
          {art.motif===motif && <span className={styles.artCheck} aria-hidden="true">✓</span>}
          <span className={styles.artSample}>{motif==="none"?<span className={styles.noArt} aria-hidden="true"><i/><i/><i/></span>:<BookOrnament motif={motif}/>}</span>
          <span className={styles.artName}>{motifNames[motif]}</span>
          <span className={styles.artState}>{art.motif===motif?"Current":"Select"}</span>
        </button>)}</div>
        <fieldset className={styles.artSettings} disabled={art.motif==="none"}>
          <legend>Placement &amp; detail</legend>
          <div className={styles.designFields}>
          <label className={styles.full}>Placement<select value={art.placement} onChange={event=>updateArt({placement:event.target.value as ChapterArt["placement"]})}><option value="heading">Under chapter title</option><option value="corners">Page corners</option><option value="watermark">Behind the text</option><option value="heading-corners">Title + corners</option><option value="heading-watermark">Title + watermark</option></select></label>
          {art.placement.includes("watermark") && <label className={styles.full}>Watermark strength · {Math.round(art.opacity*100)}%<input type="range" min={.06} max={.65} step={.01} value={art.opacity} onChange={event=>updateArt({opacity:Number(event.target.value)})}/></label>}
          {art.placement!=="heading"&&<div className={styles.full}><Toggle label="Repeat corner / watermark art on continuation pages" checked={art.everyPage} onChange={everyPage=>updateArt({everyPage})}/></div>}
          </div>
        </fieldset>
        {chapterMode&&<div className={styles.designFields}><label className={styles.full}>Optional chapter hint<textarea rows={3} maxLength={240} placeholder="A quiet clue beneath the title…" value={hasOverride?art.hint:""} onChange={event=>updateArt({hint:event.target.value})}/><small className={styles.designHelp}>Leave blank for a chapter without a hint.</small></label></div>}
        <p className={styles.designHelp}>{art.motif==="none" ? "Choose an illustration to set its placement." : "Use a subtle watermark to keep the words easy to read."}</p>
      </>}
    </div>
  </aside>;
}

