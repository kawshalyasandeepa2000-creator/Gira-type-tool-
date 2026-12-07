import { getContext } from "@/server/context";
import { prisma } from "@/server/db";
import { formatWhen } from "@/lib/utils";

export default async function ActivityPage() {
  const ctx = await getContext();
  const rows = await prisma.activityLog.findMany({
    where: { workspaceId: ctx.workspace.id },
    include: { actor: true },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return (
    <div className="page">
      <div><div className="kicker">Audit</div><h1>Activity</h1></div>
      {rows.length === 0 && <div className="card glass empty"><h2>No activity yet</h2><p className="muted">Creates, moves, invites, and admin changes are recorded here.</p></div>}
      {rows.map((row) => (
        <article key={row.id} className="card glass spread">
          <span>{row.summary}</span>
          <span className="muted">{row.actor?.name || "System"} · {formatWhen(row.createdAt.toISOString(), ctx.user.timezone, true)}</span>
        </article>
      ))}
    </div>
  );
}
