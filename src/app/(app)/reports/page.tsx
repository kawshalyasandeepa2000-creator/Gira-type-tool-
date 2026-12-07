import { Bars, Burndown, Donut, Trend } from "@/components/work";
import { getContext } from "@/server/context";
import { dashboardData, sprintBoards, tasksForContext } from "@/server/data";
import { pointsOf } from "@/lib/utils";

export default async function ReportsPage() {
  const ctx = await getContext();
  const [dash, tasks, sprints] = await Promise.all([dashboardData(ctx), tasksForContext(ctx), sprintBoards(ctx)]);
  const active = sprints.find((sprint) => sprint.state === "ACTIVE");
  const scoped = active ? tasks.filter((task) => task.sprintId === active.id) : [];
  const burndown = active?.startDate && active.endDate ? Array.from({ length: 8 }, (_, index) => {
    const start = new Date(active.startDate!).getTime();
    const end = new Date(active.endDate!).getTime();
    const time = start + ((end - start) * index) / 7;
    const total = scoped.reduce((sum, task) => sum + pointsOf(task.points), 0);
    const remaining = scoped.filter((task) => !task.completedAt || new Date(task.completedAt).getTime() > time).reduce((sum, task) => sum + pointsOf(task.points), 0);
    return { day: new Date(time).toISOString().slice(5, 10), remaining: time > Date.now() ? remaining : remaining, ideal: Math.round(total * (1 - index / 7)) };
  }) : [];
  const velocity = sprints.filter((sprint) => sprint.state === "CLOSED").map((sprint) => ({ name: sprint.name, value: sprint.donePoints }));
  return (
    <div className="page">
      <div><div className="kicker">From live records</div><h1>Reports</h1></div>
      <section className="grid-2">
        <article className="card glass"><h2>Completion trend</h2><Trend data={dash.weeks} /></article>
        <article className="card glass"><h2>Status</h2><Donut data={dash.byStatus} /></article>
        <article className="card glass"><h2>Workload</h2><Bars data={dash.workload.length ? dash.workload : [{ name: "None", value: 0 }]} /></article>
        <article className="card glass"><h2>Velocity</h2><Bars data={velocity.length ? velocity : [{ name: "No closed sprint", value: 0 }]} /></article>
        <article className="card glass"><h2>Burndown</h2>{burndown.length ? <Burndown data={burndown} /> : <p className="muted">An active sprint with dates will draw the burndown.</p>}</article>
      </section>
    </div>
  );
}
