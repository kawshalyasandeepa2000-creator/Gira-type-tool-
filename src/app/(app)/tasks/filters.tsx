"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

export function FilterBar({
  projects,
  members,
  statuses,
  labels,
  query,
  current,
  onSave,
}: {
  projects: { id: string; name: string }[];
  members: { id: string; name: string }[];
  statuses: { id: string; name: string }[];
  labels: { id: string; name: string }[];
  query: Record<string, string | undefined>;
  current: string;
  onSave: (input: { name: string; query: string }) => Promise<{ ok: boolean; error?: string }>;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  function go(key: string, value: string) {
    const params = new URLSearchParams(current);
    if (value) params.set(key, value);
    else params.delete(key);
    router.push(`/tasks?${params.toString()}`);
  }
  return (
    <div className="card glass" style={{ display: "grid", gap: 10 }}>
      <div className="grid-4">
        <input className="field" defaultValue={query.q || ""} placeholder="Search title or key" aria-label="Search tasks" onBlur={(event) => go("q", event.target.value)} />
        <select className="field" defaultValue={query.project || ""} aria-label="Project" onChange={(event) => go("project", event.target.value)}><option value="">All projects</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select>
        <select className="field" defaultValue={query.status || ""} aria-label="Status" onChange={(event) => go("status", event.target.value)}><option value="">All statuses</option>{statuses.map((status) => <option key={status.id} value={status.id}>{status.name}</option>)}</select>
        <select className="field" defaultValue={query.priority || ""} aria-label="Priority" onChange={(event) => go("priority", event.target.value)}><option value="">All priorities</option>{["HIGHEST", "HIGH", "MEDIUM", "LOW", "LOWEST"].map((priority) => <option key={priority}>{priority}</option>)}</select>
        <select className="field" defaultValue={query.assignee || ""} aria-label="Assignee" onChange={(event) => go("assignee", event.target.value)}><option value="">Anyone</option>{members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select>
        <select className="field" defaultValue={query.label || ""} aria-label="Label" onChange={(event) => go("label", event.target.value)}><option value="">All labels</option>{labels.map((label) => <option key={label.id} value={label.id}>{label.name}</option>)}</select>
      </div>
      <form className="row" onSubmit={async (event) => {
        event.preventDefault();
        const result = await onSave({ name, query: current });
        if (!result.ok) toast.error(result.error || "Could not save the view");
        else { toast.success("View saved"); router.refresh(); }
      }}>
        <input className="field" value={name} onChange={(event) => setName(event.target.value)} placeholder="Name this view" aria-label="Saved view name" />
        <button className="btn" type="submit">Save filter</button>
      </form>
    </div>
  );
}
