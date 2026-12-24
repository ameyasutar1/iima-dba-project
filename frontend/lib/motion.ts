"use client";

import { useEffect, useRef, useState } from "react";

export const EASE_OUT_EXPO = "cubic-bezier(0.16, 1, 0.3, 1)";

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Fired on window when something lands in the cart (the header listens). */
export const CART_LANDED = "shopsphere:cart-landed";

/**
 * The storefront's focal moment: the product's own art lifts off the page and
 * arcs into the header cart. Two nested layers make the arc: the outer one
 * travels horizontally, the inner one vertically on a different curve.
 *
 * Starts on click (optimistic); the badge only changes when the server agrees.
 * Reduced motion: no flight, the cart just acknowledges.
 */
export function flyToCart(source: HTMLElement | null): void {
  const target = document.querySelector<HTMLElement>("[data-cart-target]");
  if (!source || !target || prefersReducedMotion()) {
    window.dispatchEvent(new Event(CART_LANDED));
    return;
  }
  const from = source.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  const size = Math.min(from.width, from.height, 120);
  const startX = from.left + from.width / 2 - size / 2;
  const startY = from.top + from.height / 2 - size / 2;
  const dx = to.left + to.width / 2 - (startX + size / 2);
  const dy = to.top + to.height / 2 - (startY + size / 2);

  const outer = document.createElement("div");
  const inner = document.createElement("div");
  const art = source.cloneNode(true) as HTMLElement;
  art.removeAttribute("style");
  art.style.cssText = "width:100%;height:100%;border-radius:18px;box-shadow:0 12px 32px -8px rgb(24 24 27 / .35)";
  outer.style.cssText = `position:fixed;left:${startX}px;top:${startY}px;width:${size}px;height:${size}px;z-index:60;pointer-events:none;will-change:transform`;
  inner.style.cssText = "width:100%;height:100%;will-change:transform,opacity";
  inner.appendChild(art);
  outer.appendChild(inner);
  document.body.appendChild(outer);

  const duration = Math.min(760, 460 + Math.hypot(dx, dy) * 0.25);
  // Horizontal: steady glide. Vertical: rises first, then drops into the cart.
  outer.animate([{ transform: "translateX(0)" }, { transform: `translateX(${dx}px)` }], {
    duration,
    easing: "cubic-bezier(0.45, 0, 0.25, 1)",
    fill: "forwards",
  });
  const lift = Math.min(90, Math.abs(dy) * 0.35 + 40);
  const flight = inner.animate(
    [
      { transform: "translateY(0) scale(1) rotate(0deg)", opacity: 1, offset: 0 },
      { transform: `translateY(${-lift}px) scale(0.72) rotate(-6deg)`, opacity: 1, offset: 0.35 },
      { transform: `translateY(${dy}px) scale(0.16) rotate(8deg)`, opacity: 0.85, offset: 1 },
    ],
    { duration, easing: "cubic-bezier(0.33, 0, 0.2, 1)", fill: "forwards" },
  );
  flight.onfinish = () => {
    outer.remove();
    window.dispatchEvent(new Event(CART_LANDED));
  };
  flight.oncancel = () => outer.remove();
}

/**
 * Tween a number toward `value` (ease-out-expo, interruptible: a new target
 * starts from wherever the previous tween currently is). Reduced motion: jumps.
 */
export function useAnimatedNumber(value: number, duration = 420): number {
  const [shown, setShown] = useState(value);
  const shownRef = useRef(value);
  const frame = useRef<number | undefined>(undefined);

  useEffect(() => {
    const from = shownRef.current;
    if (from === value) return;
    if (prefersReducedMotion()) {
      shownRef.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(2, -10 * t);
      const next = t >= 1 ? value : from + (value - from) * eased;
      shownRef.current = next;
      setShown(next);
      if (t < 1) frame.current = requestAnimationFrame(tick);
    };
    if (frame.current) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(tick);
    return () => {
      if (frame.current) cancelAnimationFrame(frame.current);
    };
  }, [value, duration]);

  return shown;
}
