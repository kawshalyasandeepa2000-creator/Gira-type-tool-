import Link from "next/link";
import { getContext, visibleProjectIds } from "@/server/context";
import { prisma } from "@/server/db";

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ archived?: string }> }) {
  const ctx = await getContext();
  const { archived } = await searchParams;
  const ids = await visibleProjectIds(ctx);
  const projects = await prisma.project.findMany({
    where: { id: { in: ids }, ...(archived ? {} : { status: { not: "ARCHIVED" } }) },
    include: { tasks: { include: { status: true } }, members: { include: { user: true } } },
    orderBy: { name: "asc" },
  });
  return (
    <div className="page">
      <div className="spread">
        <div><div className="kicker">Workspace</div><h1>Projects</h1></div>
        <Link className="btn" href={archived ? "/projects" : "/projects?archived=1"}>{archived ? "Hide archived" : "Show archived"}</Link>
      </div>
      {projects.length === 0 && <div className="card glass empty"><h2>No projects yet</h2><p className="muted">Use Create to start a Scrum, Kanban, or bug-tracking project.</p></div>}
      <div className="grid-3">
        {projects.map((project) => {
          const done = project.tasks.filter((task) => task.status.category === "DONE").length;
          const progress = project.tasks.length ? Math.round((done / project.tasks.length) * 100) : 0;
          return (
            <Link key={project.id} href={`/projects/${project.id}`} className="card glass page">
              <div className="spread"><strong>{project.icon} {project.name}</strong><span className="chip">{project.key}</span></div>
              <p>{project.description || "No description yet."}</p>
              <div style={{ height: 8, borderRadius: 99, background: "rgba(148,163,184,.25)" }}><div style={{ width: `${progress}%`, height: "100%", borderRadius: 99, background: project.color }} /></div>
              <span className="muted">{project.status} · {progress}% · {project.members.length} people</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
