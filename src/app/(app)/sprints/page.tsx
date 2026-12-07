import Link from "next/link";
import { SprintControls } from "@/components/work";
import { getContext } from "@/server/context";
import { sprintBoards } from "@/server/data";

export default async function SprintsPage() {
  const ctx = await getContext();
  const sprints = await sprintBoards(ctx);
  const groups = [...new Map(sprints.map((sprint) => [sprint.projectId, sprint])).values()];
  return (
    <div className="page">
      <div><div className="kicker">Delivery</div><h1>Sprints</h1></div>
      {groups.map((group) => (
        <section key={group.projectId} className="page">
          <div className="spread"><h2>{group.projectKey} · {group.projectName}</h2><Link href={`/projects/${group.projectId}/backlog`}>Open backlog</Link></div>
          <div className="grid-3">
            {sprints.filter((sprint) => sprint.projectId === group.projectId).map((sprint) => (
              <article key={sprint.id} className="card glass">
                <strong>{sprint.name}</strong>
                <p className="muted">{sprint.state} · {sprint.doneCount}/{sprint.taskCount} tasks · {sprint.donePoints}/{sprint.points} pts</p>
                <div style={{ height: 8, borderRadius: 99, background: "rgba(148,163,184,.25)" }}><div style={{ width: `${sprint.points ? Math.round((sprint.donePoints / sprint.points) * 100) : 0}%`, height: "100%", background: "#2563eb" }} /></div>
              </article>
            ))}
          </div>
          <SprintControls
            projectId={group.projectId}
            canManage={ctx.admin || ctx.role !== "VIEWER"}
            sprints={sprints.filter((sprint) => sprint.projectId === group.projectId)}
          />
        </section>
      ))}
      {sprints.length === 0 && <div className="card glass empty"><h2>No sprints</h2><p className="muted">Create a sprint from a Scrum project.</p></div>}
    </div>
  );
}
