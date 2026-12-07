import { TimelineView } from "@/components/work";
import { getContext, visibleProjectIds } from "@/server/context";
import { tasksForContext } from "@/server/data";
import { prisma } from "@/server/db";

export default async function TimelinePage() {
  const ctx = await getContext();
  const tasks = await tasksForContext(ctx);
  const ids = await visibleProjectIds(ctx);
  const milestones = await prisma.milestone.findMany({ where: { projectId: { in: ids } }, orderBy: { date: "asc" } });
  return (
    <div className="page">
      <div><div className="kicker">Roadmap</div><h1>Timeline</h1></div>
      <TimelineView
        tasks={tasks}
        canWrite={ctx.admin || ctx.role !== "VIEWER"}
        milestones={milestones.map((milestone) => ({ id: milestone.id, name: milestone.name, date: milestone.date.toISOString(), description: milestone.description }))}
      />
      <p className="muted">Drag a bar to move its dates. Add milestones inside a project timeline if you manage that project.</p>
    </div>
  );
}
