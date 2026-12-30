"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import Browse from "./Browse";
import Watch, { type WatchHandle } from "./Watch";
import SourcePanel, { type PanelTab } from "./SourcePanel";
import { readKey } from "@/lib/remote";
import { focusOn, moveFocus } from "@/lib/spatial";
import { useLocalStorage } from "@/lib/useLocalStorage";
import { DEFAULT_SOURCE, sourceUrl } from "@/lib/sources";
import { MY_VIEW, withSaved } from "@/lib/library";
import type { Category, Channel, SavedStream, Source, ViewKey } from "@/lib/types";

/** A channel counts as "recent" after this long, so flicking past does not fill the list. */
const RECENT_MS = 6000;
const isMisc = (k: string) => /^(uncategorized|undefined)$/i.test(k);

export default function App() {
  const [source, setSource, ready] = useLocalStorage<Source>("source", DEFAULT_SOURCE);
  const [favorites, setFavorites] = useLocalStorage<string[]>("favorites", []);
  const [recent, setRecent] = useLocalStorage<string[]>("recent", []);
  const [streams, setStreams] = useLocalStorage<SavedStream[]>("myStreams", []);
  const [playlists, setPlaylists] = useLocalStorage<Source[]>("myPlaylists", []);

  /** The loaded playlist, without your saved streams. */
  const [loaded, setLoaded] = useState<Channel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  const [view, setView] = useState<ViewKey>("all");
  const [query, setQuery] = useState("");
  const [current, setCurrent] = useState<Channel | null>(null);
  const [watching, setWatching] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [panelTab, setPanelTab] = useState<PanelTab>("playlists");
  const [dir, setDir] = useState<1 | -1 | 0>(0);
  const [origin, setOrigin] = useState<DOMRect | null>(null);
  /** The list Up / Down walks through: whatever was on screen when the channel was opened. */
  const [zap, setZap] = useState<{ view: ViewKey; list: Channel[] }>({ view: "all", list: [] });

  // A playlist address loaded before playlists could be saved: keep it, once.
  useEffect(() => {
    if (!ready || source.kind !== "custom") return;
    try { if (localStorage.getItem("myPlaylists") === null) setPlaylists([source]); } catch {}
  }, [ready, source, setPlaylists]);

  useEffect(() => {
    if (!ready) return;
    const ctrl = new AbortController();
    setLoading(true);
    setError("");
    fetch(`/api/playlist?url=${encodeURIComponent(sourceUrl(source))}`, { signal: ctrl.signal })
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || "Check your connection and try again.");
        setLoaded(data.channels as Channel[]);
        setView((v) => (v === MY_VIEW ? v : "all"));
      })
      .catch((e) => {
        if (e.name !== "AbortError") { setLoaded([]); setError(e.message || "Check your connection and try again."); }
      })
      .finally(() => !ctrl.signal.aborted && setLoading(false));
    return () => ctrl.abort();
  }, [source, ready, reload]);

  /* ---------- lists ---------- */
  const { all: channels, mine } = useMemo(() => withSaved(loaded, streams), [loaded, streams]);
  const byId = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);
  const favSet = useMemo(() => new Set(favorites), [favorites]);
  const channelsIn = useCallback((v: ViewKey): Channel[] => {
    if (v === "favorites") return channels.filter((c) => favSet.has(c.id));
    if (v === MY_VIEW) return mine;
    if (v === "recent") return recent.map((id) => byId.get(id)).filter((c): c is Channel => !!c);
    if (v.startsWith("c:")) return channels.filter((c) => c.categories.includes(v.slice(2)));
    return channels;
  }, [channels, favSet, recent, byId, mine]);

  const categories = useMemo<Category[]>(() => {
    const m = new Map<string, number>();
    channels.forEach((c) => c.categories.forEach((k) => m.set(k, (m.get(k) ?? 0) + 1)));
    const own = [...m]
      .sort((a, b) => Number(isMisc(a[0])) - Number(isMisc(b[0])) || b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([k, count]) => ({ key: `c:${k}`, label: isMisc(k) ? "Other" : k, count }));
    return [
      { key: "all", label: "All channels", count: channels.length },
      { key: "favorites", label: "Favorites", count: channelsIn("favorites").length },
      { key: MY_VIEW, label: "My streams", count: mine.length },
      { key: "recent", label: "Recent", count: channelsIn("recent").length },
      ...own,
    ];
  }, [channels, channelsIn, mine]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = channelsIn(view);
    return q ? base.filter((c) => c.name.toLowerCase().includes(q) || String(c.number) === q) : base;
  }, [channelsIn, view, query]);

  /* ---------- tuning ---------- */
  const open = useCallback((c: Channel, from?: DOMRect) => {
    setOrigin(from ?? null);
    setDir(0);
    setZap({ view, list });
    setCurrent(c);
    setWatching(true);
  }, [view, list]);

  const step = useCallback((d: 1 | -1) => {
    if (!current) return;
    const l = zap.list.some((c) => c.id === current.id) ? zap.list : channels;
    if (l.length < 2) return;
    const i = l.findIndex((c) => c.id === current.id);
    setDir(d);
    setCurrent(l[(i + d + l.length) % l.length]);
  }, [current, zap, channels]);

  const near = (d: 1 | -1) => {
    if (!current) return undefined;
    const l = zap.list.some((c) => c.id === current.id) ? zap.list : channels;
    if (l.length < 2) return undefined;
    return l[(l.findIndex((c) => c.id === current.id) + d + l.length) % l.length];
  };

  const pick = useCallback((c: Channel, v: ViewKey) => {
    if (current && c.id !== current.id) setDir(c.number > current.number ? 1 : -1);
    setZap({ view: v, list: channelsIn(v) });
    setCurrent(c);
  }, [current, channelsIn]);

  const dialTo = useCallback((n: number) => {
    const c = channels[n - 1];
    if (!c) return false;
    setDir(current ? (c.number > current.number ? 1 : -1) : 0);
    if (!zap.list.some((x) => x.id === c.id)) setZap({ view: "all", list: channels });
    setOrigin(null);
    setCurrent(c);
    setWatching(true);
    return true;
  }, [channels, current, zap]);

  useEffect(() => {
    if (!current) return;
    const id = current.id;
    const t = window.setTimeout(() => setRecent((r) => [id, ...r.filter((x) => x !== id)].slice(0, 30)), RECENT_MS);
    return () => window.clearTimeout(t);
  }, [current, setRecent]);

  const toggleFav = useCallback(() => {
    if (!current) return;
    const id = current.id;
    setFavorites((f) => (f.includes(id) ? f.filter((x) => x !== id) : [id, ...f]));
  }, [current, setFavorites]);

  const savedSet = useMemo(() => new Set(streams.map((s) => s.url)), [streams]);
  const toggleSaved = useCallback(() => {
    if (!current) return;
    const { url, name, logo } = current;
    setStreams((l) => (l.some((s) => s.url === url) ? l.filter((s) => s.url !== url) : [{ url, name, logo }, ...l]));
  }, [current, setStreams]);

  const openPanel = useCallback((tab: PanelTab) => { setPanelTab(tab); setSourceOpen(true); }, []);

  /* ---------- Back: the remote's Back button arrives as browser history on Android TV and Fire TV ---------- */
  const watch = useRef<WatchHandle>(null);
  const deep = watching || sourceOpen;
  const guard = useRef(false);
  const arm = () => { if (!guard.current) { guard.current = true; window.history.pushState({ airwave: 1 }, ""); } };
  useEffect(() => { if (deep) arm(); }, [deep]);

  const leaveWatch = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    setWatching(false);
    // Land on the tile you were watching, or on the small picture if that tile is not in this list.
    window.setTimeout(() => {
      const root = document.querySelector<HTMLElement>('[data-scope="browse"]');
      const tile = root?.querySelector<HTMLElement>(`[data-ch="${CSS.escape(current?.id ?? "")}"]`);
      focusOn(tile ?? root?.querySelector<HTMLElement>("button:has([data-slot])"), true);
    }, 60);
  }, [current]);

  /** The on-screen "All channels" button leaves in one go; the remote's Back closes one layer at a time. */
  const leaving = useRef(false);
  const goBack = useRef<() => void>(() => {});
  goBack.current = () => {
    if (sourceOpen) { setSourceOpen(false); if (watching) arm(); return; }
    if (watching) { if (!leaving.current && watch.current?.back()) arm(); else leaveWatch(); }
    leaving.current = false;
  };
  useEffect(() => {
    const onPop = () => { if (!guard.current) return; guard.current = false; goBack.current(); };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  // Every other way of going back takes the same road, so history stays tidy.
  const back = useCallback(() => { if (guard.current) window.history.back(); else goBack.current(); }, []);

  /** Play a saved stream straight from the panel. */
  const playSaved = (s: SavedStream, from?: DOMRect) => {
    const c = mine.find((x) => x.id === s.url);
    if (!c) return;
    back(); // closes the panel; the picture keeps its own Back step
    setView(MY_VIEW);
    setQuery("");
    setOrigin(from ?? null);
    setDir(0);
    setZap({ view: MY_VIEW, list: mine });
    setCurrent(c);
    setWatching(true);
  };

  /* ---------- number entry ---------- */
  const [dial, setDial] = useState("");
  const [miss, setMiss] = useState("");
  const dialTimer = useRef(0);
  const missTimer = useRef(0);
  const commit = (value: string) => {
    window.clearTimeout(dialTimer.current);
    setDial("");
    const n = parseInt(value, 10);
    if (!n) return;
    if (!dialTo(n)) {
      setMiss(value);
      window.clearTimeout(missTimer.current);
      missTimer.current = window.setTimeout(() => setMiss(""), 1800);
    }
  };
  const typeDigit = (d: string) => {
    if (!channels.length) return;
    const next = (dial + d).slice(-5);
    setMiss("");
    setDial(next);
    window.clearTimeout(dialTimer.current);
    // No longer number can start with these digits: tune right away.
    const full = parseInt(next, 10) * 10 > channels.length;
    dialTimer.current = window.setTimeout(() => commitRef.current(next), full ? 450 : 1600);
  };
  const commitRef = useRef(commit);
  commitRef.current = commit;

  /* ---------- one key handler for every remote ---------- */
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {});
  onKey.current = (e) => {
    const a = readKey(e);
    if (!a) return;
    const used = () => { e.preventDefault(); e.stopPropagation(); };
    const t = e.target as HTMLElement | null;
    const typing = t instanceof HTMLInputElement;

    if (typing) {
      if (a.type === "move" && (a.dir === "up" || a.dir === "down")) {
        const scope = t.closest<HTMLElement>("[data-scope]");
        if (scope && moveFocus(scope, a.dir)) used();
      } else if (e.key === "Escape") { used(); if (sourceOpen) back(); else t.blur(); }
      return;
    }

    if (sourceOpen) {
      const scope = document.querySelector<HTMLElement>('[data-scope="source"]');
      if (a.type === "move" && scope) { used(); moveFocus(scope, a.dir, e.repeat); }
      else if (a.type === "back") { used(); back(); }
      return;
    }

    if (a.type === "digit") { used(); if (!e.repeat) typeDigit(a.digit); return; }
    if (dial) {
      if (a.type === "ok") { used(); commit(dial); return; }
      if (a.type === "back") {
        used();
        const next = e.key === "Backspace" ? dial.slice(0, -1) : "";
        window.clearTimeout(dialTimer.current);
        setDial(next);
        if (next) dialTimer.current = window.setTimeout(() => commitRef.current(next), 1600);
        return;
      }
    }

    if (watching) {
      if (a.type === "back") { used(); back(); return; }
      if (watch.current?.key(a, e.repeat)) used();
      return;
    }

    // Browsing
    const scope = document.querySelector<HTMLElement>('[data-scope="browse"]');
    if (a.type === "move" && scope) { used(); moveFocus(scope, a.dir, e.repeat); }
    else if ((a.type === "channelUp" || a.type === "channelDown") && scope && e.key.startsWith("Page")) {
      used();
      for (let i = 0; i < 3; i++) moveFocus(scope, a.type === "channelUp" ? "up" : "down", true);
    } else if (a.type === "back" && current && e.key !== "Backspace") { used(); setOrigin(null); setWatching(true); }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => onKey.current(e);
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, []);

  const typed = dial || miss;
  const match = dial ? channels[parseInt(dial, 10) - 1] : undefined;

  return (
    <MotionConfig reducedMotion="user">
      <Browse
        hidden={watching} source={source} loading={loading && view !== MY_VIEW} error={view === MY_VIEW ? "" : error} categories={categories}
        view={view} title={categories.find((c) => c.key === view)?.label ?? "All channels"} list={list} query={query}
        current={current} favorites={favSet}
        onView={setView} onQuery={setQuery} onOpen={open}
        onReturn={() => { setOrigin(null); setWatching(true); }} onStop={() => setCurrent(null)}
        onSource={openPanel} onRetry={() => setReload((n) => n + 1)}
      />

      {current && (
        <Watch
          ref={watch} mini={!watching} channel={current} dir={dir} origin={origin}
          above={near(1)} below={near(-1)} categories={categories} channelsIn={channelsIn} zapView={zap.view}
          favorites={favSet} saved={savedSet} onZap={step} onPick={pick} onFavorite={toggleFav} onSave={toggleSaved} onBack={() => { leaving.current = true; back(); }}
        />
      )}

      <AnimatePresence>
        {sourceOpen && (
          <SourcePanel
            key="source" tab={panelTab} onTab={setPanelTab} current={source} playlists={playlists} streams={streams}
            onPlaylists={setPlaylists} onStreams={setStreams} onPlay={playSaved} onClose={back}
            onApply={(s) => { back(); setCurrent(null); setQuery(""); setView("all"); setSource(s); }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {typed && (
          <motion.div
            key="dial" role="status" className="pointer-events-none fixed right-[4vw] top-[5vh] z-[60] rounded-2xl bg-rail/90 px-6 py-4 text-right"
            initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}
          >
            <p className="wide font-display text-[clamp(2.25rem,5.5vw,5.5rem)] font-extrabold leading-none tabular-nums text-osd">{typed}</p>
            <p className="mt-1 max-w-[40vw] truncate text-sm font-semibold">{miss ? "No channel with this number" : match?.name ?? "\u00a0"}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
