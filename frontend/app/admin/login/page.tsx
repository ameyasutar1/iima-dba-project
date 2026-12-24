"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button, Card, ErrorBox, Field, Input } from "@/components/ui";
import { api } from "@/lib/api";

function AdminLogin() {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const qc = useQueryClient();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/admin/auth/login", { body: { username, password } });
      await qc.invalidateQueries({ queryKey: ["admin-me"] });
      router.push(next && next.startsWith("/admin") ? next : "/admin");
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-900 px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-2 text-white">
          <span className="flex size-9 items-center justify-center rounded-lg bg-brand-500"><ShieldCheck className="size-5" aria-hidden /></span>
          <span className="text-lg font-semibold">ShopSphere back office</span>
        </div>
        <Card className="p-6">
          <form onSubmit={submit} className="space-y-4">
            {error ? <ErrorBox error={error} /> : null}
            <Field label="Username"><Input autoComplete="username" required value={username} onChange={(e) => setUsername(e.target.value)} /></Field>
            <Field label="Password"><Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
            <Button type="submit" loading={busy} className="w-full">Sign in</Button>
          </form>
        </Card>
        <p className="mt-4 text-xs text-zinc-400">
          Demo: <button className="font-mono underline" onClick={() => { setUsername("admin"); setPassword("admin123"); }}>admin / admin123</button> (full access) ·{" "}
          <button className="font-mono underline" onClick={() => { setUsername("ops"); setPassword("admin123"); }}>ops / admin123</button> (orders only)
        </p>
      </div>
    </div>
  );
}

export default function AdminLoginPage() {
  return <Suspense><AdminLogin /></Suspense>;
}
