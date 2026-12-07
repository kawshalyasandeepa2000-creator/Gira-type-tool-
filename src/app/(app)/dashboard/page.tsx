import Link from "next/link";
import { Bars, Donut, Trend } from "@/components/work";
import { getContext } from "@/server/context";
import { dashboardData } from "@/server/data";
import { formatWhen } from "@/lib/utils";

export default async function DashboardPage() {
  const ctx = await getContext();
  const data = await dashboardData(ctx);
  const ring = data.totalTasks ? Math.round((data.completedTasks / data.totalTasks) * 100) : 0;
  return (
    <div className="page">
      <div>
        <div className="kicker">{ctx.workspace.name}</div>
        <h1>Good to see you, {ctx.user.name.split(" ")[0]}</h1>
      </div>
      <section className="grid-4">
        <article className="stat glass"><span>Projects</span><b>{data.totalProjects}</b><span>{data.activeProjects} active</span></article>
        <article className="stat glass"><span>Tasks</span><b>{data.totalTasks}</b><span>{data.completedTasks} completed</span></article>
        <article className="stat glass"><span>Overdue</span><b>{data.overdue}</b><span>{data.mine} assigned to you</span></article>
        <article className="stat glass"><span>Completion</span><b>{ring}%</b><span>of visible tasks</span></article>
      </section>
      <section className="grid-2">
        <article className="card glass"><h2>Completed by week</h2><Trend data={data.weeks} /></article>
        <article className="card glass"><h2>Status mix</h2><Donut data={data.byStatus} /></article>
      </section>
      <section className="grid-2">
        <article className="card glass"><h2>Team workload</h2><Bars data={data.workload.length ? data.workload : [{ name: "None", value: 0 }]} /></article>
        <article className="card glass page">
          <h2>Sprint</h2>
          {data.sprint ? (
            <>
              <strong>{data.sprint.project} · {data.sprint.name}</strong>
              <p className="muted">{data.sprint.goal}</p>
              <div style={{ height: 10, borderRadius: 99, background: "rgba(148,163,184,.25)" }}>
                <div style={{ height: "100%", width: `${data.sprint.total ? Math.round((data.sprint.done / data.sprint.total) * 100) : 0}%`, borderRadius: 99, background: "#2563eb" }} />
              </div>
              <span className="muted">{data.sprint.done} of {data.sprint.total} points</span>
            </>
          ) : <p className="muted">No active sprint.</p>}
          <h3>Coming up</h3>
          {data.upcoming.map((task) => <Link key={task.id} href={`/tasks/${task.id}`}>{task.key} · {formatWhen(task.dueDate, ctx.user.timezone)}</Link>)}
          <h3>Recent activity</h3>
          {data.activity.map((item) => <p key={item.id}>{item.summary}</p>)}
        </article>
      </section>
    </div>
  );
}
