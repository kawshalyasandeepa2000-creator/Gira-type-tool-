"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { login } from "@/server/actions";

function LoginForm() {
  const params = useSearchParams();
  const next = params.get("next") || "";
  const form = useForm({ defaultValues: { email: "", password: "" } });

  return (
    <main className="content" style={{ minHeight: "100vh", display: "grid", placeItems: "center" }}>
      <form
        className="card glass-strong"
        style={{ width: "min(440px, 100%)", display: "grid", gap: 12 }}
        onSubmit={form.handleSubmit(async (values) => {
          const result = await login({ ...values, next });
          if (result && !result.ok) {
            toast.error(result.error);
            if (result.href) window.location.href = result.href;
          }
        })}
      >
        <div className="kicker">Sandy Velora</div>
        <h1>Sign in</h1>
        <p className="muted">Project work, sprints, and team access in one workspace.</p>
        <label className="label">Email<input className="field" type="email" {...form.register("email")} /></label>
        <label className="label">Password<input className="field" type="password" {...form.register("password")} /></label>
        <button className="btn-primary" type="submit">Sign in</button>
        <div className="spread"><Link href="/forgot">Forgot password</Link><Link href="/register">Create account</Link></div>
      </form>
    </main>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
