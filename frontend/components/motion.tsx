"use client";

import { ViewTransition } from "react";
import { money } from "@/lib/format";
import { useAnimatedNumber } from "@/lib/motion";

/**
 * Page-level wrapper for hierarchical navigation. Links tagged with
 * transitionTypes={["nav-forward"]} / ["nav-back"] slide; anything untagged
 * (refreshes, filters, polling) does not animate the page.
 */
export function DirectionalPage({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition
      enter={{ "nav-forward": "nav-forward", "nav-back": "nav-back", lateral: "lateral", default: "none" }}
      exit={{ "nav-forward": "nav-forward", "nav-back": "nav-back", lateral: "lateral", default: "none" }}
      default="none"
    >
      {children}
    </ViewTransition>
  );
}

/** Money that glides to its new value instead of jumping (totals, subtotals). */
export function AnimatedMoney({ value, className }: { value: number; className?: string }) {
  const shown = useAnimatedNumber(Number(value));
  return (
    <span className={className} aria-label={money(value)}>
      <span aria-hidden className="num">{money(Math.round(shown * 100) / 100)}</span>
    </span>
  );
}

/** A count that rolls up when it changes (cart badge, quantities). */
export function RollingCount({ value, className }: { value: number; className?: string }) {
  return (
    <span className={className}>
      <span key={value} className="count-roll num">{value}</span>
    </span>
  );
}

/** Animated "done" mark for the moment an order is placed. */
export function DrawnCheck({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden>
      <g className="draw-check" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="14" cy="14" r="12" />
        <path d="M8.5 14.5l3.6 3.6 7.4-8" />
      </g>
    </svg>
  );
}
