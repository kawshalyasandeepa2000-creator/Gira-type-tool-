import { CalendarView } from "@/components/work";
import { getContext } from "@/server/context";
import { tasksForContext } from "@/server/data";

export default async function CalendarPage() {
  const ctx = await getContext();
  const tasks = await tasksForContext(ctx);
  return (
    <div className="page">
      <div><div className="kicker">Dates</div><h1>Calendar</h1></div>
      <CalendarView tasks={tasks} canWrite={ctx.admin || ctx.role !== "VIEWER"} timezone={ctx.user.timezone} />
    </div>
  );
}
