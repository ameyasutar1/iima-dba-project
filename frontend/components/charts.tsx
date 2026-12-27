"use client";

import { Table2, BarChart3 } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/format";

// Single-series bar charts following the data-viz rules: one hue (series-1),
// bars <= 24px with 4px rounded data-ends square at the baseline, hairline
// recessive grid, a hover tooltip on every bar (hit target = the full band),
// selective direct labels, and a table view for screen readers / exact values.

export interface Datum {
  label: string;
  value: number;
  hint?: string;
}

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(v));
  const n = v / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return step * pow;
}

export function ChartFrame({ title, subtitle, data, format, children }: {
  title: string;
  subtitle?: string;
  data: Datum[];
  format: (v: number) => string;
  children: React.ReactNode;
}) {
  const [table, setTable] = useState(false);
  return (
    <figure className="rounded-xl border border-zinc-200 bg-white shadow-xs">
      <figcaption className="flex items-start justify-between gap-3 border-b border-zinc-100 px-5 py-4">
        <div className="min-w-0">
          <div className="font-semibold text-zinc-900">{title}</div>
          {subtitle && <div className="mt-0.5 text-sm text-zinc-500">{subtitle}</div>}
        </div>
        <button
          type="button"
          onClick={() => setTable((t) => !t)}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100"
          aria-pressed={table}
        >
          {table ? <BarChart3 className="size-3.5" aria-hidden /> : <Table2 className="size-3.5" aria-hidden />}
          {table ? "Chart" : "Table"}
        </button>
      </figcaption>
      <div className="p-4 sm:p-5">
        {table ? (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-zinc-500">
                <th className="pb-2 font-medium">Item</th>
                <th className="pb-2 text-right font-medium">Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {data.map((d) => (
                <tr key={d.label}>
                  <td className="py-1.5 text-zinc-700">{d.label}</td>
                  <td className="py-1.5 text-right num text-zinc-900">{format(d.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          children
        )}
      </div>
    </figure>
  );
}

/** Vertical columns for a short time series (e.g. revenue by month). */
export function ColumnChart({ data, format, axisFormat, height = 220 }: {
  data: Datum[];
  format: (v: number) => string;
  axisFormat: (v: number) => string;
  height?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(...data.map((d) => d.value), 0));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const peak = data.reduce((best, d, i) => (d.value > data[best].value ? i : best), 0);
  const last = data.length - 1;

  return (
    <div className="flex gap-3" role="img" aria-label={data.map((d) => `${d.label}: ${format(d.value)}`).join(", ")}>
      <div className="relative w-10 shrink-0 text-right text-[11px] text-zinc-500 num sm:w-12" style={{ height }}>
        {ticks.map((t) => (
          <span key={t} className="absolute right-0 -translate-y-1/2" style={{ bottom: `${(t / max) * 100}%` }}>
            {axisFormat(t)}
          </span>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div className="relative" style={{ height }}>
          {ticks.map((t) => (
            <div key={t} className="absolute inset-x-0 border-t border-grid" style={{ bottom: `${(t / max) * 100}%` }} />
          ))}
          <div className="absolute inset-0 flex items-end">
            {data.map((d, i) => {
              const h = (d.value / max) * 100;
              const labelled = i === peak || i === last;
              return (
                <div
                  key={d.label}
                  className="relative flex h-full flex-1 items-end justify-center"
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  tabIndex={0}
                  aria-label={`${d.label}: ${format(d.value)}${d.hint ? `, ${d.hint}` : ""}`}
                >
                  {hover === i && <div className="absolute inset-y-0 left-1/2 w-[70%] -translate-x-1/2 rounded bg-zinc-100/70" />}
                  {labelled && hover !== i && (
                    <span className="absolute z-10 -translate-y-full pb-1 text-[11px] font-medium text-zinc-700 num" style={{ bottom: `${h}%` }}>
                      {axisFormat(d.value)}
                    </span>
                  )}
                  <div
                    className={cn("relative w-full max-w-6 rounded-t bg-series-1 transition-opacity", hover !== null && hover !== i && "opacity-60")}
                    style={{ height: `${h}%` }}
                  />
                  {hover === i && (
                    // Edge bars anchor their tooltip inward so it never runs off a phone screen.
                    <div className={cn("pointer-events-none absolute z-20 -translate-y-full whitespace-nowrap rounded-md bg-zinc-900 px-2.5 py-1.5 text-xs text-white shadow-lg", i <= 1 ? "left-0" : i >= last - 1 ? "right-0" : "")} style={{ bottom: `calc(${h}% + 8px)` }}>
                      <div className="font-medium">{d.label}</div>
                      <div className="num">{format(d.value)}</div>
                      {d.hint && <div className="text-zinc-300">{d.hint}</div>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <div className="mt-2 flex text-[11px] text-zinc-500">
          {data.map((d, i) => (
            // Narrow screens: label every other bar once there are too many to fit (hover/tap still names each).
            <span key={d.label} className={cn("min-w-0 flex-1 whitespace-nowrap text-center", data.length > 6 && (last - i) % 2 === 1 && "invisible sm:visible")}>{d.label}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Ranked horizontal bars (part-to-whole / comparison), value printed at the bar end. */
export function BarList({ data, format }: { data: Datum[]; format: (v: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...data.map((d) => d.value), 1);
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <ul className="space-y-2.5">
      {data.map((d, i) => (
        <li
          key={d.label}
          className="relative grid grid-cols-[minmax(0,6.5rem)_1fr] items-center gap-3 sm:grid-cols-[minmax(0,9rem)_1fr]"
          onMouseEnter={() => setHover(i)}
          onMouseLeave={() => setHover(null)}
          title={`${d.label}: ${format(d.value)} (${total ? Math.round((d.value / total) * 100) : 0}%)`}
        >
          <span className="truncate text-sm text-zinc-700">{d.label}</span>
          <span className="flex items-center gap-2">
            <span
              className={cn("h-4 rounded-r bg-series-1 transition-opacity", hover !== null && hover !== i && "opacity-60")}
              style={{ width: `${Math.max((d.value / max) * 85, 0.5)}%` }}
            />
            <span className="whitespace-nowrap text-xs text-zinc-700 num">
              {format(d.value)}
              {hover === i && total > 0 && <span className="text-zinc-400"> · {Math.round((d.value / total) * 100)}%</span>}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
