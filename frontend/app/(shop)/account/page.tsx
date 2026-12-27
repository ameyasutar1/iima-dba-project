"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Mail, MapPin, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { RequireAuth } from "@/components/require-auth";
import { DirectionalPage } from "@/components/motion";
import { Badge, Button, Card, CardHeader, ErrorBox, Field, Input, PageTitle, Skeleton, SkeletonText } from "@/components/ui";
import { api, errorMessage, type Address, type Notification } from "@/lib/api";
import { cn, date, dateTime, money } from "@/lib/format";

interface Account {
  profile: { first_name: string; last_name: string; email: string; phone: string | null; created_at: string };
  stats: { total_orders: number; lifetime_value: number; last_order_date: string | null; segment: string };
  addresses: Address[];
  notifications: Notification[];
}

const SEGMENT_NEXT: Record<string, [string, number] | null> = {
  New: ["Regular", 1],
  Regular: ["Gold", 20000],
  Gold: ["Platinum", 50000],
  Platinum: null,
};

function AccountView() {
  const qc = useQueryClient();
  const acc = useQuery({ queryKey: ["account"], queryFn: () => api<Account>("/account") });
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["account"] });
    qc.invalidateQueries({ queryKey: ["checkout"] });
  };
  const makeDefault = useMutation({
    mutationFn: (id: number) => api(`/account/addresses/${id}/default`, { method: "POST" }),
    onSuccess: () => { toast.success("Default address updated"); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api(`/account/addresses/${id}`, { method: "DELETE" }),
    onSuccess: () => { toast.success("Address removed"); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (acc.isPending)
    return (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[340px_1fr]" role="status" aria-label="Loading account">
        <div className="space-y-6">{[0, 1].map((i) => <Card key={i} className="space-y-3 p-5"><Skeleton className="h-5 w-40" /><SkeletonText lines={3} /></Card>)}</div>
        <Card className="space-y-3 p-5"><Skeleton className="h-5 w-32" /><SkeletonText lines={6} /></Card>
      </div>
    );
  if (acc.isError) return <ErrorBox error={acc.error} />;
  const { profile, stats, addresses, notifications } = acc.data;
  const next = SEGMENT_NEXT[stats.segment];

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[340px_1fr]">
      <div className="space-y-6">
        <Card className="p-5">
          <div className="text-lg font-semibold">{profile.first_name} {profile.last_name}</div>
          <div className="text-sm text-zinc-600">{profile.email}</div>
          {profile.phone && <div className="text-sm text-zinc-600">{profile.phone}</div>}
          <div className="mt-1 text-xs text-zinc-500">Member since {date(profile.created_at)}</div>
        </Card>
        <Card className="p-5">
          <div className="flex items-center gap-2 text-sm font-medium text-zinc-500"><Award className="size-4" aria-hidden /> Membership</div>
          <div className="mt-1 text-2xl font-semibold">{stats.segment}</div>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-zinc-500">Orders</dt><dd className="font-semibold num">{stats.total_orders}</dd></div>
            <div><dt className="text-zinc-500">Lifetime spend</dt><dd className="font-semibold num">{money(stats.lifetime_value)}</dd></div>
          </dl>
          {next && next[1] > 1 && (
            <div className="mt-4">
              <div className="h-2 overflow-hidden rounded-full bg-zinc-100">
                <div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.min(100, (stats.lifetime_value / next[1]) * 100)}%` }} />
              </div>
              <p className="mt-1.5 text-xs text-zinc-500">{money(Math.max(0, next[1] - stats.lifetime_value))} more to reach {next[0]}</p>
            </div>
          )}
        </Card>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader title="Address book" action={<Button size="sm" variant="secondary" onClick={() => setAdding((a) => !a)}><Plus className="size-4" aria-hidden /> Add address</Button>} />
          {adding && <AddressForm onDone={() => { setAdding(false); refresh(); }} />}
          <ul className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-2">
            {addresses.map((a) => (
              <li key={a.address_id} className={cn("rounded-lg border p-4 text-sm", a.is_default ? "border-brand-200 bg-brand-50/40" : "border-zinc-200")}>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-medium"><MapPin className="size-3.5 text-zinc-400" aria-hidden />{a.label}</span>
                  {a.is_default && <Badge tone="brand">Default</Badge>}
                </div>
                <p className="mt-1 text-zinc-600">{a.line1}{a.line2 ? `, ${a.line2}` : ""}<br />{a.city}, {a.state} {a.postal_code}</p>
                {!a.is_default && (
                  <div className="mt-3 flex gap-3 text-xs">
                    <button className="py-1.5 font-medium text-brand-700 hover:underline" onClick={() => makeDefault.mutate(a.address_id)}>Make default</button>
                    <button className="inline-flex items-center gap-1 py-1.5 text-zinc-500 hover:text-red-700" onClick={() => remove.mutate(a.address_id)}><Trash2 className="size-3" aria-hidden />Delete</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardHeader title="Inbox" subtitle="Emails we have sent you (delivered by the background queue worker)" />
          {notifications.length === 0 ? (
            <p className="px-5 py-6 text-sm text-zinc-500">No messages yet.</p>
          ) : (
            <ul className="divide-y divide-zinc-100">
              {notifications.map((n) => (
                <li key={n.notification_id}>
                  <button className="flex w-full items-start gap-3 px-5 py-3 text-left text-sm hover:bg-zinc-50" onClick={() => setOpen(open === n.notification_id ? null : n.notification_id!)} aria-expanded={open === n.notification_id}>
                    <Mail className="mt-0.5 size-4 shrink-0 text-zinc-400" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{n.subject}</span>
                      <span className="text-xs text-zinc-500">{dateTime(n.created_at)}</span>
                    </span>
                  </button>
                  {open === n.notification_id && <pre className="mx-5 mb-4 whitespace-pre-wrap rounded-lg bg-zinc-50 p-4 font-sans text-sm text-zinc-700">{n.body}</pre>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function AddressForm({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState({ label: "Home", line1: "", line2: "", city: "", state: "", postal_code: "", is_default: false });
  const save = useMutation({
    mutationFn: () => api("/account/addresses", { body: { ...f, line2: f.line2 || null } }),
    onSuccess: () => { toast.success("Address added"); onDone(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const bind = (k: "label" | "line1" | "line2" | "city" | "state" | "postal_code") => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }) });
  return (
    <form className="grid grid-cols-1 gap-3 border-b border-zinc-100 p-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <Field label="Label"><Input {...bind("label")} /></Field>
      <Field label="Address line 1"><Input required {...bind("line1")} /></Field>
      <Field label="Address line 2"><Input {...bind("line2")} /></Field>
      <Field label="City"><Input required {...bind("city")} /></Field>
      <Field label="State"><Input required {...bind("state")} /></Field>
      <Field label="PIN code"><Input required {...bind("postal_code")} /></Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" className="size-4 accent-brand-500" checked={f.is_default} onChange={(e) => setF({ ...f, is_default: e.target.checked })} /> Make this my default address</label>
      <div className="sm:col-span-2"><Button type="submit" loading={save.isPending}>Save address</Button></div>
    </form>
  );
}

export default function AccountPage() {
  return (
    <DirectionalPage>
      <div>
        <RequireAuth>
          <PageTitle title="My account" />
          <AccountView />
        </RequireAuth>
      </div>
    </DirectionalPage>
  );
}
