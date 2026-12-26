"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type Hls from "hls.js";
import type { HlsConfig } from "hls.js";

export type Status = "loading" | "playing" | "buffering" | "error";
type Mode = "direct" | "relay";

const relay = (u: string) => `/api/stream?url=${encodeURIComponent(u)}`;

/** Wait this long before connecting, so flicking past channels does not open each one. */
const SETTLE_MS = 320;

function hlsConfig(mode: Mode): Partial<HlsConfig> {
  return {
    enableWorker: true,
    lowLatencyMode: false,          // stability over lowest latency
    backBufferLength: 30,
    maxBufferLength: 30,            // keep ~30 s ahead to ride out network dips
    maxMaxBufferLength: 90,
    maxBufferSize: 80 * 1000 * 1000,
    liveSyncDurationCount: 3,
    liveMaxLatencyDurationCount: 10,
    liveDurationInfinity: true,
    nudgeMaxRetry: 8,
    highBufferWatchdogPeriod: 3,
    manifestLoadingTimeOut: 10000,
    manifestLoadingMaxRetry: 1,
    manifestLoadingRetryDelay: 600,
    levelLoadingMaxRetry: mode === "direct" ? 2 : 5,
    levelLoadingRetryDelay: 800,
    fragLoadingTimeOut: 20000,
    fragLoadingMaxRetry: mode === "direct" ? 3 : 6,
    fragLoadingRetryDelay: 800,
  };
}

/** Plays one channel in a <video>: direct first, through the relay when blocked, and heals stalls. */
export function useStream(url: string) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const teardown = useRef<() => void>(() => {});
  /** The browser refused sound before the first tap; try again on the next channel. */
  const forcedMute = useRef(false);

  const [state, setState] = useState<{ url: string; status: Status; message: string }>({ url, status: "loading", message: "" });
  const [attempt, setAttempt] = useState(0);
  const [levels, setLevels] = useState<{ index: number; label: string }[]>([]);
  const [level, setLevelState] = useState(-1);
  const [height, setHeight] = useState(0);
  const [behind, setBehind] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);

  // A new url counts as loading from its very first render.
  const status: Status = state.url === url ? state.status : "loading";

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const onPlayState = () => setPaused(v.paused);
    const onVolume = () => setMuted(v.muted || v.volume === 0);
    const onResize = () => setHeight(v.videoHeight);
    v.addEventListener("play", onPlayState);
    v.addEventListener("pause", onPlayState);
    v.addEventListener("volumechange", onVolume);
    v.addEventListener("resize", onResize);
    return () => {
      teardown.current();
      v.removeEventListener("play", onPlayState);
      v.removeEventListener("pause", onPlayState);
      v.removeEventListener("volumechange", onVolume);
      v.removeEventListener("resize", onResize);
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let cancelled = false;
    let hls: Hls | null = null;
    let mode: Mode = window.location.protocol === "https:" && url.startsWith("http:") ? "relay" : "direct";
    let netRetries = 0, mediaRetries = 0, stallTicks = 0, recoveries = 0, lastTime = -1;

    const put = (s: Status, message = "") => {
      if (!cancelled) setState((p) => (p.url === url && p.status === s && p.message === message ? p : { url, status: s, message }));
    };
    const fail = (text: string) => { hls?.stopLoad(); put("error", text); };

    put("loading");
    setLevels([]); setLevelState(-1); setBehind(0); setHeight(0);

    const play = () => {
      if (forcedMute.current) { forcedMute.current = false; video.muted = false; }
      video.play().catch((e) => {
        if (cancelled || e?.name !== "NotAllowedError") return;
        forcedMute.current = true;
        video.muted = true;
        video.play().catch(() => {});
      });
    };

    const attach = async (m: Mode) => {
      mode = m;
      hls?.destroy();
      hls = null;
      hlsRef.current = null;
      netRetries = mediaRetries = 0;
      const src = m === "relay" ? relay(url) : url;

      if (/\.(mp4|webm|ogg|mp3|aac)(\?|$)/i.test(url)) { video.src = src; play(); return; }

      const { default: H } = await import("hls.js");
      if (cancelled) return;
      if (!H.isSupported()) { video.src = src; play(); return; } // Safari: native HLS

      const h = new H(hlsConfig(m));
      hls = h;
      hlsRef.current = h;
      h.loadSource(src);
      h.attachMedia(video);

      h.on(H.Events.MANIFEST_PARSED, (_e, data) => {
        const seen = new Set<number>();
        const lv = data.levels
          .map((l, index) => ({ index, h: l.height, br: l.bitrate }))
          .filter((l) => (l.h ? !seen.has(l.h) && seen.add(l.h) : true))
          .sort((a, b) => b.h - a.h)
          .map((l) => ({ index: l.index, label: l.h ? `${l.h}p` : `${Math.round(l.br / 1000)} kbps` }));
        setLevels(lv.length > 1 ? lv : []);
        play();
      });
      h.on(H.Events.FRAG_LOADED, () => { netRetries = 0; });
      h.on(H.Events.ERROR, (_e, data) => {
        if (!data.fatal || cancelled || hls !== h) return;
        if (data.type === H.ErrorTypes.NETWORK_ERROR) {
          const noManifest =
            data.details === H.ErrorDetails.MANIFEST_LOAD_ERROR ||
            data.details === H.ErrorDetails.MANIFEST_LOAD_TIMEOUT ||
            data.details === H.ErrorDetails.MANIFEST_PARSING_ERROR;
          if (m === "direct" && (noManifest || netRetries >= 2)) { attach("relay"); return; }
          // hls.js cannot restart without a manifest, so waiting any longer is pointless.
          if (noManifest || netRetries >= 5) { fail("This channel is off air, or not available in your region."); return; }
          netRetries++;
          put("buffering");
          window.setTimeout(() => !cancelled && hls === h && h.startLoad(), Math.min(1000 * netRetries, 4000));
          return;
        }
        if (data.type === H.ErrorTypes.MEDIA_ERROR && mediaRetries < 4) {
          mediaRetries++;
          if (mediaRetries === 2) h.swapAudioCodec();
          h.recoverMediaError();
          return;
        }
        fail(data.type === H.ErrorTypes.MEDIA_ERROR
          ? "This channel uses a video format your browser cannot play."
          : "This channel could not be started.");
      });
    };

    const onPlaying = () => { put("playing"); stallTicks = 0; };
    const onWaiting = () => { if (!cancelled) setState((s) => (s.url === url && s.status === "playing" ? { ...s, status: "buffering" } : s)); };
    const onVideoError = () => {
      if (cancelled || hls || !video.getAttribute("src")) return; // hls.js reports its own errors
      if (mode === "direct") attach("relay");
      else fail("This channel is off air, or not available in your region.");
    };
    const onOnline = () => { hls?.startLoad(); play(); };
    const onVisible = () => {
      const edge = hls?.liveSyncPosition;
      if (document.visibilityState === "visible" && edge && edge - video.currentTime > 20) video.currentTime = edge;
    };

    // Watchdog: notices a frozen picture and heals it without user action.
    const tick = () => {
      if (cancelled || video.paused || video.ended) return;
      const t = video.currentTime;
      if (t !== lastTime) {
        stallTicks = 0;
        lastTime = t;
        setState((s) => (s.url === url && s.status === "buffering" && video.readyState > 2 ? { ...s, status: "playing" } : s));
      } else if (++stallTicks >= 3) {
        stallTicks = 0;
        if (++recoveries > 4) { recoveries = 0; attach(mode); }
        else if (hls) { hls.startLoad(); hls.recoverMediaError(); }
      }
      if (hls?.liveSyncPosition) setBehind(Math.round(Math.max(0, hls.liveSyncPosition - t)));
    };

    // The old channel keeps its picture until this one is about to connect.
    const starter = window.setTimeout(() => {
      teardown.current();
      video.addEventListener("playing", onPlaying);
      video.addEventListener("waiting", onWaiting);
      video.addEventListener("error", onVideoError);
      window.addEventListener("online", onOnline);
      document.addEventListener("visibilitychange", onVisible);
      const dog = window.setInterval(tick, 3000);
      teardown.current = () => {
        cancelled = true;
        window.clearInterval(dog);
        video.removeEventListener("playing", onPlaying);
        video.removeEventListener("waiting", onWaiting);
        video.removeEventListener("error", onVideoError);
        window.removeEventListener("online", onOnline);
        document.removeEventListener("visibilitychange", onVisible);
        hls?.destroy();
        hls = null;
        hlsRef.current = null;
        video.removeAttribute("src");
        video.load();
        teardown.current = () => {};
      };
      attach(mode).catch(() => fail("This channel could not be started."));
    }, SETTLE_MS);

    return () => { cancelled = true; window.clearTimeout(starter); };
  }, [url, attempt]);

  const goLive = useCallback(() => {
    const v = videoRef.current, edge = hlsRef.current?.liveSyncPosition;
    if (!v) return;
    if (edge) v.currentTime = edge;
    v.play().catch(() => {});
    setBehind(0);
  }, []);

  const setPlaying = useCallback((want?: boolean) => {
    const v = videoRef.current;
    if (!v) return;
    if (want ?? v.paused) {
      // Resuming live TV: jump to now instead of old footage.
      const edge = hlsRef.current?.liveSyncPosition;
      if (edge && edge - v.currentTime > 10) v.currentTime = edge;
      v.play().catch(() => {});
    } else v.pause();
  }, []);

  const toggleMute = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    forcedMute.current = false;
    v.muted = !v.muted;
    if (!v.muted && v.volume === 0) v.volume = 1;
  }, []);

  const setLevel = useCallback((i: number) => {
    setLevelState(i);
    if (hlsRef.current) hlsRef.current.currentLevel = i;
  }, []);

  return {
    videoRef, status, message: status === "error" ? state.message : "",
    levels, level, setLevel, height, behind, paused, muted,
    goLive, setPlaying, toggleMute, retry: useCallback(() => setAttempt((n) => n + 1), []),
  };
}
