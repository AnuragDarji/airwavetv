import type { Dir } from "./remote";

/**
 * D-pad focus. Elements marked `data-nav` can be focused with the arrows.
 * They live in `data-group` containers: movement stays in the group while it can,
 * then crosses to the nearest group, landing on its current or last-used item.
 */
const lastIn = new WeakMap<Element, HTMLElement>();

const groupOf = (el: Element) => el.closest("[data-group]");

function visible(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && !(el as HTMLButtonElement).disabled;
}

export function focusOn(el: HTMLElement | null | undefined, instant = false) {
  if (!el) return false;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: "center", inline: "center", behavior: instant ? "auto" : "smooth" });
  const g = groupOf(el);
  if (g) lastIn.set(g, el);
  return true;
}

function beyond(a: DOMRect, b: DOMRect, dir: Dir) {
  const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
  switch (dir) {
    case "left": return cx < a.left + 2;
    case "right": return cx > a.right - 2;
    case "up": return cy < a.top + 2;
    case "down": return cy > a.bottom - 2;
  }
}

function cost(a: DOMRect, b: DOMRect, dir: Dir) {
  const h = dir === "left" || dir === "right";
  const ac = h ? a.top + a.height / 2 : a.left + a.width / 2;
  const bc = h ? b.top + b.height / 2 : b.left + b.width / 2;
  const along = h
    ? Math.abs(a.left + a.width / 2 - (b.left + b.width / 2))
    : Math.abs(a.top + a.height / 2 - (b.top + b.height / 2));
  const overlap = h ? b.bottom > a.top + 2 && b.top < a.bottom - 2 : b.right > a.left + 2 && b.left < a.right - 2;
  return along + Math.abs(ac - bc) * (overlap ? 0.2 : 2.5);
}

/** Move focus. Returns false when there is nothing in that direction. */
export function moveFocus(scope: HTMLElement, dir: Dir, repeat = false): boolean {
  const els = [...scope.querySelectorAll<HTMLElement>("[data-nav]")].filter(visible);
  if (!els.length) return false;
  const cur = document.activeElement as HTMLElement | null;
  if (!cur || !els.includes(cur)) {
    return focusOn(els.find((e) => e.hasAttribute("data-nav-first")) ?? els[0], true);
  }

  const a = cur.getBoundingClientRect();
  const g = groupOf(cur);
  let best: HTMLElement | null = null, bestCost = Infinity, bestHome = false;
  for (const el of els) {
    if (el === cur) continue;
    const b = el.getBoundingClientRect();
    if (!beyond(a, b, dir)) continue;
    const home = groupOf(el) === g;
    if (bestHome && !home) continue;
    const c = cost(a, b, dir);
    if ((home && !bestHome) || c < bestCost) { best = el; bestCost = c; bestHome = home; }
  }
  if (!best) return false;

  const bg = groupOf(best);
  if (!bestHome && bg) {
    const current = bg.querySelector<HTMLElement>('[data-nav][aria-current="true"]');
    const last = lastIn.get(bg);
    if (current && visible(current)) best = current;
    else if (last && els.includes(last)) best = last;
  }
  return focusOn(best, repeat);
}
