"use client";

import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { createWorkspace } from "@/server/actions";

export default function OnboardingPage() {
  const form = useForm({ defaultValues: { name: "", description: "" } });
  return (
    <main className="content" style={{ minHeight: "100vh", display: "grid", placeItems: "center" }}>
      <form className="card glass-strong" style={{ width: "min(480px, 100%)", display: "grid", gap: 12 }} onSubmit={form.handleSubmit(async (values) => {
        const result = await createWorkspace(values);
        if (result && !result.ok) toast.error(result.error);
      })}>
        <div className="kicker">Welcome to Sandy Velora</div>
        <h1>Create a workspace</h1>
        <p className="muted">Projects, people, and tasks stay inside this workspace.</p>
        <input className="field" placeholder="Workspace name" {...form.register("name")} aria-label="Workspace name" />
        <textarea className="field" placeholder="What is this workspace for?" {...form.register("description")} aria-label="Description" />
        <button className="btn-primary" type="submit">Create workspace</button>
      </form>
    </main>
  );
}
