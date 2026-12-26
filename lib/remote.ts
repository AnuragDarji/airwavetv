/**
 * Turns a key press from any remote or keyboard into one TV action.
 * Covers Android TV / Google TV, Fire TV, Samsung (Tizen), LG (webOS) and PC keyboards.
 */
export type Dir = "up" | "down" | "left" | "right";
export type Action =
  | { type: "move"; dir: Dir }
  | { type: "digit"; digit: string }
  | { type: "ok" | "back" | "channelUp" | "channelDown" | "playPause" | "play" | "pause" | "guide" | "info" | "mute" | "fullscreen" | "favorite" };

const BY_KEY: Record<string, Action> = {
  ArrowUp: { type: "move", dir: "up" },
  ArrowDown: { type: "move", dir: "down" },
  ArrowLeft: { type: "move", dir: "left" },
  ArrowRight: { type: "move", dir: "right" },
  Enter: { type: "ok" },
  Select: { type: "ok" },
  Escape: { type: "back" },
  Backspace: { type: "back" },
  GoBack: { type: "back" },
  BrowserBack: { type: "back" },
  XF86Back: { type: "back" },
  ChannelUp: { type: "channelUp" },
  ChannelDown: { type: "channelDown" },
  XF86RaiseChannel: { type: "channelUp" },
  XF86LowerChannel: { type: "channelDown" },
  PageUp: { type: "channelUp" },
  PageDown: { type: "channelDown" },
  // Most Fire TV remotes have no channel rocker, so fast-forward / rewind do the job.
  MediaTrackNext: { type: "channelUp" },
  MediaTrackPrevious: { type: "channelDown" },
  MediaFastForward: { type: "channelUp" },
  MediaRewind: { type: "channelDown" },
  MediaPlayPause: { type: "playPause" },
  MediaPlay: { type: "play" },
  MediaPause: { type: "pause" },
  MediaStop: { type: "back" },
  " ": { type: "playPause" },
  Guide: { type: "guide" },
  ContextMenu: { type: "guide" },
  g: { type: "guide" },
  Info: { type: "info" },
  i: { type: "info" },
  m: { type: "mute" },
  f: { type: "fullscreen" },
  ColorF0Red: { type: "favorite" },
  s: { type: "favorite" },
};

// Older TV browsers send only a key code.
const BY_CODE: Record<number, Action> = {
  10009: { type: "back" }, 461: { type: "back" }, 4: { type: "back" },
  427: { type: "channelUp" }, 428: { type: "channelDown" },
  166: { type: "channelUp" }, 167: { type: "channelDown" },
  176: { type: "channelUp" }, 177: { type: "channelDown" },
  417: { type: "channelUp" }, 412: { type: "channelDown" },
  228: { type: "channelUp" }, 227: { type: "channelDown" },
  179: { type: "playPause" }, 10252: { type: "playPause" },
  415: { type: "play" }, 19: { type: "pause" }, 413: { type: "back" },
  457: { type: "info" }, 458: { type: "guide" }, 172: { type: "guide" },
  403: { type: "favorite" }, 23: { type: "ok" },
};

export function readKey(e: KeyboardEvent): Action | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  if (/^\d$/.test(e.key)) return { type: "digit", digit: e.key };
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  return BY_KEY[k] ?? (e.key === "Unidentified" || e.key === "" ? BY_CODE[e.keyCode] : undefined) ?? null;
}
