"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import {
  addChecklist, addComment, addRelation, bulkDeleteTasks, bulkUpdateTasks, createLabel, createMilestone,
  createSprint, deleteChecklist, deleteComment, deleteRelation, deleteTask, logTime, saveWorkflow,
  startSprint, closeSprint, toggleChecklist, toggleWatch, updateTask, deleteMilestone,
} from "@/server/actions";
import { CATEGORIES, PRIORITIES, TASK_TYPES } from "@/lib/constants";
import { dayInput, formatWhen } from "@/lib/utils";
import type { TaskDTO } from "@/lib/types";
import { Rich } from "./ui";

const COLORS = ["#2563eb", "#7c3aed", "#0891b2", "#d97706", "#059669", "#e11d48"];

export function Trend({ data }: { data: { label: string; completed: number }[] }) {
  return (
    <div style={{ height: 240 }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,.35)" />
          <XAxis dataKey="label" />
          <YAxis allowDecimals={false} />
          <Tooltip />
          <Line type="monotone" dataKey="completed" stroke="#2563eb" strokeWidth={2.4} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function Donut({ data }: { data: { name: string; value: number }[] }) {
  return (
    <div style={{ height: 240 }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius={58} outerRadius={80}>
            {data.map((entry, index) => <Cell key={entry.name} fill={COLORS[index % COLORS.length]} />)}
          </Pie>
          <Legend />
          <Tooltip />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export function Bars({ data }: { data: { name: string; value: number }[] }) {
  return (
    <div style={{ height: 240 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,.35)" />
          <XAxis dataKey="name" />
          <YAxis allowDecimals={false} />
          <Tooltip />
          <Bar dataKey="value" fill="#0891b2" radius={8} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function Burndown({ data }: { data: { day: string; remaining: number; ideal: number }[] }) {
  return (
    <div style={{ height: 240 }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,.35)" />
          <XAxis dataKey="day" />
          <YAxis />
          <Tooltip />
          <Legend />
          <Line dataKey="remaining" stroke="#e11d48" strokeWidth={2} />
          <Line dataKey="ideal" stroke="#64748b" strokeDasharray="4 4" />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function TaskTable({
  tasks,
  statuses,
  members,
  canWrite,
  timezone,
}: {
  tasks: TaskDTO[];
  statuses: { id: string; name: string }[];
  members: { id: string; name: string }[];
  canWrite: boolean;
  timezone: string;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [sort, setSort] = useState<"updated" | "priority" | "due" | "key">("updated");
  const [page, setPage] = useState(0);
  const ordered = [...tasks].sort((a, b) => {
    if (sort === "key") return a.key.localeCompare(b.key);
    if (sort === "due") return (a.dueDate || "9").localeCompare(b.dueDate || "9");
    if (sort === "priority") return a.priority.localeCompare(b.priority);
    return b.updatedAt.localeCompare(a.updatedAt);
  });
  const slice = ordered.slice(page * 12, page * 12 + 12);
  const all = slice.length > 0 && slice.every((task) => selected.includes(task.id));

  async function apply(patch: { statusId?: string; assigneeId?: string | null; priority?: "HIGH" | "MEDIUM" | "LOW" | "HIGHEST" | "LOWEST" }) {
    const result = await bulkUpdateTasks({ ids: selected, ...patch });
    if (!result.ok) toast.error(result.error);
    else { toast.success(result.message || "Updated"); setSelected([]); router.refresh(); }
  }

  return (
    <div className="page">
      <div className="spread">
        <select className="field" style={{ width: 180 }} value={sort} onChange={(event) => setSort(event.target.value as typeof sort)} aria-label="Sort tasks">
          <option value="updated">Recently updated</option>
          <option value="priority">Priority</option>
          <option value="due">Due date</option>
          <option value="key">Key</option>
        </select>
        {canWrite && selected.length > 0 && (
          <div className="row">
            <select className="field" aria-label="Bulk status" defaultValue="" onChange={(event) => event.target.value && apply({ statusId: event.target.value })}>
              <option value="">Set status</option>
              {statuses.map((status) => <option key={status.id} value={status.id}>{status.name}</option>)}
            </select>
            <select className="field" aria-label="Bulk assignee" defaultValue="" onChange={(event) => event.target.value && apply({ assigneeId: event.target.value })}>
              <option value="">Assign</option>
              {members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
            </select>
            <button className="btn-danger" type="button" onClick={async () => {
              if (!confirm(`Delete ${selected.length} tasks?`)) return;
              const result = await bulkDeleteTasks(selected);
              if (!result.ok) toast.error(result.error);
              else { toast.success("Deleted"); setSelected([]); router.refresh(); }
            }}>Delete</button>
          </div>
        )}
      </div>
      <div className="card glass table-wrap">
        <table>
          <thead>
            <tr>
              <th><input type="checkbox" checked={all} aria-label="Select page" onChange={(event) => setSelected(event.target.checked ? slice.map((task) => task.id) : [])} /></th>
              <th>Key</th><th>Title</th><th>Status</th><th>Priority</th><th>Assignee</th><th>Due</th>
            </tr>
          </thead>
          <tbody>
            {slice.map((task) => (
              <tr key={task.id}>
                <td><input type="checkbox" checked={selected.includes(task.id)} aria-label={`Select ${task.key}`} onChange={(event) => setSelected((curr) => event.target.checked ? [...curr, task.id] : curr.filter((id) => id !== task.id))} /></td>
                <td className="mono"><Link href={`/tasks/${task.id}`}>{task.key}</Link></td>
                <td><Link href={`/tasks/${task.id}`}>{task.title}</Link></td>
                <td>{task.statusName}</td>
                <td>{task.priority}</td>
                <td>{task.assigneeName || "Unassigned"}</td>
                <td>{formatWhen(task.dueDate, timezone)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {tasks.length === 0 && <p className="muted">No tasks match these filters.</p>}
      </div>
      <div className="row">
        <button className="btn" type="button" disabled={page === 0} onClick={() => setPage((value) => value - 1)}>Previous</button>
        <span className="muted">Page {page + 1} of {Math.max(1, Math.ceil(ordered.length / 12))}</span>
        <button className="btn" type="button" disabled={(page + 1) * 12 >= ordered.length} onClick={() => setPage((value) => value + 1)}>Next</button>
      </div>
    </div>
  );
}

export function CalendarView({ tasks, canWrite, timezone }: { tasks: TaskDTO[]; canWrite: boolean; timezone: string }) {
  const router = useRouter();
  const [cursor, setCursor] = useState(() => new Date());
  const [mode, setMode] = useState<"month" | "week">("month");
  const start = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), 1));
  const gridStart = new Date(start);
  gridStart.setUTCDate(1 - ((start.getUTCDay() + 6) % 7));
  const days = Array.from({ length: mode === "week" ? 7 : 42 }, (_, index) => {
    const day = new Date(gridStart);
    if (mode === "week") {
      const week = new Date(cursor);
      const mondayOffset = (week.getUTCDay() + 6) % 7;
      week.setUTCDate(week.getUTCDate() - mondayOffset + index);
      return week;
    }
    day.setUTCDate(gridStart.getUTCDate() + index);
    return day;
  });
  return (
    <div className="page">
      <div className="spread">
        <div className="row">
          <button className="btn" type="button" onClick={() => setCursor(new Date(cursor.getTime() - (mode === "week" ? 7 : 30) * 86400000))}>Back</button>
          <strong>{cursor.toLocaleString("en", { month: "long", year: "numeric", timeZone: "UTC" })}</strong>
          <button className="btn" type="button" onClick={() => setCursor(new Date(cursor.getTime() + (mode === "week" ? 7 : 30) * 86400000))}>Next</button>
        </div>
        <div className="row">
          <button className={mode === "month" ? "btn-primary" : "btn"} type="button" onClick={() => setMode("month")}>Month</button>
          <button className={mode === "week" ? "btn-primary" : "btn"} type="button" onClick={() => setMode("week")}>Week</button>
        </div>
      </div>
      <div className="calendar">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label) => <div key={label} className="kicker">{label}</div>)}
        {days.map((day) => {
          const key = day.toISOString().slice(0, 10);
          const items = tasks.filter((task) => task.dueDate?.slice(0, 10) === key);
          return (
            <div key={key} className="day" onDragOver={(event) => event.preventDefault()} onDrop={async (event) => {
              const id = event.dataTransfer.getData("text/plain");
              if (!canWrite || !id) return;
              const result = await updateTask({ id, dueDate: key });
              if (!result.ok) toast.error(result.error);
              else router.refresh();
            }}>
              <strong>{day.getUTCDate()}</strong>
              {items.map((task) => (
                <Link key={task.id} href={`/tasks/${task.id}`} draggable={canWrite} onDragStart={(event) => event.dataTransfer.setData("text/plain", task.id)} className="chip" style={{ display: "block", marginTop: 4 }}>
                  {task.key}
                </Link>
              ))}
            </div>
          );
        })}
      </div>
      <p className="muted">Drag a task to another day to reschedule it. Times use {timezone}.</p>
    </div>
  );
}

export function TimelineView({
  tasks,
  milestones,
  canWrite,
  projectId,
}: {
  tasks: TaskDTO[];
  milestones: { id: string; name: string; date: string; description: string }[];
  canWrite: boolean;
  projectId?: string;
}) {
  const router = useRouter();
  const dated = tasks.filter((task) => task.startDate || task.dueDate);
  const stamps = dated.flatMap((task) => [task.startDate, task.dueDate].filter(Boolean) as string[]).map((value) => new Date(value).getTime());
  const min = stamps.length ? Math.min(...stamps) : Date.now();
  const max = Math.max(min + 14 * 86400000, stamps.length ? Math.max(...stamps) : Date.now() + 14 * 86400000);
  const span = max - min;
  return (
    <div className="page">
      <div className="card glass" style={{ display: "grid", gap: 10 }}>
        {milestones.map((milestone) => (
          <div key={milestone.id} className="spread">
            <span>◆ {milestone.name} · {formatWhen(milestone.date)}</span>
            {canWrite && <button className="btn-ghost" type="button" onClick={async () => { await deleteMilestone(milestone.id); router.refresh(); }}>Remove</button>}
          </div>
        ))}
        {dated.length === 0 && <p className="muted">Add start or due dates to place work on the roadmap.</p>}
        {dated.map((task) => {
          const start = new Date(task.startDate || task.dueDate || task.updatedAt).getTime();
          const end = new Date(task.dueDate || task.startDate || task.updatedAt).getTime();
          const left = ((start - min) / span) * 100;
          const width = Math.max(8, ((Math.max(end, start) - start) / span) * 100);
          return (
            <div key={task.id} style={{ position: "relative", height: 36 }}>
              <div
                className="bar"
                style={{ position: "absolute", left: `${left}%`, width: `${width}%`, background: task.projectColor }}
                onPointerDown={(event) => {
                  if (!canWrite) return;
                  const origin = event.clientX;
                  const target = event.currentTarget;
                  function move(ev: PointerEvent) {
                    const days = Math.round((ev.clientX - origin) / Math.max(target.parentElement?.clientWidth || 1, 1) * ((max - min) / 86400000));
                    target.dataset.days = String(days);
                  }
                  async function up() {
                    window.removeEventListener("pointermove", move);
                    window.removeEventListener("pointerup", up);
                    const days = Number(target.dataset.days || 0);
                    if (!days) return;
                    const shift = (value: string | null) => {
                      if (!value) return null;
                      const next = new Date(value);
                      next.setUTCDate(next.getUTCDate() + days);
                      return next.toISOString().slice(0, 10);
                    };
                    const result = await updateTask({ id: task.id, startDate: shift(task.startDate), dueDate: shift(task.dueDate) });
                    if (!result.ok) toast.error(result.error);
                    else router.refresh();
                  }
                  window.addEventListener("pointermove", move);
                  window.addEventListener("pointerup", up);
                }}
              >
                <Link href={`/tasks/${task.id}`} style={{ color: "white" }}>{task.key} {task.title}</Link>
              </div>
            </div>
          );
        })}
      </div>
      {canWrite && projectId && (
        <form className="card glass grid-2" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const result = await createMilestone({ projectId, name: String(form.get("name")), date: String(form.get("date")), description: String(form.get("description") || "") });
          if (!result.ok) toast.error(result.error);
          else { toast.success("Milestone added"); router.refresh(); }
        }}>
          <input className="field" name="name" placeholder="Milestone" required aria-label="Milestone name" />
          <input className="field" name="date" type="date" required aria-label="Milestone date" />
          <input className="field" name="description" placeholder="Note" aria-label="Milestone note" />
          <button className="btn-primary" type="submit">Add milestone</button>
        </form>
      )}
    </div>
  );
}

type Detail = {
  canWrite: boolean;
  task: TaskDTO;
  comments: { id: string; body: string; createdAt: string; author: string; authorId: string }[];
  checklist: { id: string; title: string; done: boolean }[];
  subtasks: TaskDTO[];
  attachments: { id: string; name: string; href: string; size: number }[];
  watchers: string[];
  watching: boolean;
  timeEntries: { id: string; minutes: number; note: string; name: string; createdAt: string }[];
  relations: { id: string; type: string; key: string; title: string; href: string }[];
  statuses: { id: string; name: string; category: string }[];
  sprints: { id: string; name: string; state: string }[];
  labels: { id: string; name: string; color: string }[];
  members: { id: string; name: string }[];
  epics: { id: string; key: string; title: string }[];
  siblings: { id: string; key: string; title: string }[];
  activity: { id: string; summary: string; createdAt: string }[];
};

export function TaskEditor({ detail, timezone }: { detail: Detail; timezone: string }) {
  const router = useRouter();
  const { task, canWrite } = detail;
  const [description, setDescription] = useState(task.description);
  async function save(patch: Record<string, unknown>) {
    const result = await updateTask({ id: task.id, ...patch });
    if (!result.ok) toast.error(result.error);
    else router.refresh();
  }
  return (
    <div className="grid-2">
      <div className="page">
        <div className="card glass page">
          <div className="spread">
            <span className="mono">{task.key}</span>
            <button className="btn" type="button" onClick={async () => { const result = await toggleWatch(task.id); if (!result.ok) toast.error(result.error); else router.refresh(); }}>{detail.watching ? "Unwatch" : "Watch"}</button>
          </div>
          <input className="field" defaultValue={task.title} disabled={!canWrite} aria-label="Title" onBlur={(event) => event.target.value !== task.title && save({ title: event.target.value })} />
          <div className="row">
            <button className="btn-ghost" type="button" onClick={() => setDescription((value) => `**${value}**`)}>Bold</button>
            <button className="btn-ghost" type="button" onClick={() => setDescription((value) => `${value}\n- `)}>List</button>
          </div>
          <textarea className="field" value={description} disabled={!canWrite} aria-label="Description" onChange={(event) => setDescription(event.target.value)} />
          {canWrite && <button className="btn" type="button" onClick={() => save({ description })}>Save description</button>}
          <Rich text={description} />
        </div>
        <section className="card glass page">
          <h3>Checklist</h3>
          {detail.checklist.map((item) => (
            <label key={item.id} className="spread">
              <span className="row"><input type="checkbox" checked={item.done} disabled={!canWrite} onChange={async () => { await toggleChecklist(item.id); router.refresh(); }} /> {item.title}</span>
              {canWrite && <button className="btn-ghost" type="button" onClick={async () => { await deleteChecklist(item.id); router.refresh(); }}>Remove</button>}
            </label>
          ))}
          {canWrite && <form className="row" onSubmit={async (event) => { event.preventDefault(); const title = String(new FormData(event.currentTarget).get("title") || ""); const result = await addChecklist({ taskId: task.id, title }); if (!result.ok) toast.error(result.error); else { event.currentTarget.reset(); router.refresh(); } }}><input className="field" name="title" placeholder="Add an item" aria-label="Checklist item" /><button className="btn" type="submit">Add</button></form>}
        </section>
        <section className="card glass page">
          <h3>Subtasks</h3>
          {detail.subtasks.map((sub) => <Link key={sub.id} href={`/tasks/${sub.id}`}>{sub.key} · {sub.title}</Link>)}
          {canWrite && <form className="row" onSubmit={async (event) => {
            event.preventDefault();
            const { createTask } = await import("@/server/actions");
            const result = await createTask({ projectId: task.projectId, title: String(new FormData(event.currentTarget).get("title")), type: "SUBTASK", parentId: task.id });
            if (!result.ok) toast.error(result.error); else router.refresh();
          }}><input className="field" name="title" placeholder="Subtask title" aria-label="Subtask title" /><button className="btn" type="submit">Add</button></form>}
        </section>
        <section className="card glass page">
          <h3>Links</h3>
          {detail.relations.map((relation) => (
            <div key={relation.id} className="spread"><Link href={relation.href}>{relation.type} {relation.key} {relation.title}</Link>{canWrite && <button className="btn-ghost" type="button" onClick={async () => { await deleteRelation(relation.id); router.refresh(); }}>Remove</button>}</div>
          ))}
          {canWrite && (
            <form className="grid-2" onSubmit={async (event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const result = await addRelation({ fromId: task.id, toId: String(form.get("toId")), type: String(form.get("type")) as "RELATES" });
              if (!result.ok) toast.error(result.error); else router.refresh();
            }}>
              <select className="field" name="type" aria-label="Link type"><option>RELATES</option><option>BLOCKS</option><option>DUPLICATES</option></select>
              <select className="field" name="toId" aria-label="Related task">{detail.siblings.map((item) => <option key={item.id} value={item.id}>{item.key} {item.title}</option>)}</select>
              <button className="btn" type="submit">Link task</button>
            </form>
          )}
        </section>
        <section className="card glass page">
          <h3>Comments</h3>
          {detail.comments.map((comment) => (
            <article key={comment.id}>
              <strong>{comment.author}</strong> <span className="muted">{formatWhen(comment.createdAt, timezone, true)}</span>
              <Rich text={comment.body} />
              {canWrite && <button className="btn-ghost" type="button" onClick={async () => { await deleteComment(comment.id); router.refresh(); }}>Delete</button>}
            </article>
          ))}
          {canWrite && <form className="page" onSubmit={async (event) => {
            event.preventDefault();
            const result = await addComment({ taskId: task.id, body: String(new FormData(event.currentTarget).get("body") || "") });
            if (!result.ok) toast.error(result.error); else { event.currentTarget.reset(); router.refresh(); }
          }}><textarea className="field" name="body" placeholder="Write a comment. Use @Name to mention someone." aria-label="Comment" /><button className="btn-primary" type="submit">Comment</button></form>}
        </section>
        <section className="card glass page">
          <h3>Activity</h3>
          {detail.activity.map((item) => <p key={item.id}>{item.summary} <span className="muted">{formatWhen(item.createdAt, timezone, true)}</span></p>)}
        </section>
      </div>
      <aside className="page">
        <section className="card glass page">
          <Select label="Type" value={task.type} disabled={!canWrite} options={TASK_TYPES.map((item) => [item.id, item.label])} onChange={(type) => save({ type })} />
          <Select label="Status" value={task.statusId} disabled={!canWrite} options={detail.statuses.map((item) => [item.id, item.name])} onChange={(statusId) => save({ statusId })} />
          <Select label="Priority" value={task.priority} disabled={!canWrite} options={PRIORITIES.map((item) => [item.id, item.label])} onChange={(priority) => save({ priority })} />
          <Select label="Assignee" value={task.assigneeId || ""} disabled={!canWrite} options={[["", "Unassigned"], ...detail.members.map((item) => [item.id, item.name] as [string, string])]} onChange={(assigneeId) => save({ assigneeId: assigneeId || null })} />
          <Select label="Sprint" value={task.sprintId || ""} disabled={!canWrite} options={[["", "Backlog"], ...detail.sprints.map((item) => [item.id, `${item.name} (${item.state})`] as [string, string])]} onChange={(sprintId) => save({ sprintId: sprintId || null })} />
          <Select label="Epic" value={task.epicId || ""} disabled={!canWrite} options={[["", "None"], ...detail.epics.map((item) => [item.id, `${item.key} ${item.title}`] as [string, string])]} onChange={(epicId) => save({ epicId: epicId || null })} />
          <label className="label">Points<input className="field" type="number" defaultValue={task.points ?? ""} disabled={!canWrite} aria-label="Points" onBlur={(event) => save({ points: event.target.value ? Number(event.target.value) : null })} /></label>
          <label className="label">Estimate hours<input className="field" type="number" defaultValue={task.estimateMin ? task.estimateMin / 60 : ""} disabled={!canWrite} aria-label="Estimate hours" onBlur={(event) => save({ estimateMin: event.target.value ? Math.round(Number(event.target.value) * 60) : null })} /></label>
          <label className="label">Start<input className="field" type="date" defaultValue={dayInput(task.startDate)} disabled={!canWrite} aria-label="Start date" onChange={(event) => save({ startDate: event.target.value || null })} /></label>
          <label className="label">Due<input className="field" type="date" defaultValue={dayInput(task.dueDate)} disabled={!canWrite} aria-label="Due date" onChange={(event) => save({ dueDate: event.target.value || null })} /></label>
          <div className="muted">Reporter {task.reporterName}</div>
          <div className="muted">Watching: {detail.watchers.join(", ") || "nobody"}</div>
          <div className="row" style={{ flexWrap: "wrap" }}>
            {detail.labels.map((label) => {
              const on = task.labels.some((item) => item.id === label.id);
              return <button key={label.id} className="chip" type="button" disabled={!canWrite} style={{ borderColor: label.color }} onClick={() => {
                const labelIds = on ? task.labels.filter((item) => item.id !== label.id).map((item) => item.id) : [...task.labels.map((item) => item.id), label.id];
                save({ labelIds });
              }}>{label.name}</button>;
            })}
          </div>
          {canWrite && <form className="row" onSubmit={async (event) => { event.preventDefault(); const result = await createLabel({ projectId: task.projectId, name: String(new FormData(event.currentTarget).get("name")), color: "#2563eb" }); if (!result.ok) toast.error(result.error); else router.refresh(); }}><input className="field" name="name" placeholder="New label" aria-label="Label name" /><button className="btn" type="submit">Add</button></form>}
        </section>
        <section className="card glass page">
          <h3>Time</h3>
          <p>{task.spentMin} min logged{task.estimateMin ? ` of ${task.estimateMin} min estimated` : ""}</p>
          {detail.timeEntries.map((entry) => <p key={entry.id}>{entry.name}: {entry.minutes}m {entry.note}</p>)}
          {canWrite && <form className="grid-2" onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const result = await logTime({ taskId: task.id, minutes: Number(form.get("minutes")), note: String(form.get("note") || "") });
            if (!result.ok) toast.error(result.error); else router.refresh();
          }}><input className="field" name="minutes" type="number" min={1} placeholder="Minutes" required aria-label="Minutes" /><input className="field" name="note" placeholder="Note" aria-label="Time note" /><button className="btn" type="submit">Log time</button></form>}
        </section>
        <section className="card glass page">
          <h3>Attachments</h3>
          {detail.attachments.map((file) => <a key={file.id} href={file.href}>{file.name}</a>)}
          {canWrite && <form onSubmit={async (event) => {
            event.preventDefault();
            const body = new FormData(event.currentTarget);
            body.set("purpose", "attachment");
            body.set("taskId", task.id);
            const response = await fetch("/api/upload", { method: "POST", body });
            const json = await response.json();
            if (!response.ok) toast.error(json.error || "Upload failed");
            else { toast.success("Attached"); router.refresh(); }
          }}><input className="field" type="file" name="file" required aria-label="Attachment" /><button className="btn" type="submit">Upload</button></form>}
        </section>
        {canWrite && <button className="btn-danger" type="button" onClick={async () => {
          if (!confirm(`Delete ${task.key}?`)) return;
          const result = await deleteTask(task.id);
          if (!result.ok) toast.error(result.error);
          else router.push(`/projects/${task.projectId}`);
        }}>Delete task</button>}
      </aside>
    </div>
  );
}

function Select({ label, value, options, onChange, disabled }: { label: string; value: string; options: (readonly [string, string])[]; onChange: (value: string) => void; disabled?: boolean }) {
  return (
    <label className="label">{label}
      <select className="field" value={value} disabled={disabled} aria-label={label} onChange={(event) => onChange(event.target.value)}>
        {options.map(([id, name]) => <option key={id || "empty"} value={id}>{name}</option>)}
      </select>
    </label>
  );
}

export function WorkflowEditor({ projectId, statuses }: { projectId: string; statuses: { id: string; name: string; category: string; color: string }[] }) {
  const router = useRouter();
  const [rows, setRows] = useState(statuses);
  return (
    <form className="page" onSubmit={async (event) => {
      event.preventDefault();
      const result = await saveWorkflow({ projectId, statuses: rows });
      if (!result.ok) toast.error(result.error);
      else { toast.success("Workflow saved"); router.refresh(); }
    }}>
      {rows.map((row, index) => (
        <div key={row.id || index} className="grid-3">
          <input className="field" value={row.name} aria-label="Status name" onChange={(event) => setRows((curr) => curr.map((item, i) => i === index ? { ...item, name: event.target.value } : item))} />
          <select className="field" value={row.category} aria-label="Status category" onChange={(event) => setRows((curr) => curr.map((item, i) => i === index ? { ...item, category: event.target.value } : item))}>
            {CATEGORIES.map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}
          </select>
          <button className="btn-ghost" type="button" onClick={() => setRows((curr) => curr.filter((_, i) => i !== index))}>Remove</button>
        </div>
      ))}
      <button className="btn" type="button" onClick={() => setRows((curr) => [...curr, { id: "", name: "New stage", category: "TODO", color: "#64748b" }])}>Add status</button>
      <button className="btn-primary" type="submit">Save workflow</button>
    </form>
  );
}

export function SprintControls({ sprints, projectId, canManage }: { sprints: { id: string; name: string; goal: string; state: string; startDate: string | null; endDate: string | null }[]; projectId?: string; canManage: boolean }) {
  const router = useRouter();
  return (
    <div className="page">
      {sprints.map((sprint) => (
        <article key={sprint.id} className="card glass spread">
          <div>
            <strong>{sprint.name}</strong>
            <div className="muted">{sprint.state} {sprint.goal}</div>
          </div>
          {canManage && sprint.state === "PLANNED" && <button className="btn-primary" type="button" onClick={async () => { const result = await startSprint(sprint.id); if (!result.ok) toast.error(result.error); else router.refresh(); }}>Start</button>}
          {canManage && sprint.state === "ACTIVE" && <button className="btn" type="button" onClick={async () => { const result = await closeSprint(sprint.id); if (!result.ok) toast.error(result.error); else router.refresh(); }}>Close sprint</button>}
        </article>
      ))}
      {canManage && projectId && (
        <form className="card glass grid-2" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const result = await createSprint({ projectId, name: String(form.get("name")), goal: String(form.get("goal") || ""), startDate: String(form.get("start") || ""), endDate: String(form.get("end") || "") });
          if (!result.ok) toast.error(result.error); else { toast.success("Sprint created"); router.refresh(); }
        }}>
          <input className="field" name="name" placeholder="Sprint name" required aria-label="Sprint name" />
          <input className="field" name="goal" placeholder="Goal" aria-label="Sprint goal" />
          <input className="field" type="date" name="start" aria-label="Sprint start" />
          <input className="field" type="date" name="end" aria-label="Sprint end" />
          <button className="btn-primary" type="submit">Create sprint</button>
        </form>
      )}
    </div>
  );
}

export function BacklogList({
  tasks,
  sprints,
  canWrite,
}: {
  tasks: TaskDTO[];
  sprints: { id: string; name: string }[];
  canWrite: boolean;
}) {
  const router = useRouter();
  if (tasks.length === 0) return <p className="muted">The backlog is empty.</p>;
  return (
    <div className="page">
      {tasks.map((task) => (
        <div key={task.id} className="card glass spread">
          <Link href={`/tasks/${task.id}`}><span className="mono">{task.key}</span> {task.title}</Link>
          {canWrite ? (
            <select className="field" style={{ width: 200 }} value={task.sprintId || ""} aria-label={`Sprint for ${task.key}`} onChange={async (event) => {
              const result = await updateTask({ id: task.id, sprintId: event.target.value || null });
              if (!result.ok) toast.error(result.error);
              else router.refresh();
            }}>
              <option value="">Backlog</option>
              {sprints.map((sprint) => <option key={sprint.id} value={sprint.id}>{sprint.name}</option>)}
            </select>
          ) : <span className="muted">{task.sprintName || "Backlog"}</span>}
        </div>
      ))}
    </div>
  );
}
