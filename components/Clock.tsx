"use client";
import { useEffect, useState } from "react";

export default function Clock({ className = "" }: { className?: string }) {
  const [now, setNow] = useState("");
  useEffect(() => {
    const tick = () => setNow(new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
    tick();
    const t = window.setInterval(tick, 5000);
    return () => window.clearInterval(t);
  }, []);
  return <time className={`whitespace-nowrap tabular-nums ${className}`}>{now}</time>;
}
