"use client";
import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { X } from "lucide-react";
import { COUNTRIES } from "@/lib/sources";
import { focusOn } from "@/lib/spatial";
import type { Source } from "@/lib/types";

/** Pick a country or paste a playlist. Slides over the channels; it is not a separate page. */
export default function SourcePanel({ current, onClose, onApply }: { current: Source; onClose: () => void; onApply: (s: Source) => void }) {
  const [url, setUrl] = useState(current.kind === "custom" ? current.value : "");
  const [error, setError] = useState("");
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => { focusOn(panel.current?.querySelector<HTMLElement>('[aria-current="true"]') ?? panel.current?.querySelector<HTMLElement>("[data-nav]"), true); }, []);

  const load = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const u = new URL(url.trim());
      if (!/^https?:$/.test(u.protocol)) throw new Error();
      onApply({ kind: "custom", value: u.toString(), label: u.hostname });
    } catch {
      setError("Enter the full address, starting with http:// or https://");
    }
  };

  return (
    <motion.div className="fixed inset-0 z-50 bg-rail/75" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
      <motion.div
        ref={panel} role="dialog" aria-modal="true" aria-labelledby="src-title" data-scope="source"
        onClick={(e) => e.stopPropagation()}
        className="absolute inset-y-0 right-0 flex w-full max-w-[34rem] flex-col bg-ground pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]"
        initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={{ duration: 0.3, ease: [0.2, 0.8, 0.2, 1] }}
      >
        <div className="flex items-center justify-between px-6 pb-4 pt-6">
          <h2 id="src-title" className="font-display text-xl font-extrabold">Change playlist</h2>
          <button data-nav onClick={onClose} aria-label="Close" className="rounded-xl p-2.5 text-muted hover:text-ink"><X className="h-5 w-5" /></button>
        </div>
        <form onSubmit={load} className="px-6 pb-5">
          <label htmlFor="m3u" className="text-xs font-semibold text-muted">Your own playlist address (M3U)</label>
          <div className="mt-2 flex gap-2">
            <input
              id="m3u" data-nav value={url} onChange={(e) => { setUrl(e.target.value); setError(""); }} inputMode="url" autoComplete="off"
              placeholder="https://example.com/list.m3u" className="h-11 min-w-0 flex-1 rounded-xl bg-raised px-4 text-base md:text-sm placeholder:text-muted"
            />
            <button data-nav className="btn btn-main">Load</button>
          </div>
          {error && <p role="alert" className="mt-2 text-sm font-medium text-osd">{error}</p>}
        </form>
        <h3 className="px-6 pb-2 text-xs font-semibold text-muted">Or channels from a country</h3>
        <div data-group="countries" className="grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-2 overflow-y-auto px-6 pb-8 pt-1">
          {COUNTRIES.map((c) => {
            const on = current.kind === "country" && current.value === c.code;
            return (
              <button
                key={c.code} data-nav aria-current={on} onClick={() => onApply({ kind: "country", value: c.code, label: c.name })}
                className={`h-12 truncate rounded-xl px-4 text-left text-sm font-semibold transition-colors ${on ? "bg-osd text-rail focus-visible:outline-white" : "bg-raised hover:bg-[#2c2c35]"}`}
              >{c.name}</button>
            );
          })}
        </div>
      </motion.div>
    </motion.div>
  );
}
