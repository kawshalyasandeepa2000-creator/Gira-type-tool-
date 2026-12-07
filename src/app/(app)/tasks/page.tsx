import Link from "next/link";
import { TaskTable } from "@/components/work";
import { getContext, visibleProjectIds } from "@/server/context";
import { tasksForContext } from "@/server/data";
import { prisma } from "@/server/db";
import { saveFilter, deleteFilter } from "@/server/actions";
import { FilterBar } from "./filters";
import { Priority } from "@prisma/client";

export default async function TasksPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await getContext();
  const query = Object.fromEntries(Object.entries(await searchParams).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string" && entry[1].length <= 191,
  ));
  const priority = Object.values(Priority).find((value) => value === query.priority);
  const ids = await visibleProjectIds(ctx);
  const tasks = await tasksForContext(ctx, {
    ...(query.project ? { projectId: query.project } : {}),
    ...(query.assignee ? { assigneeId: query.assignee } : {}),
    ...(priority ? { priority } : {}),
    ...(query.status ? { statusId: query.status } : {}),
    ...(query.q ? { OR: [{ title: { contains: query.q } }, { key: { contains: query.q } }] } : {}),
  });
  const filtered = query.label ? tasks.filter((task) => task.labels.some((label) => label.id === query.label)) : tasks;
  const [statuses, members, labels, filters, projects] = await Promise.all([
    prisma.workflowStatus.findMany({ where: { projectId: { in: ids } } }),
    prisma.workspaceMember.findMany({ where: { workspaceId: ctx.workspace.id }, include: { user: true } }),
    prisma.label.findMany({ where: { projectId: { in: ids } } }),
    prisma.savedFilter.findMany({ where: { userId: ctx.user.id, workspaceId: ctx.workspace.id } }),
    prisma.project.findMany({ where: { id: { in: ids } } }),
  ]);
  const current = new URLSearchParams(Object.entries(query).filter((entry): entry is [string, string] => Boolean(entry[1]))).toString();
  return (
    <div className="page">
      <div className="spread">
        <div><div className="kicker">Everything you can see</div><h1>All tasks</h1></div>
      </div>
      <div className="row" style={{ flexWrap: "wrap" }}>
        {filters.map((filter) => (
          <span key={filter.id} className="chip">
            <Link href={`/tasks?${filter.query}`}>{filter.name}</Link>
            <form action={async () => { "use server"; await deleteFilter(filter.id); }}><button type="submit" aria-label={`Delete ${filter.name}`}>×</button></form>
          </span>
        ))}
      </div>
      <FilterBar
        projects={projects.map((project) => ({ id: project.id, name: project.name }))}
        members={members.map((member) => ({ id: member.user.id, name: member.user.name }))}
        statuses={statuses.map((status) => ({ id: status.id, name: status.name }))}
        labels={labels.map((label) => ({ id: label.id, name: label.name }))}
        query={query}
        onSave={saveFilter}
        current={current}
      />
      <TaskTable tasks={filtered} statuses={statuses} members={members.map((member) => ({ id: member.user.id, name: member.user.name }))} canWrite={ctx.admin || ctx.role !== "VIEWER"} timezone={ctx.user.timezone} />
    </div>
  );
}
