"use client";

import { AlertTriangle, CheckCircle2, Clock, Loader2, PackageCheck, Star, Truck, X, XCircle } from "lucide-react";
import Link from "next/link";
import { forwardRef, useEffect, useRef } from "react";
import type { OrderStatus } from "@/lib/api";
import { cn } from "@/lib/format";

// ------------------------------------------------------------------ Button
type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
};

const variants = {
  primary:
    "bg-brand-500 text-white shadow-[0_1px_2px_rgb(15_74_150/0.25),inset_0_1px_0_rgb(255_255_255/0.12)] hover:bg-brand-600 hover:shadow-[0_4px_12px_-2px_rgb(37_125_224/0.45),inset_0_1px_0_rgb(255_255_255/0.12)]",
  secondary: "bg-white text-zinc-800 border border-zinc-300 shadow-xs hover:bg-zinc-50 hover:border-zinc-400",
  ghost: "text-zinc-700 hover:bg-zinc-100",
  danger: "bg-white text-red-700 border border-red-200 hover:bg-red-50 hover:border-red-300",
};
// Press feedback lives in the `pressable` utility (globals.css).
const pressable = "pressable";
const sizes = { sm: "h-8 px-3 text-sm", md: "h-10 px-4 text-sm", lg: "h-12 px-6 text-base" };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        "inline-flex select-none items-center justify-center gap-2 rounded-lg font-medium disabled:cursor-not-allowed disabled:opacity-60",
        pressable,
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    >
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
});

export function ButtonLink({
  href,
  variant = "primary",
  size = "md",
  className,
  children,
  transitionTypes,
}: {
  href: string;
  transitionTypes?: string[];
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      transitionTypes={transitionTypes}
      className={cn("inline-flex select-none items-center justify-center gap-2 rounded-lg font-medium", pressable, variants[variant], sizes[size], className)}
    >
      {children}
    </Link>
  );
}

// cn() only joins strings, so a caller's `w-20` and a default `w-full` would
// both apply and CSS order would pick. Drop a sizing default the caller overrides.
function sized(defaults: string, className?: string) {
  const own = className ?? "";
  return defaults
    .split(" ")
    .filter((d) => !["w-", "h-"].some((pre) => d.startsWith(pre) && new RegExp(`(^|\\s)${pre}`).test(own)))
    .join(" ");
}

// ------------------------------------------------------------------ Inputs
export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...rest },
  ref,
) {
  return (
    <input
      ref={ref}
      className={cn(
        sized("h-10 w-full", className),
        "rounded-lg border border-zinc-300 bg-white px-3 text-sm transition-[border-color,box-shadow] duration-150 placeholder:text-zinc-400 hover:border-zinc-400 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100",
        className,
      )}
      {...rest}
    />
  );
});

export const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, children, ...rest },
  ref,
) {
  return (
    <select
      ref={ref}
      className={cn(
        sized("h-10 w-full", className),
        "cursor-pointer rounded-lg border border-zinc-300 bg-white px-3 text-sm transition-[border-color,box-shadow] duration-150 hover:border-zinc-400 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100",
        className,
      )}
      {...rest}
    >
      {children}
    </select>
  );
});

export function Field({ label, hint, error, children, className }: {
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1.5 block text-sm font-medium text-zinc-700">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-red-600">{error}</span> : hint ? <span className="mt-1 block text-xs text-zinc-500">{hint}</span> : null}
    </label>
  );
}

// ------------------------------------------------------------------ Layout bits
export function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("rounded-xl border border-zinc-200 bg-white shadow-xs", className)}>{children}</div>;
}

export function CardHeader({ title, subtitle, action }: { title: React.ReactNode; subtitle?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-zinc-100 px-5 py-4">
      <div className="min-w-0">
        <h2 className="font-semibold text-zinc-900">{title}</h2>
        {subtitle && <p className="mt-0.5 text-sm text-zinc-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function PageTitle({ title, subtitle, action }: { title: string; subtitle?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4 sm:mb-6">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-zinc-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-zinc-500" role="status">
      <Loader2 className="size-5 animate-spin" aria-hidden /> {label}...
    </div>
  );
}

/** Loading placeholder shaped like the content it stands in for. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} aria-hidden />;
}

export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div className={cn("space-y-2", className)} aria-hidden>
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="skeleton h-3.5" style={{ width: `${[92, 78, 64, 85, 55][i % 5]}%` }} />
      ))}
    </div>
  );
}

/** A table-shaped skeleton for admin lists. */
export function SkeletonTable({ rows = 8, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <Card className="overflow-hidden" >
      <div role="status" aria-label="Loading" className="divide-y divide-zinc-100">
        <div className="flex gap-6 px-5 py-3">{Array.from({ length: cols }, (_, i) => <div key={i} className="skeleton h-3 flex-1" />)}</div>
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} className="flex items-center gap-6 px-5 py-4">
            {Array.from({ length: cols }, (_, c) => <div key={c} className={cn("skeleton flex-1", c === 0 ? "h-4" : "h-3.5")} style={{ opacity: 1 - r * 0.07 }} />)}
          </div>
        ))}
      </div>
    </Card>
  );
}

/** Dashboard-shaped skeleton: a row of stat tiles over two panels. */
export function SkeletonDashboard({ tiles = 4 }: { tiles?: number }) {
  return (
    <div role="status" aria-label="Loading" className="space-y-6">
      <div className="space-y-2"><div className="skeleton h-7 w-48" /><div className="skeleton h-4 w-72" /></div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: tiles }, (_, i) => (
          <Card key={i} className="space-y-3 p-5"><div className="skeleton h-3 w-20" /><div className="skeleton h-7 w-28" /></Card>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {[0, 1].map((i) => (
          <Card key={i} className="space-y-3 p-5">
            <div className="skeleton h-4 w-32" />
            {Array.from({ length: 5 }, (_, r) => <div key={r} className="skeleton h-3.5" style={{ width: `${[90, 75, 82, 60, 70][r]}%` }} />)}
          </Card>
        ))}
      </div>
    </div>
  );
}

/**
 * Side drawer on native <dialog>: focus moves in and is restored, Escape and
 * backdrop clicks close it, and it slides out before unmounting.
 */
export function Drawer({ title, open, onClose, children, closeRef, className }: {
  title: string;
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  /** Width override (defaults to max-w-lg; always full width on small phones). */
  className?: string;
  /** Receives the animated close, for callers that close on success (save, submit). */
  closeRef?: React.RefObject<(() => void) | null>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.removeAttribute("data-closing");
      d.showModal();
    }
  }, [open]);

  function close() {
    const d = ref.current;
    if (!d || d.hasAttribute("data-closing")) return;
    d.setAttribute("data-closing", "");
    const done = () => {
      d.removeAttribute("data-closing");
      d.close();
      onClose();
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return done();
    d.addEventListener("animationend", done, { once: true });
  }
  useEffect(() => {
    if (closeRef) closeRef.current = close;
  });

  if (!open) return null;
  return (
    <dialog
      ref={ref}
      className={cn("drawer w-full overflow-y-auto", className ?? "max-w-lg")}
      aria-label={title}
      onCancel={(e) => { e.preventDefault(); close(); }}
      onClick={(e) => { if (e.target === e.currentTarget) close(); }}
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-zinc-100 bg-white/95 px-4 py-3 backdrop-blur sm:px-6 sm:py-4">
        <h2 className="min-w-0 truncate font-semibold">{title}</h2>
        <button onClick={close} className="-mr-1 rounded-md p-2 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900" aria-label="Close"><X className="size-5" /></button>
      </div>
      <div className="p-4 sm:p-6">{children}</div>
    </dialog>
  );
}

export function Empty({ icon, title, children }: { icon?: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex animate-fade-in flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      {icon && <div className="text-zinc-300">{icon}</div>}
      <p className="font-medium text-zinc-800">{title}</p>
      {children && <div className="max-w-sm text-sm text-zinc-500">{children}</div>}
    </div>
  );
}

export function ErrorBox({ error }: { error: unknown }) {
  const msg = error instanceof Error ? error.message : "Something went wrong.";
  return (
    <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800 animate-pop-in" role="alert">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{msg}</span>
    </div>
  );
}

export function Pagination({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  if (pages <= 1) return null;
  return (
    <nav className="mt-6 flex items-center justify-center gap-2" aria-label="Pagination">
      <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
      <span className="px-2 text-sm text-zinc-600 num">Page {page} of {pages}</span>
      <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
    </nav>
  );
}

// ------------------------------------------------------------------ Badges
export function Badge({ tone = "zinc", children, className }: {
  tone?: "zinc" | "brand" | "green" | "amber" | "red" | "violet";
  children: React.ReactNode;
  className?: string;
}) {
  const tones = {
    zinc: "bg-zinc-100 text-zinc-700 ring-zinc-200",
    brand: "bg-brand-50 text-brand-700 ring-brand-100",
    green: "bg-green-50 text-green-800 ring-green-200",
    amber: "bg-amber-50 text-amber-800 ring-amber-200",
    red: "bg-red-50 text-red-700 ring-red-200",
    violet: "bg-violet-50 text-violet-700 ring-violet-200",
  };
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", tones[tone], className)}>
      {children}
    </span>
  );
}

const STATUS_META: Record<OrderStatus, { tone: "zinc" | "brand" | "green" | "amber" | "red" | "violet"; icon: typeof Clock; label: string }> = {
  PENDING: { tone: "amber", icon: Clock, label: "Pending" },
  CONFIRMED: { tone: "brand", icon: CheckCircle2, label: "Confirmed" },
  SHIPPED: { tone: "violet", icon: Truck, label: "Shipped" },
  DELIVERED: { tone: "green", icon: PackageCheck, label: "Delivered" },
  CANCELLED: { tone: "red", icon: XCircle, label: "Cancelled" },
};

/** Status is never color-alone: icon + label always accompany the tint. */
export function StatusBadge({ status }: { status: OrderStatus }) {
  const m = STATUS_META[status];
  const Icon = m.icon;
  return (
    <Badge tone={m.tone}>
      <Icon className="size-3" aria-hidden />
      {m.label}
    </Badge>
  );
}

export function statusLabel(s: OrderStatus) {
  return STATUS_META[s].label;
}

export function PaymentBadge({ status }: { status: string }) {
  const tone = status === "SUCCESS" ? "green" : status === "REFUNDED" ? "violet" : status === "FAILED" ? "red" : "amber";
  return <Badge tone={tone}>{status.charAt(0) + status.slice(1).toLowerCase()}</Badge>;
}

export function Stars({ value, count, size = "sm" }: { value: number | null; count?: number; size?: "sm" | "md" }) {
  const px = size === "sm" ? "size-3.5" : "size-5";
  const v = value ?? 0;
  return (
    <span className="inline-flex items-center gap-1" aria-label={value ? `Rated ${Number(value).toFixed(1)} out of 5` : "No ratings yet"}>
      <span className="inline-flex" aria-hidden>
        {[1, 2, 3, 4, 5].map((i) => (
          <Star key={i} className={cn(px, i <= Math.round(v) ? "fill-amber-400 text-amber-400" : "fill-zinc-200 text-zinc-200")} />
        ))}
      </span>
      {count !== undefined && <span className="text-xs text-zinc-500">{value ? Number(value).toFixed(1) : "-"} ({count})</span>}
    </span>
  );
}
