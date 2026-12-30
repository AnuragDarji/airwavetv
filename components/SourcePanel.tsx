"use client";
import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bookmark, Check, ListVideo, Pencil, Play, Trash2, X } from "lucide-react";
import Plate from "./Plate";
import { COUNTRIES } from "@/lib/sources";
import { addressProblem, hostOf, looksLikePlaylist, nameFromUrl } from "@/lib/library";
import { focusOn } from "@/lib/spatial";
import type { SavedStream, Source } from "@/lib/types";

export type PanelTab = "playlists" | "streams";

type Props = {
  tab: PanelTab;
  current: Source;
  playlists: Source[];
  streams: SavedStream[];
  onTab: (t: PanelTab) => void;
  onPlaylists: (next: Source[]) => void;
  onStreams: (next: SavedStream[]) => void;
  onApply: (s: Source) => void;
  onPlay: (s: SavedStream, from?: DOMRect) => void;
  onClose: () => void;
};

const TABS = [
  { key: "playlists", label: "Playlists", Icon: ListVideo },
  { key: "streams", label: "My streams", Icon: Bookmark },
] as const;

/** Playlists and saved streams. A sheet from the bottom on phones, a panel from the right on larger screens. */
export default function SourcePanel(p: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [sheet] = useState(() => window.matchMedia("(max-width: 767px)").matches);
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  /** Address of the saved item being changed, if any. */
  const [editing, setEditing] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; undo?: () => void } | null>(null);
  const isStreams = p.tab === "streams";

  const later = (selector: string) => window.setTimeout(() => focusOn(panel.current?.querySelector<HTMLElement>(selector), true), 40);

  useEffect(() => { panel.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), notice.undo ? 7000 : 3500);
    return () => window.clearTimeout(t);
  }, [notice]);

  const clear = () => { setUrl(""); setName(""); setError(""); setEditing(null); };
  const change = (t: PanelTab, keep = false) => {
    if (t === p.tab) return;
    if (!keep) clear();
    setNotice(null);
    p.onTab(t);
    body.current?.scrollTo({ top: 0 });
  };
  const edit = (address: string, label: string) => {
    setUrl(address); setName(label); setError(""); setNotice(null); setEditing(address);
    body.current?.scrollTo({ top: 0 });
    later("#lib-name");
  };

  /** Put `item` where the edited one was, or first when it is new. Never keeps the same address twice. */
  function place<T>(list: T[], item: T, address: (x: T) => string): T[] {
    const at = editing ? list.findIndex((x) => address(x) === editing) : -1;
    const rest = list.filter((x) => address(x) !== address(item) && address(x) !== editing);
    const i = Math.max(0, Math.min(at, rest.length));
    return [...rest.slice(0, i), item, ...rest.slice(i)];
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const address = url.trim();
    const problem = addressProblem(address);
    if (problem) { setError(problem); later("#lib-url"); return; }
    const label = name.trim() || (isStreams ? nameFromUrl(address) : hostOf(address));

    if (isStreams) {
      const old = p.streams.find((s) => s.url === (editing ?? address));
      p.onStreams(place(p.streams, { url: address, name: label, logo: old?.logo }, (s) => s.url));
      setNotice({ text: `${label} saved` });
      clear();
      return;
    }
    const item: Source = { kind: "custom", value: address, label };
    p.onPlaylists(place(p.playlists, item, (s) => s.value));
    const wasOpen = p.current.kind === "custom" && p.current.value === editing;
    if (!editing || wasOpen) p.onApply(item);
    else { setNotice({ text: `${label} saved` }); clear(); }
  };

  const remove = (address: string, label: string) => {
    if (editing === address) clear();
    if (isStreams) {
      const before = p.streams;
      p.onStreams(before.filter((s) => s.url !== address));
      setNotice({ text: `${label} removed`, undo: () => p.onStreams(before) });
    } else {
      const before = p.playlists;
      p.onPlaylists(before.filter((s) => s.value !== address));
      setNotice({ text: `${label} removed`, undo: () => p.onPlaylists(before) });
    }
    later("[data-undo]");
  };

  const hidden = sheet ? { y: "100%" } : { x: "100%" };
  const count = { playlists: p.playlists.length, streams: p.streams.length };

  return (
    <motion.div className="fixed inset-0 z-50 bg-rail/75" onClick={p.onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
      <motion.div
        ref={panel} role="dialog" aria-modal="true" aria-labelledby="src-title" data-scope="source"
        onClick={(e) => e.stopPropagation()}
        className="absolute inset-x-0 bottom-0 flex h-[92dvh] flex-col overflow-hidden rounded-t-3xl bg-ground md:inset-y-0 md:left-auto md:h-auto md:w-[clamp(30rem,42vw,44rem)] md:rounded-none md:pr-[env(safe-area-inset-right)] md:pt-[env(safe-area-inset-top)]"
        initial={hidden} animate={{ x: 0, y: 0 }} exit={hidden} transition={{ duration: 0.3, ease: [0.2, 0.8, 0.2, 1] }}
      >
        <div className="flex shrink-0 items-center justify-between px-4 pb-3 pt-4 md:px-7 md:pt-6 [@media(max-height:480px)]:pb-1 [@media(max-height:480px)]:pt-2">
          <h2 id="src-title" className="font-display text-xl font-extrabold md:text-2xl">Your library</h2>
          <button data-nav onClick={p.onClose} aria-label="Close" className="-mr-2 grid h-11 w-11 place-items-center rounded-xl text-muted hover:text-ink"><X className="h-5 w-5" /></button>
        </div>

        <div role="tablist" aria-label="Library" data-group="lib-tabs" className="mx-4 grid shrink-0 grid-cols-2 rounded-2xl bg-rail p-1 md:mx-7">
          {TABS.map(({ key, label, Icon }) => {
            const on = key === p.tab;
            return (
              <button
                key={key} id={`tab-${key}`} data-nav role="tab" aria-selected={on} aria-current={on} aria-controls="lib-body" onClick={() => change(key)}
                className={`relative flex h-11 min-w-0 items-center justify-center gap-2 rounded-xl px-2 text-sm font-semibold transition-colors focus-visible:!outline-offset-[-3px] ${on ? "text-rail focus-visible:outline-white" : "text-muted hover:text-ink"}`}
              >
                {on && <motion.span layoutId="lib-on" className="absolute inset-0 rounded-xl bg-osd" transition={{ type: "spring", stiffness: 520, damping: 42 }} />}
                <Icon className="relative h-[18px] w-[18px] shrink-0" />
                <span className="relative truncate">{label}</span>
                {count[key] > 0 && <span className="relative text-xs tabular-nums opacity-75">{count[key]}</span>}
              </button>
            );
          })}
        </div>

        <div ref={body} id="lib-body" role="tabpanel" aria-labelledby={`tab-${p.tab}`} className="min-h-0 flex-1 overflow-y-auto px-4 pb-[max(6rem,env(safe-area-inset-bottom))] pt-4 md:px-7 md:pt-5">
          <form onSubmit={submit} noValidate data-group="lib-form" className="rounded-2xl bg-raised p-4 md:p-5">
            <h3 className="text-sm font-semibold">
              {editing ? (isStreams ? "Edit stream" : "Edit playlist") : isStreams ? "Save a stream" : "Add your own playlist"}
            </h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-[3fr_2fr]">
              <Field
                id="lib-url" label={isStreams ? "Stream address" : "Playlist address (M3U)"} value={url} inputMode="url" invalid={!!error}
                placeholder={isStreams ? "https://example.com/live.m3u8" : "https://example.com/list.m3u"}
                onChange={(v) => { setUrl(v); setError(""); }}
              />
              <Field id="lib-name" label="Name (optional)" value={name} placeholder={isStreams ? "My channel" : "My playlist"} onChange={setName} />
            </div>
            {error && <p id="lib-error" role="alert" className="mt-3 text-sm font-medium text-live">{error}</p>}
            {isStreams && !editing && looksLikePlaylist(url) && (
              <p className="mt-3 text-sm text-muted">
                This looks like a full playlist.{" "}
                <button type="button" data-nav onClick={() => { change("playlists", true); later("#lib-submit"); }} className="rounded font-semibold text-osd underline underline-offset-4">Add it as a playlist</button>
              </p>
            )}
            <div className="mt-4 flex gap-2">
              <button id="lib-submit" data-nav className="btn btn-main flex-1 sm:flex-none sm:px-6">
                {editing ? "Save changes" : isStreams ? "Save stream" : "Save and open"}
              </button>
              {editing && <button type="button" data-nav onClick={() => { clear(); later('[role="tab"][aria-selected="true"]'); }} className="btn !bg-white/10 hover:!bg-white/20">Cancel</button>}
            </div>
          </form>

          {isStreams ? (
            p.streams.length ? (
              <ul data-group="lib-list" className="mt-5 space-y-2">
                {p.streams.map((s) => (
                  <Row
                    key={s.url} title={s.name} sub={hostOf(s.url)} editing={editing === s.url} openLabel={`Play ${s.name}`}
                    onOpen={(from) => p.onPlay(s, from)} onEdit={() => edit(s.url, s.name)} onRemove={() => remove(s.url, s.name)}
                    art={
                      <span data-art className="relative block w-16 shrink-0 min-[380px]:w-[5.5rem] md:w-24">
                        <Plate name={s.name} logo={s.logo} text="text-[11px]" className="aspect-[16/10] w-full rounded-tube" />
                        <span className="absolute -bottom-1 -right-1 grid h-6 w-6 place-items-center rounded-full bg-osd text-rail ring-2 ring-ground"><Play className="ml-px h-3 w-3 fill-current" /></span>
                      </span>
                    }
                  />
                ))}
              </ul>
            ) : (
              <div className="px-2 py-10 text-center">
                <p className="font-display text-lg font-bold">No saved streams yet</p>
                <p className="mx-auto mt-2 max-w-[36ch] text-sm text-muted">Paste a stream address above, or press the bookmark while watching any channel. It stays here even when you change playlist.</p>
              </div>
            )
          ) : (
            <>
              {p.playlists.length > 0 && (
                <section aria-labelledby="own-title" className="mt-6">
                  <h3 id="own-title" className="mb-2 text-sm font-semibold text-muted">Saved playlists</h3>
                  <ul data-group="lib-list" className="space-y-2">
                    {p.playlists.map((s) => {
                      const on = p.current.kind === "custom" && p.current.value === s.value;
                      return (
                        <Row
                          key={s.value} title={s.label} sub={hostOf(s.value)} on={on} editing={editing === s.value} openLabel={`Open ${s.label}`}
                          onOpen={() => p.onApply(s)} onEdit={() => edit(s.value, s.label)} onRemove={() => remove(s.value, s.label)}
                          art={<span className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl ${on ? "bg-osd text-rail" : "bg-signal text-osd"}`}><ListVideo className="h-5 w-5" /></span>}
                        />
                      );
                    })}
                  </ul>
                </section>
              )}
              <section aria-labelledby="country-title" className="mt-6">
                <h3 id="country-title" className="mb-2 text-sm font-semibold text-muted">Channels by country</h3>
                <div data-group="countries" className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-2">
                  {COUNTRIES.map((c) => {
                    const on = p.current.kind === "country" && p.current.value === c.code;
                    return (
                      <button
                        key={c.code} data-nav aria-current={on} onClick={() => p.onApply({ kind: "country", value: c.code, label: c.name })}
                        className={`flex min-h-14 min-w-0 items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-semibold leading-tight transition-colors ${on ? "bg-osd text-rail focus-visible:outline-white" : "bg-raised hover:bg-[#2c2c35]"}`}
                      >
                        <span aria-hidden className={`wide w-8 shrink-0 font-display text-base font-extrabold uppercase ${on ? "" : "text-osd"}`}>{c.code}</span>
                        <span className="min-w-0 flex-1 break-words">{c.name}</span>
                        {on && <Check className="h-4 w-4 shrink-0" aria-hidden />}
                      </button>
                    );
                  })}
                </div>
              </section>
            </>
          )}
        </div>

        <div aria-live="polite" className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <AnimatePresence>
            {notice && (
              <motion.div key={notice.text} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}
                className="pointer-events-auto flex min-h-12 min-w-0 max-w-full items-center gap-3 rounded-xl bg-ink py-1.5 pl-4 pr-2 text-sm font-semibold text-rail shadow-[0_8px_30px_rgba(0,0,0,.5)]">
                <span className="min-w-0 truncate pr-2">{notice.text}</span>
                {notice.undo && <button data-nav data-undo onClick={() => { notice.undo?.(); setNotice(null); later('[role="tab"][aria-selected="true"]'); }} className="h-9 shrink-0 rounded-lg bg-rail px-3 text-osd">Undo</button>}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </motion.div>
  );
}

function Field({ id, label, value, placeholder, inputMode, invalid, onChange }: {
  id: string; label: string; value: string; placeholder: string; inputMode?: "url"; invalid?: boolean; onChange: (v: string) => void;
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="text-xs font-medium text-muted">{label}</label>
      <input
        id={id} data-nav value={value} onChange={(e) => onChange(e.target.value)} inputMode={inputMode} placeholder={placeholder}
        autoComplete="off" autoCapitalize={inputMode ? "none" : undefined} spellCheck={false}
        aria-invalid={invalid || undefined} aria-describedby={invalid ? "lib-error" : undefined}
        className="mt-1.5 h-12 w-full rounded-xl bg-rail px-4 text-base placeholder:text-[#7d7d8a] md:text-sm"
      />
    </div>
  );
}

function Row({ title, sub, art, on = false, editing, openLabel, onOpen, onEdit, onRemove }: {
  title: string; sub: string; art: React.ReactNode; on?: boolean; editing: boolean; openLabel: string;
  onOpen: (from?: DOMRect) => void; onEdit: () => void; onRemove: () => void;
}) {
  const id = useId();
  const tool = "grid h-11 w-11 shrink-0 place-items-center rounded-xl text-muted transition-colors hover:bg-white/10 hover:text-ink focus-visible:!outline-offset-[-3px]";
  return (
    <li className={`flex items-center rounded-2xl pr-1 transition-colors ${on || editing ? "bg-signal" : "bg-raised hover:bg-[#2c2c35]"}`}>
      <button
        data-nav aria-current={on} aria-label={openLabel} aria-describedby={id}
        onClick={(e) => onOpen(e.currentTarget.querySelector("[data-art]")?.getBoundingClientRect())}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-3 text-left min-[380px]:gap-4 focus-visible:!outline-offset-[-3px]"
      >
        {art}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold">{title}</span>
          <span id={id} className="mt-0.5 block truncate text-xs text-muted">{on ? "Open now, " : ""}{sub}</span>
        </span>
      </button>
      <button data-nav onClick={onEdit} aria-label={`Edit ${title}`} className={tool}><Pencil className="h-4 w-4" /></button>
      <button data-nav onClick={onRemove} aria-label={`Remove ${title}`} className={tool}><Trash2 className="h-4 w-4" /></button>
    </li>
  );
}
