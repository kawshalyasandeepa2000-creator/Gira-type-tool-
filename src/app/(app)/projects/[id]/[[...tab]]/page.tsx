import Link from "next/link";
import { notFound } from "next/navigation";
import { Board } from "@/components/board";
import { BacklogList, Bars, Burndown, CalendarView, Donut, SprintControls, TaskTable, TimelineView, Trend } from "@/components/work";
import { getContext } from "@/server/context";
import { projectBundle } from "@/server/data";
import { pointsOf } from "@/lib/utils";
import { addProjectMember, removeProjectMember } from "@/server/actions";
import { ProjectSettings } from "./settings-form";

const TABS = ["overview", "board", "list", "backlog", "timeline", "calendar", "reports", "members", "settings"] as const;

export default async function ProjectPage({ params }: { params: Promise<{ id: string; tab?: string[] }> }) {
  const { id, tab } = await params;
  const section = tab?.[0] ?? "overview";
  if (tab && tab.length > 1) notFound();
  if (!TABS.includes(section as (typeof TABS)[number])) notFound();
  const ctx = await getContext();
  const data = await projectBundle(id);
  const active = data.sprints.find((sprint) => sprint.state === "ACTIVE");
  return (
    <div className="page">
      <div className="spread">
        <div>
          <div className="kicker">{data.project.key} · {data.project.status}</div>
          <h1>{data.project.icon} {data.project.name}</h1>
          <p className="muted">{data.project.description}</p>
        </div>
        <strong>{data.project.progress}%</strong>
      </div>
      <nav className="tabs">
        {TABS.map((item) => (
          <Link key={item} className={item === section ? "active" : ""} href={item === "overview" ? `/projects/${id}` : `/projects/${id}/${item}`}>
            {item[0].toUpperCase() + item.slice(1)}
          </Link>
        ))}
      </nav>
      {section === "overview" && (
        <section className="grid-3">
          <article className="card glass"><h2>Progress</h2><p>{data.tasks.filter((task) => task.completedAt).length} of {data.tasks.length} tasks done</p></article>
          <article className="card glass"><h2>Sprint</h2><p>{active ? `${active.name}: ${active.goal || "No goal yet"}` : "No active sprint"}</p></article>
          <article className="card glass"><h2>People</h2><p>{data.members.map((member) => member.name).join(", ")}</p></article>
        </section>
      )}
      {section === "board" && <Board tasks={active ? data.tasks.filter((task) => task.sprintId === active.id) : data.tasks} columns={data.statuses} mode="status" projectId={id} canWrite={data.canWrite} />}
      {section === "list" && <TaskTable tasks={data.tasks} statuses={data.statuses} members={data.members} canWrite={data.canWrite} timezone={ctx.user.timezone} />}
      {section === "backlog" && (
        <div className="page">
          <SprintControls sprints={data.sprints} projectId={id} canManage={data.canManage} />
          <h2>Backlog</h2>
          <BacklogList tasks={data.tasks.filter((task) => !task.sprintId)} sprints={data.sprints} canWrite={data.canWrite} />
        </div>
      )}
      {section === "timeline" && <TimelineView tasks={data.tasks} milestones={data.milestones} canWrite={data.canManage} projectId={id} />}
      {section === "calendar" && <CalendarView tasks={data.tasks} canWrite={data.canWrite} timezone={ctx.user.timezone} />}
      {section === "reports" && <ProjectReports data={data} />}
      {section === "members" && <Members data={data} workspacePeople={await workspacePeople(ctx.workspace.id)} />}
      {section === "settings" && <ProjectSettings data={data} />}
    </div>
  );
}

async function workspacePeople(workspaceId: string) {
  const { prisma } = await import("@/server/db");
  const rows = await prisma.workspaceMember.findMany({ where: { workspaceId }, include: { user: true } });
  return rows.map((row) => ({ id: row.user.id, name: row.user.name }));
}

function ProjectReports({ data }: { data: Awaited<ReturnType<typeof projectBundle>> }) {
  const byStatus = data.statuses.map((status) => ({ name: status.name, value: data.tasks.filter((task) => task.statusId === status.id).length }));
  const workloadMap = new Map<string, number>();
  for (const task of data.tasks.filter((task) => !task.completedAt)) workloadMap.set(task.assigneeName || "Unassigned", (workloadMap.get(task.assigneeName || "Unassigned") ?? 0) + 1);
  const weeks = Array.from({ length: 6 }, (_, index) => {
    const start = new Date();
    start.setUTCDate(start.getUTCDate() - (5 - index) * 7);
    const end = new Date(start.getTime() + 7 * 86400000);
    return {
      label: start.toISOString().slice(5, 10),
      completed: data.tasks.filter((task) => task.completedAt && new Date(task.completedAt) >= start && new Date(task.completedAt) < end).length,
    };
  });
  const active = data.sprints.find((sprint) => sprint.state === "ACTIVE");
  const burndown = active?.startDate && active.endDate ? buildBurndown(active.startDate, active.endDate, data.tasks.filter((task) => task.sprintId === active.id)) : [];
  return (
    <div className="grid-2">
      <article className="card glass"><h2>By status</h2><Donut data={byStatus} /></article>
      <article className="card glass"><h2>Workload</h2><Bars data={[...workloadMap.entries()].map(([name, value]) => ({ name, value }))} /></article>
      <article className="card glass"><h2>Completion</h2><Trend data={weeks} /></article>
      <article className="card glass"><h2>Burndown</h2>{burndown.length ? <Burndown data={burndown} /> : <p className="muted">Start a sprint with dates to see burndown.</p>}</article>
    </div>
  );
}

function buildBurndown(startIso: string, endIso: string, tasks: { points: number | null; completedAt: string | null }[]) {
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  const days = Math.max(1, Math.round((end - start) / 86400000));
  const total = tasks.reduce((sum, task) => sum + pointsOf(task.points), 0);
  const today = Date.now();
  return Array.from({ length: days + 1 }, (_, index) => {
    const time = start + index * 86400000;
    const remaining = tasks.filter((task) => !task.completedAt || new Date(task.completedAt).getTime() > time).reduce((sum, task) => sum + pointsOf(task.points), 0);
    return { day: new Date(time).toISOString().slice(5, 10), remaining: time > today + 86400000 ? total : remaining, ideal: Math.round(total * (1 - index / days)) };
  });
}

async function Members({ data, workspacePeople }: { data: Awaited<ReturnType<typeof projectBundle>>; workspacePeople: { id: string; name: string }[] }) {
  return (
    <div className="page">
      {data.members.map((member) => (
        <form key={member.id} className="card glass spread" action={async (formData) => {
          "use server";
          if (String(formData.get("intent")) === "remove") await removeProjectMember({ projectId: data.project.id, userId: member.id });
          else await addProjectMember({ projectId: data.project.id, userId: member.id, role: String(formData.get("role")) as "MEMBER" });
        }}>
          <div><strong>{member.name}</strong><div className="muted">{member.role}</div></div>
          {data.canManage && (
            <div className="row">
              <select className="field" name="role" defaultValue={member.role} aria-label={`Role for ${member.name}`}>
                <option value="ADMIN">Project admin</option>
                <option value="MANAGER">Project manager</option>
                <option value="MEMBER">Team member</option>
                <option value="VIEWER">Viewer</option>
              </select>
              <button className="btn" type="submit">Save</button>
              <button className="btn-ghost" name="intent" value="remove" type="submit">Remove</button>
            </div>
          )}
        </form>
      ))}
      {data.canManage && (
        <form className="card glass row" action={async (formData) => {
          "use server";
          await addProjectMember({ projectId: data.project.id, userId: String(formData.get("userId")), role: String(formData.get("role")) as "MEMBER" });
        }}>
          <select className="field" name="userId" aria-label="Person">{workspacePeople.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select>
          <select className="field" name="role" aria-label="Project role"><option value="MEMBER">Team member</option><option value="MANAGER">Project manager</option><option value="ADMIN">Project admin</option><option value="VIEWER">Viewer</option></select>
          <button className="btn-primary" type="submit">Add to project</button>
        </form>
      )}
    </div>
  );
}
