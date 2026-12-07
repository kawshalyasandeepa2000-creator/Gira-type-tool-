import { getContext } from "@/server/context";
import { prisma } from "@/server/db";
import { UsersAdmin } from "./admin";

export default async function UsersPage() {
  const ctx = await getContext();
  if (!ctx.admin) {
    return <div className="card glass empty"><h2>Admins only</h2><p className="muted">User administration is limited to organization admins.</p></div>;
  }
  const [members, invites] = await Promise.all([
    prisma.workspaceMember.findMany({ where: { workspaceId: ctx.workspace.id }, include: { user: true }, orderBy: { user: { name: "asc" } } }),
    prisma.invitation.findMany({ where: { workspaceId: ctx.workspace.id }, orderBy: { createdAt: "desc" } }),
  ]);
  return (
    <UsersAdmin
      members={members.map((member) => ({
        id: member.user.id,
        name: member.user.name,
        email: member.user.email,
        role: member.role,
        active: member.user.active,
        title: member.user.title,
      }))}
      invites={invites.map((invite) => ({ id: invite.id, email: invite.email, role: invite.role, status: invite.status }))}
    />
  );
}
