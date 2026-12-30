import type { Channel, SavedStream } from "./types";

/** The view that lists your own saved streams. */
export const MY_VIEW = "my";

/** Checks an address you typed. Returns the reason it cannot be used, or "" when it is fine. */
export function addressProblem(raw: string): string {
  const value = raw.trim();
  if (!value) return "Paste an address first.";
  if (/^(rtmp|rtsp|udp|rtp|mms)/i.test(value)) return "Browsers cannot play this type of address. Use one that starts with http:// or https://";
  try {
    const u = new URL(value);
    if (!/^https?:$/.test(u.protocol) || !u.hostname) throw new Error();
  } catch {
    return "Enter the full address, starting with http:// or https://";
  }
  return "";
}

/** An .m3u address is nearly always a list of channels, not one stream. */
export const looksLikePlaylist = (raw: string) => /\.m3u(\?|#|$)/i.test(raw.trim()) || /[?&]type=m3u/i.test(raw);

/** Host without "www.", for showing where an address points. */
export function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
}

/** A readable name when you leave the name empty: the last meaningful part of the path, or the host. */
export function nameFromUrl(url: string): string {
  try {
    const parts = new URL(url).pathname.split("/").filter(Boolean).map((p) => decodeURIComponent(p).replace(/\.\w{2,4}$/, ""));
    const dull = /^(index|playlist|master|live|stream|hls|main|manifest|chunklist.*|video|\d+)$/i;
    const part = parts.reverse().find((p) => p.length > 2 && p.length < 40 && !dull.test(p));
    if (part) return part.replace(/[-_.+]+/g, " ").trim().replace(/^\w/, (c) => c.toUpperCase());
  } catch {}
  return hostOf(url);
}

/**
 * Saved streams as channels. One that is also in the loaded playlist keeps its number there;
 * the rest are numbered after the playlist's last channel, so every number can be dialled.
 */
export function withSaved(playlist: Channel[], saved: SavedStream[]): { all: Channel[]; mine: Channel[] } {
  const known = new Map(playlist.map((c) => [c.id, c]));
  const extra: Channel[] = [];
  const mine = saved.map((s) => {
    const twin = known.get(s.url);
    if (twin) return { ...twin, name: s.name, logo: s.logo ?? twin.logo };
    const c: Channel = { id: s.url, url: s.url, name: s.name, logo: s.logo, categories: [], number: playlist.length + extra.length + 1 };
    extra.push(c);
    return c;
  });
  return { all: extra.length ? [...playlist, ...extra] : playlist, mine };
}
