"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { WorkflowEditor } from "@/components/work";
import { deleteProject, updateProject } from "@/server/actions";
import { dayInput } from "@/lib/utils";

type Data = {
  canManage: boolean;
  project: {
    id: string;
    key: string;
    name: string;
    description: string;
    icon: string;
    color: string;
    status: string;
    startDate: string | null;
    dueDate: string | null;
  };
  statuses: { id: string; name: string; category: string; color: string }[];
};

export function ProjectSettings({ data }: { data: Data }) {
  const router = useRouter();
  if (!data.canManage) return <p className="muted">Only project managers can change these settings.</p>;
  return (
    <div className="page">
      <form className="card glass page" onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const result = await updateProject({
          id: data.project.id,
          name: String(form.get("name")),
          description: String(form.get("description")),
          status: String(form.get("status")) as "ACTIVE",
          icon: String(form.get("icon")),
          color: String(form.get("color")),
          startDate: String(form.get("startDate") || "") || null,
          dueDate: String(form.get("dueDate") || "") || null,
        });
        if (!result.ok) toast.error(result.error);
        else { toast.success("Project saved"); router.refresh(); }
      }}>
        <h2>Project</h2>
        <input className="field" name="name" defaultValue={data.project.name} aria-label="Name" />
        <textarea className="field" name="description" defaultValue={data.project.description} aria-label="Description" />
        <div className="grid-3">
          <input className="field" name="icon" defaultValue={data.project.icon} aria-label="Icon" />
          <input className="field" name="color" type="color" defaultValue={data.project.color} aria-label="Color" />
          <select className="field" name="status" defaultValue={data.project.status} aria-label="Status">
            <option value="PLANNED">Planned</option>
            <option value="ACTIVE">Active</option>
            <option value="ON_HOLD">On hold</option>
            <option value="COMPLETED">Completed</option>
            <option value="ARCHIVED">Archived</option>
          </select>
        </div>
        <div className="grid-2">
          <input className="field" type="date" name="startDate" defaultValue={dayInput(data.project.startDate)} aria-label="Start" />
          <input className="field" type="date" name="dueDate" defaultValue={dayInput(data.project.dueDate)} aria-label="Due" />
        </div>
        <button className="btn-primary" type="submit">Save project</button>
      </form>
      <section className="card glass page">
        <h2>Workflow</h2>
        <WorkflowEditor projectId={data.project.id} statuses={data.statuses} />
      </section>
      <form className="card glass page" onSubmit={async (event) => {
        event.preventDefault();
        const confirm = String(new FormData(event.currentTarget).get("confirm") || "");
        const result = await deleteProject({ id: data.project.id, confirm });
        if (result && !result.ok) toast.error(result.error);
      }}>
        <h2>Delete project</h2>
        <p className="muted">Type {data.project.key} to permanently delete the project and its tasks.</p>
        <input className="field" name="confirm" aria-label="Confirm project key" />
        <button className="btn-danger" type="submit">Delete project</button>
      </form>
    </div>
  );
}
