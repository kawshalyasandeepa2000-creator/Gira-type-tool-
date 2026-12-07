import { Board } from "@/components/board";
import { CATEGORIES } from "@/lib/constants";
import { getContext } from "@/server/context";
import { tasksForContext } from "@/server/data";

export default async function BoardPage() {
  const ctx = await getContext();
  const tasks = await tasksForContext(ctx);
  return (
    <div className="page">
      <div><div className="kicker">Across projects</div><h1>Kanban</h1></div>
      <Board tasks={tasks} columns={CATEGORIES.map((category) => ({ id: category.id, name: category.label, color: category.color }))} mode="category" canWrite={ctx.admin || ctx.role !== "VIEWER"} />
    </div>
  );
}
