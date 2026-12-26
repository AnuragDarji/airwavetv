import type { Channel } from "./types";

const attr = (line: string, key: string): string | undefined => {
  const m = line.match(new RegExp(`${key}="([^"]*)"`, "i"));
  return m?.[1]?.trim() || undefined;
};

/** "Aaj Tak HD (1080p) [Not 24/7]" -> name "Aaj Tak HD", quality "1080p". */
function tidy(raw: string) {
  const quality = raw.match(/\((\d{3,4}[pi])\)/i)?.[1];
  const geoBlocked = /\[geo-?blocked\]/i.test(raw) || undefined;
  const name = raw
    .replace(/\(\d{3,4}[pi]\)/gi, "")
    .replace(/\[(geo-?blocked|not 24\/7)\]/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return { name: name || raw, quality, geoBlocked };
}

/** Parse an M3U / M3U8 playlist into channels. */
export function parseM3U(text: string): Channel[] {
  const lines = text.split(/\r?\n/);
  const out: Channel[] = [];
  const seen = new Set<string>();
  let meta: Omit<Channel, "url" | "id" | "number"> | null = null;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    if (line.startsWith("#EXTINF")) {
      const comma = line.lastIndexOf(",");
      const title = comma >= 0 ? line.slice(comma + 1).trim() : "";
      const group = attr(line, "group-title") ?? "";
      const categories = group
        .split(/[;|]/)
        .map((g) => g.trim())
        .filter(Boolean);
      meta = {
        ...tidy(title || attr(line, "tvg-name") || "Unnamed channel"),
        logo: attr(line, "tvg-logo"),
        categories: categories.length ? categories : ["Uncategorized"],
        country: attr(line, "tvg-country"),
        language: attr(line, "tvg-language"),
      };
      continue;
    }

    if (line.startsWith("#")) continue; // other directives

    if (meta && /^https?:\/\//i.test(line)) {
      if (!seen.has(line)) {
        seen.add(line);
        out.push({ ...meta, url: line, id: line, number: out.length + 1 });
      }
      meta = null;
    }
  }
  return out;
}
