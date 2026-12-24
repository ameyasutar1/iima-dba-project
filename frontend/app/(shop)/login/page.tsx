"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { safeNext } from "@/components/require-auth";
import { DirectionalPage } from "@/components/motion";
import { Button, Card, ErrorBox, Field, Input } from "@/components/ui";
import { api } from "@/lib/api";

function LoginForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/auth/login", { body: { email, password } });
      await qc.invalidateQueries();
      router.push(next);
    } catch (err) {
      setError(err);
      setAttempt((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Welcome back</h1>
      <p className="mb-6 text-sm text-zinc-500">Sign in to see your cart and orders.</p>
      <Card key={attempt} className={attempt ? "shake p-6" : "p-6"}>
        <form onSubmit={submit} className="space-y-4">
          {error ? <ErrorBox error={error} /> : null}
          <Field label="Email">
            <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="Password">
            <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Button type="submit" loading={busy} className="w-full">Sign in</Button>
        </form>
        <p className="mt-4 text-center text-sm text-zinc-600">
          New here? <Link href={`/register?next=${encodeURIComponent(next)}`} transitionTypes={["lateral"]} className="font-medium text-brand-700 hover:underline">Create an account</Link>
        </p>
      </Card>
      <div className="mt-4 rounded-lg border border-dashed border-zinc-300 p-3 text-xs text-zinc-500">
        Demo account: <button type="button" className="font-mono text-zinc-700 underline decoration-zinc-300 underline-offset-2 transition-colors hover:text-brand-700 hover:decoration-brand-300" onClick={() => { setEmail("aarav.sharma@example.com"); setPassword("password123"); }}>aarav.sharma@example.com / password123</button>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <DirectionalPage>
      <div>
        <Suspense><LoginForm /></Suspense>
      </div>
    </DirectionalPage>
  );
}
