import "server-only";
import { prisma } from "./db";

export async function logActivity(input: {
  workspaceId: string;
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
}) {
  await prisma.activityLog.create({ data: input });
}

export async function notifyUser(input: {
  workspaceId: string;
  userId: string;
  actorId?: string | null;
  title: string;
  body: string;
  href?: string;
  kind: "assign" | "mention" | "comment" | "due" | "project";
}) {
  if (input.actorId && input.actorId === input.userId) return;
  const user = await prisma.user.findUnique({ where: { id: input.userId } });
  if (!user || !user.active) return;
  const allowed = {
    assign: user.notifyAssign,
    mention: user.notifyMention,
    comment: user.notifyComment,
    due: user.notifyDue,
    project: user.notifyProject,
  }[input.kind];
  if (!allowed) return;
  await prisma.notification.create({
    data: {
      workspaceId: input.workspaceId,
      userId: input.userId,
      title: input.title,
      body: input.body,
      href: input.href,
    },
  });
}

export function mentionedPeople(body: string, people: { id: string; name: string }[]) {
  return people.filter((person) => {
    const pattern = new RegExp(`@${person.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    return pattern.test(body);
  });
}
