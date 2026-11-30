"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/admin/icons";

export function HomeNavigation() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); document.getElementById("gf-menu-toggle")?.focus(); } };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [open]);
  return <div className="gf-navigation"><button id="gf-menu-toggle" className="gf-menu-toggle" type="button" aria-expanded={open} aria-controls="gf-navigation-links" onClick={() => setOpen(!open)}><Icon name={open ? "close" : "menu"} size={21} /><span>{open ? "Close" : "Menu"}</span></button><nav id="gf-navigation-links" className={`gf-nav${open ? " is-open" : ""}`} aria-label="Main navigation"><a href="#services" onClick={() => setOpen(false)}>Services</a><a href="#work" onClick={() => setOpen(false)}>Our work</a><a href="#about" onClick={() => setOpen(false)}>About</a><a className="gf-nav-hub" href="/admin/login">Hub sign in</a><a className="gf-button gf-nav-cta" href="#contact" onClick={() => setOpen(false)}>Start a project</a></nav></div>;
}
