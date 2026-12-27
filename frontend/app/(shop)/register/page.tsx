"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";
import { safeNext } from "@/components/require-auth";
import { DirectionalPage } from "@/components/motion";
import { Button, Card, ErrorBox, Field, Input } from "@/components/ui";
import { ApiError, api } from "@/lib/api";

const EMPTY = { first_name: "", last_name: "", email: "", phone: "", password: "", line1: "", line2: "", city: "", state: "", postal_code: "" };

function RegisterForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const qc = useQueryClient();
  const [f, setF] = useState(EMPTY);
  const [error, setError] = useState<unknown>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const bind = (k: keyof typeof EMPTY) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }) });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await api("/auth/register", { body: { ...f, phone: f.phone || null, line2: f.line2 || null } });
      await qc.invalidateQueries();
      toast.success("Welcome to ShopSphere! Your account is ready.");
      router.push(next);
    } catch (err) {
      setError(err);
      if (err instanceof ApiError && err.fields) setFields(err.fields);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Create your account</h1>
      <p className="mb-6 text-sm text-zinc-500">Your account and delivery address are saved together, in one transaction.</p>
      <Card className="p-6">
        <form onSubmit={submit} className="space-y-6">
          {error ? <ErrorBox error={error} /> : null}
          <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <legend className="mb-3 text-sm font-semibold text-zinc-900">About you</legend>
            <Field label="First name" error={fields.first_name}><Input required autoComplete="given-name" {...bind("first_name")} /></Field>
            <Field label="Last name" error={fields.last_name}><Input required autoComplete="family-name" {...bind("last_name")} /></Field>
            <Field label="Email" error={fields.email}><Input type="email" required autoComplete="email" {...bind("email")} /></Field>
            <Field label="Phone (optional)" error={fields.phone}><Input type="tel" autoComplete="tel" {...bind("phone")} /></Field>
            <Field label="Password" hint="At least 8 characters" error={fields.password} className="sm:col-span-2">
              <Input type="password" required minLength={8} autoComplete="new-password" {...bind("password")} />
            </Field>
          </fieldset>
          <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <legend className="mb-3 text-sm font-semibold text-zinc-900">Default delivery address</legend>
            <Field label="Address line 1" error={fields.line1} className="sm:col-span-2"><Input required autoComplete="address-line1" {...bind("line1")} /></Field>
            <Field label="Address line 2 (optional)" className="sm:col-span-2"><Input autoComplete="address-line2" {...bind("line2")} /></Field>
            <Field label="City" error={fields.city}><Input required autoComplete="address-level2" {...bind("city")} /></Field>
            <Field label="State" error={fields.state}><Input required autoComplete="address-level1" {...bind("state")} /></Field>
            <Field label="PIN code" error={fields.postal_code}><Input required autoComplete="postal-code" inputMode="numeric" {...bind("postal_code")} /></Field>
          </fieldset>
          <Button type="submit" loading={busy} className="w-full" size="lg">Create account</Button>
        </form>
        <p className="mt-4 text-center text-sm text-zinc-600">
          Already have an account? <Link href={`/login?next=${encodeURIComponent(next)}`} transitionTypes={["lateral"]} className="font-medium text-brand-700 hover:underline">Sign in</Link>
        </p>
      </Card>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <DirectionalPage>
      <div>
        <Suspense><RegisterForm /></Suspense>
      </div>
    </DirectionalPage>
  );
}
