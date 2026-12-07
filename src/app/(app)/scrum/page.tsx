import Link from "next/link";
import { Board } from "@/components/board";
import { getContext, visibleProjectIds } from "@/server/context";
import { tasksForContext } from "@/server/data";
import { prisma } from "@/server/db";

export default async function ScrumPage({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const ctx = await getContext();
  const { project } = await searchParams;
  const ids = await visibleProjectIds(ctx);
  const projects = await prisma.project.findMany({ where: { id: { in: ids }, status: { not: "ARCHIVED" } }, include: { statuses: { orderBy: { position: "asc" } } } });
  const current = projects.find((item) => item.id === project) ?? projects[0];
  const sprint = current ? await prisma.sprint.findFirst({ where: { projectId: current.id, state: "ACTIVE" } }) : null;
  const tasks = current && sprint ? await tasksForContext(ctx, { projectId: current.id, sprintId: sprint.id }) : [];
  return (
    <div className="page">
      <div className="spread">
        <div><div className="kicker">Active sprint</div><h1>Scrum</h1></div>
        <div className="row">
          {projects.map((item) => <Link key={item.id} className={item.id === current?.id ? "btn-primary" : "btn"} href={`/scrum?project=${item.id}`}>{item.key}</Link>)}
        </div>
      </div>
      {!current && <div className="card glass empty"><h2>No projects</h2><p className="muted">Create a project before planning a sprint.</p></div>}
      {current && !sprint && <div className="card glass empty"><h2>No active sprint</h2><p className="muted">Start one from the sprint page.</p><Link className="btn-primary" href="/sprints">Go to sprints</Link></div>}
      {current && sprint && (
        <>
          <p className="muted">{sprint.name} · {sprint.goal || "No goal yet"}</p>
          <Board tasks={tasks} columns={current.statuses.map((status) => ({ id: status.id, name: status.name, color: status.color }))} mode="status" projectId={current.id} canWrite={ctx.admin || ctx.role !== "VIEWER"} />
        </>
      )}
    </div>
  );
}
