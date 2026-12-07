import { Shell } from "@/components/shell";
import { getContext } from "@/server/context";
import { remindDueTasks, shellData } from "@/server/data";
import { prisma } from "@/server/db";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getContext();
  await remindDueTasks(ctx);
  const shell = await shellData(ctx);
  const memberships = await prisma.workspaceMember.findMany({
    where: { userId: ctx.user.id },
    include: { workspace: true },
    orderBy: { createdAt: "asc" },
  });
  const workspaces = memberships.map((member) => ({ id: member.workspace.id, name: member.workspace.name }));
  if (ctx.user.isSuperAdmin && !workspaces.some((workspace) => workspace.id === ctx.workspace.id)) {
    workspaces.unshift({ id: ctx.workspace.id, name: ctx.workspace.name });
  }
  return (
    <Shell
      data={{
        user: {
          id: ctx.user.id,
          name: ctx.user.name,
          email: ctx.user.email,
          theme: ctx.user.theme,
          timezone: ctx.user.timezone,
          language: ctx.user.language,
        },
        workspace: { id: ctx.workspace.id, name: ctx.workspace.name },
        workspaces,
        role: ctx.user.isSuperAdmin ? "Super admin" : ctx.role.replaceAll("_", " ").toLowerCase(),
        canCreate: ctx.admin || ctx.role !== "VIEWER",
        projects: shell.projects,
        members: shell.members.map((member) => ({ id: member.id, name: member.name })),
        notifications: shell.notifications,
        unread: shell.unread,
      }}
    >
      {children}
    </Shell>
  );
}
