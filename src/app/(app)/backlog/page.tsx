import Link from "next/link";
import { BacklogList, SprintControls } from "@/components/work";
import { getContext, visibleProjectIds } from "@/server/context";
import { tasksForContext } from "@/server/data";
import { prisma } from "@/server/db";

export default async function BacklogPage({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const ctx = await getContext();
  const { project } = await searchParams;
  const ids = await visibleProjectIds(ctx);
  const projects = await prisma.project.findMany({ where: { id: { in: ids } } });
  const current = projects.find((item) => item.id === project) ?? projects[0];
  const sprints = current ? await prisma.sprint.findMany({ where: { projectId: current.id } }) : [];
  const tasks = current ? await tasksForContext(ctx, { projectId: current.id, sprintId: null }) : [];
  const canManage = ctx.admin || ctx.role === "MEMBER";
  return (
    <div className="page">
      <div className="spread">
        <div><div className="kicker">Unscheduled work</div><h1>Backlog</h1></div>
        <div className="row">{projects.map((item) => <Link key={item.id} className={item.id === current?.id ? "btn-primary" : "btn"} href={`/backlog?project=${item.id}`}>{item.key}</Link>)}</div>
      </div>
      {current && <SprintControls sprints={sprints.map((sprint) => ({ ...sprint, startDate: sprint.startDate?.toISOString() ?? null, endDate: sprint.endDate?.toISOString() ?? null }))} projectId={current.id} canManage={canManage && ctx.role !== "VIEWER"} />}
      <BacklogList tasks={tasks} sprints={sprints.map((sprint) => ({ id: sprint.id, name: sprint.name }))} canWrite={ctx.admin || ctx.role !== "VIEWER"} />
    </div>
  );
}
