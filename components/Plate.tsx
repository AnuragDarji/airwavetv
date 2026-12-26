"use client";
import { useEffect, useState } from "react";

const HUES = ["#6d55c9", "#0f766e", "#9d3f8f", "#be3455", "#475569"];
const hue = (name: string) => {
  let h = 7;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return HUES[h % HUES.length];
};

/** A channel's logo on a light plate, or its name set as a wordmark when there is no logo. */
export default function Plate({ name, logo, className = "", pad = "p-[11%]", text = "text-[clamp(.7rem,1vw,1rem)]", eager = false }: {
  name: string; logo?: string; className?: string; pad?: string; text?: string; eager?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [logo]);

  if (!logo || failed) {
    return (
      <span aria-hidden className={`flex items-center justify-center overflow-hidden ${className}`} style={{ background: hue(name) }}>
        <span className={`narrow line-clamp-2 break-words px-[8%] text-center font-display font-extrabold leading-[1.05] text-white ${text}`}>{name}</span>
      </span>
    );
  }
  return (
    <span aria-hidden className={`flex items-center justify-center overflow-hidden bg-plate ${pad} ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={logo} alt="" loading={eager ? "eager" : "lazy"} decoding={eager ? "sync" : "async"} referrerPolicy="no-referrer"
        onError={() => setFailed(true)} className="logo-img h-full w-full object-contain"
      />
    </span>
  );
}
