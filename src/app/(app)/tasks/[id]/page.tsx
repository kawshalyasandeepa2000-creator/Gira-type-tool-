import Link from "next/link";
import { TaskEditor } from "@/components/work";
import { getContext } from "@/server/context";
import { taskDetail } from "@/server/data";

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getContext();
  const detail = await taskDetail(id);
  return (
    <div className="page">
      <Link className="muted" href={`/projects/${detail.task.projectId}`}>← {detail.task.projectName}</Link>
      <TaskEditor detail={detail} timezone={ctx.user.timezone} />
    </div>
  );
}
