"use client";

import Link from "next/link";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { toast } from "sonner";
import { register } from "@/server/actions";

const schema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
});

export default function RegisterPage() {
  const form = useForm({ defaultValues: { name: "", email: "", password: "" } });
  return (
    <main className="content" style={{ minHeight: "100vh", display: "grid", placeItems: "center" }}>
      <form className="card glass-strong" style={{ width: "min(440px, 100%)", display: "grid", gap: 12 }} onSubmit={form.handleSubmit(async (values) => {
        const parsed = schema.safeParse(values);
        if (!parsed.success) { toast.error(parsed.error.issues[0]?.message || "Check the form"); return; }
        const result = await register(parsed.data);
        if (!result.ok) toast.error(result.error);
        else toast.success(result.message || "Check your email for the verification link.");
      })}>
        <div className="kicker">Sandy Velora</div>
        <h1>Create your account</h1>
        <label className="label">Name<input className="field" {...form.register("name")} /></label>
        <label className="label">Email<input className="field" type="email" {...form.register("email")} /></label>
        <label className="label">Password<input className="field" type="password" {...form.register("password")} /></label>
        <button className="btn-primary" type="submit">Create account</button>
        <Link href="/login">Already have an account</Link>
      </form>
    </main>
  );
}
