"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Heart } from "lucide-react";
import Plate from "./Plate";
import { iconFor } from "@/lib/categories";
import type { Category, Channel, ViewKey } from "@/lib/types";

const ROW = 60;
const OVER = 10;

/** The channel list over (or, on a phone, under) the picture. Rows are windowed, so huge playlists stay quick. */
export default function Guide({ docked, categories, channelsIn, view, current, favorites, onView, onPick }: {
  docked: boolean;
  categories: Category[];
  channelsIn: (v: ViewKey) => Channel[];
  view: ViewKey;
  current: Channel;
  favorites: Set<string>;
  onView: (v: ViewKey) => void;
  onPick: (c: Channel) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const [h, setH] = useState(600);
  const list = useMemo(() => channelsIn(view), [channelsIn, view]);
  const at = list.findIndex((c) => c.id === current.id);

  // Open with the channel you are watching in the middle.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    setH(el.clientHeight);
    el.scrollTop = at < 0 ? 0 : at * ROW - el.clientHeight / 2 + ROW / 2;
    setTop(el.scrollTop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);
  // Follow along when the channel changes under a docked list.
  useEffect(() => {
    const el = box.current;
    if (!el || at < 0 || !docked) return;
    const y = at * ROW;
    if (y < el.scrollTop || y > el.scrollTop + el.clientHeight - ROW) el.scrollTo({ top: y - el.clientHeight / 2, behavior: "smooth" });
  }, [at, docked]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setH(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const from = Math.max(0, Math.floor(top / ROW) - OVER);
  const to = Math.min(list.length, Math.ceil((top + h) / ROW) + OVER);

  return (
    <div data-scope="guide" className={docked ? "flex min-h-0 flex-1 flex-col" : "flex h-full"}>
      <nav
        data-group="guide-cats" aria-label="Categories"
        className={docked
          ? "no-scrollbar flex shrink-0 gap-1 overflow-x-auto px-3 py-2"
          : "no-scrollbar flex w-[clamp(11.5rem,17vw,16rem)] shrink-0 flex-col gap-1 overflow-y-auto bg-rail p-3 pt-6"}
      >
        {categories.map((c) => {
          const Icon = iconFor(c.key);
          const on = c.key === view;
          return (
            <button
              key={c.key} data-nav aria-current={on} onClick={() => onView(c.key)}
              className={`flex h-10 shrink-0 items-center gap-2.5 rounded-xl px-3 text-[13px] font-semibold transition-colors focus-visible:!outline-offset-[-3px] ${on ? "bg-osd text-rail" : "text-muted hover:text-ink"}`}
            >
              <Icon className="h-[18px] w-[18px] shrink-0" /><span className="truncate">{c.label}</span>
            </button>
          );
        })}
      </nav>
      <div ref={box} onScroll={(e) => setTop(e.currentTarget.scrollTop)} data-group="guide-list" className="relative min-h-0 min-w-0 flex-1 overflow-y-auto">
        {!list.length && <p className="p-6 text-sm text-muted">No channels here yet.</p>}
        <ul key={view} className="appear relative" style={{ height: list.length * ROW }}>
          {list.slice(from, to).map((c, i) => {
            const on = c.id === current.id;
            return (
              <li key={c.id} className="absolute inset-x-0 px-2" style={{ top: (from + i) * ROW, height: ROW }}>
                <button
                  data-nav data-nav-first={on ? "" : undefined} aria-current={on} onClick={() => onPick(c)}
                  className={`group flex h-full w-full items-center gap-3 rounded-xl px-3 text-left focus-visible:bg-osd focus-visible:text-rail focus-visible:!outline-none ${on ? "bg-white/10" : "hover:bg-white/5"}`}
                >
                  <span className={`w-11 shrink-0 text-right font-display text-sm font-bold tabular-nums group-focus-visible:text-rail ${on ? "text-osd" : "text-muted"}`}>{c.number}</span>
                  <Plate name={c.name} logo={c.logo} pad="p-1" text="text-[8px]" className="h-10 w-16 shrink-0 rounded-tube" />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{c.name}</span>
                  {favorites.has(c.id) && <Heart className="h-3.5 w-3.5 shrink-0 fill-live text-live" />}
                  {c.quality && <span className="shrink-0 text-xs tabular-nums text-muted group-focus-visible:text-rail">{c.quality}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
