"use client";

import { Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { resetPassword } from "@/server/actions";

function Form() {
  const token = useSearchParams().get("token") || "";
  const router = useRouter();
  return (
    <main className="content" style={{ minHeight: "100vh", display: "grid", placeItems: "center" }}>
      <form className="card glass-strong" style={{ width: "min(440px, 100%)", display: "grid", gap: 12 }} onSubmit={async (event) => {
        event.preventDefault();
        const result = await resetPassword({ token, password: String(new FormData(event.currentTarget).get("password") || "") });
        if (!result.ok) toast.error(result.error);
        else { toast.success(result.message); router.push("/login"); }
      }}>
        <h1>Choose a new password</h1>
        <input className="field" type="password" name="password" required aria-label="New password" />
        <button className="btn-primary" type="submit">Update password</button>
      </form>
    </main>
  );
}

export default function ResetPage() {
  return <Suspense><Form /></Suspense>;
}
