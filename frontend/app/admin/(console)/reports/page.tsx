"use client";

import { useQuery } from "@tanstack/react-query";
import { Code2 } from "lucide-react";
import { useState } from "react";
import { Card, CardHeader, ErrorBox, PageTitle, Select, SkeletonTable } from "@/components/ui";
import { api } from "@/lib/api";
import { cn } from "@/lib/format";

interface ReportResult {
  key: string;
  title: string;
  sql: string;
  rows: Record<string, unknown>[];
  columns: string[];
}

function cell(v: unknown): string {
  if (v === null || v === undefined) return "-";
  if (typeof v === "number") return Number.isInteger(v) ? v.toLocaleString("en-IN") : v.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  if (typeof v === "string" && /^-?\d+\.\d+$/.test(v)) return Number(v).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

const isNum = (v: unknown) => typeof v === "number" || (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v));

export default function ReportsPage() {
  const list = useQuery({ queryKey: ["admin", "reports"], queryFn: () => api<{ key: string; title: string }[]>("/admin/reports") });
  const [key, setKey] = useState<string | null>(null);
  const active = key ?? list.data?.[0]?.key ?? null;
  const report = useQuery({
    queryKey: ["admin", "report", active],
    queryFn: () => api<ReportResult>(`/admin/reports/${active}`),
    enabled: !!active,
  });
  const [showSql, setShowSql] = useState(true);

  if (list.isPending) return <><PageTitle title="SQL reports" /><SkeletonTable rows={6} cols={4} /></>;
  if (list.isError) return <ErrorBox error={list.error} />;
  return (
    <>
      <PageTitle title="Reports" subtitle="The analytical SQL from the project report, running live on PostgreSQL (cached 60s)" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[240px_1fr] lg:gap-6">
        {/* Phones/tablets: twelve reports fit a picker better than a sideways strip. */}
        <Select value={active ?? ""} onChange={(e) => setKey(e.target.value)} className="lg:hidden" aria-label="Choose a report">
          {list.data.map((r, i) => <option key={r.key} value={r.key}>{String(i + 1).padStart(2, "0")} · {r.title}</option>)}
        </Select>
        <nav className="hidden flex-col gap-1 lg:flex" aria-label="Reports">
          {list.data.map((r, i) => (
            <button
              key={r.key}
              onClick={() => setKey(r.key)}
              className={cn("shrink-0 rounded-lg px-3 py-2 text-left text-sm", active === r.key ? "bg-brand-50 font-medium text-brand-800" : "text-zinc-600 hover:bg-zinc-100")}
            >
              <span className="mr-2 text-xs text-zinc-400 num">{String(i + 1).padStart(2, "0")}</span>{r.title}
            </button>
          ))}
        </nav>
        <div className="min-w-0">
          {report.isPending ? <SkeletonTable rows={6} cols={4} /> : report.isError ? <ErrorBox error={report.error} /> : (
            <Card>
              <CardHeader
                title={report.data.title}
                subtitle={`${report.data.rows.length} row${report.data.rows.length === 1 ? "" : "s"}`}
                action={<button onClick={() => setShowSql(!showSql)} className="inline-flex items-center gap-1 text-sm text-brand-700 hover:underline"><Code2 className="size-4" aria-hidden /> {showSql ? "Hide" : "Show"} SQL</button>}
              />
              {showSql && <pre className="overflow-x-auto border-b border-zinc-100 bg-zinc-950 px-5 py-4 font-mono text-xs leading-relaxed text-zinc-100">{report.data.sql}</pre>}
              {report.data.rows.length === 0 ? <p className="px-5 py-6 text-sm text-zinc-500">No rows - the query ran fine, nothing matches right now.</p> : (
                <div className="max-h-[70vh] overflow-auto overscroll-contain lg:max-h-[560px]">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-white"><tr className="border-b border-zinc-100 text-left text-xs uppercase tracking-wide text-zinc-500">
                      {report.data.columns.map((c) => <th key={c} className={cn("whitespace-nowrap px-4 py-2 font-medium", isNum(report.data.rows[0]?.[c]) && "text-right")}>{c}</th>)}
                    </tr></thead>
                    <tbody className="divide-y divide-zinc-100">
                      {report.data.rows.map((row, i) => (
                        <tr key={i}>
                          {report.data.columns.map((c) => {
                            const v = row[c];
                            const numeric = isNum(v);
                            return <td key={c} className={cn("whitespace-nowrap px-4 py-2", numeric && "text-right num")}>{cell(v)}</td>;
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
