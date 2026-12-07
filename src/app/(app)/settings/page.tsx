import { getContext } from "@/server/context";
import { prisma } from "@/server/db";
import { SettingsForms } from "./forms";

export default async function SettingsPage() {
  const ctx = await getContext();
  const [sessions, invites] = await Promise.all([
    prisma.session.findMany({ where: { userId: ctx.user.id }, orderBy: { createdAt: "desc" } }),
    prisma.invitation.findMany({ where: { workspaceId: ctx.workspace.id }, orderBy: { createdAt: "desc" } }),
  ]);
  return (
    <SettingsForms
      admin={ctx.admin}
      profile={{
        name: ctx.user.name,
        title: ctx.user.title || "",
        timezone: ctx.user.timezone,
        language: ctx.user.language,
        theme: ctx.user.theme,
        notifyAssign: ctx.user.notifyAssign,
        notifyMention: ctx.user.notifyMention,
        notifyComment: ctx.user.notifyComment,
        notifyDue: ctx.user.notifyDue,
        notifyProject: ctx.user.notifyProject,
      }}
      workspace={{ name: ctx.workspace.name, description: ctx.workspace.description }}
      sessions={sessions.map((session) => ({ id: session.id, userAgent: session.userAgent || "Unknown device", createdAt: session.createdAt.toISOString() }))}
      invites={invites.map((invite) => ({ id: invite.id, email: invite.email, status: invite.status, role: invite.role }))}
    />
  );
}
