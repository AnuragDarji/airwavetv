"use client";
import { memo, useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { ChevronRight, Heart, ListVideo, Plus, Search, X } from "lucide-react";
import Plate from "./Plate";
import Clock from "./Clock";
import { iconFor } from "@/lib/categories";
import { MY_VIEW } from "@/lib/library";
import type { PanelTab } from "./SourcePanel";
import type { Category, Channel, Source, ViewKey } from "@/lib/types";

const PAGE = 60;

type Props = {
  hidden: boolean;
  source: Source;
  loading: boolean;
  error: string;
  categories: Category[];
  view: ViewKey;
  title: string;
  list: Channel[];
  query: string;
  current: Channel | null;
  favorites: Set<string>;
  onView: (v: ViewKey) => void;
  onQuery: (q: string) => void;
  onOpen: (c: Channel, from?: DOMRect) => void;
  onReturn: () => void;
  onStop: () => void;
  onSource: (tab: PanelTab) => void;
  onRetry: () => void;
};

export default function Browse(p: Props) {
  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(PAGE);

  useEffect(() => { root.current?.toggleAttribute("inert", p.hidden); }, [p.hidden]);
  useEffect(() => { setShown(PAGE); scroller.current?.scrollTo({ top: 0 }); }, [p.view, p.query, p.source]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && setShown((n) => n + PAGE), { root: scroller.current, rootMargin: "900px" });
    io.observe(el);
    return () => io.disconnect();
  }, [p.list, p.loading, shown]);

  return (
    <div
      ref={root}
      data-scope="browse"
      className={`fixed inset-0 flex flex-col bg-ground transition-[opacity,visibility] duration-300 md:flex-row ${p.hidden ? "invisible opacity-0" : "opacity-100"}`}
    >
      {/* Categories: a rail on TV and desktop, a strip on phones */}
      <aside className="flex shrink-0 flex-col bg-rail pt-[env(safe-area-inset-top)] md:w-[clamp(13rem,18vw,19rem)] md:pl-[env(safe-area-inset-left)]">
        <div className="flex items-center justify-between px-4 pb-1 pt-3 md:px-6 md:pb-4 md:pt-7">
          <span className="wide font-display text-base font-extrabold leading-none md:text-lg">Airwave TV</span>
          <button data-nav onClick={() => p.onSource("playlists")} aria-label={`Playlists. Open now: ${p.source.label}`} className="flex h-11 min-w-0 max-w-[55%] items-center gap-2 rounded-xl bg-raised pl-3 pr-2 text-[13px] font-semibold md:hidden">
            <ListVideo className="h-4 w-4 shrink-0 text-osd" /> <span className="truncate">{p.source.label}</span> <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
          </button>
        </div>

        <nav
          data-group="rail" aria-label="Categories"
          className="no-scrollbar flex gap-1 overflow-x-auto px-3 py-2 md:min-h-0 md:flex-1 md:flex-col md:overflow-y-auto md:py-1"
        >
          {p.categories.map((c) => {
            const Icon = iconFor(c.key);
            const on = c.key === p.view;
            return (
              <button
                key={c.key} data-nav aria-current={on} onClick={() => p.onView(c.key)}
                className={`relative flex h-10 shrink-0 items-center gap-2.5 rounded-xl px-3 text-[13px] font-semibold transition-colors focus-visible:!outline-offset-[-3px] md:h-11 md:gap-3 ${on ? "text-rail" : "text-muted hover:text-ink"}`}
              >
                {on && <motion.span layoutId="rail-on" className="absolute inset-0 rounded-xl bg-osd" transition={{ type: "spring", stiffness: 520, damping: 42 }} />}
                <Icon className="relative h-[18px] w-[18px] shrink-0" />
                <span className="relative truncate">{c.label}</span>
                <span className="relative ml-auto text-[11px] font-medium tabular-nums opacity-70 max-md:hidden">{c.count}</span>
              </button>
            );
          })}
        </nav>

        <div data-group="rail-foot" className="hidden flex-col gap-2 p-3 md:flex">
          {p.current && (
            <div className="appear">
              {/* The picture shrinks into this slot while you browse */}
              <button data-nav onClick={p.onReturn} aria-label={`Back to ${p.current.name}`} className="block w-full rounded-xl">
                <span data-slot className="block w-full" style={{ aspectRatio: "var(--screen, 16/9)" }} />
              </button>
              <div className="flex items-center gap-2 pl-1 pt-1.5">
                <span className="min-w-0 flex-1 truncate text-xs font-semibold">{p.current.number}&ensp;{p.current.name}</span>
                <button data-nav onClick={p.onStop} aria-label="Turn off" title="Turn off" className="rounded-lg p-2 text-muted hover:text-ink"><X className="h-4 w-4" /></button>
              </div>
            </div>
          )}
          <button data-nav onClick={() => p.onSource("playlists")} aria-label={`Playlists. Open now: ${p.source.label}`} className="flex items-center gap-3 rounded-2xl bg-raised p-2 pr-3 text-left transition-colors hover:bg-[#2c2c35]">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-signal text-osd"><ListVideo className="h-[18px] w-[18px]" /></span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold">{p.source.label}</span>
              <span className="block text-[11px] text-muted">Change playlist</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
          </button>
          <p className="px-3 pb-1 text-xs text-muted">Made by Anurag</p>
        </div>
      </aside>

      <main ref={scroller} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 pb-10 md:px-9 md:pr-[max(2.25rem,env(safe-area-inset-right))]">
        <header data-group="head" className="flex flex-wrap items-center gap-x-6 gap-y-3 pb-4 pt-4 md:flex-nowrap md:pb-6 md:pt-7">
          <h1 className="min-w-0 flex-1 truncate font-display text-xl font-extrabold leading-tight md:text-[clamp(1.35rem,2.1vw,2.1rem)]">{p.title}</h1>
          {p.view === MY_VIEW && (
            <button data-nav onClick={() => p.onSource("streams")} className="btn"><Plus className="h-4 w-4" /> Add or edit</button>
          )}
          <div className="relative w-full md:w-[clamp(11rem,21vw,20rem)]">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              data-nav value={p.query} onChange={(e) => p.onQuery(e.target.value)} type="search" enterKeyHint="search"
              placeholder="Channel name" aria-label="Search channels"
              className="h-11 w-full rounded-xl bg-raised pl-10 pr-10 text-base font-medium md:text-sm placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
            />
            {p.query && (
              <button onClick={() => p.onQuery("")} aria-label="Clear search" className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-2 text-muted hover:text-ink"><X className="h-4 w-4" /></button>
            )}
          </div>
          <Clock className="text-sm font-semibold text-muted max-md:hidden" />
        </header>

        {p.loading ? (
          <div role="status" aria-label={`Loading channels for ${p.source.label}`} className="tiles">
            {Array.from({ length: 24 }, (_, i) => (
              <div key={i} className="breathe" style={{ animationDelay: `${(i % 8) * 70}ms` }}>
                <div className="aspect-[16/10] rounded-tube bg-raised" />
                <div className="mt-2.5 h-3.5 w-2/3 rounded bg-raised" />
              </div>
            ))}
          </div>
        ) : p.error ? (
          <Note title="The channel list did not load" text={p.error}>
            <button data-nav data-nav-first onClick={p.onRetry} className="btn btn-main">Try again</button>
            <button data-nav onClick={() => p.onSource("playlists")} className="btn">Change playlist</button>
          </Note>
        ) : !p.list.length ? (
          p.query ? <Note title={`No channel matches “${p.query}”`} text="Check the spelling, or look in All channels." />
          : p.view === "favorites" ? <Note title="No favorites yet" text="Open a channel and press the heart to keep it here." />
          : p.view === MY_VIEW ? (
            <Note title="Save your own streams" text="Add a stream address, or press the bookmark while watching any channel. Your streams stay here when you change playlist.">
              <button data-nav data-nav-first onClick={() => p.onSource("streams")} className="btn btn-main"><Plus className="h-4 w-4" /> Add a stream</button>
            </Note>
          )
          : <Note title="Nothing watched yet" text="Channels you watch will appear here." />
        ) : (
          <div key={p.view} data-group="tiles" className="tiles appear">
            {p.list.slice(0, shown).map((c, i) => (
              <Tile key={c.id} c={c} first={i === 0} on={p.current?.id === c.id} fav={p.favorites.has(c.id)} onOpen={p.onOpen} />
            ))}
          </div>
        )}
        {!p.loading && shown < p.list.length && <div ref={sentinel} className="h-10" aria-hidden />}
      </main>

      {/* Phone: the picture sits in a bar at the bottom while you browse */}
      {p.current && (
        <div className="flex shrink-0 items-center gap-3 bg-rail p-2 pb-[max(.5rem,env(safe-area-inset-bottom))] md:hidden">
          <button onClick={p.onReturn} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left" aria-label={`Back to ${p.current.name}`}>
            <span data-slot className="block w-28 shrink-0" style={{ aspectRatio: "var(--screen, 16/9)" }} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{p.current.name}</span>
              <span className="block text-xs text-muted">Channel {p.current.number}</span>
            </span>
          </button>
          <button onClick={p.onStop} aria-label="Turn off" className="rounded-xl p-3 text-muted"><X className="h-5 w-5" /></button>
        </div>
      )}
    </div>
  );
}

const Tile = memo(function Tile({ c, on, fav, first, onOpen }: {
  c: Channel; on: boolean; fav: boolean; first: boolean; onOpen: (c: Channel, from?: DOMRect) => void;
}) {
  return (
    <button
      data-nav data-nav-first={first ? "" : undefined} data-ch={c.id} className="tile"
      aria-label={`Channel ${c.number}, ${c.name}${fav ? ", favorite" : ""}`}
      onClick={(e) => onOpen(c, e.currentTarget.querySelector(".tile-plate")?.getBoundingClientRect())}
    >
      <Plate name={c.name} logo={c.logo} className="tile-plate aspect-[16/10] w-full rounded-tube" />
      <span className="mt-2 flex items-baseline gap-2 px-0.5 md:mt-3">
        <span className={`font-display text-[11px] font-bold tabular-nums md:text-[13px] ${on ? "text-osd" : "text-muted"}`}>{c.number}</span>
        <span className="min-w-0 flex-1 truncate text-[11px] font-semibold md:text-[13px]">{c.name}</span>
        {fav && <Heart className="h-3 w-3 shrink-0 self-center fill-live text-live" />}
      </span>
    </button>
  );
});

function Note({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="appear max-w-lg pt-[8vh]">
      <h2 className="font-display text-lg font-bold">{title}</h2>
      <p className="mt-2 text-sm text-muted">{text}</p>
      {children && <div className="mt-6 flex flex-wrap gap-3">{children}</div>}
    </div>
  );
}
