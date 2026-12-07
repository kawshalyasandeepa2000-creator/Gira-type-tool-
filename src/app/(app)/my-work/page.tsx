import { TaskTable } from "@/components/work";
import { getContext } from "@/server/context";
import { tasksForContext } from "@/server/data";
import { prisma } from "@/server/db";

export default async function MyWorkPage() {
  const ctx = await getContext();
  const tasks = await tasksForContext(ctx, { assigneeId: ctx.user.id, completedAt: null });
  const statuses = await prisma.workflowStatus.findMany({ where: { project: { workspaceId: ctx.workspace.id } } });
  const members = await prisma.workspaceMember.findMany({ where: { workspaceId: ctx.workspace.id }, include: { user: true } });
  return (
    <div className="page">
      <div><div className="kicker">Assigned to you</div><h1>My work</h1></div>
      {tasks.length === 0 ? <div className="card glass empty"><h2>Nothing assigned</h2><p className="muted">Tasks assigned to you will show up here.</p></div> : <TaskTable tasks={tasks} statuses={statuses.map((status) => ({ id: status.id, name: `${status.name}` }))} members={members.map((member) => ({ id: member.user.id, name: member.user.name }))} canWrite={ctx.role !== "VIEWER" || ctx.admin} timezone={ctx.user.timezone} />}
    </div>
  );
}
