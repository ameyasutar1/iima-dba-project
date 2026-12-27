"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Database, Play, RefreshCw, RotateCcw, Trash2, XCircle, Zap } from "lucide-react";
import { toast } from "sonner";
import { Badge, Button, Card, CardHeader, ErrorBox, PageTitle, SkeletonDashboard } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { ago, dateTime } from "@/lib/format";
import { useAdminMe } from "@/lib/hooks";

interface SystemInfo {
  queues: { queue_name: string; queue_length: number; newest_msg_age_sec: number | null; oldest_msg_age_sec: number | null; total_messages: number }[];
  dead_letters: Record<string, { msg_id: number; read_ct: number; enqueued_at: string; message: Record<string, unknown> }[]>;
  notifications: { notification_id: number; audience: string; recipient: string; template: string; subject: string; status: string; attempts: number; last_error: string | null; ref_order_id: number | null; created_at: string; sent_at: string | null }[];
  analytics: { view_name: string; refreshed_at: string; duration_ms: number }[];
  audit: { audit_id: number; table_name: string; row_pk: string; action: string; actor: string; old_data: Record<string, unknown> | null; new_data: Record<string, unknown> | null; changed_at: string }[];
  cache: { backend: string; reachable: boolean; keys: number | null; process_stats: Record<string, number>; process_hit_ratio: number | null };
  database: { version: string; db_user: string; db_size: string; connections: number };
}

const NOTIF_TONE = { SENT: "green", SIMULATED: "brand", QUEUED: "amber", FAILED: "red" } as const;

function diff(a: Record<string, unknown> | null, b: Record<string, unknown> | null): string {
  if (!a || !b) return "";
  return Object.keys(b)
    .filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]) && k !== "updated_at")
    .map((k) => `${k}: ${JSON.stringify(a[k])} → ${JSON.stringify(b[k])}`)
    .join(", ");
}

export default function SystemPage() {
  const qc = useQueryClient();
  const canAct = useAdminMe().data?.role === "admin";
  const sys = useQuery({ queryKey: ["admin", "system"], queryFn: () => api<SystemInfo>("/admin/system"), refetchInterval: 10_000 });
  const done = () => qc.invalidateQueries({ queryKey: ["admin"] });
  const runJobs = useMutation({
    mutationFn: () => api<{ processed: number; failed: number; dead_lettered: number; elapsed_ms: number }>("/admin/system/jobs/run", { method: "POST" }),
    onSuccess: (r) => { toast.success(`Processed ${r.processed} message${r.processed === 1 ? "" : "s"} in ${r.elapsed_ms} ms${r.failed ? ` · ${r.failed} failed` : ""}`); done(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const refresh = useMutation({
    mutationFn: () => api<{ duration_ms: number }>("/admin/system/analytics/refresh", { method: "POST" }),
    onSuccess: (r) => { toast.success(`Materialized views refreshed in ${r.duration_ms} ms`); done(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const flush = useMutation({
    mutationFn: () => api("/admin/system/cache/flush", { method: "POST" }),
    onSuccess: () => { toast.success("Cache namespaces invalidated"); done(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const replay = useMutation({
    mutationFn: ({ q, id }: { q: string; id: number }) => api(`/admin/system/dlq/${q}/${id}/replay`, { method: "POST" }),
    onSuccess: () => { toast.success("Message moved back to its queue"); done(); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (sys.isPending) return <SkeletonDashboard tiles={4} />;
  if (sys.isError) return <ErrorBox error={sys.error} />;
  const s = sys.data;
  const dead = Object.entries(s.dead_letters).flatMap(([q, msgs]) => msgs.map((m) => ({ q, ...m })));
  const mainQueues = s.queues.filter((q) => !q.queue_name.endsWith("_dlq"));
  const dlqLen = (name: string) => s.queues.find((q) => q.queue_name === `${name}_dlq`)?.queue_length ?? 0;

  return (
    <>
      <PageTitle
        title="System"
        subtitle="Queues (pgmq outbox), cache, materialized views and the audit trail · refreshes every 10s"
        action={canAct && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => flush.mutate()} loading={flush.isPending}><Trash2 className="size-4" aria-hidden /> Flush cache</Button>
            <Button variant="secondary" size="sm" onClick={() => refresh.mutate()} loading={refresh.isPending}><RefreshCw className="size-4" aria-hidden /> Refresh analytics</Button>
            <Button size="sm" onClick={() => runJobs.mutate()} loading={runJobs.isPending}><Play className="size-4" aria-hidden /> Run workers now</Button>
          </div>
        )}
      />

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {mainQueues.map((q) => {
          const d = dlqLen(q.queue_name);
          return (
            <Card key={q.queue_name} className="p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-zinc-500">{q.queue_name}</span>
                {d > 0 ? <Badge tone="red"><XCircle className="size-3" aria-hidden /> {d} dead</Badge> : <Badge tone="green"><CheckCircle2 className="size-3" aria-hidden /> healthy</Badge>}
              </div>
              <div className="mt-2 text-2xl font-semibold num">{q.queue_length}</div>
              <div className="text-xs text-zinc-500">waiting · {q.total_messages.toLocaleString("en-IN")} total{q.oldest_msg_age_sec != null && ` · oldest ${Math.round(q.oldest_msg_age_sec)}s`}</div>
            </Card>
          );
        })}
      </div>

      <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader title={<span className="inline-flex items-center gap-2"><Zap className="size-4 text-brand-600" aria-hidden /> Cache</span>} />
          <dl className="grid grid-cols-2 gap-y-2 px-5 pb-5 text-sm">
            <dt className="text-zinc-500">Backend</dt><dd className="font-medium">{s.cache.backend}{!s.cache.reachable && <Badge tone="red" className="ml-2">unreachable</Badge>}</dd>
            <dt className="text-zinc-500">Keys</dt><dd className="num">{s.cache.keys ?? "-"}</dd>
            <dt className="text-zinc-500">Hit ratio</dt><dd className="num">{s.cache.process_hit_ratio == null ? "-" : `${Math.round(s.cache.process_hit_ratio * 100)}%`}</dd>
            {Object.entries(s.cache.process_stats).map(([k, v]) => <div key={k} className="contents"><dt className="text-zinc-500">{k}</dt><dd className="num">{v}</dd></div>)}
          </dl>
          <p className="border-t border-zinc-100 px-5 py-3 text-xs text-zinc-500">Counters are for this server instance only.</p>
        </Card>
        <Card>
          <CardHeader title="Materialized views" subtitle="Refreshed concurrently after order events" />
          <ul className="divide-y divide-zinc-100 text-sm">
            {s.analytics.map((a) => (
              <li key={a.view_name} className="flex items-center justify-between px-5 py-2.5">
                <span className="font-mono text-xs">{a.view_name}</span>
                <span className="text-zinc-500" title={dateTime(a.refreshed_at)}>{ago(a.refreshed_at)} · {a.duration_ms} ms</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title={<span className="inline-flex items-center gap-2"><Database className="size-4 text-brand-600" aria-hidden /> Database</span>} />
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 px-5 pb-5 text-sm">
            <dt className="text-zinc-500">Version</dt><dd className="truncate" title={s.database.version}>{s.database.version.split(" on ")[0]}</dd>
            <dt className="text-zinc-500">Role</dt><dd className="font-mono text-xs">{s.database.db_user}</dd>
            <dt className="text-zinc-500">Size</dt><dd>{s.database.db_size}</dd>
            <dt className="text-zinc-500">Connections</dt><dd className="num">{s.database.connections}</dd>
          </dl>
        </Card>
      </div>

      <Card className="mb-6">
        <CardHeader title="Dead-letter queue" subtitle="Messages that failed 5 times with exponential backoff. Fix the cause, then replay." />
        {dead.length === 0 ? <p className="px-5 py-6 text-sm text-zinc-500">Empty - every message was handled.</p> : (
          <ul className="divide-y divide-zinc-100 text-sm">
            {dead.map((m) => (
              <li key={`${m.q}-${m.msg_id}`} className="flex items-start justify-between gap-4 px-5 py-3">
                <div className="min-w-0">
                  <div className="font-mono text-xs text-zinc-500">{m.q} #{m.msg_id} · {ago(m.enqueued_at)}</div>
                  <div className="truncate font-mono text-xs">{JSON.stringify(m.message)}</div>
                </div>
                {canAct && <Button size="sm" variant="secondary" onClick={() => replay.mutate({ q: m.q, id: m.msg_id })}><RotateCcw className="size-4" aria-hidden /> Replay</Button>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Notifications" subtitle="Written by queue consumers; e-mail is sent through Resend when configured, otherwise simulated" />
          <div className="max-h-[480px] overflow-y-auto"><table className="w-full table-fixed text-sm">
            <tbody className="divide-y divide-zinc-100">
              {s.notifications.map((n) => (
                <tr key={n.notification_id}>
                  <td className="truncate px-5 py-2.5"><div className="truncate font-medium">{n.subject}</div><div className="text-xs text-zinc-500">{n.template} → {n.recipient}</div>{n.last_error && <div className="text-xs text-red-600">{n.last_error}</div>}</td>
                  <td className="w-24 px-3 py-2.5 align-top"><Badge tone={NOTIF_TONE[n.status as keyof typeof NOTIF_TONE] ?? "zinc"}>{n.status.toLowerCase()}</Badge></td>
                  <td className="w-28 whitespace-nowrap px-5 py-2.5 text-right align-top text-zinc-500">{ago(n.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </Card>
        <Card>
          <CardHeader title="Audit log" subtitle="Row-level trigger on products, coupons, categories, suppliers" />
          <div className="max-h-[480px] overflow-y-auto"><table className="w-full table-fixed text-sm">
            <tbody className="divide-y divide-zinc-100">
              {s.audit.map((a) => (
                <tr key={a.audit_id}>
                  <td className="truncate px-5 py-2.5">
                    <div className="truncate"><Badge tone={a.action === "DELETE" ? "red" : a.action === "INSERT" ? "green" : "zinc"}>{a.action.toLowerCase()}</Badge> <span className="font-mono text-xs">{a.table_name}#{a.row_pk}</span> by {a.actor}</div>
                    {a.action === "UPDATE" && <div className="mt-1 truncate font-mono text-xs text-zinc-500" title={diff(a.old_data, a.new_data)}>{diff(a.old_data, a.new_data)}</div>}
                  </td>
                  <td className="w-28 whitespace-nowrap px-5 py-2.5 text-right align-top text-zinc-500">{ago(a.changed_at)}</td>
                </tr>
              ))}
              {s.audit.length === 0 && <tr><td className="px-5 py-6 text-zinc-500">No catalogue changes yet.</td></tr>}
            </tbody>
          </table></div>
        </Card>
      </div>
    </>
  );
}
