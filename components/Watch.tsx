"use client";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft, Bookmark, ChevronDown, ChevronUp, Heart, List, Maximize, Minimize, Pause, PictureInPicture2, Play, Ratio, Volume2, VolumeX,
} from "lucide-react";
import Plate from "./Plate";
import Clock from "./Clock";
import Guide from "./Guide";
import { useStream } from "@/lib/useStream";
import { focusOn, moveFocus } from "@/lib/spatial";
import { useLocalStorage } from "@/lib/useLocalStorage";
import type { Action } from "@/lib/remote";
import type { Category, Channel, ViewKey } from "@/lib/types";

/** How long the info bar (and the Live mark in it) stays up. */
const INFO_MS = 4000;
const CONTROLS_MS = 6000;

type Osd = "none" | "info" | "controls" | "guide";

/** Picture sizes. `ratio` forces the picture into that shape; the others fill the screen in different ways. */
const SIZES: { key: string; label: string; fit: "contain" | "cover" | "fill"; ratio?: number }[] = [
  { key: "fit", label: "Fit screen", fit: "contain" },
  { key: "fill", label: "Fill (crop)", fit: "cover" },
  { key: "stretch", label: "Stretch", fit: "fill" },
  { key: "16:9", label: "16:9", fit: "fill", ratio: 16 / 9 },
  { key: "4:3", label: "4:3", fit: "fill", ratio: 4 / 3 },
  { key: "21:9", label: "21:9", fit: "fill", ratio: 21 / 9 },
];

export type WatchHandle = {
  /** Handle a remote action. Returns true when it was used. */
  key: (a: Action, repeat: boolean) => boolean;
  /** Close the top layer. Returns false when only the picture is left. */
  back: () => boolean;
};

type Props = {
  mini: boolean;
  channel: Channel;
  dir: 1 | -1 | 0;
  above?: Channel;
  below?: Channel;
  origin: DOMRect | null;
  categories: Category[];
  channelsIn: (v: ViewKey) => Channel[];
  zapView: ViewKey;
  favorites: Set<string>;
  /** Addresses in My streams. */
  saved: Set<string>;
  onZap: (dir: 1 | -1) => void;
  onPick: (c: Channel, view: ViewKey) => void;
  onFavorite: () => void;
  onSave: () => void;
  onBack: () => void;
};

const EASE = "cubic-bezier(.3,.9,.25,1)";

function useScreen() {
  const [s, set] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const on = () => set({ w: window.innerWidth, h: window.innerHeight });
    on();
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return s;
}

const Watch = forwardRef<WatchHandle, Props>(function Watch(p, ref) {
  const { channel, mini } = p;
  const s = useStream(channel.url);
  const { w, h } = useScreen();
  const docked = w > 0 && w < h && w < 900; // phone held upright: picture on top, list below
  const pic = docked ? { w, h: Math.round((w * 9) / 16) } : { w, h };

  const [osd, setOsd] = useState<Osd>("none");
  const [guideView, setGuideView] = useState<ViewKey>(p.zapView);
  const [fullscreen, setFullscreen] = useState(false);
  const [sizeKey, setSizeKey] = useLocalStorage<string>("pictureSize", "fit");
  const [sizing, setSizing] = useState(false); // the control bar is showing the picture sizes
  const size = SIZES.find((x) => x.key === sizeKey) ?? SIZES[0];
  const frame = !size.ratio ? { width: "100%", height: "100%" }
    : pic.w / pic.h > size.ratio ? { width: pic.h * size.ratio, height: pic.h }
    : { width: pic.w, height: pic.w / size.ratio };
  const [tips, setTips] = useLocalStorage<number>("tipsSeen", 0);
  const layer = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  const timer = useRef(0);

  /* ---------- on-screen display ---------- */
  const show = useCallback((o: Osd) => {
    window.clearTimeout(timer.current);
    setOsd(o);
    if (o === "info" || o === "controls") {
      timer.current = window.setTimeout(() => setOsd("none"), o === "info" ? INFO_MS : CONTROLS_MS);
    }
  }, []);
  const wake = useCallback(() => setOsd((o) => {
    if (o === "guide") return o;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOsd("none"), CONTROLS_MS);
    return "controls";
  }), []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // New channel, or picture just arrived: show the info bar for a few seconds.
  useEffect(() => {
    if (mini) { show("none"); return; }
    setOsd((o) => (o === "guide" ? o : o === "controls" ? o : "info"));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOsd((o) => (o === "guide" ? o : "none")), INFO_MS);
  }, [channel.id, mini, show, s.status === "playing"]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => setGuideView(p.zapView), [p.zapView]);
  useEffect(() => { if (mini || (!docked && osd !== "controls")) setSizing(false); }, [mini, docked, osd]);
  const showSizes = (on: boolean) => {
    setSizing(on);
    wake();
    const target = on ? '[data-controls] [aria-pressed="true"]' : "[data-controls] [data-size-button]";
    window.setTimeout(() => focusOn(layer.current?.querySelector<HTMLElement>(target), true), 40);
  };
  useEffect(() => { if (docked) setOsd((o) => (o === "guide" ? "none" : o)); }, [docked]);

  const openGuide = () => { if (docked) return; setGuideView(p.zapView); show("guide"); };
  // Put focus on the current channel once the list is on screen, and drop it when the list or controls close.
  useEffect(() => {
    if (mini) return;
    if (osd === "guide") {
      const t = window.setTimeout(() => layer.current?.querySelector<HTMLElement>('[data-scope="guide"] [data-nav-first]')?.focus({ preventScroll: true }), 30);
      return () => window.clearTimeout(t);
    }
    if (osd !== "controls") (document.activeElement as HTMLElement | null)?.blur?.();
  }, [osd, mini]);

  /* ---------- picture: tile -> full screen -> small slot ---------- */
  const placed = useRef(false);
  useLayoutEffect(() => {
    const el = picture.current;
    if (!el || !w) return;
    document.documentElement.style.setProperty("--screen", `${pic.w}/${pic.h}`);
    const at = (r: DOMRect) => {
      const k = Math.max(r.width / pic.w, 0.02);
      return { t: `translate3d(${r.left}px, ${r.top + (r.height - pic.h * k) / 2}px, 0) scale(${k})`, r: `${12 / k}px` };
    };
    if (!placed.current) {
      placed.current = true;
      if (p.origin) {
        const o = at(p.origin);
        el.style.transition = "none";
        el.style.transform = o.t;
        el.style.borderRadius = o.r;
        el.getBoundingClientRect(); // commit the start position
      }
    }
    const slot = mini ? [...document.querySelectorAll<HTMLElement>("[data-slot]")].map((x) => x.getBoundingClientRect()).find((r) => r.width) : null;
    const o = slot ? at(slot) : { t: "translate3d(0, 0, 0) scale(1)", r: "0px" };
    el.style.transition = `transform 460ms ${EASE}, border-radius 460ms ${EASE}`;
    el.style.transform = o.t;
    el.style.borderRadius = o.r;
  }, [mini, w, h, pic.w, pic.h]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- full screen, picture in picture ---------- */
  useEffect(() => {
    const on = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return; }
    const root = document.documentElement;
    if (root.requestFullscreen) {
      root.requestFullscreen()
        .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.("landscape"))
        .catch(() => {});
    } else (s.videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null)?.webkitEnterFullscreen?.(); // iPhone
  };
  const pip = async () => {
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await s.videoRef.current?.requestPictureInPicture();
    } catch {}
  };

  /* ---------- hardware media keys, lock screen, Bluetooth remotes ---------- */
  const zap = useRef(p.onZap);
  zap.current = p.onZap;
  const { setPlaying } = s;
  useEffect(() => {
    const ms = navigator.mediaSession;
    if (!ms) return;
    try {
      ms.metadata = new MediaMetadata({ title: channel.name, artist: `Channel ${channel.number}`, artwork: channel.logo ? [{ src: channel.logo }] : [] });
      ms.setActionHandler("nexttrack", () => zap.current(1));
      ms.setActionHandler("previoustrack", () => zap.current(-1));
      ms.setActionHandler("play", () => setPlaying(true));
      ms.setActionHandler("pause", () => setPlaying(false));
    } catch {}
    return () => {
      ms.metadata = null;
      (["nexttrack", "previoustrack", "play", "pause"] as const).forEach((a) => { try { ms.setActionHandler(a, null); } catch {} });
    };
  }, [channel, setPlaying]);

  /* ---------- remote ---------- */
  const back = () => {
    if (sizing) { showSizes(false); return true; }
    if (osd === "guide" || osd === "controls") { show("none"); return true; }
    return false;
  };
  const lastStep = useRef(0);
  const key = (a: Action, repeat: boolean) => {
    const steps = a.type === "channelUp" || a.type === "channelDown" || (osd !== "guide" && a.type === "move" && (a.dir === "up" || a.dir === "down"));
    if (steps) { // holding the button flicks through at a readable pace
      if (repeat && Date.now() - lastStep.current < 170) return true;
      lastStep.current = Date.now();
    }
    const root = layer.current;
    if (osd === "guide" && root) {
      const scope = root.querySelector<HTMLElement>('[data-scope="guide"]');
      if (a.type === "move") { if (scope && !moveFocus(scope, a.dir, repeat) && a.dir === "right") show("none"); return true; }
      if (a.type === "ok") return false; // the focused button takes it
      if (a.type === "guide") { show("none"); return true; }
    }
    switch (a.type) {
      case "move": {
        if (a.dir === "up" || a.dir === "down") { p.onZap(a.dir === "up" ? 1 : -1); return true; }
        const bar = root?.querySelector<HTMLElement>("[data-controls]");
        if (osd === "controls" && bar) { wake(); moveFocus(bar, a.dir, repeat); return true; }
        if (a.dir === "left") openGuide(); else show("info");
        return true;
      }
      case "ok": {
        const bar = root?.querySelector<HTMLElement>("[data-controls]");
        if (s.status === "error" && !bar?.contains(document.activeElement)) { s.retry(); return true; }
        if (osd === "controls" && bar) {
          wake();
          if (bar.contains(document.activeElement)) return false;
          return focusOn(bar.querySelector<HTMLElement>("[data-nav-first]"), true);
        }
        wake();
        window.setTimeout(() => focusOn(layer.current?.querySelector<HTMLElement>("[data-controls] [data-nav-first]"), true), 40);
        return true;
      }
      case "channelUp": p.onZap(1); return true;
      case "channelDown": p.onZap(-1); return true;
      case "playPause": s.setPlaying(); wake(); return true;
      case "play": s.setPlaying(true); show("info"); return true;
      case "pause": s.setPlaying(false); wake(); return true;
      case "guide": openGuide(); return true;
      case "info": show(osd === "info" ? "none" : "info"); return true;
      case "mute": s.toggleMute(); wake(); return true;
      case "fullscreen": toggleFullscreen(); return true;
      case "favorite": p.onFavorite(); show("info"); return true;
      default: return false;
    }
  };
  useImperativeHandle(ref, () => ({ key, back }));

  /* ---------- touch: tap for controls, swipe up or down for the next channel ---------- */
  const touch = useRef<{ x: number; y: number } | null>(null);
  const wasTouch = useRef(0);
  const surface = {
    onTouchStart: (e: React.TouchEvent) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; },
    onTouchEnd: (e: React.TouchEvent) => {
      const a = touch.current, b = e.changedTouches[0];
      touch.current = null;
      wasTouch.current = Date.now();
      if (!a) return;
      const dx = b.clientX - a.x, dy = b.clientY - a.y;
      if (Math.abs(dy) > 50 && Math.abs(dy) > Math.abs(dx) * 1.4) p.onZap(dy < 0 ? 1 : -1);
    },
    onClick: () => (osd === "guide" || (osd === "controls" && Date.now() - wasTouch.current < 800) ? show("none") : wake()),
    onMouseMove: () => { if (Date.now() - wasTouch.current > 800) wake(); },
    onDoubleClick: () => { if (Date.now() - wasTouch.current > 800) toggleFullscreen(); },
  };

  // Teach the remote the first few times, then stay out of the way.
  const counted = useRef(false);
  useEffect(() => {
    if (!mini && !counted.current && !docked && w) { counted.current = true; setTips((n) => n + 1); }
  }, [mini, docked, w, setTips]);

  const waiting = s.status === "loading" || s.status === "error";
  const live = s.status === "playing" && !s.paused && s.behind <= 15;
  const res = s.height ? `${s.height}p` : channel.quality;
  const infoUp = osd === "info" || osd === "controls";
  const nextLevel = () => {
    const order = [-1, ...s.levels.map((l) => l.index)];
    s.setLevel(order[(order.indexOf(s.level) + 1) % order.length]);
  };
  const levelName = s.level < 0 ? "Auto" : s.levels.find((l) => l.index === s.level)?.label;

  const controls = sizing ? (
    <div key="sizes" data-controls data-group="controls" role="group" aria-label="Picture size" className="no-scrollbar -mx-1 flex items-center gap-2 overflow-x-auto p-1">
      <button data-nav className="ctl" onClick={() => showSizes(false)} aria-label="Back to controls"><ArrowLeft className="h-5 w-5" /></button>
      {SIZES.map((x) => (
        <button key={x.key} data-nav data-nav-first={x.key === size.key ? "" : undefined} aria-pressed={x.key === size.key}
          className={`ctl !px-4 ${x.key === size.key ? "!bg-osd !text-rail focus-visible:!outline focus-visible:!outline-2 focus-visible:!outline-white" : ""}`}
          onClick={() => { setSizeKey(x.key); wake(); }}
        >{x.label}</button>
      ))}
    </div>
  ) : (
    <div data-controls data-group="controls" className="no-scrollbar -mx-1 flex items-center gap-2 overflow-x-auto p-1">
      <button data-nav data-nav-first className="ctl" onClick={() => s.setPlaying()} aria-label={s.paused ? "Play" : "Pause"}>
        {s.paused ? <Play className="h-5 w-5 fill-current" /> : <Pause className="h-5 w-5 fill-current" />}
      </button>
      <button data-nav className="ctl" onClick={() => p.onZap(1)} aria-label="Next channel"><ChevronUp className="h-5 w-5" /></button>
      <button data-nav className="ctl" onClick={() => p.onZap(-1)} aria-label="Previous channel"><ChevronDown className="h-5 w-5" /></button>
      {!docked && <button data-nav className="ctl !px-4" onClick={openGuide}><List className="h-5 w-5" /> Channels</button>}
      <button data-nav className="ctl" onClick={s.toggleMute} aria-label={s.muted ? "Turn sound on" : "Mute"}>
        {s.muted ? <><VolumeX className="h-5 w-5" /> Turn sound on</> : <Volume2 className="h-5 w-5" />}
      </button>
      <button data-nav className="ctl" onClick={p.onFavorite} aria-pressed={p.favorites.has(channel.id)} aria-label={p.favorites.has(channel.id) ? "Remove from favorites" : "Add to favorites"}>
        <Heart className={`h-5 w-5 ${p.favorites.has(channel.id) ? "fill-live text-live" : ""}`} />
      </button>
      <button data-nav className="ctl" onClick={p.onSave} aria-pressed={p.saved.has(channel.url)} title={p.saved.has(channel.url) ? "Remove from My streams" : "Save to My streams"} aria-label={p.saved.has(channel.url) ? "Remove from My streams" : "Save to My streams"}>
        <Bookmark className={`h-5 w-5 ${p.saved.has(channel.url) ? "fill-current" : ""}`} />
      </button>
      {(s.behind > 15 || s.paused) && <button data-nav className="ctl !px-4" onClick={s.goLive}>Go to live</button>}
      {s.levels.length > 0 && <button data-nav className="ctl !px-4 tabular-nums" onClick={nextLevel} aria-label={`Quality: ${levelName}`}>{levelName}</button>}
      <button data-nav data-size-button className="ctl !px-4" onClick={() => showSizes(true)} aria-label={`Picture size: ${size.label}`}>
        <Ratio className="h-5 w-5" /> {size.label}
      </button>
      <button data-nav className="ctl max-sm:hidden" onClick={pip} aria-label="Picture in picture"><PictureInPicture2 className="h-5 w-5" /></button>
      <button data-nav className="ctl" onClick={toggleFullscreen} aria-label={fullscreen ? "Exit full screen" : "Full screen"}>
        {fullscreen ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
      </button>
    </div>
  );

  const meta = (
    <>
      {live && <span className="flex items-center gap-2 text-ink"><span className="h-2.5 w-2.5 rounded-full bg-live" />Live</span>}
      <span className="truncate">{channel.categories.join(", ") || "My streams"}</span>
      {res && <span className="tabular-nums">{res}</span>}
    </>
  );

  return (
    <>
      {/* Black behind the picture, so letterboxing never shows the list */}
      <div className={`fixed inset-0 z-10 transition-opacity duration-500 ${docked ? "bg-ground" : "bg-black"} ${mini ? "pointer-events-none opacity-0" : "opacity-100"}`} />

      <div
        ref={picture}
        className={`fixed left-0 z-20 origin-top-left overflow-hidden bg-black will-change-transform ${mini ? "pointer-events-none top-0" : docked ? "top-[env(safe-area-inset-top)]" : "top-0"} ${osd === "none" && !mini ? "cursor-none" : ""}`}
        style={{ width: pic.w || "100%", height: pic.h || "100%" }}
        {...(mini ? {} : surface)}
      >
        <video ref={s.videoRef} playsInline className={`absolute inset-0 m-auto transition-opacity duration-500 ${waiting ? "opacity-0" : "opacity-100"}`} style={{ ...frame, objectFit: size.fit }} />

        {/* Between channels: the station's plate slides in the way you pressed, then clears to the picture */}
        <AnimatePresence initial={false} custom={{ dir: p.dir, clear: s.status === "playing" }}>
          {waiting && (
            <motion.div
              key={channel.id}
              custom={{ dir: p.dir, clear: false }}
              variants={{
                enter: ({ dir }: { dir: number }) => ({ y: dir ? `${dir * 100}%` : 0, opacity: dir ? 1 : 0 }),
                here: { y: 0, opacity: 1 },
                leave: ({ dir, clear }: { dir: number; clear: boolean }) => (clear || !dir ? { opacity: 0 } : { y: `${dir * -100}%` }),
              }}
              initial="enter" animate="here" exit="leave"
              transition={{ y: { duration: 0.36, ease: [0.2, 0.8, 0.2, 1] }, opacity: { duration: 0.4 } }}
              className={`absolute inset-0 flex flex-col items-center justify-center transition-colors duration-500 ${s.status === "error" ? "bg-signal" : "bg-ground"}`}
            >
              {s.status === "error" ? (
                <div className="px-6 pb-[12%] text-center" role="alert">
                  <p className="wide font-display text-[clamp(1.25rem,4.5vw,3.75rem)] font-extrabold leading-none">No signal</p>
                  <p className="mx-auto mt-3 max-w-[34ch] text-[clamp(.75rem,1.1vw,1rem)] font-medium">
                    {channel.geoBlocked ? "This channel only works inside its own country." : s.message}
                  </p>
                  <div className="mt-5 flex justify-center gap-3" onClick={(e) => e.stopPropagation()}>
                    <button className="btn btn-main" onClick={s.retry}>Try again</button>
                    <button className="btn" onClick={() => p.onZap(1)}>Next channel</button>
                  </div>
                </div>
              ) : (
                <>
                  <Plate eager name={channel.name} logo={channel.logo} text="text-[clamp(1rem,2.4vw,2.4rem)]" className="aspect-[16/10] h-[34%] rounded-tube" />
                  <span className="mt-[4%] h-1 w-[clamp(6rem,14vw,14rem)] overflow-hidden rounded-full bg-raised" role="status" aria-label={`Tuning ${channel.name}`}>
                    <span className="tuning block h-full w-2/5 rounded-full bg-osd" />
                  </span>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
        {s.status === "buffering" && (
          <span className="absolute inset-x-0 top-1/2 mx-auto h-1 w-[clamp(6rem,14vw,14rem)] overflow-hidden rounded-full bg-black/50"><span className="tuning block h-full w-2/5 rounded-full bg-osd" /></span>
        )}

        {docked && !mini && (
          <AnimatePresence>
            {infoUp && s.status !== "error" && (
              <motion.div key="mini-info" className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end gap-3 bg-gradient-to-t from-rail to-transparent px-4 pb-3 pt-10"
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
                <span className="font-display text-3xl font-extrabold leading-none tabular-nums text-osd">{channel.number}</span>
                <span className="flex min-w-0 items-center gap-3 text-sm font-semibold text-muted">{meta}</span>
              </motion.div>
            )}
          </AnimatePresence>
        )}
      </div>

      {/* Everything drawn over the picture */}
      {!mini && (
        <div ref={layer} data-scope="watch" className="pointer-events-none fixed inset-0 z-30">
          {docked ? (
            <div className="appear pointer-events-auto absolute inset-x-0 bottom-0 flex flex-col bg-ground pb-[env(safe-area-inset-bottom)]" style={{ top: `calc(${pic.h}px + env(safe-area-inset-top))` }}>
              <div className="px-4 pb-1 pt-3">
                <div className="mb-3 flex items-center gap-3">
                  <button onClick={p.onBack} aria-label="Back to all channels" className="-ml-2 rounded-xl p-2 text-muted"><ArrowLeft className="h-5 w-5" /></button>
                  <h2 className="min-w-0 truncate font-display text-base font-extrabold">{channel.name}</h2>
                </div>
                {controls}
              </div>
              <Guide docked categories={p.categories} channelsIn={p.channelsIn} view={guideView} current={channel} favorites={p.favorites} onView={setGuideView} onPick={(c) => p.onPick(c, guideView)} />
            </div>
          ) : (
            <AnimatePresence>
              {osd === "controls" && (
                <motion.button key="back" onClick={p.onBack} aria-label="Back to all channels"
                  className="ctl pointer-events-auto absolute left-[max(1.5rem,env(safe-area-inset-left))] top-5 !bg-rail/80 !px-4"
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <ArrowLeft className="h-5 w-5" /> All channels
                </motion.button>
              )}

              {infoUp && (
                <motion.section
                  key="info" aria-label="Channel information"
                  className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-rail from-[45%] via-rail/85 to-transparent px-[max(4vw,env(safe-area-inset-left))] pb-[max(3.5vh,env(safe-area-inset-bottom))] pt-[12vh]"
                  initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 40 }}
                  transition={{ duration: 0.32, ease: [0.2, 0.8, 0.2, 1] }}
                  onMouseMove={wake}
                >
                  <div className="flex items-center gap-[2.4vw]">
                    <div className="relative overflow-hidden">
                      <AnimatePresence mode="popLayout" initial={false} custom={p.dir}>
                        <motion.span key={channel.number} custom={p.dir}
                          variants={{ enter: (d: number) => ({ y: `${d * 100}%` }), here: { y: 0 }, leave: (d: number) => ({ y: `${d * -100}%` }) }}
                          initial="enter" animate="here" exit="leave" transition={{ type: "spring", stiffness: 300, damping: 32 }}
                          className="wide block font-display text-[clamp(2.25rem,min(6vw,13vh),6rem)] font-extrabold leading-[.95] tabular-nums tracking-[-.03em] text-osd"
                        >{channel.number}</motion.span>
                      </AnimatePresence>
                    </div>
                    <motion.div key={channel.id} className="min-w-0 flex-1" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
                      <h2 className="truncate pb-1 font-display text-[clamp(1.15rem,min(2.4vw,5.5vh),2.4rem)] font-extrabold leading-tight">{channel.name}</h2>
                      <p className="flex items-center gap-[1.6vw] text-[clamp(.75rem,1.05vw,1rem)] font-semibold text-muted">{meta}<Clock /></p>
                    </motion.div>
                    <ul className="w-[clamp(9rem,17vw,19rem)] shrink-0 space-y-1.5 text-[clamp(.75rem,.95vw,.95rem)] font-semibold text-muted max-[640px]:hidden" aria-label="Neighbouring channels">
                      {[p.above, p.below].map((c, i) => c && (
                        <li key={i} className="flex items-center gap-2">
                          {i ? <ChevronDown className="h-[1.2em] w-[1.2em] shrink-0 text-osd" /> : <ChevronUp className="h-[1.2em] w-[1.2em] shrink-0 text-osd" />}
                          <span className="shrink-0 tabular-nums text-ink">{c.number}</span><span className="truncate">{c.name}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <AnimatePresence initial={false}>
                    {osd === "controls" && (
                      <motion.div key="c" className="pointer-events-auto overflow-hidden" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.24 }}>
                        <div className="pt-[2.6vh]">{controls}</div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                  {osd === "info" && tips <= 3 && (
                    <p className="pt-[2vh] text-[clamp(.7rem,.85vw,.85rem)] text-muted [@media(hover:none)and(pointer:coarse)]:hidden">Up and Down change channel. Left opens the channel list. OK shows controls.</p>
                  )}
                </motion.section>
              )}

              {osd === "guide" && (
                <motion.div key="guide" className="pointer-events-auto absolute inset-y-0 left-0 w-[min(94vw,clamp(33rem,52vw,50rem))] bg-ground/95 pl-[env(safe-area-inset-left)] shadow-[0_0_80px_rgba(0,0,0,.6)]"
                  initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }} transition={{ type: "spring", stiffness: 340, damping: 38 }}>
                  <Guide docked={false} categories={p.categories} channelsIn={p.channelsIn} view={guideView} current={channel} favorites={p.favorites}
                    onView={setGuideView} onPick={(c) => { p.onPick(c, guideView); show("info"); }} />
                </motion.div>
              )}
            </AnimatePresence>
          )}
        </div>
      )}
    </>
  );
});

export default Watch;
