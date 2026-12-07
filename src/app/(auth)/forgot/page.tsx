"use client";

import Link from "next/link";
import { toast } from "sonner";
import { forgotPassword } from "@/server/actions";

export default function ForgotPage() {
  return (
    <main className="content" style={{ minHeight: "100vh", display: "grid", placeItems: "center" }}>
      <form className="card glass-strong" style={{ width: "min(440px, 100%)", display: "grid", gap: 12 }} onSubmit={async (event) => {
        event.preventDefault();
        const result = await forgotPassword({ email: String(new FormData(event.currentTarget).get("email") || "") });
        if (!result.ok) toast.error(result.error);
        else toast.success(result.message || "Check your email for the reset link.");
      }}>
        <h1>Reset password</h1>
        <p className="muted">We’ll email a reset link if there’s an active account for this address.</p>
        <input className="field" type="email" name="email" required aria-label="Email" />
        <button className="btn-primary" type="submit">Create reset link</button>
        <Link href="/login">Back to sign in</Link>
      </form>
    </main>
  );
}
