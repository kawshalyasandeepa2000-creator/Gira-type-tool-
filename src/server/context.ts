import { redirect } from "next/navigation";
import { cache } from "react";
import type { Project, Workspace, WorkspaceRole } from "@prisma/client";
import { getCurrentUser, getWorkspaceId } from "./auth";
import { prisma } from "./db";
import { ActionError } from "./errors";

export type AppContext = {
  user: NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;
  workspace: Workspace;
  role: WorkspaceRole;
  admin: boolean;
};

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) throw new ActionError("Sign in required.");
  if (!user.active) throw new ActionError("This account is deactivated.");
  return user;
}

// React cache deduplicates authorization reads within a server render, not across users.
export const getContext = cache(async function getContext(): Promise<AppContext> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const memberships = await prisma.workspaceMember.findMany({
    where: { userId: user.id },
    include: { workspace: true },
    orderBy: { createdAt: "asc" },
  });
  const cookieId = await getWorkspaceId();
  let membership = memberships.find((item) => item.workspaceId === cookieId) ?? null;
  if (!membership && user.isSuperAdmin && cookieId) {
    const workspace = await prisma.workspace.findUnique({ where: { id: cookieId } });
    if (workspace) {
      return { user, workspace, role: "OWNER", admin: true };
    }
  }
  membership = membership ?? memberships[0] ?? null;
  if (!membership) redirect("/onboarding");
  const admin = user.isSuperAdmin || membership.role === "OWNER" || membership.role === "ADMIN";
  return { user, workspace: membership.workspace, role: membership.role, admin };
});

export async function visibleProjectIds(ctx: AppContext) {
  if (ctx.admin) {
    const rows = await prisma.project.findMany({
      where: { workspaceId: ctx.workspace.id },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }
  const rows = await prisma.projectMember.findMany({
    where: { userId: ctx.user.id, project: { workspaceId: ctx.workspace.id } },
    select: { projectId: true },
  });
  return rows.map((row) => row.projectId);
}

export async function requireProject(projectId: string, write = false) {
  const ctx = await getContext();
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId: ctx.workspace.id },
  });
  if (!project) throw new ActionError("Project not found.");
  if (ctx.admin) {
    return { ...ctx, project, projectRole: "ADMIN" as const, canWrite: true, canManage: true };
  }
  const member = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId: ctx.user.id } },
  });
  if (!member) throw new ActionError("You do not have access to this project.");
  const canWrite = ctx.role !== "VIEWER" && member.role !== "VIEWER";
  const canManage = canWrite && (member.role === "ADMIN" || member.role === "MANAGER");
  if (write && !canWrite) throw new ActionError("You have view-only access.");
  return { ...ctx, project, projectRole: member.role, canWrite, canManage };
}

export async function requireTask(taskId: string, write = false) {
  const task = await prisma.task.findUnique({ where: { id: taskId } });
  if (!task) throw new ActionError("Task not found.");
  const access = await requireProject(task.projectId, write);
  if (task.workspaceId !== access.workspace.id) throw new ActionError("Task not found.");
  return { ...access, task };
}

export function assertManage(access: { canManage: boolean }) {
  if (!access.canManage) throw new ActionError("You need project manager access to do that.");
}

export async function assertLastOwner(workspaceId: string, userId: string) {
  const owners = await prisma.workspaceMember.findMany({
    where: { workspaceId, role: "OWNER" },
  });
  if (owners.length === 1 && owners[0]?.userId === userId) {
    throw new ActionError("The workspace needs at least one organization admin.");
  }
}

export type ProjectAccess = Awaited<ReturnType<typeof requireProject>>;
export type { Project };
