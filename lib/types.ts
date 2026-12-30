export type Channel = {
  id: string;
  /** Position in the playlist, starting at 1. This is what you dial on a remote. */
  number: number;
  name: string;
  url: string;
  logo?: string;
  categories: string[];
  /** e.g. "1080p", when the playlist says so */
  quality?: string;
  /** The playlist marks this channel as limited to its own country. */
  geoBlocked?: boolean;
  country?: string;
  language?: string;
};

export type Source = {
  kind: "country" | "custom";
  /** country code (e.g. "in") or full M3U url */
  value: string;
  label: string;
};

/** One stream address you saved yourself. Kept apart from playlists, so it survives switching them. */
export type SavedStream = { url: string; name: string; logo?: string };

/** "all" | "favorites" | "my" | "recent" | "c:<category name>" */
export type ViewKey = string;

export type Category = { key: ViewKey; label: string; count: number };
