"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { verifyEmail } from "@/server/actions";

function VerifyForm() {
  const token = useSearchParams().get("token");
  const [message, setMessage] = useState("");
  const [verified, setVerified] = useState(false);
  return (
    <main className="content" style={{ minHeight: "100vh", display: "grid", placeItems: "center" }}>
      <form className="card glass-strong" style={{ width: "min(440px, 100%)", display: "grid", gap: 12 }} onSubmit={async (event) => {
        event.preventDefault();
        const password = new FormData(event.currentTarget).get("password");
        const result = await verifyEmail({ token, password });
        setVerified(result.ok);
        setMessage(result.ok ? result.message || "Email verified." : result.error);
      }}>
        <h1>{verified ? "Email verified" : "Verify your email"}</h1>
        <p aria-live="polite">{message || (token ? "Enter your password to confirm your email address." : "Missing verification link.")}</p>
        {token && !verified && <>
          <label className="label">Password<input className="field" type="password" name="password" autoComplete="current-password" required /></label>
          <button className="btn-primary" type="submit">Verify email</button>
        </>}
        <Link href="/login">Continue to sign in</Link>
      </form>
    </main>
  );
}

export default function VerifyPage() {
  return <Suspense><VerifyForm /></Suspense>;
}
